/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runParallelScenarioBatch, PARALLEL_BATCH_LIMITS} from '../lab/w3-sim-batch.mjs';

const scenarioDocument = seed => ({version: 1, seed, inputs: [{throttle: 0.5}, {throttle: 0.6}, {brake: 0.2}], captureLimit: 0});

test('parallel batch executes scenarios in isolated child processes', async () => {
  const batch = await runParallelScenarioBatch({
    scenarios: [
      {id: 'alpha', document: scenarioDocument(1)},
      {id: 'beta', document: scenarioDocument(2)}
    ],
    parallelism: 2
  });
  assert.equal(batch.parallel, true);
  assert.equal(batch.statistics.total, 2);
  assert.equal(batch.statistics.ok, 2);
  assert.deepEqual(batch.runs.map(r => r.id), ['alpha', 'beta']);
  for (const run of batch.runs) {
    assert.equal(run.status, 'ok');
    assert.equal(run.result.version, 1);
    assert.equal(run.result.final.clock.ticks, 3);
  }
});

test('parallel and sequential batches produce identical deterministic results', async () => {
  const scenarios = [
    {id: 's1', document: scenarioDocument(7)},
    {id: 's2', document: scenarioDocument(8)},
    {id: 's3', document: scenarioDocument(9)}
  ];
  const parallel = await runParallelScenarioBatch({scenarios, parallelism: 3});
  const sequential = await runParallelScenarioBatch({scenarios, parallelism: 1});
  assert.equal(parallel.statistics.ok, 3);
  assert.deepEqual(
    parallel.runs.map(r => r.result),
    sequential.runs.map(r => r.result)
  );
  assert.deepEqual(parallel.runs[0].result.frames, []);
  assert.equal(parallel.runs[0].result.dropped, 3);
});

test('parallel batch refuses malformed scenarios and out-of-domain settings', async () => {
  await assert.rejects(() => runParallelScenarioBatch({scenarios: []}), /batch size/);
  await assert.rejects(() => runParallelScenarioBatch({scenarios: Array.from({length: PARALLEL_BATCH_LIMITS.runs + 1}, (_, i) => ({id: 's' + i, document: scenarioDocument(i)}))}), /batch size/);
  await assert.rejects(() => runParallelScenarioBatch({scenarios: [{id: 'x', document: {version: 2, inputs: [{}]}}]}), /version-1/);
  await assert.rejects(() => runParallelScenarioBatch({scenarios: [{id: 'x', document: scenarioDocument(1)}], parallelism: 0}), /parallelism/);
  await assert.rejects(() => runParallelScenarioBatch({scenarios: [{id: 'x', document: scenarioDocument(1)}], timeoutMs: 5}), /timeout/);
  await assert.rejects(() => runParallelScenarioBatch({scenarios: [{id: 'x', document: scenarioDocument(1)}, {id: 'x', document: scenarioDocument(2)}]}), /Duplicate/);
});