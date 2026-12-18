/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Issue #467 left a dead-code disposition record that nothing executed the scanner
   against, and the scanner had a worse defect: its importer corpus was a hard-coded
   directory list that omitted studio/, core/, diagnostics/, ui/, contracts/ and
   collaboration/, so a module imported only from studio/ was reported as uncalled.
   This suite is the reconciliation: it runs the committed scanner and requires every
   module it flags to be named by the published disposition record. A new module with
   no consumer therefore fails here until it is adjudicated, instead of silently
   widening the inventory. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {scanModuleUsage} from '../tools/module-usage.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const RECORD = 'docs/governance/module-graph-dead-code-disposition-2026-12-18.md';
const report = scanModuleUsage({repoRoot: root});
const byModule = new Map(report.modules.map((m) => [m.module, m]));
const record = readFileSync(join(root, RECORD), 'utf8');

test('the scanner reports the layers it declares and no others', () => {
  assert.deepEqual(report.scanned_dirs, ['lab', 'services', 'cli']);
  assert.ok(report.modules.length === report.scanned_modules && report.scanned_modules > 200);
  for (const m of report.modules) {
    assert.ok(m.module.startsWith('lab/') || m.module.startsWith('services/') || m.module.startsWith('cli/'),
      `module outside the declared scope: ${m.module}`);
    assert.ok(['imported', 'referenced-not-imported', 'test-only', 'no-known-consumer'].includes(m.usage_class),
      `unknown usage class on ${m.module}`);
  }
});

test('a production importer from a layer outside the scanned dirs marks a module used', () => {
  // These three were the measured consequence of the hard-coded corpus: each is
  // imported by a static relative specifier from studio/, which the scanner ignored.
  const expected = {
    'lab/instruments.mjs': 'studio/app.mjs',
    'lab/native-twin-observations.mjs': 'studio/runtime.mjs',
    'lab/w4-render-effects.mjs': 'studio/w4-render-surfaces.mjs',
  };
  for (const [mod, importer] of Object.entries(expected)) {
    const entry = byModule.get(mod);
    assert.ok(entry, `${mod} is not in the scan scope`);
    assert.equal(entry.usage_class, 'imported', `${mod} has a production importer`);
    assert.ok(entry.importers_non_test.includes(importer), `${mod} must cite ${importer}`);
  }
});

test('the importer corpus is derived from the tree, not from a list of layers', () => {
  const source = readFileSync(join(root, 'tools/module-usage.mjs'), 'utf8');
  assert.match(source, /sourceDirs\(root\)/, 'the corpus comes from walking the repository');
  assert.doesNotMatch(source, /\['lab', 'services', 'cli', 'desktop'/,
    'a hard-coded importer directory list silently excludes new layers');
  const testImporters = report.modules.flatMap((m) => m.importers_non_test)
    .filter((f) => f.startsWith('tests/') || f.startsWith('sdk/'));
  assert.deepEqual(testImporters, [], 'tests/ is the referencing side and sdk/ is generated; neither consumes');
});

test('every module the scanner flags is adjudicated by the published disposition record', () => {
  const flagged = report.modules.filter((m) => m.usage_class !== 'imported').map((m) => m.module).sort();
  const unadjudicated = flagged.filter((mod) => !record.includes(mod));
  assert.deepEqual(unadjudicated, [],
    `${unadjudicated.length} module(s) have no consumer and no disposition row in ${RECORD}`);
  assert.ok(flagged.length > 0, 'the record would be vacuous if nothing were flagged');
});

test('the report keeps its report-only rule explicit', () => {
  assert.equal(report.schema, 'studio.module-usage/1');
  assert.match(report.honesty.statement, /no deletion is recommended/i);
  assert.ok(report.honesty.limits.length >= 3, 'the static-scan limits are stated, not implied');
});
