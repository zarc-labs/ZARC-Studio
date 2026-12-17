# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from tools.hardware_compatibility import DIRECTION, ROOT, read_report, report


class HardwareCompatibilityTests(unittest.TestCase):
    def setUp(self):
        self.raw = (ROOT / DIRECTION).read_bytes()
        self.direction = json.loads(self.raw)

    def test_exact_inputs_repeatable_without_qualification(self):
        result = read_report()
        self.assertEqual(result, read_report())
        self.assertEqual(result["source_sha256"][DIRECTION], hashlib.sha256(self.raw).hexdigest())
        self.assertEqual(result["qualified_configurations"], 0)
        fields = ("candidate_classes", "candidate_isa_scope", "candidate_optional_acceleration")
        self.assertEqual(len(result["groups"]), len(fields))
        for group, field in zip(result["groups"], fields):
            self.assertEqual([row["name"] for row in group["candidates"]], self.direction[field])
            for row in group["candidates"]:
                self.assertEqual(row["status"], "NOT QUALIFIED")
                self.assertIsNone(row["board"])
                self.assertIsNone(row["physical_evidence"])

    def test_invalid_or_changed_direction_refused(self):
        mutations = (
            lambda d: d.update(execution="PASS"),
            lambda d: d.update(product_acceptance="ACCEPTED"),
            lambda d: d.update(candidate_classes=[]),
            lambda d: d["candidate_isa_scope"].append(d["candidate_isa_scope"][0]),
            lambda d: d.update(candidate_optional_acceleration=[True]),
            lambda d: d["basis"].update(commit="unknown"),
        )
        for mutate in mutations:
            with self.subTest(mutation=mutate):
                value = copy.deepcopy(self.direction)
                mutate(value)
                with self.assertRaises(ValueError):
                    report(value)

    def test_duplicate_and_oversized_input_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            path = root / DIRECTION
            path.parent.mkdir(parents=True)
            for raw in (b'{"schema": 1, "schema": 2}', b"x" * 100001):
                with self.subTest(length=len(raw)):
                    path.write_bytes(raw)
                    with self.assertRaises(ValueError):
                        read_report(root)


if __name__ == "__main__":
    unittest.main()
