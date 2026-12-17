/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W3-SIM-INTEROP — bounded parallel scenario batch execution (mission §18).

   Each scenario runs as an isolated child process of the existing headless
   simulation tool (tools/simulation-headless.mjs), so scenarios execute truly
   in parallel while each stays deterministic and independently seeded. Every
   run is bounded: scenario count, parallelism, output size and wall timeout.
   No network, no remote target and no physical execution is involved. */
import {spawn} from 'node:child_process';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {CODES, expect} from '../core/errors.mjs';

/** Published admission limits for the parallel batch surface. */
export const PARALLEL_BATCH_LIMITS = Object.freeze({
  runs: 16,
  parallelism: Object.freeze({min: 1, max: 4}),
  timeoutMs: Object.freeze({min: 1000, max: 120000, default: 30000}),
  stdoutBytes: 2 * 1024 * 1024
});

const HEADLESS = fileURLToPath(new URL('../tools/simulation-headless.mjs', import.meta.url));

const plain = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const ident = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(value);

function admitScenarios(scenarios) {
  expect(Array.isArray(scenarios) && scenarios.length > 0 && scenarios.length <= PARALLEL_BATCH_LIMITS.runs, CODES.INVALID_INPUT, 'Invalid parallel batch size');
  expect(scenarios.every(s => plain(s) && ident(s.id) && plain(s.document)), CODES.INVALID_INPUT, 'Every scenario needs an id and a document');
  expect(new Set(scenarios.map(s => s.id)).size === scenarios.length, CODES.INVALID_INPUT, 'Duplicate scenario id');
  for (const s of scenarios) {
    const doc = s.document;
    expect(doc.version === 1 && Array.isArray(doc.inputs) && doc.inputs.length > 0 && doc.inputs.length <= 10000, CODES.INVALID_INPUT, 'Scenario document must be a bounded version-1 headless scenario');
    expect(Object.keys(doc).every(k => ['version', 'seed', 'project', 'inputs', 'captureLimit', 'hardware', 'checkpoint', 'emitCheckpoint', 'sweep'].includes(k)), CODES.INVALID_INPUT, 'Scenario document has unsupported keys');
  }
}

function runOne(file, timeoutMs) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [HEADLESS, file], {stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '', stderr = '', settled = false, timedOut = false;
    const bytes = () => Buffer.byteLength(stdout) + Buffer.byteLength(stderr);
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    const finish = status => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        status: timedOut ? 'timeout' : status,
        exitCode: child.exitCode,
        stdout: stdout.slice(0, PARALLEL_BATCH_LIMITS.stdoutBytes),
        error: stderr.slice(0, 4096)
      });
    };
    child.stdout.on('data', chunk => { stdout += chunk; if (bytes() > PARALLEL_BATCH_LIMITS.stdoutBytes) { timedOut = false; child.kill('SIGKILL'); finish('oversized'); } });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', () => finish('spawn-failed'));
    child.on('close', code => finish(code === 0 ? 'ok' : 'failed'));
  });
}

/**
 * Execute admitted headless scenarios in a bounded child-process pool.
 *
 * @param {object} options — {scenarios, parallelism=1, timeoutMs}.
 * @returns {Promise<object>} version-1 batch record, results in scenario order.
 */
export async function runParallelScenarioBatch({scenarios, parallelism = 1, timeoutMs = PARALLEL_BATCH_LIMITS.timeoutMs.default} = {}) {
  admitScenarios(scenarios);
  expect(Number.isInteger(parallelism) && parallelism >= PARALLEL_BATCH_LIMITS.parallelism.min && parallelism <= PARALLEL_BATCH_LIMITS.parallelism.max, CODES.INVALID_INPUT, 'Invalid parallelism');
  expect(Number.isInteger(timeoutMs) && timeoutMs >= PARALLEL_BATCH_LIMITS.timeoutMs.min && timeoutMs <= PARALLEL_BATCH_LIMITS.timeoutMs.max, CODES.INVALID_INPUT, 'Invalid timeout');
  const directory = await mkdtemp(join(tmpdir(), 'w3-sim-batch-'));
  try {
    const files = [];
    for (let index = 0; index < scenarios.length; index += 1) {
      const file = join(directory, `scenario-${index}.json`);
      await writeFile(file, JSON.stringify(scenarios[index].document), 'utf8');
      files.push(file);
    }
    const results = new Array(scenarios.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < files.length) {
        const index = cursor;
        cursor += 1;
        const outcome = await runOne(files[index], timeoutMs);
        let result = null;
        if (outcome.status === 'ok') {
          try { result = JSON.parse(outcome.stdout); } catch { outcome.status = 'failed'; outcome.error = 'Headless tool emitted non-JSON output'; }
        }
        results[index] = {id: scenarios[index].id, index, status: outcome.status, exitCode: outcome.exitCode, result, error: outcome.error || null};
      }
    };
    await Promise.all(Array.from({length: Math.min(parallelism, scenarios.length)}, worker));
    const ok = results.filter(r => r.status === 'ok').length;
    return {
      version: 1,
      sourceKind: 'simulated',
      parallel: true,
      parallelism,
      runs: results,
      statistics: Object.freeze({total: scenarios.length, ok, failed: scenarios.length - ok}),
      isolation: 'one child process per scenario via tools/simulation-headless.mjs; each run deterministically seeded',
      limitations: Object.freeze(['Local child processes only; no remote or physical execution', 'Timeout and output bounds are admission limits, not performance claims'])
    };
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
}