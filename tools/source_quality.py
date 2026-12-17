"""Check portable tracked paths and Python syntax; report naming candidates."""
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import ast
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import tokenize
import unicodedata

RESERVED = re.compile(r"(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)", re.I)
INVALID = re.compile(r'[<>:"\\|?*\x00-\x1f]')


def path_findings(paths):
    """Include directory prefixes: distinct files can collide in their parents."""
    findings = []
    prefixes = {}
    for path in sorted(set(paths)):
        parts = path.split("/")
        for index, part in enumerate(parts):
            prefix = "/".join(parts[:index + 1])
            if (not part or part in {".", ".."} or part.endswith((".", " "))
                    or INVALID.search(part) or RESERVED.match(part)):
                findings.append(f"non-portable path: {prefix}")
            key = unicodedata.normalize("NFC", prefix).casefold()
            previous = prefixes.setdefault(key, prefix)
            if previous != prefix:
                findings.append(f"case or Unicode collision: {previous} / {prefix}")
    return sorted(set(findings))


def naming_candidates(paths):
    """Do not rename executable scripts or public paths without caller review."""
    findings = []
    for path in sorted(paths):
        name = PurePosixPath(path)
        if name.suffix == ".py" and not re.fullmatch(r"[a-z_][a-z0-9_]*", name.stem):
            findings.append(f"{path}: review snake_case Python filename")
        if (path.startswith("tests/") and name.suffix == ".py"
                and name.stem.endswith("_test") and not name.stem.startswith("test_")):
            findings.append(f"{path}: not collected by default unittest discovery")
    return findings


def python_findings(root, paths):
    findings = []
    for path in sorted(paths):
        if PurePosixPath(path).suffix != ".py":
            continue
        try:
            with tokenize.open(root / path) as handle:
                ast.parse(handle.read(), filename=path)
        except (OSError, UnicodeError, SyntaxError, LookupError) as error:
            findings.append(f"{path}: {error}")
    return findings


def audit(root, paths):
    return {
        "tracked_paths": len(paths),
        "path_findings": path_findings(paths),
        "python_files": sum(PurePosixPath(path).suffix == ".py" for path in paths),
        "python_findings": python_findings(root, paths),
        "naming_candidates": naming_candidates(paths),
        "scope": "Tracked checkout paths and Python syntax; naming candidates require caller review.",
    }


def main():
    root = Path(__file__).resolve().parents[1]
    raw = subprocess.check_output(["git", "ls-files", "-z"], cwd=root)
    paths = [path.decode("utf-8") for path in raw.split(b"\0") if path]
    if not paths:
        raise ValueError("empty tracked-file inventory")
    report = audit(root, paths)
    print(json.dumps(report, indent=2, ensure_ascii=True))
    return int(bool(report["path_findings"] or report["python_findings"]))


if __name__ == "__main__":
    raise SystemExit(main())
