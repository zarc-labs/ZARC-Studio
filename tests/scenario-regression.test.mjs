// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto,createHash} from 'node:crypto';
import {template} from '../lab/domain.mjs';
import {evaluateScenarioAssertions} from '../studio/analysis.mjs';
import {admitScenarioRun,compareScenarioRuns,buildScenarioRegressionPackage,verifyScenarioRegressionPackage} from '../studio/scenario-regression.mjs';
const fixture=(runId,speed=2)=>{const output={version:1,frames:[{fixture:true}],dropped:0,final:{clock:{elapsedMs:100},model:{metadata:{vehicleModel:'si-motion/1'},vehicle:{speed,acceleration:0,position:1,heading:0,energy:.1}}}};return {classification:'Synthetic internal candidate; not formal verification',runId,project:template(),scenario:'custom',segments:[{steps:1}],assertionReview:evaluateScenarioAssertions([{testId:'T-1',field:'speed',min:0,max:10}],output,1),output};};
test('distinct equivalent retained synthetic runs compare without mutation',()=>{
 const a=fixture('a'),b=fixture('b'),before=JSON.stringify([a,b]),r=compareScenarioRuns(a,b);
 assert.equal(r.status,'MATCH');assert.equal(r.retainedFramesMatch,true);assert.equal(r.finalSnapshotMatch,true);assert.equal(r.rows.length,5);assert.equal(r.rows[0].delta,0);assert.equal(r.assertionStatus.current,'PASS');assert.equal(JSON.stringify([a,b]),before);
});
test('changed final values and frame contents are reported, missing is not match',()=>{
 const a=fixture('a'),b=fixture('b',3),r=compareScenarioRuns(a,b);assert.equal(r.status,'DIFFERENT');assert.equal(r.rows[0].delta,1);assert.equal(r.finalSnapshotMatch,false);
 const c=fixture('c');c.output.frames[0].fixture=false;assert.equal(compareScenarioRuns(a,c).retainedFramesMatch,false);assert.equal(compareScenarioRuns(a,c).status,'DIFFERENT');
 const x=fixture('x'),y=fixture('y');delete x.output.final.model.vehicle.heading;delete y.output.final.model.vehicle.heading;assert.equal(compareScenarioRuns(x,y).status,'NOT RUN');
});
test('reject same run, changed configuration or stimuli, inconsistent assertion evidence',()=>{
 const a=fixture('a'),b=fixture('b');assert.throws(()=>compareScenarioRuns(a,a));
 b.project.name='Other';assert.throws(()=>compareScenarioRuns(a,b));b.project.name=a.project.name;
 b.segments=[{steps:1,throttle:.1}];assert.throws(()=>compareScenarioRuns(a,b));b.segments=a.segments;
 b.assertionReview.results[0].actual=99;assert.throws(()=>admitScenarioRun(b));
 const c=fixture('c');c.assertionReview=evaluateScenarioAssertions([{testId:'other',field:'speed',min:0,max:10}],c.output,1);assert.throws(()=>compareScenarioRuns(a,c));
 const d=fixture('d');d.output.dropped=1;assert.throws(()=>admitScenarioRun(d));
});
test('unsigned evidence package binds every embedded UTF-8 record to actual SHA-256',async()=>{
 const pkg=await buildScenarioRegressionPackage(fixture('a'),fixture('b'),webcrypto.subtle);
 assert.equal(pkg.manifest.length,3);for(const row of pkg.manifest){const bytes=Buffer.from(pkg.files[row.name],'utf8');assert.equal(row.bytes,bytes.length);assert.equal(row.sha256,createHash('sha256').update(bytes).digest('hex'));}
 assert.equal(JSON.parse(pkg.files['comparison.json']).status,'MATCH');
 await assert.rejects(()=>buildScenarioRegressionPackage(fixture('a'),fixture('b'),null));
});

test('verify exported unsigned package and refuse altered or missing embedded records',async()=>{
 const pkg=await buildScenarioRegressionPackage(fixture('a'),fixture('b'),webcrypto.subtle);
 const original=JSON.stringify(pkg),review=await verifyScenarioRegressionPackage(pkg,webcrypto.subtle);
 assert.equal(review.integrity,'VERIFIED');assert.equal(review.authenticity,'NOT VERIFIED');assert.equal(review.execution,'NOT VERIFIED');assert.equal(review.acceptance,'NOT RUN');assert.equal(review.comparison.status,'MATCH');assert.equal(JSON.stringify(pkg),original);
 const changed=JSON.parse(original);changed.files['baseline.json']=changed.files['baseline.json'].replace('"speed": 2','"speed": 3');
 await assert.rejects(()=>verifyScenarioRegressionPackage(changed,webcrypto.subtle),/SHA-256 differs/);
 const missing=JSON.parse(original);delete missing.files['current.json'];await assert.rejects(()=>verifyScenarioRegressionPackage(missing,webcrypto.subtle),/Invalid unsigned/);
 const duplicate=JSON.parse(original);duplicate.manifest[2]=duplicate.manifest[0];await assert.rejects(()=>verifyScenarioRegressionPackage(duplicate,webcrypto.subtle),/duplicate/);
 const length=JSON.parse(original);length.manifest[0].bytes++;await assert.rejects(()=>verifyScenarioRegressionPackage(length,webcrypto.subtle),/byte length/);
 await assert.rejects(()=>verifyScenarioRegressionPackage(pkg,null),/unavailable/);
});
test('rehashed inconsistent comparison is refused even when manifest matches',async()=>{
 const pkg=await buildScenarioRegressionPackage(fixture('a'),fixture('b'),webcrypto.subtle);
 const changed=JSON.parse(pkg.files['comparison.json']);changed.status='DIFFERENT';
 const content=JSON.stringify(changed,null,2);pkg.files['comparison.json']=content;
 const entry=pkg.manifest.find(r=>r.name==='comparison.json');entry.bytes=Buffer.byteLength(content);entry.sha256=createHash('sha256').update(content).digest('hex');
 await assert.rejects(()=>verifyScenarioRegressionPackage(pkg,webcrypto.subtle),/recomputed/);
});

test('optional numerical review keeps exact differences and replays its policy',async()=>{
 const base=fixture('a'),policy={speed:{absolute:0.25,relative:0.25}};
 for(const [speed,expected] of [[2.25,'WITHIN'],[2.5,'WITHIN'],[2.51,'OUTSIDE'],[1.49,'OUTSIDE']]){
  const result=compareScenarioRuns(base,fixture('b',speed),policy);
  assert.equal(result.status,'DIFFERENT');
  assert.equal(result.numericReview.status,expected);
  assert.equal(result.numericReview.results[0].limit,0.5);
 }
 const pkg=await buildScenarioRegressionPackage(fixture('a',0),fixture('b',0.25),webcrypto.subtle,policy);
 const verified=await verifyScenarioRegressionPackage(pkg,webcrypto.subtle);
 assert.equal(verified.comparison.numericReview.status,'WITHIN');
 assert.equal(verified.comparison.numericReview.results[0].limit,0.25);
 const missing=fixture('b');
 delete missing.output.final.model.vehicle.heading;
 assert.equal(compareScenarioRuns(base,missing,{heading:{absolute:1,relative:0}}).numericReview.status,'NOT RUN');
 for(const bad of [null,{}, {typo:policy.speed},{speed:{absolute:-1,relative:0}},{speed:{absolute:0,relative:Infinity}}]){
  assert.throws(()=>compareScenarioRuns(base,fixture('b'),bad),/tolerance/);
 }
});
