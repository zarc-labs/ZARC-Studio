// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Virtual sensor models (mission §20): deterministic, seeded, bounded sensor
// simulation over the documented scene and vehicle-state contracts. Every
// model is an educational fixture — parameter values, noise statistics and
// approximations are illustrative and carry NO physical qualification, and no
// code path here can command physical hardware.
//
// Vehicle-state contract (consumed, never produced, by sensors):
//   {timeMs, x, z, heading, speed, acceleration, yawRate, steering, brake, throttle}
// matching the reference motion state (x/z world metres, heading rad from +X
// toward +Z, speed m/s, acceleration m/s², yawRate rad/s, steering/brake/throttle
// ratios). Scene contract: see sensor-scene.mjs.
//
// Documented approximations (honest limits):
// - Camera rasters are analytic ray-cast label renders, not physically based
//   rendering; RGB colors are fixed illustrative label tints with shading.
// - Stereo disparity uses the thin-lens approximation disparity = fx*baseline/depth.
// - LiDAR is single-return pinhole range sampling; no multi-path, beam divergence
//   or material response beyond a reflectance intensity proxy.
// - Radar radial velocity is a first-order line-of-sight projection of object
//   and ego velocity; RCS values are rough per-kind constants, not measured.
// - GNSS/IMU noise is seeded Gaussian with optional bias random walk; no
//   satellite geometry, multipath or IMU mechanical models.
import {CODES, expect} from '../core/errors.mjs';
import {SENSOR_BOUNDARY, SENSOR_LIMITS, validateSensorConfig, sensorBasis, resolveSensorMount} from './sensor-schema.mjs';
import {validateScene, rayCast, SEMANTIC_CLASSES, SEMANTIC_COLORS} from './sensor-scene.mjs';
import {createSensorRandom} from './sensor-rng.mjs';

const check = (condition, message) => expect(condition, CODES.INVALID_INPUT, message);
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const G = 9.80665;
const STEP_MS = 100;
const sunDirection = Object.freeze([-0.4, 0.8, -0.45]); // illustrative fixed shading direction

const RCS_BY_KIND = Object.freeze({vehicle: 100, pedestrian: 10, cyclist: 5, barrier: 30, obstacle: 20, sign: 1, building: 500, vegetation: 3});

/** Validate the documented vehicle-state contract. */
export function validateEgoState(state) {
  check(state !== null && typeof state === 'object', 'Vehicle state must be an object');
  check(Number.isSafeInteger(state.timeMs) && state.timeMs >= 0, 'Invalid state time');
  check(finite(state.x, -10000, 10000) && finite(state.z ?? 0, -10000, 10000), 'Invalid state position');
  check(finite(state.heading, -1e6, 1e6), 'Invalid state heading');
  check(finite(state.speed, 0, 120), 'Invalid state speed');
  check(finite(state.acceleration, -50, 50), 'Invalid state acceleration');
  check(finite(state.yawRate, -10, 10), 'Invalid state yaw rate');
  check(finite(state.steering, -1, 1), 'Invalid state steering');
  return true;
}

const noiseStd = (config, fallback = 0) => {
  const noise = config.noise ?? {};
  if (noise.model === 'none') return 0;
  return noise.stdDev ?? fallback;
};

function cameraIntrinsics(config) {
  const [width, height] = config.resolution;
  const calibration = config.calibration?.intrinsics;
  if (calibration) return {fx: calibration.fx, fy: calibration.fy, cx: calibration.cx, cy: calibration.cy, width, height};
  const fx = (width / 2) / Math.tan((config.fovHorizontalDeg * Math.PI / 180) / 2);
  const fy = (height / 2) / Math.tan((config.fovVerticalDeg * Math.PI / 180) / 2);
  return {fx, fy, cx: width / 2, cy: height / 2, width, height};
}

/** Effective max sensing distance after environmental visibility effects. */
function effectiveRange(config, baseRange) {
  const visibility = config.environment?.visibilityM;
  if (visibility === undefined || visibility === null) return baseRange;
  return Math.min(baseRange, visibility);
}

/**
 * Build one camera-style raster (rgb | depth | segmentation | infrared | thermal).
 * Analytic ray-cast render; occlusion is the nearest-hit model.
 */
function renderCamera(config, origin, basis, scene, egoState, rng) {
  const {fx, fy, cx, cy, width, height} = cameraIntrinsics(config);
  const range = effectiveRange(config, config.rangeM ?? 80);
  const visibility = config.environment?.visibilityM;
  const rain = config.environment?.precipitationIntensityMmPerH ?? 0;
  const ambientC = config.environment?.ambientC ?? 20;
  const extraNoise = rain > 0 ? rain / 100 : 0;
  const kind = config.kind;
  const depth = new Float32Array(width * height);
  const labels = new Uint16Array(width * height);
  const rgb = new Uint8Array(width * height * 3);
  const thermal = new Float32Array(width * height);
  const std = noiseStd(config, kind === 'depth-camera' ? 0.03 : 4);
  // Lane-marking perception accumulators: nearest marking hit per side.
  let leftMarkingDistanceM = Infinity, rightMarkingDistanceM = Infinity, markingPixelCount = 0;
  // Sign-mask accumulators for segmentation cameras.
  const signPixels = new Map();
  for (let v = 0; v < height; v++) {
    for (let u = 0; u < width; u++) {
      const index = v * width + u;
      const dx = (u + 0.5 - cx) / fx, dy = (v + 0.5 - cy) / fy;
      const dir = [
        basis.right[0] * dx - basis.up[0] * dy + basis.forward[0],
        basis.right[1] * dx - basis.up[1] * dy + basis.forward[1],
        basis.right[2] * dx - basis.up[2] * dy + basis.forward[2]
      ];
      const hit = rayCast(scene, origin, dir);
      const distance = hit.distanceM <= range ? hit.distanceM : Infinity;
      const occluded = visibility !== undefined && visibility !== null && hit.distanceM > visibility;
      let label = occluded || distance === Infinity ? 'sky' : hit.semanticClass;
      depth[index] = distance === Infinity ? 0 : distance;
      labels[index] = SEMANTIC_CLASSES.indexOf(label);
      if (label === 'lane-marking' && hit.point) {
        markingPixelCount++;
        const horizontal = Math.hypot(hit.point[0] - origin[0], hit.point[2] - origin[2]);
        if (hit.point[2] < origin[2]) leftMarkingDistanceM = Math.min(leftMarkingDistanceM, horizontal);
        else rightMarkingDistanceM = Math.min(rightMarkingDistanceM, horizontal);
      }
      if (kind === 'segmentation-camera' && label === 'sign' && hit.objectId) {
        const entry = signPixels.get(hit.objectId) ?? {objectId: hit.objectId, pixelCount: 0, sumU: 0, sumV: 0};
        entry.pixelCount++; entry.sumU += u; entry.sumV += v;
        signPixels.set(hit.objectId, entry);
      }
      let color = SEMANTIC_COLORS[label] ?? SEMANTIC_COLORS.sky;
      if (label !== 'sky') {
        // Illustrative Lambert shading against the fixed sun direction.
        const shade = 0.55 + 0.45 * Math.max(0, -(dir[0] * sunDirection[0] + dir[1] * sunDirection[1] + dir[2] * sunDirection[2]));
        color = color.map(channel => Math.max(0, Math.min(255, channel * shade)));
      }
      if (kind === 'rgb-camera' || kind === 'stereo-camera' || kind === 'infrared-camera') {
        const jitter = kind === 'infrared-camera' ? std + extraNoise * 20 : std + extraNoise * 30;
        for (let c = 0; c < 3; c++) {
          const value = kind === 'infrared-camera'
            ? Math.max(0, Math.min(255, color[c] * 0.7 + (label === 'vehicle' ? 60 : 0)))
            : color[c];
          rgb[index * 3 + c] = Math.max(0, Math.min(255, Math.round(value + (jitter > 0 ? rng.gaussian(0, jitter) : 0))));
        }
      }
      const object = hit.objectId ? scene.objects.find(o => o.id === hit.objectId) : null;
      const surfaceC = label === 'sky' ? ambientC : label === 'ground' || label === 'road' || label === 'lane-marking' ? ambientC + 8 : object?.temperatureC ?? ambientC + 15;
      thermal[index] = surfaceC + (std > 0 ? rng.gaussian(0, Math.min(2, std / 4)) : 0);
    }
  }
  const output = {width, height, encoding: 'analytic-raycast-raster/1', simulationOnly: true};
  if (kind === 'rgb-camera' || kind === 'stereo-camera' || kind === 'infrared-camera') output.pixels = rgb;
  if (kind === 'depth-camera') output.depthM = depth;
  if (kind === 'segmentation-camera') { output.labelIndices = labels; output.labelClasses = [...SEMANTIC_CLASSES]; }
  if (kind === 'infrared-camera') output.pixels = rgb;
  if (kind === 'thermal-sensor') output.temperatureC = thermal;
  if (kind === 'stereo-camera') {
    // Thin-lens disparity approximation; documented, not a calibrated model.
    const baseline = config.baselineM ?? 0.2;
    const fxIn = fx;
    const disparity = new Float32Array(width * height);
    for (let i = 0; i < disparity.length; i++) disparity[i] = depth[i] > 0 ? Math.min(255, fxIn * baseline / depth[i]) : 0;
    output.disparity = disparity;
    output.baselineM = baseline;
    output.disparityModel = 'thin-lens approximation disparity = fx * baseline / depth';
  }
  // Lane-marking perception proxy from raster ground geometry: nearest
  // marking hit per side, converted to a centre-offset estimate. Documented
  // illustrative estimator, not a calibrated lane detection algorithm.
  if (Number.isFinite(leftMarkingDistanceM) || Number.isFinite(rightMarkingDistanceM)) {
    const left = Number.isFinite(leftMarkingDistanceM) ? leftMarkingDistanceM : null;
    const right = Number.isFinite(rightMarkingDistanceM) ? rightMarkingDistanceM : null;
    output.lanePerception = {
      leftMarkingDistanceM: left, rightMarkingDistanceM: right, markingPixelCount,
      centerOffsetEstimateM: left !== null && right !== null ? (left - right) / 2 : null,
      model: 'nearest lane-marking ground-hit distance proxy; illustrative, not calibrated lane detection'
    };
  }
  if (kind === 'segmentation-camera' && signPixels.size > 0) {
    output.signDetections = [...signPixels.values()].map(entry => {
      const object = scene.objects.find(o => o.id === entry.objectId);
      return {objectId: entry.objectId, signType: object?.signType ?? null, pixelCount: entry.pixelCount, centroidU: entry.sumU / entry.pixelCount, centroidV: entry.sumV / entry.pixelCount,
        model: 'semantic sign-mask area ranking; illustrative recognition proxy'};
    });
  }
  return output;
}

/** LiDAR range image + point cloud (single return, documented approximation). */
function renderLidar(config, origin, basis, scene, rng) {
  const channels = config.channels, samples = config.samples;
  const range = effectiveRange(config, config.rangeM ?? 80);
  const fovH = config.fovHorizontalDeg * Math.PI / 180, fovV = config.fovVerticalDeg * Math.PI / 180;
  const std = noiseStd(config, 0.02);
  const dropout = config.noise?.dropoutRate ?? config.fault?.dropoutRate ?? 0;
  const ranges = new Float32Array(channels * samples);
  const intensities = new Float32Array(channels * samples);
  const points = [];
  for (let row = 0; row < channels; row++) {
    const elevation = channels === 1 ? 0 : -fovV / 2 + fovV * (row + 0.5) / channels;
    for (let col = 0; col < samples; col++) {
      const azimuth = -fovH / 2 + fovH * (col + 0.5) / samples;
      const ca = Math.cos(azimuth), sa = Math.sin(azimuth), ce = Math.cos(elevation), se = Math.sin(elevation);
      const dir = [
        basis.forward[0] * ce * ca + basis.right[0] * sa + basis.up[0] * se,
        basis.forward[1] * ce * ca + basis.right[1] * sa + basis.up[1] * se,
        basis.forward[2] * ce * ca + basis.right[2] * sa + basis.up[2] * se
      ];
      const hit = rayCast(scene, origin, dir);
      const index = row * samples + col;
      if (hit.distanceM > 0 && hit.distanceM <= range && !(dropout > 0 && rng.chance(dropout))) {
        const noisy = hit.distanceM + (std > 0 ? rng.gaussian(0, std) : 0);
        ranges[index] = Math.max(0, noisy);
        const object = hit.objectId ? scene.objects.find(o => o.id === hit.objectId) : null;
        intensities[index] = Math.max(0, Math.min(255, (object?.reflectance ?? 0.35) * 200 + (std > 0 ? rng.gaussian(0, 10) : 0)));
        points.push(origin[0] + dir[0] * ranges[index], origin[1] + dir[1] * ranges[index], origin[2] + dir[2] * ranges[index]);
      } else {
        ranges[index] = 0; intensities[index] = 0;
      }
    }
  }
  return {
    channels, samples, rangeM: range, ranges, intensities,
    pointCount: points.length / 3, pointsWorld: points,
    model: 'single-return pinhole range sampling; reflectance intensity proxy',
    simulationOnly: true
  };
}

/** Radar detections: range, azimuth, closing radial velocity, RCS proxy. */
function renderRadar(config, origin, basis, scene, egoState, rng) {
  const range = effectiveRange(config, config.rangeM ?? 120);
  const fov = config.fovHorizontalDeg * Math.PI / 180;
  const detections = [];
  const egoVelocity = [Math.cos(egoState.heading) * egoState.speed, Math.sin(egoState.heading) * egoState.speed];
  for (const object of scene.objects) {
    const dx = object.position[0] - origin[0], dz = object.position[2] - origin[2];
    const distance = Math.hypot(dx, dz);
    if (distance > range || distance < 0.05) continue;
    // Azimuth in the sensor horizontal plane (world XZ), relative to forward.
    const worldAzimuth = Math.atan2(dz, dx);
    let azimuth = worldAzimuth - egoState.heading;
    while (azimuth > Math.PI) azimuth -= 2 * Math.PI;
    while (azimuth < -Math.PI) azimuth += 2 * Math.PI;
    if (Math.abs(azimuth) > fov / 2) continue;
    // Occlusion: the ray to the object must not hit something nearer first.
    const dir = [dx / distance, 0, dz / distance];
    const blocking = rayCast(scene, origin, dir);
    if (blocking.surface === 'object' && blocking.objectId !== object.id && blocking.distanceM < distance - 0.2) continue;
    const objectVelocity = object.velocity ?? [0, 0];
    const relative = [(objectVelocity[0] - egoVelocity[0]), (objectVelocity[1] - egoVelocity[1])];
    const closing = -(relative[0] * (dx / distance) + relative[1] * (dz / distance));
    const noise = config.radialVelocityNoise ?? 0.3;
    detections.push({
      objectId: object.id, kind: object.kind, semanticClass: object.semanticClass,
      rangeM: distance, azimuthRad: azimuth,
      radialClosingMps: closing + (noise > 0 ? rng.gaussian(0, noise) : 0),
      rcsProxyM2: RCS_BY_KIND[object.kind] ?? 10,
      rcsModel: 'rough per-kind constant; not a measured radar cross section'
    });
  }
  return {detections, rangeM: range, fovHorizontalDeg: config.fovHorizontalDeg, model: 'first-order line-of-sight radial velocity approximation', simulationOnly: true};
}

/** Ultrasonic / proximity beams: nearest range per beam in a horizontal cone. */
function renderUltrasonic(config, origin, basis, scene, rng) {
  const beams = config.beams, cone = config.coneDeg * Math.PI / 180, range = effectiveRange(config, config.rangeM ?? 5);
  const std = noiseStd(config, 0.05);
  const results = [];
  for (let i = 0; i < beams; i++) {
    const azimuth = beams === 1 ? 0 : -cone / 2 + cone * i / (beams - 1);
    const ca = Math.cos(azimuth), sa = Math.sin(azimuth);
    const dir = [basis.forward[0] * ca + basis.right[0] * sa, basis.forward[1] * ca + basis.right[1] * sa, basis.forward[2] * ca + basis.right[2] * sa];
    const hit = rayCast(scene, origin, dir);
    results.push({beamIndex: i, azimuthRad: azimuth, rangeM: hit.distanceM <= range ? Math.max(0, hit.distanceM + (std > 0 ? rng.gaussian(0, std) : 0)) : 0});
  }
  return {beams: results, rangeM: range, coneDeg: config.coneDeg, simulationOnly: true};
}

/**
 * Create a deterministic virtual sensor suite. All randomness derives from
 * (seed, sensor id); identical configuration and seed always produce
 * byte-identical readings on every host.
 */
export function createSensorSuite(configs, {seed = 1} = {}) {
  check(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Seed must be uint32');
  check(Array.isArray(configs) && configs.length > 0 && configs.length <= SENSOR_LIMITS.sensors, 'Sensor count outside published limits');
  const ids = new Set();
  const normalized = configs.map(config => {
    const validated = validateSensorConfig(config);
    check(!ids.has(validated.id), 'Duplicate sensor id: ' + validated.id);
    ids.add(validated.id);
    return validated;
  });
  const makeStreams = () => new Map(normalized.map(config => [config.id, createSensorRandom(seed, 'sensor:' + config.id)]));
  let streams = makeStreams();
  const state = new Map();
  const resetState = () => {
    streams = makeStreams();
    state.clear();
    for (const config of normalized) {
      state.set(config.id, {lastSampleIndex: -1, released: [], bias: 0, temperatureC: config.environment?.ambientC ?? 20, lastValid: null, ticks: 0});
    }
  };
  resetState();
  return Object.freeze({
    boundary: SENSOR_BOUNDARY,
    configs: Object.freeze(normalized),
    seed,
    reset: () => { resetState(); },
    /**
     * Advance one logical step. egoState follows the documented vehicle-state
     * contract; scene follows sensor-scene.mjs. Readings are released after
     * their configured latency, preserving sample timestamps for alignment.
     */
    step(egoState, scene, dtMs = STEP_MS) {
      validateEgoState(egoState);
      const validatedScene = validateScene(scene);
      check(Number.isSafeInteger(dtMs) && dtMs >= 1 && dtMs <= 250, 'Invalid logical step');
      const readings = [];
      for (const config of normalized) {
        const sensorState = state.get(config.id);
        sensorState.ticks++;
        const rng = streams.get(config.id);
        const periodMs = 1000 / config.rateHz;
        const sampleIndex = Math.floor((egoState.timeMs + config.phaseTicks * STEP_MS) / periodMs);
        if (sampleIndex > sensorState.lastSampleIndex) {
          sensorState.lastSampleIndex = sampleIndex;
          const timestampMs = sampleIndex * periodMs;
          const dropoutRate = config.fault?.dropoutRate ?? config.noise?.dropoutRate ?? 0;
          const dropout = dropoutRate > 0 && rng.chance(dropoutRate);
          const stuck = config.fault?.stuck === true && sensorState.ticks > (config.fault?.stuckAfterTicks ?? 0);
          const mount = resolveSensorMount(config, egoState);
          const origin = mount.position;
          const basis = sensorBasis(mount);
          let values = null;
          if (!dropout && !stuck) {
            switch (config.kind) {
              case 'rgb-camera': case 'stereo-camera': case 'depth-camera': case 'segmentation-camera': case 'infrared-camera': case 'thermal-sensor':
                values = renderCamera(config, origin, basis, validatedScene, egoState, rng); break;
              case 'lidar': values = renderLidar(config, origin, basis, validatedScene, rng); break;
              case 'radar': values = renderRadar(config, origin, basis, validatedScene, egoState, rng); break;
              case 'ultrasonic': case 'proximity': values = renderUltrasonic(config, origin, basis, validatedScene, rng); break;
              case 'gnss': {
                const std = noiseStd(config, 1.5);
                sensorState.bias += rng.gaussian(0, config.noise?.biasDrift ?? 0);
                values = {xM: egoState.x + rng.gaussian(0, std) + sensorState.bias, zM: (egoState.z ?? 0) + rng.gaussian(0, std) + sensorState.bias,
                  model: 'local tangent-plane position with seeded Gaussian noise and bias random walk; no satellite geometry'};
                break;
              }
              case 'imu': case 'accelerometer': {
                const stdA = noiseStd(config, 0.05), stdG = noiseStd(config, 0.005);
                sensorState.bias += rng.gaussian(0, config.noise?.biasDrift ?? 0);
                const lateral = egoState.speed * egoState.yawRate;
                values = {
                  accelLongMps2: egoState.acceleration + rng.gaussian(0, stdA),
                  accelLatMps2: lateral + rng.gaussian(0, stdA),
                  accelVertMps2: G + rng.gaussian(0, stdA),
                  gyroYawRps: egoState.yawRate + rng.gaussian(0, stdG) + sensorState.bias,
                  biasDriftModel: 'random-walk bias; not a calibrated IMU error model'
                };
                break;
              }
              case 'gyroscope': {
                const stdG = noiseStd(config, 0.005);
                sensorState.bias += rng.gaussian(0, config.noise?.biasDrift ?? 0);
                values = {gyroYawRps: egoState.yawRate + rng.gaussian(0, stdG) + sensorState.bias};
                break;
              }
              case 'wheel-speed': {
                const std = noiseStd(config, 0.05);
                values = {
                  wheelsMps: [0, 1, 2, 3].map(() => Math.max(0, egoState.speed + rng.gaussian(0, std))),
                  quantizationMps: 0.01
                };
                break;
              }
              case 'steering-angle': {
                const std = noiseStd(config, 0.005);
                values = {steeringDeg: Math.round((egoState.steering * 540 + rng.gaussian(0, std * 573)) * 10) / 10, quantizationDeg: 0.1};
                break;
              }
              case 'temperature': {
                const ambient = config.environment?.ambientC ?? 20;
                const heat = Math.min(40, Math.abs(egoState.acceleration) * egoState.speed * 0.5);
                const target = ambient + 5 + heat;
                // First-order lag; documented illustrative thermal response.
                sensorState.temperatureC += (target - sensorState.temperatureC) * 0.05 + rng.gaussian(0, noiseStd(config, 0.1));
                values = {temperatureC: sensorState.temperatureC, unit: 'C', model: 'first-order illustrative thermal lag'};
                break;
              }
              case 'pressure':
                values = {pressureKPa: 101.325 + rng.gaussian(0, noiseStd(config, 0.05)), model: 'standard atmosphere at level ground plus noise'};
                break;
              default: break;
            }
            sensorState.lastValid = values;
          }
          const quality = stuck ? 'stuck' : dropout ? 'dropout' : 'valid';
          const released = stuck && sensorState.lastValid !== null ? sensorState.lastValid : values;
          sensorState.released.push({
            sensorId: config.id, kind: config.kind, timestampMs, releasedAtMs: timestampMs + config.latencyTicks * STEP_MS,
            quality, sourceKind: 'simulated', boundary: SENSOR_BOUNDARY, values: quality === 'dropout' ? null : released,
            frame: config.frame,
            pose: {position: [...mount.position], headingRad: mount.orientationRad?.[0] ?? 0},
            note: quality === 'valid' ? null : (quality === 'stuck' ? 'Injected stuck fault: last valid value repeated' : 'Injected dropout: no data')
          });
        }
        // Release readings whose latency has elapsed (timestamp alignment kept).
        for (let i = sensorState.released.length - 1; i >= 0; i--) {
          const reading = sensorState.released[i];
          if (egoState.timeMs >= reading.releasedAtMs) { readings.push(reading); sensorState.released.splice(i, 1); }
        }
      }
      return Object.freeze({version: 1, timeMs: egoState.timeMs, sourceKind: 'simulated', boundary: SENSOR_BOUNDARY, readings: Object.freeze(readings)});
    }
  });
}