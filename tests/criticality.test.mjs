// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {CriticalityScheduler,runCriticality,validateSchedule} from '../core/criticality-scheduler.mjs';
import {runHostCriticality} from '../tools/criticality-native.mjs';

test('isolation contains the competing task and protects control deadlines',()=>{
  const base=runCriticality({isolation:false}),isolated=runCriticality({isolation:true});
  assert.ok(base.stats.control.missed>0);
  assert.equal(isolated.stats.control.missed,0);
  assert.equal(isolated.stats.sensor.missed,0);
  assert.ok(isolated.stats.logging.contained>0);
  assert.ok(base.stats.logging.overruns>0);
  assert.deepEqual(runCriticality(),isolated);
});
test('reject invalid timing and bound execution',()=>{
  assert.throws(()=>validateSchedule([{id:'x',critical:true,period:1,deadline:2,budget:1,demand:1}]));
  assert.throws(()=>runCriticality({steps:1001}));
  assert.throws(()=>new CriticalityScheduler({isolation:1}));
  const s=new CriticalityScheduler();
  for(let i=0;i<1000;i++)s.step();
  assert.throws(()=>s.step());
});
test('an overloaded critical task has explicit misses and containment',()=>{
  const report=runCriticality({steps:5,tasks:[{id:'critical',critical:true,period:5,deadline:3,budget:1,demand:4}]});
  assert.equal(report.stats.critical.contained,1);
  assert.ok(report.events.some(e=>e.kind==='budget-contained'));
  const missed=runCriticality({steps:5,isolation:false,tasks:[{id:'critical',critical:true,period:5,deadline:3,budget:1,demand:4}]});
  assert.equal(missed.stats.critical.missed,1);
});
test('host campaign records measured durations and logical provenance',async()=>{
  const result=await runHostCriticality({steps:12});
  assert.equal(result.origin,'MEASURED_HOST_WORKER');
  assert.equal(result.logical.origin,'LOGICAL_SIMULATION');
  assert.ok(result.samples.length>0&&result.samples.length<=12);
  assert.ok(result.samples.every(x=>x.durationMs>=0&&x.finishMs>=x.startMs));
  assert.ok(result.completed.length>0);
});
test('host campaign rejects cancellation and invalid bounds',async()=>{
  const c=new AbortController();c.abort();
  await assert.rejects(runHostCriticality({signal:c.signal}),/CANCELLED/);
  const d=new AbortController(),pending=runHostCriticality({steps:1000,signal:d.signal});
  d.abort();await assert.rejects(pending,/CANCELLED/);
  assert.throws(()=>runHostCriticality({steps:0}));
});
