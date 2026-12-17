// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Acceptance tests for the test-evidence auto-collection tool (mission §43).
import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify, parseTap, collectEvidence } from '../tools/w3-evidence-collect.mjs';

test('TAP parsing extracts real outcomes and summary counters', () => {
 const tap = [
  'TAP version 14',
  'ok 1 - first contract check',
  'not ok 2 - second contract check',
  '  ---',
  '  error: refused',
  '  ...',
  '# tests 2',
  '# pass 1',
  '# fail 1',
 ].join('\n');
 const { results, summary } = parseTap(tap);
 assert.equal(results.length, 2);
 assert.equal(results[0].ok, true);
 assert.equal(results[0].name, 'first contract check');
 assert.equal(results[1].ok, false);
 assert.deepEqual(summary, { tests: 2, pass: 1, fail: 1 });
});

test('slugs are deterministic and identifier-safe', () => {
 const slug = slugify('LAS 1.4 PDRF 6 points decode with scale and offset applied!', 7);
 assert.match(slug, /^[A-Za-z0-9][A-Za-z0-9._:-]*$/);
 assert.ok(slug.length <= 96);
 assert.equal(slug, slugify('LAS 1.4 PDRF 6 points decode with scale and offset applied!', 7));
 assert.notEqual(slugify('same name', 1), slugify('same name', 2));
});

test('collectEvidence runs real tests and admits one record per outcome', () => {
 const { store, exitCode } = collectEvidence({ tests: ['tests/de-perf-decoupling.test.mjs'], nowMs: 1000 });
 assert.equal(exitCode, 0);
 const records = store.list('test-evidence');
 assert.ok(records.length >= 5, 'every TAP outcome becomes a record');
 assert.ok(records.every(record => record.data.result === 'pass'));
 assert.ok(records.every(record => record.tags.includes('test-evidence')));
 const summary = store.get('run-summary');
 assert.equal(summary.data.measured, true);
 assert.match(summary.data.statement, /pass=8/);
 assert.equal(store.checkIntegrity().status, 'INTACT');
});