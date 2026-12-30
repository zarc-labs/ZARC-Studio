// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {NativeMultiTargetCampaign} from '../runtime/native-multitarget.mjs';
const commit='a'.repeat(40),studio='b'.repeat(40),digest='c'.repeat(64);
const targets=()=>['native-service','qemu-zephyr-native'].map((profile,i)=>({id:'ecu-'+i,config:{profile,commit}}));
const completed=profile=>({schema:'zarc-studio.runtime-session/1',state:'COMPLETED',acceptance:'NOT RUN',
 profile,source_revision:commit,studio_revision:studio,provider_sha256:digest,origin:'fresh-native-fixture',observations:{frames:[{sequence:1}]}});
const factory=config=>({start:async()=>completed(config.profile),cancel:()=>true});
test('coordinates fixed sessions and retains separate provenance',async()=>{
 const campaign=new NativeMultiTargetCampaign(targets(),{createSession:factory}),events=[];
 campaign.subscribe(s=>events.push(s.state));
 const result=await campaign.start();
 assert.equal(result.state,'COMPLETED');assert.equal(result.clock,'UNSYNCHRONIZED');
 assert.equal(result.targets[1].sourceRevision,commit);assert.equal(result.targets[1].providerSha256,digest);
 assert.ok(events.includes('RUNNING'));assert.equal(events.at(-1),'COMPLETED');
 result.targets[0].observations.frames[0].sequence=9;
 assert.equal(campaign.observe().targets[0].observations.frames[0].sequence,1);
 await assert.rejects(()=>campaign.start());assert.equal(campaign.cancel(),false);
});
test('rejects duplicate identities and replay profiles',()=>{
 const t=targets();t[1].id=t[0].id;
 assert.throws(()=>new NativeMultiTargetCampaign(t,{createSession:factory}));
 t[1].id='other';t[1].config.profile='renode-capture';
 assert.throws(()=>new NativeMultiTargetCampaign(t,{createSession:factory}));
});
test('refuses mismatched completion and mixed Studio revisions',async()=>{
 for(const mutation of [{source_revision:'d'.repeat(40)},{studio_revision:'d'.repeat(40)},{provider_sha256:'invalid'}]){
  const campaign=new NativeMultiTargetCampaign(targets(),{createSession:config=>({start:async()=>({
   ...completed(config.profile),...(config.profile==='qemu-zephyr-native'?mutation:{})}),cancel:()=>false})});
  assert.equal((await campaign.start()).state,'FAILED');
 }
});
test('propagates failure and cancellation without fabricating observations',async()=>{
 let finish;let cancelled=0;
 const campaign=new NativeMultiTargetCampaign(targets(),{createSession:config=>({
  start:()=>new Promise(resolve=>{const previous=finish;finish=()=>{previous?.();resolve({state:'CANCELLED'});};}),
  cancel:()=>{cancelled++;return true;}
 })});
 const run=campaign.start();assert.equal(campaign.cancel(),true);finish();
 const result=await run;assert.equal(cancelled,2);assert.equal(result.state,'CANCELLED');
 assert.ok(result.targets.every(t=>!Object.hasOwn(t,'observations')));
});
test('a session error does not discard other results',async()=>{
 const campaign=new NativeMultiTargetCampaign(targets(),{createSession:config=>({
  start:async()=>{if(config.profile==='native-service')throw Error('test');return completed(config.profile);},cancel:()=>false
 })});
 const result=await campaign.start();assert.equal(result.state,'FAILED');
 assert.equal(result.targets[1].state,'COMPLETED');
});
