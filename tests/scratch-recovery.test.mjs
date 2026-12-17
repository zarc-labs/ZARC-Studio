// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createScratchRecovery,validateScratchCheckpoint,SCRATCH_RECOVERY_KEY} from '../studio/scratch-recovery.mjs';
const workspace='{"projects":[{},{}]}',inspect=s=>JSON.parse(s).projects.length;
const checkpoint=()=>({version:1,workspace,projects:[{documents:[{name:'main.c',text:'draft',dirty:true},{name:'',text:'unfinished name',dirty:true}],active:1,notes:'engineering note',notesDirty:true},null]});
function fixture(){const map=new Map();const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};return {map,storage,store:createScratchRecovery(storage,inspect)};}
test('explicit opt-in checkpoint retains all indexed projects, active source and dirty notes',()=>{const {store,storage}=fixture(),v=checkpoint();assert.equal(store.retained(),null);assert.throws(()=>store.save(v));store.enable(v);v.projects[0].documents[0].text='edited';store.save(v);store.stop();const restarted=createScratchRecovery(storage,inspect),raw=restarted.retained();assert.deepEqual(restarted.restore(raw),v);assert.throws(()=>restarted.enable(v));restarted.discard(raw);assert.equal(restarted.retained(),null);});
test('observed foreign change stops capture without overwriting retained bytes',()=>{const {map,store}=fixture();store.enable(checkpoint());map.set(SCRATCH_RECOVERY_KEY,'foreign');assert.throws(()=>store.save(checkpoint()),/changed elsewhere/);assert.equal(store.enabled(),false);assert.equal(store.retained(),'foreign');assert.throws(()=>store.discard('old'));assert.throws(()=>store.restore('foreign'));});
test('invalid schema, project alignment, sparse input, and unsupported fields fail closed',()=>{const v=checkpoint();for(const bad of [{...v,token:'secret'},{...v,projects:[null]},{...v,projects:[{...v.projects[0],active:3},null]},{...v,projects:[{...v.projects[0],documents:Array(2)},null]},{...v,projects:[{...v.projects[0],recording:{}},null]}])assert.throws(()=>validateScratchCheckpoint(bad,inspect));assert.throws(()=>validateScratchCheckpoint({...v,workspace:'bad'},inspect));});
test('oversize and storage failures preserve prior checkpoint and disable capture',()=>{const {store,storage}=fixture();const v=checkpoint();store.enable(v);const before=store.retained();v.projects[0].documents[0].text='x'.repeat(1000001);assert.throws(()=>store.save(v));assert.equal(store.enabled(),false);assert.equal(store.retained(),before);store.discard(before);const denied=createScratchRecovery({...storage,setItem(){throw Error('quota');}},inspect);assert.throws(()=>denied.enable(checkpoint()),/quota/);assert.equal(denied.enabled(),false);assert.equal(denied.retained(),null);});

test('scratch recovery verifies write and removal read-back before reporting success',()=>{
 const {map,storage}=fixture(),v=checkpoint();let writeMode='ignore',removeMode='ignore';
 const adapted={...storage,setItem(k,value){if(writeMode==='normal')storage.setItem(k,value);else if(writeMode==='foreign')map.set(k,'foreign');},removeItem(k){if(removeMode==='normal')storage.removeItem(k);}};
 const r=createScratchRecovery(adapted,inspect);
 assert.throws(()=>r.enable(v),/write could not be confirmed/);assert.equal(r.enabled(),false);assert.equal(r.retained(),null);
 writeMode='normal';r.enable(v);const before=r.retained();v.projects[0].notes='changed';writeMode='ignore';assert.throws(()=>r.save(v),/write could not be confirmed/);assert.equal(r.enabled(),false);assert.equal(r.retained(),before);
 assert.throws(()=>r.discard(before),/removal could not be confirmed/);assert.equal(r.retained(),before);
 removeMode='normal';r.discard(before);assert.equal(r.retained(),null);
 writeMode='foreign';assert.throws(()=>r.enable(v),/write could not be confirmed/);assert.equal(r.enabled(),false);assert.equal(r.retained(),'foreign');
});
