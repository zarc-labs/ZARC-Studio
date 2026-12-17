/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Owner decision 10 (DAT-020): performance verification over a synthetic
   representative large automotive dataset. Generates a documented multi-MB
   deterministic signal dataset (lab/large-dataset-generator.mjs), then runs
   measurement/analysis performance legs against it with the existing harness
   discipline (tools/performance-harness.mjs summarizeIntervals) and records
   host observations labelled measured-in-this-environment. This is NOT
   reference-hardware qualification — PER-001 stays open — and no customer or
   OEM data is used. */
import { performance } from 'node:perf_hooks';
import { platform, release, arch, cpus, totalmem } from 'node:os';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { generateSignalDataset, datasetSignalStatistics, estimatedDatasetBytes, DATASET_LIMITS } from '../lab/large-dataset-generator.mjs';
import { summarizeIntervals } from './performance-harness.mjs';

export const DATASET_BENCH_LIMITS = Object.freeze({
  defaultSignals: 48, defaultSamples: 40000, defaultSeed: 1, defaultRateHz: 100,
  maxStatisticsSignals: 256,
});

export function runLargeDatasetBenchmark({ signals = DATASET_BENCH_LIMITS.defaultSignals, samples = DATASET_BENCH_LIMITS.defaultSamples, seed = DATASET_BENCH_LIMITS.defaultSeed, rateHz = DATASET_BENCH_LIMITS.defaultRateHz } = {}) {
  // Deterministic self-check at a smaller scale: identical inputs must replay.
  const probeA = generateSignalDataset({ signals: 4, samples: 512, seed, rateHz });
  const probeB = generateSignalDataset({ signals: 4, samples: 512, seed, rateHz });
  const deterministic = JSON.stringify(probeA.columns) === JSON.stringify(probeB.columns);
  if (!deterministic) throw Error('Dataset generator is not deterministic for the same seed');

  const generateStart = performance.now();
  const dataset = generateSignalDataset({ signals, samples, seed, rateHz });
  const generateMs = performance.now() - generateStart;
  const estimatedBytes = estimatedDatasetBytes(dataset);

  const statisticsStart = performance.now();
  const statistics = datasetSignalStatistics(dataset);
  const statisticsMs = performance.now() - statisticsStart;

  // Analysis leg: per-column scan over consecutive deltas (a bounded, honest
  // summary pass) plus the shared harness interval summary over one column.
  const analysisStart = performance.now();
  let deltaSamples = 0;
  const intervals = [];
  const column = dataset.columns[0];
  for (let index = 1; index < column.length; index++) { intervals.push(Math.abs(column[index] - column[index - 1])); deltaSamples++; }
  for (let index = 1; index < dataset.columns.length; index++) {
    let sum = 0;
    const values = dataset.columns[index];
    for (let sample = 0; sample < values.length; sample++) sum += values[sample];
    deltaSamples += values.length;
    void sum;
  }
  const analysisMs = performance.now() - analysisStart;
  const intervalSummary = summarizeIntervals(intervals.slice(0, 1024));
  const memoryAfter = process.memoryUsage();
  const cpuAfter = process.cpuUsage();
  return {
    schema: 'zarc.studio-large-dataset-benchmark/1', basis: 'measured-in-this-environment',
    host: { platform: platform(), release: release(), arch: arch(), nodeVersion: process.version, cpuModel: cpus()[0]?.model ?? null, totalMemoryBytes: totalmem() },
    dataset: { schema: dataset.schema, seed, rateHz, signals: dataset.signalCount, samples: dataset.sampleCount, estimatedTextBytes: estimatedBytes, generatorLimits: DATASET_LIMITS },
    deterministic,
    phases: { generateMs, statisticsMs, analysisMs },
    analysis: { signalsAnalysed: statistics.length, samplesScanned: deltaSamples, firstColumnDeltaIntervalMs: intervalSummary },
    heapUsedBytes: memoryAfter.heapUsed,
    cpuUserUs: cpuAfter.user, cpuSystemUs: cpuAfter.system,
    caveat: 'Host wall-clock and process counters include harness overhead and all threads; synthetic dataset only. Not reference-hardware qualification (PER-001 stays open), not measured vehicle data, and not a portable benchmark.',
    limitations: [
      'Synthetic representative dataset per owner decision 10; no customer or OEM data.',
      'No declared budget is evaluated here; budgets stay NOT SET until the owner adopts them.',
      'Results describe this run on this host only.',
    ],
  };
}

function main() {
  const args = process.argv.slice(2);
  const read = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback; };
  const report = runLargeDatasetBenchmark({
    signals: read('--signals', DATASET_BENCH_LIMITS.defaultSignals),
    samples: read('--samples', DATASET_BENCH_LIMITS.defaultSamples),
    seed: read('--seed', DATASET_BENCH_LIMITS.defaultSeed),
    rateHz: read('--rate-hz', DATASET_BENCH_LIMITS.defaultRateHz),
  });
  const text = JSON.stringify(report, null, 2) + '\n';
  const outIndex = args.indexOf('--out');
  if (outIndex >= 0 && args[outIndex + 1]) { writeFileSync(args[outIndex + 1], text); process.stdout.write('wrote ' + args[outIndex + 1] + '\n'); }
  else process.stdout.write(text);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { main(); } catch (error) { process.stderr.write(String(error?.message ?? error) + '\n'); process.exitCode = 1; }
}