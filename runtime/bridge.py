"""Trusted local host adapter for fixed upstream ZARC execution profiles."""
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import signal
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

PIN = re.compile(r"[0-9a-f]{40}")
DIGEST = re.compile(r"[0-9a-f]{64}")
LIMIT = 8 * 1024 * 1024
PROFILES = {
    "native-service": ("fresh-native-core-scenario", ("cc",)),
    "native-core-scenario": ("fresh-native-core-scenario", ("cc",)),
    "native-core": ("fresh-native-core-test", ("cmake", "ctest", "cc", "c++")),
    "host-guests": ("fresh-native-host-guest-test", ("cmake", "ctest", "cc", "c++")),
    "host-guest-pair": ("fresh-native-host-guest-scenario", ("cc", "c++")),
    "host-vehicle": ("fresh-compiled-reference-fixture", ("cc",)),
    "host-socket": ("fresh-compiled-reference-fixture", ("cc",)),
    "qemu-vectors": ("fresh-native-target-vector-test", ("cc", "clang", "ld.lld", "qemu-system-arm", "qemu-system-riscv32")),
    "renode-capture": ("recorded-replay", ()),
    "runtime-qemu-grant": ("fresh-native-qemu-grant-campaign", ("bwrap", "west", "cmake", "cc", "c++")),
    "runtime-lockstep": ("fresh-native-synchronized-campaign", ("bwrap", "west", "cmake", "cc", "c++", "renode-test", "ip")),
    "p01-native": ("fresh-native-p01-campaign", ("bwrap", "bash", "git", "ip", "sudo", "sha256sum", "renode-test", "qemu-system-aarch64", "python3")),
    "p01-sustained": ("fresh-native-p01-sustained-recording", ("bwrap", "bash", "git", "ip", "sudo", "sha256sum", "renode-test", "qemu-system-aarch64", "python3")),
    "renode-native": ("fresh-native-firmware-fixture", ("bwrap", "west", "renode", "renode-test")),
    "qemu-zephyr-native": ("fresh-native-firmware-fixture", ("bwrap", "west")),
}

SOURCE_PATHS = {
    "native-service": "src/runtime/core/src/guest_lifecycle.c",
    "native-core-scenario": "src/runtime/core/src/core.c",
    "native-core": "src/runtime/core/tests/CMakeLists.txt",
    "host-guests": "simulation/providers/runtime-qemu/CMakeLists.txt",
    "host-guest-pair": "simulation/providers/runtime-qemu/provider.hpp",
    "host-vehicle": "src/engineering/simulation/reference_host_campaign.py",
    "host-socket": "src/engineering/simulation/reference_socket_campaign.py",
    "qemu-vectors": "src/engineering/simulation/reference_qemu_campaign.py",
    "renode-capture": "src/engineering/simulation/provider.py",
    "runtime-qemu-grant": "simulation/providers/runtime-qemu/test_provider.cpp",
    "runtime-lockstep": "simulation/providers/runtime-lockstep/run-native-isolated.sh",
    "p01-native": "src/engineering/simulation/p01_demo.py",
    "p01-sustained": "src/engineering/simulation/studio_native_soak.py",
    "renode-native": "src/engineering/simulation/provider_session.py",
    "qemu-zephyr-native": "src/engineering/simulation/qemu_provider.py",
}
BLOCKED = {
    "runtime-interactive-grant": "Arbitrary interactive grants require a separately admitted live session contract.",
}

GRANT_PROFILES = {"runtime-qemu-grant", "runtime-lockstep"}
P01_PROFILES = {"p01-native", "p01-sustained"}
FIRMWARE = {"renode-native", "qemu-zephyr-native"} | P01_PROFILES | GRANT_PROFILES
P01_PROJECT_LIMIT = 32768
P01_SCOPE = "selected five-node native P01 application grants; not shared emulator or physical time"
ZEPHYR_PIN = "413b789deb391d3a37d06b463288a5fe765ee57e"
ROLES = {"sensor", "gateway", "body", "observer"}

# The provider-bridge protocol is published by the ZARC checkout itself, so the
# consumer never has to invent a version (audit CROSS-REV-000001). This adapter
# reports what the checkout states; whether the stated version is usable is the
# single decision made in runtime/bridge.mjs.
PROTOCOL_PATH = "interfaces/schemas/studio-bridge/provider-protocol.json"
PROTOCOL_SCHEMA = "zarc.studio-provider-bridge-protocol/1"
PROTOCOL_RULE = "exact_major_within_supported_range"
PROTOCOL_FIELDS = {"schema", "protocol_version", "protocol_supported", "compatibility",
                   "scope", "acceptance"}
PROTOCOL_LIMIT = 4096
PROTOCOL_SEMVER = re.compile(r"[0-9]+\.[0-9]+\.[0-9]+")


class Cancelled(Exception):
    pass

class Deadline(Exception):
    pass


class CommandFailed(ValueError):
    def __init__(self, message, stderr):
        super().__init__(message)
        self.stderr = stderr


def require(ok, message):
    if not ok:
        raise ValueError(message)


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()).hexdigest()


def file_hash(path):
    require(path.is_file() and not path.is_symlink(), "regular artifact required")
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def read_json(path):
    require(path.is_file() and not path.is_symlink(), "regular JSON file required")
    with path.open("rb") as stream:
        raw = stream.read(LIMIT + 1)
    require(len(raw) <= LIMIT, "JSON size limit exceeded")
    return json.loads(raw)


def stop_group(process):
    # For detached native providers the outer process is bubblewrap; its PID
    # namespace and die-with-parent option contain descendants that setsid.
    try:
        os.killpg(process.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    try:
        process.wait(timeout=0.5)
    except subprocess.TimeoutExpired:
        pass
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    try:
        process.wait(timeout=2)
    except subprocess.TimeoutExpired:
        # The group was already SIGKILLed; a lingering wait here must not mask
        # the original Cancelled/Deadline/CommandFailed exception this finally
        # block is cleaning up for.
        pass


class Runner:
    def __init__(self, timeout, cancel=lambda: False):
        require(sys.platform.startswith("linux"), "Linux process-group supervision required")
        require(type(timeout) is int and 1 <= timeout <= 14400, "timeout must be 1..14400 seconds")
        self.deadline = time.monotonic() + timeout
        self.cancel = cancel

    def check(self):
        if self.cancel():
            raise Cancelled("cancellation requested")
        if time.monotonic() >= self.deadline:
            raise Deadline("session deadline exceeded")

    def run(self, argv, cwd, *, env=None):
        self.check()
        p = subprocess.Popen(argv, cwd=cwd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                             stderr=subprocess.PIPE, start_new_session=True, env=env)
        streams = {"stdout": bytearray(), "stderr": bytearray()}
        try:
            with selectors.DefaultSelector() as sel:
                sel.register(p.stdout, selectors.EVENT_READ, "stdout")
                sel.register(p.stderr, selectors.EVENT_READ, "stderr")
                while sel.get_map() or p.poll() is None:
                    self.check()
                    for key, _ in sel.select(0.1):
                        data = os.read(key.fileobj.fileno(), 65536)
                        if not data:
                            sel.unregister(key.fileobj)
                            continue
                        streams[key.data].extend(data)
                        require(sum(map(len, streams.values())) <= LIMIT, "subprocess output limit exceeded")
            self.check()
            if p.returncode != 0:
                raise CommandFailed(f"command failed ({p.returncode}): {Path(argv[0]).name}: {bytes(streams['stdout'][-1400:]).decode('utf-8', errors='replace')} {bytes(streams['stderr'][-400:]).decode('utf-8', errors='replace')}", bytes(streams['stderr'][:4096]))
            return bytes(streams["stdout"])
        finally:
            stop_group(p)
            p.stdout.close()
            p.stderr.close()


def checkout(runner, root, pin=None):
    root = root.resolve(strict=True)
    top = Path(runner.run(["git", "rev-parse", "--show-toplevel"], root).decode("utf-8").strip()).resolve()
    require(top == root, "select the repository root")
    rev = runner.run(["git", "rev-parse", "HEAD"], root).decode("utf-8").strip()
    require(PIN.fullmatch(rev) and (pin is None or rev == pin), "source revision mismatch")
    status = runner.run(["git", "status", "--porcelain", "--untracked-files=all"], root).decode("utf-8").strip()
    require(not status, "checkout is dirty: " + str(root) + ": " + status[:2000])
    return rev


def namespace_command(argv):
    # This is process-lifetime containment for trusted tools, not filesystem
    # sandboxing. The network namespace prevents external network access after
    # initial provisioning. A dedicated PID namespace contains setsid children.
    tool = shutil.which("bwrap")
    require(tool is not None, "bubblewrap is required for native firmware containment")
    return [str(Path(tool).resolve()), "--unshare-pid", "--unshare-net",
            "--die-with-parent", "--bind", "/", "/", "--dev", "/dev", "--proc", "/proc", "--", *argv]


def namespace_ready(runner, root):
    try:
        # The namespace must actually differ from the host PID and net
        # namespaces. Merely having a bwrap executable is not enough.
        expected = [os.readlink("/proc/self/ns/pid"), os.readlink("/proc/self/ns/net")]
        raw = runner.run(namespace_command([sys.executable, "-I", "-B", "-c",
            "import json,os; print(json.dumps([os.readlink('/proc/self/ns/pid'),os.readlink('/proc/self/ns/net')]))"]), root)
        observed = json.loads(raw)
        return len(observed) == 2 and all(a != b for a,b in zip(expected, observed))
    except (ValueError, OSError):
        return False


def p01_namespace_device_ready(runner, root):
    """Report a missing TAP device without changing containment or privileges."""
    code = ("import os,stat; p='/dev/net/tun'; "
            "print(int(os.path.exists(p) and stat.S_ISCHR(os.stat(p).st_mode) "
            "and os.access(p,os.R_OK|os.W_OK)))")
    try:
        return runner.run(namespace_command([sys.executable, "-I", "-B", "-c", code]), root).strip() == b"1"
    except (ValueError, OSError):
        return False


def provider_protocol(root, *, expected_bytes=None):
    """Report the protocol advertisement published by the pinned checkout.

    Three causes stay three causes: the checkout publishes nothing, it publishes
    something unreadable, or it publishes something unusable. None is repaired
    into a version the provider never stated.
    """
    def refused(state, reason):
        return {"state": state, "version": None, "supported": None, "reason": reason}
    path = root / PROTOCOL_PATH
    if not path.is_file():
        return refused("absent", "pinned checkout publishes no provider-bridge protocol advertisement")
    try:
        with path.open("rb") as stream:
            raw = stream.read(PROTOCOL_LIMIT + 1)
    except OSError:
        return refused("invalid", "provider-bridge protocol advertisement is not readable")
    if len(raw) > PROTOCOL_LIMIT:
        return refused("invalid", "provider-bridge protocol advertisement exceeds "
                           + str(PROTOCOL_LIMIT) + " bytes")
    if expected_bytes is not None and raw != expected_bytes:
        return refused("invalid", "provider-bridge advertisement differs from the admitted vendored protocol")
    repeated = []
    def unique(pairs):
        names = [name for name, _ in pairs]
        repeated.extend(sorted({name for name in names if names.count(name) > 1}))
        return dict(pairs)
    try:
        document = json.loads(raw.decode("utf-8"), object_pairs_hook=unique)
    except (UnicodeDecodeError, ValueError):
        return refused("invalid", "provider-bridge protocol advertisement is not valid JSON")
    if repeated:
        return refused("invalid", "provider-bridge protocol advertisement repeats the field "
                           + repeated[0])
    if not isinstance(document, dict):
        return refused("invalid", "provider-bridge protocol advertisement is not a JSON object")
    if set(document) != PROTOCOL_FIELDS:
        missing = sorted(PROTOCOL_FIELDS - set(document))
        unknown = sorted(set(document) - PROTOCOL_FIELDS)
        return refused("invalid", "provider-bridge protocol advertisement fields differ (missing "
                           + ", ".join(missing) + ", unknown " + ", ".join(unknown) + ")")
    def malformed(detail):
        return refused("invalid", "provider-bridge protocol advertisement " + detail)
    if document["schema"] != PROTOCOL_SCHEMA:
        return malformed("declares an unexpected schema identifier")
    if document["compatibility"] != PROTOCOL_RULE:
        return malformed("declares a compatibility rule this adapter does not implement")
    if document["acceptance"] != "NOT RUN":
        return malformed("claims an acceptance other than NOT RUN")
    if not isinstance(document["scope"], str) or not 1 <= len(document["scope"]) <= 400:
        return malformed("scope is not a bounded description")
    bounds = document["protocol_supported"]
    if not isinstance(bounds, dict) or set(bounds) != {"minimum", "maximum"}:
        return malformed("protocol_supported must state exactly minimum and maximum")
    version = document["protocol_version"]
    stated = (version, bounds["minimum"], bounds["maximum"])
    if any(not isinstance(item, str) or not PROTOCOL_SEMVER.fullmatch(item) for item in stated):
        return malformed("states a version that is not major.minor.patch")
    def triple(text):
        return tuple(int(part) for part in text.split("."))
    minimum, maximum, actual = triple(bounds["minimum"]), triple(bounds["maximum"]), triple(version)
    if minimum > maximum or minimum[0] != maximum[0]:
        return malformed("supported range is not ordered inside one major version")
    if not minimum <= actual <= maximum:
        return malformed("protocol_version is outside its own supported range")
    return {"state": "advertised", "version": version,
            "supported": [bounds["minimum"], bounds["maximum"]], "reason": None}


def pinned_protocol_bytes(studio=None):
    """Read the exact local protocol metadata and verify its existing package pins."""
    studio = Path(__file__).resolve().parents[1] if studio is None else studio
    integrity = read_json(studio / "contracts/integrity.json")
    require(integrity["schema"] == "zarc.studio-contract-integrity/1.0.0" and
            integrity["package"] == "zarc.interfaces/schemas", "invalid interface package identity")
    pin = integrity["files"][PROTOCOL_PATH]
    vendor = "contracts/zarc-interfaces/studio-bridge/provider-protocol.json"
    require(pin["vendored_path"] == vendor, "invalid provider protocol vendor path")
    path = studio / vendor
    require(path.is_file() and not path.is_symlink(), "regular vendored provider protocol required")
    with path.open("rb") as stream:
        raw = stream.read(PROTOCOL_LIMIT + 1)
    require(0 < len(raw) <= PROTOCOL_LIMIT and len(raw) == pin["bytes"],
            "vendored provider protocol byte count differs from pin")
    require(hashlib.sha256(raw).hexdigest() == pin["sha256"] and
            hashlib.sha1(b"blob %d\0" % len(raw) + raw).hexdigest() == pin["git_blob"],
            "vendored provider protocol digest differs from pin")
    return raw


def admitted_provider_protocol(root):
    try:
        expected = pinned_protocol_bytes()
    except (OSError, ValueError, KeyError, TypeError):
        return {"state": "invalid", "version": None, "supported": None,
                "reason": "local provider protocol integrity pin is unavailable or invalid"}
    return provider_protocol(root, expected_bytes=expected)


def discovery(runner, root, pin):
    rev = checkout(runner, root, pin)
    providers = {}
    containment = None
    for name, (origin, deps) in PROFILES.items():
        missing = [d for d in deps if not shutil.which(d)]
        if not (root / SOURCE_PATHS[name]).is_file():
            missing.append("source:" + SOURCE_PATHS[name])
        if name in P01_PROFILES:
            for path in ("src/engineering/simulation/p01_project.py",
                         "src/engineering/simulation/p01_live.py",
                         "src/engineering/simulation/p01_retained.py",
                         "simulation/renode/run-p01-hpc.sh",
                         "build/p01-network-evidence/images.sha256",
                         "build/p01-hpc-evidence/images.sha256"):
                if not (root / path).is_file():
                    missing.append("source or provisioned artifact:" + path)
        if name in FIRMWARE and not missing:
            if containment is None:
                containment = namespace_ready(runner, root)
            if not containment:
                missing.append("working PID/network namespace containment")
            elif name in P01_PROFILES and not p01_namespace_device_ready(runner, root):
                missing.append("admitted TAP device inside existing containment")
        providers[name] = {"mode": "replay" if name == "renode-capture" else "batch", "origin": origin,
                           "execution_mode": "recorded" if name == "renode-capture" else ("emulated" if name in FIRMWARE or name == "qemu-vectors" else "native-host"),
                           "health": "unavailable" if missing else "unknown", "missing": missing,
                           "step": False, "stimulus": False, "reset": False,
                           "batch_stimulus": {"request_value": {"minimum": 0, "maximum": 100, "default": 50}} if name == "native-core-scenario" else None}
    return {"source_revision": rev, "provider_protocol": admitted_provider_protocol(root),
            "providers": providers, "unavailable": BLOCKED, "acceptance": "NOT RUN"}


def python_call(runner, root, code, *args, contained=False, env=None):
    # -I ignores user PYTHONPATH; the operator-selected clean checkout is trusted.
    prefix = "import sys,json; sys.path[:0]=[sys.argv[1]+'/src',sys.argv[1]]; "
    argv = [sys.executable, "-I", "-B", "-c", prefix + code, str(root), *map(str, args)]
    return json.loads(runner.run(namespace_command(argv) if contained else argv, root, env=env))


def sealed(envelope, schema):
    require(type(envelope) is dict and set(envelope) == {"record", "record_sha256"}, "invalid provider envelope")
    record = envelope["record"]
    require(record.get("schema") == schema and fingerprint(record) == envelope["record_sha256"], "provider evidence mismatch")
    require(record.get("acceptance") == "NOT RUN", "unsupported acceptance claim")
    return record


def host_tests(runner, root, output, guests):
    path = "simulation/providers/runtime-qemu" if guests else "src/runtime/core/tests"
    targets = ["host_guest", "test_provider"] if guests else ["test_execution", "test_core", "test_native_app"]
    cases = ["guest_protocol_negative", "qemu_guest_protocol_host"] if guests else ["host_execution", "portable_core", "native_app"]
    build = output / "build"
    runner.run(["cmake", "-S", str(root / path), "-B", str(build), "-DCMAKE_BUILD_TYPE=Release"], root)
    runner.run(["cmake", "--build", str(build), "--parallel", "2", "--target", *targets], root)
    artifacts = targets + ([] if guests else ["libnative_observation.so"])
    hashes = {name: file_hash(build / name) for name in artifacts}
    cache = (build / "CMakeCache.txt").read_text(encoding="utf-8")
    toolchain = {}
    for language in ("C", "CXX"):
        match = re.search(r"^CMAKE_" + language + r"_COMPILER:FILEPATH=(.+)$", cache, re.M)
        require(match is not None, "compiler identity missing from CMake cache")
        compiler = Path(match.group(1)).resolve()
        toolchain[language] = {"sha256": file_hash(compiler), "version": runner.run([str(compiler), "--version"], root).decode("utf-8").splitlines()[0]}
    junit = output / "ctest.xml"
    log = runner.run(["ctest", "--test-dir", str(build), "--output-on-failure", "--no-tests=error", "--timeout", "120", "-R", "^(" + "|".join(cases) + ")$", "--output-junit", str(junit)], root)
    require(junit.stat().st_size <= LIMIT, "CTest evidence too large")
    tests = ET.parse(junit).getroot().findall(".//testcase")
    require(sorted(t.attrib.get("name") for t in tests) == sorted(cases), "unexpected CTest inventory")
    require(all(t.attrib.get("status") == "run" and not any(t.find(tag) is not None for tag in ("failure", "error", "skipped")) for t in tests), "CTest did not execute successfully")
    require(hashes == {name: file_hash(build / name) for name in artifacts}, "native executable changed")
    (output / "ctest.log").write_bytes(log)
    return {"tests": [{"name": t.attrib["name"], "result": "PASS"} for t in tests],
            "artifacts_sha256": hashes, "toolchain": toolchain, "junit_sha256": file_hash(junit),
            "cmake_cache_sha256": file_hash(build / "CMakeCache.txt"), "acceptance": "NOT RUN"}



def measured_native_batch(runner, argv, cwd):
    """Measure a single fixed native invocation in the dedicated Linux worker.

    RUSAGE_CHILDREN includes reaped descendants, not per-core or ECU counters.
    The window includes launch, I/O drain and cleanup. Compiler and discovery
    executions are outside the measured interval. No lifetime RSS is attributed
    to this invocation because the cumulative peak can include earlier children.
    """
    import resource
    before = resource.getrusage(resource.RUSAGE_CHILDREN)
    start = time.monotonic_ns()
    stdout = runner.run(argv, cwd)
    elapsed = time.monotonic_ns() - start
    after = resource.getrusage(resource.RUSAGE_CHILDREN)
    counters = {
        "schema": "zarc-studio.native-batch-host-usage/1",
        "scope": "LINUX_REAPED_CHILDREN_DURING_SINGLE_NATIVE_INVOCATION",
        "clock": "HOST_MONOTONIC_NS",
        "elapsed_ns": elapsed,
        "user_us": round(after.ru_utime * 1000000) - round(before.ru_utime * 1000000),
        "system_us": round(after.ru_stime * 1000000) - round(before.ru_stime * 1000000),
        "minor_faults": after.ru_minflt - before.ru_minflt,
        "major_faults": after.ru_majflt - before.ru_majflt,
        "voluntary_switches": after.ru_nvcsw - before.ru_nvcsw,
        "involuntary_switches": after.ru_nivcsw - before.ru_nivcsw,
        "acceptance": "NOT RUN",
    }
    require(0 < elapsed <= 1810 * 10**9 and
            all(0 <= counters[k] <= 2**53 - 1 for k in (
                "user_us", "system_us", "minor_faults", "major_faults",
                "voluntary_switches", "involuntary_switches")),
            "invalid native host resource counters")
    return stdout, counters

def native_service(runner, root, output):
    core = root / "src/runtime/core"
    fixture = Path(__file__).parent / "fixtures/native_service.c"
    inputs = [fixture, core / "src/guest_lifecycle.c", core / "src/someip_service.c"]
    compiler = Path(shutil.which("cc")).resolve()
    headers = [core / "include/zarc" / name for name in ("core.h", "guest_lifecycle.h", "someip_service.h")]
    hashes = {p.name: file_hash(p) for p in inputs + headers}
    compiler_hash = file_hash(compiler)
    compiler_version = runner.run([str(compiler), "--version"], root).decode("utf-8").splitlines()[0]
    binary = output / "native-service"
    runner.run([str(compiler), "-std=c11", "-Wall", "-Wextra", "-Werror", "-O2", "-I", str(core / "include"), *map(str, inputs), "-o", str(binary)], root)
    executable_hash = file_hash(binary)
    stdout, host_usage = measured_native_batch(runner, [str(binary)], root)
    record = json.loads(stdout)
    frames = record.get("frames")
    require(record.get("schema") == "zarc-studio.native-service/1" and record.get("acceptance") == "NOT RUN" and type(frames) is list and len(frames) == 3, "native scenario output invalid")
    expected = [(0, 1, 1, True, True, True, 0, 0), (1, 1, 2, False, False, False, 1, 1), (2, 1, 2, True, True, True, 1, 1)]
    fields = ("sequence", "controller_epoch", "guest_epoch", "session", "snapshot", "service_available", "restarts", "service_expiries")
    require([tuple(f[k] for k in fields) for f in frames] == expected and all(f["availability_mask"] == 11 for f in frames), "native observation oracle mismatch")
    require(hashes == {p.name: file_hash(p) for p in inputs + headers} and file_hash(binary) == executable_hash and file_hash(compiler) == compiler_hash, "build identity changed")
    record.update(source_sha256=hashes, compiler_sha256=compiler_hash, compiler_version=compiler_version, binary_sha256=executable_hash, host_batch_usage=host_usage)
    return record, {"frames": frames, "host_batch_usage": host_usage, "stimuli": ["start controller and guest; offer and subscribe", "restart guest; expire service offer", "reopen session; reoffer service"], "scope": "logical host/guest lifecycle and service discovery; no wire or physical ECU"}


def native_guest_pair(runner, root, output):
    provider = root / "simulation/providers/runtime-qemu"
    include = root / "src/runtime/core/include"
    fixture = Path(__file__).parent / "fixtures/native_guest_pair.cpp"
    sources = [fixture, provider / "host_guest.c", provider / "guest.c", provider / "grant_protocol.h", provider / "provider.hpp"]
    hashes = {p.name: file_hash(p) for p in sources}
    cc = Path(shutil.which("cc")).resolve()
    cxx = Path(shutil.which("c++")).resolve()
    toolchain = {str(p.name): {"sha256": file_hash(p), "version": runner.run([str(p), "--version"], root).decode("utf-8").splitlines()[0]} for p in (cc, cxx)}
    guest, binary = output / "host_guest", output / "native-guest-pair"
    runner.run([str(cc), "-std=c11", "-Wall", "-Wextra", "-Wpedantic", "-Werror", "-UNDEBUG", "-O2", str(sources[1]), str(sources[2]), "-o", str(guest)], root)
    runner.run([str(cxx), "-std=c++17", "-Wall", "-Wextra", "-Wpedantic", "-Werror", "-UNDEBUG", "-O2", "-pthread", "-I", str(provider), "-I", str(include), str(fixture), "-o", str(binary)], root)
    artifacts = {p.name: file_hash(p) for p in (guest, binary)}
    record = json.loads(runner.run([str(binary), str(guest)], root))
    frames = record.get("frames")
    require(record.get("schema") == "zarc-studio.native-guest-pair/1" and record.get("acceptance") == "NOT RUN" and type(frames) is list and len(frames) == 3, "guest pair output invalid")
    require([f["sequence"] for f in frames] == [0, 1, 2] and [f["b_observed_value"] for f in frames] == [10752]*3 and [f["a_available"] for f in frames] == [True, True, False] and all(f["b_available"] is True for f in frames), "guest pair observation mismatch")
    require(frames[0]["a_epoch"] != frames[1]["a_epoch"] and frames[0]["b_epoch"] == frames[1]["b_epoch"] == frames[2]["b_epoch"], "guest independence mismatch")
    require(hashes == {p.name: file_hash(p) for p in sources} and artifacts == {p.name: file_hash(p) for p in (guest, binary)}, "guest source or artifact changed")
    record.update(source_sha256=hashes, artifacts_sha256=artifacts, toolchain=toolchain)
    return record, {"frames": frames, "stimuli": ["send fixed value 42 to guest b", "restart guest a independently", "stop guest a; advance guest b"], "scope": "two actual local host guest processes; not target QEMU execution"}


def build_core_scenario(runner, root, output, *, debug=False):
    """Compile the actual portable runtime and the existing fixed host harness."""
    core = root / "src/runtime/core"
    fixture = Path(__file__).parent / "fixtures/native_core_scenario.c"
    inputs = [fixture, core / "src/core.c", core / "include/zarc/core.h"]
    require(shutil.which("cc") is not None, "C compiler unavailable")
    cc = Path(shutil.which("cc")).resolve()
    pins = {p.name: file_hash(p) for p in inputs}
    compiler_pin = file_hash(cc)
    version = runner.run([str(cc), "--version"], root).decode("utf-8").splitlines()[0]
    binary = output / "native-core-scenario"
    runner.run([str(cc), "-std=c11", "-Wall", "-Wextra", "-Werror", "-pedantic",
                *(["-g", "-O0"] if debug else []),
                "-I", str(core / "include"), str(inputs[1]), str(fixture), "-o", str(binary)], root)
    binary_pin = file_hash(binary)
    return binary, inputs, cc, pins, compiler_pin, version, binary_pin


def core_scenario(runner, root, output, value):
    require(type(value) is int and 0 <= value <= 100, "batch value must be 0..100")
    binary, inputs, cc, pins, compiler_pin, version, binary_pin = build_core_scenario(runner, root, output)
    stdout, host_usage = measured_native_batch(runner, [str(binary), str(value)], root)
    frames = [json.loads(line) for line in stdout.splitlines()]
    expected = [
        {"event":"composed","ready":False,"services":[0,0]},
        {"event":"started","ready":True,"services":[1,1]},
        {"event":"request-admitted","value":value,"result":0,"request_id":1,"repeat":False},
        {"event":"request-repeated","repeat":True,"result":0},
        {"event":"queue-delivery","code":42,"sequence":1,"epoch":1,"timestamp_ms":12},
        {"event":"faulted","ready":False,"services":[3,3]},
        {"event":"stopped","ready":False,"services":[0,0]}]
    require(frames == expected, "native runtime observation mismatch")
    require(pins == {p.name: file_hash(p) for p in inputs} and compiler_pin == file_hash(cc)
            and binary_pin == file_hash(binary), "native build identity changed")
    (output / "native.stdout.jsonl").write_bytes(stdout)
    record = {"schema": "zarc-studio.native-core-scenario/1", "frames": frames,
              "stimulus": {"request_value": value}, "source_sha256": pins,
              "compiler_sha256": compiler_pin, "compiler_version": version,
              "binary_sha256": binary_pin, "stdout_sha256": file_hash(output / "native.stdout.jsonl"),
              "host_batch_usage": host_usage, "acceptance": "NOT RUN"}
    return record, {"frames": frames, "host_batch_usage": host_usage, "stimulus": record["stimulus"], "binary_sha256": binary_pin,
                    "scope": "two logical services in actual portable runtime; no physical wire"}


def native_firmware(runner, root, profile, output, args):
    require(namespace_ready(runner, root), "working PID/network namespace containment required")
    require(args.workspace and args.sdk and DIGEST.fullmatch(args.binary_sha256 or ""), "trusted workspace, SDK and emulator digest required")
    workspace, sdk = (Path(p).resolve(strict=True) for p in (args.workspace, args.sdk))
    require((workspace / ".west").is_dir() and (sdk / "sdk_version").read_text(encoding="utf-8").strip() == "0.17.2", "pinned Zephyr SDK/workspace required")
    require(all(output != p and p not in output.parents for p in (workspace, sdk)), "output must be outside toolchains")
    zephyr = workspace / "zephyr"
    checkout(runner, zephyr, ZEPHYR_PIN)
    renode = profile == "renode-native"
    board = "nucleo_h743zi" if renode else args.board
    compiler = sdk / ("riscv64-zephyr-elf/bin/riscv64-zephyr-elf-gcc" if board == "qemu_riscv32" else "arm-zephyr-eabi/bin/arm-zephyr-eabi-gcc")
    emulator = Path(shutil.which("renode") or "") if renode else Path(args.binary or "")
    require(emulator.is_absolute(), "trusted absolute emulator path required")
    emulator = emulator.resolve(strict=True)
    require(os.access(emulator, os.X_OK) and file_hash(emulator) == args.binary_sha256, "emulator executable identity mismatch")
    if not renode:
        with emulator.open("rb") as stream:
            require(stream.read(4) == b"\x7fELF", "native QEMU ELF executable required")
    env = dict(os.environ, ZEPHYR_BASE=str(zephyr), ZEPHYR_SDK_INSTALL_DIR=str(sdk), ZEPHYR_TOOLCHAIN_VARIANT="zephyr")
    # Validate selected local tool identities under the same network/PID
    # namespace used by the provider. No dependency fetch is attempted.
    tools = {"emulator": emulator, "compiler": compiler.resolve(strict=True),
             "west": Path(shutil.which("west")).resolve()}
    if renode:
        tools["renode-test"] = Path(shutil.which("renode-test")).resolve()
    identity = {k: {"sha256": file_hash(p)} for k,p in tools.items()}
    for key in ("emulator", "compiler", "west"):
        identity[key]["version"] = runner.run(namespace_command([str(tools[key]), "--version"]), root, env=env).decode("utf-8", errors="replace")[:4096].strip()
    require(not renode or re.search(r"\b1\.17\.1\b", identity["emulator"]["version"]), "Renode 1.17.1 required")
    # Never leave a cancelled upstream QEMU worktree registered in the user's
    # repository. Its own worktrees belong to this disposable, independent
    # clone, created only from the selected local source.
    copy = output / "isolated-source"
    runner.run(["git", "clone", "--local", "--no-hardlinks", "--no-checkout", "--", str(root), str(copy)], root)
    runner.run(["git", "checkout", "--detach", args.commit], copy)
    checkout(runner, copy, args.commit)
    native = output / "native"
    if renode:
        code = ("from pathlib import Path; from engineering.simulation.provider_session import ProviderSession; "
                "p=Path(sys.argv[1]); s=ProviderSession(); "
                "s.configure('renode-native',{'source_root':p,'zephyr_workspace':sys.argv[2],"
                "'output_dir':sys.argv[3],'variant':sys.argv[4],"
                "'topology':json.loads((p/'simulation/vehicle/topology-reference.json').read_text(encoding='utf-8')),"
                "'coverage':json.loads((p/'simulation/vehicle/coverage-matrix.json').read_text(encoding='utf-8'))}); "
                "print(json.dumps(s.run_batch(),allow_nan=False))")
        raw = python_call(runner, copy, code, workspace, native, args.variant, contained=True, env=env)
    else:
        code = ("from engineering.simulation.provider_session import ProviderSession; s=ProviderSession(); "
                "s.configure('qemu-native',{'source_root':sys.argv[1],'zephyr_workspace':sys.argv[2],"
                "'output':sys.argv[3],'sdk':sys.argv[4],'binary':sys.argv[5],"
                "'source_commit':sys.argv[6],'board':sys.argv[7]}); print(json.dumps(s.run_batch(),allow_nan=False))")
        raw = python_call(runner, copy, code, workspace, native, sdk, emulator, args.commit, args.board, contained=True, env=env)
    require(raw.get("schema") == "zarc.provider-session/1" and raw.get("state") == "COMPLETED" and raw.get("provider_mode") == ("renode-native" if renode else "qemu-native") and raw.get("acceptance") == "NOT RUN", "native provider session did not complete")
    report = raw["batch_report"]
    require(report.get("acceptance") == "NOT RUN", "unsupported acceptance claim")
    if renode:
        require(report.get("schema") == "zarc.native-provider-execution/1" and report.get("variant") == args.variant and report.get("replay", {}).get("logical_state") == "MATCH", "native Renode replay mismatch")
        require(fingerprint({k:v for k,v in report.items() if k != "execution_sha256"}) == report["execution_sha256"], "native Renode report digest mismatch")
        require(set(report["firmware"]) == ROLES and set(report["capture_sha256"]) == {"a", "b"}, "Renode inventory mismatch")
        for role, item in report["firmware"].items():
            expected = f"build/vehicle/{role}/zephyr/zephyr.elf"
            require(item["path"] == expected and file_hash(native / "runner" / expected) == item["sha256"], "Renode firmware digest mismatch")
        for run in ("a", "b"):
            require(set(report["capture_sha256"][run]) == ROLES, "Renode role inventory mismatch")
            for role in ROLES:
                require(file_hash(native / "runner" / "build/vehicle-evidence" / run / (role + ".uart")) == report["capture_sha256"][run][role] == report["observations"][run]["nodes"][role]["sha256"], "Renode capture digest mismatch")
        observed = {"runs": report["observations"], "firmware": report["firmware"], "replay": report["replay"]}
    else:
        require(report.get("schema") == "zarc.qemu-native-provider/1" and report.get("native_result") == "PASS" and report.get("source_commit") == args.commit and report.get("board") == args.board and report.get("qemu_sha256") == args.binary_sha256 and report.get("zephyr_commit") == ZEPHYR_PIN, "native QEMU report identity mismatch")
        require(file_hash(native / "build/zephyr/zephyr.elf") == report["elf_sha256"] and file_hash(native / "uart.txt") == report["uart_sha256"], "native QEMU retained artifact mismatch")
        observed = {"observations": report["observations"], "board": report["board"], "elf_sha256": report["elf_sha256"], "uart_sha256": report["uart_sha256"]}
    checkout(runner, copy, args.commit)
    checkout(runner, zephyr, ZEPHYR_PIN)
    require(all(file_hash(p) == identity[k]["sha256"] for k,p in tools.items()), "native tool identity changed")
    raw["bridge_provenance"] = {"zephyr_commit": ZEPHYR_PIN, "sdk_version": "0.17.2", "tools": identity,
                                "containment": "PID_AND_NETWORK_NAMESPACE", "source_commit": args.commit}
    return raw, observed


def native_grant(runner, root, profile, output, args):
    require(namespace_ready(runner, root), "working PID/network namespace containment required")
    require(args.grant_config, "trusted grant toolchain configuration required")
    config = read_json(Path(args.grant_config))
    lockstep = profile == "runtime-lockstep"
    fields = {"workspace", "sdk", "arm", "arm_sha256"}
    if lockstep:
        fields |= {"riscv", "riscv_sha256", "renode", "renode_sha256", "registry", "registry_sha256", "silkit_prefix", "renode_client"}
    require(type(config) is dict and set(config) == fields, "invalid grant toolchain configuration")
    def trusted_path(key):
        value = config[key]
        require(type(value) is str and Path(value).is_absolute(), "trusted absolute toolchain path required")
        return Path(value).resolve(strict=True)
    workspace, sdk = trusted_path("workspace"), trusted_path("sdk")
    require((workspace / ".west").is_dir() and (sdk / "sdk_version").read_text(encoding="utf-8").strip() == "0.17.2", "pinned SDK/workspace required")
    checkout(runner, workspace / "zephyr", ZEPHYR_PIN)
    pins = {}
    tools = {}
    for key in ("arm", "riscv", "renode", "registry") if lockstep else ("arm",):
        path = trusted_path(key)
        expected = config[key+"_sha256"]
        require(type(expected) is str and DIGEST.fullmatch(expected) and os.access(path, os.X_OK) and file_hash(path) == expected, "native grant tool digest mismatch: "+key)
        if key in ("arm", "riscv"):
            with path.open("rb") as stream:
                require(stream.read(4) == b"\x7fELF", "native emulator ELF required")
        tools[key], pins[key] = path, expected
    copy = output / "isolated-source"
    require(all(output != path and path not in output.parents for path in (workspace, sdk)), "output must be outside toolchains")
    runner.run(["git", "clone", "--local", "--no-hardlinks", "--no-checkout", "--", str(root), str(copy)], root)
    runner.run(["git", "checkout", "--detach", args.commit], copy)
    checkout(runner, copy, args.commit)
    env = dict(os.environ, ZEPHYR_BASE=str(workspace / "zephyr"), ZEPHYR_SDK_INSTALL_DIR=str(sdk),
               ZEPHYR_TOOLCHAIN_VARIANT="zephyr", ZARC_EXPECTED_COMMIT=args.commit, WEST_WORKSPACE=str(workspace),
               QEMU_BINARY=str(tools["arm"]), PYTHONDONTWRITEBYTECODE="1")
    def contained(argv, cwd):
        return runner.run(namespace_command(list(map(str,argv))), cwd, env=env)
    if lockstep:
        client = trusted_path("renode_client")
        prefix = trusted_path("silkit_prefix")
        client_root = Path(runner.run(["git","rev-parse","--show-toplevel"],client).decode("utf-8").strip()).resolve()
        require(client == client_root / "tools/external_control_client", "select pinned Renode external-control client")
        checkout(runner, client_root, "e91f8232b77f0b73d8f0804da6d2b231be4af046")
        require(tools["registry"].parent.parent == prefix and (prefix / "lib").is_dir(), "registry must belong to selected SIL Kit package")
        require(tools["arm"].parent == tools["riscv"].parent and tools["arm"].name == "qemu-system-arm" and tools["riscv"].name == "qemu-system-riscv32", "co-located named ARM/RV32 tools required")
        require(shutil.which("renode-test") is not None and Path(shutil.which("renode-test")).resolve().parent == tools["renode"].parent, "Renode test launcher must belong to selected distribution")
        test_tool = tools["renode"].parent / "renode-test"
        pins["renode_test"] = file_hash(test_tool)
        tools["renode_test"] = test_tool
        version = contained([tools["renode"],"--version"],copy).decode("utf-8")
        require(re.search(r"\b1\.17\.1\b", version), "Renode 1.17.1 required")
        env.update(REGISTRY=str(tools["registry"]), QEMU_RISCV32_BINARY=str(tools["riscv"]),
                   RENODE_CLIENT=str(client), SILKIT_PREFIX=str(prefix),
                   LD_LIBRARY_PATH=str(prefix / "lib"),
                   PATH=str(tools["renode"].parent)+os.pathsep+env.get("PATH",""))
        build = copy / "build"
        evidence = build / "lockstep-evidence"
        evidence.mkdir(parents=True)
        for folder, source, digestname in (
            ("lockstep-firmware","simulation/renode/firmware","elf.sha256"),
            ("lockstep-data-firmware","simulation/renode/peripherals/silkit","data-elf.sha256")):
            contained(["west","build","-p","always","-b","nucleo_h743zi",copy/source,"-d",build/folder],workspace)
            elf = build/folder/"zephyr/zephyr.elf"
            (evidence/digestname).write_text(file_hash(elf)+"  "+str(elf)+"\n")
        # Use the exact upstream campaign for compilation, actual isolated
        # runtime execution and its own verification, not a local model.
        (output/"build.log").write_bytes(contained(["bash",copy/"simulation/providers/runtime-lockstep/run-native.sh"],copy))
        (output/"execute.log").write_bytes(contained(["bash",copy/"simulation/providers/runtime-lockstep/run-native-isolated.sh"],copy))
        native = build/"runtime-native-evidence"
        report = read_json(native/"summary.json")
        require(report.get("source_commit")==args.commit and report.get("selected_native_campaign")=="PASS" and report.get("acceptance")=="NOT RUN" and report.get("full_completion") is False,"upstream synchronized campaign incomplete")
        require(report["clock"]=={"grants":10,"last_ns":500000000} and set(report["native_app"])=={"qemu_cortex_m3","qemu_riscv32"},"synchronized campaign inventory mismatch")
        inventory=report["artifacts_sha256"]
        require(type(inventory) is dict and 1<=len(inventory)<=64,"invalid synchronized evidence inventory")
        for name,digest in inventory.items():
            path=(copy/name).resolve(strict=True)
            require(path.is_relative_to(build) and DIGEST.fullmatch(digest) and file_hash(path)==digest,"synchronized artifact digest mismatch")
        checkout(runner, client_root, "e91f8232b77f0b73d8f0804da6d2b231be4af046")
        observed={"clock":report["clock"],"combined":report["combined"],"native_app":report["native_app"],"qemu_time_domain":report["qemu_time_domain"],"scope":report["scope"]}
    else:
        build=output/"build"
        provider=copy/"simulation/providers/runtime-qemu"
        contained(["cmake","-S",provider,"-B",build,"-DCMAKE_BUILD_TYPE=Release"],copy)
        contained(["cmake","--build",build,"--parallel","2","--target","test_provider"],copy)
        target=output/"guest-build"
        (output/"firmware-build.log").write_bytes(contained(["west","build","-p","always","-b","qemu_cortex_m3",provider/"firmware","-d",target],workspace))
        elf=target/"zephyr/zephyr.elf"
        test=build/"test_provider"
        fixture=Path(__file__).parent/"fixtures/native_qemu_pair.cpp"
        pair=output/"native-qemu-pair"
        compiler=Path(shutil.which("c++")).resolve()
        inputs={"fixture":fixture,"provider":provider/"provider.hpp","compiler":compiler,"firmware":elf,"upstream_test":test}
        hashes={key:file_hash(value) for key,value in inputs.items()}
        contained([compiler,"-std=c++17","-Wall","-Wextra","-Wpedantic","-Werror","-UNDEBUG","-O2","-pthread","-I",provider,"-I",copy/"src/runtime/core/include",fixture,"-o",pair],copy)
        pair_hash=file_hash(pair)
        # Native upstream test covers admission, grants, reset and the
        # independent two-guest lifecycle. Retain the actual pair observations.
        (output/"qemu-target.log").write_bytes(contained([test,"--qemu",tools["arm"],elf],copy))
        stdout=contained([pair,tools["arm"],elf],copy)
        require(len(stdout)<=65536,"native grant output too large")
        (output/"native-qemu-pair.json").write_bytes(stdout)
        report=json.loads(stdout)
        frames=report.get("frames")
        require(report.get("schema")=="zarc-studio.native-qemu-pair/1" and report.get("acceptance")=="NOT RUN" and type(frames) is list and len(frames)==3,"invalid native QEMU pair report")
        require([f["sequence"] for f in frames]==[0,1,2] and [f["b_observed_value"] for f in frames]==[10752]*3 and [f["a_available"] for f in frames]==[True,True,False] and all(f["b_available"] is True for f in frames),"QEMU pair oracle mismatch")
        require(frames[0]["a_epoch"]!=frames[1]["a_epoch"] and frames[0]["b_epoch"]==frames[1]["b_epoch"]==frames[2]["b_epoch"],"QEMU guest independence mismatch")
        require(hashes=={key:file_hash(value) for key,value in inputs.items()} and file_hash(pair)==pair_hash,"native grant artifact changed")
        report.update(upstream_test="PASS", artifact_sha256=hashes, pair_sha256=pair_hash,
                      stdout_sha256=file_hash(output/"native-qemu-pair.json"),
                      retained_log_sha256={name: file_hash(output/name)
                                           for name in ("firmware-build.log", "qemu-target.log")})
        observed={"frames":frames,"upstream_test":"PASS","scope":"two actual ARM QEMU guests; guest logical grants, not hardware clock"}
    require(all(file_hash(path)==pins[key] for key,path in tools.items()),"grant tool identity changed")
    checkout(runner, workspace/"zephyr", ZEPHYR_PIN)
    require(runner.run(["git","rev-parse","HEAD"],copy).decode("utf-8").strip()==args.commit and not runner.run(["git","status","--porcelain","--untracked-files=no"],copy).strip(),"isolated source changed")
    return {"record":report,"source_commit":args.commit,"tool_sha256":pins,"zephyr_commit":ZEPHYR_PIN,"sdk_version":"0.17.2","containment":"PID_AND_NETWORK_NAMESPACE","acceptance":"NOT RUN"}, observed


def native_p01(runner, root, output, args):
    """Run only the existing short native project inside existing containment."""
    require(namespace_ready(runner, root), "working PID/network namespace containment required")
    project = args.p01_project
    pin = args.p01_project_sha256
    require(project and project.is_absolute() and project.is_file() and not project.is_symlink()
            and type(pin) is str and DIGEST.fullmatch(pin), "trusted pinned P01 project required")
    with project.open("rb") as stream:
        raw = stream.read(P01_PROJECT_LIMIT + 1)
    require(0 < len(raw) <= P01_PROJECT_LIMIT and hashlib.sha256(raw).hexdigest() == pin,
            "P01 project digest or size mismatch")
    retained = output / "project-input.json"
    with retained.open("xb") as stream:
        stream.write(raw)
    # Reserve time for the existing native runner's process cleanup. Never
    # extend the outer supervisor deadline or retry outside containment.
    remaining = int(runner.deadline - time.monotonic()) - 25
    require(remaining >= 30, "insufficient time for native P01 campaign and cleanup")
    code = (
        "from pathlib import Path; "
        "from engineering.simulation.p01_project import read; "
        "from engineering.simulation.p01_demo import P01Demo, require; "
        "from engineering.simulation.p01_live import run_observed; "
        "from engineering.simulation.p01_retained import verify_retained; "
        "from engineering.simulation.lockstep_native_campaign import digest, canonical; "
        "root=Path(sys.argv[1]); commit=sys.argv[2]; output=Path(sys.argv[3]); project=Path(sys.argv[4]); "
        "selected=read(project,root,commit); plan=selected['scenario']; "
        "require(plan is None or plan['schema']=='zarc.p01-demand/1','short P01 project required'); "
        "demo=P01Demo(root,commit,output,int(sys.argv[5]),project=project); "
        "require(demo.project==selected,'P01 project changed during admission'); "
        "report=run_observed(demo,output.parent/'live.json',sys.argv[6]); require(report['state']=='COMPLETED','native P01 did not complete'); "
        "pin=digest(canonical(report)+b'\\n'); "
        "print(json.dumps(verify_retained(output,root,commit,pin),allow_nan=False))")
    run = output / "run"
    review = python_call(runner, root, code, args.commit, run, retained, remaining, pin, contained=True)
    require(type(review) is dict and review.get("schema") == "zarc.p01-retained-campaign-review/1"
            and review.get("source_commit") == args.commit and review.get("reported_native_execution") == "PASS_SCOPED"
            and review.get("retained_projection") == review.get("raw_capture_inventory") == "MATCH_SCOPED"
            and review.get("acceptance") == "NOT RUN" and type(review.get("observed_grants")) is int
            and 1 <= review["observed_grants"] <= 32, "invalid retained P01 review")
    campaign = read_json(run / "campaign.json")
    campaign_pin = file_hash(run / "campaign.json")
    project_pin = file_hash(run / "project.json")
    require(review.get("campaign_sha256") == campaign_pin and review.get("run_id") == campaign.get("run_id")
            and campaign.get("project_sha256") == project_pin
            and file_hash(retained) == pin, "native P01 retained input or campaign mismatch")
    frames = campaign["observations"]["projection"]["frames"]
    require(type(frames) is list and len(frames) == review["observed_grants"], "native P01 frame count mismatch")
    return {"schema": "zarc-studio.native-p01/1", "source_commit": args.commit,
            "project_input_sha256": pin, "project_sha256": project_pin,
            "campaign_sha256": campaign_pin, "review": review,
            "containment": "PID_AND_NETWORK_NAMESPACE", "acceptance": "NOT RUN"}, {
            "frames": frames, "project_sha256": project_pin, "campaign_sha256": campaign_pin, "scope": P01_SCOPE}


def native_p01_sustained(runner, root, output, args):
    """Run the existing native acquisition/record/replay path in containment."""
    require(namespace_ready(runner, root), "working PID/network namespace containment required")
    project, pin = args.p01_project, args.p01_project_sha256
    require(project and project.is_absolute() and project.is_file() and not project.is_symlink()
            and type(pin) is str and DIGEST.fullmatch(pin), "trusted pinned P01 project required")
    limit = 256 * 1024 + 32768
    with project.open("rb") as stream:
        raw = stream.read(limit + 1)
    require(0 < len(raw) <= limit and hashlib.sha256(raw).hexdigest() == pin,
            "sustained project digest or size mismatch")
    retained = output / "project-input.json"
    with retained.open("xb") as stream:
        stream.write(raw)
    remaining = int(runner.deadline - time.monotonic()) - 120
    require(remaining >= 30, "insufficient time for sustained campaign and cleanup")
    code = (
        "from pathlib import Path; "
        "from engineering.simulation.p01_project import read; "
        "from engineering.simulation.studio_native_soak import run,SCHEMA; "
        "from engineering.simulation.p01_live import publish; "
        "from engineering.simulation.p01_demo import require; "
        "root=Path(sys.argv[1]); commit=sys.argv[2]; out=Path(sys.argv[3]); "
        "project=Path(sys.argv[4]); pin=sys.argv[5]; "
        "selected=read(project,root,commit); plan=selected['scenario']; "
        "require(plan is not None and plan['schema']==SCHEMA,'sustained schedule required'); "
        "progress=lambda n,total: publish(out.parent/'live-soak.json',"
        "{'schema':'zarc.p01-soak-progress/1','project_input_sha256':pin,"
        "'requested_grants':total,'observed_grants':n,'acceptance':'NOT RUN'}); "
        "result=run(root,commit,out,timeout=int(sys.argv[6]),project=project,project_sha256=pin,on_progress=progress); "
        "require(result['native_execution']==result['integrity']=='PASS_SCOPED','sustained native recording did not pass'); "
        "print(json.dumps(result,allow_nan=False))")
    soak = output / "soak"
    report = python_call(runner, root, code, args.commit, soak, retained, pin, remaining, contained=True)
    require(report == read_json(soak / "soak-report.json") and report.get("schema") == "zarc.studio-native-soak/1"
            and report.get("source_commit") == args.commit and report.get("project_input_sha256") == pin
            and report.get("native_execution") == report.get("integrity") == "PASS_SCOPED"
            and report.get("acceptance") == "NOT RUN", "invalid sustained native report")
    count = report.get("requested_grants")
    require(type(count) is int and 1 <= count <= 3600 and report.get("observed_grants") == count
            and report.get("rows") == count * 19 and report.get("observed_application_ms") == count * 1000
            and report.get("recording_sha256") == report.get("replay_sha256"), "incomplete sustained recording")
    hashes = {name: file_hash(soak / name) for name in ("recording.jsonl", "replay.jsonl")}
    require(hashes["recording.jsonl"] == hashes["replay.jsonl"] and file_hash(retained) == pin
            and file_hash(soak / "run/campaign.json") == report.get("campaign_sha256"),
            "sustained retained evidence mismatch")
    observed = {key: report[key] for key in ("requested_grants", "observed_grants", "rows",
        "observed_application_ms", "recording_sha256", "recording_bytes", "campaign_sha256", "project_input_sha256")}
    observed["recording_file_sha256"] = hashes["recording.jsonl"]
    if "host_usage" in report:
        observed["host_usage"] = report["host_usage"]
    if "grant_host_timing" in report or "one_hour_wall_clock_window" in report:
        timing = report.get("grant_host_timing")
        require(type(timing) is dict and "one_hour_wall_clock_window" in report,
                "Incomplete grant timing evidence")
        require(file_hash(soak / "run/native/plant-evidence/hpc/grant-host-timing.json") == timing.get("sha256"),
                "Retained grant timing digest differs")
        observed["grant_host_timing"] = timing
        observed["one_hour_wall_clock_window"] = report["one_hour_wall_clock_window"]
    return {"schema": "zarc-studio.native-p01-sustained/1", "report": report, "files": hashes,
            "containment": "PID_AND_NETWORK_NAMESPACE", "acceptance": "NOT RUN"}, observed


def execute(runner, root, profile, output, args):
    if profile == "p01-sustained":
        return native_p01_sustained(runner, root, output, args)
    if profile == "p01-native":
        return native_p01(runner, root, output, args)
    if profile in GRANT_PROFILES:
        return native_grant(runner, root, profile, output, args)
    if profile in FIRMWARE:
        return native_firmware(runner, root, profile, output, args)
    if profile == "native-core-scenario":
        return core_scenario(runner, root, output, 50 if args.value is None else args.value)
    if profile == "native-service":
        return native_service(runner, root, output)
    if profile == "host-guest-pair":
        return native_guest_pair(runner, root, output)
    if profile in ("native-core", "host-guests"):
        raw = host_tests(runner, root, output, profile == "host-guests")
        return raw, {"tests": raw["tests"]}
    if profile in ("host-vehicle", "host-socket"):
        socket = profile == "host-socket"
        name = "socket" if socket else "host"
        envelope = python_call(runner, root, f"from engineering.simulation.reference_{name}_campaign import run_{name}_campaign; print(json.dumps(run_{name}_campaign(),allow_nan=False))")
        outer = sealed(envelope, f"zarc.reference-{name}-campaign/1")
        host = sealed(outer["host_run"], "zarc.reference-host-campaign/1") if socket else outer
        require(host["host_execution"] == "COMPLETED" and host["comparison"] == "MATCH", "host execution not verified")
        frames = host["host_graph"]["record"]["graph_run"]["record"]["frames"]
        require(len(frames) == host["compared_frames"] and len(frames) > 0, "frame count mismatch")
        return envelope, {"frames": frames, "delivery": outer.get("delivery"), "binary_sha256": host["binary_sha256"], "compiler_sha256": host["compiler_sha256"], "source_sha256": host["source_sha256"]}
    if profile == "qemu-vectors":
        require(DIGEST.fullmatch(args.arm or "") and DIGEST.fullmatch(args.riscv or ""), "operator-pinned emulator digests required")
        raw = python_call(runner, root, "from pathlib import Path; from engineering.simulation.reference_qemu_campaign import run_qemu_campaign; print(json.dumps(run_qemu_campaign(Path(sys.argv[2]),{'arm-m3':sys.argv[3],'arm-m4':sys.argv[3],'riscv32':sys.argv[4]}),allow_nan=False))", output / "targets", args.arm, args.riscv)
        record = sealed(raw, "zarc.reference-qemu-campaign/1")
        require(record["target_execution"] == "COMPLETED" and set(record["executions"]) == {"arm-m3", "arm-m4", "riscv32"} and all(x["result"] == "PASS" and x["vectors_checked"] == 504 for x in record["executions"].values()), "QEMU execution incomplete")
        return raw, {"targets": record["executions"]}
    require(args.capture and args.pins, "recorded capture and independently selected digest file required")
    pins = read_json(Path(args.pins))
    require(type(pins) is dict and set(pins) == ROLES and all(type(v) is str and DIGEST.fullmatch(v) for v in pins.values()), "invalid capture digest inventory")
    raw = python_call(runner, root, "from pathlib import Path; from engineering.simulation.provider import RenodeArtifactProvider; print(json.dumps(RenodeArtifactProvider().observe(Path(sys.argv[2]),sys.argv[3])))", Path(args.capture).resolve(), args.variant)
    require(raw.get("acceptance") == "NOT RUN" and {k: v["sha256"] for k, v in raw["nodes"].items()} == pins, "capture digest mismatch")
    for role in ROLES:
        require(file_hash(Path(args.capture).resolve() / (role + ".uart")) == pins[role], "capture changed during validation")
    return raw, {"nodes": raw["nodes"], "producer_authentication": "NOT VERIFIED"}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("action", choices=("discover", "run"))
    p.add_argument("--source", required=True, type=Path)
    p.add_argument("--commit", required=True)
    p.add_argument("--profile", choices=PROFILES)
    p.add_argument("--output", type=Path)
    p.add_argument("--timeout", type=int, default=120)
    p.add_argument("--value", type=int)
    p.add_argument("--arm")
    p.add_argument("--riscv")
    p.add_argument("--grant-config", type=Path)
    p.add_argument("--p01-project", type=Path)
    p.add_argument("--p01-project-sha256")
    p.add_argument("--workspace", type=Path)
    p.add_argument("--sdk", type=Path)
    p.add_argument("--binary", type=Path)
    p.add_argument("--binary-sha256")
    p.add_argument("--board", choices=("qemu_cortex_m3", "qemu_riscv32"), default="qemu_cortex_m3")
    p.add_argument("--capture")
    p.add_argument("--pins")
    p.add_argument("--variant", choices=("baseline", "revised"), default="baseline")
    args = p.parse_args()
    cancelled = False
    owned_output = None
    studio_revision = None
    def on_signal(*_):
        nonlocal cancelled
        cancelled = True
    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGINT, on_signal)
    try:
        require(PIN.fullmatch(args.commit), "full source commit required")
        require(args.timeout <= 1800 or args.profile == "p01-sustained", "extended timeout requires sustained P01 profile")
        runner = Runner(args.timeout, lambda: cancelled)
        root = args.source.resolve(strict=True)
        info = discovery(runner, root, args.commit)
        if args.action == "discover":
            print(json.dumps(info))
            return 0
        require(args.profile and args.output, "profile and new output directory required")
        require(info["provider_protocol"]["state"] == "advertised",
                "admitted provider protocol required: " + str(info["provider_protocol"]["reason"]))
        require((args.p01_project is None and args.p01_project_sha256 is None) or args.profile in P01_PROFILES,
                "P01 project options belong only to P01 profiles")
        require(args.value is None or (args.profile == "native-core-scenario" and 0 <= args.value <= 100), "batch request value is admitted only by native-core-scenario (0..100)")
        require(not info["providers"][args.profile]["missing"], "required tools or source unavailable: " + ", ".join(info["providers"][args.profile]["missing"]))
        studio = Path(__file__).resolve().parents[1]
        studio_revision = checkout(runner, studio)
        output = args.output.resolve()
        require(not output.exists() and all(output != r and r not in output.parents for r in (root, studio)), "output must be new and outside both checkouts")
        output.mkdir(parents=False, mode=0o700)
        owned_output = output
        raw, observed = execute(runner, root, args.profile, output, args)
        checkout(runner, root, args.commit)
        checkout(runner, studio, studio_revision)
        runner.check()
        evidence = output / "provider.json"
        evidence.write_text(json.dumps(raw, sort_keys=True, allow_nan=False), encoding="utf-8")
        report = {"schema": "zarc-studio.runtime-session/1", "state": "COMPLETED", "profile": args.profile,
                  "origin": PROFILES[args.profile][0], "source_revision": args.commit, "studio_revision": studio_revision,
                  "health": "unknown" if args.profile == "renode-capture" else "ok", "health_scope": "session execution only; not physical health",
                  "provider_sha256": file_hash(evidence), "observations": observed, "acceptance": "NOT RUN"}
        result = json.dumps(report, allow_nan=False)
        require(len(result.encode()) <= LIMIT, "session result too large")
        (output / "session.json").write_text(result, encoding="utf-8")
        print(result)
        return 0
    except (Exception, KeyboardInterrupt) as exc:
        state = "CANCELLED" if isinstance(exc, (Cancelled, KeyboardInterrupt)) else "TIMED_OUT" if isinstance(exc, Deadline) else "FAILED"
        failure = {"schema": "zarc-studio.runtime-session/1", "state": state, "error": str(exc)[:2048],
                   "error_code": "TIMEOUT" if isinstance(exc, Deadline) else ("CANCELLED" if state == "CANCELLED" else "EXECUTION_FAILED"),
                   "profile": args.profile, "source_revision": args.commit, "studio_revision": studio_revision,
                   "health": "unavailable", "acceptance": "NOT RUN"}
        if owned_output is not None:
            try:
                (owned_output / "failure.json").write_text(json.dumps(failure), encoding="utf-8")
            except OSError:
                pass
        print(json.dumps(failure))
        return 130 if state == "CANCELLED" else 1


if __name__ == "__main__":
    sys.exit(main())
