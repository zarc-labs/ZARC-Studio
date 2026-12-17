/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Owner decision 9 (PER-003): startup performance budgets established as
   measured, documented artifacts derived from the existing de-startup
   benchmark family. Every limit in the artifact is a PROPOSAL derived from
   actual measurements on this host (measured p50/p95 plus a declared margin),
   labelled "proposal until owner product acceptance" — never an adopted
   budget and never reference-hardware qualification (PER-001 stays open).
   The browser-workspace startup leg (tools/de-startup-benchmark.mjs) is
   executed as a child process; when Playwright or Chromium is absent that leg
   refuses loudly and the refusal is recorded honestly instead of inventing a
   number. */
import { execFileSync } from 'node:child_process';
import { platform, release, arch, cpus, totalmem } from 'node:os';
import { writeFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createSignalCatalog } from '../lab/measurement.mjs';
import { runProjectLoadBenchmark } from './de-project-load-benchmark.mjs';

export const STARTUP_BUDGET_LIMITS = Object.freeze({ minRepetitions: 1, maxRepetitions: 10, margin: [1, 4], catalogSignals: 256, browserTimeoutMs: 120000 });
const check = (ok, message) => { if (!ok) throw new TypeError('Startup budgets: ' + message); };

export function percentile(sorted, p) { return sorted[Math.ceil(p * sorted.length) - 1]; }

/* Pure budget derivation and validation logic (unit-tested): from bounded
   measured samples, derive p50/p95/max and a proposed limit. The result is
   always labelled a proposal until owner product acceptance. */
export function deriveStartupBudget({ name, samples, margin = 1.5 } = {}) {
  check(typeof name === 'string' && name.length > 0 && name.length <= 100, 'Invalid family name');
  check(Array.isArray(samples) && samples.length >= 1 && samples.length <= 64, 'Sample count must be 1-64');
  check(samples.every(value => typeof value === 'number' && Number.isFinite(value) && value >= 0), 'Samples must be non-negative finite milliseconds');
  check(typeof margin === 'number' && Number.isFinite(margin) && margin >= STARTUP_BUDGET_LIMITS.margin[0] && margin <= STARTUP_BUDGET_LIMITS.margin[1], 'Margin must be 1-4');
  const sorted = [...samples].sort((a, b) => a - b);
  const p50Ms = percentile(sorted, 0.5), p95Ms = percentile(sorted, 0.95), maxMs = sorted.at(-1);
  return {
    name,
    samples: [...samples],
    measured: { p50Ms, p95Ms, maxMs },
    proposedLimitMs: Math.ceil(p95Ms * margin),
    margin,
    status: 'PROPOSAL',
    label: 'proposal until owner product acceptance',
    basis: 'measured-in-this-environment',
  };
}

export async function runStartupBudgetCampaign({ repetitions = 3, margin = 1.5, browser = true } = {}) {
  check(Number.isSafeInteger(repetitions) && repetitions >= STARTUP_BUDGET_LIMITS.minRepetitions && repetitions <= STARTUP_BUDGET_LIMITS.maxRepetitions, 'Repetition count must be 1-10');
  const { performance } = await import('node:perf_hooks');
  const families = [];

  // Family 1: project load path (de-project-load-benchmark family).
  const load = runProjectLoadBenchmark({ repetitions, declaredBudgetMs: 2000 });
  families.push(deriveStartupBudget({ name: 'project-load-parse', samples: load.parseMs.samples, margin }));

  // Family 2: measurement catalog startup — bounded signal-catalog
  // construction, the shape a studio session performs when its measurement
  // workspace opens.
  const catalogSamples = [];
  const definitions = Array.from({ length: STARTUP_BUDGET_LIMITS.catalogSignals }, (_, index) => ({
    namespace: 'startup.budget', schemaVersion: 1, localId: `signal-${String(index).padStart(3, '0')}`,
    sourceId: 'startup-harness', clockDomain: 'simulation', type: index % 4 === 0 ? 'integer' : 'number',
    unit: index % 4 === 0 ? 'count' : 'm/s', min: 0, max: 1000, staleAfterMs: null,
  }));
  createSignalCatalog(definitions);
  for (let index = 0; index < repetitions; index++) {
    const start = performance.now();
    createSignalCatalog(definitions);
    catalogSamples.push(performance.now() - start);
  }
  families.push(deriveStartupBudget({ name: 'measurement-catalog-startup', samples: catalogSamples, margin }));

  // Family 3: browser-workspace startup leg (de-startup-benchmark family),
  // executed as a child process. Its absence is recorded, never invented.
  if (browser) {
    const tool = fileURLToPath(new URL('./de-startup-benchmark.mjs', import.meta.url));
    try {
      const output = execFileSync(process.execPath, [tool, '--repetitions', '1'], { encoding: 'utf8', timeout: STARTUP_BUDGET_LIMITS.browserTimeoutMs, maxBuffer: 4 * 1024 * 1024 });
      const report = JSON.parse(output);
      families.push(deriveStartupBudget({ name: 'browser-workspace-startup', samples: [report.interactiveReadyMs.medianMs], margin }));
    } catch (error) {
      families.push({
        name: 'browser-workspace-startup', status: 'REFUSED',
        reason: String(error?.message ?? error).split('\n')[0].slice(0, 300),
        label: 'no measured startup number exists for this leg in this environment; the benchmark refuses loudly instead of inventing one',
        basis: 'measured-in-this-environment',
      });
    }
  }

  return {
    schema: 'zarc-studio.startup-budgets/1',
    basis: 'measured-in-this-environment',
    host: { platform: platform(), release: release(), arch: arch(), nodeVersion: process.version, cpuModel: cpus()[0]?.model ?? null, totalMemoryBytes: totalmem() },
    repetitions, margin,
    families,
    status: 'PROPOSAL',
    label: 'Proposed limits are proposals until owner product acceptance (owner decision 9); every value derives from actual measurements on this host. Not adopted budgets and not reference-hardware qualification.',
    limitations: [
      'Host wall-clock includes harness overhead and all threads.',
      'The browser leg requires Playwright and Chromium; its refusal is recorded when they are absent.',
      'No hardware, GPU or ECU qualification is asserted anywhere.',
    ],
    acceptance: 'NOT RUN',
  };
}

function main() {
  const args = process.argv.slice(2);
  const read = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback; };
  runStartupBudgetCampaign({ repetitions: read('--repetitions', 3), margin: read('--margin', 1.5), browser: !args.includes('--no-browser') }).then(report => {
    const text = JSON.stringify(report, null, 2) + '\n';
    const outIndex = args.indexOf('--out');
    if (outIndex >= 0 && args[outIndex + 1]) { writeFileSync(args[outIndex + 1], text); process.stdout.write('wrote ' + args[outIndex + 1] + '\n'); }
    else process.stdout.write(text);
  }).catch(error => { process.stderr.write(String(error?.message ?? error) + '\n'); process.exitCode = 1; });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();