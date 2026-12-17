// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {newCollaborationMetadata,appendCollaborationEvent,collaborationState,anchorCollaborationMetadata,assertCollaborationRevision,parseCollaborationMetadata} from '../services/collaboration-metadata.mjs';
import {createCollaborationService} from '../services/collaboration.mjs';

const members=[
 {subject:'admin',role:'administrator',team:null},
 {subject:'author',role:'contributor',team:'engineering'},
 {subject:'reviewer',role:'reviewer',team:'verification'}
];
const hash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const project=name=>JSON.stringify({name});
const revision=name=>hash(project(name));
const request=(operationId,expectedSequence,type,payload)=>({operationId,expectedSequence,type,payload});
function fixtureStore(initial,key) {
 let text=initial;
 return {
  async read(){return {state:'VALID',sha256:hash(text),[key]:JSON.parse(text)};},
  async preview(next){const canonical=JSON.stringify(JSON.parse(next));return {text:canonical,sha256:hash(canonical)};},
  async save(next,expected){
   assert.equal(expected,hash(text));
   text=JSON.stringify(JSON.parse(next));
   return this.read();
  },
  replaceForTest(next){text=next;}
 };
}
function fixture(initial='Alpha') {
 const store=fixtureStore(project(initial),'project');
 const metadataStore=fixtureStore(JSON.stringify(newCollaborationMetadata('alpha',members,revision(initial))),'metadata');
 const service=createCollaborationService({enabled:true,authenticate:subject=>subject,now:()=>100,
  projects:[{id:'alpha',store,metadataStore,members}]});
 return {service,store,metadataStore};
}
test('legacy anchoring preserves historical events and rejects inconsistent revision histories',()=>{
 const a=revision('Alpha'),b=revision('Beta'),c=revision('Other');
 let metadata=newCollaborationMetadata('alpha',members);
 const append=(actor,operationId,type,payload)=>{
  metadata=appendCollaborationEvent(metadata,{actor,at:1,...request(operationId,metadata.events.length,type,payload)}).metadata;
 };
 append('author','comment','comment',{target:{kind:'project',id:'alpha',revision:a},text:'Original'});
 append('author','commit','commit-intent',{previousSha256:a,targetSha256:b});
 assert.throws(()=>assertCollaborationRevision(metadata,a),{code:'PROJECT_UNAVAILABLE'});
 assert.equal(assertCollaborationRevision(metadata,b,{allowPending:true}).headRevision,a);
 assert.throws(()=>assertCollaborationRevision(metadata,c,{allowPending:true}),{code:'PROJECT_UNAVAILABLE'});
 assert.throws(()=>anchorCollaborationMetadata(metadata,a,b));
 append('author','sys:result:3','commit-result',{operationId:'commit',state:'COMMITTED'});
 assert.throws(()=>anchorCollaborationMetadata(metadata,c,b));
 assert.throws(()=>anchorCollaborationMetadata(metadata,a,c),{code:'CONFLICT'});
 const anchored=anchorCollaborationMetadata(metadata,a,b);
 assert.deepEqual(anchored.events,metadata.events);
 assert.equal(anchored.version,2);
 assert.equal(collaborationState(anchored).headRevision,b);
 assert.equal(assertCollaborationRevision(anchored,b,{requireAnchor:true}).revisionBinding,'ANCHORED');
 assert.throws(()=>assertCollaborationRevision(metadata,b,{requireAnchor:true}),{code:'PROJECT_UNAVAILABLE'});
 assert.throws(()=>assertCollaborationRevision(anchored,c),{code:'PROJECT_UNAVAILABLE'});
 const broken=structuredClone(anchored);
 broken.events[1].payload.previousSha256=c;
 assert.throws(()=>parseCollaborationMetadata(JSON.stringify(broken)));
});
test('stale reviews require explicit revision and workspace reads have a single authorized revision',async()=>{
 const {service:s}=fixture(),a=revision('Alpha'),b=revision('Beta');
 const send=(actor,op,seq,type,payload)=>s.event(actor,'alpha',request(op,seq,type,payload));
 const target={kind:'component',id:'ECU-1',revision:a};
 await send('author','p',0,'propose',{proposalId:'P1',target,summary:'Candidate',proposedText:'Change'});
 await send('author','r',1,'request-review',{proposalId:'P1',reviewer:'reviewer'});
 const commit=await s.commitAudited('admin','alpha',{operationId:'commit',expectedSequence:2,expectedSha256:a,text:project('Beta')});
 assert.equal(commit.receipt.targetSha256,b);
 const read=await s.workspace('reviewer','alpha');
 assert.equal(read.snapshot.sha256,b);
 assert.equal(read.workflow.currentRevision,b);
 assert.equal(read.workflow.headRevision,b);
 assert.equal(read.workflow.sequence,4);
 assert.equal(read.workflow.proposals[0].revisionStatus,'HISTORICAL');
 await assert.rejects(send('reviewer','stale',4,'review',{proposalId:'P1',decision:'APPROVED',reason:'Old review'}),{code:'CONFLICT'});
 await send('author','revise',4,'revise-proposal',{proposalId:'P1',target:{...target,revision:b},summary:'Revised',proposedText:'New change'});
 await send('author','request-again',5,'request-review',{proposalId:'P1',reviewer:'reviewer'});
 await send('reviewer','decision',6,'review',{proposalId:'P1',decision:'APPROVED',reason:'Current review'});
 const current=await s.workspace('author','alpha');
 assert.equal(current.workflow.proposals[0].revisionStatus,'CURRENT');
 assert.equal(current.workflow.proposals[0].state,'APPROVED');
 assert.equal(current.workflow.proposals[0].review.reviewer,'reviewer');
 await assert.rejects(s.workspace('unknown','alpha'),{code:'ACCESS_DENIED'});
 await assert.rejects(s.workspace('author','other'),{code:'ACCESS_DENIED'});
});
test('unexpected external revision is refused before reads, workflow events and commits',async()=>{
 const {service:s,store,metadataStore}=fixture(),a=revision('Alpha');
 store.replaceForTest(project('Unexpected'));
 await assert.rejects(s.workspace('admin','alpha'),{code:'PROJECT_UNAVAILABLE'});
 await assert.rejects(s.read('author','alpha'),{code:'PROJECT_UNAVAILABLE'});
 await assert.rejects(s.event('admin','alpha',request('team',0,'team',{teamId:'team',label:'Team'})),{code:'PROJECT_UNAVAILABLE'});
 await assert.rejects(s.commitAudited('admin','alpha',{operationId:'commit',expectedSequence:0,expectedSha256:revision('Unexpected'),text:project('Change')}),{code:'PROJECT_UNAVAILABLE'});
 assert.equal((await metadataStore.read()).metadata.events.length,0);
 assert.equal((await store.read()).project.name,'Unexpected');
 store.replaceForTest(project('Alpha'));
 assert.equal((await s.workspace('admin','alpha')).snapshot.sha256,a);
});
