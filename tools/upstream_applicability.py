"""Validate direct cross-repository applicability links and derive reverse impact indexes."""
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import argparse
import hashlib
import json
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIELDS = {"id", "kind", "disposition", "studio_requirement_ids", "rationale", "reviewer"}
STATES = {"APPLICABLE", "PARTIAL", "NOT_APPLICABLE", "PENDING"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def blob(data):
    return hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()


def validate(snapshot_bytes, register_bytes, ledger):
    snapshot, register = json.loads(snapshot_bytes), json.loads(register_bytes)
    expected_basis = {
        "upstream_snapshot_blob": blob(snapshot_bytes),
        "studio_register_blob": blob(register_bytes),
        "upstream_commit": snapshot["source"]["commit"],
    }
    require(set(ledger) == {"schema", "basis", "status", "records"}
            and ledger["schema"] == "studio.upstream-applicability/1"
            and ledger["status"] == "CANDIDATE_REVIEW", "Invalid ledger envelope")
    require(ledger["basis"] == expected_basis,
            "Stale applicability basis: withhold reuse and reassess affected links")
    expected = {}
    for kind, key in (("requirement", "requirements"), ("clause", "clauses")):
        for ident in snapshot["ids"][key]:
            require(ident not in expected, "Duplicate upstream identity")
            expected[ident] = kind
    local = [r["id"] for r in register["requirements"]]
    require(len(local) == len(set(local)), "Duplicate local identity")
    reverse = {ident: [] for ident in local}
    seen = set()
    counts = Counter()
    require(isinstance(ledger["records"], list), "Records must be an array")
    for row in ledger["records"]:
        require(isinstance(row, dict) and set(row) == FIELDS, "Invalid applicability fields")
        ident, kind, disposition = row["id"], row["kind"], row["disposition"]
        require(isinstance(ident, str) and ident not in seen and expected.get(ident) == kind,
                "Unknown, duplicate or wrong-kind upstream identity")
        require(isinstance(disposition, str) and disposition in STATES, "Invalid disposition")
        links = row["studio_requirement_ids"]
        require(isinstance(links, list) and all(isinstance(x, str) and x in reverse for x in links)
                and len(links) == len(set(links)), "Unknown or duplicate direct local link")
        if disposition == "PENDING":
            require(not links and row["rationale"] is None and row["reviewer"] is None,
                    "Pending record must not claim a reviewed allocation")
        else:
            require(all(isinstance(row[k], str) and row[k].strip() for k in ("rationale", "reviewer")),
                    "Disposition requires rationale and reviewer")
            require(bool(links) == (disposition in {"APPLICABLE", "PARTIAL"}),
                    "Disposition and direct links inconsistent")
        for link in links:
            reverse[link].append(ident)
        seen.add(ident)
        counts[disposition] += 1
    require(seen == set(expected), "Missing upstream applicability records")
    return {"schema": "studio.upstream-applicability-report/1",
            "basis": expected_basis, "counts": {k: counts[k] for k in sorted(STATES)},
            "reverse": {k: sorted(v) for k, v in sorted(reverse.items())},
            "local_without_direct_links": sorted(k for k, v in reverse.items() if not v),
            "review_authority": "CANDIDATE ONLY", "product_acceptance": "NOT RUN"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--require-complete", action="store_true",
                        help="fail if any candidate applicability review is pending")
    args = parser.parse_args()
    directory = ROOT / "requirements"
    report = validate((directory / "upstream-baseline.json").read_bytes(),
                      (directory / "register.json").read_bytes(),
                      json.loads((directory / "upstream-applicability.json").read_bytes()))
    print(json.dumps(report, indent=2))
    return int(args.require_complete and report["counts"]["PENDING"] != 0)


if __name__ == "__main__":
    raise SystemExit(main())
