# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Draft standards inventory validation and deterministic, read-only reporting."""
import argparse
import copy
import hashlib
import json
from pathlib import Path
import sys
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
FIELDS = ("recognition", "metadataExtraction", "parsing", "import", "export", "roundTrip")
STATES = {"NOT_APPLICABLE", "NOT_DEMONSTRATED", "LIMITED_PROFILE", "RELATED_PROFILE_ONLY"}
ACTIVE = {"LIMITED_PROFILE", "RELATED_PROFILE_ONLY"}
RECORD_KEYS = {"id", "name", "category", "applicability", "reference", "profile",
               "capabilities", "internalVerification", "formalConformance",
               "independentCertification", "implementation", "tests", "limitations"}

def require(ok, message):
    if not ok:
        raise ValueError(message)

def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, "duplicate JSON key: " + key)
        result[key] = value
    return result

def load(path, max_bytes=8_000_000):
    with path.open("rb") as stream:
        raw = stream.read(max_bytes + 1)
    require(len(raw) <= max_bytes, "input exceeds byte limit")
    return json.loads(raw.decode("utf-8"), object_pairs_hook=unique_object), hashlib.sha256(raw).hexdigest()

def validate(doc, tasks, root=ROOT):
    require(type(doc) is dict and set(doc) == {"schema", "scope", "records", "workItems"}, "invalid register fields")
    require(type(doc["schema"]) is int and doc["schema"] == 1, "unsupported schema")
    require(isinstance(doc["scope"], str) and doc["scope"].strip(), "scope missing")
    expected = {t["id"]: t["description"] for t in tasks["tasks"] if t["id"].startswith("STD-")}
    expected_records = ["STD-%03d" % i for i in range(1, 36)]
    expected_work = ["STD-%03d" % i for i in range(36, 41)]
    require(set(expected) == set(expected_records + expected_work), "standards task scope changed")
    require(type(doc["records"]) is list and type(doc["workItems"]) is list, "records must be lists")
    require([r["id"] for r in doc["records"]] == expected_records, "missing, duplicate or reordered standard")
    require([r["id"] for r in doc["workItems"]] == expected_work, "missing, duplicate or reordered work item")
    for r in doc["records"]:
        key = r["id"]
        require(set(r) == RECORD_KEYS and r["name"] == expected[key], key + ": record mismatch")
        require(r["category"] in {"LIFECYCLE", "REGULATION", "INTERFACE", "FORMAT"}, key + ": category")
        require(r["applicability"] == "REVIEW_REQUIRED", key + ": applicability cannot be approved by this register")
        ref = r["reference"]
        require(type(ref) is dict and set(ref) == {"url", "label", "normativeEdition"}, key + ": reference")
        parsed = urlsplit(ref["url"])
        require(parsed.scheme == "https" and bool(parsed.hostname) and not parsed.username and not parsed.password, key + ": reference URL")
        require(isinstance(ref["label"], str) and bool(ref["label"].strip()) and ref["normativeEdition"] == "NOT_SELECTED", key + ": edition admission required")
        caps = r["capabilities"]
        require(type(caps) is dict and set(caps) == set(FIELDS) and all(v in STATES for v in caps.values()), key + ": invalid capability")
        active = any(v in ACTIVE for v in caps.values())
        if caps["roundTrip"] in ACTIVE:
            require(caps["import"] == caps["export"] == caps["roundTrip"], key + ": round trip requires matching import and export")
        if caps["import"] in ACTIVE:
            require(caps["parsing"] == caps["import"], key + ": import requires corresponding parsing")
        if caps["metadataExtraction"] in ACTIVE:
            require(caps["recognition"] == caps["metadataExtraction"], key + ": metadata requires recognition")
        if r["category"] in {"LIFECYCLE", "REGULATION"}:
            require(all(v == "NOT_APPLICABLE" for v in caps.values()), key + ": file operations not applicable to lifecycle/regulation")
        require(r["formalConformance"] == r["independentCertification"] == "NOT_ASSESSED", key + ": unsupported conformance/certification claim")
        require(r["internalVerification"] == ("TEST_REFERENCES_ONLY" if active else "NOT_RUN"), key + ": unsupported execution claim")
        require(isinstance(r["limitations"], str) and bool(r["limitations"].strip()), key + ": limitations missing")
        require((isinstance(r["profile"], str) and bool(r["profile"].strip())) if active else r["profile"] is None, key + ": profile required or unexpected")
        for field in ("implementation", "tests"):
            refs = r[field]
            require(type(refs) is list and len(refs) == len(set(refs)) and bool(refs) == active, key + ": missing or unexpected " + field)
            for item in refs:
                require(isinstance(item, str) and item and not Path(item).is_absolute() and ".." not in Path(item).parts, key + ": invalid repository path")
                path = (root / item).resolve()
                require(path.is_relative_to(root.resolve()) and path.is_file(), key + ": missing referenced file: " + item)
                if field == "tests":
                    require(item.startswith("tests/"), key + ": test outside tests")
    for row in doc["workItems"]:
        require(set(row) == {"id", "name", "disposition", "limitation"} and row["name"] == expected[row["id"]] and row["disposition"] == "OPEN" and isinstance(row["limitation"], str) and bool(row["limitation"].strip()), row["id"] + ": invalid work item")

def self_test(doc, tasks):
    validate(doc, tasks)
    def row(d, n=0):
        return d["records"][n]
    cases = [
        lambda d: d["records"].pop(),
        lambda d: d["records"].append(copy.deepcopy(row(d))),
        lambda d: d["workItems"].pop(),
        lambda d: row(d).update(name="invented standard"),
        lambda d: row(d).update(applicability="APPROVED"),
        lambda d: row(d).update(formalConformance="CONFORMANT"),
        lambda d: row(d).update(independentCertification="CERTIFIED"),
        lambda d: row(d, 9)["capabilities"].update(roundTrip="LIMITED_PROFILE"),
        lambda d: row(d, 9)["capabilities"].update({"import": "NOT_DEMONSTRATED"}),
        lambda d: row(d, 9).update(tests=["tests/nonexistent.test.mjs"]),
        lambda d: row(d, 9).update(implementation=["../outside"]),
        lambda d: row(d, 9).update(internalVerification="PASSED"),
        lambda d: row(d, 9).update(profile=None),
        lambda d: row(d)["reference"].update(normativeEdition="APPROVED"),
    ]
    for mutate in cases:
        candidate = copy.deepcopy(doc)
        mutate(candidate)
        try:
            validate(candidate, tasks)
        except (ValueError, KeyError, TypeError):
            continue
        raise RuntimeError("negative case was accepted")
    try:
        json.loads('{"x":1,"x":2}', object_pairs_hook=unique_object)
    except ValueError:
        pass
    else:
        raise RuntimeError("duplicate key accepted")
    print(f"{len(cases)+1} negative standards register cases rejected")

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--id", help="report one STD-xxx standard or work item")
    parser.add_argument("--registry", type=Path, default=ROOT / "requirements/standards-applicability.json")
    args = parser.parse_args()
    doc, digest = load(args.registry)
    tasks, task_digest = load(ROOT / "requirements/tasks.json")
    validate(doc, tasks)
    if args.self_test:
        self_test(doc, tasks)
        return
    rows = doc["records"] + doc["workItems"]
    if args.id:
        rows = [r for r in rows if r["id"] == args.id]
        require(bool(rows), "unknown standard task identifier")
    report = {"scope": doc["scope"], "inputSha256": {"registry": digest, "tasks": task_digest},
              "standardsCount": len(doc["records"]), "workItemCount": len(doc["workItems"]),
              "profileCount": sum(r["profile"] is not None for r in doc["records"]),
              "formalConformance": "NOT_ASSESSED", "independentCertification": "NOT_ASSESSED",
              "records": rows}
    print(json.dumps(report, ensure_ascii=False, sort_keys=True, indent=2))

if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError) as exc:
        print("Standards register refused: " + str(exc), file=sys.stderr)
        sys.exit(1)
