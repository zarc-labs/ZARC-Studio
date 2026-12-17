// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Project-scoped durable collaboration metadata. Engineering approval is not certification. */
import {createHash} from 'node:crypto';
import {createAssetRegistry,mergeAssetRegistries,REGISTRY_SCHEMA} from '../lab/twin-registry.mjs';
import {admitArtifact,validArtifactTarget,artifactTargetCurrent,entityId} from './collaboration-artifacts.mjs';
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const SHA = /^[a-f0-9]{64}$/;
export const METADATA_LIMIT = 4_000_000;
const roles = ['viewer','contributor','reviewer','administrator'];
const kinds = ['project','requirement','component','source'];
const id = x => typeof x === 'string' && ID.test(x);
const sha = x => typeof x === 'string' && SHA.test(x);
const str = x => typeof x === 'string' && x.length > 0 && x.length <= 8000;
const clone = x => structuredClone(x);
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => plain(x) && Object.keys(x).length === keys.length && keys.every(k=>Object.hasOwn(x,k));
const error = (code,message) => { throw Object.assign(new Error(message),{code}); };
const invalid = () => error('INVALID_INPUT','Invalid collaboration metadata');
const denied = () => error('ACCESS_DENIED','Project access denied');
const conflict = () => error('CONFLICT','Collaboration state changed; reload explicitly');
const check = x => { if (!x) invalid(); };
const member = m => exact(m,['subject','role','team']) && id(m.subject) && roles.includes(m.role) && (m.team===null || id(m.team));
const target = t => (exact(t,['kind','id','revision']) && kinds.includes(t.kind) && entityId(t.kind,t.id) && sha(t.revision))||validArtifactTarget(t);
const targetCurrent=(s,t)=>t.revision===s.headRevision&&(!Object.hasOwn(t,'artifactId')||artifactTargetCurrent(t,s.artifacts,s.headRevision));

function initialState(m) {
  check((m?.version===1 && exact(m,['version','projectId','initialMembers','events']) ||
    m?.version===2 && exact(m,['version','projectId','initialMembers','events','initialProjectSha256']) && sha(m.initialProjectSha256)) && id(m.projectId) &&
    Array.isArray(m.initialMembers) && m.initialMembers.length<=256 && m.initialMembers.every(member) &&
    Array.isArray(m.events) && m.events.length<=2000);
  const members = new Map(m.initialMembers.map(x=>[x.subject,clone(x)]));
  check(members.size===m.initialMembers.length && [...members.values()].some(x=>x.role==='administrator'));
  return {version:m.version,headRevision:m.initialProjectSha256??null,members,teams:new Map([...members.values()].filter(m=>m.team!==null).map(m=>[m.team,{teamId:m.team,label:m.team}])),artifacts:new Map(),comments:new Map(),proposals:new Map(),tasks:new Map(),snapshots:new Map(),ids:new Map(),commits:new Map(),pending:null,assetRegistry:{schema:REGISTRY_SCHEMA,bindings:[]}};
}

function apply(s,e) {
  check(exact(e,['sequence','id','actor','at','type','payload']) && id(e.id) && id(e.actor) &&
    Number.isSafeInteger(e.at) && e.at>=0 && typeof e.type==='string' && plain(e.payload));
  const actor = s.members.get(e.actor);
  if (!actor) denied();
  const key = e.actor+'\0'+e.id;
  check(!s.ids.has(key));
  const p=e.payload, admin=actor.role==='administrator', writer=admin||actor.role==='contributor';
  const reviewer=admin||actor.role==='reviewer';
  const need=allowed=>{if(!allowed)denied();};
  if(s.pending && e.type!=='commit-result') conflict();
  if(s.version===2&&['comment','propose','revise-proposal','assign','snapshot'].includes(e.type))
    check((e.type==='snapshot'?p.revision:p.target?.revision)===s.headRevision);
  if(['comment','propose','revise-proposal','assign'].includes(e.type)&&p.target&&Object.hasOwn(p.target,'artifactId'))
    check(s.version===2&&artifactTargetCurrent(p.target,s.artifacts,s.headRevision));
  switch(e.type) {
    case 'artifact-publish': {
      need(writer);
      check(s.version===2);
      const previous=s.artifacts.get(p.artifactId);
      const admitted=admitArtifact(p,previous,s.headRevision);
      check(previous||s.artifacts.size<128);
      s.artifacts.set(p.artifactId,{...admitted,actor:e.actor,at:e.at,sequence:e.sequence});
      break;
    }
    case 'commit-intent':
      need(writer);
      check(!e.id.startsWith('sys:') && exact(p,['previousSha256','targetSha256']) &&
        sha(p.previousSha256) && sha(p.targetSha256) && !s.pending && e.sequence<2000 &&
        (s.headRevision===null||p.previousSha256===s.headRevision));
      s.headRevision=p.previousSha256;
      s.pending={actor:e.actor,operationId:e.id,...clone(p)};
      s.commits.set(key,{...s.pending,state:'PENDING',sequence:e.sequence});
      break;
    case 'commit-result': {
      check(e.id==='sys:result:'+e.sequence && exact(p,['operationId','state']) &&
        ['COMMITTED','NOT_COMMITTED'].includes(p.state) && s.pending &&
        s.pending.actor===e.actor && s.pending.operationId===p.operationId);
      const receipt=s.commits.get(e.actor+'\0'+p.operationId);
      receipt.state=p.state;receipt.resultSequence=e.sequence;
      if(p.state==='COMMITTED')s.headRevision=s.pending.targetSha256;
      s.pending=null;
      break;
    }
    case 'team':
      need(admin);
      check(exact(p,['teamId','label']) && id(p.teamId) && str(p.label));
      check(s.teams.has(p.teamId)||s.teams.size<256);
      s.teams.set(p.teamId,clone(p));
      break;
    case 'membership':
      need(admin);
      check(exact(p,['subject','role','team']) && id(p.subject) && p.subject!==e.actor &&
        (p.role===null ? p.team===null : member(p)));
      if(p.role===null) s.members.delete(p.subject); else {
        check(p.team===null||s.teams.has(p.team));
        s.members.set(p.subject,clone(p));
      }
      check(s.members.size<=256);
      break;
    case 'comment':
      need(writer||reviewer);
      check(exact(p,['target','text']) && target(p.target) && str(p.text));
      s.comments.set(key,{...clone(p),actor:e.actor,at:e.at});
      break;
    case 'propose':
      need(writer);
      check(exact(p,['proposalId','target','summary','proposedText']) && id(p.proposalId) && target(p.target) &&
        str(p.summary) && str(p.proposedText) && !s.proposals.has(p.proposalId));
      s.proposals.set(p.proposalId,{...clone(p),author:e.actor,state:'PROPOSED',review:null});
      break;
    case 'revise-proposal': {
      need(writer);
      check(exact(p,['proposalId','target','summary','proposedText']) && id(p.proposalId) && target(p.target) &&
        str(p.summary) && str(p.proposedText));
      const q=s.proposals.get(p.proposalId);
      check(q&&q.author===e.actor&&(['CHANGES_REQUESTED','REJECTED'].includes(q.state)||
        (s.version===2&&!targetCurrent(s,q.target)&&targetCurrent(s,p.target))||
        (s.version===2&&!Object.hasOwn(q.target,'artifactId')&&validArtifactTarget(p.target)&&targetCurrent(s,p.target))));
      s.proposals.set(p.proposalId,{...clone(p),author:e.actor,state:'PROPOSED',review:null});
      break;
    }
    case 'request-review': {
      need(writer);
      check(exact(p,['proposalId','reviewer']) && id(p.proposalId) && id(p.reviewer));
      const q=s.proposals.get(p.proposalId), r=s.members.get(p.reviewer);
      const former=q?.reviewer?s.members.get(q.reviewer):null;
      const reassign=q?.state==='IN_REVIEW'&&(!former||!['reviewer','administrator'].includes(former.role));
      check(q && (q.state==='PROPOSED'||reassign) && q.author===e.actor && p.reviewer!==e.actor &&
        r && ['reviewer','administrator'].includes(r.role));
      if(s.version===2)check(targetCurrent(s,q.target));
      q.state='IN_REVIEW'; q.reviewer=p.reviewer;
      break;
    }
    case 'review': {
      need(reviewer);
      check(exact(p,['proposalId','decision','reason']) && id(p.proposalId) &&
        ['APPROVED','CHANGES_REQUESTED','REJECTED'].includes(p.decision) && str(p.reason));
      const q=s.proposals.get(p.proposalId);
      check(q && q.state==='IN_REVIEW' && q.reviewer===e.actor && q.author!==e.actor);
      if(s.version===2)check(targetCurrent(s,q.target));
      q.state=p.decision;
      q.review={reviewer:e.actor,reason:p.reason,at:e.at,scope:'ENGINEERING REVIEW ONLY — NOT SAFETY CERTIFICATION'};
      break;
    }
    case 'assign':
      need(writer);
      check(exact(p,['taskId','assignee','target','summary']) && id(p.taskId) && id(p.assignee) &&
        s.members.has(p.assignee) && target(p.target) && str(p.summary) && !s.tasks.has(p.taskId));
      s.tasks.set(p.taskId,{...clone(p),author:e.actor,state:'OPEN'});
      break;
    case 'task-state': {
      check(exact(p,['taskId','state']) && id(p.taskId) && ['OPEN','IN_PROGRESS','DONE'].includes(p.state));
      const task=s.tasks.get(p.taskId);
      check(task);
      need(actor.role!=='viewer' && (admin||task.assignee===e.actor||task.author===e.actor));
      task.state=p.state;
      break;
    }
    case 'asset-registry-merge': {
      need(admin);
      check(s.version===2&&exact(p,['revision','registry'])&&sha(p.revision)&&p.revision===s.headRevision&&
        plain(p.registry)&&Array.isArray(p.registry.bindings)&&p.registry.bindings.length>=1&&p.registry.bindings.length<=128&&
        new TextEncoder().encode(JSON.stringify(p.registry)).length<=128000);
      let incoming;
      try{incoming=createAssetRegistry(p.registry).document();}catch{invalid();}
      try{s.assetRegistry=mergeAssetRegistries(s.assetRegistry,incoming).registry.document();}
      catch{conflict();}
      break;
    }
    case 'snapshot':
      need(writer);
      check(exact(p,['snapshotId','revision','label','projectText']) && id(p.snapshotId) && sha(p.revision) &&
        str(p.label) && typeof p.projectText==='string' && new TextEncoder().encode(p.projectText).length<=2_000_000 &&
        createHash('sha256').update(p.projectText,'utf8').digest('hex')===p.revision && !s.snapshots.has(p.snapshotId));
      s.snapshots.set(p.snapshotId,{...clone(p),actor:e.actor,at:e.at});
      break;
    default: invalid();
  }
  s.ids.set(key,e);
}

function replay(m) {
  const s=initialState(m);
  for (const [i,e] of m.events.entries()) {
    check(e?.sequence===i+1);
    apply(s,e);
  }
  return s;
}

export function parseCollaborationMetadata(text) {
  check(typeof text==='string' && new TextEncoder().encode(text).length<=METADATA_LIMIT);
  let m; try {m=JSON.parse(text);} catch {invalid();}
  replay(m);
  return m;
}
export function serializeCollaborationMetadata(m) {
  const text=JSON.stringify(m);
  parseCollaborationMetadata(text);
  return text;
}
export function newCollaborationMetadata(projectId,initialMembers,initialProjectSha256=null) {
  const m=initialProjectSha256===null?{version:1,projectId,initialMembers:clone(initialMembers),events:[]}:
    {version:2,projectId,initialMembers:clone(initialMembers),events:[],initialProjectSha256};
  replay(m); return m;
}
export function collaborationState(m) {
  const s=replay(m);
  return {projectId:m.projectId,sequence:m.events.length,headRevision:s.headRevision,
    revisionBinding:m.version===2?'ANCHORED':'LEGACY',
    artifacts:[...s.artifacts.values()],members:[...s.members.values()],teams:[...s.teams.values()],comments:[...s.comments.values()],
    proposals:[...s.proposals.values()],tasks:[...s.tasks.values()],snapshots:[...s.snapshots.values()],
    commits:[...s.commits.values()],pending:clone(s.pending),assetRegistry:clone(s.assetRegistry),activity:clone(m.events)};
}
// Migration is an explicit operator decision, never a silent rewrite or rebase.
export function anchorCollaborationMetadata(m,initialSha256,currentSha256) {
  const old=replay(m);
  check(m.version===1 && !old.pending && sha(initialSha256) && sha(currentSha256));
  const next={...clone(m),version:2,initialProjectSha256:initialSha256};
  const verified=replay(next);
  if(verified.headRevision!==currentSha256)conflict();
  serializeCollaborationMetadata(next);
  return next;
}

export function assertCollaborationRevision(m,observedSha256,{allowPending=false,requireAnchor=false}={}) {
  const state=replay(m);
  if(requireAnchor && m.version!==2)error('PROJECT_UNAVAILABLE','Explicit legacy ledger anchoring required');
  if(!sha(observedSha256)||state.pending&&!allowPending)
    error('PROJECT_UNAVAILABLE','Collaboration revision reconciliation required');
  const expected=state.pending?[state.pending.previousSha256,state.pending.targetSha256]:
    state.headRevision===null?null:[state.headRevision];
  if(expected&&!expected.includes(observedSha256))
    error('PROJECT_UNAVAILABLE','Observed project revision is not represented by collaboration history');
  return {headRevision:state.headRevision,revisionBinding:m.version===2?'ANCHORED':'LEGACY'};
}

export function appendCollaborationEvent(m,{actor,at,expectedSequence,operationId,type,payload}) {
  const s=replay(m);
  if (!s.members.has(actor)) denied();
  check(id(operationId) && Number.isSafeInteger(expectedSequence) && expectedSequence>=0);
  const existing=s.ids.get(actor+'\0'+operationId);
  if(existing) {
    if(existing.type!==type||JSON.stringify(existing.payload)!==JSON.stringify(payload)) conflict();
    return {metadata:m,event:clone(existing),repeated:true};
  }
  if(m.events.length!==expectedSequence) conflict();
  if(m.events.length>=2000) error('PROJECT_UNAVAILABLE','Metadata retention limit reached');
  const event={sequence:m.events.length+1,id:operationId,actor,at,type,payload:clone(payload)};
  apply(s,event);
  const metadata={...m,events:[...m.events,event]};
  const serialized=serializeCollaborationMetadata(metadata);
  if(type==='commit-intent' && new TextEncoder().encode(serialized).length>METADATA_LIMIT-2048)
    error('PROJECT_UNAVAILABLE','Insufficient journal capacity for commit reconciliation');
  return {metadata,event:clone(event),repeated:false};
}
