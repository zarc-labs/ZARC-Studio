/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S46-17: large-model scale-bound performance measurement over
   architecture-model / topology validation. The scale bound is the declared
   domain boundary itself (128 ECUs, 256 services, 512 links): the maximum
   model the validator admits. Timings are host observations on this run,
   labelled measured-in-this-environment; declared budgets are comparisons,
   never hardware qualification. */
import { performance } from 'node:perf_hooks';
import { platform, release, arch, cpus, totalmem } from 'node:os';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { template } from '../lab/domain.mjs';
import { inspectArchitecture } from '../lab/architecture-model.mjs';
import { inspectArchitecture as inspectTopology } from '../lab/architecture-topology.mjs';

export const SCALE_BOUND = Object.freeze({ ecus: 128, services: 256, links: 512 });

// Builds the maximum admitted architecture: every declared domain limit at its
// ceiling, a dependency chain over services, a network ring plus power links
// over the ECU set. Deterministic; no randomness.
export function buildMaxScaleSnapshot() {
 const base = template();
 const ecus = [...base.ecus];
 for (let i = ecus.length; i < SCALE_BOUND.ecus; i++) {
  ecus.push({ id: 'ecu-' + i, name: 'scale controller ' + i,
   xyz: [(i % 20) - 10, 0.6, (Math.floor(i / 20) % 20) - 10],
   cpu: 10000, cost: 1000, enabled: true, capabilities: ['simulation'] });
 }
 const services = [...base.services];
 for (let i = services.length; i < SCALE_BOUND.services; i++) {
  services.push({ id: 'svc-' + i, name: 'scale service ' + i, signal: 'signal-' + i, unit: '1',
   cpu: 2, ecu: 'ecu-' + (i % ecus.length), version: '1.0.0',
   requires: services.length ? [services[services.length - 1].id] : [] });
 }
 const links = [];
 for (let i = 0; i < SCALE_BOUND.links; i++) {
  const from = 'ecu-' + (i % ecus.length), to = 'ecu-' + ((i + 1) % ecus.length);
  links.push({ from, to, kind: i % 4 === 3 ? 'power' : 'network' });
 }
 return { ...base, ecus, services, links };
}

export function runArchScaleBenchmark({ repetitions = 5, declaredBudgetMs = 5000 } = {}) {
 if (!Number.isSafeInteger(repetitions) || repetitions < 1 || repetitions > 20) throw Error('Invalid repetition count');
 if (!Number.isSafeInteger(declaredBudgetMs) || declaredBudgetMs < 1) throw Error('Invalid declared budget');
 const snapshot = buildMaxScaleSnapshot();
 const warm = inspectArchitecture(snapshot);
 const samples = [];
 let topologyMs = 0;
 for (let index = 0; index < repetitions; index++) {
  const start = performance.now();
  const report = inspectArchitecture(snapshot);
  samples.push(performance.now() - start);
  if (index === 0) {
   const topoStart = performance.now();
   inspectTopology(snapshot);
   topologyMs = performance.now() - topoStart;
  }
  if (JSON.stringify(report) !== JSON.stringify(warm)) throw Error('Non-deterministic architecture inspection');
 }
 const sorted = [...samples].sort((a, b) => a - b);
 const median = sorted[Math.ceil(sorted.length / 2) - 1];
 return {
  schema: 'zarc.studio-w6-arch-scale/1', basis: 'measured-in-this-environment',
  host: { platform: platform(), release: release(), arch: arch(), nodeVersion: process.version, cpuModel: cpus()[0]?.model ?? null, totalMemoryBytes: totalmem() },
  scaleBound: SCALE_BOUND, model: { ecus: snapshot.ecus.length, services: snapshot.services.length, links: snapshot.links.length },
  repetitions, warmups: 1,
  inspectionMs: { samples, medianMs: median, maxMs: sorted.at(-1) },
  topologyProjectionMs: topologyMs,
  deterministic: true,
  budget: { declaredMs: declaredBudgetMs, status: median <= declaredBudgetMs ? 'WITHIN' : 'EXCEEDED', basis: 'declared-budget-vs-measurement' },
  caveat: 'Host wall-clock over the maximum admitted synthetic architecture; not a hardware, GPU or physical qualification claim.',
 };
}

function main() {
 const args = process.argv.slice(2);
 const outIndex = args.indexOf('--out');
 const report = runArchScaleBenchmark({ repetitions: 5 });
 const text = JSON.stringify(report, null, 2) + '\n';
 if (outIndex >= 0 && args[outIndex + 1]) { writeFileSync(args[outIndex + 1], text); process.stdout.write('wrote ' + args[outIndex + 1] + '\n'); }
 else process.stdout.write(text);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
 try { main(); } catch (error) { process.stderr.write(String(error?.message ?? error) + '\n'); process.exitCode = 1; }
}