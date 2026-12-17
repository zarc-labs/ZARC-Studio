// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// SAF-011 safety mechanism modeling: virtual safety mechanisms (watchdogs,
// plausibility checks, redundancy) attached to virtual ECU state models of the
// offline safety project surface. State coverage is a declared set arithmetic
// over virtual states only. Not certification, not ISO 26262 conformance, and
// physical qualification is out of scope.
const SCHEMA='zarc-studio.safety-mechanism-model/1';
export const LIMITATIONS='Virtual mechanism and state-coverage model on synthetic ECU declarations only. Not certification, not ISO 26262 conformance. Physical qualification is out of scope.';
export const MECHANISM_KINDS=Object.freeze(['watchdog','plausibility','redundancy']);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=(x,max=2000)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x);
const id=x=>typeof x==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(x);
const fail=m=>{throw new Error('Safety mechanisms: '+m)};
const copy=x=>JSON.parse(JSON.stringify(x));
const sorted=xs=>[...xs].sort();
function stringSet(a,label,max=100){
 if(!Array.isArray(a)||a.length>max)fail('invalid '+label);
 const set=new Set();
 for(const x of a){if(!id(x)||set.has(x))fail('invalid or duplicate '+label);set.add(x)}
 return set;
}
export function createSafetyMechanismModel({modelId,projectId}={}){
 if(!id(modelId)||!id(projectId))fail('invalid model identity');
 return validateSafetyMechanismModel({schema:SCHEMA,modelId,projectId,revision:0,ecus:[],mechanisms:[]});
}
export function validateSafetyMechanismModel(m){
 if(!exact(m,['schema','modelId','projectId','revision','ecus','mechanisms'])||m.schema!==SCHEMA||!id(m.modelId)||!id(m.projectId)||!Number.isSafeInteger(m.revision)||m.revision<0)fail('invalid document or unsupported schema');
 if(!Array.isArray(m.ecus)||m.ecus.length>200||!Array.isArray(m.mechanisms)||m.mechanisms.length>500)fail('invalid model lists');
 const ecuIds=new Set(),stateSets=new Map();
 for(const e of m.ecus){
  if(!exact(e,['id','name','function','states'])||!id(e.id)||ecuIds.has(e.id))fail('invalid or duplicate ECU');
  ecuIds.add(e.id);
  const states=stringSet(e.states,'ECU state ID');
  if(!states.size)fail('ECU requires at least one virtual state');
  stateSets.set(e.id,states);
 }
 for(const k of m.mechanisms){
  if(!exact(k,['id','name','kind','ecuId','coveredStates','diagnosticCoverage','activation'])||!id(k.id))fail('invalid mechanism');
  if(!MECHANISM_KINDS.includes(k.kind))fail('unknown mechanism kind');
  if(!text(k.name,128)||!text(k.activation,512))fail('invalid mechanism name or activation');
  if(!ecuIds.has(k.ecuId))fail('unresolved ECU reference: '+k.ecuId);
  if(typeof k.diagnosticCoverage!=='number'||!Number.isFinite(k.diagnosticCoverage)||k.diagnosticCoverage<0||k.diagnosticCoverage>1)fail('diagnostic coverage out of documented 0..1 range');
  const covered=stringSet(k.coveredStates,'covered state ID');
  for(const s of covered)if(!stateSets.get(k.ecuId).has(s))fail('covered state not declared by ECU '+k.ecuId+': '+s);
 }
 return copy(m);
}
export function addEcu(m,ecu,expectedRevision){
 const n=validateSafetyMechanismModel(m);
 if(expectedRevision!==n.revision||n.revision===Number.MAX_SAFE_INTEGER)fail('stale or exhausted revision');
 if(!id(ecu?.id)||n.ecus.some(e=>e.id===ecu.id))fail('invalid or duplicate ECU');
 n.ecus.push(copy(ecu));n.revision++;
 return validateSafetyMechanismModel(n);
}
export function addMechanism(m,mechanism,expectedRevision){
 const n=validateSafetyMechanismModel(m);
 if(expectedRevision!==n.revision||n.revision===Number.MAX_SAFE_INTEGER)fail('stale or exhausted revision');
 if(!id(mechanism?.id)||n.mechanisms.some(k=>k.id===mechanism.id))fail('invalid or duplicate mechanism');
 n.mechanisms.push(copy(mechanism));n.revision++;
 return validateSafetyMechanismModel(n);
}
// State coverage per ECU: the union of covered states of attached mechanisms.
// coveragePercent = coveredCount/stateCount*100, rounded to 2 decimals (deterministic).
export function mechanismCoverageReport(m){
 const n=validateSafetyMechanismModel(m);
 const ecus=[...n.ecus].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).map(e=>{
  const attached=n.mechanisms.filter(k=>k.ecuId===e.id);
  const covered=stringSet(attached.flatMap(k=>k.coveredStates),'covered state ID');
  const uncovered=[...e.states].filter(s=>!covered.has(s)).sort();
  const coveragePercent=Math.round(covered.size/e.states.length*10000)/100;
  return {id:e.id,stateCount:e.states.length,coveredCount:covered.size,uncoveredStates:uncovered,coveragePercent,
   mechanisms:attached.map(k=>k.id).sort(),
   declaredCoverageRange:attached.length?[Math.min(...attached.map(k=>k.diagnosticCoverage)),Math.max(...attached.map(k=>k.diagnosticCoverage))]:null};
 });
 const withoutMechanisms=ecus.filter(e=>!e.mechanisms.length).map(e=>e.id);
 return {schema:'zarc-studio.safety-mechanism-coverage/1',modelId:n.modelId,projectId:n.projectId,revision:n.revision,ecus,
  ecusWithoutMechanisms:withoutMechanisms,
  coverageRule:'covered states = union of attached mechanism coveredStates; percent = covered/state*100 rounded to 2 decimals',
  review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',limitations:LIMITATIONS};
}