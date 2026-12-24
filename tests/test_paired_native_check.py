# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""C08: --check readiness mode of tools/paired_native.py (no native campaign)."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    "paired_native", Path(__file__).resolve().parents[1] / "tools/paired_native.py")
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

STUDIO = Path(__file__).resolve().parents[1]


def make_source(directory):
    source = directory / "zarc"
    # Mirror the directory the baseline record declares, so the fixture tracks the
    # record instead of repeating a version segment the tool no longer contains.
    record = json.loads((STUDIO / "requirements/upstream-baseline.json").read_text(encoding="utf-8"))
    register = source / record["source"]["path"]
    register.mkdir(parents=True)
    (register / "manifest.json").write_text("{}\n", encoding="utf-8")
    (source / "README.md").write_text("# fixture\n", encoding="utf-8")
    for args in (["init", "-q"], ["config", "user.email", "c08@example.invalid"],
                 ["config", "user.name", "C08"], ["add", "."], ["commit", "-qm", "fixture"]):
        subprocess.run(["git", "-C", str(source), *args], check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return source


def head(root):
    return subprocess.check_output(["git", "-C", str(root), "rev-parse", "HEAD"], text=True).strip()


class CheckModeTests(unittest.TestCase):
    def test_ready_source_reports_preconditions_without_running(self):
        with tempfile.TemporaryDirectory() as directory:
            source = make_source(Path(directory))
            buffer = io.StringIO()
            with contextlib.redirect_stdout(buffer):
                code = gate.check(source, head(source))
            self.assertEqual(code, 0)
            report = json.loads(buffer.getvalue())
            self.assertEqual(report["schema"], "zarc.studio.paired-native-host-check/1")
            self.assertEqual(report["preconditions"], "OK")
            self.assertEqual(report["zarc_commit"], head(source))
            self.assertEqual(report["studio_commit"], head(STUDIO))
            self.assertIsInstance(report["studio_tracked_clean"], bool)
            for field in ("native_campaign", "emulator_campaign", "physical_hardware",
                          "requirement_acceptance"):
                self.assertEqual(report[field], "NOT RUN", field)

    def test_wrong_revision_shared_source_and_dirty_tree_are_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            source = make_source(Path(directory))
            with self.assertRaises(ValueError):
                gate.check(source, "0" * 40)
            with self.assertRaises(ValueError):
                gate.check(source, "not-a-commit")
            with self.assertRaises(ValueError):
                gate.check(STUDIO, head(STUDIO))
            (source / "README.md").write_text("# dirty\n", encoding="utf-8")
            with self.assertRaises(ValueError):
                gate.check(source, head(source))


class ManifestLayoutTests(unittest.TestCase):
    """The tool is pointed at several ZARC revisions that straddle upstream's de-versioning of
    docs/requirements, so resolution must follow the revision rather than assume one layout."""

    def fixture(self, root, spellings):
        for spelling in spellings:
            directory = root / "docs/requirements" / spelling
            directory.mkdir(parents=True, exist_ok=True)
            (directory / "manifest.json").write_text('{"register": "%s"}\n' % spelling, encoding="utf-8")

    def test_recorded_unversioned_layout_resolves_and_is_reported(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root, [""])
            layout = {}
            manifest = gate.requirements_manifest(root, layout)
            self.assertEqual(manifest, root / "docs/requirements/manifest.json")
            self.assertEqual(layout["requirements_manifest_layout"], "docs/requirements/manifest.json")
            self.assertEqual(layout["requirements_manifest_resolution"], "recorded layout")

    def test_pre_de_versioning_revision_resolves_without_being_rewritten(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root, ["5.0.0"])
            layout = {}
            manifest = gate.requirements_manifest(root, layout)
            self.assertEqual(manifest, root / "docs/requirements/5.0.0/manifest.json")
            self.assertEqual(layout["requirements_manifest_resolution"], "pre-de-versioning versioned layout")
            # The recorded directory must stay untouched: resolving an old revision is not an
            # edit of the baseline record.
            record = json.loads((STUDIO / "requirements/upstream-baseline.json").read_text(encoding="utf-8"))
            self.assertEqual(record["source"]["path"], "docs/requirements")

    def test_recorded_layout_wins_when_a_revision_holds_both_spellings(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root, ["", "5.0.0"])
            layout = {}
            manifest = gate.requirements_manifest(root, layout)
            self.assertEqual(manifest, root / "docs/requirements/manifest.json")
            self.assertEqual(layout["requirements_manifest_resolution"], "recorded layout")

    def test_ambiguous_and_absent_registers_fail_closed(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.fixture(root, ["5.0.0", "5.1.0"])
            with self.assertRaises(ValueError) as caught:
                gate.requirements_manifest(root)
            self.assertIn("refusing to guess", str(caught.exception))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            with self.assertRaises(ValueError) as caught:
                gate.requirements_manifest(root)
            self.assertIn("no requirements manifest", str(caught.exception))


if __name__ == "__main__":
    unittest.main()