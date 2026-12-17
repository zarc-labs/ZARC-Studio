# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Retained-artifact ledger browsing tests (BLD-023)."""
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('artifact_browser', Path(__file__).resolve().parents[1] / 'tools/artifact_browser.py')
browser = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(browser)

FIXTURE_A = b'int fixture_a(void) { return 1; }\n'
FIXTURE_B = b'int fixture_b(void) { return 2; }\n'


def make_ledger(root):
    (root / 'build').mkdir(parents=True, exist_ok=True)
    (root / 'build' / 'fixture-a.o').write_bytes(FIXTURE_A)
    (root / 'build' / 'fixture-b.o').write_bytes(FIXTURE_B)
    ledger = {'schema': browser.SCHEMA, 'artifacts': [
        {'id': 'fixture-a', 'path': 'build/fixture-a.o',
         'bytes': len(FIXTURE_A), 'sha256': hashlib.sha256(FIXTURE_A).hexdigest(),
         'provenance': {'compiler': 'gcc', 'sourceRevision': 'a' * 40}},
        {'id': 'fixture-b', 'path': 'build/fixture-b.o',
         'bytes': len(FIXTURE_B), 'sha256': hashlib.sha256(FIXTURE_B).hexdigest(),
         'provenance': {'compiler': 'gcc', 'sourceRevision': 'a' * 40}},
    ]}
    path = root / 'ledger.json'
    path.write_text(json.dumps(ledger), encoding='utf-8')
    return path


class ArtifactBrowserTest(unittest.TestCase):
    def test_listing_presents_digests_sizes_and_provenance(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ledger_path = make_ledger(root)
            explorer = browser.ArtifactBrowser(root, ledger_path)
            listing = explorer.listing()
            self.assertEqual(listing['count'], 2)
            self.assertEqual([a['id'] for a in listing['artifacts']], ['fixture-a', 'fixture-b'])
            self.assertEqual(listing['artifacts'][0]['sha256'],
                             hashlib.sha256(FIXTURE_A).hexdigest())
            self.assertEqual(listing['artifacts'][0]['provenance']['compiler'], 'gcc')
            self.assertEqual(listing['acceptance'], 'NOT RUN')

    def test_bounded_read_returns_verified_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            explorer = browser.ArtifactBrowser(root, make_ledger(root))
            self.assertEqual(explorer.read('fixture-a'), FIXTURE_A)
            with self.assertRaises(browser.LedgerError):
                explorer.read('fixture-a', limit=4)
            with self.assertRaises(browser.LedgerError):
                explorer.read('unknown')

    def test_tampered_artifact_is_refused_on_read_and_verify(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            explorer = browser.ArtifactBrowser(root, make_ledger(root))
            (root / 'build' / 'fixture-a.o').write_bytes(b'tampered')
            with self.assertRaises(browser.LedgerError):
                explorer.read('fixture-a')
            report = explorer.verify()
            self.assertEqual(report['status'], 'DIFFERS')
            self.assertIn('fixture-a', report['mismatched'])

    def test_missing_artifact_reported(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            explorer = browser.ArtifactBrowser(root, make_ledger(root))
            (root / 'build' / 'fixture-b.o').unlink()
            report = explorer.verify()
            self.assertIn('fixture-b', report['missing'])

    def test_path_escape_and_bad_ledgers_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            ledger_path = make_ledger(root)
            ledger = json.loads(ledger_path.read_text())
            ledger['artifacts'][0]['path'] = '../outside.o'
            ledger_path.write_text(json.dumps(ledger))
            with self.assertRaises(browser.LedgerError):
                browser.ArtifactBrowser(root, ledger_path)
            ledger = json.loads(ledger_path.read_text())
            ledger['artifacts'][0]['sha256'] = 'short'
            ledger_path.write_text(json.dumps(ledger))
            with self.assertRaises(browser.LedgerError):
                browser.load_ledger(ledger_path)
            ledger_path.write_text(json.dumps({'schema': 'other', 'artifacts': []}))
            with self.assertRaises(browser.LedgerError):
                browser.load_ledger(ledger_path)

    def test_matched_verification(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            explorer = browser.ArtifactBrowser(root, make_ledger(root))
            report = explorer.verify()
            self.assertEqual(report['status'], 'MATCHED')
            self.assertEqual(len(report['matched']), 2)


if __name__ == '__main__':
    unittest.main()