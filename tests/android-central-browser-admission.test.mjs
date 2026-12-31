// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Studio issue 1035. architecture/boundaries.json admits a bare specifier per file, and
   tools/architecture.py enforces that list by parsing imports. `require.resolve('playwright')` is not an
   import form, so a file reaching Playwright that way held an unadmitted dependency edge the gate could
   not see: the manifest invariant read as satisfied while the edge existed. That is the silent-false
   state this test closes.

   It is deliberately narrow. A broad "no unadmitted bare specifier anywhere" scan belongs to
   tools/architecture.py, which is the authoritative instrument; a second, cruder scanner here would
   only produce a competing number. This test pins the specific regression: the module must not resolve
   Playwright for itself, and running it directly must refuse loudly rather than launch a browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';

const FILE = 'tools/android-central-browser.mjs';
const src = readFileSync(FILE, 'utf8');
const boundaries = JSON.parse(readFileSync('architecture/boundaries.json', 'utf8'));

test('android-central-browser does not resolve an unadmitted bare specifier', () => {
  assert.doesNotMatch(src, /require\.resolve\(\s*['"]playwright['"]\s*\)/,
    FILE + ' resolves playwright through require.resolve(), which tools/architecture.py cannot see as an import edge');
  assert.doesNotMatch(src, /await\s+import\(\s*['"]playwright['"]\s*\)/,
    FILE + ' imports playwright directly without an admission entry');

  // If the file ever does RESOLVE playwright, it must be admitted for that exact file. Match the
  // resolution forms only: the refusal message names the specifier in prose, and prose is not a dependency.
  const namesPlaywright = /(?:from\s*|import\s*\(\s*|require\.resolve\s*\(\s*|require\s*\(\s*)['"]playwright['"]/.test(src);
  if (namesPlaywright) {
    const admitted = boundaries.bare
      .filter((e) => e.specifier === 'playwright')
      .some((e) => e.files.includes(FILE));
    assert.ok(admitted, FILE + ' names playwright but has no bare admission in architecture/boundaries.json');
  }
});

test('running android-central-browser directly refuses instead of launching a browser', () => {
  let status = 0, stderr = '';
  try { execFileSync(process.execPath, [FILE], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}); }
  catch (e) { status = e.status; stderr = String(e.stderr || ''); }
  assert.equal(status, 2, 'direct invocation must refuse with exit 2, got ' + status);
  assert.match(stderr, /architecture\/boundaries\.json/, 'the refusal must name the missing admission');
});
