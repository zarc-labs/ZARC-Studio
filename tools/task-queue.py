# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Read-only, machine-readable task queue; never promotes task or requirement status."""
import argparse
import json
import sys

import tasks


def queue(document, state="ready", priority=None, requirement=None, feature=None, phase=None):
    """Use the controlled task validator's readiness rule, not a second verdict ladder."""
    entries = document["tasks"]
    by_id = {entry["id"]: entry for entry in entries}
    if phase is not None and phase not in {entry["phase"] for entry in entries}:
        raise ValueError(f"unknown controlled task phase: {phase}")
    result = []
    for entry in entries:
        ready = tasks.ready(entry, by_id)
        unmet = [
            {"id": dependency, "status": by_id[dependency]["status"]}
            for dependency in entry["dependencies"]
            if by_id[dependency]["status"] not in tasks.VERIFIED
        ]
        category = (
            "ready" if ready else
            "waiting" if entry["status"] == "NOT_STARTED" else
            "blocked" if entry["status"] == "BLOCKED" else
            "other"
        )
        if state != "all" and state != category:
            continue
        if phase is not None and phase != entry["phase"]:
            continue
        if priority is not None and priority != entry["priority"].split("/")[0]:
            continue
        if requirement is not None and requirement not in (entry.get("requirements") or []):
            continue
        if feature is not None and feature not in (entry.get("features") or []):
            continue
        result.append({
            "id": entry["id"],
            "description": entry["description"],
            "phase": entry["phase"],
            "priority": entry["priority"],
            "status": entry["status"],
            "queueState": category,
            "unmetDependencies": unmet,
            "blocker": entry.get("blocker"),
            "requirements": entry.get("requirements") or [],
            "features": entry.get("features") or [],
        })
    # Python's stable sort preserves directive order within each priority.
    result.sort(key=lambda entry: int(entry["priority"].split("/")[0][1:]))
    return {"schema": 1, "selection": state, "priority": priority,
            "requirement": requirement, "feature": feature,
            **({"phase": phase} if phase is not None else {}),
            "count": len(result), "tasks": result}


def self_test():
    def entry(identifier, status, priority, dependencies=(), blocker=None):
        return {"id": identifier, "description": identifier, "phase": "fixture",
                "status": status, "priority": priority,
                "dependencies": list(dependencies), "blocker": blocker}

    document = {"tasks": [
        entry("T-001", "IMPLEMENTED", "P0"),
        entry("T-002", "TESTED", "P1"),
        entry("T-003", "NOT_STARTED", "P1", ["T-001"]),
        entry("T-004", "NOT_STARTED", "P2", ["T-002"]),
        entry("T-005", "NOT_STARTED", "P0/P1"),
        entry("T-006", "BLOCKED", "P0", blocker="fixture gate"),
        entry("T-007", "NOT_STARTED", "P0"),
    ]}
    document["tasks"][2]["requirements"] = ["STU-SIM-004"]
    document["tasks"][3]["requirements"] = ["STU-SIM-004"]
    document["tasks"][3]["features"] = ["STU-FEAT-001"]
    document["tasks"][4]["requirements"] = ["STU-SIG-002"]
    document["tasks"][3]["phase"] = "workspace"
    document["tasks"][4]["phase"] = "workspace"
    document["tasks"][2]["phase"] = "workspace"
    original = json.dumps(document, sort_keys=True)

    def ids(result):
        return [item["id"] for item in result["tasks"]]

    def require(condition, message):
        if not condition:
            raise RuntimeError(message)

    require(ids(queue(document)) == ["T-005", "T-007", "T-004"], "readiness/order")
    waiting = queue(document, "waiting")
    require(ids(waiting) == ["T-003"], "waiting selection")
    require(waiting["tasks"][0]["unmetDependencies"] ==
            [{"id": "T-001", "status": "IMPLEMENTED"}], "unmet dependency")
    require(ids(queue(document, priority="P0")) == ["T-005", "T-007"], "priority")
    require(queue(document, "blocked")["tasks"][0]["blocker"] == "fixture gate", "blocker")
    require(queue(document, "all")["count"] == 7, "inventory")
    require(json.dumps(document, sort_keys=True) == original, "mutated input")
    require(ids(queue(document, requirement="STU-SIM-004")) == ["T-004"], "requirement/readiness")
    require(ids(queue(document, "waiting", requirement="STU-SIM-004")) == ["T-003"], "requirement/waiting")
    require(ids(queue(document, feature="STU-FEAT-001")) == ["T-004"], "feature")
    require(ids(queue(document, requirement="STU-SIG-002", feature="STU-FEAT-001")) == [], "intersection")
    require(queue(document, feature="STU-FEAT-001")["feature"] == "STU-FEAT-001", "filter metadata")
    require(json.dumps(document, sort_keys=True) == original, "filters mutated input")
    require(ids(queue(document, phase="workspace")) == ["T-005", "T-004"], "phase/readiness")
    require(ids(queue(document, "waiting", phase="workspace")) == ["T-003"], "phase/waiting")
    require(ids(queue(document, phase="workspace", priority="P2", feature="STU-FEAT-001")) == ["T-004"], "phase/filter intersection")
    require(ids(queue(document, phase="fixture")) == ["T-007"], "disjoint ready phase")
    require(queue(document, phase="workspace")["phase"] == "workspace", "phase metadata")
    require("phase" not in queue(document), "preserve default response shape")
    try:
        queue(document, phase="unknown")
    except ValueError as error:
        require("unknown controlled task phase" in str(error), "unknown phase refusal")
    else:
        raise RuntimeError("unknown phase was admitted")
    require(json.dumps(document, sort_keys=True) == original, "phase filter mutated input")
    print("21 task-queue regression checks passed")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--state", choices=("ready", "waiting", "blocked", "all"), default="ready")
    parser.add_argument("--priority", choices=tuple("P" + str(n) for n in range(10)))
    parser.add_argument("--requirement", help="exact controlled requirement ID")
    parser.add_argument("--feature", help="exact controlled feature ID")
    parser.add_argument("--phase", help="exact controlled task phase heading")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        self_test()
        return 0
    try:
        # The existing validator checks source, controlled links and publications.
        document = tasks.validate()
        requirements, features = tasks.scope()
        if args.requirement is not None and args.requirement not in {item["id"] for item in requirements}:
            raise ValueError(f"unknown controlled requirement: {args.requirement}")
        if args.feature is not None and args.feature not in {item["id"] for item in features}:
            raise ValueError(f"unknown controlled feature: {args.feature}")
        result = queue(document, args.state, args.priority, args.requirement, args.feature, args.phase)
    except (tasks.TasksError, OSError, ValueError) as error:
        print(f"task queue: {error}", file=sys.stderr)
        return 1
    print(json.dumps(result, indent=2, ensure_ascii=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
