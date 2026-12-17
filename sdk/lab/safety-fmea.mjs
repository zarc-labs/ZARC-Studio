// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// SAF-012 FMEA workflows: bounded virtual failure-mode effect analysis over
// synthetic item declarations. The scoring rules below are an internal, fully
// documented convention for offline engineering exercises. They are NOT the
// ISO 26262-3 risk ranking, not certification, not ISO 26262 conformance, and
// physical qualification is out of scope.
//
// Documented bounded scoring rules (deterministic):
//   severity   S in 1..10  (10 = most severe effect)
//   occurrence O in 1..10  (10 = most likely cause)
//   detection  D in 1..10  (10 = failure never detected by controls)
//   RPN = S * O * D, range 1..1000
//   risk tier: RPN <= 20 -> LOW; RPN <= 100 -> MEDIUM; RPN <= 300 -> HIGH; else CRITICAL
//   risk ranking: descending RPN, then ascending failure-mode id (deterministic tie-break)
//   detection priority: ascending D, then descending S, then ascending id
const SCHEMA='zarc-studio.safety-fmea/1';
export const LIMITATIONS='Internal bounded FMEA exercise on virtual data only. Not certification, not ISO 26262 conformance; the scoring rules are an internal convention, not the standard risk ranking. Physical qualification is out of scope.';
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=(x,max=2000)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x);
const id=x=>typeof x==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(x);
const score=x=>Number.isInteger(x)&&x>=1&&x<=10;
const fail=m=>{throw new Error('Safety FMEA: '+m)};
const copy=x=>JSON.parse(JSON.stringify(x));
export function riskTier(rpn){
 if(!Number.isSafeInteger(rpn)||rpn<1||rpn>1000)fail('invalid risk priority number');
 return rpn<=20?'LOW':rpn<=100?'MEDIUM':rpn<=300?'HIGH':'CRITICAL';
}
export function createSafetyFmea({analysisId,item}={}){
 if(!id(analysisId)||!text(item,128))fail('invalid analysis identity or item');
 return validateSafetyFmea({schema:SCHEMA,analysisId,item,revision:0,failureModes:[]});
}
export function validateSafetyFmea(f){
 if(!exact(f,['schema','analysisId','item','revision','failureModes'])||f.schema!==SCHEMA||!id(f.analysisId)||!text(f.item,128)||!Number.isSafeInteger(f.revision)||f.revision<0)fail('invalid document or unsupported schema');
 if(!Array.isArray(f.failureModes)||f.failureModes.length>500)fail('invalid failure-mode list');
 const ids=new Set();
 for(const m of f.failureModes){
  if(!exact(m,['id','function','failureMode','localCause','localEffect','endEffect','severity','occurrence','detection','causes'])||!id(m.id)||ids.has(m.id))fail('invalid or duplicate failure mode');
  ids.add(m.id);
  for(const key of ['function','failureMode','localCause','localEffect','endEffect'])if(!text(m[key]))fail('invalid failure-mode '+key);
  for(const key of ['severity','occurrence','detection'])if(!score(m[key]))fail('score out of documented 1..10 range: '+key);
  if(!Array.isArray(m.causes)||m.causes.length>20||m.causes.some(c=>!text(c,512)))fail('invalid cause list');
 }
 return copy(f);
}
export function addFailureMode(f,mode,expectedRevision){
 const n=validateSafetyFmea(f);
 if(expectedRevision!==n.revision||n.revision===Number.MAX_SAFE_INTEGER)fail('stale or exhausted revision');
 if(!id(mode?.id)||n.failureModes.some(m=>m.id===mode.id))fail('invalid or duplicate failure mode');
 n.failureModes.push(copy(mode));n.revision++;
 return validateSafetyFmea(n);
}
function rpn(m){return m.severity*m.occurrence*m.detection}
export function fmeaTable(f){
 const n=validateSafetyFmea(f);
 const rows=n.failureModes.map(m=>({...m,rpn:rpn(m),tier:riskTier(rpn(m))}));
 const ranking=[...rows].sort((a,b)=>b.rpn-a.rpn||(a.id<b.id?-1:a.id>b.id?1:0)).map(m=>m.id);
 const detectionPriority=[...rows].sort((a,b)=>a.detection-b.detection||b.severity-a.severity||(a.id<b.id?-1:a.id>b.id?1:0)).map(m=>m.id);
 return {schema:'zarc-studio.safety-fmea-table/1',analysisId:n.analysisId,item:n.item,revision:n.revision,rows,ranking,detectionPriority,
  scoringRules:'S,O,D in 1..10; RPN=S*O*D; tier LOW<=20, MEDIUM<=100, HIGH<=300, else CRITICAL; ranking by RPN desc then id; detection priority by D asc, S desc, then id',
  review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',limitations:LIMITATIONS};
}