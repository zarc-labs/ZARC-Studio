// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createLayoutRecovery,CURRENT_LAYOUT_KEY} from '../studio/layout-recovery.mjs';
const validate=v=>{if(!v||!['vehicle','software'].includes(v.page)||!Number.isInteger(v.ratio))throw Error('Invalid layout');return {page:v.page,ratio:v.ratio};};
const sample={page:'vehicle',ratio:50};
function fixture(){const values=new Map();let writes=0;const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>{writes++;values.set(k,v);},removeItem:k=>values.delete(k)};return {values,storage,writes:()=>writes,recovery:createLayoutRecovery(storage,validate)};}
test('current layout is off by default, explicit retention resumes after restart',()=>{const f=fixture(),r=f.recovery;assert.equal(r.resume(),null);assert.throws(()=>r.save(sample));r.enable({...sample,secret:'not retained'});assert.equal(r.enabled(),true);assert.equal(f.writes(),1);r.save(sample);assert.equal(f.writes(),1);r.save({page:'software',ratio:65});assert.equal(f.writes(),2);const restarted=createLayoutRecovery(f.storage,validate);assert.deepEqual(restarted.resume(),{page:'software',ratio:65});assert.equal(restarted.enabled(),true);assert.doesNotMatch(restarted.retained(),/secret/);restarted.forget(restarted.retained());assert.equal(restarted.enabled(),false);assert.equal(restarted.retained(),null);});
test('observed concurrent preference change is not overwritten or deleted',()=>{const f=fixture(),r=f.recovery;r.enable(sample);const old=r.retained();f.values.set(CURRENT_LAYOUT_KEY,'foreign');assert.throws(()=>r.save(sample),/changed elsewhere/);assert.equal(r.enabled(),false);assert.throws(()=>r.forget(old));assert.equal(r.retained(),'foreign');assert.throws(()=>r.resume());});
test('invalid or oversized record remains for explicit removal',()=>{const f=fixture(),r=f.recovery;for(const raw of ['{}','{"version":1,"layout":{"page":"bad","ratio":50}}','x'.repeat(65537)]){f.values.set(CURRENT_LAYOUT_KEY,raw);assert.throws(()=>r.resume());assert.equal(r.enabled(),false);assert.equal(r.retained(),raw);assert.throws(()=>r.enable(sample));r.forget(raw);assert.equal(r.retained(),null);}});
test('failed explicit removal stops further automatic layout retention',()=>{
 const f=fixture(),r=f.recovery;r.enable(sample);const retained=r.retained();
 f.storage.removeItem=()=>{throw Error('Storage unavailable');};
 assert.throws(()=>r.forget(retained),/Storage unavailable/);
 assert.equal(r.enabled(),false);assert.equal(r.retained(),retained);
 assert.throws(()=>r.save({page:'software',ratio:65}),/retention is off/);
 assert.equal(f.writes(),1);
 f.storage.removeItem=k=>f.values.delete(k);r.forget(retained);assert.equal(r.retained(),null);
});
test('inspect is read-only and requires the reviewed layout identity',()=>{
 const f=fixture();f.recovery.enable(sample);const r=createLayoutRecovery(f.storage,validate),raw=r.retained();
 const inspected=r.inspect(raw);assert.deepEqual(inspected,sample);inspected.ratio=70;
 assert.equal(r.enabled(),false);assert.equal(r.retained(),raw);assert.equal(f.writes(),1);
 f.values.set(CURRENT_LAYOUT_KEY,JSON.stringify({version:1,layout:{page:'software',ratio:60}}));
 assert.throws(()=>r.inspect(raw),/changed elsewhere/);assert.throws(()=>r.resume(raw),/changed elsewhere/);
 assert.equal(r.enabled(),false);assert.equal(f.writes(),1);
});

test('layout retention verifies write and removal read-back before reporting success',()=>{
 const {values,storage}=fixture();let writeMode='ignore',removeMode='ignore';
 const adapted={...storage,setItem(k,value){if(writeMode==='normal')storage.setItem(k,value);else if(writeMode==='foreign')values.set(k,'foreign');},removeItem(k){if(removeMode==='normal')storage.removeItem(k);}};
 const r=createLayoutRecovery(adapted,validate);
 assert.throws(()=>r.enable(sample),/write could not be confirmed/);assert.equal(r.enabled(),false);assert.equal(r.retained(),null);
 writeMode='normal';r.enable(sample);const before=r.retained();writeMode='ignore';assert.throws(()=>r.save({page:'software',ratio:65}),/write could not be confirmed/);assert.equal(r.enabled(),false);assert.equal(r.retained(),before);
 assert.throws(()=>r.forget(before),/removal could not be confirmed/);assert.equal(r.retained(),before);assert.equal(r.enabled(),false);
 removeMode='normal';r.forget(before);assert.equal(r.retained(),null);
 writeMode='foreign';assert.throws(()=>r.enable(sample),/write could not be confirmed/);assert.equal(r.enabled(),false);assert.equal(r.retained(),'foreign');
});
