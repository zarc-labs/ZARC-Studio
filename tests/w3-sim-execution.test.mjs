/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EXECUTION_LIMITS, runTimedExecution, runVariableStepSession, runAdaptiveStepSession, runSequentialBatch, createSimulationService} from '../lab/w3-sim-execution.mjs';
import {SimulationEngine} from '../lab/simulation-engine.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {Project} from '../lab/domain.mjs';

const fakeEngine = (stepMs = 100) => {
  const engine = {
    status: 'ready', ticks: 0,
    start() { engine.status = 'running'; },
    step() { engine.ticks += 1; },
    snapshot() { return {clock: {stepMs, ticks: engine.ticks}}; }
  };
  return engine;
};

test('real-time rate maps declared wall deltas one-to-one onto logical steps', () => {
  const engine = fakeEngine();
  const result = runTimedExecution(engine, {wallDeltasMs: [100, 100, 50]});
  assert.equal(result.rateFactor, 1);
  assert.equal(result.steps, 2);
  assert.equal(result.simulationTimeMs, 200);
  assert.equal(result.wallTimeMs, 250);
  assert.equal(result.pendingMs, 50);
  assert.deepEqual(result.timeline.map(f => f.stepsFired), [1, 1, 0]);
  assert.equal(result.statistics.simulationToWallRatio, 0.8);
  assert.equal(result.clockDomains.rendering, null);
});

test('faster-than-real-time fires extra steps from the declared rate', () => {
  const engine = fakeEngine();
  const result = runTimedExecution(engine, {wallDeltasMs: [100, 100], rateFactor: 2});
  assert.equal(result.steps, 4);
  assert.equal(result.simulationTimeMs, 400);
  assert.equal(result.statistics.simulationToWallRatio, 2);
});

test('slower-than-real-time carries the remainder without losing logical time', () => {
  const engine = fakeEngine();
  const result = runTimedExecution(engine, {wallDeltasMs: [100, 100, 100, 100], rateFactor: 0.5});
  assert.equal(result.steps, 2);
  assert.equal(result.pendingMs, 0);
  const second = runTimedExecution(fakeEngine(), {wallDeltasMs: [25, 25, 25, 25], rateFactor: 0.5});
  assert.equal(second.steps, 0);
  assert.equal(second.pendingMs, 50);
});

test('timed execution is deterministic: identical inputs produce identical records', () => {
  const a = runTimedExecution(fakeEngine(), {wallDeltasMs: [100, 33, 67, 250], rateFactor: 1.5});
  const b = runTimedExecution(fakeEngine(), {wallDeltasMs: [100, 33, 67, 250], rateFactor: 1.5});
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test('timed execution refuses invalid schedules and rate factors', () => {
  assert.throws(() => runTimedExecution(fakeEngine(), {wallDeltasMs: []}), /wall-delta/);
  assert.throws(() => runTimedExecution(fakeEngine(), {wallDeltasMs: [-1]}), /finite non-negative/);
  assert.throws(() => runTimedExecution(fakeEngine(), {wallDeltasMs: [100], rateFactor: 0}), /rate factor/i);
  assert.throws(() => runTimedExecution(fakeEngine(), {wallDeltasMs: [100], rateFactor: EXECUTION_LIMITS.rateFactor.max + 1}), /rate factor/i);
  assert.throws(() => runTimedExecution(null, {wallDeltasMs: [100]}), /engine/i);
});

test('timed execution drives a real SimulationEngine end to end', () => {
  const engine = createReferenceSimulation(new Project(), {seed: 11});
  try {
    const result = runTimedExecution(engine, {wallDeltasMs: [100, 100, 100, 100, 100], rateFactor: 1});
    assert.equal(result.steps, 5);
    assert.equal(engine.snapshot().clock.ticks, 5);
    assert.equal(engine.snapshot().clock.elapsedMs, 500);
    assert.equal(result.sourceKind, 'simulated');
  } finally { engine.close(); }
});

test('variable-step session advances a provider by the declared durations only', () => {
  const seen = [];
  const provider = {step(dt, input) { seen.push([dt, input]); return {}; }, snapshot() { return {steps: seen.length}; }};
  const result = runVariableStepSession(provider, {durationsMs: [10, 20, 30]});
  assert.deepEqual(seen, [[10, {}], [20, {}], [30, {}]]);
  assert.equal(result.totalMs, 60);
  assert.equal(result.adaptive, false);
  assert.equal(result.integration, 'declared-variable-step/1');
  assert.deepEqual(result.timeline.at(-1), {index: 2, dtMs: 30, timeMs: 60});
});

test('variable-step session refuses durations outside the published domain', () => {
  const provider = {step() {}, snapshot() { return {}; }};
  assert.throws(() => runVariableStepSession(provider, {durationsMs: [0]}), /integers/);
  assert.throws(() => runVariableStepSession(provider, {durationsMs: [EXECUTION_LIMITS.variableStepMs.max + 1]}), /integers/);
  assert.throws(() => runVariableStepSession(provider, {durationsMs: [1.5]}), /integers/);
  assert.throws(() => runVariableStepSession(null, {durationsMs: [10]}), /provider/i);
});

test('sequential batch isolates failures and keeps scenario order', () => {
  const batch = runSequentialBatch({
    scenarios: [{id: 'a'}, {id: 'b'}, {id: 'c'}],
    run(scenario, index) {
      if (scenario.id === 'b') throw new Error('deliberate failure');
      return {index};
    }
  });
  assert.equal(batch.parallel, false);
  assert.deepEqual(batch.runs.map(r => r.status), ['ok', 'failed', 'ok']);
  assert.match(batch.runs[1].error, /deliberate failure/);
  assert.deepEqual(batch.statistics, {total: 3, ok: 2, failed: 1});
});

test('sequential batch refuses oversized or malformed batches', () => {
  const run = () => ({});
  assert.throws(() => runSequentialBatch({scenarios: [], run}), /batch size/);
  assert.throws(() => runSequentialBatch({scenarios: Array.from({length: EXECUTION_LIMITS.batchRuns + 1}, (_, i) => ({id: 's' + i})), run}), /batch size/);
  assert.throws(() => runSequentialBatch({scenarios: [{id: 'x'}, {id: 'x'}], run}), /Duplicate/);
  assert.throws(() => runSequentialBatch({scenarios: [{id: '../escape'}], run}), /valid id/);
});

test('service interface round-trips a full lifecycle over a real engine', () => {
  const service = createSimulationService({createEngine: ({seed}) => createReferenceSimulation(new Project(), {seed})});
  assert.equal(service.handle({action: 'open', payload: {seed: 5}}).ok, true);
  assert.equal(service.handle({action: 'start'}).value.status, 'running');
  const step = service.handle({action: 'step', payload: {throttle: 0.4}});
  assert.equal(step.ok, true);
  assert.equal(step.value.clock.ticks, 1);
  const checkpoint = service.handle({action: 'checkpoint'});
  assert.equal(checkpoint.ok, true);
  assert.equal(service.handle({action: 'pause'}).value.status, 'paused');
  const restored = service.handle({action: 'restore', payload: {checkpoint: checkpoint.value}});
  assert.equal(restored.ok, true);
  assert.equal(restored.value.clock.ticks, 1);
  const stats = service.handle({action: 'statistics'});
  assert.equal(stats.value.ticks, 1);
  assert.equal(stats.value.droppedMs, 0);
  assert.equal(service.handle({action: 'close'}).value.closed, true);
  assert.equal(service.requestCount, 8);
});

test('service interface answers refusals structurally instead of throwing', () => {
  const service = createSimulationService({createEngine: ({seed}) => createReferenceSimulation(new Project(), {seed})});
  const unknown = service.handle({action: 'launch-missiles'});
  assert.equal(unknown.ok, false);
  assert.equal(unknown.error.code, 'invalid-input');
  const closed = service.handle({action: 'step', payload: {}});
  assert.equal(closed.ok, false);
  assert.equal(closed.error.code, 'conflict');
  const badShape = service.handle('nonsense');
  assert.equal(badShape.ok, false);
  assert.equal(service.handle({action: 'open', payload: {seed: -1}}).ok, false);
});
// W4 S18-09 — error-controlled adaptive integration (RK4 step-doubling).

test('adaptive session integrates exponential decay close to the analytic solution', () => {
  const k = 0.5; // y' = -k y over ms
  const result = runAdaptiveStepSession(
    {derivatives: state => [state[0] * 0]}
      , {initialState: [0], endTimeMs: 10, dtMs: 1}); // sanity: zero dynamics stays at 0
  assert.equal(result.integration, 'rk4-step-doubling/1');
  assert.equal(result.adaptive, true);
  assert.deepEqual(result.state, [0]);

  const decay = runAdaptiveStepSession(
    {derivatives: state => [-k / 1000 * state[0]]},
    {initialState: [1], endTimeMs: 2000, dtMs: 5, errorTol: 1e-6});
  const analytic = Math.exp(-k * 2); // y(2 s) with k=0.5 per second
  assert.ok(Math.abs(decay.state[0] - analytic) < 1e-4, 'adaptive state near analytic: ' + decay.state[0] + ' vs ' + analytic);
  assert.ok(decay.steps > 0);
  assert.ok(decay.statistics.rejected >= 0);
});

test('adaptive session refuses invalid providers and parameters', () => {
  assert.throws(() => runAdaptiveStepSession({}, {initialState: [0], endTimeMs: 10}), /derivatives/);
  assert.throws(() => runAdaptiveStepSession({derivatives: s => s}, {initialState: [], endTimeMs: 10}), /initial state/i);
  assert.throws(() => runAdaptiveStepSession({derivatives: s => s}, {initialState: [NaN], endTimeMs: 10}), /finite numbers/);
  assert.throws(() => runAdaptiveStepSession({derivatives: s => s}, {initialState: [0], endTimeMs: 0}), /end time outside/);
  assert.throws(() => runAdaptiveStepSession({derivatives: s => s}, {initialState: [0], endTimeMs: 10, errorTol: 0}), /tolerance outside/);
  assert.throws(() => runAdaptiveStepSession({derivatives: s => s}, {initialState: [0], endTimeMs: 10, hMaxMs: 1e-4, hMinMs: 1}), /hMax outside/);
  assert.throws(() => runAdaptiveStepSession({derivatives: s => [0]}, {initialState: [0, 0, 0], endTimeMs: 10}), /dimension|derivatives/i);
});

test('adaptive step control keeps steps inside the declared bounds and shrinks under tight tolerance', () => {
  const loose = runAdaptiveStepSession({derivatives: s => [-s[0] / 100]}, {initialState: [10], endTimeMs: 1000, dtMs: 10, hMinMs: 1, hMaxMs: 50, errorTol: 1e-3});
  assert.ok(loose.statistics.observedMaxHMs <= 50 + 1e-9);
  const tight = runAdaptiveStepSession({derivatives: s => [-s[0] / 100]}, {initialState: [10], endTimeMs: 1000, dtMs: 10, hMinMs: 0.01, hMaxMs: 50, errorTol: 1e-9});
  assert.ok(tight.steps > loose.steps, 'tighter tolerance needs more steps');
  for (const entry of tight.timeline) {
    if (entry.accepted) assert.ok(entry.dtMs >= 0.01 - 1e-9 && entry.dtMs <= 50 + 1e-9);
  }
});

test('adaptive input timeline is applied at declared times', () => {
  // Piecewise-constant drive: x' = u(t)/1000 (u = 1 for t<100 ms, then 0),
  // so the integral over the drive window is 0.1 state units per second.
  const result = runAdaptiveStepSession(
    {derivatives: (state, timeMs) => [(timeMs < 100 ? 1 : 0) / 1000]},
    {initialState: [0], endTimeMs: 200, dtMs: 10});
  assert.ok(Math.abs(result.state[0] - 0.1) < 1e-3, 'integral of unit drive over 100 ms = 0.1, got ' + result.state[0]);
  assert.equal(result.totalMs, 200);
});

test('adaptive runs are byte-identical for identical inputs', () => {
  const run = () => JSON.stringify(runAdaptiveStepSession(
    {derivatives: s => [s[1], -s[0]]}, // harmonic oscillator
    {initialState: [1, 0], endTimeMs: 500, dtMs: 5, errorTol: 1e-7}));
  assert.equal(run(), run());
});
