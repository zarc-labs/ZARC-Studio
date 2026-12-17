# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Verify the documented wrapper remains importable and preserves exit codes."""
import contextlib
import io
import unittest
from unittest.mock import patch

from tools import verify


class VerifyEntrypointTests(unittest.TestCase):
    def test_explicit_arguments_and_exit_code(self):
        with patch.object(verify.register, "main", return_value=7) as main:
            self.assertEqual(verify.main(["--self-test"]), 7)
        main.assert_called_once_with(["--self-test"])

    def test_register_error_is_reported(self):
        with patch.object(verify.register, "main", side_effect=verify.register.RegisterError("fixture")):
            with contextlib.redirect_stderr(io.StringIO()) as stderr:
                self.assertEqual(verify.main([]), 1)
        self.assertIn("register: fixture", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
