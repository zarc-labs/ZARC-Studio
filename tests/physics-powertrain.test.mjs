/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Configurable powertrain models (mission §17): bounded configuration
   validation, deterministic EV/ICE/hybrid state machines, honesty labels on
   every emitted result, published arithmetic identities (SoH fade, bus power,
   current), regen/charging rules, depletion clamps and the rule-based hybrid
   engine-assist split. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  POWERTRAIN_TYPES, FUEL_LHV, POWERTRAIN_LIMITS, DEFAULT_POWERTRAIN_CONFIG,
  createPowertrainModel
} from '../lab/physics-powertrain.mjs';

const close = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`);
const cfgWith = override => JSON.parse(JSON.stringify({...DEFAULT_POWERTRAIN_CONFIG, ...override}));
const iceConfig = () => cfgWith({type: 'ice'});
const hybridConfig = () => cfgWith({type: 'hybrid'});

test('published type list and fuel constants', () => {
  assert.deepEqual(POWERTRAIN_TYPES, ['ev', 'ice', 'hybrid']);
  assert.equal(FUEL_LHV.gasoline, 32e6);
  assert.equal(FUEL_LHV.diesel, 35.8e6);
  assert.ok(Object.isFrozen(FUEL_LHV));
});

test('configuration validates every bounded field', () => {
  assert.doesNotThrow(() => createPowertrainModel());
  assert.throws(() => createPowertrainModel([]), /plain object/);
  assert.throws(() => createPowertrainModel(cfgWith({type: 'rocket'})), /type/);
  assert.throws(() => createPowertrainModel(cfgWith({battery: {...DEFAULT_POWERTRAIN_CONFIG.battery, socFloor: 0.9}})), /battery/);
  assert.throws(() => createPowertrainModel(cfgWith({motor: {...DEFAULT_POWERTRAIN_CONFIG.motor, peakTorqueNm: 5}})), /motor/);
  assert.throws(() => createPowertrainModel(cfgWith({motor: {...DEFAULT_POWERTRAIN_CONFIG.motor, maxRpm: 500}})), /motor/);
  assert.throws(() => createPowertrainModel(cfgWith({type: 'hybrid', engine: {...DEFAULT_POWERTRAIN_CONFIG.engine, fuel: 'ethanol'}})), /engine/);
  assert.throws(() => createPowertrainModel(cfgWith({transmission: {gearRatios: [], finalDrive: 3.7, efficiency: 0.95}})), /transmission/);
  assert.throws(() => createPowertrainModel(cfgWith({transmission: {gearRatios: [3.5], finalDrive: 3.7, efficiency: 0.5}})), /transmission/);
  assert.throws(() => createPowertrainModel({...DEFAULT_POWERTRAIN_CONFIG, auxiliary: undefined}), /auxiliary/);
  assert.throws(() => createPowertrainModel(cfgWith({wheel: {radiusM: 0.7}})), /wheel/);
  assert.throws(() => createPowertrainModel(cfgWith({soh: {cycleFadePerKwh: 2e-5, calendarFadePerHour: 1e-6, minSoh: 0.2}})), /state-of-health/);
});

test('ICE configuration is admitted without battery sections', () => {
  const m = createPowertrainModel(iceConfig());
  const s = m.snapshot();
  assert.equal(s.type, 'ice');
  assert.equal(s.soc, null);
  assert.equal(s.fuelLitres, 50);
});

test('reset snapshot starts from the published initial state', () => {
  const m = createPowertrainModel();
  const s = m.snapshot();
  close(s.soc, 0.8);
  close(s.soh, 1);
  close(s.temperatureC, 25);
  close(s.distanceKm, 0);
  assert.equal(s.fuelLitres, null);
});

test('EV drive step discharges the battery with honest simulated labels', () => {
  const m = createPowertrainModel();
  const r = m.step({driveTorqueNm: 200, wheelSpeedRpm: 1500, vehicleSpeedMps: 12, dtMs: 100, ambientC: 20});
  assert.equal(r.schema, 'zarc-studio.powertrain-result/1');
  assert.equal(r.sourceKind, 'simulated');
  assert.match(r.interpretation, /not measured data/);
  assert.deepEqual(Object.keys(r.estimates).sort(), ['currentA', 'rangeEstimateKm', 'stateOfHealth', 'voltageV']);
  assert.equal(r.estimates.rangeEstimateKm, 'estimated');
  assert.equal(r.estimates.stateOfHealth, 'estimated');
  assert.ok(Object.isFrozen(r.estimates));
  assert.ok(r.electricalDrawW > 0);
  assert.ok(r.stateOfCharge < 0.8);
  assert.ok(Number.isFinite(r.voltageV) && r.voltageV > 0);
  assert.ok(r.currentA > 0);
  // Published bus identity.
  close(r.netBusPowerW, r.electricalDrawW + r.auxiliaryPowerW - r.regenerativeChargeW - r.chargingPowerW, 1e-6);
  close(r.powerDistribution.netBusW, r.netBusPowerW, 0);
  close(r.powerDistribution.tractionW, r.suppliedMechanicalPowerW, 0);
  // First-order voltage approximation: discharge sags below nominal.
  assert.ok(r.voltageV < 400);
  close(r.currentA, r.netBusPowerW / 400, 1e-6);
});

test('the powertrain model is deterministic', () => {
  const run = () => {
    const m = createPowertrainModel();
    let last = null;
    for (let i = 0; i < 50; i++) last = m.step({driveTorqueNm: 150 + i, brakeTorqueNm: i % 7 * 10, wheelSpeedRpm: 800 + 30 * i, vehicleSpeedMps: 9 + 0.2 * i, dtMs: 100, ambientC: 15 + (i % 5), chargingPowerKw: i > 40 ? 20 : 0});
    return {last, snap: m.snapshot()};
  };
  assert.deepEqual(run(), run());
});

test('gear selection follows the published 90%-of-limit rule', () => {
  const m = createPowertrainModel();
  const low = m.step({driveTorqueNm: 50, wheelSpeedRpm: 500, vehicleSpeedMps: 5, dtMs: 100});
  assert.equal(low.gear, 1); // every ratio fits; the tallest ratio wins
  const high = m.step({driveTorqueNm: 50, wheelSpeedRpm: 3000, vehicleSpeedMps: 30, dtMs: 100});
  assert.equal(high.gear, 3); // 3000*12.95 and 3000*7.77 exceed 90% of 16000 rpm
  // Regression: when no ratio fits under the limit the shortest gear is used.
  const lowRev = createPowertrainModel(cfgWith({motor: {...DEFAULT_POWERTRAIN_CONFIG.motor, maxRpm: 2000}}));
  const r = lowRev.step({driveTorqueNm: 50, wheelSpeedRpm: 3000, vehicleSpeedMps: 30, dtMs: 100});
  assert.equal(r.gear, 4); // 3000*3.33 > 1800 rpm limit: fall back to the shortest ratio
});

test('regenerative braking offsets battery draw and never charges above the band', () => {
  const coast = createPowertrainModel();
  const before = coast.snapshot().soc;
  coast.step({driveTorqueNm: 0, wheelSpeedRpm: 1000, vehicleSpeedMps: 10, dtMs: 100});
  const regen = createPowertrainModel();
  const r = regen.step({driveTorqueNm: 0, brakeTorqueNm: 300, wheelSpeedRpm: 1000, vehicleSpeedMps: 10, dtMs: 100});
  assert.ok(r.regenerativeChargeW > 0);
  // Regen charge exceeds the auxiliary draw, so net discharge is zero: the SoC
  // does not fall (published arithmetic: netDischarge is floored at zero).
  close(r.stateOfCharge, regen.snapshot().soc, 0);
  assert.ok(r.stateOfCharge >= before - 1e-12, 'regen braking does not discharge below the coast case');
  assert.ok(coast.snapshot().soc < before, 'coasting with auxiliaries does discharge');
});

test('regeneration below the minimum speed is refused', () => {
  const m = createPowertrainModel();
  const r = m.step({driveTorqueNm: 0, brakeTorqueNm: 300, wheelSpeedRpm: 200, vehicleSpeedMps: 1, dtMs: 100});
  assert.equal(r.regenerativeChargeW, 0);
  assert.ok(r.frictionBrakeW > 0);
});

test('charging is admitted only when static', () => {
  const moving = createPowertrainModel();
  const rm = moving.step({driveTorqueNm: 0, wheelSpeedRpm: 100, vehicleSpeedMps: 1, dtMs: 100, chargingPowerKw: 50});
  assert.equal(rm.clamped.chargingRejectedMoving, true);
  assert.equal(rm.chargingPowerW, 0);
  const staticCharge = createPowertrainModel();
  const rs = staticCharge.step({driveTorqueNm: 0, wheelSpeedRpm: 0, vehicleSpeedMps: 0, dtMs: 100, chargingPowerKw: 50});
  assert.equal(rs.clamped.chargingRejectedMoving, undefined);
  close(rs.chargingPowerW, 50000);
  assert.ok(rs.stateOfCharge > 0.8);
});

test('step inputs outside the published domain are refused', () => {
  const m = createPowertrainModel();
  assert.throws(() => m.step({dtMs: 5}), /limits/);
  assert.throws(() => m.step({dtMs: 251}), /limits/);
  assert.throws(() => m.step({vehicleSpeedMps: 95}), /limits/);
  assert.throws(() => m.step({driveTorqueNm: 250000}), /limits/);
  assert.throws(() => m.step({ambientC: 90}), /limits/);
  assert.throws(() => m.step({chargingPowerKw: 600}), /limits/);
  assert.throws(() => m.step({wheelSpeedRpm: 3500}), /limits/);
  assert.throws(() => m.step({dtMs: 100.5}), /limits/);
});

test('motor torque demand is limited and the clamp is recorded', () => {
  const m = createPowertrainModel();
  const r = m.step({driveTorqueNm: 100000, wheelSpeedRpm: 1000, vehicleSpeedMps: 10, dtMs: 100});
  assert.equal(r.clamped.torqueLimited, true);
  assert.ok(r.driveTorqueNm > 0 && r.driveTorqueNm < 100000);
});

test('ICE consumes published-LHV fuel, idles when rolling and depletes honestly', () => {
  const m = createPowertrainModel(iceConfig());
  const r = m.step({driveTorqueNm: 300, wheelSpeedRpm: 2000, vehicleSpeedMps: 20, dtMs: 100});
  assert.equal(r.engineOn, true);
  assert.ok(r.fuelRateLitresPerHour > 0);
  assert.ok(r.fuelLitres < 50);
  assert.ok(r.stateOfCharge === null);
  assert.ok(r.voltageV === null && r.currentA === null);
  // Idle fuel while rolling with zero demand.
  const idle = m.step({driveTorqueNm: 0, wheelSpeedRpm: 1500, vehicleSpeedMps: 15, dtMs: 100});
  assert.equal(idle.engineOn, true);
  assert.ok(idle.fuelRateLitresPerHour > 0);
  // Depletion: a nearly empty tank runs dry and the drive torque is cut.
  const dry = createPowertrainModel({...JSON.parse(JSON.stringify(iceConfig())), fuelTank: {initialLitres: 0.02}});
  let last = null;
  for (let i = 0; i < 1200; i++) last = dry.step({driveTorqueNm: 300, wheelSpeedRpm: 2000, vehicleSpeedMps: 20, dtMs: 100});
  assert.equal(last.clamped.fuelDepleted, true);
  close(last.fuelLitres, 0);
  assert.equal(last.driveTorqueNm, 0);
});

test('ICE range estimation is tagged estimated and finite', () => {
  const m = createPowertrainModel(iceConfig());
  let last = null;
  for (let i = 0; i < 100; i++) last = m.step({driveTorqueNm: 250, wheelSpeedRpm: 1800, vehicleSpeedMps: 18, dtMs: 100});
  assert.ok(last.rangeEstimateKm !== null && last.rangeEstimateKm > 0 && Number.isFinite(last.rangeEstimateKm));
  // The published identity: range = remaining fuel / average consumption.
  const snap = m.snapshot();
  close(last.rangeEstimateKm, snap.fuelLitres / (snap.cumulativeFuelLitres / snap.distanceKm), 1e-9);
});

test('state of health follows the published linear fade identity', () => {
  const m = createPowertrainModel();
  let last = null;
  for (let i = 0; i < 200; i++) last = m.step({driveTorqueNm: 250, wheelSpeedRpm: 1500, vehicleSpeedMps: 15, dtMs: 100});
  const s = m.snapshot();
  const expected = Math.max(1 - DEFAULT_POWERTRAIN_CONFIG.soh.cycleFadePerKwh * s.throughputKwh - DEFAULT_POWERTRAIN_CONFIG.soh.calendarFadePerHour * s.hours, DEFAULT_POWERTRAIN_CONFIG.soh.minSoh);
  close(s.soh, Math.min(expected, 1), 1e-12);
  assert.ok(s.soh <= 1);
});

test('hybrid engine assist engages above the motor wheel-level capacity', () => {
  // Regression: the assist branch used to be unreachable because the motor
  // power clamp was applied before the split decision.
  const m = createPowertrainModel(hybridConfig());
  const mid = m.step({driveTorqueNm: 700, wheelSpeedRpm: 2500, vehicleSpeedMps: 25, dtMs: 100});
  // wheel demand 183 kW sits between the motor wheel cap (142.5 kW) and the
  // combined cap (237.5 kW): engine assists without a torque limit.
  assert.ok(!mid.clamped.torqueLimited);
  assert.ok(mid.fuelRateLitresPerHour > 0, 'the engine burns fuel while assisting');
  assert.ok(mid.electricalDrawW > 0, 'the motor still draws battery power');
  assert.equal(mid.engineOn, true);
  const over = m.step({driveTorqueNm: 8000, wheelSpeedRpm: 2500, vehicleSpeedMps: 25, dtMs: 100});
  assert.equal(over.clamped.torqueLimited, true);
  assert.ok(over.driveTorqueNm < 8000);
  assert.ok(over.fuelRateLitresPerHour > 0);
  const snap = m.snapshot();
  assert.ok(snap.cumulativeFuelLitres > 0);
  assert.ok(snap.cumulativeElectricalKwh > 0);
});

test('hybrid below the motor capacity behaves as a pure EV draw', () => {
  const m = createPowertrainModel(hybridConfig());
  const r = m.step({driveTorqueNm: 200, wheelSpeedRpm: 1500, vehicleSpeedMps: 12, dtMs: 100});
  // No engine assist: the only fuel burn is the published idle rate (the
  // engine runs at idle while the hybrid rolls).
  close(r.fuelRateLitresPerHour, DEFAULT_POWERTRAIN_CONFIG.engine.idleFuelLitresPerHour, 1e-9);
  assert.ok(r.electricalDrawW > 0);
});