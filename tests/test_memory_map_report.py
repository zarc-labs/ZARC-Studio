# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Memory-map section reporting tests (BLD-025). Skipped honestly without gcc/size."""
import importlib.util
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('memory_map_report', Path(__file__).resolve().parents[1] / 'tools/memory_map_report.py')
memory_map = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(memory_map)

PROGRAM = b"""static int fixture_point(int value) {
    return value + 1;
}
int main(void) {
    return fixture_point(41) == 42 ? 0 : 1;
}
"""


class MemoryMapReportTest(unittest.TestCase):
    def test_parse_size_output_extracts_sections_and_refuses_garbage(self):
        sections = memory_map.parse_size_output('section size\n.text 100\n.data 32\n.bss 8\n')
        self.assertEqual([s['name'] for s in sections], ['.text', '.data', '.bss'])
        with self.assertRaises(RuntimeError):
            memory_map.parse_size_output('no rows here\n')
        with self.assertRaises(RuntimeError):
            memory_map.parse_size_output('section size\ngarbage row !!!\n')

    def test_missing_binary_refused(self):
        with self.assertRaises(RuntimeError):
            memory_map.memory_map_report('does-not-exist.bin')

    @unittest.skipUnless(shutil.which('gcc') and shutil.which('size'),
                         'gcc or size not installed')
    def test_section_summary_of_a_built_host_binary(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'fixture.c').write_bytes(PROGRAM)
            build = subprocess.run([shutil.which('gcc'), '-std=c11', '-O0',
                                    str(root / 'fixture.c'), '-o', str(root / 'fixture.exe')],
                                   capture_output=True, timeout=60, check=True)
            self.assertEqual(build.returncode, 0)
            report = memory_map.memory_map_report(root / 'fixture.exe')
            self.assertEqual(report['schema'], 1)
            self.assertEqual(report['profile'], 'host-binary-section-summary')
            self.assertGreater(report['totals']['text'], 0)
            self.assertIn('text', report['totals'])
            self.assertTrue(report['sections'])
            self.assertRegex(report['binarySha256'], r'^[a-f0-9]{64}$')
            self.assertEqual(report['acceptance'], 'NOT RUN')
            self.assertFalse(report['physicalHardware'])
            self.assertIn('not a target memory map', report['scope'])


if __name__ == '__main__':
    unittest.main()