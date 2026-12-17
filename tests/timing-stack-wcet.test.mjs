/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// TIM-010 / TIM-017: virtual stack-usage analysis and bounded virtual WCET
// estimation. Synthetic planning surfaces only; no physical or qualified claim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectTaskStackModel, analyseStackUsage, describeStackAnalysisBoundary, BEHAVIOUR_FRAME_BYTES, STACK_SCHEMA } from '../lab/timing-stack-analysis.mjs';
import { analyseVirtualWcet, describeWcetBoundary, WCET_SCHEMA } from '../lab/wcet-estimation.mjs';

const applications = [
  { id: 'app-speed', behaviour: 'gain', callDepthLimit: 8, declaredStackBytes: 4096 },
  { id: 'app-integrator', behaviour: 'integrator', callDepthLimit: 4, declaredStackBytes: 2048 },
];

test('TIM-010 projects a bounded task stack model from virtual applications', () => {
  const model = projectTaskStackModel({ applications });
  assert.equal(model.tasks.length, 2);
  assert.equal(model.tasks[0].frameBytes, BEHAVIOUR_FRAME_BYTES.gain);
  assert.equal(model.tasks[1].staticBytes, BEHAVIOUR_FRAME_BYTES.integrator * 4);
  assert.throws(() => projectTaskStackModel({ applications: [{ ...applications[0], behaviour: 'quantum' }] }), /behaviour/);
  assert.throws(() => projectTaskStackModel({ applications: [] }), /Application count/);
  assert.throws(() => projectTaskStackModel({ applications: [...applications, { ...applications[0], id: 'app-speed' }] }), /Duplicate/);
});

test('TIM-010 high-water estimation is deterministic and budget-aware', () => {
  const model = projectTaskStackModel({ applications });
  const report = analyseStackUsage({ model, observations: {
    'app-speed': { depthSamples: [2, 5, 3] },
    'app-integrator': { depthSamples: [1, 2] },
  } });
  assert.equal(report.schema, STACK_SCHEMA);
  assert.equal(report.verdict, 'WITHIN_BUDGET');
  const speed = report.rows.find(row => row.taskId === 'app-speed');
  assert.equal(speed.maxObservedDepth, 5);
  assert.equal(speed.highWaterBytes, model.tasks[0].staticBytes + BEHAVIOUR_FRAME_BYTES.gain * 5);
  // Same inputs reproduce the same report.
  assert.deepEqual(analyseStackUsage({ model, observations: { 'app-speed': { depthSamples: [2, 5, 3] }, 'app-integrator': { depthSamples: [1, 2] } } }), report);
});

test('TIM-010 over-budget and out-of-model observations are reported honestly', () => {
  const model = projectTaskStackModel({ applications });
  const tiny = projectTaskStackModel({ applications: [{ id: 'x', behaviour: 'integrator', callDepthLimit: 4, declaredStackBytes: 100 }] });
  const exceeded = analyseStackUsage({ model: tiny, observations: { x: { depthSamples: [2] } } });
  assert.equal(exceeded.rows[0].result, 'OVER_BUDGET');
  assert.equal(exceeded.verdict, 'OVER_BUDGET');
  const escaped = analyseStackUsage({ model, observations: { 'app-speed': { depthSamples: [9] } } });
  assert.equal(escaped.rows[0].result, 'INCONCLUSIVE');
  assert.equal(escaped.verdict, 'INCONCLUSIVE');
  assert.throws(() => analyseStackUsage({ model, observations: { 'unknown-task': { depthSamples: [1] } } }), /unknown task/);
  assert.throws(() => analyseStackUsage({ model, observations: { 'app-speed': { depthSamples: [300] } } }), /Depth sample/);
  assert.throws(() => analyseStackUsage({ model: {}, observations: {} }), /Invalid stack model/);
});

test('TIM-010 boundary record is honest', () => {
  const boundary = describeStackAnalysisBoundary();
  assert.match(boundary.notCovered.join(' '), /physical ECU memory/);
  assert.equal(boundary.acceptance, 'NOT RUN');
});

const wcetTasks = [
  { id: 'task-a', callDepthLimit: 2, callOverheadTicks: 10, budgetTicks: 1000, blocks: [
    { costTicks: 5, loopBound: 10 },
    { costTicks: 20, loopBound: 3 },
  ] },
  { id: 'task-b', callDepthLimit: 1, blocks: [{ costTicks: 7, loopBound: null }] },
];

test('TIM-017 WCET follows the documented conservative formula', () => {
  const report = analyseVirtualWcet({ tasks: [{ id: 't', callDepthLimit: 2, callOverheadTicks: 10, budgetTicks: 1000, blocks: [{ costTicks: 5, loopBound: 10 }, { costTicks: 20, loopBound: 3 }] }] });
  assert.equal(report.schema, WCET_SCHEMA);
  // WCET = 2 * (10 + 5*10 + 20*3) = 240
  assert.equal(report.rows[0].wcetTicks, 240);
  assert.equal(report.rows[0].result, 'WITHIN_BUDGET');
  assert.equal(report.verdict, 'WITHIN_BUDGET');
  assert.match(report.conformance, /NONE/);
});

test('TIM-017 unbounded loops are INCONCLUSIVE, never guessed', () => {
  const report = analyseVirtualWcet({ tasks: wcetTasks });
  const b = report.rows.find(row => row.taskId === 'task-b');
  assert.equal(b.result, 'INCONCLUSIVE');
  assert.equal(report.verdict, 'INCONCLUSIVE');
});

test('TIM-017 budget exceedance and missing budgets are reported', () => {
  const report = analyseVirtualWcet({ tasks: [
    { id: 'tight', callDepthLimit: 1, blocks: [{ costTicks: 100, loopBound: 10 }], budgetTicks: 500 },
    { id: 'loose', callDepthLimit: 1, blocks: [{ costTicks: 1, loopBound: 1 }] },
  ] });
  assert.equal(report.rows[0].result, 'EXCEEDED_BUDGET');
  assert.equal(report.rows[1].result, 'NO_BUDGET_DECLARED');
  assert.equal(report.verdict, 'EXCEEDED_BUDGET');
});

test('TIM-017 refuses invalid task inventories', () => {
  assert.throws(() => analyseVirtualWcet({ tasks: [] }), /Task count/);
  assert.throws(() => analyseVirtualWcet({ tasks: [{ id: 't', callDepthLimit: 0, blocks: [{ costTicks: 1, loopBound: 1 }] }] }), /Call depth/);
  assert.throws(() => analyseVirtualWcet({ tasks: [{ id: 't', callDepthLimit: 1, blocks: [] }] }), /Block inventory/);
  assert.throws(() => analyseVirtualWcet({ tasks: [{ id: 't', callDepthLimit: 1, blocks: [{ costTicks: 0, loopBound: 1 }] }] }), /cost/);
  assert.throws(() => analyseVirtualWcet({ tasks: [{ id: 't', callDepthLimit: 1, blocks: [{ costTicks: 1, loopBound: 1e9 }] }] }), /Loop bound/);
  assert.throws(() => analyseVirtualWcet({ tasks: wcetTasks.map(t => ({ ...t, id: 'dup' })) }), /Duplicate/);
});

test('TIM-017 boundary record states decision 8 honestly', () => {
  const boundary = describeWcetBoundary();
  assert.match(boundary.decision, /owner decision 8/);
  assert.match(boundary.notCovered.join(' '), /qualified external WCET provider/);
  assert.equal(boundary.acceptance, 'NOT RUN');
});