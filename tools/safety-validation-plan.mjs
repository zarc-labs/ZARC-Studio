// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// SAF-017: operator-authored offline validation planning, not execution evidence.
import {createHash} from 'node:crypto';
import {openSync,readSync,closeSync,fstatSync,constants} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseSafetyProject,MAX_SAFETY_BYTES} from '../lab/safety-project.mjs';

function projectPlan(project,plan,sha){
 const fail=message=>{throw Error('Safety validation plan: '+message)};
 const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
 const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
 const id=v=>typeof v==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(v);
 if(!exact(plan,['schema','projectId','safetyRevision','safetyProjectSha256','entries'])||plan.schema!=='zarc-studio.safety-validation-plan/1')fail('invalid or unsupported plan');
 if(plan.projectId!==project.projectId||plan.safetyRevision!==project.revision||plan.safetyProjectSha256!==sha||!/^[a-f0-9]{64}$/.test(sha))fail('stale or mismatched safety project');
 if(!Array.isArray(plan.entries)||plan.entries.length>1000)fail('invalid entry count');
 const goals=new Set(project.goals.map(g=>g.id)),seen=new Set(),covered=new Set();
 const entries=plan.entries.map(e=>{
  if(!exact(e,['id','goalId','method','objective','expectedObservation','plannedEvidenceRef'])||!id(e.id)||seen.has(e.id)||!goals.has(e.goalId)||!['REVIEW','ANALYSIS','SYNTHETIC_TEST'].includes(e.method)||!text(e.objective,1000)||!text(e.expectedObservation,1000)||!text(e.plannedEvidenceRef,256))fail('invalid, duplicate or unresolved planning entry');
  seen.add(e.id);covered.add(e.goalId);
  return {...e,execution:'NOT RUN'};
 }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 return {schema:'zarc-studio.safety-validation-plan-report/1',projectId:project.projectId,safetyRevision:project.revision,safetyProjectSha256:sha,entries,goalsWithoutPlan:[...goals].filter(g=>!covered.has(g)).sort(),review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',classification:'PLANNED ONLY',limitations:'Declared planning records only. Evidence references are intended destinations, not executed results or safety approval.'};
}

export function buildSafetyValidationPlan(projectText,planText){
 for(const value of [projectText,planText]){
  if(typeof value!=='string'||Buffer.byteLength(value,'utf8')>MAX_SAFETY_BYTES)throw Error('Safety validation plan: invalid or oversized input');
 }
 const project=parseSafetyProject(projectText);
 const digest=createHash('sha256').update(projectText,'utf8').digest('hex');
 const report=projectPlan(project,JSON.parse(planText),digest);
 if(Buffer.byteLength(JSON.stringify(report,null,2),'utf8')>MAX_SAFETY_BYTES)throw Error('Safety validation plan: oversized report');
 return report;
}
function trackPlan(report,planDigest,tracking){
 const fail=message=>{throw Error('Safety verification tracking: '+message)};
 const exact=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
 const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
 const label=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
 if(!digest(planDigest)||!exact(tracking,['schema','projectId','safetyRevision','safetyProjectSha256','planSha256','records'])||tracking.schema!=='zarc-studio.safety-verification-tracking/1')fail('invalid or unsupported tracking document');
 if(tracking.projectId!==report.projectId||tracking.safetyRevision!==report.safetyRevision||tracking.safetyProjectSha256!==report.safetyProjectSha256||tracking.planSha256!==planDigest)fail('stale or mismatched project or plan identity');
 if(!Array.isArray(tracking.records)||tracking.records.length>1000)fail('invalid record count');
 const entries=new Set(report.entries.map(e=>e.id)),byId=new Map();
 for(const record of tracking.records){
  if(!exact(record,['planEntryId','evidenceRef','evidenceSha256','observation'])||!entries.has(record.planEntryId)||byId.has(record.planEntryId)||!label(record.evidenceRef,256)||!digest(record.evidenceSha256)||!label(record.observation,1000))fail('invalid, duplicate or unbound evidence declaration');
  byId.set(record.planEntryId,{...record});
 }
 const rows=report.entries.map(e=>({planEntryId:e.id,goalId:e.goalId,method:e.method,plannedEvidenceRef:e.plannedEvidenceRef,declaration:byId.get(e.id)??null,tracking:byId.has(e.id)?'DECLARED_NOT_VERIFIED':'NO_DECLARATION'}));
 return {schema:'zarc-studio.safety-verification-tracking-report/1',projectId:report.projectId,safetyRevision:report.safetyRevision,safetyProjectSha256:report.safetyProjectSha256,planSha256:planDigest,rows,goalsWithoutPlan:[...report.goalsWithoutPlan],counts:{planned:rows.length,declared:byId.size,missing:rows.length-byId.size},evidenceVerification:'NOT RUN',execution:'NOT VERIFIED',review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',limitations:'Evidence references and observations are operator declarations only. No artifact bytes, authenticity, execution or safety conclusion are verified.'};
}

export function buildSafetyVerificationTracking(projectText,planText,trackingText){
 if(typeof trackingText!=='string'||Buffer.byteLength(trackingText,'utf8')>MAX_SAFETY_BYTES)throw Error('Safety verification tracking: invalid or oversized input');
 const report=buildSafetyValidationPlan(projectText,planText);
 const planDigest=createHash('sha256').update(planText,'utf8').digest('hex');
 const result=trackPlan(report,planDigest,JSON.parse(trackingText));
 if(Buffer.byteLength(JSON.stringify(result,null,2),'utf8')>MAX_SAFETY_BYTES)throw Error('Safety verification tracking: oversized report');
 return result;
}
function readLocal(path){
 const fd=openSync(path,constants.O_RDONLY|(constants.O_NONBLOCK??0));
 try{
  if(!fstatSync(fd).isFile())throw Error('Expected regular file');
  const bytes=Buffer.alloc(MAX_SAFETY_BYTES+1);let n=0;
  while(n<bytes.length){const got=readSync(fd,bytes,n,bytes.length-n,null);if(!got)break;n+=got}
  if(n>MAX_SAFETY_BYTES)throw Error('File exceeds byte limit');
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes.subarray(0,n));
 }finally{closeSync(fd)}
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  if(![4,5].includes(process.argv.length))throw Error('Usage: node tools/safety-validation-plan.mjs safety.json plan.json [tracking.json]');
  const project=readLocal(process.argv[2]),plan=readLocal(process.argv[3]);
  const result=process.argv.length===5?buildSafetyVerificationTracking(project,plan,readLocal(process.argv[4])):buildSafetyValidationPlan(project,plan);
  console.log(JSON.stringify(result,null,2));
 }catch(error){console.error(error.message);process.exitCode=1}
}
