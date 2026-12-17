// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Virtual scene contract for the sensor framework (mission §20): a bounded,
// deterministic description of ground, lane markings and scene objects that
// sensor models raycast against. Scenes are supplied by the caller (scenario,
// Demo B harness or a future scene provider); sensors never reach into physics
// or renderer internals. Educational fixture only — object geometry is
// abstract boxes on a level plane along a straight road axis (world X),
// not a physical world model.
import {CODES, expect} from '../core/errors.mjs';
import {SENSOR_LIMITS} from './sensor-schema.mjs';

const check = (condition, message) => expect(condition, CODES.INVALID_INPUT, message);
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const vecN = (v, n, lo, hi) => Array.isArray(v) && v.length === n && v.every(x => finite(x, lo, hi));

/** Semantic classes used by segmentation, RGB, thermal and TSR models. */
export const SEMANTIC_CLASSES = Object.freeze([
  'sky', 'ground', 'road', 'lane-marking', 'vehicle', 'pedestrian', 'cyclist',
  'sign', 'barrier', 'obstacle', 'building', 'vegetation'
]);

/** Fixed illustrative label colors (RGB) for deterministic raster output. */
export const SEMANTIC_COLORS = Object.freeze({
  'sky': [70, 90, 120], 'ground': [96, 88, 70], 'road': [60, 60, 64], 'lane-marking': [220, 220, 210],
  'vehicle': [180, 40, 40], 'pedestrian': [220, 160, 40], 'cyclist': [40, 160, 220],
  'sign': [40, 90, 200], 'barrier': [200, 120, 40], 'obstacle': [120, 120, 120],
  'building': [140, 130, 120], 'vegetation': [50, 130, 60]
});

const KIND_CLASSES = Object.freeze({
  vehicle: 'vehicle', pedestrian: 'pedestrian', cyclist: 'cyclist', sign: 'sign',
  barrier: 'barrier', obstacle: 'obstacle', building: 'building', vegetation: 'vegetation'
});

/**
 * Validate a scene: level ground plus at most SENSOR_LIMITS.sceneObjects
 * oriented boxes. Object size is [lengthAlongForward, height, widthLateral]
 * in metres; heading is yaw in rad; velocity is an optional [vx, vz] m/s used
 * by radar radial-velocity estimation. The road runs along world X with lane
 * markings at lateral offsets ±laneMarkingOffsetM (dashed, 3 m on / 3 m off).
 * @returns {object} frozen validated scene
 */
export function validateScene(scene) {
  check(scene !== null && typeof scene === 'object' && !Array.isArray(scene), 'Scene must be an object');
  const allowed = ['ground', 'laneWidthM', 'laneMarkingOffsetM', 'objects'];
  check(Object.keys(scene).every(k => allowed.includes(k)), 'Unknown scene field');
  check(finite(scene.ground?.elevationM ?? 0, -50, 50), 'Ground elevation outside published limits');
  check(finite(scene.laneWidthM ?? 3.5, 2, 6), 'Lane width outside published limits');
  check(finite(scene.laneMarkingOffsetM ?? 1.75, 0.5, 4), 'Lane marking offset outside published limits');
  const objects = scene.objects ?? [];
  check(Array.isArray(objects) && objects.length <= SENSOR_LIMITS.sceneObjects, 'Scene object limit exceeded');
  const ids = new Set();
  const normalized = objects.map(object => {
    check(object !== null && typeof object === 'object', 'Invalid scene object');
    check(typeof object.id === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(object.id), 'Invalid scene object id');
    check(!ids.has(object.id), 'Duplicate scene object id: ' + object.id);
    ids.add(object.id);
    check(Object.hasOwn(KIND_CLASSES, object.kind), 'Unknown scene object kind: ' + String(object.kind));
    check(vecN(object.position, 3, -1000, 1000), 'Scene object position outside published limits');
    check(vecN(object.size, 3, 0.05, 30), 'Scene object size outside published limits');
    check(finite(object.heading ?? 0, -4 * Math.PI, 4 * Math.PI), 'Scene object heading outside published limits');
    check(object.velocity === undefined || object.velocity === null || vecN(object.velocity, 2, -50, 50), 'Scene object velocity invalid');
    if (object.kind === 'sign') check(typeof object.signType === 'string' && /^[a-z0-9-]{1,32}$/.test(object.signType), 'Sign type invalid');
    check(object.temperatureC === undefined || object.temperatureC === null || finite(object.temperatureC, -60, 120), 'Object temperature outside published limits');
    return Object.freeze({
      id: object.id, kind: object.kind, semanticClass: object.semanticClass ?? KIND_CLASSES[object.kind],
      position: Object.freeze([...object.position]), size: Object.freeze([...object.size]),
      heading: object.heading ?? 0, velocity: object.velocity ? Object.freeze([...object.velocity]) : null,
      signType: object.signType ?? null, temperatureC: object.temperatureC ?? null,
      reflectance: object.reflectance ?? (object.kind === 'vehicle' ? 0.5 : 0.35)
    });
  });
  return Object.freeze({
    ground: Object.freeze({elevationM: scene.ground?.elevationM ?? 0}),
    laneWidthM: scene.laneWidthM ?? 3.5,
    laneMarkingOffsetM: scene.laneMarkingOffsetM ?? 1.75,
    objects: Object.freeze(normalized)
  });
}

/**
 * Ray/box intersection (slab test in the object frame). Object local X is
 * along its heading direction; rotating world offsets by −heading maps the
 * object forward axis onto local +X.
 */
function rayBox(origin, direction, object) {
  const [cx, cy, cz] = object.position;
  const cos = Math.cos(object.heading), sin = Math.sin(object.heading);
  const dx = origin[0] - cx, dy = origin[1] - cy, dz = origin[2] - cz;
  const o = [dx * cos + dz * sin, dy, -dx * sin + dz * cos];
  const d = [direction[0] * cos + direction[2] * sin, direction[1], -direction[0] * sin + direction[2] * cos];
  const [hx, hy, hz] = [object.size[0] / 2, object.size[1] / 2, object.size[2] / 2];
  let tMin = -Infinity, tMax = Infinity;
  const slab = (o0, d0, half) => {
    if (Math.abs(d0) < 1e-12) { if (o0 < -half || o0 > half) tMin = Infinity; return; }
    let t1 = (-half - o0) / d0, t2 = (half - o0) / d0;
    if (t1 > t2) { const swap = t1; t1 = t2; t2 = swap; }
    tMin = Math.max(tMin, t1); tMax = Math.min(tMax, t2);
  };
  slab(o[0], d[0], hx); slab(o[1], d[1], hy); slab(o[2], d[2], hz);
  if (tMax < Math.max(tMin, 0)) return Infinity;
  return tMin > 1e-9 ? tMin : (tMax >= 0 ? 1e-9 : Infinity);
}

/** Lane-marking presence at a world point on the level road plane (dashed). */
export function laneMarkingAt(scene, point) {
  const offset = scene.laneMarkingOffsetM;
  const near = Math.min(Math.abs(point[2] - offset), Math.abs(point[2] + offset));
  if (near > 0.15) return false;
  const phase = ((point[0] % 6) + 6) % 6;
  return phase < 3;
}

/**
 * Cast one ray against the scene: level ground plane (with lane-marking
 * labels) plus object boxes. Nearest hit wins, which is the occlusion model
 * for every ray-cast sensor.
 * @returns {{distanceM:number, point:(number[]|null), semanticClass:string, objectId:(string|null), surface:string}}
 */
export function rayCast(scene, origin, direction) {
  const length = Math.hypot(direction[0], direction[1], direction[2]);
  check(length > 1e-9, 'Ray direction must be non-zero');
  const dir = [direction[0] / length, direction[1] / length, direction[2] / length];
  let best = {distanceM: Infinity, point: null, semanticClass: 'sky', objectId: null, surface: 'none'};
  const elevation = scene.ground.elevationM;
  if (dir[1] < -1e-9) {
    const t = (elevation - origin[1]) / dir[1];
    if (t > 0 && t < best.distanceM) {
      const point = [origin[0] + dir[0] * t, elevation, origin[2] + dir[2] * t];
      best = {distanceM: t, point, semanticClass: laneMarkingAt(scene, point) ? 'lane-marking' : 'ground', objectId: null, surface: 'ground'};
    }
  }
  for (const object of scene.objects) {
    const t = rayBox(origin, dir, object);
    if (t > 0 && t < best.distanceM) {
      best = {distanceM: t, point: [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t], semanticClass: object.semanticClass, objectId: object.id, surface: 'object'};
    }
  }
  return best;
}