#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Plan upstream candidate test reuse without upgrading verification verdicts."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import sys
import subprocess
from collections import Counter
import upstream_obligations as base

LINKS = "docs/design/engineering-services/candidate-implementation-links.json"

def tracked_blobs(source, commit):
    entries = base.git(source, "ls-tree", "-r", "-z", commit).split(b"\0")
    result = {}
    for entry in entries:
        if not entry:
            continue
        meta, name = entry.split(b"\t", 1)
        mode, kind, blob = meta.decode("ascii").split()
        if kind == "blob" and mode in ("100644", "100755"):
            result[name.decode("utf-8")] = blob
    return result

def path_pin(path, blobs):
    base.require(isinstance(path, str) and path and "\\" not in path, "Invalid source path")
    p = PurePosixPath(path)
    base.require(not p.is_absolute() and ".." not in p.parts and str(p) == path,
                 f"Invalid relative path: {path}")
    base.require(path in blobs, f"Untracked candidate path: {path}")
    return {"path": path, "git_blob": blobs[path]}

def plan(document, ids, blobs):
    base.require(document.get("schema") == 1, "Unsupported candidate register")
    links = base.index(document["links"], "requirement_id")
    base.require(set(links) <= ids, "Unknown requirement or clause in candidate register")
    result = []
    for ident in sorted(ids):
        row = links.get(ident)
        if row is None:
            result.append({"id": ident, "allocation": "NO UPSTREAM CANDIDATE LINK", "execution": "NOT RUN"})
            continue
        tests = [path_pin(p, blobs) for p in row["test_paths"]]
        sources = [path_pin(p, blobs) for p in row["source_paths"]]
        testpaths = {p["path"] for p in tests}
        workflow = path_pin(row["workflow"], blobs) if row.get("workflow") else None
        refs = []
        for ref in row.get("workflow_test_refs", []):
            base.require(ref["test_path"] in testpaths, f"Unlinked workflow test path: {ident}")
            wf = ref.get("workflow") or row.get("workflow")
            base.require(wf is not None, f"Missing active workflow: {ident}")
            refs.append({"workflow": path_pin(wf, blobs), "job": ref["job"],
                         "test_path": ref["test_path"], "selector": ref["selector"],
                         "scope": ref["scope"]})
        units = row.get("unit_test_ids", [])
        base.require(isinstance(units, list) and all(isinstance(u, str) and
                     re.fullmatch(r"[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_][A-Za-z_0-9]*)+", u)
                     for u in units), f"Invalid unit test identity: {ident}")
        result.append({
            "id": ident, "allocation": "UPSTREAM PARTIAL CANDIDATE LINK",
            "scope": row["scope"], "design": path_pin(row["design"], blobs),
            "source_paths": sources, "test_paths": tests, "unit_test_ids": sorted(set(units)),
            "active_workflow": workflow, "workflow_test_refs": refs,
            "retired_primary_workflow": row.get("retired_workflow"),
            "execution": "NOT RUN", "studio_compatibility": "NOT ASSESSED",
        })
    return result

def build(source, commit, output):
    root = base.ROOT
    studio_commit = base.git(root, "rev-parse", "HEAD").decode().strip()
    base.require(not base.git(root, "status", "--porcelain", "--untracked-files=no").strip(),
                 "Clean Studio checkout required")
    snapshot = json.loads((root / "requirements/upstream-baseline.json").read_text(encoding="utf-8"))
    features = json.loads((root / "requirements/features.json").read_text(encoding="utf-8"))
    files = base.read_pinned(source, commit, snapshot)
    obligations = base.inventory(files, snapshot, features)
    ids = {r["requirement_id"] for r in obligations}
    ids.update(c["clause_id"] for r in obligations for c in r["clauses"])
    raw = base.git(source, "show", f"{commit}:{LINKS}")
    rows = plan(json.loads(raw), ids, tracked_blobs(source, commit))
    reqids = set(snapshot["ids"]["requirements"])
    counts = {
        "requirements": len(reqids), "clauses": len(ids - reqids),
        "requirement_candidate_links": sum(r["id"] in reqids and bool(r.get("design")) for r in rows),
        "clause_candidate_links": sum(r["id"] not in reqids and bool(r.get("design")) for r in rows),
        "distinct_unit_test_ids": len({u for r in rows for u in r.get("unit_test_ids", [])}),
        "workflow_test_refs": sum(len(r.get("workflow_test_refs", [])) for r in rows),
        "no_active_primary_workflow": sum(bool(r.get("design")) and not r["active_workflow"] for r in rows),
    }
    report = {
        "schema": "zarc.studio.upstream-candidate-plan/1", "zarc_commit": commit,
        "studio_commit": studio_commit, "candidate_register_sha256": hashlib.sha256(raw).hexdigest(),
        "manifest_sha256": hashlib.sha256(files["manifest.json"]).hexdigest(),
        "counts": counts, "allocations": rows, "obligations": obligations,
        "execution": "NOT RUN", "acceptance": "NOT RUN",
        "limitations": [
            "Existing upstream partial candidate links are not Studio execution or verified coverage.",
            "Retired workflow names are historical context only, never executable selections.",
            "Selectors, host dependencies, simulation fidelity and applicability require separate review.",
        ],
    }
    with output.open("x", encoding="utf-8") as stream:
        json.dump(report, stream, indent=2, ensure_ascii=False)
        stream.write("\n")
    print(json.dumps(counts, indent=2))
    return 0

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    try:
        return build(args.source, args.commit, args.output)
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, str(error) + "\n")

if __name__ == "__main__":
    sys.exit(main())
