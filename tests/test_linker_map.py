# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Linker-map parsing tests (BLD-026) with synthetic fixtures, wrapped rows and bounded refusals."""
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

# A GNU ld map that wraps: two section rows print the name only and continue with the
# address, size and object on the following (indented) line, plus the structural lines
# that are not rows: a LOAD directive, a linker-script input range, a *fill* row and a
# symbol assignment. The `.edata` output section is printed name-only and legitimately
# carries no values at all.
WRAPPED_MAP = """
Memory Configuration

Name             Origin             Length             Attributes
FLASH            0x0000000000000000 0x00020000 xr

Linker script and memory map

LOAD build/wrap.o
.text           0x0000000000001000       0x58 build/wrap.o
 .text.a_very_long_section_name_that_the_linker_wraps_to_the_next_line
                0x0000000000001000       0x18 build/wrap.o
 .text.short    0x0000000000001018        0x8 build/wrap.o
.edata
 *(.edata)
 .eh_frame
                0x0000000000001020        0x0 build/wrap.o
 *fill*         0x0000000000001020        0x4
                0x0000000000001024                _etext = .
 . = ALIGN (0x1000)
"""

WRAPPED_NAME = ".text.a_very_long_section_name_that_the_linker_wraps_to_the_next_line"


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

    def test_wrapped_section_rows_are_counted_exactly_once(self):
        report = linker_map.parse_map(WRAPPED_MAP)
        names = [entry['name'] for entry in report['entries']]
        self.assertEqual(report['entryCount'], 4)
        self.assertEqual(names.count(WRAPPED_NAME), 1)
        self.assertEqual(names.count('.eh_frame'), 1)
        self.assertEqual(sorted(names), ['.eh_frame', '.text', WRAPPED_NAME, '.text.short'])
        self.assertEqual(report['wrappedRows'], 2)
        self.assertEqual(report['mappedBytes'], 0x58 + 0x18 + 0x8 + 0x0)
        self.assertEqual(report['mappedBytes'], sum(entry['bytes'] for entry in report['entries']))
        self.assertEqual([region['name'] for region in report['memoryRegions']], ['FLASH'])

    def test_unfinished_wrapped_row_at_end_of_input_is_refused(self):
        # The row name is present but its address/size never arrive: the map must be
        # refused with a descriptive reason instead of losing that section silently.
        unfinished = (linker_map.MAP_MARKER + '\n\n.text           0x0000000000001000'
                      '       0x48 build/wrap.o\n .text.orphan\n')
        with self.assertRaises(linker_map.MapError) as raised:
            linker_map.parse_map(unfinished)
        self.assertIn('Unfinished wrapped section row', str(raised.exception))
        self.assertIn('.text.orphan', str(raised.exception))

    def test_unfinished_wrapped_row_before_another_section_row_is_refused(self):
        unfinished = (linker_map.MAP_MARKER + '\n .text.orphan\n.data'
                      '           0x0000000000002000        0x4 build/wrap.o\n')
        with self.assertRaises(linker_map.MapError) as raised:
            linker_map.parse_map(unfinished)
        self.assertIn('Unfinished wrapped section row', str(raised.exception))
        self.assertIn('.text.orphan', str(raised.exception))

    def test_malformed_wrapped_continuation_is_refused(self):
        malformed = (linker_map.MAP_MARKER + '\n .text.orphan\n'
                     '                0xZZZ       0x10 build/wrap.o\n')
        with self.assertRaises(linker_map.MapError) as raised:
            linker_map.parse_map(malformed)
        self.assertIn('Malformed address/size continuation', str(raised.exception))

    def test_under_indented_continuation_still_attaches_to_its_section(self):
        report = linker_map.parse_map(linker_map.MAP_MARKER +
                                      '\n .text.orphan\n    0x0000000000003000       0x10 build/wrap.o\n')
        self.assertEqual(report['entryCount'], 1)
        self.assertEqual(report['entries'][0]['name'], '.text.orphan')
        self.assertEqual(report['mappedBytes'], 0x10)
        self.assertEqual(report['wrappedRows'], 1)

    def test_lines_that_are_not_section_rows_are_disclosed(self):
        report = linker_map.parse_map(WRAPPED_MAP)
        self.assertEqual(report['unparsedLines'], sum(report['unparsedReasons'].values()))
        for reason in ('load_directive', 'column_header', 'script_input_range_or_decoration',
                       'section_header_without_values', 'fill_row', 'symbol_line', 'assignment'):
            self.assertEqual(report['unparsedReasons'][reason], 1, reason + ' was not disclosed')
        self.assertEqual(report['unparsedLines'], 7)
        self.assertLessEqual(len(report['unparsedSamples']), linker_map.MAX_UNPARSED_SAMPLES)
        for sample in report['unparsedSamples']:
            self.assertTrue(sample['text'])
            self.assertGreater(sample['line'], 0)
            self.assertIn(sample['reason'], report['unparsedReasons'])
        # a *fill* row carries bytes that are not counted as section data by design: it
        # must show up in the disclosure instead of quietly understating the totals
        self.assertIn('fill_row', report['unparsedReasons'])

    def test_well_formed_map_totals_are_unchanged_by_the_continuation_handling(self):
        report = linker_map.parse_map(SYNTHETIC_MAP)
        self.assertEqual(report['entryCount'], 5)
        self.assertEqual(report['mappedBytes'], 0x48 + 0x1a + 0x2e + 0x4)
        self.assertEqual(report['wrappedRows'], 0)
        files = {item['file']: item for item in report['inputs']}
        self.assertEqual(files['build/fixture.o'],
                         {'file': 'build/fixture.o', 'entries': 5, 'bytes': 0x48 + 0x1a + 0x2e + 0x4})
        self.assertEqual(report['memoryRegions'], [])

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