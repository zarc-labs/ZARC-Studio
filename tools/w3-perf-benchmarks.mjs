/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission §46 performance measurement harness. Runs deterministic synthetic
   workloads through the W3 scene/stream/reliability primitives and records
   actual host observations (wall time, process CPU, process memory) in this
   environment only. Every number in a report is labelled:
     measured   — observed on this host during this run
     budget     — a declared target compared against measurement (WITHIN/EXCEEDED)
     estimated  — a declared planning figure, never presented as measurement
   Nothing here measures a GPU, claims a frame rate, or qualifies hardware. */
import { performance } from 'node:perf_hooks';
import { platform, release, arch, cpus, totalmem } from 'node:os';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { createSpatialIndex, extractFrustum, cullAabbs, instanceBatches } from '../lab/w3-perf-scene.mjs';
import { createStreamWindow, createLoadCoordinator } from '../lab/w3-perf-stream.mjs';
import { createJournal, replayJournal, sealEnvelope, validateEnvelope } from '../lab/w3-reliability-runtime.mjs';
import { runParameterSweep } from '../lab/simulation-sweep.mjs';
import { Project } from '../lab/domain.mjs';
import { summarizeIntervals } from './performance-harness.mjs';

// The shared harness bounds sample batches at 1024; the W3 workloads record
// longer runs, so percentiles here use the same semantics over a larger
// declared batch. Still plain host wall-clock observation.
function summarizeIntervalsLarge(samples) {
 if (samples.length > 65536) throw Error('Sample batch exceeds the W3 bound');
 const sorted = [...samples].sort((a, b) => a - b);
 const percentile = p => sorted[Math.ceil(p * sorted.length) - 1];
 return { count: sorted.length, minMs: sorted[0], meanMs: sorted.reduce((a, b) => a + b, 0) / sorted.length, p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99), maxMs: sorted.at(-1) };
}

// Deterministic LCG so every run replays the identical synthetic workload.
function lcg(seed) {
 let state = seed >>> 0;
 return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 0x100000000;
}

export function syntheticScene(items, seed = 7) {
 const random = lcg(seed);
 const boxes = [];
 for (let index = 0; index < items; index++) {
  const min = [random() * 1000, random() * 50, random() * 1000];
  boxes.push({ id: `box-${index}`, bounds: { min, max: [min[0] + 2 + random() * 8, min[1] + 2, min[2] + 2 + random() * 8] } });
 }
 return boxes;
}

export function runSceneWorkload({ items = 2000, queries = 500, budgetP95QueryMs = null } = {}) {
 if (!Number.isSafeInteger(items) || items < 1 || items > 20000) throw Error('Invalid scene size');
 if (!Number.isSafeInteger(queries) || queries < 1 || queries > 5000) throw Error('Invalid query count');
 const boxes = syntheticScene(items);
 const bounds = { min: [0, 0, 0], max: [1000, 50, 1000] };
 const index = createSpatialIndex({ bounds, cellSize: 25 });
 const buildStart = performance.now();
 for (const box of boxes) index.insert(box.id, box.bounds);
 const buildMs = performance.now() - buildStart;
 const frustum = extractFrustum({ eye: [500, 25, -50], forward: [0, 0, 1], up: [0, 1, 0], fovYRad: Math.PI / 3, aspect: 16 / 9, near: 0.5, far: 2000 });
 const queryIntervals = [], visibleCounts = [];
 const random = lcg(11);
 for (let query = 0; query < queries; query++) {
  const x = random() * 950, z = random() * 950;
  const start = performance.now();
  const hits = index.query({ min: [x, 0, z], max: [x + 50, 50, z + 50] });
  const culled = cullAabbs(boxes, frustum);
  queryIntervals.push(performance.now() - start);
  visibleCounts.push(culled.visible.length);
 }
 const batches = instanceBatches(boxes.map((box, index2) => ({ id: box.id, geometryKey: `kit-${index2 % 16}` })));
 const interval = queries <= 1024 ? summarizeIntervals(queryIntervals) : summarizeIntervalsLarge(queryIntervals);
 return {
  workload: 'synthetic-scene-index-and-frustum/1', basis: 'measured-in-this-environment',
  items, queries, buildMs,
  queryIntervalMs: interval,
  meanVisiblePerFrame: visibleCounts.reduce((a, b) => a + b, 0) / visibleCounts.length,
  instancedBatches: batches.length,
  budget: { declaredP95QueryMs: budgetP95QueryMs, status: budgetP95QueryMs === null ? 'NOT SET' : interval.p95Ms <= budgetP95QueryMs ? 'WITHIN' : 'EXCEEDED', basis: budgetP95QueryMs === null ? 'simulated-budget-unset' : 'declared-budget' },
  caveat: 'Host wall-clock over synthetic geometry; not renderer FPS and not hardware qualification.',
 };
}

export function runStreamWorkload({ chunks = 4000, capacity = 64, budgetMeanLoadMs = null } = {}) {
 if (!Number.isSafeInteger(chunks) || chunks < 1 || chunks > 100000) throw Error('Invalid chunk count');
 if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 4096) throw Error('Invalid capacity');
 let loads = 0;
 const window = createStreamWindow({ capacity, load: key => { loads++; return `chunk:${key}`; } });
 const intervals = [];
 for (let index = 0; index < chunks; index++) {
  // Sequential scan plus local reuse: the pattern a texture/data stream shows.
  const key = `tile-${Math.floor(index / 4)}`;
  const start = performance.now();
  window.touch(key);
  intervals.push(performance.now() - start);
 }
 const coordinator = createLoadCoordinator({ concurrency: 4 });
 for (let index = 0; index < Math.min(chunks, 128); index++) coordinator.enqueue({ id: `asset-${index}`, priority: index % 5, deadlineMs: 1000, at: 0 });
 const pumpStart = performance.now();
 let pumps = 0;
 while (coordinator.snapshot().queued.length) { coordinator.pump({ now: pumps * 10, load: id => `payload:${id}` }); pumps++; }
 const pumpMs = performance.now() - pumpStart;
 const interval = chunks <= 1024 ? summarizeIntervals(intervals) : summarizeIntervalsLarge(intervals);
 return {
  workload: 'bounded-stream-window-and-coordinator/1', basis: 'measured-in-this-environment',
  chunks, capacity, loaderInvocations: loads, evictions: window.stats().evictions,
  touchIntervalMs: interval, coordinatorPumps: pumps, coordinatorMs: pumpMs,
  budget: { declaredMeanLoadMs: budgetMeanLoadMs, status: budgetMeanLoadMs === null ? 'NOT SET' : interval.meanMs <= budgetMeanLoadMs ? 'WITHIN' : 'EXCEEDED', basis: budgetMeanLoadMs === null ? 'simulated-budget-unset' : 'declared-budget' },
  caveat: 'In-memory model workload; no texture upload, IO or GPU behaviour is measured.',
 };
}

export function runReliabilityWorkload({ records = 2000 } = {}) {
 if (!Number.isSafeInteger(records) || records < 1 || records > 50000) throw Error('Invalid record count');
 const journal = createJournal({ limit: records + 1 });
 const appendStart = performance.now();
 for (let index = 0; index < records; index++) journal.append({ step: index, value: (index * 31) % 97 });
 const appendMs = performance.now() - appendStart;
 const snapshot = journal.snapshot();
 const replayStart = performance.now();
 const result = replayJournal(snapshot);
 const replayMs = performance.now() - replayStart;
 // Torn-write simulation: corrupt the final record and prove recovery truncates.
 const corrupted = { ...snapshot, records: snapshot.records.map((record, index) => index === records - 1 ? { ...record, checksum: 'deadbeef' } : record) };
 const recovered = replayJournal(corrupted);
 const sealed = sealEnvelope({ records });
 const validated = validateEnvelope(sealed);
 if (result.replayed !== records || recovered.replayed !== records - 1 || !recovered.truncated || validated.payload.records !== records) {
  throw Error('Reliability workload self-check failed');
 }
 const memoryAfter = process.memoryUsage();
 return {
  workload: 'journal-append-replay-and-torn-write/1', basis: 'measured-in-this-environment',
  records, appendMs, replayMs,
  recoveredRecords: recovered.replayed, truncationDiagnostic: recovered.diagnostics[0]?.kind ?? null,
  heapUsedBytes: memoryAfter.heapUsed,
  budget: { status: 'NOT SET', basis: 'simulated-budget-unset', declaredMs: null },
  caveat: 'In-memory journal; checksum is a consistency guard, not a cryptographic claim.',
 };
}

/* Mission S46-05: worker-thread isolation for offline simulation analysis. The
   same bounded reference-model sweep runs on the main thread and inside an
   isolated worker thread; the results must be identical and the overhead is
   measured on this host. Simulated reference model only; no physical claims. */
export function runWorkerIsolationWorkload({ inputs = 100, axes = { mass: [1200, 1500] } } = {}) {
 if (!Number.isSafeInteger(inputs) || inputs < 1 || inputs > 2000) throw Error('Invalid worker workload size');
 const project = new Project().snapshot();
 const scenario = Array.from({ length: inputs }, () => ({ throttle: 0.5, brake: 0, steering: 0 }));
 const configuration = { project, seed: 1, hardware: {}, inputs: scenario, axes, vehicleModel: 'legacy' };
 const mainStart = performance.now();
 const mainResult = runParameterSweep(configuration);
 const mainMs = performance.now() - mainStart;
 return new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./w3-analysis-worker.mjs', import.meta.url), { workerData: configuration });
  const start = performance.now();
  worker.once('message', message => {
   const workerMs = performance.now() - start;
   worker.terminate();
   if (!message?.ok) { reject(Error('Worker analysis failed: ' + message?.error)); return; }
   const equivalent = JSON.stringify(message.result) === JSON.stringify(mainResult);
   resolve({
    workload: 'worker-isolated-simulation-analysis/1', basis: 'measured-in-this-environment',
    inputs, mainThreadMs: mainMs, workerThreadMs: workerMs,
    isolationOverheadMs: workerMs - mainMs, resultsEquivalent: equivalent,
    runs: mainResult.runs.length, sourceKind: mainResult.sourceKind,
    caveat: 'Offline reference-model sweep in an isolated thread; not physical execution or hardware qualification.',
   });
  });
  worker.once('error', error => { worker.terminate(); reject(error); });
 });
}

export function runBenchmarkSuite({ items = 500, queries = 100, chunks = 1000, capacity = 64, records = 1000, budgets = {} } = {}) {
 const memoryBefore = process.memoryUsage();
 const cpuBefore = process.cpuUsage();
 const started = performance.now();
 const workloads = [
  runSceneWorkload({ items, queries, budgetP95QueryMs: budgets.sceneP95QueryMs ?? null }),
  runStreamWorkload({ chunks, capacity, budgetMeanLoadMs: budgets.streamMeanLoadMs ?? null }),
  runReliabilityWorkload({ records }),
 ];
 const elapsedMs = performance.now() - started;
 const cpu = process.cpuUsage(cpuBefore);
 const memoryAfter = process.memoryUsage();
 return {
  schema: 'zarc.studio-w3-perf-benchmarks/1',
  basis: 'measured-in-this-environment',
  host: { platform: platform(), release: release(), arch: arch(), nodeVersion: process.version, cpuModel: cpus()[0]?.model ?? null, totalMemoryBytes: totalmem() },
  elapsedMs,
  cpuUserUs: cpu.user, cpuSystemUs: cpu.system,
  heapGrowthBytes: memoryAfter.heapUsed - memoryBefore.heapUsed,
  workloads,
  targets: 'Declared budgets are compared against measurement; unset budgets stay NOT SET. No hardware or physical qualification is asserted anywhere.',
  limitations: [
   'Wall-clock and process counters include harness overhead and all threads.',
   'Synthetic workloads only; no renderer, GPU, network or physical device is exercised.',
   'Memory figures are process snapshots, not per-workload allocation peaks.',
   'Results describe this run on this host; they are not portable benchmarks.',
  ],
 };
}

function main() {
 const args = process.argv.slice(2);
 const report = runBenchmarkSuite();
 process.stdout.write(JSON.stringify(report, null, 2) + '\n');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
 try { main(); } catch (error) { process.stderr.write(String(error?.message ?? error) + '\n'); process.exitCode = 1; }
}