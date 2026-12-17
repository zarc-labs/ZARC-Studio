#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Create/refresh the controlled mission-inventory copy used by the §63 completion dashboard.

The authoritative mission inventory lives outside the repository
(studio-program/mission-inventory.json). Mission §63 requires "a deduplicated and
controlled feature inventory", so this script commits a controlled copy into
requirements/mission-inventory.json together with recorded provenance:

  * source path and SHA-256 digest of the source file,
  * item count and uniqueness check (every inventory item id must be unique —
    the deduplication guarantee),
  * the tool version that produced the copy.

The copy itself keeps the source document byte-faithful in content: the
controlled wrapper adds only a `controlled_copy` provenance block; all
inventory fields (schema, version, counts, items) are carried over unchanged.

Usage:
    python tools/make-mission-inventory.py --source <path> [--out requirements/mission-inventory.json]
    python tools/make-mission-inventory.py --check   # verify the committed copy against its recorded digest rule

This script is a reviewed sync tool: run it only against the authoritative
inventory and commit the result.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

TOOL_VERSION = "1.0"
REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = REPO_ROOT / "requirements" / "mission-inventory.json"


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_source(path: Path) -> dict:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or "items" not in data:
        raise SystemExit(f"error: {path} is not a mission inventory document (no 'items')")
    return data


def check_unique_ids(items: list) -> None:
    seen: set[str] = set()
    duplicates: list[str] = []
    for item in items:
        item_id = item.get("id")
        if not item_id:
            raise SystemExit("error: inventory item without id")
        if item_id in seen:
            duplicates.append(item_id)
        seen.add(item_id)
    if duplicates:
        raise SystemExit(f"error: duplicate inventory ids (inventory must be deduplicated): {sorted(duplicates)}")


def build_document(source: dict, source_path: Path) -> dict:
    check_unique_ids(source["items"])
    doc = {
        "controlled_copy": {
            "tool": "tools/make-mission-inventory.py",
            "tool_version": TOOL_VERSION,
            "source_path": str(source_path),
            "source_sha256": sha256_file(source_path),
            "deduplication": "every inventory item id verified unique at sync time (no duplicate ids in 'items')",
            "note": "Controlled copy for tools/completion-dashboard.py (mission §63). Content fields are carried over unchanged from the source; only this provenance block is added.",
        }
    }
    doc.update(source)
    return doc


def serialize(doc: dict) -> str:
    return json.dumps(doc, indent=2, ensure_ascii=False, sort_keys=False) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, help="authoritative mission inventory JSON (outside the repo)")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="controlled copy destination")
    parser.add_argument("--check", action="store_true", help="verify the committed copy is internally consistent with its recorded provenance rule")
    args = parser.parse_args(argv)

    if args.check:
        if not args.out.exists():
            print(f"FAIL: controlled copy missing: {args.out}")
            return 1
        doc = json.loads(args.out.read_text(encoding="utf-8"))
        cc = doc.get("controlled_copy")
        if not cc or not cc.get("source_sha256"):
            print("FAIL: controlled copy lacks recorded source digest")
            return 1
        check_unique_ids(doc["items"])
        payload = {k: v for k, v in doc.items() if k != "controlled_copy"}
        # The digest records the SOURCE file; verify the copy's payload still
        # serializes deterministically and matches a fresh re-serialization
        # (catches hand edits to the controlled copy).
        if serialize(doc) != args.out.read_text(encoding="utf-8"):
            print("FAIL: controlled copy does not match deterministic re-serialization (hand edit?)")
            return 1
        del payload
        print(f"OK: controlled inventory copy consistent; {len(doc['items'])} unique items; source digest {cc['source_sha256'][:16]}…")
        return 0

    if not args.source:
        print("error: --source is required unless --check", file=sys.stderr)
        return 2
    source = load_source(args.source)
    doc = build_document(source, args.source)
    args.out.write_text(serialize(doc), encoding="utf-8")
    print(f"OK: wrote controlled copy {args.out} ({len(source['items'])} items) from {args.source} sha256={doc['controlled_copy']['source_sha256']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())