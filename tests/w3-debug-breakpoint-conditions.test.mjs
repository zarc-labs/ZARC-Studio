/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-008 (workspace side): conditional breakpoints in the breakpoint
 * normalization surface — bounded conditions with a closed vocabulary,
 * fail-closed rejection of malformed conditions, backward-compatible plain
 * lines. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeBreakpoints, WORKSPACE_LIMITS} from '../lab/w3-devws-workspace.mjs';
import {isStudioError} from '../core/errors.mjs';

const throws = (fn, code = 'invalid-input') => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('plain breakpoint lines keep the existing normalized shape', () => {
  const bp = normalizeBreakpoints({document: 'lab/x.mjs', lines: [10, 2]});
  assert.deepEqual([...bp.lines], [2, 10]);
  assert.deepEqual({...bp.conditions}, {});
  assert.equal(bp.acceptance, 'NOT RUN');
  throws(() => normalizeBreakpoints({document: 'x', lines: [3, 3]}));
  throws(() => normalizeBreakpoints({document: 'x', lines: [0]}));
});

test('conditional breakpoints normalize with validated conditions', () => {
  const bp = normalizeBreakpoints({document: 'src/core.c', lines: [
    {line: 12, condition: 'frame_count > 3'},
    {line: 4, condition: '(speed >= 10) && enabled'},
    7,
  ]});
  assert.deepEqual([...bp.lines], [4, 7, 12]);
  assert.deepEqual({...bp.conditions}, {4: '(speed >= 10) && enabled', 12: 'frame_count > 3'});
  assert.equal(bp.conditions[7], undefined);
});

test('malformed break conditions are refused (fail closed)', () => {
  const bad = [
    {line: 1, condition: ''},
    {line: 1, condition: '   '},
    {line: 1, condition: 'x; rm -rf /'},
    {line: 1, condition: 'counter = 3'},
    {line: 1, condition: '"quoted"'},
    {line: 1, condition: 'a\\b'},
    {line: 1, condition: 'speed > (3'},
    {line: 1, condition: 'speed) > (3'},
    {line: 1, condition: `x ${'1'.repeat(WORKSPACE_LIMITS.watchExpressionLength)}`},
    {line: 1, condition: 5},
    {line: 0, condition: 'speed > 1'},
    {line: 'twelve'},
  ];
  for (const entry of bad) throws(() => normalizeBreakpoints({document: 'x.c', lines: [entry]}));
  // Duplicate lines with conditions are still refused.
  throws(() => normalizeBreakpoints({document: 'x.c', lines: [{line: 2, condition: 'a > 1'}, {line: 2}]}));
});