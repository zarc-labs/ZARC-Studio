"""Actual local clangd transport integration over a controlled C fixture."""
# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from runtime.bridge import Runner
from tools.native_development import (apply_formatting_edits, language_symbols,
                                      semantic_position, source_inventory)


class FormattingProjectionTests(unittest.TestCase):
    """Pure in-memory clangd TextEdit projection; no clangd or files needed."""

    @staticmethod
    def edit(start_line, start_char, end_line, end_char, new_text):
        return {"range": {"start": {"line": start_line, "character": start_char},
                          "end": {"line": end_line, "character": end_char}},
                "newText": new_text}

    def test_empty_edits_return_the_source_unchanged(self):
        text = "int main(void) { return 0; }\n"
        self.assertEqual(apply_formatting_edits(text, []), text)

    def test_single_line_and_unsorted_edits_apply_back_to_front(self):
        text = "int a=1;\t\nint  b;\n"
        result = apply_formatting_edits(text, [
            self.edit(1, 4, 1, 5, ""),
            self.edit(0, 8, 0, 9, ""),
        ])
        self.assertEqual(result, "int a=1;\nint b;\n")
        self.assertEqual(text, "int a=1;\t\nint  b;\n")

    def test_multiline_range_and_embedded_newlines(self):
        text = "if (x) {\ndo_thing();\n}\n"
        result = apply_formatting_edits(text, [
            self.edit(0, 0, 2, 1, "if (x) {\n    do_thing();\n}"),
        ])
        self.assertEqual(result, "if (x) {\n    do_thing();\n}\n")

    def test_adjacent_edits_do_not_corrupt_each_other(self):
        result = apply_formatting_edits("abcdef", [
            self.edit(0, 0, 0, 2, "AB"),
            self.edit(0, 2, 0, 4, "CD"),
        ])
        self.assertEqual(result, "ABCDef")

    def test_overlap_reversed_range_and_bad_shapes_refuse(self):
        text = "int old;\n"
        for edits in ([self.edit(0, 0, 0, 5, "a"), self.edit(0, 3, 0, 8, "b")],
                      [self.edit(0, 5, 0, 0, "x")],
                      [{"range": self.edit(0, 0, 0, 1, "x")["range"], "newText": 5}],
                      [{"range": self.edit(0, 0, 0, 1, "x")["range"]}],
                      [self.edit(0, 0, 9, 1, "x")],
                      ["not-a-dict"]):
            with self.assertRaises(ValueError):
                apply_formatting_edits(text, edits)
        with self.assertRaises(ValueError):
            apply_formatting_edits(text, [self.edit(0, 0, 0, 1, "x")] * 513)
        self.assertEqual(text, "int old;\n")

    def test_utf16_cursor_positions_are_validated(self):
        text = "x\U0001F697 old;\n"
        self.assertEqual(apply_formatting_edits(text, [self.edit(0, 4, 0, 7, "old_name")]),
                         "x\U0001F697 old_name;\n")
        with self.assertRaises(ValueError):
            apply_formatting_edits(text, [self.edit(0, 2, 0, 5, "x")])


class SemanticTests(unittest.TestCase):
    def test_utf16_cursor(self):
        text = "a😀b\nlast"
        self.assertEqual(semantic_position(text, {"line": 0, "character": 4}),
                         {"line": 0, "character": 4})
        with self.assertRaises(ValueError):
            semantic_position(text, {"line": 0, "character": 5})
        with self.assertRaises(ValueError):
            semantic_position(text, {"line": 2, "character": 0})
        with self.assertRaises(ValueError):
            semantic_position(text, {"line": False, "character": 0})

    @unittest.skipUnless(shutil.which("clangd"), "clangd not installed")
    def test_real_clangd_completion_definition_hover(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            source = root / "src/runtime/core/src/core.c"
            header = root / "src/runtime/core/include/zarc/core.h"
            source.parent.mkdir(parents=True)
            header.parent.mkdir(parents=True)
            header.write_text("int helper(int value);\n", encoding="utf-8")
            text = '#include "zarc/core.h"\nint main(void) { return helper(2); }\n'
            source.write_text(text, encoding="utf-8")
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            subprocess.run(["git", "-C", str(root), "add", "src"], check=True)
            runner = Runner(60)
            inventory = source_inventory(runner, root)
            self.assertEqual(len(inventory), 2)
            self.assertEqual(inventory[str(source.relative_to(root))],
                             hashlib.sha256(source.read_bytes()).hexdigest())
            cursor = text.splitlines()[1].index("helper")
            for action, offset in (("completion", cursor + 3), ("definition", cursor + 1),
                                   ("hover", cursor + 1)):
                output = root / action
                output.mkdir()
                result = language_symbols(runner, root, output, source, text, action=action,
                                          position={"line": 1, "character": offset}, inventory=inventory)
                self.assertEqual(result["languageServer"], "clangd")
                if action == "completion":
                    self.assertTrue(any("helper" in item["label"] for item in result["items"]), result)
                elif action == "definition":
                    self.assertTrue(any(row["document"] == str(header.relative_to(root))
                                        and row["line"] == 0 for row in result["locations"]), result)
                else:
                    self.assertIn("helper", result["hover"])

    @unittest.skipUnless(shutil.which("clangd"), "clangd not installed")
    def test_real_clangd_references_diagnostics_rename_preview(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            source = root / "src/runtime/core/src/core.c"
            source.parent.mkdir(parents=True)
            text = "static int helper(int v) { return v; }\nint main(void) { return helper(2); }\n"
            source.write_text(text, encoding="utf-8")
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            subprocess.run(["git", "-C", str(root), "add", "src"], check=True)
            runner = Runner(60)
            inventory = source_inventory(runner, root)
            cursor = text.splitlines()[1].index("helper") + 1
            for action in ("references", "diagnostics", "rename-preview"):
                output = root / action
                output.mkdir()
                result = language_symbols(runner, root, output, source, text, action=action,
                                          position={"line": 1, "character": cursor},
                                          inventory=inventory, new_name="renamed_helper")
                if action == "references":
                    self.assertGreaterEqual(len(result["locations"]), 2, result)
                elif action == "diagnostics":
                    self.assertEqual(result["totalDiagnostics"], 0, result)
                else:
                    self.assertGreaterEqual(result["totalEdits"], 2, result)
                    self.assertFalse(result["applied"])
                    self.assertEqual(source.read_text(encoding="utf-8"), text)

    @unittest.skipUnless(shutil.which("clangd"), "clangd not installed")
    def test_real_clangd_formatting_never_writes_the_pinned_source(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            source = root / "src/runtime/core/src/core.c"
            source.parent.mkdir(parents=True)
            text = "int   main(void) {return 0;}\n"
            source.write_text(text, encoding="utf-8")
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            subprocess.run(["git", "-C", str(root), "add", "src"], check=True)
            runner = Runner(60)
            inventory = source_inventory(runner, root)
            output = root / "formatting"
            output.mkdir()
            result = language_symbols(runner, root, output, source, text, action="formatting",
                                      position={"line": 0, "character": 0}, inventory=inventory)
            self.assertEqual(result["languageServer"], "clangd")
            self.assertFalse(result["applied"])
            self.assertIsInstance(result["formatted"], str)
            # The pinned source on disk is never rewritten by a formatting request.
            self.assertEqual(source.read_text(encoding="utf-8"), text)


if __name__ == "__main__":
    unittest.main()
