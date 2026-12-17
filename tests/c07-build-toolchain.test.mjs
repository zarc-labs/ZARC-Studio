/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBuildProgress,inspectBuildLog} from '../desktop/build-evidence.mjs';

const node = (id, firmware, start) => ({id, firmware, observed: {start}});
const native = nodes => ({target_emulation: 'NOT RUN', nodes});
const summary = (nodes, firmware) => ({
  nodeCount: nodes.length, firmware,
  targetEmulation: firmware === 'EMULATED_PASS_SCOPED' ? 'PASS_SCOPED' : 'NOT RUN',
  ready: nodes.filter(n => n.observed.start === 'READY').length,
  unavailable: nodes.filter(n => n.observed.start === 'UNAVAILABLE').length,
  empty: nodes.filter(n => n.observed.start === 'EMPTY').length
});
const progress = (nodes, firmware, phase = 'VERIFYING') => ({
  phase,
  completed: nodes.map(n => ({id: n.id, firmware: n.firmware, start: n.observed.start}))
});

test('final progress checkpoint reconciles against native evidence', () => {
  for (const firmware of ['GENERATED_NOT_BUILT', 'EMULATED_PASS_SCOPED']) {
    const nodes = [node('one', firmware, 'READY'), node('two', firmware, 'EMPTY')];
    assert.deepEqual(validateBuildProgress(progress(nodes, firmware), summary(nodes, firmware), native(nodes)),
      {phase: 'VERIFYING', count: 2});
  }
});

test('progress checkpoints fail closed on phase, population and observation drift', () => {
  const nodes = [node('one', 'GENERATED_NOT_BUILT', 'READY'), node('two', 'GENERATED_NOT_BUILT', 'UNAVAILABLE')];
  const good = progress(nodes, 'GENERATED_NOT_BUILT'), sum = summary(nodes, 'GENERATED_NOT_BUILT'), nat = native(nodes);
  for (const bad of [
    {...good, phase: 'BUILDING'},
    {...good, completed: good.completed.slice(0, 1)},
    {...good, completed: [...good.completed, {...good.completed[0], id: 'three'}]},
    {...good, completed: good.completed.map(e => e.id === 'two' ? {...e, start: 'READY'} : e)},
    {...good, completed: good.completed.map(e => e.id === 'one' ? {...e, firmware: 'EMULATED_PASS_SCOPED'} : e)},
    {...good, completed: [good.completed[1], good.completed[0], good.completed[0]]},
    {...good, completed: good.completed.map(e => ({...e, id: 'ghost'}))},
    {phase: 'VERIFYING', completed: 'not-an-array'},
    null
  ]) assert.throws(() => validateBuildProgress(bad, sum, nat));
  assert.throws(() => validateBuildProgress(good, {...sum, nodeCount: 3}, nat));
  assert.throws(() => validateBuildProgress(good, {...sum, firmware: 'FABRICATED'}, nat));
  assert.throws(() => validateBuildProgress(good, sum, native([{...nodes[0], observed: {start: 'MAYBE'}}, nodes[1]])));
});

test('build log inspection counts severities without ever claiming an outcome', () => {
  const log = 'compiling\nsrc/main.c:12:4: error: invalid type\nsrc/a.c:7: warning: unused\nsrc/a.c:7: note: see rule\nfinished';
  const result = inspectBuildLog(log);
  assert.deepEqual(result, {lineCount: 5, errors: 1, warnings: 1, notes: 1, truncated: false, acceptance: 'NOT RUN'});
  assert.equal(inspectBuildLog('').lineCount, 0);
  const capped = inspectBuildLog('x\n'.repeat(100), {maxChars: 4});
  assert.equal(capped.truncated, true);
  assert.equal(capped.lineCount, 3);
  assert.throws(() => inspectBuildLog(42));
  assert.throws(() => inspectBuildLog(null));
});

test('log severity classification is literal and order-independent of build claims', () => {
  const mixed = 'Error: uppercase still counts\nwarning: duplicate pass\n0 errors 0 warnings summary\nERROR: cmake fatal';
  const result = inspectBuildLog(mixed);
  assert.deepEqual([result.errors, result.warnings], [2, 1]);
  assert.equal(result.acceptance, 'NOT RUN');
});