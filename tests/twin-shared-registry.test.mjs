// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createAssetRegistry,mergeAssetRegistries,REGISTRY_SCHEMA} from '../lab/twin-registry.mjs';
import {newCollaborationMetadata,appendCollaborationEvent,collaborationState,parseCollaborationMetadata,serializeCollaborationMetadata} from '../services/collaboration-metadata.mjs';
import {createCollaborationService} from '../services/collaboration.mjs';

const revision='a'.repeat(64),otherRevision='b'.repeat(64);
const members=[{subject:'alice',role:'administrator',team:null},{subject:'bob',role:'contributor',team:null},{subject:'viewer',role:'viewer',team:null}];
const first={assetId:'0c0bfeab-6846-4f4e-9ce5-f5e2e7310774',datasetId:'example:pcb',revision:'r1',nodeId:'part/R1',kind:'part',basis:'Explicit operator inventory'};
const other={...first,assetId:'d35319c9-311b-4bc8-8baa-21bc131f18ef',nodeId:'part/R2'};
const registry=(...bindings)=>({schema:REGISTRY_SCHEMA,bindings});
const request=(bindings,expectedSequence=0,operationId='op-1',pin=revision)=>({operationId,expectedSequence,type:'asset-registry-merge',payload:{revision:pin,registry:registry(...bindings)}});
const append=(m,req,actor='alice')=>appendCollaborationEvent(m,{...req,actor,at:1});

test('additive registry merge is deterministic, immutable and refuses conflicting identity and kind',()=>{
 const base=registry(first),result=mergeAssetRegistries(base,registry(first,other));
 assert.equal(result.added,1);assert.equal(result.repeated,1);assert.equal(result.registry.count(),2);
 assert.equal(base.bindings.length,1);assert.deepEqual(result.registry.document(),registry(first,other));
 assert.throws(()=>mergeAssetRegistries(base,registry({...first,assetId:other.assetId})));
 assert.throws(()=>mergeAssetRegistries(base,registry({...first,basis:'Changed basis'})));
 assert.throws(()=>mergeAssetRegistries(base,registry({...first,nodeId:'net/1',kind:'electrical-net'})));
});

test('shared registry ledger binds merges to authorized actor, anchored revision and explicit sequence',()=>{
 const initial=newCollaborationMetadata('alpha',members,revision);
 const a=append(initial,request([first]));
 assert.equal(a.event.actor,'alice');assert.equal(a.event.sequence,1);
 assert.deepEqual(collaborationState(initial).assetRegistry,registry());
 const restored=parseCollaborationMetadata(serializeCollaborationMetadata(a.metadata));
 assert.deepEqual(collaborationState(restored).assetRegistry,registry(first));
 const retry=append(restored,request([first]));
 assert.equal(retry.repeated,true);assert.equal(retry.metadata.events.length,1);
 assert.throws(()=>append(restored,request([other],0,'op-2')),{code:'CONFLICT'});
 assert.throws(()=>append(restored,request([other],1,'op-2',otherRevision)),{code:'INVALID_INPUT'});
 for(const actor of ['bob','viewer'])assert.throws(()=>append(restored,request([other],1,'op-2'),actor),{code:'ACCESS_DENIED'});
 assert.throws(()=>append(restored,request([{...first,assetId:other.assetId}],1,'op-2')),{code:'CONFLICT'});
 assert.deepEqual(collaborationState(restored).assetRegistry,registry(first));
 const b=append(restored,request([first,other],1,'op-2'));
 assert.deepEqual(collaborationState(b.metadata).assetRegistry,registry(first,other));
 assert.throws(()=>append(newCollaborationMetadata('alpha',members),request([first])),{code:'INVALID_INPUT'});
});

function fixture(id,projectMembers=members){
 let m=newCollaborationMetadata(id,projectMembers,revision),serial=0;
 const digest=()=>String(serial).padStart(64,'0');
 const metadataStore={
  async read(){return {state:'VALID',sha256:digest(),metadata:structuredClone(m)};},
  async save(text,expected){assert.equal(expected,digest());m=parseCollaborationMetadata(text);serial++;return this.read();}
 };
 const store={async read(){return {state:'VALID',sha256:revision,project:{name:id}};},async save(){throw Error('Not a configuration change');}};
 return {id,store,metadataStore,members:projectMembers};
}
test('authenticated project service enforces membership, serializes competing merges, and retains registry across service restart',async()=>{
 const a=fixture('alpha'),b=fixture('beta',[{subject:'carol',role:'administrator',team:null}]);
 const create=()=>createCollaborationService({enabled:true,authenticate:token=>token,projects:[a,b],now:()=>10});
 let service=create();
 await assert.rejects(service.event('bob','alpha',request([first])),{code:'ACCESS_DENIED'});
 await assert.rejects(service.event('alice','beta',request([first])),{code:'ACCESS_DENIED'});
 await assert.rejects(service.event('alice','alpha',request([first],0,'stale',otherRevision)),{code:'CONFLICT'});
 const results=await Promise.allSettled([service.event('alice','alpha',request([first],0,'one')),service.event('alice','alpha',request([other],0,'two'))]);
 assert.equal(results[0].status,'fulfilled');assert.equal(results[1].status,'rejected');assert.equal(results[1].reason.code,'CONFLICT');
 service=create();
 assert.deepEqual((await service.workflow('viewer','alpha')).assetRegistry,registry(first));
 assert.deepEqual((await service.workflow('carol','beta')).assetRegistry,registry());
 await service.event('alice','alpha',{operationId:'revoke-viewer',expectedSequence:1,type:'membership',payload:{subject:'viewer',role:null,team:null}});
 await assert.rejects(service.workflow('viewer','alpha'),{code:'ACCESS_DENIED'});
 const state=await service.workflow('alice','alpha');assert.equal(state.sequence,2);assert.equal(state.assetRegistry.bindings.length,1);
});
