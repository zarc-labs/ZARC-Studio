/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// DAT-020: synthetic representative large-signal dataset generator and the
// performance benchmark over it (owner decision 10). Not reference-hardware
// qualification; PER-001 stays open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateSignalDataset, estimatedDatasetBytes, datasetSignalStatistics, datasetRandom, DATASET_SCHEMA, DATASET_LIMITS } from '../lab/large-dataset-generator.mjs';
import { runLargeDatasetBenchmark } from '../tools/large-dataset-benchmark.mjs';

test('DAT-020 generator is deterministic for the same seed', () => {
  const a = generateSignalDataset({ signals: 8, samples: 1024, seed: 42, rateHz: 100 });
  const b = generateSignalDataset({ signals: 8, samples: 1024, seed: 42, rateHz: 100 });
  assert.equal(a.schema, DATASET_SCHEMA);
  assert.deepEqual(a.columns, b.columns);
  const c = generateSignalDataset({ signals: 8, samples: 1024, seed: 43, rateHz: 100 });
  assert.notDeepEqual(a.columns, c.columns);
});

test('DAT-020 generator honours declared scale, bounds and ranges', () => {
  const dataset = generateSignalDataset({ signals: 16, samples: 4096, seed: 1, rateHz: 50 });
  assert.equal(dataset.signalCount, 16);
  assert.equal(dataset.sampleCount, 4096);
  assert.equal(dataset.columns.length, 16);
  dataset.columns.forEach((column, index) => {
    const definition = dataset.definitions[index];
    assert.equal(column.length, 4096);
    for (const value of column) {
      assert.ok(Number.isFinite(value));
      assert.ok(value >= definition.min && value <= definition.max, 'value outside declared range');
    }
  });
  assert.ok(estimatedDatasetBytes(dataset) > 0);
});

test('DAT-020 generator refuses out-of-bound inputs', () => {
  assert.throws(() => generateSignalDataset({ signals: 0, samples: 100 }), /Signal count/);
  assert.throws(() => generateSignalDataset({ signals: 4, samples: 2 }), /Sample count/);
  assert.throws(() => generateSignalDataset({ signals: 4, samples: 100, seed: -1 }), /Seed/);
  assert.throws(() => generateSignalDataset({ signals: 4, samples: 100, rateHz: 0 }), /Rate/);
  assert.throws(() => estimatedDatasetBytes({ schema: 'other' }), /Invalid dataset/);
  assert.throws(() => datasetSignalStatistics(null), /Invalid dataset/);
});

test('DAT-020 multi-megabyte scale is reachable within the admitted bound', () => {
  // The documented representative scale used by the benchmark tool.
  const bytes = estimatedDatasetBytes(generateSignalDataset({ signals: DATASET_LIMITS.signals / 8, samples: 20000, seed: 7 }));
  assert.ok(bytes > 1024 * 1024, 'representative scale should exceed 1 MB');
});

test('DAT-020 statistics describe every signal', () => {
  const dataset = generateSignalDataset({ signals: 6, samples: 512, seed: 3 });
  const statistics = datasetSignalStatistics(dataset);
  assert.equal(statistics.length, 6);
  for (const row of statistics) {
    assert.equal(row.samples, 512);
    assert.ok(row.min <= row.mean && row.mean <= row.max);
  }
});

test('DAT-020 LCG helper is bounded and repeatable', () => {
  const a = datasetRandom(9), b = datasetRandom(9);
  assert.equal(a(), b());
  assert.ok(a() >= 0 && a() < 1);
});

test('DAT-020 benchmark runs the documented legs and reports honestly', () => {
  const report = runLargeDatasetBenchmark({ signals: 8, samples: 2048, seed: 5 });
  assert.equal(report.deterministic, true);
  assert.ok(report.phases.generateMs >= 0 && report.phases.statisticsMs >= 0 && report.phases.analysisMs >= 0);
  assert.equal(report.analysis.signalsAnalysed, 8);
  assert.match(report.caveat, /not reference-hardware qualification/i);
  assert.equal(report.basis, 'measured-in-this-environment');
});