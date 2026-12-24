#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Mission §63 mandatory completion dashboard generator.

Reads the controlled inventory copy (requirements/mission-inventory.json,
produced by tools/make-mission-inventory.py) and the controlled domain mapping
(requirements/dashboard-domains.json), computes per-domain counts, and writes:

  * docs/completion-dashboard.md      — the §63 table (28 engineering-domain rows,
    exact mission column set) plus supplementary status, caveat and
    physical-qualification sections. Software completion and physical
    qualification are reported strictly separately (mission.md §63).
  * evidence/completion-dashboard.json — machine-readable counts, materialized
    per-domain item id lists, source inventory digest, mapping digest,
    generator version, timestamp and git SHA.

Honesty rules enforced by this tool:
  * every count is derived from the committed inventory copy — nothing is invented;
  * unmapped streams (27/29/32/36/37/38) and the composite-stream double-count
    rule are disclosed visibly, never hidden;
  * Integrated/Verified are labelled proxies pending owner confirmation and never
    claim certification, qualification or owner acceptance;
  * the physical-qualification section reports S62-01..S62-08 from the inventory
    with their recorded deferral; no software column feeds any physical claim.

Usage:
    python tools/completion-dashboard.py            # regenerate docs + evidence
    python tools/completion-dashboard.py --check    # fail (exit 1) if committed output is stale
    python tools/completion-dashboard.py --dry-run  # print the evidence JSON to stdout, write nothing

Determinism: docs/completion-dashboard.md contains no timestamps; --check
compares the regenerated document and the non-volatile evidence fields
(everything except `generated_at` and `generated_by_commit`).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

TOOL_VERSION = "1.0"
REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_INVENTORY = REPO_ROOT / "requirements" / "mission-inventory.json"
DEFAULT_MAPPING = REPO_ROOT / "requirements" / "dashboard-domains.json"
DOC_OUT = REPO_ROOT / "docs" / "completion-dashboard.md"
EVIDENCE_OUT = REPO_ROOT / "evidence" / "completion-dashboard.json"

# Fields in the evidence JSON that vary between regenerations and are excluded
# from --check comparison (the document itself is fully deterministic).
VOLATILE_EVIDENCE_FIELDS = ("generated_at", "generated_by_commit")


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def git_sha() -> str:
    try:
        out = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            cwd=REPO_ROOT, capture_output=True, text=True, check=True,
        )
        return out.stdout.strip()
    except Exception:
        return "UNAVAILABLE"


def evidence_text(item: dict) -> str:
    ev = item.get("evidence")
    if ev is None:
        return ""
    if isinstance(ev, list):
        return " ".join(str(x) for x in ev)
    return str(ev)


def expand_streams(stream: str, composites: dict[str, list[str]]) -> list[str]:
    if stream in composites:
        return list(composites[stream])
    return [stream]


def load_inputs(inventory_path: Path, mapping_path: Path):
    inv_raw = inventory_path.read_text(encoding="utf-8")
    inventory = json.loads(inv_raw)
    cc = inventory.get("controlled_copy")
    if not cc or not cc.get("source_sha256"):
        raise SystemExit("error: inventory copy lacks controlled_copy provenance; run tools/make-mission-inventory.py")
    mapping_raw = mapping_path.read_text(encoding="utf-8")
    mapping = json.loads(mapping_raw)
    return inventory, mapping, sha256_text(inv_raw), sha256_text(mapping_raw)


def compute(inventory: dict, mapping: dict, inventory_sha: str, mapping_sha: str) -> dict:
    items = inventory["items"]
    composites = mapping["composite_streams"]["assignments"]
    excluded_sections = set(mapping["excluded_sections"]["sections"])
    unmapped = mapping["unmapped_streams"]["streams"]
    repo_pat = re.compile(mapping["column_semantics"]["integrated_evidence_path_regex"])
    test_pat = re.compile(mapping["column_semantics"]["verified_evidence_path_regex"])

    status_cols = ("IMPLEMENTED", "PARTIAL", "DEFERRED", "UNASSESED", "MISSING", "DOC_ONLY", "MOCK")

    # Partition every item: excluded (§62-65) | mapped domain items | unmapped-stream items.
    excluded = [it for it in items if it.get("section") in excluded_sections]
    rest = [it for it in items if it.get("section") not in excluded_sections]
    unmapped_items = [it for it in rest if it["stream"] in unmapped]
    domain_items = [it for it in rest if it["stream"] not in unmapped]

    # A domain item must map to at least one domain via its expanded streams.
    stream_to_domains: dict[str, list[str]] = {}
    for domain in mapping["domains"]:
        for s in domain["streams"]:
            stream_to_domains.setdefault(s, []).append(domain["name"])

    uncovered = [it for it in domain_items if not any(stream_to_domains.get(s) for s in expand_streams(it["stream"], composites))]
    if uncovered:
        ids = sorted(it["id"] for it in uncovered)
        raise SystemExit(f"error: inventory items not covered by any dashboard domain: {ids}")

    domains_out = {}
    for domain in mapping["domains"]:
        streams = set(domain["streams"])
        members = [
            it for it in domain_items
            if streams & set(expand_streams(it["stream"], composites))
        ]
        counts = {c: 0 for c in status_cols}
        integrated = verified = 0
        for it in members:
            counts[it["status"]] = counts.get(it["status"], 0) + 1
            if it["status"] == "IMPLEMENTED":
                text = evidence_text(it)
                if repo_pat.search(text):
                    integrated += 1
                if test_pat.search(text):
                    verified += 1
        required = len(members)
        implemented = counts["IMPLEMENTED"]
        domains_out[domain["name"]] = {
            "streams": domain["streams"],
            "required_features": required,
            "implemented": implemented,
            "integrated_proxy": integrated,
            "verified_proxy": verified,
            "remaining": required - implemented,
            "completion_percent": round(implemented / required * 100, 1) if required else 0.0,
            "status_breakdown": counts,
            "item_ids": sorted(it["id"] for it in members),
        }

    unmapped_out = {}
    for s in sorted(unmapped):
        members = [it for it in unmapped_items if it["stream"] == s]
        counts = {c: 0 for c in status_cols}
        for it in members:
            counts[it["status"]] = counts.get(it["status"], 0) + 1
        unmapped_out[s] = {"name": unmapped[s], "total": len(members), "status_breakdown": counts}

    excluded_out = {}
    for it in excluded:
        excluded_out[it["section"]] = excluded_out.get(it["section"], 0) + 1

    # Reconciliation identities (fail loudly rather than emit inconsistent counts).
    unique_domain_ids = set()
    for d in domains_out.values():
        unique_domain_ids.update(d["item_ids"])
    assert len(unique_domain_ids) + len(unmapped_items) + len(excluded) == len(items), "reconciliation failed"
    double_counted = sum(d["required_features"] for d in domains_out.values()) - len(unique_domain_ids)

    physical = []
    by_id = {it["id"]: it for it in items}
    for pid in mapping["physical_qualification"]["items"]:
        it = by_id.get(pid)
        if it is None:
            raise SystemExit(f"error: physical-qualification item {pid} missing from controlled inventory")
        physical.append({"id": pid, "text": it["text"].strip(), "status": it["status"]})

    totals = {c: 0 for c in status_cols}
    for it in items:
        totals[it["status"]] = totals.get(it["status"], 0) + 1

    return {
        "inventory": {
            "path": "requirements/mission-inventory.json",
            "version": inventory.get("version"),
            "source_path": cc_safe(inventory),
            "source_sha256": inventory["controlled_copy"]["source_sha256"],
            "controlled_copy_sha256": inventory_sha,
            "total_items": len(items),
            "status_totals": totals,
        },
        "mapping": {
            "path": "requirements/dashboard-domains.json",
            "version": mapping.get("version"),
            "mapping_sha256": mapping_sha,
            "domains": len(mapping["domains"]),
            "composite_rule": mapping["composite_streams"]["rule"],
        },
        "domains": domains_out,
        "streams_without_dashboard_row": unmapped_out,
        "excluded_sections": {
            "sections": sorted(excluded_sections),
            "item_counts_by_section": excluded_out,
            "total_excluded": len(excluded),
            "rationale": mapping["excluded_sections"]["rationale"],
        },
        "reconciliation": {
            "total_items": len(items),
            "excluded_items": len(excluded),
            "unique_items_in_dashboard_domains": len(unique_domain_ids),
            "items_on_streams_without_dashboard_row": len(unmapped_items),
            "cross_domain_double_counted_rows": double_counted,
            "identity": "unique_domain_items + unmapped_items + excluded_items == total_items",
        },
        "column_semantics": mapping["column_semantics"],
        "physical_qualification": physical,
    }


def cc_safe(inventory: dict) -> str:
    return inventory.get("controlled_copy", {}).get("source_path", "unknown")


def render_markdown(result: dict, git: str) -> str:
    sem = result["column_semantics"]
    lines: list[str] = []
    a = lines.append
    a("# Mission §63 — Mandatory completion dashboard")
    a("")
    a("GENERATED FILE — do not edit by hand. Regenerate with `python tools/completion-dashboard.py`")
    a("(generator version %s). Machine-readable counts: `evidence/completion-dashboard.json`." % TOOL_VERSION)
    a("")
    a("- Controlled inventory: `requirements/mission-inventory.json` v%s, %d items, source SHA-256 `%s`" % (
        result["inventory"]["version"], result["inventory"]["total_items"],
        result["inventory"]["source_sha256"]))
    a("- Controlled domain mapping: `requirements/dashboard-domains.json` v%s, %d §63 domains, SHA-256 `%s`" % (
        result["mapping"]["version"], result["mapping"]["domains"], result["mapping"]["mapping_sha256"]))
    a("- Generating tool: `tools/completion-dashboard.py` v%s; the commit this generation was run at is recorded in `evidence/completion-dashboard.json` (`generated_by_commit`)." % TOOL_VERSION)
    a("")
    a("## Software completion by engineering domain")
    a("")
    a("| Engineering domain | Required features | Implemented | Integrated | Verified | Remaining |")
    a("|---|---:|---:|---:|---:|---:|")
    for name, d in result["domains"].items():
        a("| %s | %d | %d | %d\\* | %d\\* | %d |" % (
            name, d["required_features"], d["implemented"],
            d["integrated_proxy"], d["verified_proxy"], d["remaining"]))
    a("")
    a("\\* **Integrated** and **Verified** are PROXY columns pending owner confirmation (%s). "
      "Integrated = IMPLEMENTED items whose inventory evidence cites an in-repo path. "
      "Verified = IMPLEMENTED items whose evidence cites executed-test evidence under `tests/` or `evidence/`. "
      "Neither column claims certification, qualification or owner acceptance; the full U4 semantics "
      "(Integrated = merged to main AND wired into the running application; Verified = executed-test "
      "evidence at an exact revision or owner acceptance) require an owner decision." % sem["status"].split(".")[0])
    a("")
    a("### Per-domain status breakdown (deduplicated within each domain)")
    a("")
    cols = ("IMPLEMENTED", "PARTIAL", "DEFERRED", "UNASSESED", "MISSING", "DOC_ONLY", "MOCK")
    col_labels = {"UNASSESED": "Unassessed", "DOC_ONLY": "Doc only"}
    a("| Engineering domain | " + " | ".join(col_labels.get(c, c.title().replace("_", " ")) for c in cols) + " | Completion % |")
    a("|---|" + "---:|" * (len(cols) + 1))
    for name, d in result["domains"].items():
        row = " | ".join(str(d["status_breakdown"][c]) for c in cols)
        a("| %s | %s | %.1f%% |" % (name, row, d["completion_percent"]))
    a("")
    rec = result["reconciliation"]
    a("## Caveats (disclosed, not hidden)")
    a("")
    a("1. **Unmapped streams.** §56 streams with no §63 dashboard row carry %d inventory items; "
      "they are reported below and are NOT counted in any domain row. Their disposition is an open owner decision:" % rec["items_on_streams_without_dashboard_row"])
    a("")
    a("| Stream | §56 responsibility | Items | Status breakdown |")
    a("|---|---|---:|---|")
    for s, u in result["streams_without_dashboard_row"].items():
        breakdown = ", ".join(f"{k}: {v}" for k, v in u["status_breakdown"].items() if v)
        a("| %s | %s | %d | %s |" % (s, u["name"], u["total"], breakdown))
    a("")
    a("2. **Composite-stream double-count rule (declared).** %s" % result["mapping"]["composite_rule"])
    a("   Cross-domain double-counted rows in this table: **%d** (unique items in domain rows: %d; per-domain sums exceed unique coverage by this amount)." % (
        rec["cross_domain_double_counted_rows"], rec["unique_items_in_dashboard_domains"]))
    a("")
    a("3. **Excluded sections.** Mission §62–§65 items (%d total: %s) are process/reporting rules, "
      "not domain features, and are excluded from domain counts (§62 is reported in the physical-qualification section below)." % (
        rec["excluded_items"],
        ", ".join("§%d: %d" % (s, n) for s, n in result["excluded_sections"]["item_counts_by_section"].items())))
    a("")
    a("4. **Column semantics.** Implemented/Remaining derive directly from inventory statuses. "
      "Integrated/Verified are documented proxies (see footnote); no inventory status maps 1:1 to them. "
      "Owner confirmation is pending.")
    a("")
    a("## Physical qualification (reported separately — never derived from the software table above)")
    a("")
    a("Mission §63: *\"Report software completion and physical qualification separately.\"* "
      "The eight §62 boundary categories below are **NOT** qualified by any software evidence; "
      "virtual/simulated evidence never substitutes physical qualification (mission §62). "
      "U4 closure (2026-12-18) recorded all eight as DEFERRED with the exact remaining procedure, "
      "acceptance criteria and expected evidence.")
    a("")
    a("| Item | Category | Inventory status | Closure disposition |")
    a("|---|---|---|---|")
    for p in result["physical_qualification"]:
        a("| %s | %s | %s | DEFERRED — pending physical/external/owner inputs (U4 closure record) |" % (
            p["id"], p["text"].rstrip("."), p["status"]))
    a("")
    a("No certification, qualification or owner acceptance is claimed anywhere in this dashboard.")
    a("")
    return "\n".join(lines)


def build_evidence(result: dict, git: str) -> dict:
    ev = {
        "artifact": "mission §63 completion dashboard evidence",
        "generator": "tools/completion-dashboard.py",
        "generator_version": TOOL_VERSION,
        "generated_by_commit": git,
        "note": "Counts derived exclusively from the committed controlled inventory copy. Integrated/Verified are documented proxies pending owner confirmation. Software completion and physical qualification are reported separately.",
    }
    ev.update(result)
    ev["generated_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    # Stable key order for deterministic comparison of non-volatile fields.
    return json.loads(json.dumps(ev, sort_keys=True))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory", type=Path, default=DEFAULT_INVENTORY)
    parser.add_argument("--mapping", type=Path, default=DEFAULT_MAPPING)
    parser.add_argument("--check", action="store_true", help="fail if committed docs/evidence are stale")
    parser.add_argument("--dry-run", action="store_true", help="print evidence JSON to stdout without writing")
    args = parser.parse_args(argv)

    inventory, mapping, inv_sha, map_sha = load_inputs(args.inventory, args.mapping)
    result = compute(inventory, mapping, inv_sha, map_sha)
    git = git_sha()
    doc = render_markdown(result, git)
    evidence = build_evidence(result, git)

    if args.dry_run:
        print(json.dumps(evidence, indent=2, sort_keys=True))
        return 0

    if args.check:
        problems = []
        if not DOC_OUT.exists() or DOC_OUT.read_text(encoding="utf-8") != doc:
            problems.append(str(DOC_OUT.relative_to(REPO_ROOT)) + " is stale or missing")
        if not EVIDENCE_OUT.exists():
            problems.append(str(EVIDENCE_OUT.relative_to(REPO_ROOT)) + " is missing")
        else:
            committed = json.loads(EVIDENCE_OUT.read_text(encoding="utf-8"))
            recomputed = {k: v for k, v in evidence.items() if k not in VOLATILE_EVIDENCE_FIELDS}
            committed_stable = {k: v for k, v in committed.items() if k not in VOLATILE_EVIDENCE_FIELDS}
            if committed_stable != recomputed:
                problems.append(str(EVIDENCE_OUT.relative_to(REPO_ROOT)) + " does not match recomputation")
        if problems:
            print("FAIL: completion dashboard stale:")
            for p in problems:
                print("  - " + p)
            return 1
        print("OK: completion dashboard up to date (%d domains; %d items reconciled)" % (
            result["mapping"]["domains"], result["reconciliation"]["total_items"]))
        return 0

    DOC_OUT.write_text(doc, encoding="utf-8", newline="\n")
    EVIDENCE_OUT.write_text(json.dumps(evidence, indent=2, sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    print("OK: wrote %s and %s" % (DOC_OUT.relative_to(REPO_ROOT), EVIDENCE_OUT.relative_to(REPO_ROOT)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())