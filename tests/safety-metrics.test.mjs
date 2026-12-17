// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSafetyFmea,addFailureMode} from '../lab/safety-fmea.mjs';
import {fmedaFromFmea} from '../lab/safety-fmeda.mjs';
import {validateSafetyMetricInput,safetyMetricReport} from '../lab/safety-metrics.mjs';

// SAF-016 tests with hand-computed metric expectations.
const fmeda=()=>{
 let fmea=createSafetyFmea({analysisId:'METRIC-DEMO',item:'Virtual actuation unit'});
 fmea=addFailureMode(fmea,{id:'MODE-A',function:'Measure',failureMode:'Stuck-low',localCause:'Drift',localEffect:'Under-report',endEffect:'Limit missed',severity:7,occurrence:5,detection:3,causes:[]},0);
 fmea=addFailureMode(fmea,{id:'MODE-B',function:'Actuate',failureMode:'No actuation',localCause:'Open',localEffect:'No brake',endEffect:'Hazard',severity:9,occurrence:4,detection:6,causes:[]},1);
 return fmedaFromFmea(fmea,[{failureModeId:'MODE-A',failureRateFIT:100,dcClass:'LOW'},{failureModeId:'MODE-B',failureRateFIT:200,dcClass:'MEDIUM'}]);
};
const input=over=>({schema:'zarc-studio.safety-metrics/1',analysisId:'METRIC-DEMO',fmeda:fmeda(),dependentCommonCauseRateFIT:15,
 spuriousTripRates:[{id:'DIAG-A',rateFIT:5},{id:'DIAG-B',rateFIT:10}],pmhfTargetFIT:100,spuriousTripTargetFIT:20,...over});

test('SAF-016 PMHF and spurious-trip aggregates are hand-computed',()=>{
 const report=safetyMetricReport(input());
 // Hand computation: residual = 100*(1-0.6)+200*(1-0.9) = 40+20 = 60;
 // PMHF = 60 + 15 = 75; spurious = 5 + 10 = 15; targets 100/20 -> both within.
 assert.equal(report.residualFIT,60);
 assert.equal(report.dependentCommonCauseRateFIT,15);
 assert.equal(report.pmhfFIT,75);
 assert.equal(report.spuriousTripRateFIT,15);
 assert.equal(report.pmhfVerdict,'WITHIN_TARGET');
 assert.equal(report.spuriousTripVerdict,'WITHIN_TARGET');
 assert.equal(report.fmedaRevision,2);
 assert.match(report.formulas,/PMHF=residual\+dependentCommonCause/);
 assert.equal(report.verdictMeaning.includes('caller-declared'),true);
 assert.match(report.limitations,/not certification/i);
 // Deterministic rerun.
 assert.deepEqual(safetyMetricReport(input()),report);
});
test('SAF-016 verdicts flip honestly and null targets are declared',()=>{
 const over=safetyMetricReport(input({dependentCommonCauseRateFIT:60}));
 // PMHF = 60 + 60 = 120 > 100 -> EXCEEDS_TARGET.
 assert.equal(over.pmhfFIT,120);
 assert.equal(over.pmhfVerdict,'EXCEEDS_TARGET');
 const spurious=safetyMetricReport(input({spuriousTripTargetFIT:10}));
 assert.equal(spurious.spuriousTripVerdict,'EXCEEDS_TARGET');
 const none=safetyMetricReport(input({pmhfTargetFIT:null,spuriousTripTargetFIT:null}));
 assert.equal(none.pmhfVerdict,'NO TARGET DECLARED');
 assert.equal(none.spuriousTripVerdict,'NO TARGET DECLARED');
});
test('SAF-016 metric input refuses identity mismatch, bad rates and forged fields',()=>{
 assert.throws(()=>validateSafetyMetricInput(input({analysisId:'OTHER'})),/identity differs/);
 assert.throws(()=>validateSafetyMetricInput(input({dependentCommonCauseRateFIT:-1})),/range/);
 assert.throws(()=>validateSafetyMetricInput(input({spuriousTripRates:[{id:'DIAG-A',rateFIT:1},{id:'DIAG-A',rateFIT:2}]})),/duplicate/);
 assert.throws(()=>validateSafetyMetricInput(input({pmhfTargetFIT:'low'})),/range/);
 assert.throws(()=>validateSafetyMetricInput({...input(),approved:true}),/invalid metric input/);
 assert.throws(()=>validateSafetyMetricInput({...input(),fmeda:{...fmeda(),approved:true}}),/invalid document/);
 assert.throws(()=>validateSafetyMetricInput(input({spuriousTripRates:[{id:'x',rateFIT:1}]})),/invalid or duplicate/);
});