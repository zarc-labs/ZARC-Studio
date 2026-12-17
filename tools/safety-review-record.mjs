/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * Offline review-record inspection. Declared identity is not authentication. */
import {createHash} from 'node:crypto';
import {openSync,readSync,closeSync,fstatSync,constants} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {parseSafetyProject,MAX_SAFETY_BYTES} from '../lab/safety-project.mjs';

const sha=value=>createHash('sha256').update(value).digest('hex');
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const id=value=>typeof value==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(value);
const text=(value,max=2000)=>typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
const fail=message=>{throw Error('Safety review: '+message)};
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
export const MAX_REVIEW_BYTES=256000;
export function inspectSafetyReview(projectBytes,recordBytes){
 if(!(projectBytes instanceof Uint8Array)||projectBytes.length>MAX_SAFETY_BYTES||!(recordBytes instanceof Uint8Array)||recordBytes.length>MAX_REVIEW_BYTES)fail('bounded byte inputs required');
 const project=parseSafetyProject(decode(projectBytes)),record=JSON.parse(decode(recordBytes));
 if(!exact(record,['schema','reviewId','projectId','projectRevision','projectSha256','reviewer','independenceDeclaration','scope','findings'])||record.schema!=='zarc-studio.safety-review-record/1'||!id(record.reviewId)||!id(record.projectId)||!Number.isSafeInteger(record.projectRevision)||!digest(record.projectSha256)||!text(record.reviewer,128)||!text(record.independenceDeclaration)||!text(record.scope))fail('invalid review record');
 if(record.projectId!==project.projectId||record.projectRevision!==project.revision||record.projectSha256!==sha(projectBytes))fail('review subject mismatch');
 if(!Array.isArray(record.findings)||record.findings.length<1||record.findings.length>100)fail('one to 100 findings required');
 const known={item:new Set(project.items.map(x=>x.id)),hazard:new Set(project.hazards.map(x=>x.id)),goal:new Set(project.goals.map(x=>x.id))};
 const seen=new Set(),findings=[];
 for(const finding of record.findings){
  if(!exact(finding,['id','targetKind','targetId','observation','disposition'])||!id(finding.id)||seen.has(finding.id)||!Object.hasOwn(known,finding.targetKind)||!known[finding.targetKind].has(finding.targetId)||!text(finding.observation)||!['OPEN','RESPONSE_REQUESTED','NO_ISSUE_RECORDED'].includes(finding.disposition))fail('invalid, duplicate or unresolved finding');
  seen.add(finding.id);findings.push({...finding});
 }
 findings.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 return {schema:'zarc-studio.safety-review-inspection/1',reviewId:record.reviewId,projectId:project.projectId,projectRevision:project.revision,projectSha256:record.projectSha256,reviewRecordSha256:sha(recordBytes),declaredReviewer:record.reviewer,declaredIndependence:record.independenceDeclaration,scope:record.scope,findings,openFindings:findings.filter(x=>x.disposition!=='NO_ISSUE_RECORDED').length,identity:'NOT AUTHENTICATED',independence:'NOT VERIFIED',acceptance:'NOT RUN',qualification:'NOT QUALIFIED'};
}
function read(path,maximum){
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NONBLOCK??0));
 try{if(!fstatSync(fd).isFile())fail('regular file required');const buffer=Buffer.alloc(maximum+1);let n=0;while(n<buffer.length){const count=readSync(fd,buffer,n,buffer.length-n,null);if(!count)break;n+=count}if(n>maximum)fail('file exceeds byte limit');return buffer.subarray(0,n)}finally{closeSync(fd)}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{const args=process.argv.slice(2);if(args.length!==2)fail('Usage: node tools/safety-review-record.mjs SAFETY_JSON REVIEW_JSON');console.log(JSON.stringify(inspectSafetyReview(read(args[0],MAX_SAFETY_BYTES),read(args[1],MAX_REVIEW_BYTES)),null,2))}
 catch(error){console.error(error.message);process.exitCode=1}
}
