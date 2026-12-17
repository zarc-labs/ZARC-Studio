/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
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
  /** Maximum accepted+rejected substeps in one adaptive session. */
  adaptiveSteps: 100000,
  /** Adaptive state-vector dimension bound. */
  adaptiveStateDim: 16,
  /** Adaptive session end-time domain, milliseconds. */
  adaptiveEndTimeMs: Object.freeze({min: 1, max: 3600000}),
  /** Local-error tolerance domain (max-norm, state units). */
  adaptiveErrorTol: Object.freeze({min: 1e-9, max: 10}),
  /** Step-size bounds domain, milliseconds (hMax >= hMin required). */
  adaptiveStepBoundsMs: Object.freeze({min: 1e-4, max: 10000}),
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

const ADAS_SAFETY = 0.9;
const ADAS_POWER = 0.2; // classical 1/(order+1) step controller for RK4: 1/5

const rk4State = (derivatives, state, timeMs, dtMs, input, dim) => {
  const d = (s, t) => {
    const out = derivatives(s, t, input);
    expect(validDerivative(out, dim), CODES.INVALID_INPUT, 'derivatives must return ' + dim + ' finite numbers');
    return out;
  };
  const k1 = d(state, timeMs);
  const k2 = d(state.map((v, i) => v + dtMs / 2 * k1[i]), timeMs + dtMs / 2);
  const k3 = d(state.map((v, i) => v + dtMs / 2 * k2[i]), timeMs + dtMs / 2);
  const k4 = d(state.map((v, i) => v + dtMs * k3[i]), timeMs + dtMs);
  return state.map((v, i) => v + dtMs / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
};

const maxAbsDiff = (a, b) => a.reduce((worst, v, i) => Math.max(worst, Math.abs(v - b[i])), 0);

const validDerivative = (d, dim) => Array.isArray(d) && d.length === dim && d.every(v => typeof v === 'number' && Number.isFinite(v));

/**
 * Error-controlled adaptive integration session (mission §18 / W4 S18-09).
 *
 * Classical RK4 with step-doubling error estimation: each candidate step is
 * integrated once with the full step and once with two half steps; the max-norm
 * difference is the local-error estimate. Steps are accepted inside the local
 * tolerance and the step size is then controlled by the classical
 * h * safety * (tol/err)^(1/5) law, bounded by the declared [hMin, hMax].
 * Everything is deterministic: no clock is read and the same provider,
 * initial state and options produce byte-identical records.
 *
 * The provider exposes a smooth ODE surface: derivatives(state, timeMs, input)
 * -> number[] of the same dimension as the state. The error estimate is an
 * estimate, not a certified error bound; no physical accuracy is claimed.
 *
 * @param {object} provider — object exposing derivatives(state, timeMs, input).
 * @param {object} options — {initialState, endTimeMs, dtMs=1, hMinMs=1e-3,
 *   hMaxMs=100, errorTol=1e-6, inputs=[], inputTimesMs=[]}.
 * @returns {object} version-1 adaptive session record with adaptive: true.
 */
export function runAdaptiveStepSession(provider, options = {}) {
  const {
    initialState,
    endTimeMs,
    dtMs = 1,
    hMinMs = 1e-3,
    hMaxMs = 100,
    errorTol = 1e-6,
    inputs = [],
    inputTimesMs = []
  } = options;
  expect(provider && typeof provider.derivatives === 'function', CODES.INVALID_INPUT, 'Adaptive provider must expose derivatives(state, timeMs, input)');
  expect(Array.isArray(initialState) && initialState.length > 0 && initialState.length <= EXECUTION_LIMITS.adaptiveStateDim, CODES.INVALID_INPUT, 'Invalid initial state');
  expect(initialState.every(v => typeof v === 'number' && Number.isFinite(v)), CODES.INVALID_INPUT, 'Initial state must be finite numbers');
  expect(typeof endTimeMs === 'number' && Number.isFinite(endTimeMs) && endTimeMs >= EXECUTION_LIMITS.adaptiveEndTimeMs.min && endTimeMs <= EXECUTION_LIMITS.adaptiveEndTimeMs.max, CODES.INVALID_INPUT, 'Adaptive end time outside published domain');
  expect(typeof dtMs === 'number' && Number.isFinite(dtMs) && dtMs >= EXECUTION_LIMITS.adaptiveStepBoundsMs.min && dtMs <= EXECUTION_LIMITS.adaptiveStepBoundsMs.max, CODES.INVALID_INPUT, 'Nominal step outside published domain');
  expect(typeof hMinMs === 'number' && Number.isFinite(hMinMs) && hMinMs >= EXECUTION_LIMITS.adaptiveStepBoundsMs.min && hMinMs <= EXECUTION_LIMITS.adaptiveStepBoundsMs.max, CODES.INVALID_INPUT, 'hMin outside published domain');
  expect(typeof hMaxMs === 'number' && Number.isFinite(hMaxMs) && hMaxMs >= hMinMs && hMaxMs <= EXECUTION_LIMITS.adaptiveStepBoundsMs.max, CODES.INVALID_INPUT, 'hMax outside published domain');
  expect(typeof errorTol === 'number' && Number.isFinite(errorTol) && errorTol >= EXECUTION_LIMITS.adaptiveErrorTol.min && errorTol <= EXECUTION_LIMITS.adaptiveErrorTol.max, CODES.INVALID_INPUT, 'Error tolerance outside published domain');
  expect(Array.isArray(inputs) && inputs.length <= 1024 && Array.isArray(inputTimesMs) && inputTimesMs.length === inputs.length, CODES.INVALID_INPUT, 'Invalid input timeline');
  expect(inputTimesMs.every((t, i) => typeof t === 'number' && Number.isFinite(t) && (i === 0 || t >= inputTimesMs[i - 1])), CODES.INVALID_INPUT, 'Input timeline must be time-ordered');

  const dim = initialState.length;
  const inputAt = timeMs => {
    let chosen = null;
    for (let i = 0; i < inputTimesMs.length; i += 1) {
      if (inputTimesMs[i] <= timeMs) chosen = inputs[i];
      else break;
    }
    return chosen;
  };

  let state = [...initialState];
  let timeMs = 0;
  let h = Math.min(Math.max(dtMs, hMinMs), hMaxMs);
  let accepted = 0, rejected = 0;
  let observedMinH = h, observedMaxH = h;
  let sumError = 0;
  const timeline = [];
  for (;;) {
    if (timeMs >= endTimeMs) break;
    if (accepted + rejected >= EXECUTION_LIMITS.adaptiveSteps) {
      expect(false, CODES.LIMIT_EXCEEDED, 'Adaptive step budget exceeded; a fresh session is required');
    }
    const step = Math.min(h, endTimeMs - timeMs);
    const input = inputAt(timeMs);
    const full = rk4State(provider.derivatives, state, timeMs, step, input, dim);
    const halfA = rk4State(provider.derivatives, state, timeMs, step / 2, input, dim);
    const halfB = rk4State(provider.derivatives, halfA, timeMs + step / 2, step / 2, input, dim);
    const error = maxAbsDiff(full, halfB);
    const controllerDriven = step === h;
    if (error <= errorTol || step <= hMinMs * (1 + 1e-9)) {
      state = halfB;
      timeMs += step;
      accepted += 1;
      sumError += error;
      if (controllerDriven) {
        h = Math.min(hMaxMs, Math.max(hMinMs, h * ADAS_SAFETY * Math.pow(errorTol / Math.max(error, 1e-12), ADAS_POWER)));
      }
      observedMinH = Math.min(observedMinH, step);
      observedMaxH = Math.max(observedMaxH, step);
      timeline.push({index: accepted - 1, dtMs: step, timeMs, error, accepted: true});
    } else {
      rejected += 1;
      h = Math.max(hMinMs, h * ADAS_SAFETY * Math.pow(errorTol / error, ADAS_POWER));
      observedMinH = Math.min(observedMinH, hMinMs);
      timeline.push({index: accepted, dtMs: step, timeMs, error, accepted: false});
    }
  }
  return {
    version: 1,
    sourceKind: 'simulated',
    integration: 'rk4-step-doubling/1',
    adaptive: true,
    stateDimension: dim,
    endTimeMs,
    totalMs: timeMs,
    state,
    steps: accepted,
    timeline,
    statistics: Object.freeze({
      accepted,
      rejected,
      meanAcceptedError: accepted > 0 ? sumError / accepted : null,
      observedMinHMs: observedMinH,
      observedMaxHMs: observedMaxH
    }),
    parameters: Object.freeze({dtMs, hMinMs, hMaxMs, errorTol}),
    limitations: Object.freeze([
      'RK4 step-doubling error estimate is an estimate, not a certified error bound',
      'Smooth-ODE provider surface only; discrete-event physics kernels keep their fixed-step semantics',
      'Deterministic scheduling over declared inputs; no physical accuracy is asserted'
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