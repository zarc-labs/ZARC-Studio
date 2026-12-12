#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Build a standalone compatibility portal using trusted, revision-bound ZARC data."""
import argparse
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from types import SimpleNamespace

HERE = Path(__file__).resolve().parent
STUDIO = HERE.parents[1]

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])

def build(source, commit, output):
    source, output = source.resolve(), output.resolve()
    if not re.fullmatch(r"[a-f0-9]{40}", commit) or git(source, "rev-parse", "HEAD").decode().strip() != commit:
        raise ValueError("Exact trusted ZARC checkout required")
    if git(source, "status", "--porcelain", "--untracked-files=no").strip():
        raise ValueError("ZARC checkout has tracked modifications")
    if source == STUDIO or any(output == p or p in output.parents for p in (source, STUDIO)):
        raise ValueError("Use separate ZARC source and an external output directory")
    # The caller selects the trusted upstream checkout; no arbitrary network lookup.
    os.environ["ZARC_LEGACY_SOURCE"] = str(source)
    sys.path[:0] = [str(STUDIO), str(source / "src"), str(source)]
    from legacy.portal.studio_page import studio
    html = studio(SimpleNamespace(checkout=commit))
    vendor = {
        name: git(source, "show", f"{commit}:website/vendor/{name}")
        for name in ("three.min.js", "three-license.txt")
    }
    output.mkdir(parents=True, exist_ok=False)
    (output / "engineering-studio.html").write_text(html, encoding="utf-8")
    for name in ("studio.js", "studio-workspace.js", "style.css"):
        shutil.copyfile(HERE / "website" / name, output / name)
    (output / "vendor").mkdir()
    for name, data in vendor.items():
        (output / "vendor" / name).write_bytes(data)
    print(f"Legacy authoring portal: {output / 'engineering-studio.html'}")
    return 0

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        return build(args.source, args.commit, args.output)
    except (ValueError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, str(error) + "\n")

if __name__ == "__main__":
    sys.exit(main())
