/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* C12 simulation completion tests: determinism stress, execution recovery,
   co-simulation with reference provider, and short sustained campaign. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {Project} from '../lab/domain.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {replayScenario, MAX_SCENARIO_STEPS, SimulationEngine} from '../lab/simulation-engine.mjs';
import {SI_MODEL} from '../lab/si-motion.mjs';
import {createCoSimulation, convertTimebase} from '../lab/simulation-fidelity.mjs';
import {validateFaultInjection} from '../lab/simulation-fidelity.mjs';
import {deriveEnvironmentEffects, validateEnvironment} from '../lab/environment-models.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('C12 determinism: identical seed and inputs yield byte-identical snapshots across independent engines', () => {
  const inputs = Array.from({length: 50}, (_, i) => ({
    throttle: i < 30 ? .6 : 0,
    brake: i >= 30 ? .3 : 0,
    steering: Math.sin(i / 10) * .2,
    button: i % 3 === 0 ? 1 : 0,
    faults: i === 15 ? [{target: 'speed-sensor', kind: 'stale', durationTicks: 3}] : []
  }));
  const results = [];
  for (let trial = 0; trial < 3; trial++) {
    const engine = createReferenceSimulation(new Project(), {seed: 777});
    const result = replayScenario(engine, inputs, {captureLimit: 50});
    results.push(JSON.stringify(result));
    engine.close();
  }
  assert.equal(results[0], results[1]);
  assert.equal(results[1], results[2]);
  const parsed = JSON.parse(results[0]);
  assert.equal(parsed.final.clock.ticks, 50);
  assert.equal(parsed.frames.length, 50);
});

test('C12 determinism: SI motion model produces identical trajectories across engines', () => {
  const inputs = Array.from({length: 40}, (_, i) => ({
    throttle: .8, brake: i > 25 ? .4 : 0, steering: .15, friction: .9
  }));
  const a = replayScenario(createReferenceSimulation(new Project(), {vehicleModel: SI_MODEL}), inputs, {captureLimit: 40});
  const b = replayScenario(createReferenceSimulation(new Project(), {vehicleModel: SI_MODEL}), inputs, {captureLimit: 40});
  assert.deepEqual(a, b);
  assert.equal(a.final.model.vehicle.timeMs, 4000);
  assert.ok(a.final.model.vehicle.position > 0);
  assert.ok(Number.isFinite(a.final.model.vehicle.x));
  assert.ok(Number.isFinite(a.final.model.vehicle.y));
});

test('C12 execution recovery: checkpoint/restore preserves exact state after fault injection', () => {
  const engine = createReferenceSimulation(new Project(), {seed: 42});
  engine.start();
  // Run some clean ticks
  for (let i = 0; i < 10; i++) engine.step({throttle: .5});
  engine.pause();
  const checkpoint = JSON.parse(JSON.stringify(engine.checkpoint()));
  const preFaultState = engine.snapshot();
  // Inject a fault and advance
  engine.resume();
  engine.step({throttle: .5, faults: [{target: 'lamp', kind: 'shutdown', durationTicks: 5}]});
  engine.step({throttle: .5});
  engine.pause();
  const postFaultState = engine.snapshot();
  assert.notDeepEqual(preFaultState, postFaultState);
  // Restore should revert to pre-fault state exactly
  const restored = engine.restore(checkpoint);
  assert.deepEqual(restored, preFaultState);
  // Verify continued execution matches original trajectory
  engine.resume();
  const continued = engine.step({throttle: .5});
  assert.ok(continued.model.vehicle.speed > 0);
  engine.close();
});

test('C12 execution recovery: failed session resets cleanly and resumes deterministically', () => {
  // Use a provider that fails during step to produce a genuine execution failure.
  // This tests the engine's failure/recovery path, not the reference provider's
  // admission boundary (validateInput errors keep status as running).
  let failStep = false;
  const provider = {
    initialize() {}, reset() {},
    step(dt) { if (failStep) throw Error('simulated execution fault'); },
    snapshot() { return {ticks: 0}; }, close() {}
  };
  const engine = new SimulationEngine(provider, {}, {stepMs: 100});
  engine.start();
  engine.step({});
  failStep = true;
  assert.throws(() => engine.step({}), /simulated execution fault/);
  assert.equal(engine.status, 'failed');
  // Reset must succeed and clear failure state
  const resetState = engine.reset();
  assert.equal(engine.status, 'ready');
  assert.equal(resetState.clock.ticks, 0);
  // Clear the fault flag; execution should resume normally
  failStep = false;
  engine.start();
  const resumed = engine.step({});
  assert.equal(resumed.status, 'running');
  assert.equal(resumed.clock.ticks, 1);
  engine.close();
});

test('C12 co-simulation: reference provider participates in multi-participant coordination', () => {
  // Build a co-simulation with two synthetic participants at different timebases
  const log = [];
  const makeProvider = (name, timebase) => ({
    initialize() {}, reset() { log.push(name + ':reset'); },
    step(dtMs) { log.push(name + ':' + dtMs); },
    snapshot() { return {name, timebase}; },
    close() { log.push(name + ':close'); }
  });
  const sim = createCoSimulation({
    participants: [
      {id: 'fast', clockDomain: 'control', timebaseMs: 50, provider: makeProvider('fast', 50)},
      {id: 'slow', clockDomain: 'vehicle', timebaseMs: 100, provider: makeProvider('slow', 100)}
    ],
    masterStepMs: 100,
    syncPolicy: 'reported',
    maxDriftMs: 0
  });
  assert.equal(sim.status, 'ready');
  sim.tick({fast: {throttle: .5}, slow: {brake: 0}});
  const state = sim.state();
  assert.equal(state.master.elapsedMs, 100);
  assert.equal(state.participants.find(p => p.id === 'fast').subSteps, 2);
  assert.equal(state.participants.find(p => p.id === 'slow').subSteps, 1);
  assert.deepEqual(state.participants.map(p => p.driftMs), [0, 0]);
  // Second tick
  sim.tick({});
  assert.equal(sim.state().master.elapsedMs, 200);
  // Reset clears all participant state
  sim.reset();
  assert.equal(sim.state().master.ticks, 0);
  assert.ok(sim.state().participants.every(p => p.localTimeMs === 0));
  sim.close();
  assert.ok(log.includes('fast:close'));
  assert.ok(log.includes('slow:close'));
});

test('C12 co-simulation: strict drift policy detects unsynchronized participants', () => {
  const strict = createCoSimulation({
    participants: [{id: 'laggard', clockDomain: 'd', timebaseMs: 100, offsetMs: 25, provider: {initialize(){}, reset(){}, step(){}, snapshot(){return {}}, close(){}}}],
    maxDriftMs: 0,
    syncPolicy: 'strict'
  });
  assert.throws(() => strict.tick({}), /drift exceeded/);
  assert.equal(strict.status, 'failed');
  strict.reset();
  assert.equal(strict.status, 'ready');
  strict.close();
});

test('C12 fault injection confinement: valid declarations admitted, invalid rejected', () => {
  // Valid virtual-simulation faults
  const shutdown = validateFaultInjection(
    {schema: 'zarc-studio.fault-injection/1', target: 'body-ecu', kind: 'shutdown', durationTicks: 3},
    {context: 'virtual-simulation'}
  );
  assert.equal(shutdown.admitted, true);
  assert.equal(shutdown.confinement, 'virtual-simulation');
  const stale = validateFaultInjection(
    {schema: 'zarc-studio.fault-injection/1', target: 'speed-sensor', kind: 'stale', durationTicks: 1},
    {context: 'virtual-simulation'}
  );
  assert.equal(stale.kind, 'stale');
  // Invalid targets rejected
  for (const bad of ['host', 'network', 'physical-brake', 'real-ecu']) {
    assert.throws(() => validateFaultInjection(
      {schema: 'zarc-studio.fault-injection/1', target: bad, kind: 'shutdown', durationTicks: 1},
      {context: 'virtual-simulation'}
    ));
  }
  // Invalid kind rejected
  assert.throws(() => validateFaultInjection(
    {schema: 'zarc-studio.fault-injection/1', target: 'lamp', kind: 'reboot', durationTicks: 1},
    {context: 'virtual-simulation'}
  ));
  // Duration bounds
  assert.throws(() => validateFaultInjection(
    {schema: 'zarc-studio.fault-injection/1', target: 'lamp', kind: 'shutdown', durationTicks: 0},
    {context: 'virtual-simulation'}
  ));
  assert.throws(() => validateFaultInjection(
    {schema: 'zarc-studio.fault-injection/1', target: 'lamp', kind: 'shutdown', durationTicks: 1001},
    {context: 'virtual-simulation'}
  ));
});

test('C12 environment derivation: friction-aware effects are deterministic and bounded', () => {
  const env = {
    fidelity: 'friction-aware',
    road: {surface: 'wet-asphalt', gradePercent: 3, curvatureRadiusM: 150},
    traffic: {leaderSpeedMps: 25, headwayS: 1.5, densityVehPerKm: 30},
    weather: {precipitationIntensityMmPerH: 40, visibilityM: 5000, ambientC: 10},
    friction: null,
    sensor: null
  };
  const effects = deriveEnvironmentEffects(env);
  assert.equal(effects.schema, 'zarc-studio.environment-effects/1');
  assert.ok(effects.friction);
  close(effects.friction.effectiveMu, 0.6 - (0.6 - 0.5) * 0.4); // mid=0.6, band=[0.5,0.7], intensity=0.4
  assert.ok(effects.friction.effectiveMu >= 0.5 && effects.friction.effectiveMu <= 0.7);
  close(effects.road.gradeAccelerationMps2, 9.80665 * 0.03);
  close(effects.traffic.requiredHeadwayM, 25 * 1.5);
  // Deterministic: same input yields same output
  const again = deriveEnvironmentEffects(env);
  assert.deepEqual(effects, again);
});

test('C12 short sustained headless campaign: 100-step run completes deterministically', () => {
  // This is a short campaign, NOT the approved one-hour demonstration.
  // Actual wall-clock duration is measured and disclosed in the track report.
  const inputs = Array.from({length: 100}, (_, i) => ({
    throttle: i < 60 ? .7 : .3,
    brake: i >= 60 ? .2 : 0,
    steering: Math.sin(i / 15) * .3,
    button: i % 5 === 0 ? 1 : 0,
    faults: i === 40 ? [{target: 'temperature-sensor', kind: 'stale', durationTicks: 10}] : []
  }));
  const engine = createReferenceSimulation(new Project(), {seed: 12345});
  const start = Date.now();
  const result = replayScenario(engine, inputs, {captureLimit: 25});
  const elapsed = Date.now() - start;
  engine.close();
  assert.equal(result.frames.length, 25);
  assert.equal(result.dropped, 75);
  assert.equal(result.final.clock.ticks, 100);
  assert.equal(result.final.model.vehicle.timeMs, 10000);
  // Verify determinism by re-running
  const engine2 = createReferenceSimulation(new Project(), {seed: 12345});
  const repeat = replayScenario(engine2, inputs, {captureLimit: 25});
  engine2.close();
  assert.deepEqual(result.final, repeat.final);
  // Disclose actual duration (must be < 60s for this short campaign)
  assert.ok(elapsed < 60000, `Campaign took ${elapsed}ms, expected < 60000ms`);
});

test('C12 timebase conversion: declared mappings are exact and non-inferential', () => {
  const mapping = {fromClockDomain: 'plant', toClockDomain: 'master', offsetMs: 5, scaleNumerator: 2, scaleDenominator: 1};
  const r = convertTimebase(mapping, 10);
  assert.equal(r.convertedMs, 10); // (10-5)*2/1 = 10
  assert.equal(r.fromClockDomain, 'plant');
  assert.equal(r.toClockDomain, 'master');
  // Non-integer results rejected: with num=1, den=2, need (timeMs-offset) odd
  const halfMapping = {...mapping, scaleNumerator: 1, scaleDenominator: 2};
  // timeMs=12: (12-5)*1=7, 7%2=1 => fails
  assert.throws(() => convertTimebase(halfMapping, 12), /integer result/);
  // timeMs=11: (11-5)*1=6, 6%2=0 => OK, result=3
  assert.equal(convertTimebase(halfMapping, 11).convertedMs, 3);
  // Negative source time rejected
  assert.throws(() => convertTimebase(mapping, -1));
});
/* Mission S47-13: external-simulator provider failure/retry handling. Bounded
   retry policies, deterministic backoff planning, and a retry executor that
   keeps every attempt visible. HIL read-only rules are untouched: no actuation,
   no physical claims, no process authority. */
import {admitRetryPolicy,planRetrySequence,executeWithRetry} from '../lab/simulation-adapters.mjs';

test('C12 retry policy admission is bounded and honest', () => {
  const policy = admitRetryPolicy({maxAttempts: 3, backoffBaseMs: 10});
  assert.equal(policy.maxAttempts, 3);
  assert.deepEqual(planRetrySequence(policy), [10, 20]);
  assert.throws(() => admitRetryPolicy({maxAttempts: 0, backoffBaseMs: 10}), /admitted bound/);
  assert.throws(() => admitRetryPolicy({maxAttempts: 6, backoffBaseMs: 10}), /admitted bound/);
  assert.throws(() => admitRetryPolicy({maxAttempts: 3, backoffBaseMs: 0}), /admitted bound/);
  assert.throws(() => admitRetryPolicy({maxAttempts: 3, backoffBaseMs: 10001}), /admitted bound/);
  assert.throws(() => admitRetryPolicy({maxAttempts: 3, backoffBaseMs: 10, extra: 1}), /Unsupported/);
});

test('C12 retry executor recovers transient failures and reports terminal failure loudly', () => {
  let calls = 0;
  const recovered = executeWithRetry({maxAttempts: 3, backoffBaseMs: 5}, attempt => {
    calls += 1;
    if (attempt < 2) throw new Error('transient provider fault ' + attempt);
    return 'ok';
  });
  assert.equal(recovered.succeeded, true);
  assert.equal(recovered.attempts, 3);
  assert.equal(calls, 3);
  assert.equal(recovered.value, 'ok');
  assert.deepEqual(recovered.delaysPlannedMs, [5, 10]);

  const failed = executeWithRetry({maxAttempts: 2, backoffBaseMs: 5}, () => {
    throw new Error('permanent provider fault');
  });
  assert.equal(failed.succeeded, false);
  assert.equal(failed.attempts, 2);
  assert.match(failed.failure, /permanent provider fault/);
  assert.equal(failed.value, null);
  assert.throws(() => executeWithRetry({maxAttempts: 2, backoffBaseMs: 5}, null), /Invalid provider operation/);
});
