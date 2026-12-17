/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S46-03: CPU governor admission + real per-task CPU accounting.
   The governor is a pure accounting model over caller-supplied observations;
   the harness measures actual process CPU on this host and compares it against
   a declared budget. No hardware or ECU claim is made anywhere. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCpuGovernor} from '../lab/interaction-budget.mjs';
import {measureTaskCpu} from '../tools/performance-harness.mjs';

test('CPU governor admits within budget and refuses loudly beyond it',()=>{
  const governor=createCpuGovernor({perTaskBudgetMs:100,envelopeBudgetMs:250});
  governor.beginTask('task-a');
  const first=governor.admitTask('task-a',60);
  assert.equal(first.admitted,true);
  governor.recordCpu('task-a',60);
  const second=governor.admitTask('task-a',60);
  assert.equal(second.admitted,false);
  assert.match(second.reasons.join(' '),/per-task budget/);
  // Envelope refusal stays separate from the per-task refusal cause.
  const env=governor.admitTask('task-b',200);
  assert.equal(env.admitted,false);
  assert.match(env.reasons.join(' '),/envelope budget/);
  const summary=governor.summary();
  assert.equal(summary.basis,'recorded-host-observation');
  assert.equal(summary.measuredHere,false);
  assert.equal(summary.refused,2);
  assert.equal(summary.admitted,1);
  assert.throws(()=>governor.recordCpu('task-a',-1),/Invalid observed CPU/);
  assert.throws(()=>governor.beginTask('task-a'),/already open/);
});

test('harness measures real process CPU against a declared budget on this host',()=>{
  // A deterministic computation workload; the wall-clock busy loop below is not
  // used for CPU assertions because process CPU sampling granularity on some
  // hosts (notably Windows) reports zero deltas for very short intervals.
  const compute=()=>{let x=7;for(let i=0;i<8_000_000;i++)x=Math.imul(x,31)>>>0;return x;};
  const unset=measureTaskCpu({name:'cpu-unset',workload:compute,budgetCpuMs:null,repetitions:1});
  assert.equal(unset.basis,'measured-in-this-environment');
  assert.equal(unset.budget.status,'NOT SET');
  assert.ok(unset.runs[0].elapsedMs>0);
  assert.ok(unset.runs[0].cpuTotalMs>=0);
  const within=measureTaskCpu({name:'cpu-within',workload:compute,budgetCpuMs:1e9,repetitions:2});
  assert.equal(within.budget.status,'WITHIN');
  // The comparison logic is exercised honestly in whichever direction the
  // measured CPU falls; the status must always agree with the measurement.
  const tiny=measureTaskCpu({name:'cpu-tiny',workload:compute,budgetCpuMs:0.001,repetitions:1});
  assert.equal(tiny.budget.status,tiny.meanCpuTotalMs<=0.001?'WITHIN':'EXCEEDED');
  assert.throws(()=>measureTaskCpu({name:'',workload:()=>{}}),/Invalid task name/);
  assert.throws(()=>measureTaskCpu({name:'x',workload:null}),/Invalid workload/);
  assert.throws(()=>measureTaskCpu({name:'x',workload:()=>{},budgetCpuMs:-1}),/Invalid CPU budget/);
});