# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Cargo/Rust fixture build tests (BLD-008). Skipped honestly when cargo is absent."""
import importlib.util
from pathlib import Path
import shutil
import unittest

SPEC = importlib.util.spec_from_file_location('source_build', Path(__file__).resolve().parents[1] / 'tools/source_build.py')
source_build = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(source_build)


class CargoFixtureTest(unittest.TestCase):
    def test_discovery_reports_cargo_and_rustc(self):
        inventory = source_build.inventory()
        for tool in ('cargo', 'rustc'):
            self.assertIn(tool, inventory)
            self.assertIn('available', inventory[tool])

    def test_unsupported_variant_is_refused(self):
        with self.assertRaises(ValueError):
            source_build.cargo_fixture('sanitized')

    @unittest.skipUnless(shutil.which('cargo'), 'cargo not installed')
    def test_offline_cargo_fixture_builds_and_verifies(self):
        result = source_build.cargo_fixture('debug')
        self.assertEqual(result['schema'], 1)
        self.assertEqual(result['profile'], 'fixed-synthetic-cargo-rlib')
        self.assertTrue(result['offline'])
        self.assertGreater(result['artifactBytes'], 0)
        self.assertRegex(result['artifactSha256'], r'^[a-f0-9]{64}$')
        self.assertIsNotNone(result['cargoVersion'])
        self.assertEqual(result['acceptance'], 'NOT RUN')
        self.assertFalse(result['physicalHardware'])
        repeat = source_build.verify_cargo_fixture('debug')
        self.assertIn('identicalRlib', repeat)
        self.assertEqual(repeat['acceptance'], 'NOT RUN')

    @unittest.skipUnless(shutil.which('cargo'), 'cargo not installed')
    def test_release_variant_builds(self):
        result = source_build.cargo_fixture('release')
        self.assertEqual(result['variant'], 'release')
        self.assertGreater(result['artifactBytes'], 0)


if __name__ == '__main__':
    unittest.main()