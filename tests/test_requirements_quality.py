# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import unittest
from tools.requirements_quality import analyze


class RequirementsQualityTests(unittest.TestCase):
    def test_prompts_not_acceptance(self):
        report = analyze([{"id": "R1", "statement": "Provide X.", "acceptance": "Review approved scope where applicable."}])
        self.assertIn("CONTEXT_QUALIFIER", report["records"][0]["signals"])
        self.assertIn("CONFIGURATION_OR_AUTHORITY_REFERENCE", report["records"][0]["signals"])
        self.assertEqual(report["product_acceptance"], "NOT RUN")
        self.assertEqual(report["semantic_review"], "REQUIRED")

    def test_duplicate_and_empty_refusal(self):
        first = {"id": "R1", "statement": "Provide X.", "acceptance": "Test X."}
        with self.assertRaises(ValueError):
            analyze([first, dict(first, id="R2", statement="provide  x.")])
        with self.assertRaises(ValueError):
            analyze([first, dict(first, statement="Provide Y.")])
        with self.assertRaises(ValueError):
            analyze([])
        with self.assertRaises(ValueError):
            analyze([dict(first, acceptance="")])
