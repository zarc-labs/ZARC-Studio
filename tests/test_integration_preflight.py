# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Synthetic unit tests; do not represent actual Studio Foundation results."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
import subprocess

spec = importlib.util.spec_from_file_location('preflight', Path(__file__).resolve().parents[1] / 'tools/integration_preflight.py')
p = importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)
SHA = 'a' * 40


class PreflightTests(unittest.TestCase):
    def assess(self, *, expected=SHA, state=None, steps=None, run=None):
        return p.assess(Path('.'), expected, 3,
                        state=state or (lambda _: (SHA, True)),
                        steps=steps or (lambda _: [('sample', ('node', '--version'))]),
                        run=run or (lambda *_: {'status': 'passed', 'exitCode': 0}))

    def test_pass_never_promotes_acceptance(self):
        r = self.assess()
        self.assertEqual(r['status'], 'LOCAL_FOUNDATION_PASSED')
        self.assertEqual(r['acceptance'], 'NOT_RUN')
        self.assertIn('hosted-ci', r['notRun'])

    def test_invalid_or_dirty_revision_blocks(self):
        for expected, state in [('short', (SHA, True)), (SHA, ('b' * 40, True)), (SHA, (SHA, False))]:
            with self.subTest(expected=expected, state=state):
                r = self.assess(expected=expected, state=lambda _: state)
                self.assertEqual(r['status'], 'BLOCKED')
                self.assertEqual(r['checks'], [])

    def test_failures_and_unavailable_checks_block(self):
        for status, code in [('failed', 1), ('timeout', None), ('unavailable', None), ('passed', 1)]:
            with self.subTest(status=status, code=code):
                r = self.assess(run=lambda *_: {'status': status, 'exitCode': code})
                self.assertEqual(r['status'], 'BLOCKED')
                self.assertTrue(r['blockers'])

    def test_mid_run_change_blocks(self):
        states = iter([(SHA, True), (SHA, True), ('b' * 40, True)])
        self.assertEqual(self.assess(state=lambda _: next(states))['status'], 'BLOCKED')

    def test_empty_plan_blocks(self):
        self.assertEqual(self.assess(steps=lambda _: [])['status'], 'BLOCKED')

    def test_real_git_checkout_and_tracked_test_selection(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            subprocess.run(['git', 'init', '-q', str(root)], check=True)
            (root / 'tests').mkdir()
            (root / 'tests/a.test.mjs').write_text('// fixture\n')
            subprocess.run(['git', '-C', d, 'add', '.'], check=True)
            subprocess.run(['git', '-C', d, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'fixture'], check=True)
            rev, clean = p.snapshot(root)
            self.assertRegex(rev, r'^[0-9a-f]{40}$')
            self.assertTrue(clean)
            self.assertEqual(p.plan(root)[-1][1], ('node', '--test', 'tests/a.test.mjs'))
            (root / 'tests/untracked.test.mjs').write_text('// fixture\n')
            self.assertFalse(p.snapshot(root)[1])
            self.assertEqual(p.plan(root)[-1][1], ('node', '--test', 'tests/a.test.mjs'))


if __name__ == '__main__':
    unittest.main()
