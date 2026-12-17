/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Shared immutable saved-project identity; not a runtime authorization grant.
const SHA=/^[a-f0-9]{40}$/, DIGEST=/^[a-f0-9]{64}$/;
const keys=['workspaceSha256','projectSha256','projectIndex','name','architecture','kind','sourceRevision'];
const architectures=['distributed','domain','zonal','centralized','hybrid'];
const kinds=['EV','ICE','Hybrid','Commercial'];
export function projectContextIdentity(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||
  typeof value.workspaceSha256!=='string'||!DIGEST.test(value.workspaceSha256)||
  typeof value.projectSha256!=='string'||!DIGEST.test(value.projectSha256)||
  typeof value.sourceRevision!=='string'||!SHA.test(value.sourceRevision)||
  !Number.isSafeInteger(value.projectIndex)||value.projectIndex<0||value.projectIndex>=8||
  typeof value.name!=='string'||value.name.length<1||value.name.length>100||
  !architectures.includes(value.architecture)||!kinds.includes(value.kind))throw Error('Invalid saved project identity');
 return Object.freeze(Object.fromEntries(keys.map(key=>[key,value[key]])));
}
export function sameProjectContext(a,b){
 try{const left=projectContextIdentity(a),right=projectContextIdentity(b);return keys.every(k=>left[k]===right[k])}
 catch{return false}
}
export function classifyBuildProjectBinding(buildContext,current){
 try{projectContextIdentity(buildContext)}catch{return 'INVALID_BUILD_CONTEXT'}
 try{projectContextIdentity(current)}catch{return 'STORED_CONTEXT_UNAVAILABLE'}
 return sameProjectContext(buildContext,current)?'MATCHED_STORED_REVISION':'STALE_STORED_REVISION';
}
export const BUILD_PROJECT_BINDINGS=Object.freeze(['MATCHED_STORED_REVISION','STALE_STORED_REVISION','STORED_CONTEXT_UNAVAILABLE','INVALID_BUILD_CONTEXT']);
