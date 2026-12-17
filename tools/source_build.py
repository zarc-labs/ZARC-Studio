#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Trusted operator CLI: discover installed tools or compile a fixed synthetic fixture.
No user project, build script, shell command, device, process attachment or network is accepted.
The optional debugger only runs the fixed local synthetic program. The optional
CMake path configures and builds the same fixed fixture with a bounded parallel job count.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

TOOLS = {
    "gcc": ("gcc", "--version"),
    "clang": ("clang", "--version"),
    "cmake": ("cmake", "--version"),
    "ninja": ("ninja", "--version"),
    "cargo": ("cargo", "--version"),
    "rustc": ("rustc", "--version"),
    "west": ("west", "--version"),
    "gdb": ("gdb", "--version"),
    "openocd": ("openocd", "--version"),
    "pyocd": ("pyocd", "--version"),
}
FIXTURE = b"int zarc_example_add(int a, int b) { return a + b; }\n"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def tool_version(executable):
    """Best-effort first line of `--version`; discovery never fails on a version probe."""
    if not executable:
        return None
    try:
        result = subprocess.run([executable, "--version"], stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=3, check=False)
        lines = result.stdout[:512].decode("utf-8", "replace").splitlines()
        return lines[0][:256] if lines else None
    except (OSError, subprocess.SubprocessError):
        return None


def inventory():
    executables = {key: shutil.which(command[0]) for key, command in TOOLS.items()}
    # Version probes are independent and slow on some hosts; run them with a
    # small worker pool and a hard per-tool timeout so discovery stays bounded.
    with ThreadPoolExecutor(max_workers=4) as pool:
        versions = dict(zip(executables, pool.map(tool_version, executables.values())))
    return {key: {"available": bool(executable), "executable": executable,
                  "version": versions[key]}
            for key, executable in executables.items()}


def build_fixture(compiler, variant):
    if compiler not in ("gcc", "clang") or variant not in ("debug", "release"):
        raise ValueError("Unsupported fixture profile")
    executable = shutil.which(TOOLS[compiler][0])
    if not executable:
        raise RuntimeError("Compiler not installed: " + compiler)
    flags = ["-std=c11", "-Wall", "-Wextra", "-Werror",
             "-O0" if variant == "debug" else "-O2"]
    with tempfile.TemporaryDirectory(prefix="zarc-source-build-") as directory:
        root = Path(directory)
        (root / "fixture.c").write_bytes(FIXTURE)
        command = [executable, *flags, "-c", "fixture.c", "-o", "fixture.o"]
        result = subprocess.run(command, cwd=root, stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=30, check=False)
        if result.returncode:
            raise RuntimeError("Fixture compilation failed: " +
                               result.stderr[:4096].decode("utf-8", "replace"))
        artifact = (root / "fixture.o").read_bytes()
        if not artifact or len(artifact) > 1024 * 1024:
            raise RuntimeError("Invalid fixture artifact")
        version = subprocess.run([executable, "--version"], cwd=root,
                                 stdin=subprocess.DEVNULL, capture_output=True,
                                 timeout=10, check=True).stdout[:4096]
        return {"schema": 1, "profile": "fixed-synthetic-host-object",
                "compiler": compiler, "compilerVersion": version.decode("utf-8", "replace").splitlines()[0],
                "variant": variant, "flags": flags, "sourceSha256": digest(FIXTURE),
                "artifactSha256": digest(artifact), "artifactBytes": len(artifact),
                "acceptance": "NOT RUN", "physicalHardware": False}



def reproduce_fixture(compiler, variant):
    first = build_fixture(compiler, variant)
    second = build_fixture(compiler, variant)
    return {"schema": 1, "profile": "fixed-synthetic-host-rebuild",
            "first": first, "second": second,
            "identicalObject": first["artifactSha256"] == second["artifactSha256"],
            "acceptance": "NOT RUN"}


CMAKE_LISTS = ("cmake_minimum_required(VERSION 3.16)\n"
               "project(zarc_fixture C)\n"
               "add_library(fixture OBJECT fixture.c)\n").encode("utf-8")
MAX_PARALLEL_JOBS = 16


def cmake_generator():
    """Select an installed generator only; never install anything."""
    if shutil.which("ninja"):
        return "Ninja"
    if shutil.which("mingw32-make"):
        return "MinGW Makefiles"
    if shutil.which("make"):
        return "Unix Makefiles"
    raise RuntimeError("No installed CMake generator (ninja/mingw32-make/make); NOT RUN")


def cmake_fixture(compiler, variant, jobs):
    """Configure and build the fixed synthetic fixture through CMake in a temp directory."""
    if compiler not in ("gcc", "clang") or variant not in ("debug", "release"):
        raise ValueError("Unsupported fixture profile")
    if not isinstance(jobs, int) or not 1 <= jobs <= MAX_PARALLEL_JOBS:
        raise ValueError("Parallel job count must be an integer in 1..%d" % MAX_PARALLEL_JOBS)
    cmake = shutil.which("cmake")
    if not cmake:
        raise RuntimeError("CMake not installed")
    executable = shutil.which(TOOLS[compiler][0])
    if not executable:
        raise RuntimeError("Compiler not installed: " + compiler)
    generator = cmake_generator()
    build_type = "Debug" if variant == "debug" else "Release"
    with tempfile.TemporaryDirectory(prefix="zarc-cmake-build-") as directory:
        root = Path(directory)
        (root / "CMakeLists.txt").write_bytes(CMAKE_LISTS)
        (root / "fixture.c").write_bytes(FIXTURE)
        configure = subprocess.run([cmake, "-S", str(root), "-B", str(root / "build"),
                                    "-G", generator, "-DCMAKE_C_COMPILER=" + executable,
                                    "-DCMAKE_BUILD_TYPE=" + build_type],
                                   cwd=root, stdin=subprocess.DEVNULL,
                                   capture_output=True, timeout=120, check=False)
        if configure.returncode:
            raise RuntimeError("CMake configure failed: " +
                               configure.stderr[:4096].decode("utf-8", "replace"))
        compiled = subprocess.run([cmake, "--build", str(root / "build"),
                                   "--parallel", str(jobs)],
                                  cwd=root, stdin=subprocess.DEVNULL,
                                  capture_output=True, timeout=120, check=False)
        if compiled.returncode:
            raise RuntimeError("CMake build failed: " +
                               compiled.stderr[:4096].decode("utf-8", "replace"))
        build = root / "build"
        objects = [p for p in build.rglob("*") if p.is_file() and p.suffix in (".o", ".obj")]
        if len(objects) != 1:
            raise RuntimeError("Expected exactly one fixture object, found %d" % len(objects))
        artifact = objects[0].read_bytes()
        if not artifact or len(artifact) > 1024 * 1024:
            raise RuntimeError("Invalid fixture artifact")
        version = subprocess.run([executable, "--version"], cwd=root,
                                 stdin=subprocess.DEVNULL, capture_output=True,
                                 timeout=10, check=True).stdout[:4096]
        log = (configure.stdout + configure.stderr + compiled.stdout + compiled.stderr)[:8192]
        return {"schema": 1, "profile": "fixed-synthetic-cmake-object",
                "compiler": compiler,
                "compilerVersion": version.decode("utf-8", "replace").splitlines()[0],
                "cmakeVersion": tool_version(cmake), "generator": generator,
                "jobs": jobs, "variant": variant, "buildType": build_type,
                "sourceSha256": digest(FIXTURE), "cmakeListsSha256": digest(CMAKE_LISTS),
                "artifactSha256": digest(artifact), "artifactBytes": len(artifact),
                "buildLogSha256": digest(log), "buildLogBytes": len(log),
                "acceptance": "NOT RUN", "physicalHardware": False}


def verify_cmake_fixture(compiler, variant, jobs):
    first = cmake_fixture(compiler, variant, jobs)
    second = cmake_fixture(compiler, variant, jobs)
    return {"schema": 1, "profile": "fixed-synthetic-cmake-rebuild",
            "first": first, "second": second,
            "identicalObject": first["artifactSha256"] == second["artifactSha256"],
            "acceptance": "NOT RUN"}


CARGO_MANIFEST = ("[package]\n"
                  "name = \"zarc_fixture\"\n"
                  "version = \"0.1.0\"\n"
                  "edition = \"2021\"\n"
                  "\n"
                  "[lib]\n"
                  "crate-type = [\"rlib\"]\n"
                  "path = \"src/lib.rs\"\n").encode("utf-8")
CARGO_LIB = (b"pub fn zarc_example_add(a: i32, b: i32) -> i32 {\n"
             b"    a + b\n"
             b"}\n")
MAX_CARGO_TIMEOUT = 300


def cargo_fixture(variant):
    """Build the fixed synthetic Rust fixture offline through Cargo in a temp directory.
    The crate has no dependencies, so --offline needs no registry and touches no network."""
    if variant not in ("debug", "release"):
        raise ValueError("Unsupported fixture profile")
    cargo = shutil.which("cargo")
    if not cargo:
        raise RuntimeError("Cargo not installed; Rust fixture NOT RUN")
    rustc = shutil.which("rustc")
    with tempfile.TemporaryDirectory(prefix="zarc-cargo-build-") as directory:
        root = Path(directory)
        (root / "src").mkdir()
        (root / "Cargo.toml").write_bytes(CARGO_MANIFEST)
        (root / "src" / "lib.rs").write_bytes(CARGO_LIB)
        command = [cargo, "build", "--offline"]
        if variant == "release":
            command.append("--release")
        environment = dict(os.environ, CARGO_NET_OFFLINE="true")
        result = subprocess.run(command, cwd=root, stdin=subprocess.DEVNULL, env=environment,
                                capture_output=True, timeout=MAX_CARGO_TIMEOUT, check=False)
        if result.returncode:
            raise RuntimeError("Cargo build failed: " +
                               result.stderr[:4096].decode("utf-8", "replace"))
        profile = "release" if variant == "release" else "debug"
        libraries = sorted((root / "target" / profile).glob("*.rlib"))
        if len(libraries) != 1:
            raise RuntimeError("Expected exactly one fixture rlib, found %d" % len(libraries))
        artifact = libraries[0].read_bytes()
        if not artifact or len(artifact) > 64 * 1024 * 1024:
            raise RuntimeError("Invalid fixture artifact")
        return {"schema": 1, "profile": "fixed-synthetic-cargo-rlib",
                "cargoVersion": tool_version(cargo), "rustcVersion": tool_version(rustc),
                "variant": variant, "offline": True,
                "cargoManifestSha256": digest(CARGO_MANIFEST),
                "sourceSha256": digest(CARGO_LIB),
                "artifactName": libraries[0].name, "artifactSha256": digest(artifact),
                "artifactBytes": len(artifact),
                "acceptance": "NOT RUN", "physicalHardware": False}


def verify_cargo_fixture(variant):
    """Rebuild the fixed Rust fixture; rlib digests are recorded as an observation only,
    since an rlib may embed compiler metadata that is not asserted to be stable."""
    first = cargo_fixture(variant)
    second = cargo_fixture(variant)
    return {"schema": 1, "profile": "fixed-synthetic-cargo-rebuild",
            "first": first, "second": second,
            "identicalRlib": first["artifactSha256"] == second["artifactSha256"],
            "acceptance": "NOT RUN"}


DEBUG_FIXTURE = b"""static int fixture_point(int value) {
    return value + 1;
}
int main(void) {
    return fixture_point(41) == 42 ? 0 : 1;
}
"""


def debug_fixture(compiler):
    """Run the operator's own fixed local program under GDB; never attach."""
    if compiler not in ("gcc", "clang"):
        raise ValueError("Unsupported compiler")
    cc = shutil.which(compiler)
    gdb = shutil.which("gdb")
    if not cc or not gdb:
        raise RuntimeError("Fixed debug fixture needs an installed C compiler and GDB")
    with tempfile.TemporaryDirectory(prefix="zarc-source-debug-") as directory:
        root = Path(directory)
        (root / "fixture.c").write_bytes(DEBUG_FIXTURE)
        build = subprocess.run([cc, "-std=c11", "-g", "-O0", "fixture.c",
                                "-o", "fixture"], cwd=root, stdin=subprocess.DEVNULL,
                               capture_output=True, timeout=30, check=False)
        if build.returncode:
            raise RuntimeError("Fixed debug fixture build failed")
        result = subprocess.run([gdb, "--batch", "--nx", "--nh",
                                 "-iex", "set auto-load off",
                                 "-ex", "set startup-with-shell off",
                                 "-ex", "set debuginfod enabled off",
                                 "-ex", "break fixture_point",
                                 "-ex", "run",
                                 "-ex", "print value",
                                 "-ex", "backtrace",
                                 "-ex", "continue",
                                 str(root / "fixture")],
                                cwd=root, stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=30, check=False)
        output = result.stdout.decode("utf-8", "replace")
        if result.returncode or "$1 = 41" not in output or "fixture_point" not in output or "exited normally" not in output:
            raise RuntimeError("Fixed GDB fixture did not reach expected breakpoint and normal exit: " +
                               result.stderr[:2048].decode("utf-8", "replace"))
        return {"schema": 1, "profile": "fixed-synthetic-gdb-session",
                "compiler": compiler, "sourceSha256": digest(DEBUG_FIXTURE),
                "breakpoint": "fixture_point", "observedValue": 41,
                "normalExit": True, "log": output[:8192],
                "acceptance": "NOT RUN", "physicalHardware": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("discover")
    build = sub.add_parser("build-fixture")
    build.add_argument("--compiler", choices=("gcc", "clang"), required=True)
    build.add_argument("--variant", choices=("debug", "release"), required=True)
    build.add_argument("--authorize-local-compiler", action="store_true", required=True)
    repeat = sub.add_parser("verify-fixture")
    repeat.add_argument("--compiler", choices=("gcc", "clang"), required=True)
    repeat.add_argument("--variant", choices=("debug", "release"), required=True)
    repeat.add_argument("--authorize-local-compiler", action="store_true", required=True)
    cmake_build = sub.add_parser("cmake-fixture")
    cmake_build.add_argument("--compiler", choices=("gcc", "clang"), required=True)
    cmake_build.add_argument("--variant", choices=("debug", "release"), required=True)
    cmake_build.add_argument("--jobs", type=int, default=2)
    cmake_build.add_argument("--authorize-local-compiler", action="store_true", required=True)
    cmake_repeat = sub.add_parser("verify-cmake-fixture")
    cmake_repeat.add_argument("--compiler", choices=("gcc", "clang"), required=True)
    cmake_repeat.add_argument("--variant", choices=("debug", "release"), required=True)
    cmake_repeat.add_argument("--jobs", type=int, default=2)
    cmake_repeat.add_argument("--authorize-local-compiler", action="store_true", required=True)
    debug = sub.add_parser("debug-fixture")
    debug.add_argument("--compiler", choices=("gcc", "clang"), required=True)
    debug.add_argument("--authorize-local-debug", action="store_true", required=True)
    cargo_build = sub.add_parser("cargo-fixture")
    cargo_build.add_argument("--variant", choices=("debug", "release"), required=True)
    cargo_build.add_argument("--authorize-local-toolchain", action="store_true", required=True)
    cargo_repeat = sub.add_parser("verify-cargo-fixture")
    cargo_repeat.add_argument("--variant", choices=("debug", "release"), required=True)
    cargo_repeat.add_argument("--authorize-local-toolchain", action="store_true", required=True)
    args = parser.parse_args()
    try:
        if args.action == "discover":
            result = inventory()
        elif args.action == "verify-fixture":
            result = reproduce_fixture(args.compiler, args.variant)
        elif args.action == "cmake-fixture":
            result = cmake_fixture(args.compiler, args.variant, args.jobs)
        elif args.action == "verify-cmake-fixture":
            result = verify_cmake_fixture(args.compiler, args.variant, args.jobs)
        elif args.action == "debug-fixture":
            result = debug_fixture(args.compiler)
        elif args.action == "cargo-fixture":
            result = cargo_fixture(args.variant)
        elif args.action == "verify-cargo-fixture":
            result = verify_cargo_fixture(args.variant)
        else:
            result = build_fixture(args.compiler, args.variant)
        print(json.dumps(result, indent=2, sort_keys=True))
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError) as error:
        parser.exit(1, str(error) + "\n")


if __name__ == "__main__":
    main()
