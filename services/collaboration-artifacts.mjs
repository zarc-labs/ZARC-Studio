// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicitly shared engineering documents; never executable or filesystem paths. */
import {createHash} from 'node:crypto';
import {importDraftJSON} from '../requirements/draft-model.mjs';

export const MAX_ARTIFACT_BYTES=128_000;
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const SHA=/^[a-f0-9]{64}$/;
export const artifactId=x=>typeof x==='string'&&ID.test(x);
export const entityId=(kind,value)=>kind==='component'?typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,95}$/.test(value):artifactId(value);
const sha=x=>typeof x==='string'&&SHA.test(x);
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&
 Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const invalid=message=>{throw Object.assign(Error(message),{code:'INVALID_INPUT'});};
const conflict=message=>{throw Object.assign(Error(message),{code:'CONFLICT'});};
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
const bytes=text=>Buffer.byteLength(text,'utf8');

export function admitArtifact(payload,previous,headRevision) {
 if(!exact(payload,['artifactId','kind','revision','expectedSha256','text'])||
    !artifactId(payload.artifactId)||!['requirements','source'].includes(payload.kind)||
    !sha(payload.revision)||(payload.expectedSha256!==null&&!sha(payload.expectedSha256))||
    typeof payload.text!=='string'||bytes(payload.text)>MAX_ARTIFACT_BYTES||
    /[\u0000\uD800-\uDFFF]/u.test(payload.text))
  invalid('Invalid bounded engineering artifact');
 if(headRevision!==payload.revision)conflict('Artifact project revision is historical');
 if((previous?.sha256??null)!==payload.expectedSha256)conflict('Artifact changed; compare and resolve explicitly');
 if(previous&&previous.kind!==payload.kind)invalid('Artifact kind is immutable');
 let requirementIds=[];
 if(payload.kind==='requirements'){
  try{
   const draft=importDraftJSON(payload.text);
   requirementIds=draft.records.map(r=>r.id).sort();
  }catch{invalid('Artifact must contain a valid portable project requirement draft');}
 }
 return {artifactId:payload.artifactId,kind:payload.kind,revision:payload.revision,
  sha256:digest(payload.text),text:payload.text,requirementIds};
}

export function validArtifactTarget(target){
 return exact(target,['kind','id','revision','artifactId','artifactSha256'])&&
 ['requirement','source'].includes(target.kind)&&artifactId(target.id)&&sha(target.revision)&&
 artifactId(target.artifactId)&&sha(target.artifactSha256);
}

export function artifactTargetCurrent(target,artifacts,headRevision) {
 if(!validArtifactTarget(target)||target.revision!==headRevision)return false;
 const a=artifacts.get(target.artifactId);
 if(!a||a.revision!==headRevision||a.sha256!==target.artifactSha256)return false;
 return target.kind==='requirement'?a.kind==='requirements'&&a.requirementIds.includes(target.id):
  a.kind==='source'&&target.id===a.artifactId;
}

// Only the admitted configuration, never a renderer-supplied label, resolves
// project and component targets. Requirement/source IDs resolve in the
// explicitly shared immutable artifact version, not in an implicit local file.
export function assertEntityBinding(target,{projectId,project,revision,artifacts}) {
 if(target?.revision!==revision)conflict('Entity belongs to a historical project revision');
 if(target.kind==='project'||target.kind==='component'){
  if(!exact(target,['kind','id','revision'])||!entityId(target.kind,target.id))invalid('Invalid project or component reference');
  if(target.kind==='project'&&target.id===projectId)return;
  if(target.kind==='component'&&Array.isArray(project?.ecus)&&project.ecus.some(e=>e.id===target.id))return;
  invalid('Entity does not exist in admitted project configuration');
 }
 if(validArtifactTarget(target)&&artifacts.has(target.artifactId)){
  const a=artifacts.get(target.artifactId);
  if(a.revision!==revision||a.sha256!==target.artifactSha256)conflict('Shared artifact version is historical');
 }
 if(!artifactTargetCurrent(target,artifacts,revision))
  invalid('Select an existing requirement or source in the current shared artifact version');
}
