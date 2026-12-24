#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2026 ZARC Labs
"""S3-023: syntax-check every tool the repository ships.

Measured at the audited revision: 119 of 173 files under tools/ were invoked
neither by a workflow nor by package.json, and 25 of those are cited by docs,
evidence or requirements text — so a regression in any of them landed green
and every figure quoted from them was a hand-run snapshot. This script is the
cheap floor for that class: it parses every tools/*.py with py_compile, every
tools/*.mjs and tools/*.js with `node --check`, and every tools/*.sh with
`bash -n`, and fails on the first file that does not even parse.

It proves parseability only. An executed behaviour claim for any individual
tool still requires that tool's own gate; nothing here marks a tool as run.

Usage: python tools/check-tool-syntax.py
"""
from __future__ import annotations

import py_compile
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"


def check(name: str, argv: list[str], path: Path) -> str | None:
    result = subprocess.run(argv, capture_output=True, text=True)
    if result.returncode == 0:
        return None
    detail = (result.stderr or result.stdout).strip().splitlines()
    return f"{name} {path.name}: {detail[-1] if detail else 'exit ' + str(result.returncode)}"


def main() -> int:
    if not TOOLS.is_dir():
        print("check-tool-syntax: tools/ not found", file=sys.stderr)
        return 1
    failures: list[str] = []
    counts = {"py": 0, "node": 0, "sh": 0}
    with tempfile.TemporaryDirectory() as cache:
        for path in sorted(TOOLS.iterdir()):
            if not path.is_file():
                continue
            if path.suffix == ".py":
                counts["py"] += 1
                try:
                    py_compile.compile(str(path), cfile=str(Path(cache) / (path.stem + ".pyc")), doraise=True)
                except py_compile.PyCompileError as error:
                    failures.append(f"py {path.name}: {str(error).strip().splitlines()[-1]}")
            elif path.suffix in {".mjs", ".js"}:
                counts["node"] += 1
                failure = check("node", ["node", "--check", str(path)], path)
                if failure:
                    failures.append(failure)
            elif path.suffix == ".sh":
                counts["sh"] += 1
                failure = check("bash", ["bash", "-n", str(path)], path)
                if failure:
                    failures.append(failure)
    for line in failures:
        print(line, file=sys.stderr)
    if failures:
        print(f"check-tool-syntax: {len(failures)} tool file(s) do not parse", file=sys.stderr)
        return 1
    print(
        "check-tool-syntax: parsed "
        f"{counts['py']} tools/*.py, {counts['node']} tools/*.mjs|js and {counts['sh']} tools/*.sh"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
