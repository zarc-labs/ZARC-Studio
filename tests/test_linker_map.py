# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Linker-map parsing tests (BLD-026) with synthetic fixtures and bounded refusals."""
import importlib.util
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('linker_map', Path(__file__).resolve().parents[1] / 'tools/linker_map.py')
linker_map = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(linker_map)

SYNTHETIC_MAP = """
Archive member included to satisfy reference by file (symbol)

build/fixture.o

Memory Configuration

Name             Origin             Length             Attributes
*default*        0x0000000000000000 0xffffffffffffffff

Linker script and memory map

.text           0x0000000000001000       0x48 build/fixture.o
 .text.fixture_point 0x0000000000001000  0x1a build/fixture.o
 .text.main     0x000000000000101a       0x2e build/fixture.o
.data           0x0000000000002000        0x4 build/fixture.o
.bss            0x0000000000003000        0x0 build/fixture.o

OUTPUT(build/fixture.exe)
"""


class LinkerMapTest(unittest.TestCase):
    def test_synthetic_map_parses_regions_entries_and_totals(self):
        report = linker_map.parse_map(SYNTHETIC_MAP)
        self.assertEqual(report['schema'], linker_map.SCHEMA)
        self.assertEqual(report['profile'], 'gnu-ld-map-summary')
        self.assertEqual(report['entryCount'], 5)
        self.assertEqual(report['mappedBytes'], 0x48 + 0x1a + 0x2e + 0x4)
        files = {item['file']: item for item in report['inputs']}
        self.assertEqual(files['build/fixture.o']['entries'], 5)
        self.assertEqual(report['acceptance'], 'NOT RUN')

    def test_unrecognised_and_malformed_maps_are_refused(self):
        with self.assertRaises(linker_map.MapError):
            linker_map.parse_map('random text without markers')
        with self.assertRaises(linker_map.MapError):
            linker_map.parse_map(linker_map.MAP_MARKER + '\n .text 0xZZZ 0x10 a.o\n')
        with self.assertRaises(linker_map.MapError):
            linker_map.parse_map(linker_map.MAP_MARKER + '\n .text broken row\n')
        with self.assertRaises(linker_map.MapError):
            linker_map.parse_map(linker_map.MEMORY_MARKER + '\nName Origin Length\nrow with no hex\n')
        with self.assertRaises(linker_map.MapError):
            linker_map.parse_map(12345)

    def test_no_entries_is_refused(self):
        with self.assertRaises(linker_map.MapError):
            linker_map.parse_map(linker_map.MAP_MARKER + '\nnothing mapped\n')

    def test_oversized_input_is_refused(self):
        with self.assertRaises(linker_map.MapError):
            linker_map.parse_map(linker_map.MAP_MARKER + '\n' + 'x' * (linker_map.MAX_MAP_BYTES + 1))

    def test_missing_file_refused(self):
        with self.assertRaises(linker_map.MapError):
            linker_map.analyze_map_file('no-such.map')

    @unittest.skipUnless(shutil.which('gcc'), 'gcc not installed')
    def test_real_gcc_map_file_parses(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'fixture.c').write_bytes(b'int main(void) { return 0; }\n')
            build = subprocess.run(
                [shutil.which('gcc'), '-std=c11', str(root / 'fixture.c'),
                 '-Wl,-Map,' + str(root / 'fixture.map'), '-o', str(root / 'fixture.exe')],
                capture_output=True, timeout=60, check=False)
            self.assertEqual(build.returncode, 0)
            report = linker_map.analyze_map_file(root / 'fixture.map')
            self.assertGreater(report['entryCount'], 0)
            self.assertGreaterEqual(report['mappedBytes'], 0)
            self.assertEqual(report['acceptance'], 'NOT RUN')


if __name__ == '__main__':
    unittest.main()