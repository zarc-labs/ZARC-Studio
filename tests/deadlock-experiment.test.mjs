/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PER-026: bounded deadlock-detection experiments over core/bus.mjs and the
// reliability runtime, with a watchdog self-test proving the harness can
// demonstrate a real stall.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runDeadlockExperiment, withWatchdog, DEADLOCK_LIMITS } from '../tools/deadlock-experiment.mjs';

test('PER-026 watchdog catches an injected never-resolving task', async () => {
  await assert.rejects(withWatchdog(() => new Promise(() => {}), 50, 'injected'), error => error.code === 'DEADLOCK_SUSPECTED');
  const settled = await withWatchdog(async () => 'ok', 500, 'settled');
  assert.equal(settled, 'ok');
});

test('PER-026 watchdog refuses invalid windows', () => {
  assert.throws(() => withWatchdog(async () => {}, 0, 'x'), /watchdog window/);
  assert.throws(() => withWatchdog(async () => {}, DEADLOCK_LIMITS.watchdogMs[1] + 1, 'x'), /watchdog window/);
});

test('PER-026 bounded experiments run clean or report demonstrated deadlocks', async () => {
  const report = await runDeadlockExperiment({ trials: 4, queueLimit: 16, operations: 200, watchdogMs: 5000 });
  assert.equal(report.schema, 'zarc-studio.deadlock-experiment/1');
  assert.equal(report.experiments.watchdogSelfTest, 'PASS');
  assert.equal(report.experiments.busReentrantPublish.trialsCompleted, 4);
  assert.equal(report.experiments.busFailClosedGuards.trialsCompleted, 4);
  assert.equal(report.experiments.reliabilityRuntimeInterleaving.trialsCompleted, 4);
  // The recorded outcome of this wave: zero demonstrated deadlocks, honestly.
  assert.equal(report.deadlocksDemonstrated, 0);
  assert.equal(report.result, 'CLEAN_NO_DEADLOCK_DEMONSTRATED');
  assert.match(report.caveat, /not a universal proof/);
  assert.ok(report.elapsedMs >= 0);
});

test('PER-026 experiment refuses out-of-bound parameters', async () => {
  await assert.rejects(runDeadlockExperiment({ trials: 0 }), /Trial count/);
  await assert.rejects(runDeadlockExperiment({ queueLimit: 0 }), /Queue limit/);
  await assert.rejects(runDeadlockExperiment({ operations: 1e9 }), /Operation count/);
});