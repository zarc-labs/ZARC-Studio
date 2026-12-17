# SPDX-License-Identifier: Apache-2.0
# SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
"""Proprietary toolchain adapter refusal and interface contract tests (BLD-012)."""
import importlib.util
from pathlib import Path
import unittest

SPEC = importlib.util.spec_from_file_location('toolchain_adapters', Path(__file__).resolve().parents[1] / 'tools/toolchain_adapters.py')
adapters = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(adapters)


class AdapterInterfaceContractTest(unittest.TestCase):
    def test_open_adapters_implement_the_interface(self):
        registry = adapters.default_registry()
        for name in ('GccAdapter', 'ClangAdapter', 'CmakeAdapter', 'NinjaAdapter',
                     'CargoAdapter', 'RustcAdapter'):
            adapter = registry.get(name)
            self.assertTrue(adapter.admits())
            self.assertIsNone(adapter.vendor)
            probe = adapter.probe()
            self.assertIn('available', probe)
            self.assertIn('version', probe)
            self.assertIn('executable', probe)

    def test_catalog_lists_probed_adapters(self):
        catalog = adapters.default_registry().catalog()
        self.assertIn('GccAdapter', catalog)
        self.assertTrue(catalog['GccAdapter']['admitted'])

    def test_fingerprint_is_stable_and_bounded(self):
        adapter = adapters.GccAdapter()
        self.assertEqual(adapters.adapter_fingerprint(adapter),
                         adapters.adapter_fingerprint(adapters.GccAdapter()))
        self.assertRegex(adapters.adapter_fingerprint(adapter), r'^[a-f0-9]{64}$')


class ProprietaryRefusalTest(unittest.TestCase):
    def test_proprietary_registration_is_refused_with_stated_reason(self):
        registry = adapters.default_registry()
        with self.assertRaises(adapters.AdapterRefused) as caught:
            registry.register(adapters.ProprietaryAdapter('iar'))
        self.assertIn('not admitted', caught.exception.reason)
        self.assertIn('owner decision 2026-12-17', caught.exception.reason)

    def test_proprietary_adapter_refuses_probe_and_build(self):
        adapter = adapters.ProprietaryAdapter('tasking')
        self.assertFalse(adapter.admits())
        with self.assertRaises(adapters.AdapterRefused):
            adapter.probe()
        with self.assertRaises(adapters.AdapterRefused):
            adapter.build({})

    def test_known_proprietary_names_refuse_at_dispatch(self):
        registry = adapters.default_registry()
        for vendor in ('iar', 'keil', 'xc8', 'tasking'):
            with self.assertRaises(adapters.AdapterRefused) as caught:
                registry.build(vendor, {})
            self.assertIn('not admitted', caught.exception.reason)

    def test_unknown_and_malformed_adapters_refuse(self):
        registry = adapters.default_registry()
        with self.assertRaises(adapters.AdapterRefused):
            registry.get('no-such-tool')
        with self.assertRaises(adapters.AdapterRefused):
            registry.get('BAD NAME')
        with self.assertRaises(adapters.AdapterRefused):
            registry.register(object())

    def test_proprietary_vendor_requires_identifier(self):
        with self.assertRaises(adapters.AdapterRefused):
            adapters.ProprietaryAdapter('')


if __name__ == '__main__':
    unittest.main()