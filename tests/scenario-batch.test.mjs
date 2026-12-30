/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// FP-ST-LAB: direct coverage for lab/scenario-batch.mjs — the module had no
// test naming it. Pins the refusal limbs (batch size, seed shape, sweep range/
// uniqueness), the record-not-throw failure limb, and the comparison limbs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {
  runScenarioBatch, runScenarioParameterSweep, computeRunStatistics,
  compareScenarioResults, BATCH_SCHEMA, SWEEP_SCHEMA, COMPARISON_SCHEMA, BATCH_LIMITS,
} from '../lab/scenario-batch.mjs';
import {validateScenarioDocument} from '../lab/scenario-document.mjs';

const here=fileURLToPath(new URL('.',import.meta.url));
const urban=JSON.parse(readFileSync(here+'../examples/scenarios/w2-urban-intersection.json','utf8'));
const platoon=JSON.parse(readFileSync(here+'../examples/scenarios/w2-platoon-following.json','utf8'));

test('batch: two valid documents complete with isolated reproducible reports',()=>{
  const batch=runScenarioBatch({documents:[urban,platoon]});
  assert.equal(batch.schema,BATCH_SCHEMA);
  assert.equal(batch.completed,2);
  assert.equal(batch.failed,0);
  assert.equal(batch.sourceKind,'simulated');
  assert.ok(batch.totalSteps>0);
  const ids=batch.runs.map(r=>r.report.scenarioId).sort();
  assert.deepEqual(ids,['w2-platoon-following','w2-urban-intersection']);
  // Determinism: identical inputs yield identical step totals and verdicts.
  const again=runScenarioBatch({documents:[urban,platoon]});
  assert.equal(again.totalSteps,batch.totalSteps);
  assert.deepEqual(again.runs.map(r=>r.report.verdict.status),batch.runs.map(r=>r.report.verdict.status));
});

test('batch: explicit uint32 seeds must match the document count',()=>{
  assert.doesNotThrow(()=>runScenarioBatch({documents:[urban],seeds:[7]}));
  assert.throws(()=>runScenarioBatch({documents:[urban,platoon],seeds:[7]}),/Seeds must match/);
  assert.throws(()=>runScenarioBatch({documents:[urban],seeds:[-1]}),/Seeds must match/);
  assert.throws(()=>runScenarioBatch({documents:[urban],seeds:[1.5]}),/Seeds must match/);
  assert.throws(()=>runScenarioBatch({documents:[urban],seeds:[0x1_0000_0000]}),/Seeds must match/);
});

test('batch: empty, oversized and non-array document sets are refused',()=>{
  assert.throws(()=>runScenarioBatch({documents:[]}),/1–8 scenario documents/);
  assert.throws(()=>runScenarioBatch({documents:Array(BATCH_LIMITS.documents+1).fill(urban)}),/1–8 scenario documents/);
  assert.throws(()=>runScenarioBatch({documents:urban}),/1–8 scenario documents/);
  assert.throws(()=>runScenarioBatch({}),/1–8 scenario documents/);
});

test('batch: a bad document is recorded as an error run, never hides the good ones',()=>{
  const broken=structuredClone(urban);broken.version=99; // fails document validation
  const batch=runScenarioBatch({documents:[urban,broken,platoon]});
  assert.equal(batch.completed,2);
  assert.equal(batch.failed,1);
  assert.equal(batch.runs.length,3);
  const failed=batch.runs.find(r=>r.status==='error');
  assert.equal(failed.index,1);
  assert.ok(failed.message.length>0);
});

test('sweep: unknown parameter, empty, duplicate and out-of-range values are refused',()=>{
  assert.throws(()=>runScenarioParameterSweep({document:urban,parameter:'ghost',values:[0]}),/Unknown scenario parameter/);
  assert.throws(()=>runScenarioParameterSweep({document:urban,parameter:'crossingDone',values:[]}),/1–32 values/);
  assert.throws(()=>runScenarioParameterSweep({document:urban,parameter:'crossingDone',values:Array(33).fill(0).map((_,i)=>i/64)}),/1–32 values/);
  assert.throws(()=>runScenarioParameterSweep({document:urban,parameter:'crossingDone',values:[0.2,0.2]}),/Duplicate sweep value/);
  assert.throws(()=>runScenarioParameterSweep({document:urban,parameter:'crossingDone',values:[1.5]}),/outside the parameter range/);
  assert.throws(()=>runScenarioParameterSweep({document:urban,parameter:'crossingDone',values:['0.5']}),/outside the parameter range/);
  const sweep=runScenarioParameterSweep({document:urban,parameter:'crossingDone',values:[0,0.5,1]});
  assert.equal(sweep.schema,SWEEP_SCHEMA);
  assert.equal(sweep.completed,3);
  assert.equal(sweep.failed,0);
  assert.deepEqual(sweep.values,[0,0.5,1]);
  assert.equal(sweep.scenarioId,'w2-urban-intersection');
});

test('statistics: require a completed run report and derive from its own series',()=>{
  assert.throws(()=>computeRunStatistics(null),/completed scenario run report/);
  assert.throws(()=>computeRunStatistics({schema:'other'}),/completed scenario run report/);
  const batch=runScenarioBatch({documents:[urban]});
  const report=batch.runs[0].report;
  const stats=computeRunStatistics(report);
  assert.equal(stats.scenarioId,'w2-urban-intersection');
  assert.equal(stats.steps,report.steps);
  assert.ok(Object.keys(stats.actors).length>0);
  for(const actor of Object.values(stats.actors)){
    assert.ok(actor.samples>0);
    assert.equal(typeof actor.meanSpeed,'number');
    assert.ok(Number.isFinite(actor.maxSpeed));
  }
  assert.deepEqual(stats.violationKinds,{});
});

test('comparison: identical batches MATCH, one-sided scenarios are NOT COMPARED, verdict change is DIFFERENT',()=>{
  assert.throws(()=>compareScenarioResults({runs:null},{runs:[]}),/two batch results/);
  const a=runScenarioBatch({documents:[urban]});
  const b=runScenarioBatch({documents:[urban]});
  const same=compareScenarioResults(a,b);
  assert.equal(same.schema,COMPARISON_SCHEMA);
  assert.equal(same.status,'MATCH');
  const c=runScenarioBatch({documents:[platoon]});
  const oneSided=compareScenarioResults(a,c);
  assert.equal(oneSided.status,'NOT COMPARED');
  assert.equal(oneSided.rows.filter(r=>r.status==='NOT COMPARED').length,2);
  // A mutated current report forces DIFFERENT: the gate can fail.
  const mutated=structuredClone(b);
  mutated.runs[0].report.actualTimeMs+=1000;
  const diff=compareScenarioResults(a,mutated);
  assert.equal(diff.status,'MATCH'); // identity is verdict/events/violations, not timing
  const mutated2=structuredClone(b);
  mutated2.runs[0].report.verdict.status='FAILED';
  const diff2=compareScenarioResults(a,mutated2);
  assert.equal(diff2.status,'DIFFERENT');
  assert.equal(diff2.rows[0].status,'DIFFERENT');
});
