# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import copy
import json
import unittest
from upstream_applicability import blob, validate


class ApplicabilityTests(unittest.TestCase):
    def setUp(self):
        self.snapshot = json.dumps({"source": {"commit": "a" * 40},
                                    "ids": {"requirements": ["A"], "clauses": ["A.1"]}}).encode()
        self.register = json.dumps({"requirements": [{"id": "S"}]}).encode()
        self.ledger = {"schema": "studio.upstream-applicability/1", "status": "CANDIDATE_REVIEW",
                       "basis": {"upstream_snapshot_blob": blob(self.snapshot),
                                 "studio_register_blob": blob(self.register),
                                 "upstream_commit": "a" * 40},
                       "records": [
                           {"id": "A", "kind": "requirement", "disposition": "PARTIAL",
                            "studio_requirement_ids": ["S"], "rationale": "Narrow contribution",
                            "reviewer": "Candidate reviewer"},
                           {"id": "A.1", "kind": "clause", "disposition": "PENDING",
                            "studio_requirement_ids": [], "rationale": None, "reviewer": None}]}

    def check(self, ledger=None):
        return validate(self.snapshot, self.register, self.ledger if ledger is None else ledger)

    def test_reverse_and_independent_clause(self):
        report = self.check()
        self.assertEqual(report["reverse"]["S"], ["A"])
        self.assertEqual(report["counts"]["PENDING"], 1)
        self.assertEqual(report["product_acceptance"], "NOT RUN")

    def test_stale_basis(self):
        with self.assertRaisesRegex(ValueError, "Stale"):
            validate(self.snapshot + b" ", self.register, self.ledger)
        with self.assertRaisesRegex(ValueError, "Stale"):
            validate(self.snapshot, self.register + b" ", self.ledger)

    def test_invalid_records(self):
        mutations = [
            lambda x: x["records"].pop(),
            lambda x: x["records"].append(copy.deepcopy(x["records"][0])),
            lambda x: x["records"][1].update(kind="requirement"),
            lambda x: x["records"][0].update(studio_requirement_ids=["GHOST"]),
            lambda x: x["records"][0].update(rationale=""),
            lambda x: x["records"][0].update(disposition="NOT_APPLICABLE"),
            lambda x: x["records"][1].update(studio_requirement_ids=["S"]),
        ]
        for mutate in mutations:
            candidate = copy.deepcopy(self.ledger)
            mutate(candidate)
            with self.assertRaises(ValueError):
                self.check(candidate)


if __name__ == "__main__":
    unittest.main()
