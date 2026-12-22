#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Generate a read-only upstream verification obligation inventory, not acceptance."""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import sys
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = ("requirements.csv", "trace.csv", "clauses.csv", "manifest.json", "approval.json")
METHODS = {
    "Analysis and Test": ("analysis", "test"),
    "Analysis, Test and HIL": ("analysis", "test", "hil"),
    "Independent review and test when the acceptance criterion specifies a fixture":
        ("independent-review", "conditional-test"),
    "Review": ("review",),
    "Review and Analysis": ("review", "analysis"),
    "Review and Test": ("review", "test"),
    "Simulation": ("simulation",),
    "Test": ("test",),
    "Test and Analysis": ("test", "analysis"),
    "Test and HIL": ("test", "hil"),
    "Test and Inspection": ("test", "inspection"),
    "Test and Review": ("test", "review"),
    "Test and Simulation": ("test", "simulation"),
}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), *args])

def read_pinned(source, commit, snapshot):
    require(re.fullmatch(r"[a-f0-9]{40}", commit) is not None, "Exact Git commit required")
    require(git(source, "cat-file", "-t", commit).strip() == b"commit", "Not a commit")
    # Declared by the baseline record so a ZARC re-layout is a one-field change.
    upstream = snapshot["source"]["path"]
    pins = {f["path"]: f for f in snapshot["files"]}
    files = {}
    for name in REQUIRED:
        data = git(source, "show", f"{commit}:{upstream}/{name}")
        pin = pins[name]
        require(len(data) == pin["bytes"] and hashlib.sha256(data).hexdigest() == pin["sha256"],
                f"Baseline changed: {name}; review/reconcile the snapshot")
        files[name] = data
    return files

def table(data, columns):
    reader = csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline=""))
    require(reader.fieldnames is not None and set(columns) <= set(reader.fieldnames),
            "Required CSV columns missing")
    rows = list(reader)
    require(all(None not in row and all(v is not None for v in row.values()) for row in rows),
            "Malformed CSV row")
    return rows

def index(rows, key):
    out = {}
    for row in rows:
        ident = row[key]
        require(bool(ident) and ident not in out, f"Missing or duplicate {key}: {ident}")
        out[ident] = row
    return out

def inventory(files, snapshot, features):
    req = index(table(files["requirements.csv"], ("ID", "Requirement", "Acceptance",
                "Verification_method", "Status", "Evidence", "Applicability", "Scope")), "ID")
    trace = index(table(files["trace.csv"], ("Requirement_ID", "Verification_ID",
                  "Method", "Evidence")), "Requirement_ID")
    clauses = index(table(files["clauses.csv"], ("Clause_ID", "Parent_ID", "Scope",
                    "Requirement", "Acceptance")), "Clause_ID")
    require(set(req) == set(trace) == set(snapshot["ids"]["requirements"]),
            "Requirement/trace/snapshot identifier sets differ")
    require(set(clauses) == set(snapshot["ids"]["clauses"]), "Clause identifier set differs")
    require(len(req) == snapshot["counts"]["requirements"] and
            len(clauses) == snapshot["counts"]["clauses"], "Snapshot counts differ")
    require(len(index(trace.values(), "Verification_ID")) == len(req),
            "Verification IDs must be unique")
    by_parent = {ident: [] for ident in req}
    for clause in clauses.values():
        require(clause["Parent_ID"] in req, "Orphan clause")
        by_parent[clause["Parent_ID"]].append({
            "clause_id": clause["Clause_ID"], "scope": clause["Scope"],
            "requirement": clause["Requirement"], "acceptance": clause["Acceptance"],
            "assessment": "NOT ASSESSED; separate clause-level acceptance review required",
        })
    candidates = {ident: [] for ident in (*req, *clauses)}
    for f in index(features["features"], "id").values():
        require(isinstance(f["baseline"], list) and isinstance(f["tests"], list),
                "Malformed feature mapping")
        require(len(f["baseline"]) == len(set(f["baseline"])), "Duplicate baseline feature link")
        for ident in f["baseline"]:
            require(ident in candidates, f"Unknown upstream feature link: {ident}")
            candidates[ident].append({"feature_id": f["id"], "test_paths": sorted(set(f["tests"])),
                                      "scope_note": f.get("note", ""),
                                      "status": "CANDIDATE LINK ONLY"})
    for children in by_parent.values():
        for clause in children:
            clause["studio_candidates"] = candidates[clause["clause_id"]]
    rows = []
    for ident, r in sorted(req.items()):
        t = trace[ident]
        method = r["Verification_method"]
        require(method in METHODS, f"Unclassified verification method: {method}")
        require(t["Method"] == method and t["Evidence"] == r["Evidence"],
                f"Trace mismatch: {ident}")
        methods = METHODS[method]
        rows.append({
            "requirement_id": ident, "verification_id": t["Verification_ID"],
            "scope": r["Scope"], "applicability": r["Applicability"],
            "requirement": r["Requirement"], "acceptance": r["Acceptance"],
            "official_method": method, "method_components": list(methods),
            "virtual_execution_candidate": any(x in methods for x in ("test", "simulation", "conditional-test")),
            "hil_obligation": "hil" in methods, "source_status": r["Status"],
            "source_evidence": r["Evidence"], "studio_candidates": candidates[ident],
            "studio_assessment": "CANDIDATE LINK ONLY" if candidates[ident] else "NOT ASSESSED",
            "clauses": sorted(by_parent[ident], key=lambda c: c["clause_id"]),
        })
    return rows

def build(source, commit, output):
    studio_commit = git(ROOT, "rev-parse", "HEAD").decode().strip()
    require(not git(ROOT, "status", "--porcelain", "--untracked-files=no").strip(),
            "Use a clean Studio checkout")
    snapshot = json.loads((ROOT / "requirements/upstream-baseline.json").read_text(encoding="utf-8"))
    features = json.loads((ROOT / "requirements/features.json").read_text(encoding="utf-8"))
    files = read_pinned(source, commit, snapshot)
    rows = inventory(files, snapshot, features)
    approval = json.loads(files["approval.json"])["decision"]
    counts = {
        "requirements": len(rows),
        "clauses": sum(len(r["clauses"]) for r in rows),
        "candidate_feature_links": sum(bool(r["studio_candidates"]) for r in rows),
        "unassessed_requirements": sum(not r["studio_candidates"] for r in rows),
        "candidate_clause_feature_links": sum(bool(c["studio_candidates"]) for r in rows for c in r["clauses"]),
        "unassessed_clauses": sum(not c["studio_candidates"] for r in rows for c in r["clauses"]),
        "requirements_with_hil": sum(r["hil_obligation"] for r in rows),
        "requirements_with_test_or_simulation": sum(r["virtual_execution_candidate"] for r in rows),
        "verification_methods": dict(Counter(r["official_method"] for r in rows)),
    }
    report = {
        "schema": "zarc.studio.upstream-obligations/1", "zarc_commit": commit,
        "studio_commit": studio_commit, "baseline": snapshot["source"]["baseline"],
        "manifest_sha256": hashlib.sha256(files["manifest.json"]).hexdigest(),
        "source_approval": approval["status"], "source_acceptance": approval["acceptance_evidence"],
        "studio_execution": "NOT RUN", "counts": counts, "requirements": rows,
        "limitations": [
            "Candidate test links are not verified coverage or acceptance.",
            "Test/Simulation classification does not establish virtual feasibility.",
            "HIL obligations remain separate; no claim that other methods are wholly hardware-free.",
            "Clause-level criteria must be assessed separately.",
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
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as error:
        parser.exit(1, str(error) + "\n")

if __name__ == "__main__":
    sys.exit(main())
