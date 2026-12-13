import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto,createHash} from 'node:crypto';
import {template} from '../lab/domain.mjs';
import {evaluateScenarioAssertions} from '../studio/analysis.mjs';
import {admitScenarioRun,compareScenarioRuns,buildScenarioRegressionPackage,inspectScenarioRegressionPackage} from '../studio/scenario-regression.mjs';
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

test('package inspection checks hashes, recomputes comparison and never authenticates execution',async()=>{
 const pkg=await buildScenarioRegressionPackage(fixture('a'),fixture('b'),webcrypto.subtle),original=JSON.stringify(pkg);
 const result=await inspectScenarioRegressionPackage(original,webcrypto.subtle);
 assert.equal(result.integrity,'MATCH');assert.equal(result.sourceAuthentication,'NOT VERIFIED');assert.equal(result.execution,'NOT VERIFIED');assert.equal(result.acceptance,'NOT RUN');assert.equal(result.comparison.status,'MATCH');
 assert.equal(JSON.stringify(pkg),original);
 const changed=structuredClone(pkg);changed.files['baseline.json']=changed.files['baseline.json'].replace('"speed": 2','"speed": 3');
 await assert.rejects(()=>inspectScenarioRegressionPackage(JSON.stringify(changed),webcrypto.subtle),/SHA-256 mismatch/);
 const forged=structuredClone(pkg),comparison=JSON.parse(forged.files['comparison.json']);comparison.status='DIFFERENT';
 forged.files['comparison.json']=JSON.stringify(comparison,null,2);const bytes=Buffer.from(forged.files['comparison.json']);Object.assign(forged.manifest.find(r=>r.name==='comparison.json'),{bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
 await assert.rejects(()=>inspectScenarioRegressionPackage(JSON.stringify(forged),webcrypto.subtle),/recomputed/);
 for(const invalid of [{...pkg,classification:'APPROVED'},{...pkg,files:{...pkg.files,'extra.json':'{}'}},{...pkg,manifest:[pkg.manifest[0],pkg.manifest[0],pkg.manifest[2]]}])await assert.rejects(()=>inspectScenarioRegressionPackage(JSON.stringify(invalid),webcrypto.subtle));
 await assert.rejects(()=>inspectScenarioRegressionPackage(original,null));
});
