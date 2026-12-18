# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Known-limitations register tests: currency, status claims, deferral markers."""
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    'known_limitations', ROOT / 'tools' / 'known_limitations.py')
limits = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(limits)

TASKS = json.loads((ROOT / 'requirements' / 'tasks.json').read_text(encoding='utf-8'))
BY_ID = {task['id']: task for task in TASKS['tasks']}
DEFERRAL = 'DEFERRED FROM BASELINE 1.0.0'


def gap(statement, claims=()):
    return {'id': 'GAP-TEST', 'category': 'test', 'statement': statement,
            'status_claims': list(claims), 'sources': ['requirements/tasks.json']}


class StatusClaimTest(unittest.TestCase):
    def test_every_declared_claim_matches_the_register(self):
        self.assertEqual(limits.check_status_claims(limits.GAPS, BY_ID), [])

    def test_a_claim_about_a_moved_status_is_refused(self):
        mutated = [dict(g) for g in limits.GAPS]
        for item in mutated:
            if item['id'] == 'GAP-UNSIGNED':
                item['status_claims'] = [('CI-026', 'BLOCKED')] + [
                    pair for pair in item['status_claims'] if pair[0] != 'CI-026']
        problems = limits.check_status_claims(mutated, BY_ID)
        self.assertTrue(any('CI-026' in problem and 'IMPLEMENTED' in problem for problem in problems),
                        problems)

    def test_the_historical_false_blocked_prose_is_refused(self):
        # This is the sentence the register carried before the claim check existed: it asserted
        # five tasks remained BLOCKED while the register recorded them IMPLEMENTED.
        statement = ('Platform signing stays open (CI-026, REL-019, ACC-023, ACC-024, PKG-011 '
                     'remain BLOCKED).')
        problems = limits.check_status_claims([gap(statement)], BY_ID)
        self.assertEqual(len(problems), 5, problems)
        self.assertTrue(all('remain' in problem or 'status_claims' in problem for problem in problems),
                        problems)

    def test_a_declared_status_absent_from_the_prose_is_refused(self):
        problems = limits.check_status_claims(
            [gap('The register says nothing here.', [('CI-026', 'IMPLEMENTED')])], BY_ID)
        self.assertTrue(any('never names it' in problem for problem in problems), problems)

    def test_a_claim_for_an_unknown_task_is_refused(self):
        problems = limits.check_status_claims(
            [gap('ZZ-999 is recorded as IMPLEMENTED.', [('ZZ-999', 'IMPLEMENTED')])], BY_ID)
        self.assertTrue(any('absent from the register' in problem for problem in problems), problems)

    def test_an_ordinary_status_word_is_not_read_as_a_claim(self):
        # "none is TESTED" must not be mistaken for a claim that the named task is TESTED.
        statement = ('The register records CI-026 as IMPLEMENTED tooling paths: none is '
                     'TESTED, VERIFIED or ACCEPTED.')
        self.assertEqual(
            limits.check_status_claims([gap(statement, [('CI-026', 'IMPLEMENTED')])], BY_ID), [])


class DeferralMarkerTest(unittest.TestCase):
    def test_every_blocked_task_carries_the_baseline_deferral_marker(self):
        blocked = [task for task in TASKS['tasks'] if task['status'] == 'BLOCKED']
        self.assertEqual(len(blocked), 9, [task['id'] for task in blocked])
        for task in blocked:
            self.assertTrue((task.get('blocker') or '').startswith(DEFERRAL),
                            f"{task['id']} blocker lacks the deferral marker: {task.get('blocker')}")
            self.assertTrue(task['blocker'].replace(DEFERRAL, ' ').strip(),
                            f"{task['id']} carries the marker but no reason beneath it")

    def test_no_other_task_carries_the_marker(self):
        stray = [task['id'] for task in TASKS['tasks']
                 if task['status'] != 'BLOCKED' and DEFERRAL in (task.get('blocker') or '')]
        self.assertEqual(stray, [])


class RegisterCurrencyTest(unittest.TestCase):
    def test_rendering_is_deterministic(self):
        first, _ = limits.render()
        second, _ = limits.render()
        self.assertEqual(first, second)

    def test_the_deferral_marker_reaches_the_generated_publication(self):
        text, _ = limits.render()
        self.assertEqual(text.count(DEFERRAL), 9,
                         'each BLOCKED task row must carry the deferral marker into the register')

    def test_the_on_disk_register_is_current_and_claims_are_honest(self):
        self.assertEqual(limits.verify(quiet=True), 0,
                         'run python tools/known_limitations.py --generate')


if __name__ == '__main__':
    unittest.main(verbosity=2)
