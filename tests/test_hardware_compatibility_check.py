# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""C08: --check mode of tools/hardware_compatibility.py (read-only inventory)."""
import contextlib
import io
import unittest

from tools.hardware_compatibility import main


class CheckModeTests(unittest.TestCase):
    def test_check_mode_prints_one_line_verdict_and_succeeds(self):
        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            code = main(["--check"])
        self.assertEqual(code, 0)
        lines = buffer.getvalue().strip().splitlines()
        self.assertEqual(len(lines), 1)
        self.assertIn("hardware compatibility: OK", lines[0])
        self.assertIn("qualified=0", lines[0])
        self.assertIn("execution=NOT RUN", lines[0])
        self.assertIn("acceptance=NOT RUN", lines[0])

    def test_default_mode_still_prints_the_full_report(self):
        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            code = main([])
        self.assertEqual(code, 0)
        self.assertIn('"schema": "zarc-studio.hardware-compatibility-view/1"', buffer.getvalue())
        self.assertIn('"qualified_configurations": 0', buffer.getvalue())


if __name__ == "__main__":
    unittest.main()