// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSafetyFmea,validateSafetyFmea,addFailureMode,fmeaTable,riskTier,LIMITATIONS as FMEA_LIMITATIONS} from '../lab/safety-fmea.mjs';
import {createSafetyFmeda,validateSafetyFmeda,fmedaFromFmea,fmedaReport,addFmedaMode,DC_CLASSES} from '../lab/safety-fmeda.mjs';

const mode=(over={})=>({id:'FM-1',function:'Measure speed',failureMode:'Stuck-low reading',localCause:'Sensor drift',localEffect:'Under-reported speed',endEffect:'Speed limit not applied',severity:7,occurrence:5,detection:3,causes:['Aging element'],...over});
const fresh=()=>createSafetyFmea({analysisId:'FMEA-DEMO',item:'Virtual brake controller'});

// SAF-012 tests with hand-computed expectations.
test('SAF-012 FMEA scoring rules are deterministic and hand-computed',()=>{
 const f=addFailureMode(fresh(),mode(),0);
 assert.equal(f.revision,1);
 const table=fmeaTable(f);
 // Hand computation: RPN = 7*5*3 = 105 -> MEDIUM boundary is <=100, so HIGH.
 assert.equal(table.rows[0].rpn,105);
 assert.equal(table.rows[0].tier,'HIGH');
 assert.deepEqual(table.ranking,['FM-1']);
 assert.equal(riskTier(20),'LOW');assert.equal(riskTier(21),'MEDIUM');
 assert.equal(riskTier(100),'MEDIUM');assert.equal(riskTier(101),'HIGH');
 assert.equal(riskTier(300),'HIGH');assert.equal(riskTier(301),'CRITICAL');
 assert.equal(table.acceptance,'NOT RUN');
 assert.match(table.limitations,/not certification/i);
 assert.match(FMEA_LIMITATIONS,/physical qualification is out of scope/i);
});
test('SAF-012 ranking and detection priority order follow documented rules',()=>{
 let f=fresh();
 f=addFailureMode(f,{...mode(),id:'FM-A',severity:9,occurrence:9,detection:9,causes:[]},0); // RPN 729 CRITICAL
 f=addFailureMode(f,{...mode(),id:'FM-B',severity:2,occurrence:2,detection:2,causes:[]},1); // RPN 8 LOW
 f=addFailureMode(f,{...mode(),id:'FM-C',severity:9,occurrence:9,detection:1,causes:[]},2); // RPN 81 MEDIUM, best detection
 const table=fmeaTable(f);
 assert.deepEqual(table.ranking,['FM-A','FM-C','FM-B']);
 // Detection priority: D asc (FM-C D=1), then FM-B D=2, then FM-A D=9.
 assert.deepEqual(table.detectionPriority,['FM-C','FM-B','FM-A']);
 assert.equal(fmeaTable(f).rows.find(r=>r.id==='FM-A').tier,'CRITICAL');
});
test('SAF-012 FMEA refuses invalid scores, duplicates, stale revisions and unknown fields',()=>{
 const f=fresh();
 assert.throws(()=>addFailureMode(f,mode({severity:11}),0),/1\.\.10/);
 assert.throws(()=>addFailureMode(f,mode({detection:0}),0),/1\.\.10/);
 assert.throws(()=>addFailureMode(f,mode({id:'fm-lower'}),0),/invalid or duplicate/);
 assert.throws(()=>addFailureMode(f,{...mode(),approved:true},0),/invalid or duplicate failure mode/);
 const g=addFailureMode(f,mode(),0);
 assert.throws(()=>addFailureMode(g,mode({id:'FM-1'}),1),/duplicate/);
 assert.throws(()=>addFailureMode(g,mode({id:'FM-2'}),0),/stale/);
 assert.throws(()=>validateSafetyFmea({...g,schema:'future'}),/unsupported schema/);
 assert.throws(()=>createSafetyFmea({analysisId:'bad id',item:'x'}),/invalid/);
});

// SAF-013 tests with hand-computed expectations.
test('SAF-013 FMEDA diagnostic coverage math is hand-computed',()=>{
 const fmea=addFailureMode(addFailureMode(fresh(),mode(),0),mode({id:'FM-2',severity:9,occurrence:4,detection:6}),1);
 const fmeda=fmedaFromFmea(fmea,[
  {failureModeId:'FM-1',failureRateFIT:100,dcClass:'LOW'},
  {failureModeId:'FM-2',failureRateFIT:200,dcClass:'MEDIUM'}]);
 assert.equal(DC_CLASSES.LOW,0.6);assert.equal(DC_CLASSES.MEDIUM,0.9);assert.equal(DC_CLASSES.HIGH,0.99);
 const report=fmedaReport(fmeda);
 // Hand computation: detected 100*0.6+200*0.9=60+180=240; residual 40+20=60; total 300; coverage 0.8.
 assert.equal(report.lambdaTotalFIT,300);
 assert.equal(report.lambdaDetectedFIT,240);
 assert.equal(report.lambdaResidualFIT,60);
 assert.equal(report.coverageFraction,0.8);
 assert.deepEqual(report.rows.map(r=>r.id),['FM-1','FM-2']);
 assert.match(report.formulas,/DC LOW=0.60/);
 assert.match(report.limitations,/not certification/i);
});
test('SAF-013 FMEDA supplements must cover every FMEA mode exactly once',()=>{
 let fmea=addFailureMode(fresh(),mode(),0);
 fmea=addFailureMode(fmea,mode({id:'FM-2',severity:3,occurrence:2,detection:2}),1);
 assert.throws(()=>fmedaFromFmea(fmea,[]),/one supplement per/);
 assert.throws(()=>fmedaFromFmea(fmea,[{failureModeId:'FM-1',failureRateFIT:10,dcClass:'LOW'},{failureModeId:'FM-1',failureRateFIT:20,dcClass:'HIGH'}]),/duplicate supplement/);
 assert.throws(()=>fmedaFromFmea(fmea,[{failureModeId:'FM-1',failureRateFIT:10,dcClass:'LOW'},{failureModeId:'FM-9',failureRateFIT:5,dcClass:'LOW'}]),/missing supplement/);
 assert.throws(()=>fmedaFromFmea(fmea,[{failureModeId:'FM-1',failureRateFIT:10,dcClass:'LOW'},{failureModeId:'FM-2',failureRateFIT:5,dcClass:'EXTREME'}]),/coverage class/);
 assert.throws(()=>fmedaFromFmea(fmea,[{failureModeId:'FM-1',failureRateFIT:-1,dcClass:'LOW'},{failureModeId:'FM-2',failureRateFIT:5,dcClass:'LOW'}]),/range/);
 const meda=fmedaFromFmea(fmea,[{failureModeId:'FM-1',failureRateFIT:10,dcClass:'LOW'},{failureModeId:'FM-2',failureRateFIT:5,dcClass:'LOW'}]);
 assert.equal(meda.failureModes[0].severity,7);
 assert.equal(fmedaReport(createSafetyFmeda({analysisId:'EMPTY',item:'x'})).coverageFraction,0);
 const grown=addFmedaMode(meda,{id:'FM-3',function:'f',failureMode:'m',localCause:'c',localEffect:'e',endEffect:'x',severity:3,failureRateFIT:50,dcClass:'HIGH'},2);
 assert.equal(grown.revision,3);
 // Hand computation: residual 10*0.4 + 5*0.4 + 50*0.01 = 4+2+0.5 = 6.5.
 assert.equal(fmedaReport(grown).lambdaResidualFIT,6.5);
 assert.throws(()=>addFmedaMode(grown,{...grown.failureModes[2],id:'FM-4'},2),/stale/);
 assert.throws(()=>validateSafetyFmeda({...meda,approved:true}),/invalid document/);
});