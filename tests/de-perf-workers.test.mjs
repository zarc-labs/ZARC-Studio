/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S46-05: worker-thread isolation for analysis/simulation. The same
   bounded sweep must produce identical results on the main thread and inside
   an isolated worker thread; overhead is measured, never assumed. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runWorkerIsolationWorkload} from '../tools/w3-perf-benchmarks.mjs';

test('worker-thread analysis matches the main thread exactly on this host',async()=>{
  const report=await runWorkerIsolationWorkload({inputs:20});
  assert.equal(report.basis,'measured-in-this-environment');
  assert.equal(report.resultsEquivalent,true);
  assert.equal(report.runs,2);
  assert.equal(report.sourceKind,'simulated');
  assert.ok(report.workerThreadMs>=0);
  assert.match(report.caveat,/reference-model/);
});

test('worker workload bounds refuse oversized requests',()=>{
  assert.throws(()=>runWorkerIsolationWorkload({inputs:0}),/Invalid worker workload size/);
  assert.throws(()=>runWorkerIsolationWorkload({inputs:100000}),/Invalid worker workload size/);
});