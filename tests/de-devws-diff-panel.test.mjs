/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* §33-20 diff-visualization panel model over the shipped LCS diff engine. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildDiffPanel, WORKSPACE_LIMITS} from '../lab/w3-devws-workspace.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws = (fn, code = 'invalid-input') => assert.throws(fn, e => isStudioError(e) && e.code === code);

const OLD = 'alpha\nbeta\ngamma\ndelta\nepsilon\n';
const NEW = 'alpha\nBETA\ngamma\ndelta\nepsilon\nzeta\n';

test('identical documents produce an empty, identical panel', () => {
  const panel = buildDiffPanel(OLD, OLD);
  assert.equal(panel.identical, true);
  assert.deepEqual(panel.hunks, []);
  assert.deepEqual(panel.counts, {added: 0, removed: 0, context: 0});
  assert.equal(panel.schema, 'zarc-studio.diff-panel/1');
});

test('a single edit produces one hunk with prefixed render rows', () => {
  const panel = buildDiffPanel(OLD, NEW);
  assert.equal(panel.identical, false);
  assert.equal(panel.hunks.length, 1);
  assert.equal(panel.counts.added, 2); // BETA and the appended zeta
  assert.equal(panel.counts.removed, 1);
  const rows = panel.hunks[0].rows;
  const kinds = rows.map(r => r.kind);
  assert.deepEqual(kinds, ['equal', 'del', 'add', 'equal', 'equal', 'equal', 'add', 'equal']);
  assert.deepEqual(rows.map(r => r.prefix), [' ', '-', '+', ' ', ' ', ' ', '+', ' ']);
  const del = rows.find(r => r.kind === 'del');
  assert.equal(del.text, 'beta');
  assert.equal(del.oldLine, 1);
  assert.equal(del.newLine, null);
  const add = rows.find(r => r.kind === 'add');
  assert.equal(add.text, 'BETA');
  assert.equal(add.newLine, 1);
  assert.equal(add.oldLine, null);
  assert.equal(panel.hunks[0].oldStart, 0);
  assert.equal(panel.hunks[0].newStart, 0);
});

test('context size is honoured and rows stay bounded', () => {
  const manyOld = Array.from({length: 100}, (_, i) => `line ${i}`).join('\n');
  const manyNew = manyOld.replace('line 50', 'line fifty');
  const tight = buildDiffPanel(manyOld, manyNew, 0);
  const loose = buildDiffPanel(manyOld, manyNew, 8);
  assert.ok(tight.hunks[0].rows.length < loose.hunks[0].rows.length);
  throws(() => buildDiffPanel('a\n'.repeat(WORKSPACE_LIMITS.diffLines + 1), 'b\n'.repeat(WORKSPACE_LIMITS.diffLines + 1)), 'limit-exceeded');
});

test('multiple separated edits produce separate hunks', () => {
  const a = 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nnine\nten\n';
  const b = 'ONE\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nNINE\nten\n';
  const panel = buildDiffPanel(a, b, 1);
  assert.equal(panel.hunks.length, 2);
  assert.equal(panel.counts.added, 2);
  assert.equal(panel.counts.removed, 2);
  assert.equal(panel.hunks[0].rows.some(r => r.text === 'ONE'), true);
  assert.equal(panel.hunks[1].rows.some(r => r.text === 'NINE'), true);
});

test('panel model is deterministic', () => {
  assert.deepEqual(buildDiffPanel(OLD, NEW, 3), buildDiffPanel(OLD, NEW, 3));
});

test('invalid inputs are refused', () => {
  throws(() => buildDiffPanel(OLD, NEW, 17));
  throws(() => buildDiffPanel(null, NEW));
});