/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S47-01 / S46-28: bounded long-duration soak over the W3 performance
   benchmark suite. Runs the deterministic benchmark workloads repeatedly inside
   a declared wall-clock duration, observes process heap growth per iteration on
   this host, and reports the growth trend with full environment labels.
   Honest scope: bounded runtime, honest durations, measured-in-this-environment
   only. No endurance qualification, no hardware claim, no invented metric. */
import { performance } from 'node:perf_hooks';
import { platform, release, arch, cpus, totalmem } from 'node:os';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { runBenchmarkSuite } from './w3-perf-benchmarks.mjs';

export const SOAK_LIMITS = Object.freeze({ minDurationMs: 5000, maxDurationMs: 600000, defaultDurationMs: 120000, maxIterations: 100000 });

export function runSoak({ durationMs = SOAK_LIMITS.defaultDurationMs, extended = false } = {}) {
 if (!Number.isSafeInteger(durationMs) || durationMs < SOAK_LIMITS.minDurationMs || durationMs > SOAK_LIMITS.maxDurationMs)
  throw Error('Invalid soak duration (bounded 5000-600000 ms)');
 const suite = extended
  ? { items: 2000, queries: 500, chunks: 4000, capacity: 64, records: 2000 }
  : { items: 500, queries: 100, chunks: 1000, capacity: 64, records: 1000 };
 const started = performance.now();
 const iterations = [];
 let iteration = 0;
 while (performance.now() - started < durationMs && iteration < SOAK_LIMITS.maxIterations) {
  const before = process.memoryUsage();
  const iterStart = performance.now();
  const report = runBenchmarkSuite(suite);
  const iterMs = performance.now() - iterStart;
  const after = process.memoryUsage();
  iterations.push({ iteration: iteration + 1, iterMs,
   heapUsedBytes: after.heapUsed, heapGrowthBytes: after.heapUsed - before.heapUsed,
   suiteHeapGrowthBytes: report.heapGrowthBytes, cpuUserUs: report.cpuUserUs });
  iteration += 1;
 }
 if (!iterations.length) throw Error('Soak produced no iterations');
 const growths = iterations.map(x => x.heapGrowthBytes);
 const firstHalf = growths.slice(0, Math.floor(growths.length / 2));
 const secondHalf = growths.slice(Math.ceil(growths.length / 2));
 const mean = list => list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;
 const totalElapsedMs = performance.now() - started;
 return {
  schema: 'zarc.studio-w6-soak/1', basis: 'measured-in-this-environment',
  host: { platform: platform(), release: release(), arch: arch(), nodeVersion: process.version, cpuModel: cpus()[0]?.model ?? null, totalMemoryBytes: totalmem() },
  suite: extended ? 'extended' : 'standard', suiteParameters: suite,
  declaredDurationMs: durationMs, totalElapsedMs, iterations: iterations.length,
  heapGrowth: {
   perIterationBytes: { min: Math.min(...growths), max: Math.max(...growths), mean: mean(growths) },
   firstHalfMeanBytes: mean(firstHalf), secondHalfMeanBytes: mean(secondHalf),
   trend: mean(secondHalf) > mean(firstHalf) * 1.5 && growths.length >= 4 ? 'RISING' : 'STABLE-OR-NOISY',
   totalHeapGrowthBytes: iterations.at(-1).heapUsedBytes - iterations[0].heapUsedBytes,
  },
  caveat: 'Process heap snapshots include GC timing noise and harness overhead; a STABLE-OR-NOISY verdict is not proof of leak-freedom, and RISING is not proof of a leak. Bounded structures (retention windows, bounded journals, LRU windows) cap growth by construction.',
  limitations: [
   'Synthetic deterministic workloads only; no renderer, GPU, network or physical device.',
   'Durations are honest wall-clock bounds on this host; results are not portable benchmarks.',
   'No endurance or hardware qualification is asserted anywhere.',
  ],
 };
}

function main() {
 const args = process.argv.slice(2);
 const read = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback; };
 const report = runSoak({ durationMs: read('--duration-ms', SOAK_LIMITS.defaultDurationMs), extended: args.includes('--extended') });
 const text = JSON.stringify(report, null, 2) + '\n';
 const outIndex = args.indexOf('--out');
 if (outIndex >= 0 && args[outIndex + 1]) { writeFileSync(args[outIndex + 1], text); process.stdout.write('wrote ' + args[outIndex + 1] + '\n'); }
 else process.stdout.write(text);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
 try { main(); } catch (error) { process.stderr.write(String(error?.message ?? error) + '\n'); process.exitCode = 1; }
}