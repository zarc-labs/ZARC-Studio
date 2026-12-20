// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Optional trusted-service collaboration boundary. Not a network endpoint. */
import {appendCollaborationEvent,collaborationState,serializeCollaborationMetadata,assertCollaborationRevision} from './collaboration-metadata.mjs';
import {assertEntityBinding,validArtifactTarget,artifactTargetCurrent,entityId} from './collaboration-artifacts.mjs';
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const SHA = /^[a-f0-9]{64}$/;
const roles = new Set(['viewer', 'contributor', 'reviewer', 'administrator']);
const writers = new Set(['contributor', 'administrator']);
const validId = value => typeof value === 'string' && ID.test(value);
const validSha = value => typeof value === 'string' && SHA.test(value);
const fail = (code, message) => { throw Object.assign(new Error(message), {code}); };
const deny = () => fail('ACCESS_DENIED', 'Project access denied');
const copy = value => structuredClone(value);

export function createCollaborationService({enabled = false, authenticate, projects = [], now = Date.now, enforceEntityBindings = false} = {}) {
  if (enabled === false) return null;
  if (enabled !== true || typeof authenticate !== 'function' || !Array.isArray(projects) || typeof now !== 'function' || typeof enforceEntityBindings !== 'boolean')
    throw Error('Explicit collaboration configuration required');
  const registry = new Map(), stores = new Set(), metadataStores = new Set();
  for (const {id, store, members, metadataStore = null} of projects) {
    if (!validId(id) || registry.has(id) || stores.has(store) ||
        typeof store?.read !== 'function' || typeof store?.save !== 'function' ||
        !Array.isArray(members)) throw Error('Invalid collaboration project configuration');
    const membership = new Map();
    for (const {subject, role} of members) {
      if (!validId(subject) || !roles.has(role) || membership.has(subject))
        throw Error('Invalid collaboration membership');
      membership.set(subject, role);
    }
    if (![...membership.values()].includes('administrator')) throw Error('Project administrator required');
    if (metadataStore && (metadataStores.has(metadataStore) || typeof metadataStore.read !== 'function' ||
        typeof metadataStore.save !== 'function')) throw Error('Invalid collaboration metadata store');
    if (metadataStore) metadataStores.add(metadataStore);
    stores.add(store);
    registry.set(id, {id,store,membership,metadataStore,presence:new Map(),pendingOperations:0,tail:Promise.resolve()});
  }

  // Every operation reauthenticates and resolves membership inside the same
  // project queue as revocation and saves. No client-supplied actor or role.
  function run(credential, id, allowed, operation) {
    const project = registry.get(id);
    if (!project) return Promise.reject(Object.assign(new Error('Project access denied'), {code:'ACCESS_DENIED'}));
    if(project.pendingOperations>=64) return Promise.reject(Object.assign(new Error('Project queue is full'),{code:'BUSY'}));
    project.pendingOperations++;
    const result = project.tail.then(async () => {
      let subject;
      try { subject = await authenticate(credential); } catch { deny(); }
      if (!validId(subject)) deny();
      let metadata = project.metadataStore ? await readMetadata(project) : null;
      const role = metadata ? collaborationState(metadata.metadata).members.find(m=>m.subject===subject)?.role
        : project.membership.get(subject);
      if (!role || (allowed && !allowed.has(role))) deny();
      if (metadata) {
        metadata=await reconcile(project,metadata);
        assertCollaborationRevision(metadata.metadata,(await current(project)).sha256);
      }
      return operation(project, subject, metadata);
    });
    const settled=result.finally(()=>{project.pendingOperations--;});
    project.tail=settled.catch(()=>{});
    return settled;
  }

  async function readMetadata(project) {
    if (!project.metadataStore) fail('PROJECT_UNAVAILABLE','Durable collaboration metadata not configured');
    const record = await project.metadataStore.read();
    if (record?.state !== 'VALID' || !validSha(record.sha256) || record.metadata?.projectId !== project.id)
      fail('PROJECT_UNAVAILABLE','Explicitly provisioned metadata unavailable');
    return record;
  }
  async function append(project, subject, record, request) {
    if (!record) fail('PROJECT_UNAVAILABLE','Durable collaboration metadata not configured');
    const result = appendCollaborationEvent(record.metadata,{...request,actor:subject,at:now()});
    if (!result.repeated) await project.metadataStore.save(serializeCollaborationMetadata(result.metadata),record.sha256);
    return {event:result.event,repeated:result.repeated,sequence:result.metadata.events.length};
  }

  // A journal intent precedes each durable-mode save. Following interruption,
  // the existing store digest determines the outcome; unexpected revisions block
  // all collaboration until operator inspection. No stale data is overwritten.
  async function reconcile(project,record) {
    const state=collaborationState(record.metadata), p=state.pending;
    if(!p) return record;
    const actual=(await current(project)).sha256;
    let outcome;
    if(actual===p.targetSha256) outcome='COMMITTED';
    else if(actual===p.previousSha256) outcome='NOT_COMMITTED';
    else fail('PROJECT_UNAVAILABLE','Interrupted commit requires operator reconciliation');
    await append(project,p.actor,record,{operationId:'sys:result:'+(state.sequence+1),
      expectedSequence:state.sequence,type:'commit-result',payload:{operationId:p.operationId,state:outcome}});
    return readMetadata(project);
  }

  async function current(project) {
    const result = await project.store.read();
    if (result?.state !== 'VALID' || !validSha(result.sha256) || !result.project)
      fail('PROJECT_UNAVAILABLE', 'Shared project requires a valid stored revision');
    return {sha256:result.sha256, project:copy(result.project)};
  }

  function bindingContext(project,snapshot,record) {
    return {projectId:project.id,project:snapshot.project,revision:snapshot.sha256,
      artifacts:new Map(collaborationState(record.metadata).artifacts.map(a=>[a.artifactId,a]))};
  }
  function projectedWorkflow(subject,record,snapshot,project) {
    const revision=snapshot.sha256;
    if (!record) fail('PROJECT_UNAVAILABLE','Durable collaboration metadata not configured');
    assertCollaborationRevision(record.metadata,revision);
    const state=collaborationState(record.metadata);
    const context=bindingContext(project,snapshot,record);
    const annotate=item=>{
      let bindingStatus='UNVERIFIED',revisionStatus=item.target.revision===revision?'CURRENT':'HISTORICAL';
      if(validArtifactTarget(item.target)){
        bindingStatus='VERSION_BOUND';
        if(!artifactTargetCurrent(item.target,context.artifacts,revision))revisionStatus='HISTORICAL';
      }else if(enforceEntityBindings&&revisionStatus==='CURRENT'){
        try{assertEntityBinding(item.target,context);bindingStatus='CURRENT_ENTITY';}
        catch{bindingStatus='UNRESOLVED';}
      }
      return {...item,bindingStatus,revisionStatus};
    };
    return {subject,...state,currentRevision:revision,comments:state.comments.map(annotate),
      proposals:state.proposals.map(annotate),tasks:state.tasks.map(annotate)};
  }

  return Object.freeze({
    workspace: (credential,id) => run(credential,id,null,async(project,subject,record)=>{
      if(!record)fail('PROJECT_UNAVAILABLE','Durable collaboration metadata not configured');
      const snapshot=await current(project);
      return {snapshot,workflow:projectedWorkflow(subject,record,snapshot,project)};
    }),
    workflow: (credential,id) => run(credential,id,null,async (project,subject,record) => {
      if (!record) fail('PROJECT_UNAVAILABLE','Durable collaboration metadata not configured');
      return projectedWorkflow(subject,record,await current(project),project);
    }),
    event: (credential,id,request) => run(credential,id,null,async (project,subject,record) => {
      if (!request || typeof request !== 'object' || Object.keys(request).length!==4 ||
          !['operationId','expectedSequence','type','payload'].every(k=>Object.hasOwn(request,k)))
        fail('INVALID_INPUT','Closed workflow event required');
      if (!record) fail('PROJECT_UNAVAILABLE','Durable collaboration metadata not configured');
      if(!['membership','team','comment','propose','revise-proposal','request-review','review','assign','task-state','snapshot','artifact-publish','asset-registry-merge'].includes(request.type) ||
         !validId(request.operationId) || request.operationId.startsWith('sys:'))
        fail('INVALID_INPUT','Unknown or reserved workflow event');
      const prior=record.metadata.events.find(e=>e.actor===subject&&e.id===request.operationId);
      if (!prior && ['comment','propose','revise-proposal','assign','snapshot'].includes(request.type)) {
        const revision=request.type==='snapshot'?request.payload?.revision:request.payload?.target?.revision;
        if ((await current(project)).sha256!==revision) fail('CONFLICT','Target revision is stale');
      }
      if(!prior&&request.type==='asset-registry-merge'&&request.payload?.revision!==(await current(project)).sha256)fail('CONFLICT','Registry merge requires current project revision');
      if(!prior&&enforceEntityBindings&&['comment','propose','revise-proposal','assign'].includes(request.type))
        assertEntityBinding(request.payload?.target,bindingContext(project,await current(project),record));
      if(!prior && ['request-review','review'].includes(request.type)) {
        const proposal=collaborationState(record.metadata).proposals.find(p=>p.proposalId===request.payload?.proposalId);
        if(!proposal) fail('INVALID_INPUT','Known proposal required');
        const snapshot=await current(project);
        if(proposal.target.revision!==snapshot.sha256)
          fail('CONFLICT','Proposal is historical; revise against the current project before requesting or recording review');
        if(enforceEntityBindings)assertEntityBinding(proposal.target,bindingContext(project,snapshot,record));
      }
      if(request.type==='snapshot') {
        const p=request.payload;
        if(!p||Object.keys(p).length!==3||!['snapshotId','revision','label'].every(k=>Object.hasOwn(p,k)))
          fail('INVALID_INPUT','Explicit snapshot request required');
        let projectText;
        if(prior?.type==='snapshot') projectText=prior.payload.projectText;
        else {
          if(typeof project.store.preview!=='function') fail('PROJECT_UNAVAILABLE','Snapshot store unavailable');
          const snapshot=await current(project);
          const preview=await project.store.preview(JSON.stringify(snapshot.project));
          if(preview.sha256!==snapshot.sha256||snapshot.sha256!==p.revision) fail('CONFLICT','Snapshot revision changed');
          projectText=preview.text;
        }
        request={...request,payload:{snapshotId:p.snapshotId,revision:p.revision,label:p.label,projectText}};
      }
      const result=await append(project,subject,record,request);
      if (request.type==='membership' && request.payload?.role===null) project.presence.delete(request.payload.subject);
      return result;
    }),
    presence: (credential,id,selection) => run(credential,id,null,async (project,subject,record) => {
      if (!record) fail('PROJECT_UNAVAILABLE','Durable collaboration metadata not configured');
      const time=now(), snapshot=await current(project), revision=snapshot.sha256;
      const context=bindingContext(project,snapshot,record);
      const active=new Set(collaborationState(record.metadata).members.map(m=>m.subject));
      for (const [user,p] of project.presence) {
        let valid=p.expiresAt>time&&active.has(user)&&p.revision===revision;
        if(valid&&enforceEntityBindings){const {expiresAt,...selection}=p;try{assertEntityBinding(selection,context);}catch{valid=false;}}
        if(!valid)project.presence.delete(user);
      }
      if(selection===null) project.presence.delete(subject);
      else if(selection!==undefined) {
        if (!selection || (!validArtifactTarget(selection)&&(Object.keys(selection).length!==3 || !['kind','id','revision'].every(k=>Object.hasOwn(selection,k)))) ||
          !['project','component','requirement','source'].includes(selection.kind) || !entityId(selection.kind,selection.id) || selection.revision!==revision)
          fail('INVALID_INPUT','Current revision selection required');
        if(enforceEntityBindings)assertEntityBinding(selection,context);
        project.presence.set(subject,{...copy(selection),expiresAt:time+30000});
      }
      return {presence:[...project.presence].map(([subject,value])=>({subject,...copy(value)}))};
    }),
    exportProject: (credential,id,confirm) => run(credential,id,null,async(project,subject,record)=>{
      if(confirm!==true) fail('INVALID_INPUT','Explicit project export consent required');
      if(!record||typeof project.store.preview!=='function') fail('PROJECT_UNAVAILABLE','Portable collaboration export unavailable');
      const currentProject=await current(project), preview=await project.store.preview(JSON.stringify(currentProject.project));
      if(preview.sha256!==currentProject.sha256) fail('CONFLICT','Project revision changed');
      return {schema:'zarc.studio-collaboration-export/1',projectId:id,exportedBy:subject,
        sha256:preview.sha256,projectText:preview.text,metadata:copy(record.metadata)};
    }),
    commitAudited: (credential,id,request) => run(credential,id,writers,async (project,subject,record) => {
      if(!record || typeof project.store.preview!=='function') fail('PROJECT_UNAVAILABLE','Audited store unavailable');
      if(!request || Object.keys(request).length!==4 ||
        !['operationId','expectedSequence','expectedSha256','text'].every(k=>Object.hasOwn(request,k)) ||
        !validId(request.operationId) || request.operationId.startsWith('sys:') ||
        !validSha(request.expectedSha256) || typeof request.text!=='string' ||
        !Number.isSafeInteger(request.expectedSequence) || request.expectedSequence<0)
        fail('INVALID_INPUT','Explicit audited commit request required');
      const preview=await project.store.preview(request.text);
      if(!validSha(preview.sha256)) fail('PROJECT_UNAVAILABLE','Invalid store preview');
      const state=collaborationState(record.metadata);
      const prior=state.commits.find(c=>c.actor===subject&&c.operationId===request.operationId);
      if(prior) {
        if(prior.previousSha256!==request.expectedSha256||prior.targetSha256!==preview.sha256)
          fail('CONFLICT','Operation identity already used for a different revision');
        return {receipt:prior,repeated:true,sequence:state.sequence};
      }
      if(state.sequence!==request.expectedSequence || (await current(project)).sha256!==request.expectedSha256)
        fail('CONFLICT','Reload the project and metadata before explicitly resolving');
      await append(project,subject,record,{operationId:request.operationId,expectedSequence:state.sequence,
        type:'commit-intent',payload:{previousSha256:request.expectedSha256,targetSha256:preview.sha256}});
      const intent=await readMetadata(project);
      try { await project.store.save(preview.text,request.expectedSha256); }
      catch(error) {
        // Resolve only using the observed store revision, not an exception or an assumed success.
        // Reconcile is best-effort here: if it also throws, that exception must
        // not replace the original save error, or the client loses the
        // did-my-commit-land signal the original error carries.
        try { await reconcile(project,intent); } catch { /* the original error must survive */ }
        throw error;
      }
      const updated=collaborationState((await reconcile(project,intent)).metadata);
      return {receipt:updated.commits.find(c=>c.actor===subject&&c.operationId===request.operationId),
        repeated:false,sequence:updated.sequence};
    }),
    read: (credential, id) => run(credential, id, null, current),
    commit: (credential, id, {expectedSha256, text} = {}) =>
      run(credential, id, writers, async (project, subject, record) => {
        if(record) fail('INVALID_INPUT','Use audited commit for durable project');
        if (!validSha(expectedSha256) || typeof text !== 'string')
          fail('INVALID_INPUT', 'Explicit base revision and project text required');
        const before = await current(project);
        if (before.sha256 !== expectedSha256)
          fail('CONFLICT', 'Reload the project and explicitly resolve the conflict');
        let saved;
        try { saved = await project.store.save(text, expectedSha256); }
        catch (error) {
          if (error?.message?.startsWith('Stale project revision:'))
            fail('CONFLICT', 'Reload the project and explicitly resolve the conflict');
          throw error;
        }
        if (saved?.state !== 'VALID' || !validSha(saved.sha256) || !saved.project)
          fail('PROJECT_UNAVAILABLE', 'Store did not confirm a valid revision');
        // Attribution is a receipt only; it is not a durable audit record.
        return {subject, previousSha256:before.sha256, sha256:saved.sha256,
          changed:saved.changed === true, project:copy(saved.project), durability:saved.durability ?? null};
      }),
    revoke: (credential, id, subjectToRevoke) =>
      run(credential, id, new Set(['administrator']), async (project, subject, record) => {
        if (record) fail('INVALID_INPUT','Use versioned membership event for durable revocation');
        if (!validId(subjectToRevoke) || subjectToRevoke === subject)
          fail('INVALID_INPUT', 'Administrator cannot revoke their own membership');
        return {revoked:project.membership.delete(subjectToRevoke)};
      })
  });
}
