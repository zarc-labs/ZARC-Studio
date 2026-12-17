// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// SAF-028 validate safety calculations using documented reference cases.
// Synthetic reference cases carry hand-computed expected results; the real
// FMEDA / dependent-failure / metric pipeline runs against them and the
// pass/fail outcome is recorded honestly. Not certification, not ISO 26262
// conformance, and physical qualification is out of scope.
//
// Hand computations for REFERENCE-FMEDA-1 (documented here for review):
//   mode A: lambda=100 FIT, dcClass LOW    -> detected 100*0.60=60,  residual 40
//   mode B: lambda=200 FIT, dcClass MEDIUM -> detected 200*0.90=180, residual 20
//   totals: lambda_total=300, lambda_detected=240, lambda_residual=60,
//           coverage_fraction=240/300=0.8
// Dependent failure REFERENCE-DEP-1: clock resource shared by two elements
//   (100 FIT + 50 FIT), beta=0.1 -> lambda_ccf=0.1*150=15 FIT, one coupled pair.
// Metric REFERENCE-METRIC-1: residual 60 + dependent 15 = PMHF 75 FIT;
//   spurious rates 5 + 10 = 15 FIT; targets 100/20 -> both WITHIN_TARGET.
import {createSafetyFmea,addFailureMode} from './safety-fmea.mjs';
import {fmedaFromFmea,fmedaReport,LIMITATIONS as FMEDA_LIMITATIONS} from './safety-fmeda.mjs';
import {createDependentFailureModel,dependentFailureAnalysis} from './safety-dependent-failure.mjs';
import {safetyMetricReport} from './safety-metrics.mjs';
export const LIMITATIONS='Reference-case validation of internal virtual calculations only. Not certification, not ISO 26262 conformance. Physical qualification is out of scope. '+FMEDA_LIMITATIONS;
const REFERENCE_CASES=Object.freeze([
 {caseId:'REFERENCE-FMEDA-1',
  handComputation:'lambda_total=300 FIT; detected=60+180=240; residual=40+20=60; coverage=240/300=0.8',
  expected:{lambdaTotalFIT:300,lambdaDetectedFIT:240,lambdaResidualFIT:60,coverageFraction:0.8}},
 {caseId:'REFERENCE-DEP-1',
  handComputation:'lambda_ccf=0.1*(100+50)=15 FIT for the shared clock group; pair ECU-A~MEAS-B',
  expected:{totalCommonCauseRateFIT:15,coupledPairs:['ECU-A~MEAS-B'],groupCount:2}},
 {caseId:'REFERENCE-METRIC-1',
  handComputation:'PMHF=60 residual+15 dependent=75 FIT; spurious=5+10=15 FIT; targets 100/20',
  expected:{residualFIT:60,dependentCommonCauseRateFIT:15,pmhfFIT:75,spuriousTripRateFIT:15,pmhfVerdict:'WITHIN_TARGET',spuriousTripVerdict:'WITHIN_TARGET'}}
]);
export function referenceSafetyFmea(){
 let fmea=createSafetyFmea({analysisId:'REF-FMEDA',item:'Reference virtual controller'});
 fmea=addFailureMode(fmea,{id:'MODE-A',function:'Measure speed',failureMode:'Stuck-low reading',localCause:'Sensor drift',localEffect:'Under-reported speed',endEffect:'Speed limit not applied',severity:7,occurrence:5,detection:3,causes:['Aging element']},0);
 fmea=addFailureMode(fmea,{id:'MODE-B',function:'Actuate brake',failureMode:'No actuation',localCause:'Driver stage open',localEffect:'Brake not applied',endEffect:'Collision hazard',severity:9,occurrence:4,detection:6,causes:['Open circuit']},1);
 return fmedaFromFmea(fmea,[{failureModeId:'MODE-A',failureRateFIT:100,dcClass:'LOW'},{failureModeId:'MODE-B',failureRateFIT:200,dcClass:'MEDIUM'}]);
}
export function referenceDependentModel(){
 let model=createDependentFailureModel({analysisId:'REF-DEP'});
 const resources=[{id:'RES-CLOCK',kind:'clock',name:'Shared clock domain'},{id:'RES-BUS',kind:'bus',name:'Shared bus segment'}];
 const elements=[{id:'ECU-A',name:'Virtual ECU A',failureRateFIT:100,resourceIds:['RES-CLOCK','RES-BUS']},{id:'MEAS-B',name:'Virtual monitor B',failureRateFIT:50,resourceIds:['RES-CLOCK']}];
 for(const r of resources){model={...model,resources:[...model.resources,r],revision:model.revision+1}}
 for(const e of elements){model={...model,elements:[...model.elements,e],revision:model.revision+1}}
 return model;
}
export function referenceMetricInput(){
 return {schema:'zarc-studio.safety-metrics/1',analysisId:'REF-FMEDA',fmeda:referenceSafetyFmea(),dependentCommonCauseRateFIT:15,
  spuriousTripRates:[{id:'DIAG-A',rateFIT:5},{id:'DIAG-B',rateFIT:10}],pmhfTargetFIT:100,spuriousTripTargetFIT:20};
}
// Run the real pipeline for each reference case and compare against the
// hand-computed expectations with exact equality. Failures are recorded, not
// hidden: the report lists every mismatch per case.
export function validateSafetyReferenceCases(){
 const results=REFERENCE_CASES.map(kase=>{
  const mismatches=[];
  let observed=null;
  if(kase.caseId==='REFERENCE-FMEDA-1'){
   const report=fmedaReport(referenceSafetyFmea());
   observed={lambdaTotalFIT:report.lambdaTotalFIT,lambdaDetectedFIT:report.lambdaDetectedFIT,lambdaResidualFIT:report.lambdaResidualFIT,coverageFraction:report.coverageFraction};
  }else if(kase.caseId==='REFERENCE-DEP-1'){
   const report=dependentFailureAnalysis(referenceDependentModel(),0.1);
   observed={totalCommonCauseRateFIT:report.totalCommonCauseRateFIT,coupledPairs:report.coupledPairs,groupCount:report.groups.length};
  }else{
   const report=safetyMetricReport(referenceMetricInput());
   observed={residualFIT:report.residualFIT,dependentCommonCauseRateFIT:report.dependentCommonCauseRateFIT,pmhfFIT:report.pmhfFIT,spuriousTripRateFIT:report.spuriousTripRateFIT,pmhfVerdict:report.pmhfVerdict,spuriousTripVerdict:report.spuriousTripVerdict};
  }
  for(const key of Object.keys(kase.expected)){
   const same=(a,b)=>Array.isArray(b)?JSON.stringify(a)===JSON.stringify(b):a===b;
   if(!Object.hasOwn(observed,key))mismatches.push({field:key,expected:kase.expected[key],observed:null});
   else if(!same(observed[key],kase.expected[key]))mismatches.push({field:key,expected:kase.expected[key],observed:observed[key]});
  }
  return {caseId:kase.caseId,handComputation:kase.handComputation,expected:kase.expected,observed,passed:mismatches.length===0,mismatches};
 });
 return {schema:'zarc-studio.safety-reference-validation/1',caseCount:results.length,allPassed:results.every(r=>r.passed),results,
  review:'INDEPENDENT REVIEW REQUIRED',acceptance:'NOT RUN',limitations:LIMITATIONS};
}
export function safetyReferenceCaseIds(){return REFERENCE_CASES.map(k=>k.caseId)}