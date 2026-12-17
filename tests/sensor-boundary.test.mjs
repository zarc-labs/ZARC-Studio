/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Sensor + ADAS simulation-only boundary enforcement: frozen labels on every
   sensor reading and controller output, bounded actuation domains, simulated-
   only recording admission, and source scans proving no code path in the
   virtual sensor or ADAS sample modules can reach physical hardware or claim
   measured/production-qualified status. Follows the physical-adapter boundary
   test pattern. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SENSOR_BOUNDARY} from '../lab/sensor-schema.mjs';
import {createSensorSuite} from '../lab/sensor-models.mjs';
import {createSensorRecorder} from '../lab/sensor-recording.mjs';
import {ADAS_BOUNDARY, validateAdasAction, ADAS_ACTION_DOMAIN, adasControllerDescriptor, ADAS_CONTROLLERS} from '../lab/adas-contract.mjs';
import {createAdasController, ADAS_CONTROLLER_IDS} from '../lab/adas-controllers.mjs';

const SENSOR_ADAS_MODULES = ['sensor-models.mjs', 'sensor-recording.mjs', 'sensor-rng.mjs',
  'sensor-scene.mjs', 'sensor-schema.mjs', 'sensor-views.mjs', 'adas-contract.mjs',
  'adas-controllers.mjs', 'adas-demo-b.mjs', 'adas-sha256.mjs'];
const readModuleSources = files =>
  files.map(name => readFileSync(new URL('../lab/' + name, import.meta.url), 'utf8'));

test('sensor boundary label is frozen and never claims measurement or qualification', () => {
 assert.equal(SENSOR_BOUNDARY.classification, 'SIMULATION_ONLY');
 assert.equal(SENSOR_BOUNDARY.sourceKind, 'simulated');
 assert.equal(SENSOR_BOUNDARY.productionQualified, false);
 assert.equal(SENSOR_BOUNDARY.measuredData, false);
 assert.equal(SENSOR_BOUNDARY.physicalQualification, 'NOT CLAIMED');
 assert.ok(Object.isFrozen(SENSOR_BOUNDARY));
 assert.throws(() => {SENSOR_BOUNDARY.classification = 'MEASURED';});
 assert.throws(() => {SENSOR_BOUNDARY.measuredData = true;});
 assert.throws(() => {SENSOR_BOUNDARY.productionQualified = true;});
 assert.throws(() => {Object.defineProperty(SENSOR_BOUNDARY, 'physicalVehicleControlAuthority', {value: true});});
});

test('every sensor reading carries the simulated boundary; recordings admit simulated data only', () => {
 const suite = createSensorSuite([{id: 'gnss', kind: 'gnss', mount: {position: [0, 1.5, 0]}}], {seed: 1});
 const out = suite.step({timeMs: 0, x: 0, z: 0, heading: 0, speed: 1, acceleration: 0, yawRate: 0, steering: 0}, {objects: []});
 assert.equal(out.sourceKind, 'simulated');
 assert.equal(out.boundary, SENSOR_BOUNDARY);
 assert.equal(out.readings.length, 1);
 assert.equal(out.readings[0].sourceKind, 'simulated');
 assert.equal(out.readings[0].boundary, SENSOR_BOUNDARY);
 const recorder = createSensorRecorder(8);
 recorder.add(out);
 for (const forged of [
  {version: 1, timeMs: 0, readings: [{sensorId: 'x', quality: 'valid', sourceKind: 'measured', boundary: {classification: 'MEASURED'}}]},
  {version: 1, timeMs: 0, readings: [{sensorId: 'x', quality: 'valid', sourceKind: 'simulated', boundary: {classification: 'PRODUCTION'}}]}
 ]) assert.throws(() => recorder.add(forged));
 const exported = recorder.export();
 assert.equal(exported.boundary, SENSOR_BOUNDARY);
 assert.throws(() => {exported.sourceKind = 'measured';});
});

test('ADAS actions are bounded simulation inputs, never hardware commands', () => {
 assert.deepEqual(ADAS_ACTION_DOMAIN, {throttle: [0, 1], brake: [0, 1], steering: [-1, 1]});
 assert.equal(ADAS_BOUNDARY.physicalVehicleControlAuthority, false);
 assert.equal(ADAS_BOUNDARY.physicalQualification, 'NOT CLAIMED');
 assert.ok(Object.isFrozen(ADAS_BOUNDARY));
 assert.throws(() => {ADAS_BOUNDARY.physicalVehicleControlAuthority = true;});
 // Every controller output action re-validates inside the domain and carries the boundary.
 const obs = {timeMs: 0, readings: [], vehicleSignals: {speedMps: 5, steeringRatio: 0, yawRateRps: 0, accelerationMps2: 0, headingRad: 0, xM: 0, zM: 0}};
 for (const id of ADAS_CONTROLLER_IDS) {
  const controller = createAdasController(id);
  assert.equal(controller.boundary, ADAS_BOUNDARY);
  const action = controller.update(obs).action;
  assert.equal(action.boundary, ADAS_BOUNDARY);
  assert.ok(Object.isFrozen(action));
  assert.equal(validateAdasAction(action).boundary, ADAS_BOUNDARY);
  assert.deepEqual(validateAdasAction(action), action);
  assert.ok(action.throttle >= ADAS_ACTION_DOMAIN.throttle[0] && action.throttle <= ADAS_ACTION_DOMAIN.throttle[1]);
  assert.ok(action.brake >= ADAS_ACTION_DOMAIN.brake[0] && action.brake <= ADAS_ACTION_DOMAIN.brake[1]);
  assert.ok(action.steering >= ADAS_ACTION_DOMAIN.steering[0] && action.steering <= ADAS_ACTION_DOMAIN.steering[1]);
 }
 // Descriptors never claim production qualification.
 for (const controller of ADAS_CONTROLLERS) {
  assert.equal(adasControllerDescriptor(controller.id).productionQualified, false);
 }
});

test('sensor and ADAS module sources contain no hardware, network or dynamic-exec paths', () => {
 const sources = [...readModuleSources(SENSOR_ADAS_MODULES), readFileSync(new URL('../tools/demo-b-headless.mjs', import.meta.url), 'utf8')];
 assert.ok(sources.length >= 10, 'all module sources scanned');
 const forbidden = ['WebSocket', 'XMLHttpRequest', 'child_process', 'execSync', 'spawn(', 'navigator.', 'document.', 'window.', 'eval(', 'new Function', 'import(', 'fetch('];
 for (const source of sources) {
  for (const token of forbidden) assert.equal(source.includes(token), false, 'forbidden token in source: ' + token);
 }
 // No truthy production/measurement claims anywhere in the new modules.
 const claimPattern = /(productionQualified|measuredData|physicalVehicleControlAuthority|physicalQualification|liveAccess|transmitAuthority|writeAuthority)\s*:\s*(true|'(?:CLAIMED|QUALIFIED|CERTIFIED)')/;
 for (const source of sources) assert.equal(claimPattern.test(source), false, 'no truthy qualification claim allowed');
});