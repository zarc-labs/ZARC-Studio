/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* ADAS sample controller tests (mission §22): contract boundaries, action
   domain validation, criteria evaluation and deterministic behavior of every
   one of the fifteen simulation-only sample controllers over synthetic
   sensor readings. Nothing here is production-qualified; no physical control. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ADAS_BOUNDARY, ADAS_ACTION_DOMAIN, validateAdasAction, declareAdasSampleBoundary, evaluateCriteria, ADAS_CONTROLLERS, adasControllerDescriptor} from '../lab/adas-contract.mjs';
import {createAdasController, validateObservations, ADAS_CONTROLLER_IDS} from '../lab/adas-controllers.mjs';

const signals = (over = {}) => ({speedMps: 8, steeringRatio: 0, yawRateRps: 0, accelerationMps2: 0, headingRad: 0, xM: 0, zM: 0, ...over});
const reading = (sensorId, kind, values, over = {}) => ({sensorId, kind, timestampMs: 0, releasedAtMs: 0, quality: 'valid', sourceKind: 'simulated', boundary: {classification: 'SIMULATION_ONLY'}, values, frame: 'sensor', pose: {position: [0, 1, 0], headingRad: 0}, note: null, ...over});
const radarValues = detections => ({detections, rangeM: 100, fovHorizontalDeg: 60, model: 'test', simulationOnly: true});
const obs = (timeMs, readings, sig = {}) => ({timeMs, readings, vehicleSignals: signals(sig)});
const lead = over => ({objectId: 'lead', kind: 'vehicle', semanticClass: 'vehicle', rangeM: 20, azimuthRad: 0, radialClosingMps: 0, rcsProxyM2: 100, rcsModel: 'test', ...over});

test('ADAS contract is frozen, simulation-only and never grants physical authority', () => {
 assert.equal(ADAS_BOUNDARY.classification, 'SIMULATION_ONLY_SAMPLE');
 assert.equal(ADAS_BOUNDARY.productionQualified, false);
 assert.equal(ADAS_BOUNDARY.physicalQualification, 'NOT CLAIMED');
 assert.equal(ADAS_BOUNDARY.physicalVehicleControlAuthority, false);
 assert.ok(Object.isFrozen(ADAS_BOUNDARY));
 assert.throws(() => {ADAS_BOUNDARY.classification = 'PRODUCTION';});
 assert.throws(() => {ADAS_BOUNDARY.physicalVehicleControlAuthority = true;});
 assert.deepEqual(ADAS_ACTION_DOMAIN, {throttle: [0, 1], brake: [0, 1], steering: [-1, 1]});
 const action = validateAdasAction({throttle: 0.5, brake: 0.2, steering: -0.3});
 assert.equal(action.boundary, ADAS_BOUNDARY);
 assert.ok(Object.isFrozen(action));
 for (const bad of [{throttle: 1.1}, {brake: -0.1}, {steering: 1.01}, {steering: -1.01}, {throttle: NaN}, {clutch: 1}, null, 'action']) {
  assert.throws(() => validateAdasAction(bad));
 }
 assert.equal(validateAdasAction({}).throttle, 0);
});

test('sample boundary declaration admits only simulation-only samples', () => {
 const declaration = () => ({schema: 'zarc-studio.adas-sample-boundary/1', controllerId: 'acc-sample', classification: 'SIMULATION_ONLY_SAMPLE', validityRange: {note: 'educational'}});
 const boundary = declareAdasSampleBoundary(declaration());
 assert.equal(boundary.liveAccess, false);
 assert.equal(boundary.transmitAuthority, false);
 assert.equal(boundary.writeAuthority, false);
 assert.equal(boundary.physicalVehicleControlAuthority, false);
 assert.equal(boundary.physicalCompatibility, 'NOT CLAIMED');
 assert.equal(boundary.acceptance, 'NOT RUN');
 assert.ok(Object.isFrozen(boundary));
 assert.throws(() => {boundary.transmitAuthority = true;});
 for (const bad of [
  {...declaration(), schema: 'other'},
  {...declaration(), controllerId: ''},
  {...declaration(), classification: 'PRODUCTION_QUALIFIED'},
  {...declaration(), physicalCompatibility: 'CLAIMED'}
 ]) assert.throws(() => declareAdasSampleBoundary(bad));
 assert.throws(() => declareAdasSampleBoundary(null));
});

test('criteria evaluation reports honest pass/fail counts', () => {
 const result = evaluateCriteria([
  {criterion: 'a', expected: 'x', actual: 'x', verdict: 'pass'},
  {criterion: 'b', expected: 'y', actual: 'z', verdict: 'fail'},
  {criterion: 'c', verdict: 'pass'}
 ]);
 assert.equal(result.passed, 2);
 assert.equal(result.failed, 1);
 assert.equal(result.total, 3);
 assert.equal(result.verdict, 'FAIL');
 assert.equal(evaluateCriteria([{criterion: 'a', verdict: 'pass'}]).verdict, 'PASS');
 assert.throws(() => evaluateCriteria([]));
 assert.throws(() => evaluateCriteria([{criterion: '', verdict: 'pass'}]));
 assert.throws(() => evaluateCriteria([{criterion: 'a', verdict: 'maybe'}]));
});

test('registry documents all fifteen sample controllers with validity ranges', () => {
 assert.equal(ADAS_CONTROLLERS.length, 15);
 assert.equal(ADAS_CONTROLLER_IDS.length, 15);
 assert.deepEqual([...ADAS_CONTROLLER_IDS].sort(), [...ADAS_CONTROLLERS.map(c => c.id)].sort());
 for (const controller of ADAS_CONTROLLERS) {
  assert.ok(controller.algorithm.length > 10);
  assert.ok(controller.validityRange.length > 10);
  const descriptor = adasControllerDescriptor(controller.id);
  assert.equal(descriptor.boundary, ADAS_BOUNDARY);
  assert.equal(descriptor.productionQualified, false);
 }
 assert.throws(() => adasControllerDescriptor('nope'));
 assert.throws(() => createAdasController('nope'));
 for (const id of ADAS_CONTROLLER_IDS) {
  const controller = createAdasController(id);
  assert.equal(controller.id, id);
  assert.equal(controller.boundary, ADAS_BOUNDARY);
 }
});

test('observations contract validation is strict', () => {
 assert.equal(validateObservations(obs(0, [])), true);
 assert.throws(() => validateObservations({timeMs: -1, readings: [], vehicleSignals: signals()}));
 assert.throws(() => validateObservations({timeMs: 0, readings: 'x', vehicleSignals: signals()}));
 assert.throws(() => validateObservations({timeMs: 0, readings: []}));
 assert.throws(() => validateObservations(obs(0, [], {speedMps: 200})));
 assert.throws(() => validateObservations(obs(0, [], {yawRateRps: 11})));
});

test('ACC regulates gap and speed within the bounded action domain', () => {
 const acc = createAdasController('acc');
 const closing = acc.update(obs(0, [reading('front-radar', 'radar', radarValues([lead({rangeM: 30, radialClosingMps: 2})]))]));
 assert.equal(closing.leadPresent, true);
 assert.ok(closing.action.throttle > 0, 'far gap accelerates toward target');
 assert.ok(closing.action.throttle <= 1);
 const braking = acc.update(obs(100, [reading('front-radar', 'radar', radarValues([lead({rangeM: 8, radialClosingMps: 4})]))]));
 assert.ok(braking.action.brake > 0, 'near gap brakes');
 assert.equal(braking.action.throttle, 0);
 const free = acc.update(obs(200, [], {speedMps: 5}));
 assert.ok(free.action.throttle > 0, 'free drive accelerates to setpoint');
 const steady = acc.update(obs(300, [reading('front-radar', 'radar', radarValues([lead({rangeM: 18, radialClosingMps: 0})]))]));
 assert.ok(steady.action.brake === 0 && steady.action.throttle === 0, 'at target gap the action is neutral');
 const noLead = acc.update(obs(400, [reading('front-radar', 'radar', radarValues([lead({rangeM: 20, azimuthRad: 1})]))]));
 assert.equal(noLead.leadPresent, false, 'off-axis targets are not leads');
 assert.throws(() => createAdasController('acc', {headwayS: 10}));
});

test('LDW warns only after sustained offset and never steers', () => {
 const ldw = createAdasController('ldw');
 const laneReading = offset => reading('front-segmentation', 'segmentation-camera', {lanePerception: {centerOffsetEstimateM: offset, markingPixelCount: 40, leftMarkingDistanceM: 3, rightMarkingDistanceM: 3, model: 'test'}});
 let warned = false;
 for (let t = 0; t <= 3000; t += 100) {
  const out = ldw.update(obs(t, [laneReading(1.0)]));
  assert.equal(out.action.steering, 0, 'warning-only controller has no steering authority');
  assert.equal(out.action.throttle, 0);
  if (out.warnings.length) warned = true;
 }
 assert.ok(warned, 'sustained offset warns');
 const brief = createAdasController('ldw');
 let briefWarned = false;
 for (let t = 0; t <= 300; t += 100) if (brief.update(obs(t, [laneReading(1.2)])).warnings.length) briefWarned = true;
 assert.equal(briefWarned, false, 'brief excursions do not warn');
 const calm = createAdasController('ldw');
 const centered = calm.update(obs(4000, [laneReading(0)]));
 assert.equal(centered.warnings.length, 0);
 assert.equal(centered.laneVisible, true);
 const blind = calm.update(obs(4100, []));
 assert.equal(blind.laneVisible, false);
 assert.throws(() => createAdasController('ldw', {warnOffsetM: 5}));
});

test('LKA steers against the offset within limits', () => {
 const lka = createAdasController('lka');
 const laneReading = offset => reading('front-segmentation', 'segmentation-camera', {lanePerception: {centerOffsetEstimateM: offset, markingPixelCount: 40, model: 'test'}});
 const right = lka.update(obs(0, [laneReading(-0.5)]));
 assert.ok(right.action.steering > 0, 'drifting left of center steers right');
 assert.ok(right.action.steering <= 0.35);
 const left = lka.update(obs(100, [laneReading(0.5)]));
 assert.ok(left.action.steering < 0);
 const blind = lka.update(obs(200, []));
 assert.equal(blind.action.steering, 0);
 assert.equal(blind.laneOffsetM, null);
});

test('BSM warns from side radar zone occupancy only', () => {
 const bsm = createAdasController('bsm');
 const quiet = bsm.update(obs(0, [reading('left-radar', 'radar', radarValues([])), reading('right-radar', 'radar', radarValues([]))]));
 assert.equal(quiet.warnings.length, 0);
 assert.equal(quiet.zones['right-radar'].occupied, false);
 const occupied = bsm.update(obs(100, [reading('right-radar', 'radar', radarValues([lead({rangeM: 8, azimuthRad: 1.4})]))]));
 assert.equal(occupied.warnings.length, 1);
 assert.equal(occupied.warnings[0].code, 'blind-spot');
 assert.equal(occupied.zones['right-radar'].occupied, true);
 assert.equal(occupied.action.brake, 0, 'BSM is warning-only');
});

test('FCW warns on short time-to-collision from closing rate', () => {
 const fcw = createAdasController('fcw');
 const far = fcw.update(obs(0, [reading('front-radar', 'radar', radarValues([lead({rangeM: 60, radialClosingMps: 5})]))]));
 assert.equal(far.warnings.length, 0);
 assert.ok(far.ttcS > 2.5);
 const near = fcw.update(obs(100, [reading('front-radar', 'radar', radarValues([lead({rangeM: 10, radialClosingMps: 5})]))]));
 assert.equal(near.warnings.length, 1);
 assert.equal(near.warnings[0].code, 'forward-collision');
 assert.ok(near.ttcS < 2.5);
 const slow = fcw.update(obs(200, [reading('front-radar', 'radar', radarValues([lead({rangeM: 10, radialClosingMps: 0.1})]))]));
 assert.equal(slow.warnings.length, 0, 'negligible closing rate does not warn');
 assert.equal(fcw.update(obs(300, [])).action.brake, 0, 'FCW never brakes');
});

test('AEB triggers bounded full brake at emergency TTC', () => {
 const aeb = createAdasController('aeb');
 const calm = aeb.update(obs(0, [reading('front-radar', 'radar', radarValues([lead({rangeM: 40, radialClosingMps: 4})]))]));
 assert.equal(calm.action.brake, 0);
 assert.equal(calm.triggered, false);
 const emergency = aeb.update(obs(100, [reading('front-radar', 'radar', radarValues([lead({rangeM: 8, radialClosingMps: 6})]))]));
 assert.equal(emergency.action.brake, 1);
 assert.equal(emergency.triggered, true);
 assert.equal(emergency.action.throttle, 0);
 assert.equal(emergency.warnings[0].code, 'automatic-emergency-braking');
 const after = aeb.update(obs(200, []));
 assert.equal(after.action.brake, 0, 'no lead means no braking');
 assert.equal(after.triggered, true, 'triggered latch is reported honestly');
 assert.throws(() => createAdasController('aeb', {emergencyTtcS: 10}));
});

test('TSR ranks sign masks from the segmentation camera', () => {
 const tsr = createAdasController('tsr');
 const withSign = reading('front-segmentation', 'segmentation-camera', {signDetections: [{objectId: 'sign-1', signType: 'speed-60', pixelCount: 40, centroidU: 30, centroidV: 10, model: 'test'}, {objectId: 'sign-2', signType: 'warning', pixelCount: 2, centroidU: 10, centroidV: 10, model: 'test'}]});
 const out = tsr.update(obs(0, [withSign]));
 assert.equal(out.recognizedSign.signType, 'speed-60');
 assert.equal(out.recognizedSign.pixelCount, 40);
 const empty = tsr.update(obs(100, []));
 assert.equal(empty.recognizedSign, null);
 assert.equal(empty.action.brake, 0, 'TSR never actuates');
});

test('Parking assists only at low speed with close obstacles', () => {
 const parking = createAdasController('parking');
 const us = rangeM => reading('front-ultrasonic', 'ultrasonic', {beams: [{beamIndex: 0, azimuthRad: 0, rangeM}], rangeM: 5, coneDeg: 25, simulationOnly: true});
 const close = parking.update(obs(0, [us(0.4)], {speedMps: 1}));
 assert.equal(close.action.brake, 1);
 assert.equal(close.guidance, 'stop');
 const caution = parking.update(obs(100, [us(1.0)], {speedMps: 1}));
 assert.equal(caution.guidance, 'caution');
 assert.equal(caution.action.brake, 0);
 const fast = parking.update(obs(200, [us(0.4)], {speedMps: 5}));
 assert.equal(fast.guidance, 'clear', 'no manoeuvre assistance at speed');
 const clear = parking.update(obs(300, [us(0)], {speedMps: 1}));
 assert.equal(clear.guidance, 'clear');
});

test('Surround view reports per-side nearest obstacles without actuation', () => {
 const surround = createAdasController('surround');
 const depth = reading('cam-front', 'depth-camera', {width: 8, height: 4, depthM: Float32Array.from([2, 4, 0, 6, 8, 0, 3, 0]), simulationOnly: true});
 const out = surround.update(obs(0, [depth]));
 assert.ok(Math.abs(out.sides['cam-front'].nearestObstacleM - 2) < 1e-9);
 assert.equal(out.action.brake, 0);
 assert.match(out.note, /no actuation/);
});

test('Driver monitoring flags low steering activity as an engagement proxy', () => {
 const dm = createAdasController('driver-monitoring');
 let warned = false;
 for (let t = 0; t <= 2000; t += 100) {
  const out = dm.update(obs(t, [reading('steering-sensor', 'steering-angle', {steeringDeg: 3, quantizationDeg: 0.1})]));
  if (out.warnings.length) warned = true;
 }
 assert.ok(warned, 'constant steering trips the low-activity proxy');
 const active = createAdasController('driver-monitoring');
 let activeWarned = false;
 for (let t = 0; t <= 4000; t += 100) {
  const out = active.update(obs(t, [reading('steering-sensor', 'steering-angle', {steeringDeg: t % 200 === 0 ? -20 : 20, quantizationDeg: 0.1})]));
  if (out.warnings.length) activeWarned = true;
 }
 assert.equal(activeWarned, false, 'active steering does not warn');
});

test('Localization fuses dead reckoning with GNSS by fixed weights', () => {
 const localization = createAdasController('localization');
 const wheel = speed => reading('wheel-speed', 'wheel-speed', {wheelsMps: [speed, speed, speed, speed], quantizationMps: 0.01});
 const gnss = (x, z) => reading('gnss', 'gnss', {xM: x, zM: z, model: 'test'});
 let estimate = null;
 for (let t = 0; t <= 2000; t += 100) {
  estimate = localization.update(obs(t, [wheel(5), gnss(5 * t / 1000 + 1, 0)], {speedMps: 5, headingRad: 0})).estimate;
 }
 assert.equal(estimate.fused, true);
 assert.ok(estimate.xM > 8, 'dead reckoning advances along x');
 assert.ok(Math.abs(estimate.zM) < 2);
 const blind = localization.update(obs(2100, [wheel(5)]));
 assert.equal(blind.estimate.fused, false, 'without GNSS the estimate is unlabeled as fused');
});

test('Path planning finds bounded A* routes around LiDAR occupancy', () => {
 const planner = createAdasController('path-planning');
 const empty = planner.update(obs(0, [reading('front-lidar', 'lidar', {channels: 1, samples: 8, ranges: new Float32Array(8), intensities: new Float32Array(8), pointCount: 4, pointsWorld: [10, 0.1, 4, 20, 0.1, 4, 30, 0.1, 4, 40, 0.1, 4], rangeM: 50, model: 'test', simulationOnly: true})]));
 assert.equal(empty.planFound, true);
 assert.ok(empty.waypoints.length > 1);
 assert.ok(empty.waypoints[empty.waypoints.length - 1].x >= 39);
 const wall = planner.update(obs(100, [reading('front-lidar', 'lidar', {channels: 1, samples: 8, ranges: new Float32Array(8), intensities: new Float32Array(8), pointCount: 1, pointsWorld: [20, 0.1, 0], rangeM: 50, model: 'test', simulationOnly: true})]));
 assert.equal(wall.planFound, true, 'a single-cell obstacle is routed around');
 assert.equal(wall.action.brake, 0, 'planning does not actuate directly');
});

test('Trajectory tracking steers toward lookahead waypoints', () => {
 const tracker = createAdasController('trajectory-tracking', {waypoints: [{x: 5, z: 2}, {x: 12, z: 2}]});
 const out = tracker.update(obs(0, []));
 assert.ok(out.target, 'a lookahead point is selected');
 assert.ok(out.action.steering > 0, 'right-offset path steers right');
 assert.ok(out.action.steering <= 0.35);
 const straight = createAdasController('trajectory-tracking', {waypoints: [{x: 6, z: 0}]});
 assert.equal(straight.update(obs(0, [])).action.steering, 0);
 const empty = createAdasController('trajectory-tracking');
 assert.equal(empty.update(obs(0, [])).action.steering, 0);
});

test('Obstacle detection clusters LiDAR returns into ego-frame bins', () => {
 const detector = createAdasController('obstacle-detection');
 const points = [];
 for (let i = 0; i < 6; i++) points.push(25 + i * 0.1, 0.5, 1 + i * 0.05);
 const out = detector.update(obs(0, [reading('front-lidar', 'lidar', {channels: 1, samples: 8, ranges: new Float32Array(8), intensities: new Float32Array(8), pointCount: points.length / 3, pointsWorld: points, rangeM: 50, model: 'test', simulationOnly: true})]));
 assert.ok(out.clusters.length >= 1);
 assert.ok(out.nearest.rangeM > 20 && out.nearest.rangeM < 30);
 assert.ok(out.nearest.pointCount >= 2);
 const empty = detector.update(obs(100, []));
 assert.equal(empty.clusters.length, 0);
 assert.equal(empty.nearest, null);
});

test('Sensor fusion associates radar and LiDAR with gated confidence', () => {
 const fusion = createAdasController('sensor-fusion');
 const points = [];
 for (let i = 0; i < 5; i++) points.push(20 + i * 0.05, 0.5, i * 0.02);
 const out = fusion.update(obs(0, [
  reading('front-radar', 'radar', radarValues([lead({rangeM: 20.2, radialClosingMps: 3}), lead({objectId: 'far', rangeM: 60, azimuthRad: 0.05, radialClosingMps: 1})])),
  reading('front-lidar', 'lidar', {channels: 1, samples: 8, ranges: new Float32Array(8), intensities: new Float32Array(8), pointCount: points.length / 3, pointsWorld: points, rangeM: 50, model: 'test', simulationOnly: true})
 ]));
 const matched = out.objects.find(o => o.confidence === 'high');
 assert.ok(matched, 'gated radar-LiDAR association yields high confidence');
 assert.deepEqual(matched.sources, ['radar', 'lidar']);
 assert.ok(Math.abs(matched.rangeM - (0.6 * 20 + 0.4 * 20.2)) < 1e-6);
 assert.ok(out.objects.some(o => o.confidence === 'medium'));
 const radarOnly = fusion.update(obs(100, [reading('front-radar', 'radar', radarValues([lead({rangeM: 50})]))]));
 assert.ok(radarOnly.objects.every(o => o.sources.includes('radar')));
 assert.throws(() => createAdasController('sensor-fusion', {lidarWeight: 2}));
});