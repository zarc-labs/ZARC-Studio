/* SPDX-License-Identifier: Apache-2.0 */
/* W3-SIM-INTEROP — deterministic simulation execution infrastructure over the
   existing SimulationEngine and Clock contracts (mission §18).

   Everything here is real deterministic execution: logical steps fire from a
   declared synthetic schedule, never from a wall-clock animation loop, and no
   physical accuracy is asserted. Simulation time, declared wall-clock time and
   recorded-data timestamps are kept separate; rendering time is reported as
   absent (null) because headless execution performs no rendering. */
import {CODES, expect} from '../core/errors.mjs';
import {MAX_STEP_MS} from '../core/clock.mjs';
import {MAX_SCENARIO_STEPS} from './simulation-engine.mjs';

/** Published admission limits for the W3 execution surface. */
export const EXECUTION_LIMITS = Object.freeze({
  /** Maximum declared wall-delta entries per timed execution. */
  wallDeltas: 4096,
  /** Declared rate factor domain (0.05 = 20x slower, 20 = 20x faster). */
  rateFactor: Object.freeze({min: 0.05, max: 20}),
  /** Maximum declared steps in a variable-step session. */
  variableSteps: 10000,
  /** Declared variable-step duration domain, milliseconds (integer). */
  variableStepMs: Object.freeze({min: 1, max: MAX_STEP_MS}),
  /** Maximum scenarios in one sequential batch. */
  batchRuns: 32,
  /** Maximum admitted requests per simulation service session. */
  serviceRequests: 100000,
  /** Maximum recorded timeline frames per run (equals wallDelta bound). */
  timelineFrames: 4096
});

const plain = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const ident = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,95}$/.test(value);

/**
 * Rate-scheduled timed execution over an existing engine.
 *
 * The wall-delta sequence is a declared input, not a measured clock: the same
 * deltas and rate factor produce the same logical schedule on every host.
 * Logical time advances only when a full engine step fires; the unfired
 * remainder is carried into the next delta, so a slower-than-real-time rate
 * never loses logical time and a faster rate never fabricates steps.
 *
 * @param {object} engine — a SimulationEngine-compatible object exposing
 *   status, start, step and snapshot.
 * @param {object} options — {wallDeltasMs, rateFactor=1}.
 * @returns {object} version-1 execution record with separated clock domains.
 */
export function runTimedExecution(engine, {wallDeltasMs, rateFactor = 1} = {}) {
  expect(engine && ['start', 'step', 'snapshot'].every(k => typeof engine[k] === 'function'), CODES.INVALID_INPUT, 'Incomplete execution engine');
  expect(Array.isArray(wallDeltasMs) && wallDeltasMs.length > 0 && wallDeltasMs.length <= EXECUTION_LIMITS.wallDeltas, CODES.INVALID_INPUT, 'Invalid wall-delta schedule');
  expect(wallDeltasMs.every(d => typeof d === 'number' && Number.isFinite(d) && d >= 0 && d <= 3600000), CODES.INVALID_INPUT, 'Wall deltas must be finite non-negative milliseconds');
  expect(typeof rateFactor === 'number' && Number.isFinite(rateFactor) && rateFactor >= EXECUTION_LIMITS.rateFactor.min && rateFactor <= EXECUTION_LIMITS.rateFactor.max, CODES.INVALID_INPUT, 'Rate factor outside published domain');
  const stepMs = engine.snapshot().clock.stepMs;
  expect(Number.isInteger(stepMs) && stepMs >= 1 && stepMs <= MAX_STEP_MS, CODES.INVALID_INPUT, 'Engine step outside published domain');
  if (engine.status === 'ready') engine.start();
  expect(engine.status === 'running' || engine.status === 'paused', CODES.CONFLICT, 'Engine is not runnable');
  let pending = 0, steps = 0, wallTimeMs = 0;
  const timeline = [];
  for (let index = 0; index < wallDeltasMs.length; index += 1) {
    const wallDeltaMs = wallDeltasMs[index];
    const logicalMs = wallDeltaMs * rateFactor;
    wallTimeMs += wallDeltaMs;
    pending += logicalMs;
    let stepsFired = 0;
    while (pending >= stepMs) {
      expect(steps + stepsFired < MAX_SCENARIO_STEPS, CODES.LIMIT_EXCEEDED, 'Execution step limit exceeded; a fresh session is required');
      engine.step({});
      stepsFired += 1;
      pending -= stepMs;
    }
    steps += stepsFired;
    timeline.push({index, wallDeltaMs, logicalMs, stepsFired, simulationTimeMs: steps * stepMs});
  }
  const simulationTimeMs = steps * stepMs;
  return {
    version: 1,
    sourceKind: 'simulated',
    rateFactor,
    steps,
    wallTimeMs,
    simulationTimeMs,
    pendingMs: pending,
    timeline,
    statistics: Object.freeze({
      steps,
      wallTimeMs,
      simulationTimeMs,
      stepsPerWallSecond: wallTimeMs > 0 ? steps / (wallTimeMs / 1000) : null,
      simulationToWallRatio: wallTimeMs > 0 ? simulationTimeMs / wallTimeMs : null
    }),
    clockDomains: Object.freeze({
      simulation: 'logical fixed-step engine clock (ticks x stepMs)',
      wall: 'declared input deltas; no measured wall clock is read',
      rendering: null,
      recorded: 'simulation-time timestamps only'
    }),
    limitations: Object.freeze([
      'Wall deltas are declared inputs; this is deterministic scheduling, not a wall-clock-locked live loop',
      'No rendering time exists in headless execution and none is reported',
      'Educational synthetic execution; no physical accuracy is asserted'
    ])
  };
}

/**
 * Declared variable-step session over an already-initialized provider.
 *
 * Each step duration comes from the declared sequence, so the run is exactly
 * repeatable. This is declared variable-step scheduling, not an
 * error-controlled adaptive integrator; the limitation is recorded in output.
 *
 * @param {object} provider — object exposing step(dtMs, input) and snapshot().
 * @param {object} options — {durationsMs, inputs=[]}.
 * @returns {object} version-1 variable-step session record.
 */
export function runVariableStepSession(provider, {durationsMs, inputs = []} = {}) {
  expect(provider && ['step', 'snapshot'].every(k => typeof provider[k] === 'function'), CODES.INVALID_INPUT, 'Incomplete variable-step provider');
  expect(Array.isArray(durationsMs) && durationsMs.length > 0 && durationsMs.length <= EXECUTION_LIMITS.variableSteps, CODES.INVALID_INPUT, 'Invalid step-duration schedule');
  expect(durationsMs.every(d => Number.isInteger(d) && d >= EXECUTION_LIMITS.variableStepMs.min && d <= EXECUTION_LIMITS.variableStepMs.max), CODES.INVALID_INPUT, 'Step durations must be integers within the published domain');
  expect(Array.isArray(inputs) && inputs.length <= durationsMs.length, CODES.INVALID_INPUT, 'Invalid input list');
  let timeMs = 0;
  const timeline = [];
  for (let index = 0; index < durationsMs.length; index += 1) {
    const dtMs = durationsMs[index];
    provider.step(dtMs, inputs[index] ?? {});
    timeMs += dtMs;
    timeline.push({index, dtMs, timeMs});
  }
  return {
    version: 1,
    sourceKind: 'simulated',
    integration: 'declared-variable-step/1',
    adaptive: false,
    steps: durationsMs.length,
    totalMs: timeMs,
    timeline,
    final: provider.snapshot(),
    limitations: Object.freeze([
      'Declared step sequence only; no error-controlled adaptive integration',
      'Provider decides its own interpretation of each duration; no accuracy claim'
    ])
  };
}

/**
 * Bounded sequential batch execution with per-run failure isolation.
 *
 * A failing scenario is recorded and the batch continues; results keep
 * scenario order so a batch is exactly repeatable.
 *
 * @param {object} options — {scenarios, run}.
 * @returns {object} version-1 batch record.
 */
export function runSequentialBatch({scenarios, run} = {}) {
  expect(Array.isArray(scenarios) && scenarios.length > 0 && scenarios.length <= EXECUTION_LIMITS.batchRuns, CODES.INVALID_INPUT, 'Invalid batch size');
  expect(scenarios.every(s => plain(s) && ident(s.id)), CODES.INVALID_INPUT, 'Every scenario needs a valid id');
  expect(new Set(scenarios.map(s => s.id)).size === scenarios.length, CODES.INVALID_INPUT, 'Duplicate scenario id');
  expect(typeof run === 'function', CODES.INVALID_INPUT, 'Batch runner is required');
  const runs = [];
  let ok = 0, failed = 0;
  for (let index = 0; index < scenarios.length; index += 1) {
    const scenario = scenarios[index];
    try {
      const result = run(scenario, index);
      ok += 1;
      runs.push({id: scenario.id, index, status: 'ok', result});
    } catch (error) {
      failed += 1;
      runs.push({id: scenario.id, index, status: 'failed', error: String(error?.message ?? error).slice(0, 512)});
    }
  }
  return {
    version: 1,
    sourceKind: 'simulated',
    parallel: false,
    runs,
    statistics: Object.freeze({total: scenarios.length, ok, failed}),
    limitations: Object.freeze(['Sequential deterministic execution; parallel scheduling is a separate admitted surface'])
  };
}

const SERVICE_ACTIONS = Object.freeze(['open', 'start', 'pause', 'resume', 'stop', 'step', 'snapshot', 'checkpoint', 'restore', 'statistics', 'close']);

/**
 * Serializable request/response simulation service boundary.
 *
 * The protocol is transport-neutral JSON: it can be carried by any admitted
 * channel later, but no network transport is implemented here. Requests never
 * throw; admission and runtime problems are returned as structured refusals,
 * and every session is bounded.
 *
 * @param {object} options — {createEngine}, a factory ({seed}) => engine.
 * @returns {object} frozen service handle with handle(request) and requestCount.
 */
export function createSimulationService({createEngine} = {}) {
  expect(typeof createEngine === 'function', CODES.INVALID_INPUT, 'Engine factory is required');
  let engine = null, requests = 0;
  const ok = value => ({version: 1, ok: true, value});
  const refusal = error => ({version: 1, ok: false, error: Object.freeze({code: error?.code ?? CODES.INTERNAL, message: String(error?.message ?? error).slice(0, 512)})});
  function handle(request) {
    if (!plain(request) || !ident(request.action) || Object.keys(request).some(k => !['action', 'payload'].includes(k))) {
      return refusal(Object.assign(new Error('Unknown service request shape'), {code: CODES.INVALID_INPUT}));
    }
    if (!SERVICE_ACTIONS.includes(request.action)) return refusal(Object.assign(new Error('Service action not admitted: ' + request.action), {code: CODES.INVALID_INPUT}));
    const payload = request.payload ?? {};
    if (!plain(payload)) return refusal(Object.assign(new Error('Service payload must be a plain object'), {code: CODES.INVALID_INPUT}));
    requests += 1;
    if (requests > EXECUTION_LIMITS.serviceRequests) return refusal(Object.assign(new Error('Service request limit exceeded'), {code: CODES.LIMIT_EXCEEDED}));
    try {
      switch (request.action) {
        case 'open': {
          expect(engine === null, CODES.CONFLICT, 'Service session already open');
          const seed = payload.seed ?? 1;
          expect(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, CODES.INVALID_INPUT, 'Seed must be uint32');
          engine = createEngine({seed});
          return ok({status: engine.status});
        }
        case 'start':
        case 'pause':
        case 'resume':
        case 'stop': {
          expect(engine !== null, CODES.CONFLICT, 'Service session is not open');
          expect(typeof engine[request.action] === 'function', CODES.CONFLICT, 'Engine lacks the ' + request.action + ' operation');
          engine[request.action]();
          return ok({status: engine.status});
        }
        case 'step': {
          expect(engine !== null, CODES.CONFLICT, 'Service session is not open');
          return ok(engine.step(payload));
        }
        case 'snapshot': {
          expect(engine !== null, CODES.CONFLICT, 'Service session is not open');
          return ok(engine.snapshot());
        }
        case 'checkpoint': {
          expect(engine !== null, CODES.CONFLICT, 'Service session is not open');
          return ok(engine.checkpoint());
        }
        case 'restore': {
          expect(engine !== null, CODES.CONFLICT, 'Service session is not open');
          expect(plain(payload.checkpoint), CODES.INVALID_INPUT, 'Restore requires a checkpoint payload');
          engine.restore(payload.checkpoint);
          return ok(engine.snapshot());
        }
        case 'statistics': {
          expect(engine !== null, CODES.CONFLICT, 'Service session is not open');
          const clock = engine.snapshot().clock;
          return ok(Object.freeze({status: engine.status, ticks: clock.ticks, elapsedMs: clock.elapsedMs, pendingMs: clock.pendingMs, droppedMs: clock.droppedMs, requests}));
        }
        case 'close': {
          if (engine !== null) { engine.close(); engine = null; }
          return ok({closed: true});
        }
        default: return refusal(Object.assign(new Error('Service action not admitted'), {code: CODES.INVALID_INPUT}));
      }
    } catch (error) { return refusal(error); }
  }
  return Object.freeze({handle, get requestCount() { return requests; }, actions: SERVICE_ACTIONS});
}