# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Incremental build tests (BLD-016): digest-keyed skipping, dependent rebuilds, determinism."""
import importlib.util
from pathlib import Path
import shutil
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('incremental_build', Path(__file__).resolve().parents[1] / 'tools/incremental_build.py')
incremental = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(incremental)


def units():
    return [
        {'id': 'core', 'sources': {'core.c': b'int core(void) { return 1; }\n'}},
        {'id': 'bridge', 'sources': {'bridge.c': b'int bridge(void);\n'}, 'depends_on': ['core']},
        {'id': 'app', 'sources': {'app.c': b'int main(void) { return bridge(); }\n'},
         'depends_on': ['bridge']},
    ]


class IncrementalBuildTest(unittest.TestCase):
    def _builder(self, root):
        return incremental.IncrementalBuilder(Path(root) / 'out', Path(root) / 'state.json')

    def test_first_run_builds_all_then_second_run_skips_all(self):
        with tempfile.TemporaryDirectory() as tmp:
            builder = self._builder(tmp)
            first = builder.plan_and_build(units())
            self.assertEqual(sorted(first['rebuilt']), ['app', 'bridge', 'core'])
            self.assertEqual(first['skipped'], [])
            self.assertTrue(first['deterministic'])
            second = builder.plan_and_build(units())
            self.assertEqual(second['rebuilt'], [])
            self.assertEqual(sorted(second['skipped']), ['app', 'bridge', 'core'])

    def test_changed_source_rebuilds_only_dependents(self):
        with tempfile.TemporaryDirectory() as tmp:
            builder = self._builder(tmp)
            builder.plan_and_build(units())
            changed = units()
            changed[1]['sources']['bridge.c'] = b'int bridge(void) { return 2; }\n'
            report = builder.plan_and_build(changed)
            self.assertEqual(sorted(report['rebuilt']), ['app', 'bridge'])
            self.assertEqual(report['skipped'], ['core'])
            self.assertTrue(report['deterministic'])

    def test_reverted_source_rebuilds_again(self):
        with tempfile.TemporaryDirectory() as tmp:
            builder = self._builder(tmp)
            builder.plan_and_build(units())
            changed = units()
            changed[0]['sources']['core.c'] = b'int core(void) { return 3; }\n'
            builder.plan_and_build(changed)
            restored = builder.plan_and_build(units())
            self.assertEqual(sorted(restored['rebuilt']), ['app', 'bridge', 'core'])

    def test_missing_output_forces_rebuild(self):
        with tempfile.TemporaryDirectory() as tmp:
            builder = self._builder(tmp)
            builder.plan_and_build(units())
            (Path(tmp) / 'out' / 'core.out').unlink()
            report = builder.plan_and_build(units())
            self.assertEqual(sorted(report['rebuilt']), ['app', 'bridge', 'core'])

    def test_cycles_unknown_deps_and_malformed_ids_are_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            builder = self._builder(tmp)
            cyclic = [{'id': 'a', 'sources': {'a.c': b'x'}, 'depends_on': ['b']},
                      {'id': 'b', 'sources': {'b.c': b'y'}, 'depends_on': ['a']}]
            with self.assertRaises(ValueError):
                builder.plan_and_build(cyclic)
            with self.assertRaises(ValueError):
                builder.plan_and_build([{'id': 'a', 'sources': {'a.c': b'x'},
                                         'depends_on': ['ghost']}])
            with self.assertRaises(ValueError):
                builder.plan_and_build([{'id': 'BAD', 'sources': {'a.c': b'x'}}])
            with self.assertRaises(ValueError):
                builder.plan_and_build([{'id': 'a', 'sources': {}}])
            duplicated = [{'id': 'a', 'sources': {'a.c': b'x'}},
                          {'id': 'a', 'sources': {'a.c': b'y'}}]
            with self.assertRaises(ValueError):
                builder.plan_and_build(duplicated)

    def test_source_digest_is_order_stable_and_bounded(self):
        first = {'id': 'a', 'sources': {'x.c': b'1', 'y.c': b'2'}}
        second = {'id': 'a', 'sources': {'y.c': b'2', 'x.c': b'1'}}
        self.assertEqual(incremental.source_digest(first), incremental.source_digest(second))
        with self.assertRaises(ValueError):
            incremental.source_digest({'id': 'a', 'sources': {'x.c': 'text'}})

    @unittest.skipUnless(shutil.which('gcc'), 'gcc not installed')
    def test_real_gcc_incremental_unit_compile(self):
        produced = incremental.compile_with_gcc({'unit.c': b'int unit(void) { return 7; }\n'})
        self.assertIn('unit.c', produced)
        self.assertRegex(produced['unit.c'], r'^[a-f0-9]{64}$')
        again = incremental.compile_with_gcc({'unit.c': b'int unit(void) { return 7; }\n'})
        self.assertEqual(produced, again)


if __name__ == '__main__':
    unittest.main()