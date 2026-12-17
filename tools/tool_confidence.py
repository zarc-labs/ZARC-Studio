# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""SAF-024: bounded, offline tool-confidence declarations, not qualification."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
DIRECTION = "docs/governance/cr-001-safety-qualification-direction.json"
LIMIT = 1_000_000


def unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON field: " + key)
        result[key] = value
    return result


def decode(raw):
    if not isinstance(raw, bytes) or not 0 < len(raw) <= LIMIT:
        raise ValueError("invalid input size")
    return json.loads(raw.decode("utf-8"), object_pairs_hook=unique_pairs)


def bounded_read(path):
    with Path(path).open("rb") as stream:
        return stream.read(LIMIT + 1)


def text(value, maximum):
    return (isinstance(value, str) and 0 < len(value) <= maximum
            and bool(value.strip()) and all(ord(c) >= 32 for c in value))


def digest(value):
    return isinstance(value, str) and re.fullmatch(r"[a-f0-9]{64}", value) is not None


def exact(value, fields):
    return isinstance(value, dict) and set(value) == set(fields)


def build_report(direction_bytes, assessment_bytes):
    direction = decode(direction_bytes)
    assessment = decode(assessment_bytes)
    if (not isinstance(direction, dict)
            or direction.get("schema") != "zarc.safety-qualification-direction/1"
            or direction.get("status") != "OWNER_DIRECTION_CONFIRMED"
            or direction.get("change_request") != "CR-001"
            or direction.get("formal_change_request_disposition") != "OPEN"
            or direction.get("acceptance") != "NOT RUN"):
        raise ValueError("safety direction changed; review required")
    if direction.get("selected_reference_scope") != {
            "environment": "VIRTUAL_DEVELOPMENT", "asil_claim": "NONE",
            "product_safety_acceptance": "NOT RUN", "physical_qualification": "NOT RUN"}:
        raise ValueError("safety scope changed; review required")
    work = direction.get("candidate_checklist")
    if not isinstance(work, list) or not all(isinstance(row, dict) for row in work):
        raise ValueError("invalid work product inventory")
    matches = [row for row in work if row.get("id") == "SAF-WP-08"]
    if len(matches) != 1 or any(matches[0].get(k) != v for k, v in {
            "execution": "NOT RUN", "review": "NOT RECORDED",
            "applicability": "PENDING CONFIGURATION ASSESSMENT"}.items()):
        raise ValueError("tool confidence work product changed; review required")
    work_product = matches[0]
    direction_sha = hashlib.sha256(direction_bytes).hexdigest()
    if (not exact(assessment, ("schema", "direction_sha256", "configuration_sha256", "tools"))
            or assessment["schema"] != "zarc-studio.tool-confidence-declarations/1"
            or assessment["direction_sha256"] != direction_sha
            or not digest(assessment["configuration_sha256"])):
        raise ValueError("invalid or stale assessment identity")
    tools = assessment["tools"]
    if not isinstance(tools, list) or not 1 <= len(tools) <= 100:
        raise ValueError("invalid tool inventory")
    fields = ("id", "name", "version", "artifact_sha256", "intended_use",
              "possible_error", "detection_method", "validation_plan", "evidence_refs")
    rows = []
    seen = set()
    for tool in tools:
        if (not exact(tool, fields) or not text(tool["id"], 64)
                or re.fullmatch(r"[A-Z][A-Z0-9-]*", tool["id"]) is None
                or tool["id"] in seen or not digest(tool["artifact_sha256"])
                or any(not text(tool[k], 2000) for k in fields[1:-1] if k != "artifact_sha256")):
            raise ValueError("invalid or duplicate tool declaration")
        refs = tool["evidence_refs"]
        if (not isinstance(refs, list) or len(refs) > 100
                or any(not text(ref, 256) for ref in refs)
                or len(set(refs)) != len(refs)):
            raise ValueError("invalid evidence references")
        seen.add(tool["id"])
        rows.append({**tool, "evidence_refs": sorted(refs),
                     "evidence_status": "DECLARED_NOT_VERIFIED" if refs else "MISSING",
                     "assessment_status": "INDEPENDENT REVIEW REQUIRED"})
    result = {
        "schema": "zarc-studio.tool-confidence-review/1",
        "direction_sha256": direction_sha,
        "assessment_sha256": hashlib.sha256(assessment_bytes).hexdigest(),
        "configuration_sha256": assessment["configuration_sha256"],
        "work_product": work_product["id"],
        "required_evidence": work_product["required_evidence"],
        "tools": sorted(rows, key=lambda row: row["id"]),
        "execution": "NOT RUN", "qualification": "NOT ASSESSED", "acceptance": "NOT RUN",
        "limitations": "Tool versions, digests and evidence are declarations; no artifact or tool execution, confidence classification, or independent approval is verified."
    }
    if len(json.dumps(result, ensure_ascii=False).encode("utf-8")) > LIMIT:
        raise ValueError("report exceeds byte limit")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("assessment", type=Path)
    args = parser.parse_args()
    try:
        result = build_report(bounded_read(ROOT / DIRECTION), bounded_read(args.assessment))
        print(json.dumps(result, indent=2, ensure_ascii=False))
    except (OSError, ValueError, KeyError, TypeError) as error:
        print("tool confidence: " + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
