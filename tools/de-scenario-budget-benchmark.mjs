/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S46-16: large-scenario budget measurement. Runs the maximum bounded
   reference-model sweep (lab/simulation-sweep.mjs SWEEP_LIMITS: up to 32 runs,
   10 000 total steps, 32 axis values) at the declared ceilings and compares the
   host wall-clock against a declared budget. Honest scope: offline simulated
   reference model only; measured-in-this-environment labels; no hardware, ECU
   or physical qualification, and no invented metric. */
import { performance } from 'node:perf_hooks';
import { platform, release, arch, cpus, totalmem } from 'node:os';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Project } from '../lab/domain.mjs';
import { runParameterSweep, SWEEP_LIMITS } from '../lab/simulation-sweep.mjs';

export const SCENARIO_BUDGET_DEFAULTS = Object.freeze({ declaredBudgetMs: 60000 });

// The largest admitted sweep shape: 8 mass values x 4 drag values = 32 runs,
// each over 312 scenario steps (32 x 312 = 9 984 <= 10 000 total steps).
export function buildMaxScaleSweepInputs(steps) {
 if (!Number.isSafeInteger(steps) || steps < 1 || steps > SWEEP_LIMITS.totalSteps) throw Error('Invalid scenario step count');
 return Array.from({ length: steps }, (_, index) => ({ throttle: index % 2 === 0 ? 0.5 : 0.2, brake: index % 7 === 6 ? 0.4 : 0, steering: 0.05 }));
}

export function runScenarioBudgetBenchmark({ steps = 312, declaredBudgetMs = SCENARIO_BUDGET_DEFAULTS.declaredBudgetMs, repetitions = 3 } = {}) {
 if (!Number.isSafeInteger(repetitions) || repetitions < 1 || repetitions > 10) throw Error('Invalid repetition count');
 if (!Number.isSafeInteger(declaredBudgetMs) || declaredBudgetMs < 1) throw Error('Invalid declared budget');
 const inputs = buildMaxScaleSweepInputs(steps);
 const axes = { mass: [1200, 1400, 1600, 1800, 2000, 2200, 2400, 2600], drag: [0.24, 0.28, 0.32, 0.36] };
 const runs = axes.mass.length * axes.drag.length;
 if (runs * inputs.length > SWEEP_LIMITS.totalSteps) throw Error('Sweep shape exceeds the admitted total-step bound');
 const samples = [];
 let first = null;
 for (let index = 0; index < repetitions; index++) {
  const start = performance.now();
  const report = runParameterSweep({ project: new Project(), seed: 1, hardware: {}, inputs, axes, vehicleModel: 'legacy' });
  samples.push(performance.now() - start);
  if (report.runs.length !== runs) throw Error('Sweep lost runs');
  if (!first) first = report;
  else if (JSON.stringify(report.runs) !== JSON.stringify(first.runs)) throw Error('Non-deterministic sweep');
 }
 const sorted = [...samples].sort((a, b) => a - b);
 const medianMs = sorted[Math.ceil(sorted.length / 2) - 1];
 return {
  schema: 'zarc.studio-w6-scenario-budget/1', basis: 'measured-in-this-environment',
  host: { platform: platform(), release: release(), arch: arch(), nodeVersion: process.version, cpuModel: cpus()[0]?.model ?? null, totalMemoryBytes: totalmem() },
  sweep: { runs, stepsPerRun: inputs.length, totalSteps: runs * inputs.length, axes, limits: SWEEP_LIMITS, sourceKind: first.sourceKind },
  repetitions, deterministic: true,
  wallClockMs: { samples, medianMs, maxMs: sorted.at(-1), perRunMs: medianMs / runs },
  budget: { declaredMs: declaredBudgetMs, status: medianMs <= declaredBudgetMs ? 'WITHIN' : 'EXCEEDED', basis: 'declared-budget-vs-measurement' },
  caveat: 'Offline educational reference-model sweep on this host; synthetic scenario inputs, not measured vehicle performance. Wall-clock timings are host observations, never hardware or ECU qualification claims.',
 };
}

function main() {
 const args = process.argv.slice(2);
 const read = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback; };
 const report = runScenarioBudgetBenchmark({ steps: read('--steps', 312), declaredBudgetMs: read('--budget-ms', SCENARIO_BUDGET_DEFAULTS.declaredBudgetMs), repetitions: read('--repetitions', 3) });
 const text = JSON.stringify(report, null, 2) + '\n';
 const outIndex = args.indexOf('--out');
 if (outIndex >= 0 && args[outIndex + 1]) { writeFileSync(args[outIndex + 1], text); process.stdout.write('wrote ' + args[outIndex + 1] + '\n'); }
 else process.stdout.write(text);
 if (report.budget.status === 'EXCEEDED') process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
 try { main(); } catch (error) { process.stderr.write(String(error?.message ?? error) + '\n'); process.exitCode = 1; }
}