/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S46-25: project-loading timer. Measures the real admitted project
   load path (lab/project.mjs serializeProject -> parseProject validation) over
   the maximum admitted synthetic project document (128 ECUs, 256 services,
   512 links) on this host. Honest scope: host wall-clock observations labelled
   measured-in-this-environment; declared budgets are comparisons, never
   hardware qualification. The maximum-scale snapshot builder is shared with
   tools/de-arch-scale-benchmark.mjs (mission S46-17). */
import { performance } from 'node:perf_hooks';
import { platform, release, arch, cpus, totalmem } from 'node:os';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { serializeProject, parseProject, MAX_PROJECT_BYTES } from '../lab/project.mjs';
import { buildMaxScaleSnapshot, SCALE_BOUND } from './de-arch-scale-benchmark.mjs';

export const PROJECT_LOAD_LIMITS = Object.freeze({ minRepetitions: 1, maxRepetitions: 50 });

export function runProjectLoadBenchmark({ repetitions = 10, declaredBudgetMs = 2000 } = {}) {
 if (!Number.isSafeInteger(repetitions) || repetitions < PROJECT_LOAD_LIMITS.minRepetitions || repetitions > PROJECT_LOAD_LIMITS.maxRepetitions)
  throw Error('Invalid repetition count (bounded 1-50)');
 if (!Number.isSafeInteger(declaredBudgetMs) || declaredBudgetMs < 1) throw Error('Invalid declared budget');
 const snapshot = buildMaxScaleSnapshot();
 // Document generation is measured separately from the load (parse) path.
 const genStart = performance.now();
 const text = serializeProject(snapshot);
 const generationMs = performance.now() - genStart;
 const bytes = new TextEncoder().encode(text).length;
 if (bytes > MAX_PROJECT_BYTES) throw Error('Maximum-scale project exceeds the admitted document size bound');
 // Warm-up parse, then repeated timed loads of the exact same document.
 parseProject(text);
 const parseSamples = [];
 for (let index = 0; index < repetitions; index++) {
  const start = performance.now();
  const loaded = parseProject(text);
  parseSamples.push(performance.now() - start);
  if (loaded.ecus.length !== SCALE_BOUND.ecus) throw Error('Loaded document lost ECUs');
 }
 // Full load cycle: serialise the loaded document and parse it again.
 const cycleSamples = [];
 for (let index = 0; index < repetitions; index++) {
  const start = performance.now();
  parseProject(serializeProject(parseProject(text)));
  cycleSamples.push(performance.now() - start);
 }
 const sorted = list => [...list].sort((a, b) => a - b);
 const median = list => sorted(list)[Math.ceil(list.length / 2) - 1];
 const parseSorted = sorted(parseSamples);
 const medianMs = median(parseSamples);
 return {
  schema: 'zarc.studio-w6-project-load/1', basis: 'measured-in-this-environment',
  host: { platform: platform(), release: release(), arch: arch(), nodeVersion: process.version, cpuModel: cpus()[0]?.model ?? null, totalMemoryBytes: totalmem() },
  document: { ecus: SCALE_BOUND.ecus, services: SCALE_BOUND.services, links: SCALE_BOUND.links, bytes, maxProjectBytes: MAX_PROJECT_BYTES },
  generationMs,
  parseMs: { samples: parseSamples, medianMs, maxMs: parseSorted.at(-1) },
  fullLoadCycleMs: { samples: cycleSamples, medianMs: median(cycleSamples), maxMs: sorted(cycleSamples).at(-1) },
  repetitions, warmups: 1, deterministic: true,
  budget: { declaredMs: declaredBudgetMs, status: medianMs <= declaredBudgetMs ? 'WITHIN' : 'EXCEEDED', basis: 'declared-budget-vs-measurement' },
  caveat: 'Host wall-clock over the maximum admitted synthetic project document; parse validation is deterministic CPU work. Not a hardware, GPU or physical qualification claim, and not a portable benchmark.',
 };
}

function main() {
 const args = process.argv.slice(2);
 const read = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback; };
 const report = runProjectLoadBenchmark({ repetitions: read('--repetitions', 10), declaredBudgetMs: read('--budget-ms', 2000) });
 const text = JSON.stringify(report, null, 2) + '\n';
 const outIndex = args.indexOf('--out');
 if (outIndex >= 0 && args[outIndex + 1]) { writeFileSync(args[outIndex + 1], text); process.stdout.write('wrote ' + args[outIndex + 1] + '\n'); }
 else process.stdout.write(text);
 if (report.budget.status === 'EXCEEDED') process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
 try { main(); } catch (error) { process.stderr.write(String(error?.message ?? error) + '\n'); process.exitCode = 1; }
}