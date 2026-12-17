# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Regression tests for the tracked-source quality gate."""
from pathlib import Path
import tempfile
import unittest

from tools.source_quality import audit, naming_candidates, path_findings


class SourceQualityTests(unittest.TestCase):
    def test_portable_paths(self):
        self.assertEqual(path_findings(["README.md", "lab/project.mjs", "tests/test_project.py"]), [])

    def test_directory_case_collision(self):
        findings = path_findings(["Lab/one.mjs", "lab/two.mjs"])
        self.assertEqual(findings, ["case or Unicode collision: Lab / lab"])

    def test_unicode_collision(self):
        self.assertTrue(path_findings(["caf\u00e9/one.py", "cafe\u0301/two.py"]))

    def test_reserved_names_and_trailing_dot(self):
        for path in ("lab/CON.txt", "aux/data.json", "docs/end.", "bad:name.py", "lab/end "):
            with self.subTest(path=path):
                self.assertTrue(path_findings([path]))

    def test_names_are_review_candidates(self):
        self.assertEqual(len(naming_candidates(["tools/run-task.py", "tests/bridge_test.py",
                                                "tests/test_bridge.py"])), 2)

    def test_python_syntax_and_missing_file(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "valid.py").write_text("value = 1\n", encoding="utf-8")
            (root / "invalid.py").write_text("def broken(\n", encoding="utf-8")
            report = audit(root, ["valid.py", "invalid.py", "missing.py", "README.md"])
            self.assertEqual(report["python_files"], 3)
            self.assertEqual(len(report["python_findings"]), 2)
            self.assertEqual(report["path_findings"], [])


if __name__ == "__main__":
    unittest.main()
