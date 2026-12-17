// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBudget} from '../lab/interaction-budget.mjs';

test('a valid declared budget starts without samples',()=>{
 const budget=createBudget({interactionLimitMs:50,telemetryBudgetMs:20,simulationBudgetMs:30});
 assert.equal(budget.evaluate().status,'NO_SAMPLES');
 assert.equal(budget.summary().qualified,false);
});

test('missing, non-positive, non-integer and oversized limits are refused',()=>{
 for(const spec of [
  {interactionLimitMs:50,telemetryBudgetMs:20},
  {interactionLimitMs:0,telemetryBudgetMs:20,simulationBudgetMs:30},
  {interactionLimitMs:50,telemetryBudgetMs:-1,simulationBudgetMs:30},
  {interactionLimitMs:50,telemetryBudgetMs:20.5,simulationBudgetMs:30},
  {interactionLimitMs:1001,telemetryBudgetMs:20,simulationBudgetMs:30},
 ]){
  assert.throws(()=>createBudget(spec),/Invalid qualified limit/);
 }
});

test('per-kind budgets beyond the qualified interaction limit are refused',()=>{
 assert.throws(()=>createBudget({interactionLimitMs:40,telemetryBudgetMs:25,simulationBudgetMs:25}),/exceed the qualified interaction limit/);
});

test('a batch within both the per-kind budget and the observed limit is admitted',()=>{
 const budget=createBudget({interactionLimitMs:50,telemetryBudgetMs:20,simulationBudgetMs:30});
 budget.recordSample(10);
 const result=budget.admitBatch('telemetry',15);
 assert.equal(result.admitted,true);
 assert.equal(result.budgetMs,20);
 assert.equal(result.evaluation.status,'WITHIN');
});

test('a workload beyond its declared per-kind budget is refused with an honest reason',()=>{
 const budget=createBudget({interactionLimitMs:50,telemetryBudgetMs:20,simulationBudgetMs:30});
 const result=budget.admitBatch('simulation',31);
 assert.equal(result.admitted,false);
 assert.match(result.reason,/per-kind budget/);
 assert.equal(budget.summary().refused,1);
 assert.equal(budget.summary().admitted,0);
});

test('an unknown workload kind is refused',()=>{
 const budget=createBudget({interactionLimitMs:50,telemetryBudgetMs:20,simulationBudgetMs:30});
 assert.throws(()=>budget.admitBatch('rendering',10),/Invalid workload kind/);
});

test('observed latency past the qualified limit refuses every subsequent batch',()=>{
 const budget=createBudget({interactionLimitMs:20,telemetryBudgetMs:10,simulationBudgetMs:10});
 for(let i=0;i<20;i++)budget.recordSample(i<18?5:40);
 assert.equal(budget.evaluate().status,'EXCEEDED');
 const result=budget.admitBatch('telemetry',5);
 assert.equal(result.admitted,false);
 assert.match(result.reason,/qualified limit/);
});

test('a valid sample stream keeps admission within limits and reports counts honestly',()=>{
 const budget=createBudget({interactionLimitMs:20,telemetryBudgetMs:10,simulationBudgetMs:10});
 for(const ms of [2,4,6,8,10])budget.recordSample(ms);
 assert.equal(budget.evaluate().status,'WITHIN');
 const admitted=[budget.admitBatch('telemetry',10),budget.admitBatch('simulation',10)];
 assert.deepEqual(admitted.map(r=>r.admitted),[true,true]);
 const summary=budget.summary();
 assert.equal(summary.samples,5);
 assert.equal(summary.admitted,2);
 assert.equal(summary.refused,0);
 assert.equal(summary.qualified,false);
});

test('nearest-rank p95 includes the exact qualified interaction limit',()=>{
 const budget=createBudget({interactionLimitMs:20,telemetryBudgetMs:10,simulationBudgetMs:10});
 for(let i=0;i<18;i++)budget.recordSample(5);
 budget.recordSample(20);
 budget.recordSample(100);
 assert.deepEqual(budget.evaluate(),{status:'WITHIN',p95:20,interactionLimitMs:20});
 assert.equal(budget.admitBatch('simulation',10).admitted,true);
});

test('rolling sample window evicts the oldest samples before evaluating the p95',()=>{
 const budget=createBudget({interactionLimitMs:20,telemetryBudgetMs:10,simulationBudgetMs:10});
 for(let i=0;i<52;i++)budget.recordSample(40);
 for(let i=0;i<972;i++)budget.recordSample(5);
 assert.equal(budget.summary().samples,1024);
 assert.equal(budget.evaluate().p95,40);
 assert.equal(budget.admitBatch('telemetry',1).admitted,false);
 budget.recordSample(5);
 assert.equal(budget.summary().samples,1024);
 assert.equal(budget.evaluate().p95,5);
 assert.equal(budget.admitBatch('telemetry',1).admitted,true);
 assert.equal(budget.summary().qualified,false);
});

test('invalid observations and workloads do not mutate samples or admission counts',()=>{
 const budget=createBudget({interactionLimitMs:20,telemetryBudgetMs:10,simulationBudgetMs:10});
 budget.recordSample(10);
 const before=budget.summary();
 for(const value of [-1,0.5,NaN,Infinity,1001,'10']){
  assert.throws(()=>budget.recordSample(value),/Invalid interaction sample/);
  assert.throws(()=>budget.admitBatch('telemetry',value),/Invalid workload duration/);
 }
 assert.deepEqual(budget.summary(),before);
});
