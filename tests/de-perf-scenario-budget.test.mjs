/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S46-16: large-scenario budget test in CI. Runs the maximum bounded
   reference-model sweep (tools/de-scenario-budget-benchmark.mjs at the declared
   SWEEP_LIMITS ceilings) inside a generous declared budget and asserts the
   result is deterministic, simulated-source and WITHIN budget. Timings are host
   observations on this run; never hardware, ECU or physical qualification. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runScenarioBudgetBenchmark,buildMaxScaleSweepInputs} from '../tools/de-scenario-budget-benchmark.mjs';
import {runParameterSweep,SWEEP_LIMITS} from '../lab/simulation-sweep.mjs';

test('the large-scenario budget runner builds the maximum admitted sweep shape',()=>{
  const inputs=buildMaxScaleSweepInputs(312);
  assert.equal(inputs.length,312);
  assert.equal(inputs.every(i=>typeof i.throttle==='number'),true);
  // The declared ceilings are the budget: 32 runs x 312 steps stays inside.
  assert.ok(32*312<=SWEEP_LIMITS.totalSteps);
  assert.throws(()=>buildMaxScaleSweepInputs(SWEEP_LIMITS.totalSteps+1),/Invalid scenario step count/);
  // The real sweep consumer refuses the same over-budget shape loudly.
  assert.throws(()=>runParameterSweep({inputs:buildMaxScaleSweepInputs(10000),axes:{mass:[1200,1400]}}),/total step limit/);
});

test('the maximum bounded sweep validates deterministically inside the declared budget on this host',()=>{
  const report=runScenarioBudgetBenchmark({steps:312,declaredBudgetMs:60000,repetitions:3});
  assert.equal(report.basis,'measured-in-this-environment');
  assert.equal(report.deterministic,true);
  assert.equal(report.sweep.sourceKind,'simulated');
  assert.equal(report.sweep.runs,32);
  assert.equal(report.sweep.totalSteps,32*312);
  assert.equal(report.budget.status,'WITHIN');
  assert.ok(report.wallClockMs.medianMs>0);
  assert.ok(report.wallClockMs.perRunMs>0);
  assert.match(report.caveat,/never hardware or ECU qualification/);
});