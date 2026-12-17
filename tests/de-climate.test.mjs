// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WAVE W4 / S11-18 — cabin HVAC owning model (lab/physics-climate.mjs).
   Cabin temperature integrates on the admitted thermal fixture; these tests
   prove setpoint tracking, power gating, AC heating removal, energy
   accounting, blower influence, determinism and domain refusals. Simulation
   only: no thermal-comfort or physical qualification is asserted. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createClimateModel, CLIMATE_MODEL, CLIMATE_LIMITS} from '../lab/physics-climate.mjs';

test('the climate model declares its identity and published limits', () => {
 assert.equal(CLIMATE_MODEL, 'cabin-hvac/1');
 assert.deepEqual(CLIMATE_LIMITS.setpointC, [15, 35]);
 const model = createClimateModel();
 const snap = model.snapshot();
 assert.equal(snap.model, CLIMATE_MODEL);
 assert.equal(snap.power, false);
 assert.equal(snap.setpointC, 21);
 assert.equal(snap.cumulativeElectricalWh, 0);
});

test('parameters and inputs outside the published domain are refused', () => {
 assert.throws(() => createClimateModel({setpointC: 100}), /outside published limits/);
 assert.throws(() => createClimateModel({blowerPct: -1}), /outside published limits/);
 assert.throws(() => createClimateModel({nope: 1}), /Unknown climate parameter/);
 const model = createClimateModel();
 assert.throws(() => model.step({dtMs: 0, ambientC: 20}), /outside published domain/);
 assert.throws(() => model.step({dtMs: 100, ambientC: 200}), /outside published domain/);
 assert.throws(() => model.setSetpoint(50), /outside published limits/);
 assert.throws(() => model.setBlowerPct(101), /outside published limits/);
 assert.throws(() => model.setPower('yes'), /boolean/);
});

test('heater power-off: the cabin drifts toward ambient with zero actuator power', () => {
 const model = createClimateModel({cabinCapacityJPerK: 20000, coolingWPerK: 50});
 for (let i = 0; i < 200; i++) model.step({dtMs: 500, ambientC: 5});
 const snap = model.snapshot();
 assert.ok(snap.cabinTemperatureC > 5 && snap.cabinTemperatureC < 20, 'cabin relaxes toward ambient from 20C');
 assert.equal(snap.heaterW, 0);
 assert.equal(snap.acW, 0);
 assert.equal(snap.cumulativeElectricalWh, 0);
});

test('with power on, the heater drives the cabin into and keeps it in the setpoint band', () => {
 const model = createClimateModel({setpointC: 32, heaterMaxW: 4000, cabinCapacityJPerK: 20000, coolingWPerK: 50});
 model.setPower(true);
 let previous = model.snapshot().cabinTemperatureC;
 let rose = false;
 for (let i = 0; i < 600; i++) {
  const res = model.step({dtMs: 500, ambientC: 0});
  if (res.temperatureC > previous + 1e-9) rose = true;
  previous = res.temperatureC;
 }
 const snap = model.snapshot();
 assert.ok(rose, 'heating from below setpoint must raise the cabin');
 assert.ok(snap.cabinTemperatureC > 30, 'cabin must reach the 32C setpoint band');
 assert.ok(snap.cabinTemperatureC < 34, 'deadband control must not run away past the setpoint');
 assert.ok(snap.cumulativeElectricalWh > 0, 'HVAC energy must accumulate');
});

test('AC removes heat under hot ambient and energy accounting stays positive', () => {
 // Published limitation of the conductance AC model: it lowers the heat-ingress
 // equilibrium but cannot pull the cabin below ambient. Prove both honestly.
 const run = power => {
  const model = createClimateModel({setpointC: 16, acMaxW: 3000, cabinCapacityJPerK: 20000, coolingWPerK: 50});
  model.setPower(power);
  for (let i = 0; i < 4000; i++) model.step({dtMs: 500, ambientC: 35, solarW: 800});
  return model.snapshot();
 };
 const withAc = run(true), without = run(false);
 assert.ok(withAc.cabinTemperatureC < without.cabinTemperatureC - 5, 'AC must substantially reduce heat ingress');
 assert.ok(withAc.cabinTemperatureC > 35, 'the conductance model must not claim cooling below ambient');
 assert.ok(withAc.acW > 0 && withAc.cumulativeElectricalWh > 0);
 assert.equal(without.acW, 0);
});

test('blower percentage modulates heater delivery and waste heat', () => {
 const low = createClimateModel({setpointC: 30, blowerPct: 10});
 const high = createClimateModel({setpointC: 30, blowerPct: 100});
 low.setPower(true); high.setPower(true);
 const rl = low.step({dtMs: 1000, ambientC: 0});
 const rh = high.step({dtMs: 1000, ambientC: 0});
 assert.ok(rh.heaterW > rl.heaterW, 'full blower delivers more heater power at the same error');
 assert.ok(rh.blowerHeatW > rl.blowerHeatW);
});

test('setpoint and blower commands are stored and snapshotted', () => {
 const model = createClimateModel();
 model.setSetpoint(24.5);
 model.setBlowerPct(70);
 const snap = model.snapshot();
 assert.equal(snap.setpointC, 24.5);
 assert.equal(snap.blowerPct, 70);
});

test('identical input sequences give byte-identical snapshots (determinism)', () => {
 const build = () => {
  const model = createClimateModel({setpointC: 28});
  model.setPower(true);
  model.setBlowerPct(55);
  for (let i = 0; i < 60; i++) model.step({dtMs: 250, ambientC: 10 + (i % 5), solarW: (i % 3) * 100});
  return model.snapshot();
 };
 assert.equal(JSON.stringify(build()), JSON.stringify(build()));
});