/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* PER-026: bounded deadlock-detection experiments over the queue-based
   structures this repository actually ships: the bounded core Bus
   (core/bus.mjs) and the reliability runtime (lab/w3-reliability-runtime.mjs).
   The experiments are real and bounded: concurrency stress with reentrant
   publish, fail-closed guard probing, interleaved journal/retention/cancellation
   cycling under an async yield, and a watchdog self-test that proves the
   experiment CAN demonstrate a deadlock (an injected never-resolving task is
   caught). If a deadlock is demonstrated it is reported; zero demonstrated is
   a valid recorded outcome when the experiments really ran. Host observations
   only; no hardware claim. */
import { performance } from 'node:perf_hooks';
import { platform, release, arch, cpus, totalmem } from 'node:os';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Bus, MAX_DRAIN } from '../core/bus.mjs';
import { createJournal, replayJournal, createRetentionWindow, createCancellationToken } from '../lab/w3-reliability-runtime.mjs';

export const DEADLOCK_LIMITS = Object.freeze({ minTrials: 1, maxTrials: 32, queueLimits: [1, 1024], operations: [1, 20000], watchdogMs: [10, 30000] });
const check = (ok, message) => { if (!ok) throw new TypeError('Deadlock experiment: ' + message); };

/* Watchdog: race a task against a bounded timer. A task that does not settle
   within the watchdog window is reported as a demonstrated stall. */
export function withWatchdog(task, watchdogMs, label) {
  check(Number.isSafeInteger(watchdogMs) && watchdogMs >= DEADLOCK_LIMITS.watchdogMs[0] && watchdogMs <= DEADLOCK_LIMITS.watchdogMs[1], 'Invalid watchdog window');
  let timer;
  const guard = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error('Deadlock suspected: ' + label + ' did not settle within ' + watchdogMs + ' ms');
      error.code = 'DEADLOCK_SUSPECTED';
      reject(error);
    });
  });
  return Promise.race([Promise.resolve().then(task), guard]).finally(() => clearTimeout(timer));
}

export async function runDeadlockExperiment({ trials = 8, queueLimit = 64, operations = 2000, watchdogMs = 5000 } = {}) {
  check(Number.isSafeInteger(trials) && trials >= DEADLOCK_LIMITS.minTrials && trials <= DEADLOCK_LIMITS.maxTrials, 'Trial count must be 1-' + DEADLOCK_LIMITS.maxTrials);
  check(Number.isSafeInteger(queueLimit) && queueLimit >= DEADLOCK_LIMITS.queueLimits[0] && queueLimit <= DEADLOCK_LIMITS.queueLimits[1], 'Queue limit must be 1-' + DEADLOCK_LIMITS.queueLimits[1]);
  check(Number.isSafeInteger(operations) && operations >= DEADLOCK_LIMITS.operations[0] && operations <= DEADLOCK_LIMITS.operations[1], 'Operation count must be 1-' + DEADLOCK_LIMITS.operations[1]);

  const demonstrated = [];
  const started = performance.now();

  // Experiment 1: bus reentrant-publish stress. A handler publishes back into
  // the same bounded bus while draining; the queue limit and drain budget must
  // keep every trial terminating with visible drop accounting.
  let busTrialsCompleted = 0, busDropsObserved = 0, busIsolatedErrors = 0;
  try {
    await withWatchdog(async () => {
      for (let trial = 0; trial < trials; trial++) {
        const bus = new Bus({ queueLimit });
        let emitted = 0;
        const reentrant = () => { if (emitted < operations) { emitted++; bus.publish('stress', { n: emitted }); } };
        const failing = () => { throw new Error('injected handler failure'); };
        bus.subscribe('stress', reentrant);
        bus.subscribe('stress', failing);
        bus.publish('stress', { seed: trial });
        let guard = 0;
        while (bus.pending > 0 && guard < operations + queueLimit + 8) { bus.drain(MAX_DRAIN); guard++; }
        if (bus.pending !== 0) throw new Error('Bus stress trial ' + trial + ' did not drain');
        if (bus.state.errors < 1) throw new Error('Bus stress trial ' + trial + ' lost the isolated failure record');
        busDropsObserved += bus.state.dropped;
        busIsolatedErrors += bus.state.errors;
        busTrialsCompleted++;
      }
    }, watchdogMs, 'bus reentrant-publish stress');
  } catch (error) { demonstrated.push({ experiment: 'bus-reentrant-publish', reason: String(error?.message ?? error) }); }

  // Experiment 2: fail-closed guard probing. Reset and nested drain during
  // dispatch must be refused (CONFLICT), never hang.
  let guardTrialsCompleted = 0;
  try {
    await withWatchdog(async () => {
      for (let trial = 0; trial < trials; trial++) {
        const bus = new Bus({ queueLimit });
        let refused = { reset: false, drain: false };
        bus.subscribe('guard', () => {
          try { bus.reset(); } catch { refused.reset = true; }
          try { bus.drain(1); } catch { refused.drain = true; }
        });
        bus.publish('guard', { trial });
        bus.drain(MAX_DRAIN);
        if (!refused.reset || !refused.drain) throw new Error('Bus guard trial ' + trial + ' accepted a reentrant reset/drain');
        guardTrialsCompleted++;
      }
    }, watchdogMs, 'bus fail-closed guards');
  } catch (error) { demonstrated.push({ experiment: 'bus-fail-closed-guards', reason: String(error?.message ?? error) }); }

  // Experiment 3: reliability-runtime interleaving. Journal append/replay,
  // retention capture and cancellation cycling with async yields between
  // bounded batches; every phase must settle.
  let reliabilityTrialsCompleted = 0;
  try {
    await withWatchdog(async () => {
      for (let trial = 0; trial < trials; trial++) {
        const appendCount = Math.min(operations, 512);
        const journal = createJournal({ limit: appendCount });
        const retention = createRetentionWindow({ capacity: 4 });
        const token = createCancellationToken();
        for (let index = 0; index < appendCount; index++) {
          journal.append({ step: index, value: (index * 31 + trial) % 97 });
          retention.capture({ trial, index });
          if (index % 64 === 63) { token.throwIfCancelled(); await Promise.resolve(); }
        }
        const replayed = replayJournal(journal.snapshot());
        if (replayed.replayed !== appendCount) throw new Error('Reliability trial ' + trial + ' lost journal records');
        if (token.cancelled()) throw new Error('Reliability trial ' + trial + ' cancelled unexpectedly');
        reliabilityTrialsCompleted++;
      }
    }, watchdogMs, 'reliability-runtime interleaving');
  } catch (error) { demonstrated.push({ experiment: 'reliability-runtime-interleaving', reason: String(error?.message ?? error) }); }

  // Experiment 4: watchdog self-test. Proves the harness demonstrates a real
  // stall: an injected never-resolving task must be caught, and a settled task
  // must pass. Without this the clean result above would be meaningless.
  let watchdogSelfTest = 'FAIL';
  try {
    const stalled = await withWatchdog(() => new Promise(() => {}), 50, 'self-test injected stall').then(() => 'missed', error => error?.code === 'DEADLOCK_SUSPECTED' ? 'caught' : 'wrong-error');
    const settled = await withWatchdog(async () => 'ok', 500, 'self-test settled task');
    watchdogSelfTest = stalled === 'caught' && settled === 'ok' ? 'PASS' : 'FAIL';
  } catch { watchdogSelfTest = 'FAIL'; }
  if (watchdogSelfTest !== 'PASS') demonstrated.push({ experiment: 'watchdog-self-test', reason: 'the experiment cannot demonstrate a stall; the clean result would not be trustworthy' });

  const elapsedMs = performance.now() - started;
  return {
    schema: 'zarc-studio.deadlock-experiment/1', basis: 'measured-in-this-environment',
    host: { platform: platform(), release: release(), arch: arch(), nodeVersion: process.version, cpuModel: cpus()[0]?.model ?? null, totalMemoryBytes: totalmem() },
    parameters: { trials, queueLimit, operations, watchdogMs },
    experiments: {
      busReentrantPublish: { trialsCompleted: busTrialsCompleted, dropsObserved: busDropsObserved, isolatedHandlerErrors: busIsolatedErrors },
      busFailClosedGuards: { trialsCompleted: guardTrialsCompleted },
      reliabilityRuntimeInterleaving: { trialsCompleted: reliabilityTrialsCompleted },
      watchdogSelfTest,
    },
    deadlocksDemonstrated: demonstrated.length,
    demonstrated,
    result: demonstrated.length === 0 && watchdogSelfTest === 'PASS' ? 'CLEAN_NO_DEADLOCK_DEMONSTRATED' : 'DEADLOCK_DEMONSTRATED',
    elapsedMs,
    caveat: 'Bounded in-process experiments over the shipped queue structures; zero demonstrated deadlocks is this run\'s recorded outcome, not a universal proof. Single-threaded JavaScript structures cannot form lock-order cycles, but reentrancy, reentrant drains and unbounded growth were probed for real under a watchdog.',
    acceptance: 'NOT RUN',
  };
}

function main() {
  const args = process.argv.slice(2);
  const read = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback; };
  runDeadlockExperiment({ trials: read('--trials', 8), queueLimit: read('--queue-limit', 64), operations: read('--operations', 2000), watchdogMs: read('--watchdog-ms', 5000) }).then(report => {
    const text = JSON.stringify(report, null, 2) + '\n';
    const outIndex = args.indexOf('--out');
    if (outIndex >= 0 && args[outIndex + 1]) { writeFileSync(args[outIndex + 1], text); process.stdout.write('wrote ' + args[outIndex + 1] + '\n'); }
    else process.stdout.write(text);
    if (report.result !== 'CLEAN_NO_DEADLOCK_DEMONSTRATED') process.exitCode = 2;
  }).catch(error => { process.stderr.write(String(error?.message ?? error) + '\n'); process.exitCode = 1; });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main();