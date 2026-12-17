/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S47-02: leak-detection harness test. Exercises tools/de-leak-detect.mjs
   at a small bounded session count and verifies the honest report shape:
   measured-in-this-environment labels, host environment record, per-session
   growth arithmetic and the declared budget verdict. Heap snapshots include GC
   noise; this test proves the harness works and reports honestly — it never
   asserts a leak-freedom claim. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runLeakDetection,LEAK_LIMITS} from '../tools/de-leak-detect.mjs';

test('the leak-detection harness runs bounded sessions and reports honestly',()=>{
  const report=runLeakDetection({sessions:5});
  assert.equal(report.schema,'zarc.studio-w6-leak-detect/1');
  assert.equal(report.basis,'measured-in-this-environment');
  assert.equal(report.sessions,5);
  assert.equal(report.sessionRecords,LEAK_LIMITS.sessionRecords);
  assert.equal(report.budget.verdict,'NOT SET');
  assert.ok(Number.isFinite(report.heapDeltaBytes));
  assert.ok(Number.isFinite(report.perSessionBytes));
  assert.equal(report.perSessionBytes,report.heapDeltaBytes/5);
  assert.ok(report.host.nodeVersion&&report.host.platform&&report.host.arch);
  assert.match(report.caveat,/GC timing noise/);
  // Structural bounds are declared, never implied leak-freedom.
  assert.match(report.caveat,/by construction/);
});

test('the leak-detection harness applies a declared per-session growth budget',()=>{
  const report=runLeakDetection({sessions:3,maxGrowthPerSessionBytes:1_048_576});
  assert.equal(report.budget.maxGrowthPerSessionBytes,1_048_576);
  assert.ok(['WITHIN','EXCEEDED'].includes(report.budget.verdict));
  assert.equal(report.budget.verdict,report.perSessionBytes<=1_048_576?'WITHIN':'EXCEEDED');
  // Out-of-range session counts refuse loudly.
  assert.throws(()=>runLeakDetection({sessions:0}),/Invalid session count/);
  assert.throws(()=>runLeakDetection({sessions:LEAK_LIMITS.maxSessions+1}),/Invalid session count/);
  assert.throws(()=>runLeakDetection({sessions:5,maxGrowthPerSessionBytes:-1}),/Invalid per-session growth budget/);
});