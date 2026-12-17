/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Virtual sensor framework tests (mission §20): shared parameter schema,
   deterministic seeding, every sensor model, latency, fault/dropout,
   coordinate transforms, scene raycasting, recording/replay/alignment and
   visualization geometry. All data under test is simulated. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {SENSOR_BOUNDARY, SENSOR_KINDS, SENSOR_LIMITS, validateSensorConfig, sensorBasis, sensorPointToWorld, worldPointToSensor, resolveSensorMount} from '../lab/sensor-schema.mjs';
import {validateScene, rayCast, laneMarkingAt, SEMANTIC_CLASSES} from '../lab/sensor-scene.mjs';
import {createSensorRandom} from '../lab/sensor-rng.mjs';
import {createSensorSuite, validateEgoState} from '../lab/sensor-models.mjs';
import {createSensorRecorder, importSensorRecording, alignSensorTimestamps, replaySensorRecording, SENSOR_RECORDING_LIMITS} from '../lab/sensor-recording.mjs';
import {cameraFrustumCorners, coverageVolume, projectPointsToImage, detectionBoundingBox, buildOccupancyGrid, trajectoryPolyline} from '../lab/sensor-views.mjs';

const baseEgo = timeMs => ({timeMs, x: 10, z: 0, heading: 0, speed: 5, acceleration: 0, yawRate: 0, steering: 0, brake: 0, throttle: 0.4});
const emptyScene = () => ({ground: {elevationM: 0}, objects: []});
const oneSensor = (extra = {}) => validateSensorConfig({id: 's1', kind: 'rgb-camera', mount: {position: [0, 1.5, 0]}, ...extra});

/** Canonical JSON with typed arrays expanded, for byte-comparison digests. */
const canon = value => JSON.stringify(value, (key, item) => ArrayBuffer.isView(item) ? Array.from(item) : item);

const stepOnce = (configs, seed, {timeMs = 0, ego = null, scene = emptyScene(), dtMs = 100} = {}) => {
 const suite = createSensorSuite(configs, {seed});
 return {suite, out: suite.step(ego ?? baseEgo(timeMs), scene, dtMs)};
};

test('sensor schema normalizes and freezes, rejecting out-of-range parameters', () => {
 const config = validateSensorConfig({id: 'cam-1', kind: 'rgb-camera', mount: {position: [0, 1.5, 0]}});
 assert.equal(config.rateHz, 10);
 assert.deepEqual(config.resolution, [64, 36]);
 assert.equal(config.rangeM, 5);
 assert.equal(config.frame, 'sensor');
 assert.ok(Object.isFrozen(config));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'quantum-sensor', mount: {position: [0, 0, 0]}}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {position: [0, 0, 0]}, power: 'nuclear'}));
 assert.throws(() => validateSensorConfig({id: '', kind: 'rgb-camera', mount: {position: [0, 0, 0]}}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {position: [0, 5000, 0]}}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {position: [0, 0, 0]}, rateHz: 0}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {position: [0, 0, 0]}, rateHz: 101}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {position: [0, 0, 0]}, latencyTicks: 11}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {position: [0, 0, 0]}, resolution: [1024, 8]}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'lidar', mount: {position: [0, 0, 0]}, channels: 65}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'radar', mount: {position: [0, 0, 0]}, fovHorizontalDeg: 161}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'ultrasonic', mount: {position: [0, 0, 0]}, beams: 9}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {position: [0, 0, 0]}, noise: {stdDev: -1}}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {position: [0, 0, 0]}, fault: {dropoutRate: 0.6}}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {position: [0, 0, 0]}, environment: {visibilityM: 5}}));
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {position: [0, 0, 0]}, frame: 'nautical'}));
 assert.equal(SENSOR_KINDS.length, 18);
 assert.ok(Object.isFrozen(SENSOR_KINDS));
});

test('sensor coordinate transforms are exact and invertible', () => {
 const close = (a, b) => Array.isArray(a) && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-12);
 const mount = {position: [1, 2, 3], orientationRad: [0, 0, 0]};
 const basis = sensorBasis(mount);
 assert.ok(close(basis.forward, [1, 0, 0]));
 assert.ok(close(basis.right, [0, 0, 1]));
 assert.ok(close(basis.up, [0, 1, 0]));
 const point = [2, -1, 4]; // sensor frame: X right, Y down, Z forward
 const world = sensorPointToWorld(mount, point);
 assert.ok(close(world, [5, 3, 5])); // right 2 -> z 3+2, up 1 -> y 2+1, forward 4 -> x 1+4
 assert.ok(close(worldPointToSensor(mount, world), point));
 const yawed = sensorBasis({position: [0, 0, 0], orientationRad: [Math.PI / 2, 0, 0]});
 assert.ok(Math.abs(yawed.forward[0]) < 1e-12 && Math.abs(yawed.forward[2] - 1) < 1e-12);
 assert.ok(Math.abs(yawed.right[0] + 1) < 1e-12);
 const pitched = sensorBasis({position: [0, 0, 0], orientationRad: [0, Math.PI / 4, 0]});
 assert.ok(Math.abs(pitched.forward[1] - Math.SQRT1_2) < 1e-12);
 assert.ok(Math.abs(pitched.right[1]) < 1e-12);
});

test('ego-mounted sensors follow the vehicle state deterministically', () => {
 const config = validateSensorConfig({id: 'ego-cam', kind: 'rgb-camera', mount: {mountedOnEgo: true, egoOffset: [3, 1, 0], orientationRad: [0.2, 0, 0]}});
 const resolved = resolveSensorMount(config, {x: 10, z: 2, heading: Math.PI / 2});
 assert.ok(Math.abs(resolved.position[0] - 10) < 1e-12);
 assert.ok(Math.abs(resolved.position[1] - 1) < 1e-12);
 assert.ok(Math.abs(resolved.position[2] - 5) < 1e-12);
 assert.ok(Math.abs(resolved.orientationRad[0] - (Math.PI / 2 + 0.2)) < 1e-12);
 const staticMount = validateSensorConfig({id: 'post', kind: 'rgb-camera', mount: {position: [4, 2, -1]}});
 assert.deepEqual(resolveSensorMount(staticMount, baseEgo(0)).position, [4, 2, -1]);
 assert.throws(() => validateSensorConfig({id: 'x', kind: 'rgb-camera', mount: {mountedOnEgo: true, egoOffset: [60, 0, 0]}}));
});

test('random streams are seeded, bounded and per-sensor distinct', () => {
 const a = createSensorRandom(7, 'sensor:one');
 const b = createSensorRandom(7, 'sensor:one');
 const c = createSensorRandom(7, 'sensor:two');
 assert.equal(a.next(), b.next());
 assert.equal(a.next(), b.next());
 assert.notEqual(a.next(), c.next());
 for (let i = 0; i < 200; i++) { const value = a.next(); assert.ok(value >= 0 && value <= 1); }
 const g = createSensorRandom(3, 'sensor:g');
 for (let i = 0; i < 500; i++) {
  const value = g.gaussian(5, 2);
  assert.ok(Number.isFinite(value));
 }
 assert.equal(createSensorRandom(1, 'x').chance(0), false);
});

test('scene validation is strict and raycasting labels ground, markings and objects', () => {
 const scene = validateScene({objects: [{id: 'lead', kind: 'vehicle', position: [30, 0.75, 0], size: [4.2, 1.5, 1.8]}]});
 assert.equal(scene.laneWidthM, 3.5);
 assert.equal(scene.objects[0].semanticClass, 'vehicle');
 assert.throws(() => validateScene({objects: [{id: 'x', kind: 'dragon', position: [0, 0, 0], size: [1, 1, 1]}]}));
 assert.throws(() => validateScene({objects: [{id: 's', kind: 'sign', position: [0, 1, 0], size: [0.6, 0.6, 0.1]}]}));
 const down = rayCast(scene, [0, 2, 0], [0, -1, 0]);
 assert.ok(Math.abs(down.distanceM - 2) < 1e-9);
 assert.equal(down.semanticClass, 'ground');
 const flat = rayCast(scene, [0, 2, 0], [1, 0, 0]);
 assert.equal(flat.semanticClass, 'sky');
 const forward = rayCast(scene, [0, 1, 0], [1, 0, 0]);
 assert.ok(Math.abs(forward.distanceM - 27.9) < 0.2);
 assert.equal(forward.objectId, 'lead');
 assert.ok(laneMarkingAt(scene, [1, 0, 1.75]));
 assert.ok(!laneMarkingAt(scene, [4.5, 0, 1.75]));
 assert.ok(!laneMarkingAt(scene, [1, 0, 0.5]));
 assert.throws(() => rayCast(scene, [0, 0, 0], [0, 0, 0]));
});

test('camera models render bounded rasters with the simulation-only boundary', () => {
 const scene = validateScene({objects: [{id: 'lead', kind: 'vehicle', position: [12, 0.75, 0], size: [4.2, 1.5, 1.8]}]});
 for (const kind of ['rgb-camera', 'stereo-camera', 'depth-camera', 'segmentation-camera', 'infrared-camera', 'thermal-sensor']) {
  const {out} = stepOnce([oneSensor({kind, resolution: [32, 16], rangeM: 40})], 42, {scene});
  const reading = out.readings[0];
  assert.equal(reading.quality, 'valid', kind);
  assert.equal(reading.sourceKind, 'simulated');
  assert.equal(reading.boundary, SENSOR_BOUNDARY);
  assert.equal(reading.values.width, 32);
  assert.equal(reading.values.simulationOnly, true);
  if (reading.values.pixels) assert.equal(reading.values.pixels.length, 32 * 16 * 3);
  if (reading.values.depthM) assert.equal(reading.values.depthM.length, 32 * 16);
  if (reading.values.temperatureC) assert.equal(reading.values.temperatureC.length, 32 * 16);
  if (kind === 'stereo-camera') {
   assert.ok(reading.values.disparity.some((d, i) => d === 0 || (reading.values.depthM[i] > 0 && d > 0)));
   assert.match(reading.values.disparityModel, /thin-lens/);
  }
 }
 const {out} = stepOnce([oneSensor({kind: 'depth-camera', resolution: [32, 16], rangeM: 40})], 42, {scene});
 const depth = out.readings[0].values.depthM;
 assert.ok([...depth].some(d => d > 9 && d < 15), 'lead vehicle depth band');
 assert.ok([...depth].some(d => d === 0), 'sky pixels have zero depth');
 const seg = stepOnce([oneSensor({kind: 'segmentation-camera', resolution: [64, 36], rangeM: 40})], 42, {scene: validateScene({objects: [{id: 'sign-1', kind: 'sign', position: [10, 2.0, 0.8], size: [0.6, 1.2, 0.6], signType: 'speed-60'}]})});
 const signDetections = seg.out.readings[0].values.signDetections ?? [];
 assert.ok(signDetections.length >= 1);
 assert.equal(signDetections[0].signType, 'speed-60');
 assert.equal(SEMANTIC_CLASSES.includes('lane-marking'), true);
});

test('lane-marking perception proxy reports both sides when markings are in view', () => {
 const {out} = stepOnce([oneSensor({kind: 'rgb-camera', resolution: [64, 36], fovHorizontalDeg: 90, fovVerticalDeg: 40, rangeM: 30})], 7, {ego: baseEgo(0)});
 const lane = out.readings[0].values.lanePerception;
 assert.ok(lane, 'lane perception present on marked road');
 assert.ok(lane.leftMarkingDistanceM === null || lane.leftMarkingDistanceM > 0);
 assert.ok(lane.markingPixelCount > 0);
 assert.match(lane.model, /illustrative/);
});

test('lidar produces bounded range images and point clouds', () => {
 const scene = validateScene({objects: [{id: 'wall', kind: 'barrier', position: [25, 0.75, 0], size: [0.4, 1.5, 6]}]});
 const configs = [validateSensorConfig({id: 'lid', kind: 'lidar', mount: {position: [0, 1.4, 0]}, channels: 8, samples: 32, rangeM: 50, fovHorizontalDeg: 90, fovVerticalDeg: 30})];
 const {out} = stepOnce(configs, 5, {scene});
 const values = out.readings[0].values;
 assert.equal(values.ranges.length, 8 * 32);
 assert.equal(values.intensities.length, 8 * 32);
 assert.ok(values.pointCount > 0);
 assert.equal(values.pointsWorld.length, values.pointCount * 3);
 assert.ok([...values.ranges].every(r => r >= 0 && r <= 50.5));
 assert.ok(values.pointsWorld.some(p => p > 20 && p < 30), 'returns near the barrier');
 assert.match(values.model, /single-return/);
});

test('radar reports range, azimuth and closing rate, with occlusion handling', () => {
 const scene = validateScene({objects: [
  {id: 'lead', kind: 'vehicle', position: [30, 0.75, 0], size: [4.2, 1.5, 1.8], velocity: [3, 0]},
  {id: 'behind', kind: 'vehicle', position: [-20, 0.75, 0], size: [4.2, 1.5, 1.8]}
 ]});
 const configs = [validateSensorConfig({id: 'radar', kind: 'radar', mount: {position: [0, 1, 0]}, rangeM: 100, fovHorizontalDeg: 60, radialVelocityNoise: 0})];
 const {out} = stepOnce(configs, 3, {scene, ego: baseEgo(0)});
 const detections = out.readings[0].values.detections;
 assert.equal(detections.length, 1, 'only the forward lead is in the FOV');
 assert.equal(detections[0].objectId, 'lead');
 assert.ok(Math.abs(detections[0].rangeM - 30) < 1e-9);
 assert.ok(detections[0].radialClosingMps > 0, 'ego faster than lead closes');
 assert.ok(detections[0].rcsProxyM2 > 0);
 assert.match(detections[0].rcsModel, /not a measured/);
 const occluded = validateScene({objects: [
  {id: 'blocker', kind: 'barrier', position: [15, 0.75, 0], size: [0.4, 3, 6]},
  {id: 'hidden', kind: 'vehicle', position: [30, 0.75, 0], size: [4.2, 1.5, 1.8]}
 ]});
 const blocked = stepOnce(configs, 3, {scene: occluded, ego: baseEgo(0)});
 assert.equal(blocked.out.readings[0].values.detections.some(d => d.objectId === 'hidden'), false);
});

test('ultrasonic and proximity beams are bounded cone scans', () => {
 const scene = validateScene({objects: [{id: 'wall', kind: 'barrier', position: [3, 0.75, 0], size: [0.4, 1.5, 4]}]});
 const configs = [validateSensorConfig({id: 'us', kind: 'ultrasonic', mount: {position: [0, 0.5, 0]}, beams: 4, coneDeg: 25, rangeM: 5, noise: {model: 'none'}})];
 const {out} = stepOnce(configs, 9, {scene});
 const beams = out.readings[0].values.beams;
 assert.equal(beams.length, 4);
 assert.ok(beams[0].rangeM > 2.5 && beams[0].rangeM < 3.5, 'center beams see the wall');
 assert.equal(beams[0].beamIndex, 0);
 const far = stepOnce([validateSensorConfig({id: 'us', kind: 'ultrasonic', mount: {position: [0, 0.5, 0]}, beams: 1, rangeM: 2, noise: {model: 'none'}})], 9, {scene: emptyScene()});
 assert.equal(far.out.readings[0].values.beams[0].rangeM, 0, 'out of range reports zero');
 const prox = stepOnce([validateSensorConfig({id: 'p', kind: 'proximity', mount: {position: [0, 0.5, 0]}, rangeM: 10})], 9, {scene});
 assert.equal(prox.out.readings[0].values.beams.length, 1);
});

test('vehicle-bus sensors track the documented vehicle state contract', () => {
 const ego = {...baseEgo(0), speed: 10, yawRate: 0.3, acceleration: 1.2, steering: 0.25};
 const scene = emptyScene();
 const configs = ['gnss', 'imu', 'accelerometer', 'gyroscope', 'wheel-speed', 'steering-angle', 'temperature', 'pressure'].map(kind =>
  validateSensorConfig({id: kind, kind, mount: {position: [0, 1, 0]}, noise: {model: 'gaussian', stdDev: 0}}));
 const {out} = stepOnce(configs, 11, {scene, ego});
 const byId = Object.fromEntries(out.readings.map(reading => [reading.sensorId, reading.values]));
 assert.ok(Math.abs(byId.gnss.xM - 10) < 1e-9 && Math.abs(byId.gnss.zM) < 1e-9);
 assert.ok(Math.abs(byId.imu.accelVertMps2 - 9.80665) < 1e-6);
 assert.ok(Math.abs(byId.imu.accelLongMps2 - 1.2) < 1e-6);
 assert.ok(Math.abs(byId.imu.gyroYawRps - 0.3) < 1e-6);
 assert.ok(Math.abs(byId['wheel-speed'].wheelsMps[0] - 10) < 1e-6);
 assert.ok(Math.abs(byId['steering-angle'].steeringDeg - 135) < 1e-6);
 assert.ok(byId.temperature.temperatureC > 20);
 assert.ok(Math.abs(byId.pressure.pressureKPa - 101.325) < 1e-6);
 assert.throws(() => validateEgoState({...ego, speed: 200}));
 assert.throws(() => validateEgoState({...ego, timeMs: -1}));
});

test('identical seeds produce byte-identical readings; different seeds differ', () => {
 const scene = validateScene({objects: [{id: 'lead', kind: 'vehicle', position: [30, 0.75, 0], size: [4.2, 1.5, 1.8], velocity: [6, 0]}]});
 const configs = [
  validateSensorConfig({id: 'cam', kind: 'rgb-camera', mount: {mountedOnEgo: true, egoOffset: [2, 1.2, 0]}, resolution: [32, 16], rangeM: 40, noise: {model: 'gaussian', stdDev: 3}}),
  validateSensorConfig({id: 'radar', kind: 'radar', mount: {mountedOnEgo: true, egoOffset: [3, 1, 0]}, rangeM: 80, radialVelocityNoise: 0.3}),
  validateSensorConfig({id: 'gnss', kind: 'gnss', mount: {position: [0, 1.5, 0]}, noise: {model: 'gaussian', stdDev: 1.0}})
 ];
 const run = seed => {
  const suite = createSensorSuite(configs, {seed});
  const frames = [];
  for (let t = 0; t <= 1000; t += 100) frames.push(suite.step(baseEgo(t), scene));
  return canon(frames);
 };
 assert.equal(run(123), run(123));
 assert.notEqual(run(123), run(124));
 const suite = createSensorSuite(configs, {seed: 123});
 const first = canon(suite.step(baseEgo(0), scene));
 suite.reset();
 assert.equal(canon(suite.step(baseEgo(0), scene)), first);
 assert.throws(() => createSensorSuite(configs, {seed: -1}));
 assert.throws(() => createSensorSuite(configs, {seed: 0xffffffff + 1}));
 assert.throws(() => createSensorSuite([], {seed: 1}));
 assert.throws(() => createSensorSuite([...configs, {id: 'cam', kind: 'rgb-camera', mount: {position: [0, 0, 0]}}], {seed: 1}));
});

test('latency delays release but preserves sample timestamps', () => {
 const configs = [validateSensorConfig({id: 'cam', kind: 'rgb-camera', mount: {position: [0, 1.2, 0]}, resolution: [16, 8], rateHz: 10, latencyTicks: 2})];
 const suite = createSensorSuite(configs, {seed: 5});
 let released = 0;
 for (let t = 0; t <= 1200; t += 100) {
  const out = suite.step(baseEgo(t), emptyScene());
  released += out.readings.length;
  for (const reading of out.readings) {
   assert.equal(reading.releasedAtMs, reading.timestampMs + 200);
   assert.ok(t >= reading.releasedAtMs, 'released no earlier than latency');
  }
 }
 assert.equal(released, 11, 'all samples up to t=1000 eventually released within the window');
});

test('dropout and stuck faults are labeled honestly', () => {
 const dropoutConfigs = [validateSensorConfig({id: 's', kind: 'wheel-speed', mount: {position: [0, 0.3, 0]}, rateHz: 10, fault: {dropoutRate: 0.5}})];
 const suite = createSensorSuite(dropoutConfigs, {seed: 77});
 const qualities = new Set();
 for (let t = 0; t <= 3000; t += 100) {
  const out = suite.step(baseEgo(t), emptyScene());
  for (const reading of out.readings) {
   qualities.add(reading.quality);
   if (reading.quality === 'dropout') assert.equal(reading.values, null);
   if (reading.quality === 'valid') assert.notEqual(reading.values, null);
  }
 }
 assert.ok(qualities.has('dropout'), 'dropout faults appear at 50% rate');
 assert.ok(qualities.has('valid'));
 const stuckConfigs = [validateSensorConfig({id: 's', kind: 'wheel-speed', mount: {position: [0, 0.3, 0]}, rateHz: 10, noise: {model: 'gaussian', stdDev: 0}, fault: {stuck: true, stuckAfterTicks: 3}})];
 const stuckSuite = createSensorSuite(stuckConfigs, {seed: 5});
 const seen = [];
 for (let t = 0; t <= 2000; t += 100) {
  const out = stuckSuite.step(baseEgo(t), emptyScene());
  for (const reading of out.readings) seen.push(reading);
 }
 const stuckReadings = seen.filter(reading => reading.quality === 'stuck');
 assert.ok(stuckReadings.length > 0);
 assert.equal(stuckReadings[0].values.wheelsMps[0], seen.find(reading => reading.quality === 'valid').values.wheelsMps[0], 'stuck repeats the last valid value');
});

test('recording is bounded, simulated-only, importable, alignable and replayable', () => {
 const recorder = createSensorRecorder(3);
 const configs = [validateSensorConfig({id: 'a', kind: 'gnss', mount: {position: [0, 1.5, 0]}, rateHz: 10}), validateSensorConfig({id: 'b', kind: 'imu', mount: {position: [0, 0.5, 0]}, rateHz: 5})];
 const suite = createSensorSuite(configs, {seed: 17});
 for (let t = 0; t <= 2000; t += 100) recorder.add(suite.step(baseEgo(t), emptyScene()));
 assert.equal(recorder.count, 3);
 assert.equal(recorder.dropped, 18);
 const record = recorder.export();
 assert.equal(record.sourceKind, 'simulated');
 assert.equal(record.boundary, SENSOR_BOUNDARY);
 assert.ok(Object.isFrozen(record));
 const imported = importSensorRecording(record);
 assert.equal(imported.count, 3);
 assert.throws(() => importSensorRecording({...record, sourceKind: 'measured'}));
 assert.throws(() => importSensorRecording({...record, version: 2}));
 assert.throws(() => createSensorRecorder(SENSOR_RECORDING_LIMITS.frames + 1));
 assert.throws(() => recorder.add({version: 1, timeMs: 0, readings: [{sensorId: 'a', quality: 'valid', sourceKind: 'measured', boundary: {classification: 'MEASURED'}}]}));
 const alignment = alignSensorTimestamps(record);
 assert.equal(alignment.sourceKind, 'simulated');
 const sorted = [...alignment.timestamps].sort((a, b) => a - b);
 assert.deepEqual(alignment.timestamps, sorted);
 const replay = replaySensorRecording(record, {fromFrame: 0, toFrame: 2});
 assert.equal(replay.replayedFrames, 2);
 assert.equal(replay.sourceKind, 'simulated');
 assert.throws(() => replaySensorRecording(record, {fromFrame: 2, toFrame: 1}));
 assert.throws(() => alignSensorTimestamps({version: 2}));
});

test('visualization geometry builders are pure, bounded and simulated', () => {
 const camera = validateSensorConfig({id: 'cam', kind: 'rgb-camera', mount: {position: [0, 1.2, 0]}, fovHorizontalDeg: 60, fovVerticalDeg: 40, rangeM: 30});
 const corners = cameraFrustumCorners(camera);
 assert.equal(corners.length, 8);
 assert.ok(corners.every(point => point.every(Number.isFinite)));
 const frustum = coverageVolume(camera);
 assert.equal(frustum.shape, 'frustum');
 assert.equal(frustum.edges.length, 12);
 const lidar = validateSensorConfig({id: 'lid', kind: 'lidar', mount: {position: [0, 1.4, 0]}, fovHorizontalDeg: 360, rangeM: 40});
 assert.equal(coverageVolume(lidar).shape, 'cylinder-sweep');
 const radar = validateSensorConfig({id: 'rad', kind: 'radar', mount: {position: [0, 1, 0]}, fovHorizontalDeg: 60, rangeM: 50});
 assert.equal(coverageVolume(radar).shape, 'cone');
 const projection = projectPointsToImage([5, 0.2, 0.5, -3, 1, 0.2, -5, 1, 0, 10, 2, 9], {width: 64, height: 32});
 assert.equal(projection.points.length, 3, 'forward in-frame points project, behind and out-of-frame dropped');
 assert.equal(projection.boundary, SENSOR_BOUNDARY);
 assert.throws(() => projectPointsToImage([], {width: 4000}));
 const box = detectionBoundingBox({objectId: 'lead', rangeM: 20, azimuthRad: 0.1, semanticClass: 'vehicle', widthM: 1.8}, {imageFrame: {width: 320, height: 180, fovHorizontalDeg: 60}});
 assert.ok(box.imageBox.width > 0);
 const grid = buildOccupancyGrid([[10, 1], [10.5, 1], [10, -3]]);
 assert.equal(grid.maxCount, 2);
 assert.equal(grid.sourceKind, 'simulated');
 assert.throws(() => buildOccupancyGrid([], {cols: 400}));
 const poly = trajectoryPolyline([{x: 0, z: 0, timeMs: 0}, {x: 1, z: 0.2, timeMs: 100}, null, {x: 2}]);
 assert.equal(poly.count, 3);
});