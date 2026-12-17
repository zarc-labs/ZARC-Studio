// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createProject,serializeProject} from '../lab/project.mjs';
import {openProjectStore,openCollaborationMetadataStore} from '../services/storage.mjs';
import {newCollaborationMetadata,serializeCollaborationMetadata,appendCollaborationEvent,collaborationState} from '../services/collaboration-metadata.mjs';
import {createCollaborationService} from '../services/collaboration.mjs';

const members=[
 {subject:'admin',role:'administrator',team:'engineering'},
 {subject:'author',role:'contributor',team:'engineering'},
 {subject:'reviewer',role:'reviewer',team:'verification'},
 {subject:'reader',role:'viewer',team:null}
];
const req=(operationId,expectedSequence,type,payload)=>({operationId,expectedSequence,type,payload});
const membership={subject:'author',role:null,team:null};
const auth=token=>members.find(m=>m.subject===token)?.subject??null;
const seed=(id,initial=members)=>serializeCollaborationMetadata(newCollaborationMetadata(id,initial));
test('event log rejects stale, forged, unauthorized and inconsistent operations',()=>{
 const m=newCollaborationMetadata('alpha',members);
 const target={kind:'requirement',id:'REQ-01',revision:'a'.repeat(64)};
 const request={...req('comment1',0,'comment',{target,text:'Comment'}),actor:'author',at:10};
 const a=appendCollaborationEvent(m,request);
 assert.equal(a.event.actor,'author');
 assert.equal(a.metadata.events.length,1);
 assert.equal(appendCollaborationEvent(a.metadata,request).repeated,true);
 assert.throws(()=>appendCollaborationEvent(a.metadata,{...request,payload:{target,text:'Changed'}}),{code:'CONFLICT'});
 assert.throws(()=>appendCollaborationEvent(a.metadata,{...request,operationId:'new'}),{code:'CONFLICT'});
 assert.throws(()=>appendCollaborationEvent(m,{...request,actor:'reader'}),{code:'ACCESS_DENIED'});
 assert.throws(()=>appendCollaborationEvent(m,{...request,actor:'unknown'}),{code:'ACCESS_DENIED'});
 assert.throws(()=>collaborationState({...a.metadata,events:[{...a.event,sequence:2}]}));
 assert.equal(collaborationState(a.metadata).comments[0].text,'Comment');
});
test('durable collaboration workflows, role changes, presence, restart and isolation',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-workflow-'));
 let project,meta,other,otherMeta;
 try {
  const a=join(root,'a'),b=join(root,'b');await mkdir(a);await mkdir(b);
  project=await openProjectStore(a);meta=await openCollaborationMetadataStore(a);
  other=await openProjectStore(b);otherMeta=await openCollaborationMetadataStore(b);
  const initial=await project.save(serializeProject(createProject({name:'Alpha',kind:'EV',architecture:'zonal'})),null);
  await other.save(serializeProject(createProject({name:'Beta',kind:'EV',architecture:'zonal'})),null);
  await meta.save(seed('alpha'),null);
  await otherMeta.save(seed('beta',[{subject:'reviewer',role:'administrator',team:null}]),null);
  let time=100;
  const service=()=>createCollaborationService({enabled:true,authenticate:auth,now:()=>time,projects:[
    {id:'alpha',store:project,metadataStore:meta,members},
    {id:'beta',store:other,metadataStore:otherMeta,members:[{subject:'reviewer',role:'administrator'}]}
  ]});
  let s=service();
  const target={kind:'component',id:'ECU-1',revision:initial.sha256};
  const event=(actor,request)=>s.event(actor,'alpha',request);
  assert.equal((await s.workflow('author','alpha')).sequence,0);
  await assert.rejects(s.workflow('author','beta'),{code:'ACCESS_DENIED'});
  await assert.rejects(event('author',req('bad',0,'comment',{target:{...target,revision:'b'.repeat(64)},text:'Stale'})),{code:'CONFLICT'});
  await assert.rejects(event('reader',req('bad',0,'comment',{target,text:'Denied'})),{code:'ACCESS_DENIED'});
  const c=req('c1',0,'comment',{target,text:'Inspect allocation'});
  const pair=await Promise.allSettled([event('author',c),event('reviewer',req('c2',0,'comment',{target,text:'Review'}))]);
  assert.equal(pair[0].status,'fulfilled');assert.equal(pair[1].reason.code,'CONFLICT');
  assert.equal((await event('author',c)).repeated,true);
  await event('author',req('p',1,'propose',{proposalId:'P1',target,summary:'Change allocation',proposedText:'Candidate only'}));
  await event('author',req('r',2,'request-review',{proposalId:'P1',reviewer:'reviewer'}));
  await assert.rejects(event('admin',req('wrong',3,'review',{proposalId:'P1',decision:'APPROVED',reason:'Wrong reviewer'})));
  await event('reviewer',req('d',3,'review',{proposalId:'P1',decision:'APPROVED',reason:'Engineering assessment'}));
  await event('author',req('t',4,'assign',{taskId:'T1',assignee:'reviewer',target,summary:'Verify'}));
  await event('reviewer',req('ts',5,'task-state',{taskId:'T1',state:'DONE'}));
  await event('author',req('sn',6,'snapshot',{snapshotId:'S1',revision:initial.sha256,label:'Baseline reference'}));
  assert.equal((await s.presence('author','alpha',target)).presence.length,1);
  assert.equal((await s.presence('reviewer','alpha')).presence[0].subject,'author');
  time+=30001;assert.equal((await s.presence('reviewer','alpha')).presence.length,0);
  await event('admin',req('revoke',7,'membership',membership));
  await assert.rejects(s.read('author','alpha'),{code:'ACCESS_DENIED'});
  await assert.rejects(s.commit('author','alpha',{expectedSha256:initial.sha256,text:'{}'}),{code:'ACCESS_DENIED'});
  await meta.close();meta=await openCollaborationMetadataStore(a);
  s=service();
  await assert.rejects(s.workflow('author','alpha'),{code:'ACCESS_DENIED'});
  const state=await s.workflow('admin','alpha');
  assert.equal(state.sequence,8);assert.equal(state.proposals[0].state,'APPROVED');
  assert.match(state.proposals[0].review.scope,/NOT SAFETY CERTIFICATION/);
  assert.equal(state.tasks[0].state,'DONE');assert.equal(state.snapshots[0].revision,initial.sha256);
  assert.equal(state.snapshots[0].projectText,serializeProject(initial.project));
  await assert.rejects(s.exportProject('admin','alpha',false),{code:'INVALID_INPUT'});
  assert.equal((await s.exportProject('admin','alpha',true)).sha256,initial.sha256);
  await assert.rejects(s.commit('admin','alpha',{expectedSha256:initial.sha256,text:'{}'}),{code:'INVALID_INPUT'});
  const text=serializeProject(createProject({name:'New Alpha',kind:'EV',architecture:'zonal'}));
  const request={operationId:'commit1',expectedSequence:8,expectedSha256:initial.sha256,text};
  const committed=await s.commitAudited('admin','alpha',request);
  assert.equal(committed.receipt.state,'COMMITTED');assert.equal(committed.sequence,10);
  assert.equal((await s.commitAudited('admin','alpha',request)).repeated,true);
  assert.equal((await project.read()).project.name,'New Alpha');
  assert.equal((await s.workflow('admin','alpha')).commits.length,1);
  await assert.rejects(s.event('admin','alpha',req('sys:fake',10,'commit-result',{operationId:'commit1',state:'COMMITTED'})),{code:'INVALID_INPUT'});
  assert.equal((await s.workflow('reviewer','beta')).sequence,0);
 }finally{
  for(const store of [meta,otherMeta,project,other])await store?.close().catch(()=>{});
  await rm(root,{recursive:true,force:true});
 }
});

test('journal reconciles lost response after project save without duplicate commit',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-collaboration-journal-'));
 let project,meta;
 try{
  project=await openProjectStore(root);meta=await openCollaborationMetadataStore(root);
  const base=await project.save(serializeProject(createProject({name:'Before',kind:'EV',architecture:'zonal'})),null);
  await meta.save(seed('alpha'),null);
  let failResult=true;
  const interrupted={read:()=>meta.read(),async save(text,expected){
   if(failResult&&JSON.parse(text).events.at(-1)?.type==='commit-result'){failResult=false;throw Error('Simulated result persistence interruption');}
   return meta.save(text,expected);
  }};
  const make=metadataStore=>createCollaborationService({enabled:true,authenticate:auth,now:()=>100,projects:[
   {id:'alpha',store:project,metadataStore,members}
  ]});
  let s=make(interrupted);
  const request={operationId:'lost',expectedSequence:0,expectedSha256:base.sha256,
   text:serializeProject(createProject({name:'After',kind:'EV',architecture:'zonal'}))};
  await assert.rejects(s.commitAudited('author','alpha',request),/Simulated/);
  assert.equal((await project.read()).project.name,'After');
  assert.equal(collaborationState((await meta.read()).metadata).pending.operationId,'lost');
  await meta.close();meta=await openCollaborationMetadataStore(root);s=make(meta);
  const receipt=await s.commitAudited('author','alpha',request);
  assert.equal(receipt.repeated,true);assert.equal(receipt.receipt.state,'COMMITTED');assert.equal(receipt.sequence,2);
  assert.equal((await s.workflow('admin','alpha')).pending,null);
  assert.equal((await s.workflow('admin','alpha')).commits.length,1);
  await assert.rejects(s.commitAudited('author','alpha',{...request,text:serializeProject(createProject({name:'Different',kind:'EV',architecture:'zonal'}))}),{code:'CONFLICT'});
 }finally{await meta?.close().catch(()=>{});await project?.close().catch(()=>{});await rm(root,{recursive:true,force:true});}
});
