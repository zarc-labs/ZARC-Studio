"""Regression tests for the bounded interactive GDB/MI command contract."""
# SPDX-License-Identifier: MIT
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tools.native_debug_session import command_for, stop_state


class DebugContractTests(unittest.TestCase):
    def test_allowed_commands(self):
        self.assertEqual(command_for("break", {"line": 10}, 20, {1}), ('-break-insert "core.c:10"', False))
        self.assertEqual(command_for("delete", {"number": 1}, 20, {1}), ("-break-delete 1", False))
        self.assertEqual(command_for("next", {}, 20, {1}), ("-exec-next", True))
        self.assertEqual(command_for("step", {}, 20, {1}), ("-exec-step", True))
        self.assertEqual(command_for("variables", {}, 20, {1}), ("-stack-list-variables --simple-values", False))
        self.assertEqual(command_for("continue", {}, 20, {1}), ("-exec-continue", True))

    def test_refusals(self):
        for action, request in (("break", {"line": 0}), ("break", {"line": 21}),
                                ("break", {"line": True}), ("delete", {"number": 2}),
                                ("attach", {}), ("evaluate", {})):
            with self.assertRaises(ValueError):
                command_for(action, request, 20, {1})

    def test_stop_state(self):
        self.assertEqual(stop_state('*stopped,reason="breakpoint-hit"'), "STOPPED")
        self.assertEqual(stop_state('*stopped,reason="end-stepping-range"'), "STOPPED")
        self.assertEqual(stop_state('*stopped,reason="exited-normally"'), "EXITED")
        with self.assertRaises(ValueError):
            stop_state("^running")


if __name__ == "__main__":
    unittest.main()
