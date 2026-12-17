# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import copy
import hashlib
import json
import unittest

from tools.tool_confidence import ROOT, DIRECTION, build_report


class ToolConfidenceTests(unittest.TestCase):
    def setUp(self):
        self.raw = (ROOT / DIRECTION).read_bytes()
        self.plan = {"schema": "zarc-studio.tool-confidence-declarations/1",
                     "direction_sha256": hashlib.sha256(self.raw).hexdigest(),
                     "configuration_sha256": "a" * 64, "tools": [{
                         "id": "TOOL-1", "name": "Fixture tool", "version": "1.0",
                         "artifact_sha256": "b" * 64, "intended_use": "Review fixture",
                         "possible_error": "Omitted record", "detection_method": "Compare counts",
                         "validation_plan": "Known fixture checks", "evidence_refs": ["EVD-1"]}]}

    def run_plan(self, value):
        return build_report(self.raw, json.dumps(value).encode("utf-8"))

    def test_repeatable_declaration_is_not_qualification(self):
        result = self.run_plan(self.plan)
        self.assertEqual(result, self.run_plan(self.plan))
        self.assertEqual(result["work_product"], "SAF-WP-08")
        self.assertEqual(result["qualification"], "NOT ASSESSED")
        self.assertEqual(result["tools"][0]["evidence_status"], "DECLARED_NOT_VERIFIED")
        value = copy.deepcopy(self.plan)
        value["tools"][0]["evidence_refs"] = []
        self.assertEqual(self.run_plan(value)["tools"][0]["evidence_status"], "MISSING")

    def test_refuses_stale_duplicate_and_approval_declarations(self):
        mutations = (
            lambda p: p.update(direction_sha256="c" * 64),
            lambda p: p.update(configuration_sha256="bad"),
            lambda p: p["tools"].append(copy.deepcopy(p["tools"][0])),
            lambda p: p["tools"][0].update(qualification="PASS"),
            lambda p: p["tools"][0].update(artifact_sha256="bad"),
            lambda p: p["tools"][0].update(evidence_refs=["E", "E"]),
            lambda p: p["tools"][0].update(validation_plan=""),
        )
        for mutate in mutations:
            with self.subTest(mutation=mutate):
                value = copy.deepcopy(self.plan)
                mutate(value)
                with self.assertRaises(ValueError):
                    self.run_plan(value)

    def test_duplicate_keys_oversize_and_changed_scope_refused(self):
        for raw in (b'{"schema": 1, "schema": 2}', b"x" * 1000001):
            with self.assertRaises(ValueError):
                build_report(self.raw, raw)
        direction = json.loads(self.raw)
        direction["selected_reference_scope"]["asil_claim"] = "ASIL-D"
        with self.assertRaises(ValueError):
            build_report(json.dumps(direction).encode(), json.dumps(self.plan).encode())


if __name__ == "__main__":
    unittest.main()
