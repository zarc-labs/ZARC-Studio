# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from linked_unit_campaign import plan

class CampaignTest(unittest.TestCase):
    def setUp(self):
        self.snapshot = {"ids": {"requirements": ["R"], "clauses": ["R.1"]}}
        self.link = {"requirement_id": "R", "unit_test_ids": ["tests.test_unit.Case.test_a"],
                     "test_paths": ["tests/test_unit.py"], "scope": "bounded fixture"}
        self.document = {"schema": 1, "links": [self.link]}

    def test_candidate_not_execution(self):
        rows = plan(self.snapshot, self.document)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["state"], "CANDIDATE UNIT ROUTE")
        self.assertEqual(rows[1]["state"], "NO CANDIDATE LINK")
        self.assertTrue(all(r["execution"] == r["acceptance"] == "NOT RUN" for r in rows))

    def test_invalid_selector(self):
        for selectors in [["not.a.test"], ["tests.test_unit.Case.test_a"] * 2]:
            self.link["unit_test_ids"] = selectors
            with self.assertRaises(ValueError):
                plan(self.snapshot, self.document)

    def test_duplicate_and_unknown_obligation(self):
        self.document["links"].append(self.link)
        with self.assertRaises(ValueError):
            plan(self.snapshot, self.document)
        self.document["links"].pop()
        self.link["requirement_id"] = "FOREIGN"
        with self.assertRaises(ValueError):
            plan(self.snapshot, self.document)

if __name__ == "__main__":
    unittest.main()
