# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location(
    "paired_native", Path(__file__).resolve().parents[1] / "tools/paired_native.py")
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

class VerdictTest(unittest.TestCase):
    def setUp(self):
        self.tap = "\n".join(f"ok {i} - {name}" for i, name in enumerate(gate.TESTS, 1))

    def test_exact_passes(self):
        self.assertEqual(set(gate.assess(self.tap).values()), {"PASS"})

    def test_skipped_missing_failed_and_duplicate_are_not_passes(self):
        name = gate.TESTS[0]
        line = f"ok 1 - {name}"
        for replacement in ("", line + " # SKIP", line.replace("ok ", "not ok ", 1),
                            line + "\n" + line):
            with self.subTest(replacement=replacement):
                self.assertEqual(gate.assess(self.tap.replace(line, replacement))[name],
                                 "FAIL_OR_NOT_RUN")

if __name__ == "__main__":
    unittest.main()
