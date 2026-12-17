// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSafetyMechanismModel,validateSafetyMechanismModel,addEcu,addMechanism,mechanismCoverageReport,MECHANISM_KINDS} from '../lab/safety-mechanisms.mjs';
import {createDependentFailureModel,dependentFailureAnalysis,RESOURCE_KINDS} from '../lab/safety-dependent-failure.mjs';

const ecu={id:'ECU-1',name:'Virtual steering ECU',function:'Steer by wire',states:['S-OK','S-DEGRADED','S-FAULT','S-IDLE']};
const fresh=()=>createSafetyMechanismModel({modelId:'MECH-DEMO',projectId:'SAF-DEMO'});

// SAF-011 tests with hand-computed state coverage.
test('SAF-011 mechanism state coverage is hand-computed',()=>{
 let m=fresh();
 m=addEcu(m,ecu,0);
 const wd={id:'MECH-WD',name:'Programming watchdog',kind:'watchdog',ecuId:'ECU-1',coveredStates:['S-FAULT','S-IDLE'],diagnosticCoverage:0.9,activation:'Continuous'};
 const pl={id:'MECH-PL',name:'Signal plausibility',kind:'plausibility',ecuId:'ECU-1',coveredStates:['S-DEGRADED'],diagnosticCoverage:0.75,activation:'Per cycle'};
 m=addMechanism(m,wd,1);
 m=addMechanism(m,pl,2);
 const report=mechanismCoverageReport(m);
 // Hand computation: covered = {S-FAULT,S-IDLE,S-DEGRADED} = 3 of 4 states -> 75%.
 const row=report.ecus[0];
 assert.equal(row.stateCount,4);
 assert.equal(row.coveredCount,3);
 assert.deepEqual(row.uncoveredStates,['S-OK']);
 assert.equal(row.coveragePercent,75);
 assert.deepEqual(row.mechanisms,['MECH-PL','MECH-WD']);
 assert.deepEqual(row.declaredCoverageRange,[0.75,0.9]);
 assert.deepEqual(report.ecusWithoutMechanisms,[]);
 assert.match(report.limitations,/not certification/i);
});
test('SAF-011 mechanisms refuse unknown kinds, foreign states, bad coverage and stale revisions',()=>{
 let m=addEcu(fresh(),ecu,0);
 assert.throws(()=>addMechanism(m,{id:'MECH-X',name:'x',kind:'magic',ecuId:'ECU-1',coveredStates:[],diagnosticCoverage:0.5,activation:'a'},1),/unknown mechanism kind/);
 assert.throws(()=>addMechanism(m,{id:'MECH-X',name:'x',kind:'watchdog',ecuId:'ECU-9',coveredStates:[],diagnosticCoverage:0.5,activation:'a'},1),/unresolved ECU/);
 assert.throws(()=>addMechanism(m,{id:'MECH-X',name:'x',kind:'watchdog',ecuId:'ECU-1',coveredStates:['S-GHOST'],diagnosticCoverage:0.5,activation:'a'},1),/not declared by ECU/);
 assert.throws(()=>addMechanism(m,{id:'MECH-X',name:'x',kind:'redundancy',ecuId:'ECU-1',coveredStates:[],diagnosticCoverage:1.5,activation:'a'},1),/0\.\.1 range/);
 const g=addMechanism(m,{id:'MECH-X',name:'x',kind:'redundancy',ecuId:'ECU-1',coveredStates:[],diagnosticCoverage:1,activation:'a'},1);
 assert.throws(()=>addMechanism(g,{id:'MECH-Y',name:'y',kind:'watchdog',ecuId:'ECU-1',coveredStates:[],diagnosticCoverage:0.5,activation:'a'},1),/stale/);
 assert.throws(()=>addEcu(g,ecu,2),/duplicate/);
 assert.throws(()=>validateSafetyMechanismModel({...g,approved:true}),/invalid document/);
 // Uncovered ECU is reported, and redundant mechanisms over one state stay deterministic.
 const bare=fresh();
 assert.deepEqual(mechanismCoverageReport(addEcu(bare,ecu,0)).ecusWithoutMechanisms,['ECU-1']);
 assert.deepEqual(mechanismCoverageReport(g).ecus[0].uncoveredStates,['S-DEGRADED','S-FAULT','S-IDLE','S-OK']);
 assert.deepEqual(MECHANISM_KINDS,['watchdog','plausibility','redundancy']);
});

// SAF-015 tests with hand-computed dependent failure rates.
test('SAF-015 CCF beta-factor model is hand-computed',()=>{
 const build=()=>{
  let m=createDependentFailureModel({analysisId:'DEP-DEMO'});
  m={...m,resources:[{id:'RES-CLK',kind:'clock',name:'Shared clock'},{id:'RES-BUS',kind:'bus',name:'Shared bus'},{id:'RES-PWR',kind:'power',name:'Solo power domain'}],revision:3};
  m={...m,elements:[{id:'ECU-A',name:'ECU A',failureRateFIT:100,resourceIds:['RES-CLK','RES-BUS']},{id:'MEAS-B',name:'Monitor B',failureRateFIT:50,resourceIds:['RES-CLK']},{id:'ECU-C',name:'ECU C',failureRateFIT:25,resourceIds:['RES-PWR']}],revision:6};
  return m;
 };
 const report=dependentFailureAnalysis(build(),0.1);
 // Hand computation: RES-CLK group {ECU-A,MEAS-B}: 0.1*(100+50)=15 FIT;
 // RES-BUS single member: 0; RES-PWR single member: 0; total 15.
 assert.equal(report.totalCommonCauseRateFIT,15);
 const clk=report.groups.find(g=>g.resourceId==='RES-CLK');
 assert.deepEqual(clk.members,['ECU-A','MEAS-B']);
 assert.deepEqual(clk.coupledPairs,['ECU-A~MEAS-B']);
 assert.equal(clk.commonCauseRateFIT,15);
 assert.equal(report.groups.find(g=>g.resourceId==='RES-BUS').commonCauseRateFIT,0);
 assert.deepEqual(report.coupledPairs,['ECU-A~MEAS-B']);
 assert.match(report.formula,/beta \* sum/);
 assert.match(report.limitations,/not certification/i);
 assert.deepEqual(RESOURCE_KINDS,['bus','clock','power','thermal','sensor-supply']);
});
test('SAF-015 dependent failure refuses bad beta, unresolved resources and duplicates',()=>{
 let m=createDependentFailureModel({analysisId:'DEP-DEMO'});
 m={...m,resources:[{id:'RES-CLK',kind:'clock',name:'Shared clock'}],revision:1};
 m={...m,elements:[{id:'ECU-A',name:'A',failureRateFIT:10,resourceIds:['RES-CLK']},{id:'ECU-B',name:'B',failureRateFIT:20,resourceIds:['RES-CLK','RES-GHOST']}],revision:3};
 assert.throws(()=>dependentFailureAnalysis(m,0),/\(0,1\] range/);
 assert.throws(()=>dependentFailureAnalysis(m,1.5),/\(0,1\] range/);
 assert.throws(()=>dependentFailureAnalysis(m,'0.1'),/\(0,1\] range/);
 assert.throws(()=>dependentFailureAnalysis(m,0.1),/unresolved resource/);
 const fixed={...m,elements:m.elements.map(e=>({...e,resourceIds:e.resourceIds.filter(r=>r!=='RES-GHOST')}))};
 assert.throws(()=>dependentFailureAnalysis({...fixed,elements:[...fixed.elements,fixed.elements[0]]},0.1),/duplicate element/);
 assert.throws(()=>dependentFailureAnalysis({...fixed,resources:[...fixed.resources,{id:'RES-CLK',kind:'clock',name:'dup'}]},0.1),/duplicate resource/);
 const ok=dependentFailureAnalysis(fixed,0.25);
 assert.equal(ok.totalCommonCauseRateFIT,7.5); // 0.25*(10+20)
 assert.throws(()=>createDependentFailureModel({analysisId:'bad'}),/invalid/);
});