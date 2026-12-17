// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WAVE W4 / S11-10 — suspension owning model (lab/physics-suspension.mjs).
   Quarter-car steps run the admitted suspension fixture; these tests prove the
   deterministic owning surface, mode damping ordering, slew-limited ride-height
   command, input clamping and refusal outside the published domain. Simulation
   only: no physical qualification is asserted here. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSuspensionModel, SUSPENSION_MODEL, CORNERS, DAMPING_MODES, SUSPENSION_LIMITS} from '../lab/physics-suspension.mjs';

const settle = (model, steps = 400) => { for (let i = 0; i < steps; i++) model.step({dtMs: 25, roadDisplacementM: Object.fromEntries(CORNERS.map(c => [c, 0]))}); };

test('the suspension model declares its identity, corners and published limits', () => {
 assert.equal(SUSPENSION_MODEL, 'suspension-quarter-car/1');
 assert.deepEqual(CORNERS, ['front-left', 'front-right', 'rear-left', 'rear-right']);
 assert.deepEqual(Object.keys(DAMPING_MODES), ['comfort', 'standard', 'sport']);
 assert.ok(SUSPENSION_LIMITS.slewMMPerS > 0);
 const model = createSuspensionModel();
 assert.equal(model.model, SUSPENSION_MODEL);
 const snap = model.snapshot();
 assert.equal(snap.timeMs, 0);
 assert.equal(snap.mode, 'standard');
 assert.equal(snap.corners.length, 4);
 for (const corner of snap.corners) { assert.equal(corner.displacementM, 0); assert.equal(corner.velocityMps, 0); }
});

test('parameters outside the published limits are refused, not clamped silently', () => {
 assert.throws(() => createSuspensionModel({springRateNPerM: 1}), /outside published limits/);
 assert.throws(() => createSuspensionModel({dampingNsPerM: NaN}), /outside published limits/);
 assert.throws(() => createSuspensionModel({unknown: 1}), /Unknown suspension parameter/);
 const model = createSuspensionModel();
 assert.throws(() => model.step({dtMs: 0}), /outside published domain/);
 assert.throws(() => model.step({dtMs: 25, roadDisplacementM: {'front-left': 'bump'}}), /must be a finite number/);
});

test('a road bump produces a damped oscillation that settles back to rest', () => {
 const model = createSuspensionModel();
 model.step({dtMs: 25, roadDisplacementM: {'front-left': 0.2}});
 // Extremum detection: a corner peak is the sample before the velocity/delta sign flips.
 const peaks = [];
 let previous = model.snapshot().corners[0].displacementM;
 let prevDelta = 0;
 for (let i = 0; i < 800 && peaks.length < 4; i++) {
  model.step({dtMs: 25, roadDisplacementM: Object.fromEntries(CORNERS.map(c => [c, 0]))});
  const d = model.snapshot().corners[0].displacementM;
  const delta = d - previous;
  if (prevDelta !== 0 && Math.sign(delta) !== 0 && Math.sign(delta) !== Math.sign(prevDelta)) peaks.push(previous);
  if (delta !== 0) prevDelta = delta;
  previous = d;
 }
 assert.ok(peaks.length >= 3, 'expected an oscillating response, saw ' + peaks.length + ' extrema');
 assert.ok(Math.abs(peaks[1]) < Math.abs(peaks[0]), 'first overshoot must decay');
 assert.ok(Math.abs(peaks[2]) < Math.abs(peaks[1]), 'second overshoot must decay');
 const rest = model.snapshot().corners[0];
 assert.ok(Math.abs(rest.displacementM) < 1e-3 && Math.abs(rest.velocityMps) < 1e-3, 'corner must settle near rest');
});

test('damping modes order the effective damper as comfort < standard < sport', () => {
 const comfort = createSuspensionModel(), standard = createSuspensionModel(), sport = createSuspensionModel();
 comfort.setMode('comfort'); sport.setMode('sport');
 const c = comfort.snapshot().dampingNsPerMEffective, s = standard.snapshot().dampingNsPerMEffective, p = sport.snapshot().dampingNsPerMEffective;
 assert.ok(c < s && s < p);
 assert.throws(() => comfort.setMode('racing'), /Unknown damping mode/);
});

test('the ride-height command is slew-limited and converges deterministically', () => {
 const model = createSuspensionModel();
 model.setRideHeightCommand(0.05);
 model.step({dtMs: 100});
 const first = model.snapshot().rideHeightOffsetM;
 const maxPerStep = SUSPENSION_LIMITS.slewMMPerS / 1000 * 0.1;
 assert.ok(first <= maxPerStep + 1e-12, 'one step may not exceed the slew bound');
 assert.ok(first > 0);
 settle(model, 200);
 assert.equal(model.snapshot().rideHeightOffsetM, 0.05, 'command must converge');
 assert.throws(() => model.setRideHeightCommand(1), /outside published limits/);
});

test('oversized road inputs are clamped into the fixture range and the clamp is recorded', () => {
 const model = createSuspensionModel();
 model.step({dtMs: 25, roadDisplacementM: {'front-right': 2}});
 const snap = model.snapshot();
 assert.equal(snap.clampedInputs['roadfront-right'], true);
 assert.equal(snap.corners.find(c => c.id === 'front-right').clamped, true);
});

test('identical input sequences give byte-identical snapshots (determinism)', () => {
 const build = () => {
  const model = createSuspensionModel({springRateNPerM: 50000, dampingNsPerM: 5000});
  model.setMode('sport');
  model.setRideHeightCommand(-0.03);
  for (let i = 0; i < 50; i++) model.step({dtMs: 25, roadDisplacementM: {'front-left': (i % 2 ? 0.1 : -0.1)}});
  return model.snapshot();
 };
 assert.equal(JSON.stringify(build()), JSON.stringify(build()));
});