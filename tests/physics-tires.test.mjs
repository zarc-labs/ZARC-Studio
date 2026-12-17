/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Bounded educational tire models (mission §16): magic-formula-lite validity
   range and friction cap, slip ratio with the published standstill floor,
   single-track slip angle, friction-circle combination and utilization. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  TIRE_MODEL, TIRE_LIMITS, TIRE_DEFAULT_COEFFICIENTS, TIRE_INTERPRETATION,
  magicFormulaForce, slipRatio, axleSlipAngle, combineFrictionCircle, tractionUtilization
} from '../lab/physics-tires.mjs';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`);

test('tire model identity and interpretation are published and immutable', () => {
  assert.equal(TIRE_MODEL, 'magic-formula-lite/1');
  assert.ok(Object.isFrozen(TIRE_LIMITS));
  assert.ok(Object.isFrozen(TIRE_DEFAULT_COEFFICIENTS));
  assert.deepEqual(TIRE_DEFAULT_COEFFICIENTS, {B: 10, C: 1.9, E: 0.97});
  assert.match(TIRE_INTERPRETATION, /not a tyre qualification/);
  assert.match(TIRE_INTERPRETATION, /not physical validation/);
});

test('magic formula is zero-slip-zero, sign-following and friction-capped', () => {
  const base = {friction: 1.0, verticalLoadN: 1000};
  close(magicFormulaForce({...base, slip: 0}), 0, 0);
  const D = 1.0 * 1000;
  let peak = 0;
  for (let i = -200; i <= 200; i++) {
    const s = i / 200;
    const f = magicFormulaForce({...base, slip: s});
    assert.ok(Math.abs(f) <= D + 1e-9, 'force never exceeds the friction cap mu*Fz');
    if (s > 0) assert.ok(f > 0 || s === 0, 'positive slip gives positive force');
    if (s < 0) assert.ok(f < 0, 'negative slip gives negative force');
    peak = Math.max(peak, Math.abs(f));
  }
  assert.ok(peak >= 0.9 * D, 'the published coefficient set reaches near-peak grip');
  // Determinism: the same call twice is bit-identical.
  assert.equal(magicFormulaForce({...base, slip: 0.13}), magicFormulaForce({...base, slip: 0.13}));
});

test('magic formula refuses inputs outside the published validity range', () => {
  const base = {friction: 1.0, verticalLoadN: 1000};
  assert.throws(() => magicFormulaForce({...base, friction: 0.04}), /friction/);
  assert.throws(() => magicFormulaForce({...base, friction: 1.6}), /friction/);
  assert.throws(() => magicFormulaForce({...base, verticalLoadN: -1}), /vertical load/);
  assert.throws(() => magicFormulaForce({...base, verticalLoadN: 20001}), /vertical load/);
  assert.throws(() => magicFormulaForce({...base, slip: 1.2}), /slip/);
  assert.throws(() => magicFormulaForce({...base, slip: -1.5}), /slip/);
  assert.throws(() => magicFormulaForce({...base, slip: NaN}), /slip/);
  assert.throws(() => magicFormulaForce({...base, slip: 0, coefficients: {B: 0.5, C: 1.9, E: 0.97}}), /coefficient/);
  assert.throws(() => magicFormulaForce({...base, slip: 0, coefficients: {B: 10, C: 3.5, E: 0.97}}), /coefficient/);
  assert.throws(() => magicFormulaForce({...base, slip: 0, coefficients: {B: 10, C: 1.9, E: 2.5}}), /coefficient/);
  // Boundary values themselves are admitted.
  close(magicFormulaForce({friction: 0.05, verticalLoadN: 0, slip: 0}), 0);
  assert.ok(Number.isFinite(magicFormulaForce({friction: 1.5, verticalLoadN: 20000, slip: 1})));
});

test('slip ratio uses the published standstill floor and speed limits', () => {
  close(slipRatio(10, 10), 0);
  close(slipRatio(11, 10), 0.1);
  close(slipRatio(9, 10), -0.1);
  close(slipRatio(0, 0), 0);
  close(slipRatio(2, 0), 4); // (2-0)/max(0,0.5)
  close(slipRatio(10.6, 10.4), 0.2 / 10.4, 1e-12); // above the floor: divided by |v|
  assert.throws(() => slipRatio(201, 0), /limits/);
  assert.throws(() => slipRatio(0, -201), /limits/);
  assert.throws(() => slipRatio(NaN, 0), /limits/);
});

test('axle slip angle honours the low-speed floor and published geometry limits', () => {
  // Below the speed floor the published result is exactly zero.
  close(axleSlipAngle({vx: 0.4, vy: 3, yawRate: 2, axleDistanceM: 1.35, steerRad: 0.5}), 0);
  // Pure steering at speed: alpha = atan(0) - steer.
  close(axleSlipAngle({vx: 10, vy: 0, yawRate: 0, axleDistanceM: 1.35, steerRad: 0.1}), -0.1);
  // Cornering feed: alpha = atan((vy + r*d)/vx).
  close(axleSlipAngle({vx: 10, vy: 0, yawRate: 0.1, axleDistanceM: 1.35}), Math.atan(0.135 / 10));
  assert.throws(() => axleSlipAngle({vx: 0.05, vy: 0, yawRate: 0, axleDistanceM: 1}), /state/);
  assert.throws(() => axleSlipAngle({vx: 81, vy: 0, yawRate: 0, axleDistanceM: 1}), /state/);
  assert.throws(() => axleSlipAngle({vx: 10, vy: 51, yawRate: 0, axleDistanceM: 1}), /state/);
  assert.throws(() => axleSlipAngle({vx: 10, vy: 0, yawRate: 21, axleDistanceM: 1}), /state/);
  assert.throws(() => axleSlipAngle({vx: 10, vy: 0, yawRate: 0, axleDistanceM: 11}), /geometry/);
  assert.throws(() => axleSlipAngle({vx: 10, vy: 0, yawRate: 0, axleDistanceM: 1, steerRad: 1.3}), /geometry/);
});

test('friction-circle combination scales uniformly to the capacity', () => {
  const inside = combineFrictionCircle({longitudinalN: 3, lateralN: 4, capacityN: 5});
  assert.equal(inside.saturated, false);
  assert.equal(inside.scale, 1);
  close(inside.longitudinalN, 3); close(inside.lateralN, 4);
  const outside = combineFrictionCircle({longitudinalN: 3, lateralN: 4, capacityN: 2.5});
  assert.equal(outside.saturated, true);
  close(outside.scale, 0.5);
  close(outside.longitudinalN, 1.5); close(outside.lateralN, 2);
  close(Math.hypot(outside.longitudinalN, outside.lateralN), 2.5);
  // Zero forces pass through; zero capacity annihilates.
  const zero = combineFrictionCircle({longitudinalN: 0, lateralN: 0, capacityN: 5});
  assert.equal(zero.saturated, false);
  const cap0 = combineFrictionCircle({longitudinalN: 3, lateralN: 4, capacityN: 0});
  assert.equal(cap0.saturated, true);
  close(cap0.longitudinalN, 0); close(cap0.lateralN, 0);
  assert.throws(() => combineFrictionCircle({longitudinalN: 2e6, lateralN: 0, capacityN: 5}), /limits/);
  assert.throws(() => combineFrictionCircle({longitudinalN: 1, lateralN: 0, capacityN: -1}), /limits/);
});

test('traction utilization is the capped grip ratio', () => {
  close(tractionUtilization({longitudinalN: 3, lateralN: 4, capacityN: 5}), 1);
  close(tractionUtilization({longitudinalN: 1.5, lateralN: 2, capacityN: 5}), 0.5);
  close(tractionUtilization({longitudinalN: 30, lateralN: 40, capacityN: 5}), 1); // capped at 1
  close(tractionUtilization({longitudinalN: 0, lateralN: 0, capacityN: 0}), 0);
  assert.throws(() => tractionUtilization({longitudinalN: 0, lateralN: 0, capacityN: -1}), /limits/);
});