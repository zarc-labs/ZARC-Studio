// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// SAF-015 dependent failure analysis: common-cause/coupled failure modelling
// over shared virtual resources (bus, clock, power, thermal, sensor supply).
// The beta-factor model below is an internal, documented approximation for
// offline engineering exercises. It is NOT the ISO 26262-9 dependent-failure
// analysis, not certification, not ISO 26262 conformance, and physical
// qualification is out of scope.
//
// Documented model (deterministic):
//   elements attach to >=1 shared resource; a resource group is the set of
//   elements attached to it.
//   For every group with >= 2 elements: lambda_ccf(group) = beta * sum(lambda_i)
//   with caller-supplied beta in (0, 1] applied uniformly.
//   Element pairs sharing >= 1 resource are enumerated as coupled-failure pairs.
const SCHEMA='zarc-studio.safety-dependent-failure/1';
export const LIMITATIONS='Internal dependent-failure modelling over shared virtual resources only. Not certification, not ISO 26262 conformance; the beta-factor approximation is an internal convention. Physical qualification is out of scope.';
export const RESOURCE_KINDS=Object.freeze(['bus','clock','power','thermal','sensor-supply']);
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=(x,max=2000)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x);
const id=x=>typeof x==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(x);
const rate=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1e9;
const fail=m=>{throw new Error('Safety dependent failure: '+m)};
const copy=x=>JSON.parse(JSON.stringify(x));
export function validateDependentFailureModel(m){
 if(!exact(m,['schema','analysisId','revision','resources','elements'])||m.schema!==SCHEMA||!id(m.analysisId)||!Number.isSafeInteger(m.revision)||m.revision<0)fail('invalid document or unsupported schema');
 if(!Array.isArray(m.resources)||m.resources.length>100||!Array.isArray(m.elements)||m.elements.length>200)fail('invalid model lists');
 const resourceIds=new Set();
 for(const r of m.resources){
  if(!exact(r,['id','kind','name'])||!id(r.id)||resourceIds.has(r.id))fail('invalid or duplicate resource');
  resourceIds.add(r.id);
  if(!RESOURCE_KINDS.includes(r.kind)||!text(r.name,128))fail('invalid resource kind or name');
 }
 for(const e of m.elements){
  if(!exact(e,['id','name','failureRateFIT','resourceIds'])||!id(e.id))fail('invalid element');
  if(!text(e.name,128)||!rate(e.failureRateFIT))fail('invalid element name or failure rate');
  if(!Array.isArray(e.resourceIds)||e.resourceIds.length>100)fail('invalid resource attachment');
  const seen=new Set();
  for(const r of e.resourceIds){if(!id(r)||seen.has(r)||!resourceIds.has(r))fail('invalid or duplicate unresolved resource reference: '+r);seen.add(r)}
 }
 const ids=new Set();
 for(const e of m.elements){if(ids.has(e.id))fail('duplicate element');ids.add(e.id)}
 return copy(m);
}
export function createDependentFailureModel({analysisId}={}){
 if(!id(analysisId))fail('invalid analysis identity');
 return validateDependentFailureModel({schema:SCHEMA,analysisId,revision:0,resources:[],elements:[]});
}
export function validateDependentFailureAnalysis(a){
 checkBeta(a);
 return copy(a);
}
function checkBeta(a){
 if(!plain(a)||typeof a.betaFactor!=='number'||!Number.isFinite(a.betaFactor)||a.betaFactor<=0||a.betaFactor>1)fail('beta factor out of documented (0,1] range');
}
export function dependentFailureAnalysis(model,betaFactor){
 if(typeof betaFactor!=='number'||!Number.isFinite(betaFactor)||betaFactor<=0||betaFactor>1)fail('beta factor out of documented (0,1] range');
 const n=validateDependentFailureModel(model);
 const groups=n.resources.map(r=>{
  const members=n.elements.filter(e=>e.resourceIds.includes(r.id)).map(e=>e.id).sort();
  const groupRate=members.reduce((sum,id)=>sum+n.elements.find(e=>e.id===id).failureRateFIT,0);
  return {resourceId:r.id,kind:r.kind,members,commonCauseRateFIT:members.length>=2?betaFactor*groupRate:0,
   coupledPairs:members.length>=2?members.flatMap((a,i)=>members.slice(i+1).map(b=>a+'~'+b)):[]};
 }).sort((a,b)=>a.resourceId<b.resourceId?-1:a.resourceId>b.resourceId?1:0);
 const coupled=new Set();
 for(const g of groups)for(const p of g.coupledPairs)coupled.add(p);
 const totalCommonCauseFIT=groups.reduce((s,g)=>s+g.commonCauseRateFIT,0);
 return validateDependentFailureAnalysis({schema:'zarc-studio.safety-dependent-failure-analysis/1',analysisId:n.analysisId,revision:n.revision,betaFactor,
  groups,coupledPairs:[...coupled].sort(),totalCommonCauseRateFIT:totalCommonCauseFIT,
  formula:'lambda_ccf(group) = beta * sum(lambda_i) for groups with >= 2 members; pairs enumerate elements sharing >= 1 resource',
  review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',limitations:LIMITATIONS});
}