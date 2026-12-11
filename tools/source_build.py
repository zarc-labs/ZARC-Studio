#!/usr/bin/env python3
"""Trusted operator CLI: discover installed tools or compile a fixed synthetic fixture.
No user project, build script, shell command, device, debugger or network is accepted.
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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("discover")
    build = sub.add_parser("build-fixture")
    build.add_argument("--compiler", choices=("gcc", "clang"), required=True)
    build.add_argument("--variant", choices=("debug", "release"), required=True)
    build.add_argument("--authorize-local-compiler", action="store_true", required=True)
    args = parser.parse_args()
    try:
        result = inventory() if args.action == "discover" else build_fixture(args.compiler, args.variant)
        print(json.dumps(result, indent=2, sort_keys=True))
    except (OSError, RuntimeError, subprocess.SubprocessError, ValueError) as error:
        parser.exit(1, str(error) + "\n")


if __name__ == "__main__":
    main()
