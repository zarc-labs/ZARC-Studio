// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// SAF-016 safety metric calculation support: PMHF-style and spurious-trip
// style aggregates over FMEDA results and dependent-failure rates, with
// documented deterministic formulas. These are internal exercise metrics for
// virtual data only: NOT the ISO 26262-5 PMHF definitions, not certification,
// not ISO 26262 conformance, and physical qualification is out of scope.
//
// Documented formulas (deterministic, rounded to 6 decimals):
//   residualFIT   = sum over FMEDA modes of lambda_i * (1 - DC_i)   (from SAF-013)
//   PMHF FIT      = residualFIT + totalCommonCauseRateFIT           (from SAF-015)
//   spurious FIT  = sum of declared spurious-trip rates of diagnostics
//   verdict: 'WITHIN_TARGET' when the metric <= target, else 'EXCEEDS_TARGET';
//   targets are caller-declared virtual thresholds, never standard limits.
import {validateSafetyFmeda,fmedaReport} from './safety-fmeda.mjs';
const SCHEMA='zarc-studio.safety-metrics/1';
export const LIMITATIONS='Internal metric exercise over virtual FMEDA and dependent-failure results only. Not certification, not ISO 26262 conformance; PMHF/spurious formulas are internal documented approximations, not standard metric definitions. Physical qualification is out of scope.';
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(x);
const rate=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1e9;
const fail=m=>{throw new Error('Safety metrics: '+m)};
const copy=x=>JSON.parse(JSON.stringify(x));
const round6=x=>Math.round(x*1e6)/1e6;
export function validateSafetyMetricInput(input){
 if(!exact(input,['schema','analysisId','fmeda','dependentCommonCauseRateFIT','spuriousTripRates','pmhfTargetFIT','spuriousTripTargetFIT'])||input.schema!==SCHEMA||!id(input.analysisId))fail('invalid metric input or unsupported schema');
 validateSafetyFmeda(input.fmeda);
 if(input.fmeda.analysisId!==input.analysisId)fail('metric input analysis identity differs from FMEDA');
 if(!rate(input.dependentCommonCauseRateFIT))fail('dependent common-cause rate out of documented range');
 if(!Array.isArray(input.spuriousTripRates)||input.spuriousTripRates.length>200)fail('invalid spurious-trip rate list');
 const seen=new Set();
 for(const s of input.spuriousTripRates){
  if(!exact(s,['id','rateFIT'])||!id(s.id)||seen.has(s.id)||!rate(s.rateFIT))fail('invalid or duplicate spurious-trip rate');
  seen.add(s.id);
 }
 for(const key of ['pmhfTargetFIT','spuriousTripTargetFIT'])if(input[key]!==null&&!rate(input[key]))fail('target out of documented range');
 return copy(input);
}
export function safetyMetricReport(input){
 const n=validateSafetyMetricInput(input);
 const fmeda=fmedaReport(n.fmeda);
 const residualFIT=fmeda.lambdaResidualFIT;
 const pmhfFIT=residualFIT+n.dependentCommonCauseRateFIT;
 const spuriousFIT=n.spuriousTripRates.reduce((s,x)=>s+x.rateFIT,0);
 const verdict=(value,target)=>target===null?'NO TARGET DECLARED':round6(value)<=target?'WITHIN_TARGET':'EXCEEDS_TARGET';
 return {schema:'zarc-studio.safety-metric-report/1',analysisId:n.analysisId,fmedaRevision:n.fmeda.revision,
  residualFIT:round6(residualFIT),dependentCommonCauseRateFIT:round6(n.dependentCommonCauseRateFIT),
  pmhfFIT:round6(pmhfFIT),spuriousTripRateFIT:round6(spuriousFIT),
  spuriousTripRates:n.spuriousTripRates.map(s=>({...s})).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),
  pmhfTargetFIT:n.pmhfTargetFIT,spuriousTripTargetFIT:n.spuriousTripTargetFIT,
  pmhfVerdict:verdict(pmhfFIT,n.pmhfTargetFIT),spuriousTripVerdict:verdict(spuriousFIT,n.spuriousTripTargetFIT),
  formulas:'residualFIT from FMEDA sum(lambda*(1-DC)); PMHF=residual+dependentCommonCause; spurious=sum(diagnostic spurious rates); verdict WITHIN_TARGET when value<=target else EXCEEDS_TARGET',
  review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',verdictMeaning:'Internal comparison against caller-declared virtual targets only',limitations:LIMITATIONS};
}