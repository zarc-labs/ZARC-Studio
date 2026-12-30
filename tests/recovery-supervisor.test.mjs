// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {RecoverySupervisor} from '../lab/recovery-supervisor.mjs';
import {VehicleRecoveryDemo,SPEED_RECOVERY} from '../lab/vehicle-recovery-demo.mjs';
const policy={...SPEED_RECOVERY};
const obs=(sequence,timeMs,extra={})=>({sessionId:'test',service:policy.id,source:policy.source,
  destination:policy.destination,bus:policy.bus,signal:policy.signal,sequence,timeMs,...extra});
const make=(requestRecovery=()=>true)=>new RecoverySupervisor({sessionId:'test',policies:[policy],requestRecovery});
const state=s=>s.snapshot().services[0];
test('timeout requests recovery and requires fresh distinct samples',()=>{
  const requests=[],s=make(r=>{requests.push(r);return true;});
  s.step(100,[obs(1,100)]);assert.equal(state(s).state,'HEALTHY');
  s.step(500);assert.equal(state(s).state,'VERIFYING');assert.equal(requests.length,1);
  s.step(600,[obs(2,500),obs(3,600),obs(3,600)]);assert.equal(state(s).verified,1);
  s.step(700,[obs(4,700)]);s.step(800,[obs(5,800)]);
  assert.equal(state(s).state,'HEALTHY');assert.equal(state(s).attempts,0);
  assert.ok(s.export().events.some(e=>e.kind==='recovered'));
});
test('wrong identity, future, stale and out-of-order observations cannot recover',()=>{
  const s=make();s.step(100,[obs(1,100)]);s.step(500);
  s.step(600,[obs(2,600,{sessionId:'other'}),obs(3,601),obs(1,600),obs(4,0)]);
  assert.equal(state(s).state,'VERIFYING');assert.equal(state(s).verified,0);
  assert.throws(()=>s.step(599));assert.ok(s.export().events.some(e=>e.kind==='observation-rejected'));
});
test('denial and retries terminate at bounded attempt limit',()=>{
  const s=make(()=>false);s.step(100,[obs(1,100)]);s.step(500);
  s.step(1100);s.step(1700);assert.equal(state(s).state,'FAILED');
  s.step(5000,[obs(2,5000)]);assert.equal(state(s).state,'FAILED');assert.equal(state(s).attempts,3);
});
test('accepted request without fresh data eventually fails',()=>{
  const s=make();s.step(100,[obs(1,100)]);s.step(500);s.step(1100);s.step(1700);s.step(2300);
  assert.equal(state(s).state,'FAILED');
});
test('vehicle adapter recovers only when permitted',()=>{
  const d=new VehicleRecoveryDemo();d.inject();for(let i=0;i<8;i++)d.advance();
  assert.equal(d.view().services[0].state,'HEALTHY');assert.ok(d.export().supervisor.events.some(e=>e.kind==='recovered'));
  d.reset();d.allowRecovery=false;d.inject();for(let i=0;i<25;i++)d.advance();
  assert.equal(d.view().services[0].state,'FAILED');assert.ok(d.view().faults.includes('CAN'));
});
test('retention is bounded and exported data is detached',()=>{
  const s=new RecoverySupervisor({sessionId:'test',policies:[policy],requestRecovery:()=>true,capacity:2});
  s.step(100,[obs(1,100),obs(2,100)]);const e=s.export();assert.ok(e.dropped>0);e.events.length=0;
  assert.equal(s.export().events.length,2);
});
