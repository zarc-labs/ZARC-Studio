#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Plan or run ZARC's own requirement-linked host unit campaign from Studio."""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

from upstream_obligations import read_pinned, require, git, ROOT

LINKS = "docs/design/engineering-services/candidate-implementation-links.json"
MANIFEST = "docs/requirements/5.0.0/manifest.json"
SELECTOR = re.compile(r"tests(?:\.[A-Za-z_][A-Za-z0-9_]*){3,}")
HEX = re.compile(r"[a-f0-9]{40}")

def digest(data):
    return hashlib.sha256(data).hexdigest()

def plan(snapshot, document):
    ids = set(snapshot["ids"]["requirements"]) | set(snapshot["ids"]["clauses"])
    require(len(ids) == len(snapshot["ids"]["requirements"]) + len(snapshot["ids"]["clauses"]),
            "Requirement and clause IDs overlap")
    require(document["schema"] == 1, "Unsupported candidate link schema")
    links = {}
    for link in document["links"]:
        ident = link["requirement_id"]
        require(ident in ids and ident not in links, f"Invalid or duplicate link: {ident}")
        selectors = link.get("unit_test_ids", [])
        require(isinstance(selectors, list) and all(isinstance(s, str) and SELECTOR.fullmatch(s) for s in selectors),
                f"Invalid unit selector: {ident}")
        require(len(set(selectors)) == len(selectors), f"Duplicate unit selector: {ident}")
        links[ident] = {
            "unit_selectors": sorted(selectors),
            "workflow_test_refs": link.get("workflow_test_refs", []),
            "test_paths": link["test_paths"],
            "scope": link["scope"],
            "state": "CANDIDATE UNIT ROUTE" if selectors else "NO LINKED UNIT SELECTOR",
            "execution": "NOT RUN",
            "acceptance": "NOT RUN",
        }
    rows = []
    for ident in sorted(ids):
        row = links.get(ident, {"unit_selectors": [], "workflow_test_refs": [],
                                "test_paths": [], "scope": "",
                                "state": "NO CANDIDATE LINK", "execution": "NOT RUN",
                                "acceptance": "NOT RUN"})
        rows.append({"id": ident, **row})
    return rows

def write_json(path, data):
    with path.open("x", encoding="utf-8") as stream:
        json.dump(data, stream, indent=2, ensure_ascii=False)
        stream.write("\n")

def run(source, commit, output, execute):
    source, output = source.resolve(), output.resolve()
    require(source != ROOT and not any(p == output or p in output.parents for p in (source, ROOT)),
            "Use separate source and an external evidence directory")
    require(HEX.fullmatch(commit) and git(source, "rev-parse", "HEAD").decode().strip() == commit,
            "An exact ZARC checkout is required")
    require(not git(source, "status", "--porcelain", "--untracked-files=no").strip(),
            "Use a clean ZARC checkout")
    require(not git(ROOT, "status", "--porcelain", "--untracked-files=no").strip(),
            "Use a clean Studio checkout")
    studio_commit = git(ROOT, "rev-parse", "HEAD").decode().strip()
    snapshot = json.loads((ROOT / "requirements/upstream-baseline.json").read_text(encoding="utf-8"))
    baseline = read_pinned(source, commit, snapshot)
    manifest_digest = digest(baseline["manifest.json"])
    link_bytes = git(source, "show", f"{commit}:{LINKS}")
    rows = plan(snapshot, json.loads(link_bytes))
    counts = dict(Counter(r["state"] for r in rows))
    counts["obligations"] = len(rows)
    counts["distinct_unit_selectors"] = len({s for r in rows for s in r["unit_selectors"]})
    output.mkdir(parents=True, exist_ok=False)
    report = {
        "schema": "zarc.studio.linked-unit-campaign/1",
        "zarc_commit": commit, "studio_commit": studio_commit,
        "requirements_manifest_sha256": manifest_digest,
        "candidate_links_sha256": digest(link_bytes),
        "counts": counts, "rows": rows, "execution": "NOT RUN",
        "acceptance": "NOT RUN", "native_execution": "NOT RUN", "physical_hardware": "NOT RUN",
    }
    write_json(output / "plan.json", report)
    print(json.dumps(counts, indent=2), flush=True)
    if not execute:
        return 0
    env = dict(os.environ, PYTHONPATH=os.pathsep.join((str(source / "src"), str(source))))
    record = output / "unit-execution.json"
    commands = [
        [sys.executable, "-B", "-m", "engineering", "pipeline", "record-unit-execution",
         "--linked-only", "--output", str(record)],
        [sys.executable, "-B", "-m", "engineering", "evidence", "execution-evidence",
         "--record", str(record), "--commit", commit, "--summary", str(output / "unit-summary.md")],
    ]
    codes = []
    for cmd, name in zip(commands, ("record.log", "review.log")):
        with (output / name).open("wb") as stream:
            try:
                result = subprocess.run(cmd, cwd=source, env=env, stdout=stream,
                                        stderr=subprocess.STDOUT, timeout=3600, check=False)
                codes.append(result.returncode)
            except subprocess.TimeoutExpired:
                codes.append(None)
    require(record.is_file() and all(code in (0, 1) for code in codes),
            f"Execution did not produce an admitted record; exit codes {codes}")
    actual = json.loads(record.read_text(encoding="utf-8"))
    require(actual["source_commit"] == commit and actual["requirements_manifest_sha256"] == manifest_digest,
            "Execution identity mismatch")
    require(actual["acceptance"] == "NOT RUN", "Unexpected acceptance claim")
    traces = actual["trace"]["rows"]
    indexed = {row["requirement_id"]: row for row in traces}
    require(len(indexed) == len(traces) and set(indexed) == {row["id"] for row in rows},
            "Execution trace does not cover the planned obligation set")
    require(all(git(root, "rev-parse", "HEAD").decode().strip() == rev and
                not git(root, "status", "--porcelain", "--untracked-files=no").strip()
                for root, rev in ((source, commit), (ROOT, studio_commit))),
            "Source revision or tracked content changed during execution")
    result = {
        "schema": "zarc.studio.linked-unit-campaign-result/1",
        "zarc_commit": commit, "studio_commit": studio_commit,
        "requirements_manifest_sha256": manifest_digest,
        "plan_sha256": digest((output / "plan.json").read_bytes()),
        "execution_record_sha256": digest(record.read_bytes()),
        "development_verdict": actual["development_verdict"],
        "execution_states": dict(Counter(row["execution_state"] for row in traces)),
        "acceptance": "NOT RUN", "native_execution": "NOT RUN", "physical_hardware": "NOT RUN",
        "exit_codes": codes,
    }
    write_json(output / "result.json", result)
    print(json.dumps(result, indent=2))
    return 0 if all(code == 0 for code in codes) and actual["development_verdict"] == "PASS" else 1

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--execute", action="store_true", help="Run the upstream evidence recorder with provisioned tools")
    args = parser.parse_args()
    try:
        return run(args.source, args.commit, args.output, args.execute)
    except (ValueError, KeyError, TypeError, OSError, subprocess.SubprocessError) as error:
        parser.exit(2, str(error) + "\n")

if __name__ == "__main__":
    sys.exit(main())
