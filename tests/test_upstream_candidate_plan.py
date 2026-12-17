# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
from copy import deepcopy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import upstream_candidate_plan as gate

class CandidatePlanTests(unittest.TestCase):
    def setUp(self):
        self.blobs = {p: "a" * 40 for p in ("design.md", "src/a.c", "tests/a.py", ".github/workflows/test.yml")}
        self.row = {"requirement_id": "A", "design": "design.md", "source_paths": ["src/a.c"],
                    "test_paths": ["tests/a.py"], "unit_test_ids": ["tests.a.TestA.test_it"],
                    "scope": "Partial fixture", "workflow": ".github/workflows/test.yml"}
        self.document = {"schema": 1, "links": [self.row]}

    def test_partial_and_unallocated(self):
        a, b = gate.plan(self.document, {"A", "B"}, self.blobs)
        self.assertEqual(a["execution"], "NOT RUN")
        self.assertEqual(a["studio_compatibility"], "NOT ASSESSED")
        self.assertEqual(a["source_paths"][0]["git_blob"], "a" * 40)
        self.assertEqual(b["allocation"], "NO UPSTREAM CANDIDATE LINK")

    def test_retired_workflow_not_active(self):
        self.row["workflow"] = None
        self.row["retired_workflow"] = ".github/workflows/old.yml"
        self.row["retired_workflow_test_refs"] = [{"test_path": "obsolete"}]
        a = gate.plan(self.document, {"A"}, self.blobs)[0]
        self.assertIsNone(a["active_workflow"])
        self.assertEqual(a["workflow_test_refs"], [])

    def test_invalid_paths_and_ids(self):
        for key, value in (("design", "../a"), ("design", "missing.md"),
                           ("requirement_id", "UNKNOWN"), ("unit_test_ids", ["bad; command"])):
            with self.subTest(key=key):
                doc = deepcopy(self.document)
                doc["links"][0][key] = value
                with self.assertRaises(ValueError):
                    gate.plan(doc, {"A"}, self.blobs)

    def test_duplicate_and_unlinked_selector(self):
        self.document["links"].append(deepcopy(self.row))
        with self.assertRaises(ValueError):
            gate.plan(self.document, {"A"}, self.blobs)
        self.document["links"].pop()
        self.row["workflow_test_refs"] = [{"job": "test", "test_path": "other", "selector": "x", "scope": "x"}]
        with self.assertRaises(ValueError):
            gate.plan(self.document, {"A"}, self.blobs)

if __name__ == "__main__":
    unittest.main()
