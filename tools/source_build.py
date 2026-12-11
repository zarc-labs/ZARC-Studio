#!/usr/bin/env python3
"""Trusted operator CLI: discover installed tools or compile a fixed synthetic fixture.
No user project, build script, shell command, device, process attachment or network is accepted.
The optional debugger only runs the fixed local synthetic program.
"""
import argparse
import hashlib
import json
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


def inventory():
    return {key: {"available": bool(shutil.which(command[0])),
                  "executable": shutil.which(command[0])}
            for key, command in TOOLS.items()}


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
    debug = sub.add_parser("debug-fixture")
    debug.add_argument("--compiler", choices=("gcc", "clang"), required=True)
    debug.add_argument("--authorize-local-debug", action="store_true", required=True)
    args = parser.parse_args()
    try:
        if args.action == "discover":
            result = inventory()
        elif args.action == "verify-fixture":
            result = reproduce_fixture(args.compiler, args.variant)
        elif args.action == "debug-fixture":
            result = debug_fixture(args.compiler)
        else:
            result = build_fixture(args.compiler, args.variant)
        print(json.dumps(result, indent=2, sort_keys=True))
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError) as error:
        parser.exit(1, str(error) + "\n")


if __name__ == "__main__":
    main()
