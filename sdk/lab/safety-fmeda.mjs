// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// SAF-013 FMEDA workflows: failure modes, effects and diagnostic analysis.
// Extends the SAF-012 FMEA document with per-mode failure rates and diagnostic
// coverage. All formulas are internal, documented and deterministic; they are
// NOT the ISO 26262-5 metric definitions, not certification, not ISO 26262
// conformance, and physical qualification is out of scope.
//
// Documented diagnostic coverage classes (internal convention):
//   LOW -> DC = 0.60, MEDIUM -> DC = 0.90, HIGH -> DC = 0.99
// Documented formulas over failure modes i with rate lambda_i (FIT = failures
// per 1e9 hours) and coverage DC_i:
//   lambda_total      = sum(lambda_i)
//   lambda_detected   = sum(lambda_i * DC_i)
//   lambda_residual   = sum(lambda_i * (1 - DC_i))
//   coverage_fraction = lambda_detected / lambda_total, 0 when lambda_total = 0
import {validateSafetyFmea,createSafetyFmea,addFailureMode,LIMITATIONS as FMEA_LIMITATIONS} from './safety-fmea.mjs';
const SCHEMA='zarc-studio.safety-fmeda/1';
export const LIMITATIONS='Internal bounded FMEDA exercise on virtual data only. Not certification, not ISO 26262 conformance; coverage classes and formulas are an internal documented convention, not the standard metric definitions. Physical qualification is out of scope.';
export const DC_CLASSES=Object.freeze({LOW:0.6,MEDIUM:0.9,HIGH:0.99});
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const text=(x,max=2000)=>typeof x==='string'&&x.trim().length>0&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(x);
const id=x=>typeof x==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(x);
const rate=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1e9;
const fail=m=>{throw new Error('Safety FMEDA: '+m)};
const copy=x=>JSON.parse(JSON.stringify(x));
export function validateSafetyFmeda(f){
 if(!exact(f,['schema','analysisId','item','revision','failureModes'])||f.schema!==SCHEMA||!id(f.analysisId)||!text(f.item,128)||!Number.isSafeInteger(f.revision)||f.revision<0)fail('invalid document or unsupported schema');
 if(!Array.isArray(f.failureModes)||f.failureModes.length>500)fail('invalid failure-mode list');
 const ids=new Set();
 for(const m of f.failureModes){
  if(!exact(m,['id','function','failureMode','localCause','localEffect','endEffect','severity','failureRateFIT','dcClass'])||!id(m.id)||ids.has(m.id))fail('invalid or duplicate failure mode');
  ids.add(m.id);
  for(const key of ['function','failureMode','localCause','localEffect','endEffect'])if(!text(m[key]))fail('invalid failure-mode '+key);
  if(!Number.isInteger(m.severity)||m.severity<1||m.severity>10)fail('severity out of documented 1..10 range');
  if(!rate(m.failureRateFIT))fail('failure rate out of documented 0..1e9 FIT range');
  if(!Object.hasOwn(DC_CLASSES,m.dcClass))fail('unknown diagnostic coverage class');
 }
 return copy(f);
}
export function createSafetyFmeda({analysisId,item}={}){
 if(!id(analysisId)||!text(item,128))fail('invalid analysis identity or item');
 return validateSafetyFmeda({schema:SCHEMA,analysisId,item,revision:0,failureModes:[]});
}
// Build the FMEDA from a validated FMEA document plus one supplement per FMEA
// failure mode; the supplement sets carry no severity/score duplication.
export function fmedaFromFmea(fmea,supplements){
 const f=validateSafetyFmea(fmea);
 if(!Array.isArray(supplements)||supplements.length!==f.failureModes.length)fail('one supplement per FMEA failure mode required');
 const byId=new Map();
 for(const s of supplements){
  if(!exact(s,['failureModeId','failureRateFIT','dcClass'])||!id(s.failureModeId)||byId.has(s.failureModeId))fail('invalid or duplicate supplement');
  byId.set(s.failureModeId,s);
 }
 const modes=f.failureModes.map(m=>{
  const s=byId.get(m.id);
  if(!s)fail('missing supplement for FMEA failure mode '+m.id);
  return {id:m.id,function:m.function,failureMode:m.failureMode,localCause:m.localCause,localEffect:m.localEffect,endEffect:m.endEffect,severity:m.severity,failureRateFIT:s.failureRateFIT,dcClass:s.dcClass};
 });
 const out=validateSafetyFmeda({schema:SCHEMA,analysisId:f.analysisId,item:f.item,revision:f.revision,failureModes:modes});
 return out;
}
export function addFmedaMode(f,mode,expectedRevision){
 const n=validateSafetyFmeda(f);
 if(expectedRevision!==n.revision||n.revision===Number.MAX_SAFE_INTEGER)fail('stale or exhausted revision');
 if(!id(mode?.id)||n.failureModes.some(m=>m.id===mode.id))fail('invalid or duplicate failure mode');
 n.failureModes.push(copy(mode));n.revision++;
 return validateSafetyFmeda(n);
}
export function fmedaReport(f){
 const n=validateSafetyFmeda(f);
 let total=0,detected=0,residual=0;
 const rows=n.failureModes.map(m=>{
  const dc=DC_CLASSES[m.dcClass],detectedFIT=m.failureRateFIT*dc,residualFIT=m.failureRateFIT-detectedFIT;
  total+=m.failureRateFIT;detected+=detectedFIT;residual+=residualFIT;
  return {id:m.id,failureRateFIT:m.failureRateFIT,dcClass:m.dcClass,coverage:dc,detectedFIT,residualFIT};
 });
 return {schema:'zarc-studio.safety-fmeda-report/1',analysisId:n.analysisId,item:n.item,revision:n.revision,rows,
  lambdaTotalFIT:total,lambdaDetectedFIT:detected,lambdaResidualFIT:residual,
  coverageFraction:total===0?0:detected/total,
  formulas:'lambda_detected=sum(lambda*DC); lambda_residual=sum(lambda*(1-DC)); coverage=detected/total (0 if total=0); DC LOW=0.60 MEDIUM=0.90 HIGH=0.99',
  review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',limitations:LIMITATIONS+' FMEA source rules: '+FMEA_LIMITATIONS};
}