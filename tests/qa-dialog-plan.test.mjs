// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDialogPlan} from '../tools/qa-dialog-plan.mjs';
function fixture(type='confirm',message='Replace local record?',reject=false) {
  const calls=[];
  return {calls,type:()=>type,message:()=>message,accept:async()=>{calls.push('accept');if(reject)throw Error('fixture error');},dismiss:async()=>{calls.push('dismiss');}};
}
const expected={type:'confirm',contains:'Replace local record',decision:'accept'};
test('matching acceptance is single-use and recorded',async()=>{
 const p=createDialogPlan(),d=fixture();p.expect(expected);await p.handle(d);p.verify();assert.deepEqual(d.calls,['accept']);assert.equal(p.records[0].explicit,true);
 const second=fixture();await p.handle(second);assert.deepEqual(second.calls,['dismiss']);assert.throws(()=>p.verify(),/unexpected dialog/);
});
test('explicit refusal is recorded and accepted by the plan',async()=>{
 const p=createDialogPlan(),d=fixture();p.expect({...expected,decision:'dismiss'});await p.handle(d);p.verify();assert.deepEqual(d.calls,['dismiss']);assert.equal(p.records[0].explicit,true);
});
test('unexpected dialog defaults to refusal and fails verification',async()=>{
 const p=createDialogPlan(),d=fixture();await p.handle(d);assert.deepEqual(d.calls,['dismiss']);assert.equal(p.records[0].explicit,false);assert.throws(()=>p.verify(),/unexpected dialog/);
});
test('wrong message or type never consumes an acceptance as success',async()=>{
 for(const d of [fixture('prompt'),fixture('confirm','Delete unrelated record?')]){const p=createDialogPlan();p.expect(expected);await p.handle(d);assert.deepEqual(d.calls,['dismiss']);assert.throws(()=>p.verify(),/unexpected dialog/);}
});
test('missing dialog and duplicate pending expectation are detected',()=>{
 const p=createDialogPlan();p.expect(expected);assert.throws(()=>p.expect(expected),/not consumed/);assert.throws(()=>p.verify(),/did not occur/);
});
test('failed handling is retained even after a matched decision',async()=>{
 const p=createDialogPlan();p.expect(expected);await p.handle(fixture('confirm','Replace local record?',true));assert.throws(()=>p.verify(),/handling failure/);assert.match(p.failures[0],/fixture error/);
});
test('invalid expectations are rejected before arming',()=>{
 const p=createDialogPlan();assert.throws(()=>p.expect({...expected,type:'unknown'}),/invalid dialog type/);assert.throws(()=>p.expect({...expected,contains:''}),/fragment required/);assert.throws(()=>p.expect({...expected,decision:'maybe'}),/invalid dialog decision/);p.verify();
});
