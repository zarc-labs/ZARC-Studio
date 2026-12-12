#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Launch legacy Studio UI with explicit, trusted product and Studio revisions."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
HEX = re.compile(r"[a-f0-9]{40}")

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])

def verify(root, commit):
    root = root.resolve()
    if not HEX.fullmatch(commit) or git(root, "rev-parse", "HEAD").decode().strip() != commit:
        raise ValueError(f"Exact revision required: {root}")
    if git(root, "status", "--porcelain", "--untracked-files=no").strip():
        raise ValueError(f"Tracked source is dirty: {root}")
    return root

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True, help="Trusted ZARC source commit")
    parser.add_argument("--studio-commit", required=True, help="Trusted Studio source commit")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    try:
        source = verify(args.source, args.commit)
        studio_root = verify(ROOT, args.studio_commit)
        if source == studio_root:
            raise ValueError("Separate ZARC and Studio checkouts required")
        sys.path[:0] = [str(studio_root), str(source / "src"), str(source)]
        from engineering.local_exchange import studio_project
        if studio_project.ROOT.resolve() != source:
            raise ValueError("Unexpected product project provider")
        from legacy.desktop import desktop
        import tkinter as tk
        if args.check:
            print(json.dumps({"zarc_commit": args.commit, "studio_commit": args.studio_commit,
                              "tkinter": tk.TkVersion, "gui": "NOT RUN",
                              "native_execution": "NOT RUN", "acceptance": "NOT RUN"}))
            return 0
        # The original Desktop constructor owns graphical lifecycle and source-bound operations.
        window = tk.Tk()
        desktop.Desktop(window, source)
        window.mainloop()
        return 0
    except (ValueError, OSError, ImportError, subprocess.SubprocessError) as error:
        parser.exit(2, f"Studio launch refused: {error}\n")
    except Exception as error:
        parser.exit(2, f"Studio desktop unavailable: {error}\n")

if __name__ == "__main__":
    sys.exit(main())
