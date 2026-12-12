"""Actual local clangd transport integration over a controlled C fixture."""
# SPDX-License-Identifier: MIT
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from runtime.bridge import Runner
from tools.native_development import language_symbols, semantic_position, source_inventory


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


if __name__ == "__main__":
    unittest.main()
