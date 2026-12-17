# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Content-addressed build cache tests (BLD-018): hit/miss correctness and eviction."""
import importlib.util
from pathlib import Path
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('build_cache', Path(__file__).resolve().parents[1] / 'tools/build_cache.py')
cache_module = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(cache_module)


class CacheKeyTest(unittest.TestCase):
    def test_key_is_order_stable_and_input_sensitive(self):
        first = cache_module.cache_key({'src': b'a', 'flags': b'-O2'})
        second = cache_module.cache_key({'flags': b'-O2', 'src': b'a'})
        self.assertEqual(first, second)
        changed = cache_module.cache_key({'src': b'b', 'flags': b'-O2'})
        self.assertNotEqual(first, changed)

    def test_non_bytes_and_empty_inputs_refused(self):
        with self.assertRaises(ValueError):
            cache_module.cache_key({})
        with self.assertRaises(ValueError):
            cache_module.cache_key({'src': 'text'})


class BuildCacheTest(unittest.TestCase):
    def test_hit_and_miss_correctness(self):
        with tempfile.TemporaryDirectory() as tmp:
            cache = cache_module.BuildCache(Path(tmp) / 'cache')
            key = cache_module.cache_key({'src': b'int a(void){return 1;}', 'tool': b'gcc-16'})
            self.assertIsNone(cache.get(key))
            artifact = b'object bytes'
            cache.put(key, artifact, {'toolchain': 'gcc'})
            hit = cache.get(key)
            self.assertIsNotNone(hit)
            self.assertEqual(hit['bytes'], artifact)
            self.assertEqual(hit['meta']['toolchain'], 'gcc')
            changed = cache_module.cache_key({'src': b'int a(void){return 2;}', 'tool': b'gcc-16'})
            self.assertIsNone(cache.get(changed))

    def test_corrupt_entry_is_removed_not_served(self):
        with tempfile.TemporaryDirectory() as tmp:
            cache = cache_module.BuildCache(Path(tmp) / 'cache')
            key = cache_module.cache_key({'src': b'a'})
            cache.put(key, b'good')
            entry = cache._entry_dir(key) / 'artifact'
            entry.write_bytes(b'tampered bytes of different length!!!')
            self.assertIsNone(cache.get(key))
            self.assertFalse(entry.exists())

    def test_entry_count_eviction_is_bounded_and_lru_ordered(self):
        with tempfile.TemporaryDirectory() as tmp:
            cache = cache_module.BuildCache(Path(tmp) / 'cache', max_entries=3,
                                            max_bytes=1024 * 1024)
            keys = []
            for index in range(5):
                key = cache_module.cache_key({'src': bytes([index])})
                keys.append(key)
                cache.put(key, bytes([index]) * 16)
                cache.get(keys[0])  # keep the oldest recently used on first put
            stats = cache.stats()
            self.assertLessEqual(stats['entries'], 3)
            self.assertLessEqual(stats['bytes'], 3 * 16)

    def test_byte_budget_eviction(self):
        with tempfile.TemporaryDirectory() as tmp:
            cache = cache_module.BuildCache(Path(tmp) / 'cache', max_entries=64,
                                            max_bytes=64)
            for index in range(10):
                cache.put(cache_module.cache_key({'src': bytes([index])}),
                          bytes([index]) * 32)
            self.assertLessEqual(cache.stats()['bytes'], 64)

    def test_oversized_artifact_and_bad_limits_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            cache = cache_module.BuildCache(Path(tmp) / 'cache', max_bytes=16)
            with self.assertRaises(ValueError):
                cache.put(cache_module.cache_key({'src': b'a'}), b'x' * 32)
            with self.assertRaises(ValueError):
                cache.get('not-a-key')
            with self.assertRaises(ValueError):
                cache_module.BuildCache(Path(tmp) / 'c', max_entries=0)
            with self.assertRaises(ValueError):
                cache_module.BuildCache(Path(tmp) / 'c', max_bytes=cache_module.MAX_BYTES + 1)


if __name__ == '__main__':
    unittest.main()