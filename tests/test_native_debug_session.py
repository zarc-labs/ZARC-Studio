"""Regression tests for the bounded interactive GDB/MI command contract."""
# SPDX-License-Identifier: MIT
from pathlib import Path
import sys
import os
import json
import subprocess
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
        self.assertEqual(command_for("stack", {}, 20, {1}), ("-stack-list-frames 0 15", False))
        self.assertEqual(command_for("frame", {"frame": 0}, 20, {1}), ("-stack-select-frame 0", False))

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

    @unittest.skipUnless(os.environ.get("ZARC_TEST_INTERACTIVE_GDB") == "1",
                         "requires opt-in pinned native GDB harness")
    def test_actual_owned_debug_session(self):
        source = os.environ["ZARC_SOURCE"]
        commit = os.environ["ZARC_COMMIT"]
        requests = [
            {"id": 1, "action": "variables"},
            {"id": 2, "action": "next"},
            {"id": 3, "action": "delete", "number": 1},
            {"id": 4, "action": "continue"},
            {"id": 5, "action": "stop"},
        ]
        root = Path(__file__).resolve().parents[1]
        run = subprocess.run(
            [sys.executable, "-B", str(root / "tools/native_debug_session.py"),
             "--source", source, "--commit", commit, "--authorize-local-debug"],
            input="".join(json.dumps(item) + "\n" for item in requests),
            text=True, capture_output=True, timeout=310, cwd=root)
        self.assertEqual(run.returncode, 0, run.stderr + run.stdout)
        replies = [json.loads(line) for line in run.stdout.splitlines()]
        self.assertEqual([r["id"] for r in replies], list(range(6)), replies)
        self.assertEqual(replies[0]["state"], "STOPPED")
        self.assertEqual(replies[1]["state"], "STOPPED")
        self.assertIn("variables=", replies[1]["result"])
        self.assertEqual(replies[2]["state"], "STOPPED")
        self.assertEqual(replies[3]["breakpoints"], [])
        self.assertEqual(replies[4]["state"], "EXITED")
        self.assertEqual(replies[5]["state"], "CLOSED")
        self.assertTrue(all(r["sourceRevision"] == commit for r in replies))
        self.assertEqual(len({r["artifactSha256"] for r in replies}), 1)


if __name__ == "__main__":
    unittest.main()
