# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import copy
import hashlib
import json
from pathlib import Path
import tempfile
import unittest

from tools.safety_applicability import (ROOT, DIRECTION, STANDARDS, WORK_PRODUCTS,
                                        build_register)


class SafetyApplicabilityTests(unittest.TestCase):
    def test_exact_repository_inputs_are_repeatable_and_unapproved(self):
        report = build_register()
        self.assertEqual(report, build_register())
        self.assertEqual([r["id"] for r in report["work_products"]], list(WORK_PRODUCTS))
        self.assertEqual([r["id"] for r in report["standards"]], ["STD-001", "STD-003"])
        self.assertEqual(report["acceptance"], "NOT RUN")
        self.assertEqual(report["configuration_assessment"], "PENDING")
        for path, digest in report["source_sha256"].items():
            self.assertEqual(hashlib.sha256((ROOT / path).read_bytes()).hexdigest(), digest)
        self.assertTrue(all(r["review"] == "NOT RECORDED" for r in report["work_products"]))

    def test_changed_review_state_or_inventory_requires_explicit_review(self):
        direction = json.loads((ROOT / DIRECTION).read_bytes())
        standards = json.loads((ROOT / STANDARDS).read_bytes())
        def cases():
            for mutate, reason in [
                (lambda d: d["candidate_checklist"].pop(), "inventory changed"),
                (lambda d: d["candidate_checklist"].append(copy.deepcopy(d["candidate_checklist"][0])), "duplicate"),
                (lambda d: d["candidate_checklist"][0].update(review="APPROVED"), "state changed"),
                (lambda d: d["selected_reference_scope"].update(asil_claim="ASIL-D"), "scope changed"),
            ]:
                d = copy.deepcopy(direction)
                mutate(d)
                yield d, standards, reason
            s = copy.deepcopy(standards)
            next(r for r in s["records"] if r["id"] == "STD-001")["formalConformance"] = "PASS"
            yield direction, s, "verdict changed"

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for path in (DIRECTION, STANDARDS):
                (root / path).parent.mkdir(parents=True, exist_ok=True)
            for d, s, reason in cases():
                with self.subTest(reason=reason):
                    (root / DIRECTION).write_text(json.dumps(d), encoding="utf-8")
                    (root / STANDARDS).write_text(json.dumps(s), encoding="utf-8")
                    with self.assertRaisesRegex(ValueError, reason):
                        build_register(root)

    def test_duplicate_json_field_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / DIRECTION).parent.mkdir(parents=True)
            (root / DIRECTION).write_text('{"schema": 1, "schema": 2}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "duplicate JSON field"):
                build_register(root)


if __name__ == "__main__":
    unittest.main()
