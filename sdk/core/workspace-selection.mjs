// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Revision-scoped presentation selection, never an engineering write or grant. */
const SHA=/^[a-f0-9]{64}$/,ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const validId=v=>typeof v==='string'&&ID.test(v);
const validSha=v=>typeof v==='string'&&SHA.test(v);
const validIndex=v=>Number.isSafeInteger(v)&&v>=0&&v<8;
export function validateSelectionRequest(v){
 if(!exact(v,['expectedSha256','index','entityId'])||!validSha(v.expectedSha256)||!validIndex(v.index)||!validId(v.entityId))throw Error('Invalid shared selection request');
 return {expectedSha256:v.expectedSha256,index:v.index,entityId:v.entityId};
}
export function validateSelectionResponse(v){
 if(!exact(v,['version','selection'])||v.version!==1)throw Error('Invalid shared selection response');
 const s=v.selection;if(s===null)return {version:1,selection:null};
 if(!exact(s,['sha256','index','entityId','sequence'])||!validSha(s.sha256)||!validIndex(s.index)||!validId(s.entityId)||!Number.isSafeInteger(s.sequence)||s.sequence<1)throw Error('Invalid shared selection response');
 return {version:1,selection:{sha256:s.sha256,index:s.index,entityId:s.entityId,sequence:s.sequence}};
}
export function sameSelectionBinding(selection,binding){return Boolean(selection&&binding&&selection.sha256===binding.sha256&&selection.index===binding.index);}
export function createWorkspaceSelection(read){
 if(typeof read!=='function')throw Error('Trusted workspace reader required');let selection=null,sequence=0,revisionEpoch=0,knownRevision;
 function revision(sha256){if(knownRevision===sha256)return;knownRevision=sha256;if(selection&&selection.sha256!==sha256)selection=null;revisionEpoch++;}
 function observe(){return validateSelectionResponse({version:1,selection});}
 async function publish(value,stillCurrent=()=>true){
  if(typeof stillCurrent!=='function'||!stillCurrent())throw Error('Shared selection admission no longer current');
  const request=validateSelectionRequest(value),epoch=revisionEpoch,record=await read();
  if(!stillCurrent())throw Error('Shared selection admission no longer current');
  if(epoch!==revisionEpoch||record?.state!=='VALID'||record.sha256!==request.expectedSha256||record.workspace?.active!==request.index||!record.workspace.projects?.[request.index]?.ecus?.some(e=>e.id===request.entityId))throw Error('Shared selection requires the current saved project revision and an admitted ECU');
  if(sequence===Number.MAX_SAFE_INTEGER)throw Error('Selection sequence exhausted');
  // A publication can discover a changed revision before the store's
  // explicit revision notification arrives. Advance the same epoch so
  // an older in-flight read cannot subsequently replace that selection.
  revision(record.sha256);
  selection={sha256:record.sha256,index:request.index,entityId:request.entityId,sequence:++sequence};return observe();
 }
 return Object.freeze({observe,publish,revision});
}
