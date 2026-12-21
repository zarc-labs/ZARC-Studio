/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Requirement-criterion tests for the simulation lab (STU-SIM-001, -002, -004).
   Each test names the requirement it executes and compares engine output against
   closed-form analytic values, not against a re-run of the model under test. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {Project} from '../lab/domain.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {SI_MODEL} from '../lab/si-motion.mjs';
import {SimulationEngine, replayScenario} from '../lab/simulation-engine.mjs';

const close = (a, b, what) =>
  assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} != ${b}`);

// lab/domain.mjs ReferenceProvider declares these constants. They are restated here
// as physics so the expected values below are hand-computed rather than re-derived
// by executing the model under test.
const DT = 0.1;                  // fixed logical step, seconds
const TRACTION = 4.1;            // EV template traction
const MASS = 1850;               // EV template mass
const BRAKE = 7;                 // brake coefficient
const ROLLING = 0.1;             // rolling resistance, applied only while moving
const YAW_GAIN = 0.006;          // kinematic yaw gain per metre per radian
const ACCEL = TRACTION - ROLLING;

// Constant net drive force with zero drag gives constant acceleration after the
// first step, so explicit Euler integrates it exactly. Both closed forms are in k,
// with no accumulation loop, so they cannot mirror the model's own recursion.
const speedAt = k => DT * TRACTION + (k - 1) * DT * ACCEL;
const sumSpeeds = k => ACCEL * DT * k * (k + 1) / 2 + DT * ROLLING * k;

test('STU-SIM-001 replaceable provider contract: reset, step, time ownership and fidelity metadata for two admitted providers', () => {
  const inputs = Array.from({length: 15}, (_, i) => ({
    throttle: i < 10 ? .5 : 0,
    brake: i >= 10 ? .3 : 0,
    steering: .1,
    friction: 1
  }));

  // The contract is five methods. A provider missing any one is refused at
  // construction, so "replaceable" is enforced rather than assumed.
  const complete = {
    initialize() { return {}; },
    reset() { return {}; },
    step() { return {}; },
    snapshot() { return {}; },
    close() {}
  };
  const project = new Project();
  for (const missing of ['initialize', 'reset', 'step', 'snapshot', 'close']) {
    const partial = {...complete};
    delete partial[missing];
    assert.throws(() => new SimulationEngine(partial, project.snapshot(), {seed: 1, stepMs: 100}));
  }
  const admitted = new SimulationEngine(complete, project.snapshot(), {seed: 1, stepMs: 100});
  assert.equal(admitted.status, 'ready');
  admitted.reset();
  admitted.close();
  assert.equal(admitted.status, 'closed');

  // Time ownership: the engine clock advances and hands the provider a declared
  // fixed step. The provider never sets time.
  const received = [];
  const clocked = new SimulationEngine({
    initialize() { return {}; },
    reset() {},
    step(dtMs) { received.push(dtMs); return {}; },
    snapshot() { return {}; },
    close() {}
  }, project.snapshot(), {seed: 7, stepMs: 100});
  clocked.start();
  clocked.step({});
  clocked.step({});
  assert.deepEqual(received, [100, 100], 'the provider was not handed the declared step');
  assert.equal(clocked.snapshot().clock.ticks, 2);
  assert.equal(clocked.snapshot().clock.stepMs, 100);
  clocked.pause();
  clocked.reset();
  assert.equal(clocked.status, 'ready');
  assert.equal(clocked.snapshot().clock.ticks, 0, 'reset did not return the clock to zero');
  clocked.close();

  // The same admitted scenario runs on both reference providers, each reproducible.
  const fidelity = {};
  for (const vehicleModel of ['legacy', SI_MODEL]) {
    const runs = [0, 1].map(() => {
      const engine = createReferenceSimulation(new Project(), {seed: 4242, vehicleModel});
      const result = replayScenario(engine, inputs, {captureLimit: 15});
      engine.close();
      return result;
    });
    assert.deepEqual(runs[0], runs[1], `${vehicleModel} is not reproducible for identical seed and inputs`);
    assert.equal(runs[0].frames.length, 15);
    assert.equal(runs[0].dropped, 0);
    assert.equal(runs[0].final.clock.ticks, 15);
    runs[0].frames.forEach((frame, index) =>
      assert.equal(frame.clock.ticks, index + 1, `${vehicleModel} frame ${index} does not carry its tick`));

    const metadata = runs[0].final.model.metadata;
    assert.equal(metadata.modelKind, 'synthetic-behavioural');
    assert.equal(metadata.sourceKind, 'simulated', `${vehicleModel} does not declare a simulated source`);
    assert.equal(metadata.deterministic, true, `${vehicleModel} does not declare determinism`);
    assert.equal(metadata.stepMs, 100, `${vehicleModel} does not declare a fixed step`);
    assert.ok(typeof metadata.fidelity === 'string' && metadata.fidelity.length > 0,
      `${vehicleModel} declares no fidelity metadata`);
    assert.ok(Array.isArray(metadata.limitations) && metadata.limitations.length > 0
      && metadata.limitations.every(item => typeof item === 'string' && item.length > 0),
      `${vehicleModel} declares no limitations`);
    fidelity[vehicleModel] = metadata.fidelity;
  }
  assert.notEqual(fidelity.legacy, fidelity[SI_MODEL],
    'the two admitted providers declare identical fidelity and are not distinguishable');
});

test('STU-SIM-002 reference dynamics match hand-computed analytic reference cases within the declared discretization', () => {
  // Zero drag isolates the constant-force term so the analytic solution is exact
  // rather than bounded. Drag and traction stay inside the published project bounds.
  const project = new Project();
  project.edit(current => { current.parameters.drag = 0; });
  assert.equal(project.snapshot().parameters.drag, 0);

  const atRest = createReferenceSimulation(project, {seed: 5});
  const initial = atRest.snapshot().model.vehicle;
  assert.equal(initial.timeMs, 0);
  assert.equal(initial.speed, 0, 'the reference state does not start at rest');
  assert.equal(initial.position, 0);
  assert.equal(initial.energy, 0);
  assert.equal(initial.heading, 0);
  assert.equal(initial.brake, 0);
  assert.equal(initial.acceleration, 0);
  atRest.close();

  const accelerate = Array.from({length: 12}, () => ({throttle: 1, brake: 0, steering: .3, friction: 1}));
  const brake = Array.from({length: 6}, () => ({throttle: 0, brake: 1, steering: .3, friction: 1}));
  const engine = createReferenceSimulation(project, {seed: 5});
  assert.equal(engine.snapshot().model.projectAvailability.drive, true, 'drive is unavailable');
  assert.equal(engine.snapshot().model.projectAvailability.brake, true, 'brake is unavailable');
  assert.equal(engine.snapshot().model.projectAvailability.steer, true, 'steer is unavailable');

  const run = replayScenario(engine, [...accelerate, ...brake], {captureLimit: 18});
  engine.close();
  assert.equal(run.frames.length, 18);

  for (let k = 1; k <= 12; k += 1) {
    const state = run.frames[k - 1].model.vehicle;
    const what = `accelerating step ${k}`;
    close(state.timeMs, 100 * k, what);
    close(state.speed, speedAt(k), what);
    close(state.acceleration, k === 1 ? TRACTION : ACCEL, what);
    close(state.position, DT * sumSpeeds(k), what);
    close(state.energy, MASS * TRACTION * DT * sumSpeeds(k) / 3600000, what);
    close(state.heading, YAW_GAIN * .3 * sumSpeeds(k), what);
    close(state.steering, .3, what);
    assert.equal(state.brake, 0, `${what}: brake was commanded while coasting`);
    assert.ok(state.speed <= 90, `${what}: speed passed the published bound`);
  }

  // Documented discretization: right-endpoint Euler over the linear velocity ramp
  // v(t) = ACCEL*t + DT*ROLLING differs from its continuous integral by exactly
  // (1/2)*ACCEL*dt*T. That identity is the assumption under test, not a tolerance.
  const rampSteps = 12;
  const span = rampSteps * DT;
  const continuous = ACCEL * span * span / 2 + DT * ROLLING * span;
  close(run.frames[rampSteps - 1].model.vehicle.position,
    continuous + .5 * ACCEL * DT * span, 'discretization identity');

  // Braking phase: constant net deceleration, so the closed form is exact.
  const entrySpeed = speedAt(rampSteps);
  const entryPosition = DT * sumSpeeds(rampSteps);
  const entryEnergy = MASS * TRACTION * entryPosition / 3600000;
  let heading = YAW_GAIN * .3 * sumSpeeds(rampSteps);
  const deceleration = (BRAKE + ROLLING) * DT;
  for (let m = 1; m <= 6; m += 1) {
    const state = run.frames[rampSteps + m - 1].model.vehicle;
    const what = `braking step ${m}`;
    const speed = entrySpeed - deceleration * m;
    assert.ok(speed > 0, `${what}: the closed form ran past zero and is no longer exact`);
    close(state.timeMs, 100 * (rampSteps + m), what);
    close(state.speed, speed, what);
    close(state.acceleration, -(BRAKE + ROLLING), what);
    close(state.brake, 1, what);
    close(state.position,
      entryPosition + DT * (entrySpeed * m - (BRAKE + ROLLING) * DT * m * (m + 1) / 2), what);
    close(state.energy, entryEnergy, `${what}: energy changed while no drive force was applied`);
    heading += YAW_GAIN * .3 * speed;
    close(state.heading, heading, what);
  }

  // Documented assumptions: the fidelity metadata must carry them, not just numbers.
  const metadata = run.final.model.metadata;
  assert.ok(metadata.limitations.length >= 5, 'limitations are not recorded');
  assert.ok(metadata.limitations.some(item => /not actual|qualification|educational/i.test(item)),
    'no limitation declares the educational, non-qualifying basis');
  for (const [quantity, unit] of [['speed', 'm/s'], ['acceleration', 'm/s²'], ['steering', 'ratio'],
    ['brake', 'ratio'], ['position', 'm']]) {
    assert.equal(metadata.vehicleUnits[quantity], unit, `${quantity} has no documented unit`);
  }
});

test('STU-SIM-004 scenario controls, replay and deterministic fixed-step execution repeat exactly', () => {
  const inputs = Array.from({length: 30}, (_, i) => ({
    throttle: i < 20 ? .6 : 0,
    brake: i >= 20 ? .4 : 0,
    steering: Math.sin(i / 7) * .25,
    friction: 1
  }));

  const engine = createReferenceSimulation(new Project(), {seed: 99});
  assert.equal(engine.status, 'ready');
  assert.equal(engine.snapshot().model.metadata.stepMs, 100, 'the reference profile declares no fixed step');

  // singleStep is admitted outside a running session and reports the paused status.
  const single = engine.singleStep(inputs[0]);
  assert.equal(single.status, 'paused');
  assert.equal(single.clock.ticks, 1);
  assert.equal(single.clock.elapsedMs, 100);
  engine.singleStep(inputs[1]);
  assert.equal(engine.snapshot().clock.ticks, 2);
  const mark = engine.checkpoint();
  assert.equal(mark.version, 1);
  assert.equal(mark.stepMs, 100);
  assert.equal(mark.ticks, 2);
  const beforeReset = engine.snapshot().model;
  engine.reset();
  assert.equal(engine.status, 'ready');
  assert.equal(engine.snapshot().clock.ticks, 0);

  // Full control cycle inside a running session.
  engine.start();
  assert.equal(engine.status, 'running');
  assert.equal(engine.step(inputs[0]).clock.ticks, 1);
  engine.pause();
  assert.equal(engine.status, 'paused');
  engine.resume();
  assert.equal(engine.status, 'running');
  assert.equal(engine.step(inputs[1]).clock.ticks, 2);
  assert.equal(engine.step(inputs[2]).clock.ticks, 3);
  engine.stop();
  assert.equal(engine.status, 'stopped');

  // Restore is transactional: the clock and the model come back together.
  engine.restore(mark);
  assert.equal(engine.status, 'paused');
  const restored = engine.snapshot();
  assert.equal(restored.clock.ticks, 2);
  assert.equal(restored.clock.elapsedMs, 200);
  assert.deepEqual(restored.model.vehicle, beforeReset.vehicle, 'restore did not reproduce the model');
  engine.close();
  assert.equal(engine.status, 'closed');

  // Repeat seed and inputs: the exact sample sequences must be equal.
  const repeated = [0, 1, 2].map(() =>
    replayScenario(createReferenceSimulation(new Project(), {seed: 99}), inputs, {captureLimit: 30}));
  assert.deepEqual(repeated[0], repeated[1]);
  assert.deepEqual(repeated[1], repeated[2]);
  assert.equal(JSON.stringify(repeated[0]), JSON.stringify(repeated[2]));
  assert.equal(repeated[0].frames.length, 30);
  assert.equal(repeated[0].dropped, 0);
  assert.equal(repeated[0].final.clock.ticks, 30);
  assert.equal(repeated[0].final.status, 'stopped');
  repeated[0].frames.forEach((frame, index) =>
    assert.equal(frame.clock.ticks, index + 1, `frame ${index} does not carry its tick`));

  // A second seed is separately reproducible.
  const other = () => replayScenario(createReferenceSimulation(new Project(), {seed: 100}), inputs, {captureLimit: 30});
  const first = other();
  assert.equal(first.final.clock.ticks, 30);
  assert.deepEqual(first, other(), 'the second seed is not reproducible');

  // The capture bound retains a bounded suffix and reports what it dropped, without
  // changing the logical run.
  const bounded = replayScenario(createReferenceSimulation(new Project(), {seed: 99}), inputs, {captureLimit: 10});
  assert.equal(bounded.frames.length, 10);
  assert.equal(bounded.dropped, 20);
  assert.deepEqual(bounded.frames, repeated[0].frames.slice(20));
  assert.equal(bounded.final.clock.ticks, 30, 'the capture bound changed the logical run');

  // Cadence independence: stepping by hand between control calls produces the same
  // logical output as one uninterrupted replay.
  const manual = createReferenceSimulation(new Project(), {seed: 99});
  manual.start();
  const handDriven = inputs.map(input => manual.step(input));
  manual.stop();
  manual.close();
  assert.deepEqual(handDriven.map(frame => frame.model.vehicle),
    repeated[0].frames.map(frame => frame.model.vehicle), 'manual cadence changed the logical output');
});
