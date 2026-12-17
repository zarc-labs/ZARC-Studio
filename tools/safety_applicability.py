# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Read-only CTL-023 safety applicability register from existing controlled inputs."""
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
DIRECTION = "docs/governance/cr-001-safety-qualification-direction.json"
STANDARDS = "requirements/standards-applicability.json"
MAX_BYTES = 2_000_000
WORK_PRODUCTS = tuple(f"SAF-WP-{n:02}" for n in range(1, 10))
STANDARD_IDS = ("STD-001", "STD-003")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON field: " + key)
        result[key] = value
    return result


def read_input(root, name):
    with (root / name).open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    require(0 < len(raw) <= MAX_BYTES, "invalid input size: " + name)
    value = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_pairs)
    require(isinstance(value, dict), "expected object: " + name)
    return value, hashlib.sha256(raw).hexdigest()


def index_rows(rows, field):
    require(isinstance(rows, list) and 0 < len(rows) <= 1000, "invalid row inventory")
    result = {}
    for row in rows:
        require(isinstance(row, dict), "invalid row")
        key = row.get(field)
        require(isinstance(key, str) and key and key not in result, "invalid or duplicate row ID")
        result[key] = row
    return result


def build_register(root=ROOT):
    direction, direction_sha = read_input(root, DIRECTION)
    standards, standards_sha = read_input(root, STANDARDS)
    require(direction.get("schema") == "zarc.safety-qualification-direction/1"
            and direction.get("change_request") == "CR-001"
            and direction.get("status") == "OWNER_DIRECTION_CONFIRMED"
            and direction.get("selection") == "A", "unsupported direction; review required")
    require(direction.get("selected_reference_scope") == {
        "environment": "VIRTUAL_DEVELOPMENT", "asil_claim": "NONE",
        "product_safety_acceptance": "NOT RUN", "physical_qualification": "NOT RUN"},
        "reference scope changed; review required")
    require(direction.get("formal_change_request_disposition") == "OPEN"
            and direction.get("acceptance") == "NOT RUN", "direction verdict changed; review required")
    require(standards.get("schema") == 1, "unsupported standards register")
    work = index_rows(direction.get("candidate_checklist"), "id")
    require(set(work) == set(WORK_PRODUCTS), "work product inventory changed; review required")
    standard = index_rows(standards.get("records"), "id")
    rows = []
    for key in WORK_PRODUCTS:
        row = work[key]
        require(row.get("applicability") == "PENDING CONFIGURATION ASSESSMENT"
                and row.get("execution") == "NOT RUN" and row.get("review") == "NOT RECORDED",
                "work product state changed; review required: " + key)
        for field in ("title", "owner_role", "required_evidence", "due_gate"):
            require(isinstance(row.get(field), str) and bool(row[field].strip()),
                    "missing work product field: " + field)
        links = row.get("requirements")
        require(isinstance(links, list) and len(links) > 0
                and all(isinstance(x, str) and x.startswith("ZARC-") for x in links)
                and len(set(links)) == len(links), "invalid declared requirement links")
        rows.append({k: row[k] for k in ("id", "title", "requirements", "owner_role",
                    "required_evidence", "applicability", "execution", "review", "due_gate")})
    selected = []
    for key in STANDARD_IDS:
        require(key in standard, "missing safety standard: " + key)
        row = standard[key]
        require(row.get("applicability") == "REVIEW_REQUIRED"
                and row.get("formalConformance") == "NOT_ASSESSED"
                and row.get("independentCertification") == "NOT_ASSESSED",
                "standards verdict changed; review required: " + key)
        ref = row.get("reference")
        require(isinstance(ref, dict) and ref.get("normativeEdition") == "NOT_SELECTED",
                "edition selection requires review: " + key)
        selected.append({k: row[k] for k in ("id", "name", "applicability", "reference",
                         "formalConformance", "independentCertification", "limitations")})
    return {"schema": "zarc-studio.safety-applicability-view/1",
            "source_sha256": {DIRECTION: direction_sha, STANDARDS: standards_sha},
            "reference_scope": direction["selected_reference_scope"],
            "work_products": rows, "standards": selected,
            "configuration_assessment": "PENDING", "independent_review": "NOT RECORDED",
            "acceptance": "NOT RUN",
            "limitations": "Read-only view of CR-001 and selected safety standards; no applicability verdict, classification or qualification inferred."}


def main():
    try:
        print(json.dumps(build_register(), ensure_ascii=False, indent=2))
    except (OSError, ValueError, KeyError, TypeError) as error:
        print("safety applicability: " + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
