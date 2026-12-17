/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { runBenchmarkSuite, runSceneWorkload, runStreamWorkload, runReliabilityWorkload, syntheticScene } from '../tools/w3-perf-benchmarks.mjs';

test('synthetic scene generation is deterministic for a fixed seed', () => {
 const first = syntheticScene(32, 7), second = syntheticScene(32, 7), third = syntheticScene(32, 8);
 assert.deepEqual(first, second);
 assert.notDeepEqual(first, third);
 assert.equal(first.length, 32);
});

test('scene workload measures intervals and leaves unset budgets NOT SET', () => {
 const result = runSceneWorkload({ items: 200, queries: 50 });
 assert.equal(result.basis, 'measured-in-this-environment');
 assert.ok(result.queryIntervalMs.count === 50);
 assert.ok(result.queryIntervalMs.p95Ms >= result.queryIntervalMs.minMs);
 assert.equal(result.budget.status, 'NOT SET');
 assert.equal(result.budget.basis, 'simulated-budget-unset');
 const bounded = runSceneWorkload({ items: 100, queries: 20, budgetP95QueryMs: 1000 });
 assert.equal(bounded.budget.status, 'WITHIN');
 assert.equal(bounded.budget.basis, 'declared-budget');
 assert.throws(() => runSceneWorkload({ items: 0 }), /Invalid scene size/);
 assert.throws(() => runSceneWorkload({ items: 10, queries: 0 }), /Invalid query count/);
});

test('stream workload loads exactly the streamed keys and reports evictions', () => {
 const result = runStreamWorkload({ chunks: 400, capacity: 16 });
 assert.equal(result.loaderInvocations, 100); // 400 chunks over 4-chunk tiles
 assert.equal(result.basis, 'measured-in-this-environment');
 assert.equal(result.budget.status, 'NOT SET');
 assert.ok(result.coordinatorPumps >= 1);
 assert.throws(() => runStreamWorkload({ chunks: 0 }), /Invalid chunk count/);
});

test('reliability workload self-checks replay and torn-write truncation', () => {
 const result = runReliabilityWorkload({ records: 200 });
 assert.equal(result.recoveredRecords, 199);
 assert.equal(result.truncationDiagnostic, 'CHECKSUM_MISMATCH');
 assert.equal(result.basis, 'measured-in-this-environment');
 assert.equal(result.budget.status, 'NOT SET');
 assert.throws(() => runReliabilityWorkload({ records: 0 }), /Invalid record count/);
});

test('suite report labels every basis and asserts no hardware qualification', () => {
 const report = runBenchmarkSuite({ items: 100, queries: 25, chunks: 200, capacity: 8, records: 100 });
 assert.equal(report.schema, 'zarc.studio-w3-perf-benchmarks/1');
 assert.equal(report.basis, 'measured-in-this-environment');
 assert.equal(report.workloads.length, 3);
 assert.ok(report.host.nodeVersion);
 assert.match(report.targets, /No hardware or physical qualification/);
 for (const workload of report.workloads) {
  assert.equal(workload.basis, 'measured-in-this-environment');
  assert.ok(workload.caveat.length > 10);
 }
 const limited = runBenchmarkSuite({ items: 50, queries: 10, chunks: 100, capacity: 4, records: 50, budgets: { sceneP95QueryMs: 5000, streamMeanLoadMs: 5000 } });
 assert.equal(limited.workloads[0].budget.status, 'WITHIN');
 assert.equal(limited.workloads[1].budget.status, 'WITHIN');
});