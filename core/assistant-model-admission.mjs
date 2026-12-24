// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Studio's engineering-only model admission record; not a native runtime gate.
   Operator assertions are references to review records, not proof of authenticity. */
import {TASKS,redact} from './assistant-policy.mjs';
import {isStrictPlainObject} from './contracts.mjs';
const kinds=['configuration','requirement','source','diagnostic','measurement','simulation','notes','document'];
const keys=['schema','providerId','model','modelRevision','endpoint','processingRegion','dataRightsRef','evaluationRef','reviewRef','retention','expiresAt','tasks','contextKinds'];
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,159}$/.test(s)&&redact(s)===s;
const closed=(x,fields)=>isStrictPlainObject(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
const subset=(v,allowed)=>Array.isArray(v)&&v.length>0&&v.length<=allowed.length&&new Set(v).size===v.length&&v.every(x=>allowed.includes(x));
const refuse=()=>{throw Error('Operator model admission refused');};
export function admitModelProfile(profile,{mode,endpoint,model,now=Date.now()}){
 if(!closed(profile,keys)||profile.schema!=='zarc.studio.model-admission/1'||!['local','cloud'].includes(mode)||!validId(profile.providerId)||!validId(profile.model)||!validId(profile.modelRevision)||profile.model!==model||profile.endpoint!==endpoint||typeof profile.endpoint!=='string'||profile.endpoint.length>512||redact(profile.endpoint)!==profile.endpoint||!validId(profile.dataRightsRef)||!validId(profile.evaluationRef)||!validId(profile.reviewRef)||!subset(profile.tasks,TASKS)||!subset(profile.contextKinds,kinds))refuse();
 if(mode==='local'?(profile.processingRegion!=='operator-local'||profile.retention!=='operator-controlled'):(typeof profile.processingRegion!=='string'||!/^[A-Z]{2}(?:-[A-Z0-9]{1,8})?$/.test(profile.processingRegion)||profile.retention!=='no-provider-retention-operator-attested'))refuse();
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(profile.expiresAt)||profile.expiresAt<=now||profile.expiresAt-now>366*24*3600000)refuse();
 return Object.freeze({...profile,tasks:Object.freeze([...profile.tasks]),contextKinds:Object.freeze([...profile.contextKinds])});
}
export function checkModelScope(profile,request,now){
 if(!profile||!Number.isSafeInteger(now)||now>=profile.expiresAt||!profile.tasks.includes(request.task)||request.context.some(x=>!profile.contextKinds.includes(x.kind)))refuse();
}
export function checkModelResponse(profile,reportedModel,now){
 if(!profile||!Number.isSafeInteger(now)||now>=profile.expiresAt||reportedModel!==profile.modelRevision)refuse();
}
