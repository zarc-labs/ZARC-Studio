# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""CTL-011: read-only candidate target hardware inventory, not qualification."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
DIRECTION = "docs/governance/native-hardware-portability-direction-2026-12-12.json"
MAX_BYTES = 100_000


def unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON field: " + key)
        result[key] = value
    return result


def entries(direction, field):
    values = direction.get(field)
    if (not isinstance(values, list) or not 1 <= len(values) <= 64
            or any(not isinstance(value, str) or not value.strip()
                   or len(value) > 160 for value in values)
            or len(set(values)) != len(values)):
        raise ValueError("invalid candidate inventory: " + field)
    return values


def report(direction):
    if (not isinstance(direction, dict)
            or direction.get("schema") != "zarc.native-hardware-portability-direction/1"
            or direction.get("step") != "5.4"
            or direction.get("selection") != "A"
            or direction.get("status") != "OWNER_DIRECTION_CONFIRMED"
            or direction.get("execution") != "NOT RUN"
            or direction.get("product_acceptance") != "NOT RUN"):
        raise ValueError("unsupported direction or changed verdict; review required")
    basis = direction.get("basis")
    if (not isinstance(basis, dict) or basis.get("repository") != "zarc-labs/ZARC"
            or not isinstance(basis.get("commit"), str)
            or len(basis["commit"]) != 40
            or any(char not in "0123456789abcdef" for char in basis["commit"])):
        raise ValueError("invalid upstream source identity")
    groups = []
    for field, kind in (("candidate_classes", "hardware-class"),
                        ("candidate_isa_scope", "instruction-set"),
                        ("candidate_optional_acceleration", "optional-accelerator")):
        groups.append({"kind": kind, "candidates": [
            {"name": name, "status": "NOT QUALIFIED", "board": None,
             "configuration_sha256": None, "physical_evidence": None,
             "independent_review": "NOT RUN"}
            for name in entries(direction, field)]})
    return {"schema": "zarc-studio.hardware-compatibility-view/1",
            "scope": "Candidate hardware categories only; not a host or board support matrix",
            "upstream_source_commit": basis["commit"],
            "groups": groups, "qualified_configurations": 0,
            "execution": "NOT RUN", "acceptance": "NOT RUN",
            "limitations": "No class, ISA or accelerator establishes compatibility with another. Board, revision, driver, SDK, toolchain, configuration and applicable physical evidence require separate review."}


def read_report(root=ROOT):
    with (root / DIRECTION).open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    if not 0 < len(raw) <= MAX_BYTES:
        raise ValueError("invalid direction size")
    direction = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_pairs)
    result = report(direction)
    result["source_sha256"] = {DIRECTION: hashlib.sha256(raw).hexdigest()}
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true",
                        help="validate the direction inventory and print a one-line verdict")
    args = parser.parse_args(argv)
    try:
        result = read_report()
        if args.check:
            candidates = sum(len(group["candidates"]) for group in result["groups"])
            print("hardware compatibility: OK candidates=%d qualified=%d execution=NOT RUN acceptance=NOT RUN"
                  % (candidates, result["qualified_configurations"]))
            return 0
        print(json.dumps(result, indent=2, ensure_ascii=False))
    except (OSError, ValueError, TypeError) as error:
        print("hardware compatibility: " + str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
