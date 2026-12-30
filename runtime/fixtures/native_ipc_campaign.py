#!/usr/bin/env python3
"""Run the fixed upstream host-process IPC campaign on Linux."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = Path(__file__).resolve().with_name("native_ipc_session.cpp")


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(args, cwd, timeout=120):
    return subprocess.run([str(x) for x in args], cwd=cwd, check=True,
                          capture_output=True, timeout=timeout).stdout


def verify_checkout(source, revision):
    if not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("A full pinned source revision is required")
    if run(["git", "rev-parse", "HEAD"], source).decode().strip() != revision:
        raise ValueError("Source revision differs from pin")
    if run(["git", "status", "--porcelain"], source).strip():
        raise ValueError("Source checkout must be clean")


def validate_observation(data):
    expected = {"schema": "zarc-studio.native-ipc/1",
                "scope": "host-processes-with-upstream-ipc-admission",
                "firstValue": 10752, "recoveredValue": 4352, "queueLimit": 2,
                "fullRefused": True, "staleRefused": True, "submitted": 3,
                "acknowledged": 2, "restarts": 1, "rejected": 1,
                "peerEpochChanged": True, "consumerEpochPreserved": True,
                "acceptance": "NOT RUN"}
    if type(data) is not dict or set(data) != set(expected):
        raise ValueError("Invalid native IPC report fields")
    if any(type(data[k]) is not type(v) or data[k] != v for k, v in expected.items()):
        raise ValueError("Native IPC observations differ from the campaign oracle")


def campaign(source, revision, output):
    if platform.system() != "Linux":
        raise ValueError("The host guest provider requires Linux")
    source = source.resolve(strict=True)
    output = output.resolve()
    if output.exists() or output == source or source in output.parents or ROOT in output.parents:
        raise ValueError("Choose a new output file outside both checkouts")
    verify_checkout(source, revision)
    cc, cxx = shutil.which("cc"), shutil.which("c++")
    if not cc or not cxx:
        raise ValueError("C and C++ compilers are required")
    provider = source / "simulation/providers/runtime-qemu"
    core = source / "src/runtime/core"
    files = [FIXTURE, provider / "host_guest.c", provider / "guest.c",
             provider / "grant_protocol.h", provider / "provider.hpp",
             core / "src/ipc_session.c", core / "include/zarc/ipc_session.h"]
    before = {str(p.relative_to(source)) if p != FIXTURE else "studio-fixture": digest(p)
              for p in files}
    compilers = {str(Path(p).resolve()): digest(Path(p).resolve()) for p in (cc, cxx)}
    with tempfile.TemporaryDirectory(prefix="zarc-ipc-") as tmp:
        tmp = Path(tmp)
        guest, binary, obj = tmp / "host_guest", tmp / "native_ipc", tmp / "ipc.o"
        run([cc, "-std=c11", "-Wall", "-Wextra", "-Werror", "-O2",
             provider / "host_guest.c", provider / "guest.c", "-o", guest], source)
        run([cc, "-std=c11", "-Wall", "-Wextra", "-Werror", "-O2",
             "-I", core / "include", "-c", core / "src/ipc_session.c", "-o", obj], source)
        run([cxx, "-std=c++17", "-Wall", "-Wextra", "-Werror", "-O2", "-pthread",
             "-I", provider, "-I", core / "include", FIXTURE, obj, "-o", binary], source)
        artifacts = {"guest": digest(guest), "campaign": digest(binary), "ipcObject": digest(obj)}
        raw = run([binary, guest], source, timeout=60)
        observation = json.loads(raw)
        validate_observation(observation)
        if artifacts != {"guest": digest(guest), "campaign": digest(binary), "ipcObject": digest(obj)}:
            raise ValueError("Built artifacts changed during execution")
    after = {str(p.relative_to(source)) if p != FIXTURE else "studio-fixture": digest(p)
             for p in files}
    if before != after or compilers != {str(Path(p).resolve()): digest(Path(p).resolve()) for p in (cc, cxx)}:
        raise ValueError("Inputs changed during execution")
    verify_checkout(source, revision)
    report = {"schema": "zarc-studio.native-ipc-evidence/1", "sourceRevision": revision,
              "sourceSha256": before, "compilerSha256": compilers,
              "artifactSha256": artifacts, "stdoutSha256": hashlib.sha256(raw).hexdigest(),
              "observation": observation, "acceptance": "NOT RUN",
              "limitations": ["Host processes only", "IPC session admission is a software model",
                              "No hardware mailbox, QEMU or physical timing claim"]}
    with output.open("x", encoding="utf-8") as stream:
        json.dump(report, stream, indent=2)
        stream.write("\n")
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--revision", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    campaign(args.source, args.revision, args.output)


if __name__ == "__main__":
    main()
