// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Sensor visualization geometry (mission §21): pure, deterministic builders
// for frustums, coverage volumes, point-cloud projections, bounding boxes,
// occupancy grids and trajectory polylines. These produce plain numeric data
// that any renderer (including the Babylon.js point cloud system in
// studio/sensor-studio.mjs) can consume; this module owns no GPU resources
// and never touches renderer internals. All output is derived from simulated
// sensor data and carries the simulation-only boundary.
import {CODES, expect} from '../core/errors.mjs';
import {SENSOR_BOUNDARY, sensorBasis, resolveSensorMount} from './sensor-schema.mjs';

const check = (condition, message) => expect(condition, CODES.INVALID_INPUT, message);
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const vec3 = v => Array.isArray(v) && v.length === 3 && v.every(x => finite(x, -1e6, 1e6));

/**
 * Camera frustum corner rays in world coordinates: near/far rectangle corners
 * for the configured field of view, resolution aspect and range.
 * @returns {number[][]} 8 world-space corner points [nearTL, nearTR, nearBL, nearBR, farTL, ...]
 */
export function cameraFrustumCorners(config, egoState = null) {
  const mount = egoState ? resolveSensorMount(config, egoState) : config.mount;
  check(vec3(mount.position), 'Invalid sensor position');
  const basis = sensorBasis(mount);
  const fovH = (config.fovHorizontalDeg ?? 60) * Math.PI / 180;
  const fovV = (config.fovVerticalDeg ?? 40) * Math.PI / 180;
  const tanH = Math.tan(fovH / 2), tanV = Math.tan(fovV / 2);
  const near = 0.3, far = config.rangeM ?? 80;
  const [px, py, pz] = mount.position;
  const point = (sx, sy, depth) => {
    const d = [
      basis.forward[0] + basis.right[0] * sx * tanH - basis.up[0] * sy * tanV,
      basis.forward[1] + basis.right[1] * sx * tanH - basis.up[1] * sy * tanV,
      basis.forward[2] + basis.right[2] * sx * tanH - basis.up[2] * sy * tanV
    ];
    const len = Math.hypot(d[0], d[1], d[2]);
    return [px + d[0] / len * depth, py + d[1] / len * depth, pz + d[2] / len * depth];
  };
  return [
    point(-1, 1, near), point(1, 1, near), point(-1, -1, near), point(1, -1, near),
    point(-1, 1, far), point(1, 1, far), point(-1, -1, far), point(1, -1, far)
  ];
}

/**
 * Coverage volume outline: frustum for camera-like sensors, a sweep wedge for
 * rotating/limited-FOV lidars and a cone for radar/ultrasonic. Returns a
 * closed polyline of world points plus a volume descriptor.
 */
export function coverageVolume(config, egoState = null) {
  const kind = config.kind ?? '';
  if (['rgb-camera', 'stereo-camera', 'depth-camera', 'segmentation-camera', 'infrared-camera', 'thermal-sensor'].includes(kind)) {
    const corners = cameraFrustumCorners(config, egoState);
    const edges = [[0, 1], [1, 3], [3, 2], [2, 0], [4, 5], [5, 7], [7, 6], [6, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    return {shape: 'frustum', corners, edges, rangeM: config.rangeM ?? 80};
  }
  const mount = egoState ? resolveSensorMount(config, egoState) : config.mount;
  if (kind === 'lidar') {
    const [px, py, pz] = mount.position;
    const basis = sensorBasis(mount);
    const fov = (config.fovHorizontalDeg ?? 360) * Math.PI / 180, range = config.rangeM ?? 80;
    const steps = Math.max(8, Math.min(72, Math.round(fov / (Math.PI / 18))));
    const ring = [];
    for (let i = 0; i <= steps; i++) {
      const azimuth = -fov / 2 + fov * i / steps;
      const ca = Math.cos(azimuth), sa = Math.sin(azimuth);
      ring.push([px + (basis.forward[0] * ca + basis.right[0] * sa) * range, py, pz + (basis.forward[2] * ca + basis.right[2] * sa) * range]);
    }
    return {shape: config.fovHorizontalDeg >= 359 ? 'cylinder-sweep' : 'wedge-sweep', origin: [px, py, pz], ring, rangeM: range};
  }
  // radar / ultrasonic / proximity: horizontal cone outline.
  const [px, py, pz] = mount.position;
  const basis = sensorBasis(mount);
  const fov = (config.fovHorizontalDeg ?? config.coneDeg ?? 60) * Math.PI / 180, range = config.rangeM ?? 5;
  const half = fov / 2;
  const edge = sign => {
    const azimuth = sign * half;
    const ca = Math.cos(azimuth), sa = Math.sin(azimuth);
    return [px + (basis.forward[0] * ca + basis.right[0] * sa) * range, py, pz + (basis.forward[2] * ca + basis.right[2] * sa) * range];
  };
  return {shape: 'cone', origin: [px, py, pz], left: edge(-1), right: edge(1), rangeM: range};
}

/**
 * Project LiDAR world points into a camera-style image plane (pinhole) for a
 * 2D visualization; points behind the camera or outside the image are dropped.
 * @returns {{width:number,height:number,points:number[]}} flat [u,v,depth,...]
 */
export function projectPointsToImage(points, {width = 320, height = 180, fovHorizontalDeg = 60, position = [0, 0, 0]} = {}) {
  check(Number.isSafeInteger(width) && width >= 8 && width <= 1920, 'Invalid projection width');
  check(Number.isSafeInteger(height) && height >= 8 && height <= 1080, 'Invalid projection height');
  check(Array.isArray(points), 'Points must be an array');
  const tanH = Math.tan((fovHorizontalDeg * Math.PI / 180) / 2);
  const fx = (width / 2) / tanH, fy = fx, cx = width / 2, cy = height / 2;
  const out = [];
  for (let i = 0; i + 2 < points.length; i += 3) {
    const dx = points[i] - position[0], dy = points[i + 1] - position[1], dz = points[i + 2] - position[2];
    const depth = dx; // forward axis is world +X for the top-down road scene
    if (depth <= 0.05) continue;
    const lateral = dz;
    const u = cx + fx * (lateral / depth);
    const v = cy - fy * (dy / depth);
    if (u < 0 || u >= width || v < 0 || v >= height) continue;
    out.push(Math.round(u), Math.round(v), depth);
  }
  return {width, height, points: out, projection: 'pinhole top-down road frame (world +X forward)', simulationOnly: true, boundary: SENSOR_BOUNDARY};
}

/**
 * Bounding boxes for detected objects: axis-aligned world box from object
 * center/size plus an image-space box when a projection frame is given.
 */
export function detectionBoundingBox(detection, {imageFrame} = {}) {
  check(detection && typeof detection === 'object', 'Invalid detection');
  const box = {objectId: detection.objectId ?? null, rangeM: detection.rangeM ?? null, azimuthRad: detection.azimuthRad ?? null, semanticClass: detection.semanticClass ?? null};
  if (imageFrame && Number.isFinite(detection.azimuthRad) && Number.isFinite(detection.rangeM)) {
    const {width, height, fovHorizontalDeg = 60, position = [0, 0, 0]} = imageFrame;
    const tanH = Math.tan((fovHorizontalDeg * Math.PI / 180) / 2);
    const fx = (width / 2) / tanH;
    const u = width / 2 + fx * Math.tan(detection.azimuthRad);
    // Illustrative angular size proxy: object width over range.
    const angularWidth = (detection.widthM ?? 1.8) / Math.max(0.5, detection.rangeM);
    const halfWidthPx = fx * angularWidth / 2;
    box.imageBox = {x: Math.max(0, u - halfWidthPx), y: height * 0.55, width: Math.min(width, halfWidthPx * 2), height: height * 0.3};
  }
  return box;
}

/**
 * Occupancy grid from point/detection data: bounded log-odds-free counter grid
 * in the ego vehicle frame (x forward, z lateral), cell size in metres.
 * @returns {{cols:number,rows:number,cellSizeM:number,cells:number[],origin:[number,number]}}
 */
export function buildOccupancyGrid(pointsOrDetections, {cols = 80, rows = 40, cellSizeM = 1, forwardM = 60, lateralM = 20} = {}) {
  check(Number.isSafeInteger(cols) && cols >= 4 && cols <= 200, 'Invalid grid columns');
  check(Number.isSafeInteger(rows) && rows >= 4 && rows <= 200, 'Invalid grid rows');
  check(finite(cellSizeM, 0.1, 10), 'Invalid cell size');
  const cells = new Array(cols * rows).fill(0);
  const origin = [0, -lateralM / 2];
  const put = (x, z) => {
    const col = Math.floor(x / cellSizeM), row = Math.floor((z - origin[1]) / cellSizeM);
    if (col < 0 || col >= cols || row < 0 || row >= rows) return;
    cells[row * cols + col]++;
  };
  for (const item of pointsOrDetections ?? []) {
    if (Array.isArray(item) && item.length >= 2) put(item[0], item[1]);
    else if (item && Number.isFinite(item.rangeM) && Number.isFinite(item.azimuthRad)) put(item.rangeM * Math.cos(item.azimuthRad), item.rangeM * Math.sin(item.azimuthRad));
  }
  return {version: 1, sourceKind: 'simulated', boundary: SENSOR_BOUNDARY, cols, rows, cellSizeM, cells, origin,
    maxCount: Math.max(0, ...cells), forwardM, lateralM, note: 'Counter grid in the ego frame; occupancy is evidence of simulated returns, not a physical map.'};
}

/**
 * Trajectory polyline from a state history: [x, z] pairs with optional
 * timestamps for aligned playback.
 */
export function trajectoryPolyline(states) {
  check(Array.isArray(states), 'States must be an array');
  const points = states.filter(s => s && finite(s.x, -1e6, 1e6) && finite(s.z ?? 0, -1e6, 1e6)).map(s => ({x: s.x, z: s.z ?? 0, timeMs: s.timeMs ?? null}));
  return {version: 1, sourceKind: 'simulated', boundary: SENSOR_BOUNDARY, points, count: points.length};
}

const FUSED_CONFIDENCE_RANK = Object.freeze({low: 1, medium: 2, high: 3});
const FUSED_SOURCE_KINDS = Object.freeze(['radar', 'lidar', 'camera']);

/**
 * Dedicated fused-view visualization surface (mission §21 / W4 S21-15) over the
 * gated radar-LiDAR association outputs of the sensor-fusion controller
 * (lab/adas-controllers.mjs). Each fused object is mapped to the ego-frame
 * Cartesian plane with its per-source contributions and confidence rank, the
 * whole frame is rasterized through the occupancy-grid builder, and optional
 * tracker snapshots are attached as track markers. Deterministic, simulation
 * only; confidence is fixed-weight association bookkeeping, not Bayes output.
 * @param {{rangeM:number, azimuthRad:number, radialClosingMps?:number|null, confidence:string, sources:string[]}[]} objects
 * @returns {{version:number, sourceKind:string, boundary:object, objects:object[], grid:object, tracks:object[], counts:object, limitations:string[]}}
 */
export function buildFusedView(objects, {grid = {}, tracks = []} = {}) {
  check(Array.isArray(objects), 'Fused objects must be an array');
  check(objects.length <= 64, 'Fused object limit exceeded');
  const fused = objects.map((o, index) => {
    check(o && typeof o === 'object' && finite(o.rangeM, 0, 1000) && finite(o.azimuthRad, -Math.PI, Math.PI), 'Invalid fused object at index ' + index);
    check(o.confidence && Object.hasOwn(FUSED_CONFIDENCE_RANK, o.confidence), 'Invalid fused confidence at index ' + index);
    check(Array.isArray(o.sources) && o.sources.length > 0 && o.sources.every(s => FUSED_SOURCE_KINDS.includes(s)), 'Invalid fused sources at index ' + index);
    return {
      index,
      rangeM: o.rangeM,
      azimuthRad: o.azimuthRad,
      x: o.rangeM * Math.cos(o.azimuthRad),
      z: o.rangeM * Math.sin(o.azimuthRad),
      radialClosingMps: finite(o.radialClosingMps ?? NaN, -200, 200) ? o.radialClosingMps : null,
      confidence: o.confidence,
      confidenceRank: FUSED_CONFIDENCE_RANK[o.confidence],
      sources: [...o.sources],
      multiSource: o.sources.length > 1
    };
  });
  check(Array.isArray(tracks) && tracks.length <= 64, 'Invalid track list');
  const trackMarkers = tracks.map((t, index) => {
    check(t && finite(t.x, -1e6, 1e6) && finite(t.z, -1e6, 1e6), 'Invalid track at index ' + index);
    check(typeof t.trackId === 'string' && t.trackId.length <= 64, 'Invalid track id at index ' + index);
    return {
      trackId: t.trackId,
      confirmed: t.confirmed === true,
      x: t.x,
      z: t.z,
      rangeM: finite(t.rangeM ?? NaN, 0, 1000) ? t.rangeM : Math.hypot(t.x, t.z),
      velocityXmps: finite(t.velocityXmps ?? NaN, -500, 500) ? t.velocityXmps : 0,
      velocityZmps: finite(t.velocityZmps ?? NaN, -500, 500) ? t.velocityZmps : 0,
      objectIds: Array.isArray(t.objectIds) ? t.objectIds.filter(id => typeof id === 'string' && id.length <= 64) : []
    };
  });
  return {
    version: 1,
    sourceKind: 'simulated',
    boundary: SENSOR_BOUNDARY,
    model: 'fused radar-LiDAR association view over gated sensor-fusion objects',
    objects: fused,
    grid: buildOccupancyGrid(fused, grid),
    tracks: trackMarkers,
    counts: {
      objects: fused.length,
      multiSource: fused.filter(o => o.multiSource).length,
      byConfidence: {low: fused.filter(o => o.confidence === 'low').length, medium: fused.filter(o => o.confidence === 'medium').length, high: fused.filter(o => o.confidence === 'high').length},
      tracks: trackMarkers.length
    },
    limitations: [
      'Confidence is fixed-weight gated association bookkeeping (radar-LiDAR), not a Bayes/JPDAP posterior',
      'Grid rasterization is a counter view of fused returns, not a physical map',
      'Track markers come from the simulated association tracker; no perception-quality claim'
    ]
  };
}