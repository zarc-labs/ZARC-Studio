// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S03-13 scene-manipulation benchmark qualification: re-runs the declared
   criteria B1-B5 against tools/scene-manipulation-benchmark.mjs. In-repository
   model-layer depth only; not a Blender-class claim and not product
   acceptance. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {runSceneManipulationBenchmark} from '../tools/scene-manipulation-benchmark.mjs';

test('S03-13 benchmark: every declared criterion is met at the 256-entity limit',()=>{
 const report=runSceneManipulationBenchmark();
 assert.equal(report.item,'S03-13');
 assert.equal(report.provenance,'DELEGATED_AGENT_EXECUTED_2026-12-21');
 for(const [key,value] of Object.entries(report.criteria))assert.match(value,/^MET/,key);
 assert.deepEqual(report.budget.overBudget,[]);
 assert.ok(report.budget.batchMs<=report.budget.batchBudgetMs);
 const build=report.classes.find(c=>c.label==='B1 build-256-entities');
 assert.equal(build.result.entities,256);
 assert.equal(build.result.valid,true);
 const roundTrip=report.classes.find(c=>c.label==='B4 persistence-round-trip');
 assert.equal(roundTrip.result.digestPreserved,true);
 assert.ok(report.limits.some(l=>l.includes('Blender-class')));
});

test('S03-13 benchmark: repeated runs keep the same operation-class structure',()=>{
 const first=runSceneManipulationBenchmark();
 const second=runSceneManipulationBenchmark();
 assert.deepEqual(first.classes.map(c=>c.label),second.classes.map(c=>c.label));
 assert.deepEqual(first.declaredLimits,second.declaredLimits);
 assert.deepEqual(Object.keys(first.criteria),Object.keys(second.criteria));
});
