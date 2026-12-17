// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Shared parameter schema, validation and simulation-only boundary labels for
// the ZARC-Studio virtual sensor framework (mission §20). Every sensor model
// consumes vehicle-state and scene data through the documented contracts in
// sensor-scene.mjs; nothing here reaches into physics or renderer internals.
// All sensor output is simulated: no model is a physical qualification and no
// code path here can command physical hardware.
import {CODES, expect} from '../core/errors.mjs';

const check = (condition, message) => expect(condition, CODES.INVALID_INPUT, message);
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const integer = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const ident = v => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(v);
const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const vec3 = (v, lo, hi) => Array.isArray(v) && v.length === 3 && v.every(x => finite(x, lo, hi));

/** Hard simulation-only classification carried by every sensor reading. */
export const SENSOR_BOUNDARY = Object.freeze({
  classification: 'SIMULATION_ONLY',
  sourceKind: 'simulated',
  productionQualified: false,
  physicalQualification: 'NOT CLAIMED',
  measuredData: false,
  note: 'Educational deterministic virtual sensor fixture; simulated data is never measured data.'
});

/** All §20 sensor kinds. Infrared and thermal are approximations, per mission. */
export const SENSOR_KINDS = Object.freeze([
  'rgb-camera', 'stereo-camera', 'depth-camera', 'segmentation-camera', 'infrared-camera',
  'thermal-sensor', 'lidar', 'radar', 'ultrasonic', 'gnss', 'imu', 'accelerometer',
  'gyroscope', 'wheel-speed', 'steering-angle', 'temperature', 'pressure', 'proximity'
]);

export const SENSOR_LIMITS = Object.freeze({
  sensors: 16, cameraWidth: 320, cameraHeight: 192, rateHz: [1, 100], latencyTicks: [0, 10],
  lidarChannels: [1, 64], lidarSamples: [1, 512], sceneObjects: 64, dropoutRate: [0, 0.5]
});

const CAMERA_KINDS = Object.freeze(['rgb-camera', 'stereo-camera', 'depth-camera', 'segmentation-camera', 'infrared-camera']);
const RAY_KINDS = Object.freeze(['rgb-camera', 'stereo-camera', 'depth-camera', 'segmentation-camera', 'infrared-camera', 'thermal-sensor', 'lidar', 'radar', 'ultrasonic', 'proximity']);

const defaults = {
  fovHorizontalDeg: [60, 170], fovVerticalDeg: [20, 120],
  latencyTicks: [0, 10], rateHz: [1, 100]
};

function validateMount(mount) {
  check(plain(mount), 'Sensor mount must be an object');
  if (mount.mountedOnEgo !== true) check(vec3(mount.position, -1000, 1000), 'Sensor position outside published limits');
  else if (mount.position !== undefined) check(vec3(mount.position, -1000, 1000), 'Sensor position outside published limits');
  check(vec3(mount.orientationRad ?? [0, 0, 0], -Math.PI, Math.PI), 'Sensor orientation outside published limits');
}

function validateEgoMount(mount) {
  if (mount.egoOffset !== undefined) check(vec3(mount.egoOffset, -50, 50), 'Ego offset outside published limits');
  if (mount.mountedOnEgo !== undefined) check(typeof mount.mountedOnEgo === 'boolean', 'mountedOnEgo must be boolean');
}

function validateNoise(noise) {
  if (noise === undefined || noise === null) return;
  check(plain(noise), 'Noise model must be an object');
  for (const key of ['stdDev', 'dropoutRate', 'biasDrift']) {
    if (noise[key] !== undefined) {
      const [lo, hi] = key === 'dropoutRate' ? SENSOR_LIMITS.dropoutRate : [0, key === 'stdDev' ? 1000 : 100];
      check(finite(noise[key], lo, hi), 'Noise parameter outside published limits: ' + key);
    }
  }
  if (noise.model !== undefined) check(['gaussian', 'uniform', 'none'].includes(noise.model), 'Unknown noise model');
}

function validateFault(fault) {
  if (fault === undefined || fault === null) return;
  check(plain(fault), 'Fault model must be an object');
  if (fault.dropoutRate !== undefined) check(finite(fault.dropoutRate, ...SENSOR_LIMITS.dropoutRate), 'Dropout rate outside published limits');
  if (fault.stuck !== undefined) check(typeof fault.stuck === 'boolean', 'Stuck fault must be boolean');
  if (fault.stuckAfterTicks !== undefined) check(integer(fault.stuckAfterTicks, 0, 100000), 'Stuck onset outside published limits');
}

function validateCalibration(calibration, kind) {
  if (calibration === undefined || calibration === null) return;
  check(plain(calibration), 'Calibration must be an object');
  if (CAMERA_KINDS.includes(kind) || kind === 'lidar') {
    if (calibration.intrinsics !== undefined) {
      const i = calibration.intrinsics;
      check(plain(i) && finite(i.fx, 1, 100000) && finite(i.fy, 1, 100000) && finite(i.cx, -1000, 1000) && finite(i.cy, -1000, 1000), 'Intrinsics outside published limits');
    }
  }
  if (calibration.extrinsicsRad !== undefined) check(vec3(calibration.extrinsicsRad, -Math.PI, Math.PI), 'Extrinsics outside published limits');
}

/**
 * Validate one sensor configuration against the shared §20 parameter schema:
 * position/orientation, field of view, resolution, sampling frequency, range,
 * calibration, latency, noise, occlusion handling, environmental effects,
 * timing (phase), coordinate frame and fault/dropout simulation.
 * @returns {object} the normalized frozen configuration
 */
export function validateSensorConfig(config) {
  check(plain(config), 'Sensor configuration must be an object');
  const allowed = ['id', 'kind', 'mount', 'fovHorizontalDeg', 'fovVerticalDeg', 'resolution', 'rateHz',
    'rangeM', 'channels', 'samples', 'latencyTicks', 'phaseTicks', 'calibration', 'noise', 'fault',
    'occlusion', 'environment', 'frame', 'beams', 'coneDeg', 'baselineM', 'radialVelocityNoise', 'updateRateHz'];
  check(Object.keys(config).every(key => allowed.includes(key)), 'Unknown sensor configuration field');
  check(ident(config.id), 'Invalid sensor id');
  check(SENSOR_KINDS.includes(config.kind), 'Unknown sensor kind: ' + String(config.kind));
  const kind = config.kind;
  validateMount(config.mount);
  validateEgoMount(config.mount);
  if (config.rateHz !== undefined) check(finite(config.rateHz, ...defaults.rateHz), 'Sampling rate outside published limits');
  if (config.latencyTicks !== undefined) check(integer(config.latencyTicks, ...defaults.latencyTicks), 'Latency outside published limits');
  if (config.phaseTicks !== undefined) check(integer(config.phaseTicks, 0, 1000), 'Phase outside published limits');
  if (config.rangeM !== undefined) check(finite(config.rangeM, 0.1, 300), 'Range outside published limits');
  if (CAMERA_KINDS.includes(kind)) {
    const [w, h] = config.resolution ?? [64, 36];
    check(Array.isArray(w) === false && integer(w, 8, SENSOR_LIMITS.cameraWidth) && integer(h, 8, SENSOR_LIMITS.cameraHeight), 'Camera resolution outside published limits');
    check(finite(config.fovHorizontalDeg ?? defaults.fovHorizontalDeg[0], ...defaults.fovHorizontalDeg), 'Horizontal FOV outside published limits');
    check(finite(config.fovVerticalDeg ?? defaults.fovVerticalDeg[0], ...defaults.fovVerticalDeg), 'Vertical FOV outside published limits');
  }
  if (kind === 'stereo-camera') check(config.baselineM === undefined || finite(config.baselineM, 0.05, 5), 'Stereo baseline outside published limits');
  if (kind === 'lidar') {
    const channels = config.channels ?? 16, samples = config.samples ?? 64;
    check(integer(channels, ...SENSOR_LIMITS.lidarChannels), 'LiDAR channels outside published limits');
    check(integer(samples, ...SENSOR_LIMITS.lidarSamples), 'LiDAR samples outside published limits');
    check(finite(config.fovHorizontalDeg ?? 360, 10, 360), 'LiDAR FOV outside published limits');
  }
  if (kind === 'radar') {
    check(finite(config.fovHorizontalDeg ?? 60, 5, 160), 'Radar FOV outside published limits');
  }
  if (kind === 'ultrasonic' || kind === 'proximity') {
    const beams = config.beams ?? (kind === 'ultrasonic' ? 4 : 1);
    check(integer(beams, 1, 8), 'Beam count outside published limits');
    check(finite(config.coneDeg ?? 25, 5, 60), 'Cone angle outside published limits');
    check(finite(config.rangeM ?? 5, 0.2, 30), 'Proximity range outside published limits');
  }
  if (kind === 'gnss') check(config.updateRateHz === undefined || config.updateRateHz === null || finite(config.updateRateHz, 0.1, 50), 'GNSS rate outside published limits');
  if (kind === 'radar') check(config.radialVelocityNoise === undefined || config.radialVelocityNoise === null || finite(config.radialVelocityNoise, 0, 5), 'Radar velocity noise outside published limits');
  validateCalibration(config.calibration, kind);
  validateNoise(config.noise);
  validateFault(config.fault);
  if (config.occlusion !== undefined) check(typeof config.occlusion === 'boolean' || (plain(config.occlusion) && typeof config.occlusion.enabled === 'boolean'), 'Occlusion model invalid');
  if (config.environment !== undefined && config.environment !== null) {
    check(plain(config.environment), 'Environment effects must be an object');
    const e = config.environment;
    if (e.visibilityM !== undefined) check(finite(e.visibilityM, 10, 20000), 'Visibility outside published limits');
    if (e.precipitationIntensityMmPerH !== undefined) check(finite(e.precipitationIntensityMmPerH, 0, 100), 'Precipitation outside published limits');
    if (e.ambientC !== undefined) check(finite(e.ambientC, -40, 60), 'Ambient temperature outside published limits');
  }
  if (config.frame !== undefined) check(['world', 'vehicle', 'sensor'].includes(config.frame), 'Unknown output coordinate frame');
  return Object.freeze(structuredClone({
    id: config.id, kind, mount: structuredClone(config.mount),
    rateHz: config.rateHz ?? (CAMERA_KINDS.includes(kind) ? 10 : kind === 'lidar' ? 10 : kind === 'radar' ? 20 : kind === 'gnss' ? 5 : 50),
    latencyTicks: config.latencyTicks ?? 0, phaseTicks: config.phaseTicks ?? 0,
    rangeM: config.rangeM ?? (kind === 'lidar' ? 80 : kind === 'radar' ? 120 : 5),
    fovHorizontalDeg: config.fovHorizontalDeg ?? (kind === 'lidar' ? 360 : 60),
    fovVerticalDeg: config.fovVerticalDeg ?? (CAMERA_KINDS.includes(kind) ? 40 : 25),
    resolution: config.resolution ?? (CAMERA_KINDS.includes(kind) ? [64, 36] : null),
    channels: config.channels ?? (kind === 'lidar' ? 16 : null),
    samples: config.samples ?? (kind === 'lidar' ? 64 : null),
    beams: config.beams ?? (kind === 'ultrasonic' ? 4 : kind === 'proximity' ? 1 : null),
    coneDeg: config.coneDeg ?? (kind === 'ultrasonic' || kind === 'proximity' ? 25 : null),
    baselineM: config.baselineM ?? (kind === 'stereo-camera' ? 0.2 : null),
    calibration: config.calibration ? structuredClone(config.calibration) : null,
    noise: config.noise ? structuredClone(config.noise) : {model: 'gaussian', stdDev: 0},
    fault: config.fault ? structuredClone(config.fault) : null,
    occlusion: config.occlusion === undefined ? true : config.occlusion,
    environment: config.environment ? structuredClone(config.environment) : null,
    frame: config.frame ?? 'sensor',
    radialVelocityNoise: config.radialVelocityNoise ?? 0.3,
    updateRateHz: config.updateRateHz ?? null
  }));
}

export const RAY_CAST_KINDS = Object.freeze(RAY_KINDS);

/**
 * Coordinate transforms between the world frame (X forward-north, Y up, Z
 * right, metres; heading yaw measured from +X toward +Z, matching the
 * reference vehicle state contract) and a sensor frame (X right, Y down, Z
 * along the optical/forward axis for cameras; X forward, Y left, Z up for
 * lidars/radars). Pure functions, deterministic.
 */
export function sensorBasis(mount) {
  const [yaw, pitch, roll] = mount.orientationRad ?? [0, 0, 0];
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  // Yawed forward and right in the world plane (heading 0 = +X, right = +Z).
  const f0 = [cy, 0, sy], r0 = [-sy, 0, cy];
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  // Pitch lifts the forward axis toward world up; the right axis is unchanged.
  const forward = [f0[0] * cp, sp, f0[2] * cp];
  const right0 = r0;
  // Up = right x forward (right-handed cross product), which is world up at
  // zero pitch and stays orthogonal through pitch.
  const up0 = [
    right0[1] * forward[2] - right0[2] * forward[1],
    right0[2] * forward[0] - right0[0] * forward[2],
    right0[0] * forward[1] - right0[1] * forward[0]
  ];
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right = [right0[0] * cr + up0[0] * sr, right0[1] * cr + up0[1] * sr, right0[2] * cr + up0[2] * sr];
  const up = [up0[0] * cr - right0[0] * sr, up0[1] * cr - right0[1] * sr, up0[2] * cr - right0[2] * sr];
  return {forward, right, up};
}

/** Transform a point from the sensor frame to the world frame. */
export function sensorPointToWorld(mount, point) {
  const {forward, right, up} = sensorBasis(mount);
  const [px, py, pz] = mount.position;
  return [
    px + point[0] * right[0] + point[1] * -up[0] + point[2] * forward[0],
    py + point[0] * right[1] + point[1] * -up[1] + point[2] * forward[1],
    pz + point[0] * right[2] + point[1] * -up[2] + point[2] * forward[2]
  ];
}

/** Transform a point from the world frame to the sensor frame. */
export function worldPointToSensor(mount, point) {
  const {forward, right, up} = sensorBasis(mount);
  const [px, py, pz] = mount.position;
  const d = [point[0] - px, point[1] - py, point[2] - pz];
  return [d[0] * right[0] + d[1] * right[1] + d[2] * right[2], -(d[0] * up[0] + d[1] * up[1] + d[2] * up[2]), d[0] * forward[0] + d[1] * forward[1] + d[2] * forward[2]];
}

/**
 * Resolve the effective world mount for one sensor at one vehicle state.
 * Ego-mounted sensors (mountedOnEgo) ride the vehicle: egoOffset is in the
 * vehicle frame (x forward, y up, z right) and the mount orientation offsets
 * are added to the vehicle heading. Deterministic pure function.
 */
export function resolveSensorMount(config, egoState) {
  const mount = config.mount;
  if (mount.mountedOnEgo !== true) return mount;
  const [ox, oy, oz] = mount.egoOffset ?? [0, 0, 0];
  const cos = Math.cos(egoState.heading), sin = Math.sin(egoState.heading);
  const worldX = (egoState.x ?? 0) + ox * cos - oz * sin;
  const worldZ = (egoState.z ?? 0) + ox * sin + oz * cos;
  const worldY = (mount.position?.[1] ?? 0) + oy;
  const [yawOffset, pitch, roll] = mount.orientationRad ?? [0, 0, 0];
  return Object.freeze({position: Object.freeze([worldX, worldY, worldZ]), orientationRad: Object.freeze([(egoState.heading ?? 0) + yawOffset, pitch, roll])});
}