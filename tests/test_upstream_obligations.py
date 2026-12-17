# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import csv
import importlib.util
import io
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location(
    "obligations", Path(__file__).resolve().parents[1] / "tools/upstream_obligations.py")
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

def csv_bytes(header, rows):
    stream = io.StringIO(newline="")
    writer = csv.writer(stream)
    writer.writerow(header)
    writer.writerows(rows)
    return stream.getvalue().encode()

class ObligationsTest(unittest.TestCase):
    def setUp(self):
        self.req_header = ["ID", "Requirement", "Acceptance", "Verification_method",
                           "Status", "Evidence", "Applicability", "Scope"]
        self.reqs = [["A", "A requirement", "A acceptance", "Analysis, Test and HIL",
                      "DRAFT", "NOT RUN", "IF X", "H0"],
                     ["B", "B requirement", "B acceptance", "Review",
                      "DRAFT", "NOT RUN", "ALL", "H0"]]
        self.files = {
            "requirements.csv": csv_bytes(self.req_header, self.reqs),
            "trace.csv": csv_bytes(["Requirement_ID", "Verification_ID", "Method", "Evidence"],
                                   [["A", "V-A", "Analysis, Test and HIL", "NOT RUN"],
                                    ["B", "V-B", "Review", "NOT RUN"]]),
            "clauses.csv": csv_bytes(["Clause_ID", "Parent_ID", "Scope", "Requirement", "Acceptance"],
                                     [["A.1", "A", "D", "Clause requirement", "Clause acceptance"]]),
        }
        self.snapshot = {"ids": {"requirements": ["A", "B"], "clauses": ["A.1"]},
                         "counts": {"requirements": 2, "clauses": 1}}
        self.features = {"features": [{"id": "F", "baseline": ["A"],
                                      "tests": ["tests/test.mjs"], "note": "narrow candidate"}]}

    def test_inventory(self):
        a, b = gate.inventory(self.files, self.snapshot, self.features)
        self.assertTrue(a["hil_obligation"])
        self.assertTrue(a["virtual_execution_candidate"])
        self.assertEqual(a["studio_assessment"], "CANDIDATE LINK ONLY")
        self.assertEqual(a["clauses"][0]["clause_id"], "A.1")
        self.assertFalse(b["virtual_execution_candidate"])
        self.assertEqual(b["studio_assessment"], "NOT ASSESSED")
        self.assertEqual(a["source_evidence"], "NOT RUN")

    def test_clause_feature_mapping_is_not_inherited(self):
        self.features["features"][0]["baseline"] = ["A.1"]
        a, b = gate.inventory(self.files, self.snapshot, self.features)
        self.assertEqual(a["studio_candidates"], [])
        self.assertEqual(a["clauses"][0]["studio_candidates"][0]["feature_id"], "F")
        self.assertEqual(a["clauses"][0]["studio_candidates"][0]["status"], "CANDIDATE LINK ONLY")
        self.assertEqual(b["studio_candidates"], [])
        self.features["features"][0]["baseline"].append("A.1")
        with self.assertRaises(ValueError):
            gate.inventory(self.files, self.snapshot, self.features)

    def test_missing_trace(self):
        self.files["trace.csv"] = csv_bytes(["Requirement_ID", "Verification_ID", "Method", "Evidence"],
                                            [["A", "V-A", "Analysis, Test and HIL", "NOT RUN"]])
        with self.assertRaises(ValueError):
            gate.inventory(self.files, self.snapshot, self.features)

    def test_duplicate_and_unknown_method(self):
        self.files["requirements.csv"] = csv_bytes(self.req_header, self.reqs + [self.reqs[0]])
        with self.assertRaises(ValueError):
            gate.inventory(self.files, self.snapshot, self.features)
        self.reqs[0][3] = "Unknown"
        self.files["requirements.csv"] = csv_bytes(self.req_header, self.reqs)
        with self.assertRaises(ValueError):
            gate.inventory(self.files, self.snapshot, self.features)

    def test_orphan_clause_and_feature(self):
        original = self.files["clauses.csv"]
        self.files["clauses.csv"] = csv_bytes(["Clause_ID", "Parent_ID", "Scope", "Requirement", "Acceptance"],
                                               [["A.1", "C", "D", "R", "A"]])
        with self.assertRaises(ValueError):
            gate.inventory(self.files, self.snapshot, self.features)
        self.files["clauses.csv"] = original
        self.features["features"][0]["baseline"] = ["C"]
        with self.assertRaises(ValueError):
            gate.inventory(self.files, self.snapshot, self.features)

if __name__ == "__main__":
    unittest.main()
