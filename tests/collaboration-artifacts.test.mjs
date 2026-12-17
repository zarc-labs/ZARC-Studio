// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createProject,serializeProject} from '../lab/project.mjs';
import {newDraft,changeDraft,importDraftJSON,compareDraft} from '../requirements/draft-model.mjs';
import {openProjectStore,openCollaborationMetadataStore} from '../services/storage.mjs';
import {newCollaborationMetadata,serializeCollaborationMetadata,collaborationState} from '../services/collaboration-metadata.mjs';
import {createCollaborationService} from '../services/collaboration.mjs';

const members=[{subject:'admin',role:'administrator',team:null},{subject:'writer',role:'contributor',team:null},
 {subject:'reviewer',role:'reviewer',team:null},{subject:'viewer',role:'viewer',team:null}];
const draft=changeDraft(newDraft(),{type:'add',record:{id:'PRQ-001',kind:'software',statement:'Verify declared configuration',
 acceptance:'Recorded review',parent:null,links:[]}});
const request=(operationId,expectedSequence,type,payload)=>({operationId,expectedSequence,type,payload});
test('real shared engineering artifacts: identity, CAS, historical review, restart and export',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-shared-artifacts-'));
 let store,metadataStore;
 try{
  store=await openProjectStore(root);metadataStore=await openCollaborationMetadataStore(root);
  const project=createProject({name:'Alpha',kind:'EV',architecture:'zonal'});
  const oldId=project.ecus[0].id,newId='zone/front';
  project.ecus[0].id=newId;
  for(const service of project.services)if(service.ecu===oldId)service.ecu=newId;
  for(const link of project.links){if(link.from===oldId)link.from=newId;if(link.to===oldId)link.to=newId;}
  const initial=await store.save(serializeProject(project),null);
  const revision=initial.sha256;
  await metadataStore.save(serializeCollaborationMetadata(newCollaborationMetadata('alpha',members,revision)),null);
  const make=()=>createCollaborationService({enabled:true,authenticate:subject=>subject,now:()=>100,
   enforceEntityBindings:true,projects:[{id:'alpha',store,metadataStore,members}]});
  let s=make();
  const event=(actor,id,seq,type,payload)=>s.event(actor,'alpha',request(id,seq,type,payload));
  const read=()=>s.workspace('admin','alpha');
  const publish=(artifactId,kind,text,expectedSha256=null)=>({artifactId,kind,revision,expectedSha256,text});
  const requirement=publish('reqs','requirements',JSON.stringify(draft));
  await assert.rejects(event('viewer','bad',0,'artifact-publish',requirement),{code:'ACCESS_DENIED'});
  await assert.rejects(event('writer','invalid',0,'artifact-publish',publish('bad','requirements','{}')),{code:'INVALID_INPUT'});
  await assert.rejects(event('writer','component',0,'comment',{target:{kind:'component',id:'missing',revision},text:'Invalid'}),{code:'INVALID_INPUT'});
  await assert.rejects(event('writer','unbound',0,'comment',{target:{kind:'requirement',id:'PRQ-001',revision},text:'Unbound'}),{code:'INVALID_INPUT'});
  await event('writer','requirements',0,'artifact-publish',requirement);
  const source=publish('main.c','source','/* shared source text */');
  await event('writer','source',1,'artifact-publish',source);
  let state=(await read()).workflow;
  const req=state.artifacts.find(x=>x.artifactId==='reqs'),src=state.artifacts.find(x=>x.artifactId==='main.c');
  assert.deepEqual(req.requirementIds,['PRQ-001']);
  const target={kind:'requirement',id:'PRQ-001',revision,artifactId:'reqs',artifactSha256:req.sha256};
  const sourceTarget={kind:'source',id:'main.c',revision,artifactId:'main.c',artifactSha256:src.sha256};
  await assert.rejects(event('writer','missing',2,'comment',{target:{...target,id:'PRQ-002'},text:'Unknown requirement'}),{code:'INVALID_INPUT'});
  await event('writer','comment',2,'comment',{target,text:'Document discussion'});
  await event('writer','sourceComment',3,'comment',{target:sourceTarget,text:'Source annotation'});
  await event('writer','componentComment',4,'comment',{target:{kind:'component',id:initial.project.ecus[0].id,revision},text:'Component annotation'});
  assert.equal((await s.presence('writer','alpha',{kind:'component',id:newId,revision})).presence[0].id,newId);
  await s.presence('writer','alpha',null);
  await event('writer','proposal',5,'propose',{proposalId:'P1',target,summary:'Review requirement',proposedText:'Candidate'});
  await event('writer','request',6,'request-review',{proposalId:'P1',reviewer:'reviewer'});
  assert.equal((await s.presence('reviewer','alpha',target)).presence.length,1);
  const next=changeDraft(draft,{type:'edit',id:'PRQ-001',record:{...draft.records[0],statement:'Updated requirement'}});
  const replacement=publish('reqs','requirements',JSON.stringify(next),req.sha256);
  const concurrent=await Promise.allSettled([
   event('writer','replace',7,'artifact-publish',replacement),
   event('admin','other',7,'artifact-publish',publish('reqs','requirements',JSON.stringify(draft),req.sha256))
  ]);
  assert.equal(concurrent[0].status,'fulfilled');assert.equal(concurrent[1].reason.code,'CONFLICT');
  assert.equal((await event('writer','replace',7,'artifact-publish',replacement)).repeated,true);
  await assert.rejects(event('writer','stale',8,'artifact-publish',replacement),{code:'CONFLICT'});
  await assert.rejects(event('reviewer','staleReview',8,'review',{proposalId:'P1',decision:'APPROVED',reason:'Old document'}),{code:'CONFLICT'});
  state=(await read()).workflow;
  assert.equal(state.proposals[0].revisionStatus,'HISTORICAL');
  assert.equal(state.comments.find(x=>x.target.kind==='source').revisionStatus,'CURRENT');
  assert.equal((await s.presence('admin','alpha')).presence.length,0);
  const updated=state.artifacts.find(x=>x.artifactId==='reqs');
  assert.deepEqual(compareDraft(importDraftJSON(req.text),importDraftJSON(updated.text)).changed,['PRQ-001']);
  await event('writer','revision',8,'revise-proposal',{proposalId:'P1',target:{...target,artifactSha256:updated.sha256},summary:'Revised',proposedText:'Updated candidate'});
  await event('writer','reviewAgain',9,'request-review',{proposalId:'P1',reviewer:'reviewer'});
  await event('reviewer','decision',10,'review',{proposalId:'P1',decision:'APPROVED',reason:'Current artifact'});
  await metadataStore.close();metadataStore=await openCollaborationMetadataStore(root);s=make();
  assert.equal((await read()).workflow.proposals[0].state,'APPROVED');
  assert.equal((await read()).workflow.proposals[0].bindingStatus,'VERSION_BOUND');
  assert.equal((await read()).workflow.sequence,11);
  const exported=await s.exportProject('viewer','alpha',true);
  assert.equal(collaborationState(exported.metadata).artifacts.length,2);
  assert.equal(exported.metadata.events.filter(e=>e.type==='artifact-publish').length,3);
  await assert.rejects(s.workspace('writer','other'),{code:'ACCESS_DENIED'});
 }finally{
  await metadataStore?.close().catch(()=>{});await store?.close().catch(()=>{});
  await rm(root,{recursive:true,force:true});
 }
});
