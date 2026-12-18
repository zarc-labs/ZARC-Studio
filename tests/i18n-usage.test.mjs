// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Usage guard: every literal t('key') call site in studio/, cli/ and ui/ must resolve in
// the English catalog. Catalog-integrity tests validate catalog parity but cannot see
// call sites; this test closes that gap so a key referenced by app code but never added
// to the catalog fails locally instead of in CI (the bracket-placeholder fallback of
// t() would otherwise surface only as a rendering defect).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { catalogs } from '../studio/i18n-catalogs.mjs';

test('every literal t(key) call site resolves in the English catalog', () => {
  const en = new Set(Object.keys(catalogs.en));
  const missing = [];
  for (const dir of ['studio', 'cli', 'ui']) {
    for (const f of readdirSync(new URL('../' + dir + '/', import.meta.url))) {
      if (!f.endsWith('.mjs')) continue;
      const src = readFileSync(new URL('../' + dir + '/' + f, import.meta.url), 'utf8');
      for (const m of src.matchAll(/\bt\(\s*['"]([A-Za-z][A-Za-z0-9_]*)['"]/g)) {
        if (!en.has(m[1])) missing.push(dir + '/' + f + ': ' + m[1]);
      }
    }
  }
  assert.deepEqual(missing, [], 't() literal keys must exist in catalogs.en');
});