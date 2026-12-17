# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Dependency locking tests (BLD-019): generation, verification, staleness refusal."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('dependency_lock', Path(__file__).resolve().parents[1] / 'tools/dependency_lock.py')
locks = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(locks)

DEPS = [
    {'name': 'libc', 'version': '1.2.3', 'sha256': 'a' * 64},
    {'name': 'zlib', 'version': '1.3.1', 'sha256': 'b' * 64},
]


class DependencyLockTest(unittest.TestCase):
    def test_generation_is_order_stable_and_digest_pinned(self):
        lock = locks.generate_lock(list(reversed(DEPS)), source_revision='a' * 40)
        self.assertEqual(lock['schema'], locks.SCHEMA)
        self.assertEqual([e['name'] for e in lock['entries']], ['libc', 'zlib'])
        self.assertEqual(lock['sourceRevision'], 'a' * 40)

    def test_generation_refuses_unpinned_or_malformed_dependencies(self):
        with self.assertRaises(locks.LockError):
            locks.generate_lock([{'name': 'libc', 'version': '1.0'}])
        with self.assertRaises(locks.LockError):
            locks.generate_lock([{'name': 'libc', 'version': '1.0', 'sha256': 'NOPE'}])
        with self.assertRaises(locks.LockError):
            locks.generate_lock([])
        duplicated = DEPS + [{'name': 'libc', 'version': '9.9.9', 'sha256': 'c' * 64}]
        with self.assertRaises(locks.LockError):
            locks.generate_lock(duplicated)

    def test_write_read_round_trip(self):
        lock = locks.generate_lock(DEPS)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'build-deps.lock.json'
            locks.write_lock(path, lock)
            loaded = locks.read_lock(path)
            self.assertEqual(loaded['entries'], lock['entries'])
            result = locks.verify_lock(loaded, DEPS)
            self.assertEqual(result['status'], 'LOCK_VERIFIED')
            self.assertEqual(result['pinned'], 2)
            self.assertEqual(result['acceptance'], 'NOT RUN')

    def test_stale_content_digest_is_refused(self):
        lock = locks.generate_lock(DEPS)
        stale = [DEPS[0], {'name': 'zlib', 'version': '1.3.1', 'sha256': 'f' * 64}]
        with self.assertRaises(locks.LockError) as caught:
            locks.verify_lock(lock, stale)
        self.assertIn('stale', str(caught.exception))
        self.assertIn('zlib', str(caught.exception))

    def test_version_drift_and_missing_pins_are_refused(self):
        lock = locks.generate_lock(DEPS)
        drifted = [{'name': 'libc', 'version': '9.9.9', 'sha256': 'a' * 64}, DEPS[1]]
        with self.assertRaises(locks.LockError) as caught:
            locks.verify_lock(lock, drifted)
        self.assertIn('version', str(caught.exception))
        partial = [DEPS[0]]
        with self.assertRaises(locks.LockError) as caught:
            locks.verify_lock(lock, partial)
        self.assertIn('missing pinned dependencies', str(caught.exception))

    def test_unlocked_extra_dependency_is_refused(self):
        lock = locks.generate_lock(DEPS)
        extra = DEPS + [{'name': 'openssl', 'version': '3.0.0', 'sha256': 'd' * 64}]
        with self.assertRaises(locks.LockError) as caught:
            locks.verify_lock(lock, extra)
        self.assertIn('Unlocked dependency', str(caught.exception))

    def test_dependency_digest_helper(self):
        self.assertRegex(locks.dependency_digest(b'content'), r'^[a-f0-9]{64}$')
        with self.assertRaises(locks.LockError):
            locks.dependency_digest('text')


if __name__ == '__main__':
    unittest.main()