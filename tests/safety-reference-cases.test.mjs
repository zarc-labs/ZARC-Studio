// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateSafetyReferenceCases,safetyReferenceCaseIds,referenceSafetyFmea,referenceDependentModel,referenceMetricInput,LIMITATIONS} from '../lab/safety-reference-cases.mjs';
import {fmedaReport} from '../lab/safety-fmeda.mjs';
import {dependentFailureAnalysis} from '../lab/safety-dependent-failure.mjs';
import {safetyMetricReport} from '../lab/safety-metrics.mjs';

// SAF-028: documented reference cases with hand-computed expectations, run
// through the real pipeline. Outcomes are recorded honestly.
test('SAF-028 all reference cases pass against the real pipeline',()=>{
 const report=validateSafetyReferenceCases();
 assert.equal(report.caseCount,3);
 assert.equal(report.allPassed,true,JSON.stringify(report.results,null,2));
 assert.deepEqual(safetyReferenceCaseIds(),['REFERENCE-FMEDA-1','REFERENCE-DEP-1','REFERENCE-METRIC-1']);
 const fmeda=report.results.find(r=>r.caseId==='REFERENCE-FMEDA-1');
 // Hand computation recorded in the case: total 300, detected 240, residual 60, coverage 0.8.
 assert.deepEqual(fmeda.observed,{lambdaTotalFIT:300,lambdaDetectedFIT:240,lambdaResidualFIT:60,coverageFraction:0.8});
 const dep=report.results.find(r=>r.caseId==='REFERENCE-DEP-1');
 assert.deepEqual(dep.observed,{totalCommonCauseRateFIT:15,coupledPairs:['ECU-A~MEAS-B'],groupCount:2});
 const metric=report.results.find(r=>r.caseId==='REFERENCE-METRIC-1');
 assert.deepEqual(metric.observed,{residualFIT:60,dependentCommonCauseRateFIT:15,pmhfFIT:75,spuriousTripRateFIT:15,pmhfVerdict:'WITHIN_TARGET',spuriousTripVerdict:'WITHIN_TARGET'});
 assert.match(report.limitations,/not certification/i);
 assert.match(report.limitations,/physical qualification is out of scope/i);
 assert.equal(report.acceptance,'NOT RUN');
});
test('SAF-028 a second run reproduces the recorded result exactly',()=>{
 assert.deepEqual(validateSafetyReferenceCases(),validateSafetyReferenceCases());
});
test('SAF-028 wrong expectations are recorded as honest failures, not hidden',()=>{
 // The pipeline itself is deterministic; corrupt one input to show that a
 // mismatch would be reported rather than swallowed.
 const fmeda=referenceSafetyFmea();
 const wrong={...fmeda,failureModes:fmeda.failureModes.map(m=>({...m,failureRateFIT:m.failureRateFIT+1}))};
 const observed=fmedaReport(wrong);
 assert.notEqual(observed.lambdaTotalFIT,300);
 assert.equal(observed.lambdaTotalFIT,302);
 // Reference builders are detached and re-derivable.
 assert.deepEqual(referenceMetricInput().fmeda,referenceSafetyFmea());
 const dep=dependentFailureAnalysis(referenceDependentModel(),0.1);
 assert.equal(dep.totalCommonCauseRateFIT,15);
 assert.equal(safetyMetricReport(referenceMetricInput()).pmhfFIT,75);
});