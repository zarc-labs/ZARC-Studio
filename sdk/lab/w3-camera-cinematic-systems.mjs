// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W3-VIZ-CAM (mission §8): camera and cinematic systems — camera modes,
// animation, deterministic cinematic paths, sequence state machines,
// synchronized viewports, split layouts, capture sessions and reproducible
// camera-state persistence. Pure logic only: every time source is an injected
// synthetic clock (milliseconds supplied by the caller), so all behaviour is
// deterministic and NullEngine/browser-runtime testable.
//
// HONESTY NOTES:
//  * this module computes camera transforms and capture scheduling; it does not
//    claim pixel output. Screenshot pixels exist only in the browser runtime
//    (canvas capture); headless tests pin determinism and state contracts.
//  * no video encoder is part of the admitted dependency set (Babylon.js 7.54.3
//    only). Video recording is delivered as a deterministic frame-sequence
//    manifest consumable by the browser MediaRecorder pipeline; that claim is
//    recorded as PARTIAL, never as operational encoded video.
import {
  finiteNumber, vec3, vecAdd, vecSub, vecScale, vecDot, vecCross, vecLength,
  vecNormalize, vecLerp, clamp, smoothstep, yawPitchRollMatrix, forwardFromYawPitch,
  matIdentity, matMultiply, lookAtRH, perspectiveRH, orthoRH, transformPoint,
  catmullRom, fnv1aHex} from './w3-camera-math.mjs';
import {CAMERA_PRESETS, INTERIOR_EYE} from './viewport-cameras.mjs';
import {sortedMemberNames} from '../core/canonical-order.mjs';

export {CAMERA_PRESETS, INTERIOR_EYE};

const fail = (message) => { throw new Error(message); };

export const CAMERA_MODES = Object.freeze([
  'orbit', 'free-flight', 'first-person', 'driver-seat', 'passenger', 'chase',
  "bird's-eye", 'follow', 'vehicle-mounted', 'sensor-mounted',
  'orthographic-engineering']);

// Vehicle pose: {position:[x,y,z], yaw, pitch, roll} in radians.
function vehiclePose(pose, name = 'vehicle pose') {
  if (!pose || typeof pose !== 'object') fail(`${name} is required`);
  const position = vec3(pose.position, `${name} position`);
  const yaw = finiteNumber(pose.yaw ?? 0, `${name} yaw`, -1e4, 1e4);
  const pitch = finiteNumber(pose.pitch ?? 0, `${name} pitch`, -Math.PI / 2, Math.PI / 2);
  const roll = finiteNumber(pose.roll ?? 0, `${name} roll`, -1e4, 1e4);
  return {position, yaw, pitch, roll};
}

// Transform a point expressed in the vehicle frame into world coordinates.
function poseTransform(pose, local) {
  const m = yawPitchRollMatrix(pose.yaw, pose.pitch, pose.roll);
  const l = vec3(local, 'anchor');
  return vecAdd(pose.position, [
    m[0] * l[0] + m[1] * l[1] + m[2] * l[2],
    m[3] * l[0] + m[4] * l[1] + m[5] * l[2],
    m[6] * l[0] + m[7] * l[1] + m[8] * l[2]]);
}

// Sensor anchor: {id, position, yaw, pitch} in the vehicle frame.
function sensorAnchors(anchors) {
  if (!Array.isArray(anchors) || anchors.length === 0) fail('Sensor anchors are required');
  const map = new Map();
  for (const [i, a] of anchors.entries()) {
    if (!a || typeof a.id !== 'string' || !a.id) fail(`Sensor anchor ${i} needs an id`);
    if (map.has(a.id)) fail(`Duplicate sensor anchor: ${a.id}`);
    map.set(a.id, {id: a.id, position: vec3(a.position, `anchor position of ${a.id}`),
      yaw: finiteNumber(a.yaw ?? 0, `yaw of ${a.id}`, -1e4, 1e4),
      pitch: finiteNumber(a.pitch ?? 0, `pitch of ${a.id}`, -Math.PI / 2, Math.PI / 2)});
  }
  return map;
}

function poseResult({position, target, up = [0, 1, 0], projection}) {
  const p = vec3(position, 'camera position');
  const t = vec3(target, 'camera target');
  if (vecDistanceLocal(p, t) < 1e-9) fail('Camera position coincides with its target');
  const u = vec3(up, 'camera up');
  return Object.freeze({position: p, target: t, up: u, projection: Object.freeze(projection),
    viewMatrix: lookAtRH(p, t, u)});
}

function vecDistanceLocal(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

const PERSPECTIVE_DEFAULTS = Object.freeze({fovRadians: Math.PI / 3, aspect: 16 / 9, near: 0.1, far: 500});

function perspectiveProjection(overrides = {}) {
  return Object.freeze({type: 'perspective',
    fovRadians: finiteNumber(overrides.fovRadians ?? PERSPECTIVE_DEFAULTS.fovRadians, 'fovRadians', 1e-4, Math.PI - 1e-4),
    aspect: finiteNumber(overrides.aspect ?? PERSPECTIVE_DEFAULTS.aspect, 'aspect', 1e-4, 1e4),
    near: finiteNumber(overrides.near ?? PERSPECTIVE_DEFAULTS.near, 'near', 1e-4, 1e6),
    far: finiteNumber(overrides.far ?? PERSPECTIVE_DEFAULTS.far, 'far', 0.1, 1e7)});
}

function orthographicProjection(overrides = {}) {
  return Object.freeze({type: 'orthographic',
    width: finiteNumber(overrides.width ?? 10, 'width', 1e-4, 1e6),
    height: finiteNumber(overrides.height ?? 6, 'height', 1e-4, 1e6),
    near: finiteNumber(overrides.near ?? 0.1, 'near', 1e-4, 1e6),
    far: finiteNumber(overrides.far ?? 500, 'far', 0.1, 1e7)});
}

// ---------------------------------------------------------------------------
// Camera rigs
// ---------------------------------------------------------------------------

// A rig is deterministic: given the same context and inputs it always produces
// the same pose. Time-dependent rigs (chase, follow) integrate with an explicit
// dtMs supplied by the caller — never with a hidden clock.
export function createCameraRig(mode, options = {}) {
  if (!CAMERA_MODES.includes(mode)) fail(`Unknown camera mode: ${String(mode)}`);
  switch (mode) {
    case 'orbit': return createOrbitRig(options);
    case 'free-flight': return createFreeFlightRig(options);
    case 'first-person': return createFirstPersonRig(options);
    case 'driver-seat': return createSeatRig('driver-seat', options);
    case 'passenger': return createSeatRig('passenger', options);
    case 'chase': return createChaseRig(options);
    case "bird's-eye": return createBirdsEyeRig(options);
    case 'follow': return createFollowRig(options);
    case 'vehicle-mounted': return createVehicleMountedRig(options);
    case 'sensor-mounted': return createSensorMountedRig(options);
    case 'orthographic-engineering': return createOrthoEngineeringRig(options);
    default: fail(`Unhandled camera mode: ${mode}`);
  }
}

function createOrbitRig(options = {}) {
  const preset = options.preset && Object.hasOwn(CAMERA_PRESETS, options.preset)
    ? CAMERA_PRESETS[options.preset] : null;
  const state = {
    alpha: finiteNumber(options.alpha ?? preset?.alpha ?? -Math.PI / 3.4, 'alpha', -1e4, 1e4),
    beta: finiteNumber(options.beta ?? preset?.beta ?? 1.12, 'beta', 0.04, Math.PI - 0.04),
    radius: finiteNumber(options.radius ?? preset?.radius ?? 6, 'radius', 1.2, 24),
    target: vec3(options.target ?? preset?.target ?? [0, 0.7, 0], 'orbit target')};
  function position() {
    // Spherical around the target, Babylon ArcRotate convention.
    const sb = Math.sin(state.beta);
    return vecAdd(state.target, [state.radius * sb * Math.sin(state.alpha),
      state.radius * Math.cos(state.beta), state.radius * sb * Math.cos(state.alpha)]);
  }
  return Object.freeze({mode: 'orbit',
    snapshot: () => Object.freeze({...state, target: vec3(state.target)}),
    update(delta = {}) {
      state.alpha += finiteNumber(delta.alpha ?? 0, 'alpha delta', -1e3, 1e3);
      state.beta = clamp(state.beta + finiteNumber(delta.beta ?? 0, 'beta delta', -1e3, 1e3), 0.04, Math.PI - 0.04);
      state.radius = clamp(state.radius + finiteNumber(delta.radius ?? 0, 'radius delta', -1e3, 1e3), 1.2, 24);
      if (Array.isArray(delta.target)) state.target = vec3(delta.target, 'orbit target');
      return this.snapshot();
    },
    evaluate() {
      return poseResult({position: position(), target: state.target, projection: perspectiveProjection(options.projection)});
    }});
}

function createFreeFlightRig(options = {}) {
  const state = {
    position: vec3(options.position ?? [0, 1.7, -6], 'flight position'),
    yaw: finiteNumber(options.yaw ?? 0, 'yaw', -1e4, 1e4),
    pitch: finiteNumber(options.pitch ?? 0, 'pitch', -Math.PI / 2 + 1e-4, Math.PI / 2 - 1e-4),
    speed: finiteNumber(options.speed ?? 4, 'speed', 0, 200)};
  return Object.freeze({mode: 'free-flight',
    snapshot: () => Object.freeze({...state}),
    // thrust: {forward, strafe, up} each in [-1, 1]; dtMs is the caller's clock step.
    update(thrust = {}, dtMs) {
      const step = finiteNumber(dtMs, 'dtMs', 0, 1000) / 1000;
      const f = clamp(finiteNumber(thrust.forward ?? 0, 'thrust.forward', -1, 1), -1, 1);
      const s = clamp(finiteNumber(thrust.strafe ?? 0, 'thrust.strafe', -1, 1), -1, 1);
      const u = clamp(finiteNumber(thrust.up ?? 0, 'thrust.up', -1, 1), -1, 1);
      if (f === 0 && s === 0 && u === 0) return this.snapshot();
      const forward = forwardFromYawPitch(state.yaw, state.pitch);
      const right = vecNormalize(vecCross([0, 1, 0], forward), 'flight right');
      const up = vecCross(forward, right);
      const velocity = vecAdd(vecAdd(vecScale(forward, f * state.speed), vecScale(right, s * state.speed)),
        vecScale(up, u * state.speed));
      state.position = vecAdd(state.position, vecScale(velocity, step));
      return this.snapshot();
    },
    evaluate(context = {}) {
      const forward = forwardFromYawPitch(state.yaw, state.pitch);
      const target = vecAdd(state.position, forward);
      return poseResult({position: state.position, target,
        up: context.worldUp ?? [0, 1, 0], projection: perspectiveProjection(options.projection)});
    }});
}

function createFirstPersonRig(options = {}) {
  const eyeOffset = vec3(options.eyeOffset ?? [0, 0, 0], 'eye offset');
  return Object.freeze({mode: 'first-person',
    snapshot: () => Object.freeze({eyeOffset}),
    // Context carries the observer pose (the "body" the eye is attached to).
    evaluate(context = {}) {
      const body = vehiclePose(context.pose ?? context, 'first-person pose');
      const position = poseTransform(body, eyeOffset);
      const forward = forwardFromYawPitch(body.yaw, body.pitch);
      return poseResult({position, target: vecAdd(position, forward),
        projection: perspectiveProjection(options.projection)});
    }});
}

// Declared interior anchors, in the vehicle frame, in metres. The driver-seat
// anchor reuses the interior eye point published by lab/viewport-cameras.mjs
// (STU-3D-007) so the camera and the text workspace agree on where the driver sits.
export const SEAT_ANCHORS = Object.freeze({
  driver: Object.freeze([-0.4, 1.24, 0.32]),
  passenger: Object.freeze([-0.4, 1.24, -0.32])});

function createSeatRig(mode, options = {}) {
  const kind = options.vehicleKind ?? 'EV';
  if (!Object.hasOwn(INTERIOR_EYE, kind)) fail(`Unknown vehicle kind: ${String(kind)}`);
  const base = mode === 'driver-seat' ? SEAT_ANCHORS.driver : SEAT_ANCHORS.passenger;
  // The published interior eye point for the declared kind takes precedence.
  const anchor = vec3(options.anchor ?? INTERIOR_EYE[kind] ?? base, 'seat anchor');
  const yawOffset = finiteNumber(options.yawOffset ?? 0, 'yaw offset', -1e4, 1e4);
  return Object.freeze({mode,
    snapshot: () => Object.freeze({anchor, vehicleKind: kind, yawOffset}),
    evaluate(context = {}) {
      const body = vehiclePose(context.pose ?? context, `${mode} pose`);
      const position = poseTransform(body, anchor);
      const forward = forwardFromYawPitch(body.yaw + yawOffset, body.pitch);
      return poseResult({position, target: vecAdd(position, forward),
        projection: perspectiveProjection(options.projection)});
    }});
}

function createChaseRig(options = {}) {
  const distance = finiteNumber(options.distance ?? 6.4, 'distance', 1.2, 100);
  const height = finiteNumber(options.height ?? 2.2, 'height', 0, 50);
  const state = {position: vec3(options.initialPosition ?? [0, height, -distance], 'chase position')};
  const responsiveness = finiteNumber(options.responsiveness ?? 6, 'responsiveness', 0.1, 100);
  return Object.freeze({mode: 'chase',
    snapshot: () => Object.freeze({position: vec3(state.position)}),
    desired(context = {}) {
      const body = vehiclePose(context.pose, 'chase pose');
      const forward = forwardFromYawPitch(body.yaw, 0);
      return vecAdd(vecAdd(body.position, vecScale(forward, -distance)), [0, height, 0]);
    },
    // Exponential smoothing with the caller's dtMs — deterministic, no hidden clock.
    update(context = {}, dtMs) {
      const step = finiteNumber(dtMs, 'dtMs', 0, 1000) / 1000;
      const desired = this.desired(context);
      const k = 1 - Math.exp(-responsiveness * step);
      state.position = vecLerp(state.position, desired, clamp(k, 0, 1));
      return this.snapshot();
    },
    evaluate(context = {}) {
      const body = vehiclePose(context.pose, 'chase pose');
      const target = vecAdd(body.position, [0, 0.8, 0]);
      return poseResult({position: state.position, target,
        projection: perspectiveProjection(options.projection)});
    }});
}

function createBirdsEyeRig(options = {}) {
  const altitude = finiteNumber(options.altitude ?? 30, 'altitude', 5, 500);
  return Object.freeze({mode: "bird's-eye",
    snapshot: () => Object.freeze({altitude}),
    evaluate(context = {}) {
      const center = vec3(context.center ?? [0, 0, 0], 'birdseye center');
      const position = vecAdd(center, [0, altitude, 1e-6]);
      return poseResult({position, target: center, up: [0, 0, -1],
        projection: options.orthographic ? orthographicProjection(options.orthographic) : perspectiveProjection(options.projection)});
    }});
}

function createFollowRig(options = {}) {
  const lagSeconds = finiteNumber(options.lagSeconds ?? 0.35, 'lagSeconds', 0.01, 10);
  const standoff = finiteNumber(options.standoff ?? 4, 'standoff', 0.5, 100);
  const state = {position: vec3(options.initialPosition ?? [0, 1.6, -standoff], 'follow position')};
  return Object.freeze({mode: 'follow',
    snapshot: () => Object.freeze({position: vec3(state.position)}),
    desired(context = {}) {
      const body = vehiclePose(context.pose, 'follow pose');
      const forward = forwardFromYawPitch(body.yaw, 0);
      return vecAdd(body.position, vecScale(forward, -standoff));
    },
    // First-order lag: state approaches the desired point exponentially.
    update(context = {}, dtMs) {
      const step = finiteNumber(dtMs, 'dtMs', 0, 1000) / 1000;
      const alpha = clamp(step / lagSeconds, 0, 1);
      state.position = vecLerp(state.position, this.desired(context), alpha);
      return this.snapshot();
    },
    evaluate(context = {}) {
      const body = vehiclePose(context.pose, 'follow pose');
      return poseResult({position: state.position, target: body.position,
        projection: perspectiveProjection(options.projection)});
    }});
}

function createVehicleMountedRig(options = {}) {
  const anchor = vec3(options.anchor ?? [0, 2.4, 0], 'mount anchor');
  const yawOffset = finiteNumber(options.yawOffset ?? 0, 'yaw offset', -1e4, 1e4);
  const pitchOffset = finiteNumber(options.pitchOffset ?? 0, 'pitch offset', -Math.PI / 2, Math.PI / 2);
  return Object.freeze({mode: 'vehicle-mounted',
    snapshot: () => Object.freeze({anchor, yawOffset, pitchOffset}),
    evaluate(context = {}) {
      const body = vehiclePose(context.pose, 'vehicle-mounted pose');
      const position = poseTransform(body, anchor);
      const forward = forwardFromYawPitch(body.yaw + yawOffset, clamp(body.pitch + pitchOffset, -Math.PI / 2 + 1e-4, Math.PI / 2 - 1e-4));
      return poseResult({position, target: vecAdd(position, forward),
        projection: perspectiveProjection(options.projection)});
    }});
}

function createSensorMountedRig(options = {}) {
  const sensorId = typeof options.sensorId === 'string' && options.sensorId ? options.sensorId : null;
  if (options.sensorId !== undefined && !sensorId) fail('Sensor-mounted rig needs a sensor id');
  return Object.freeze({mode: 'sensor-mounted', sensorId,
    snapshot: () => Object.freeze({sensorId}),
    // Context must declare the sensor anchors of the vehicle.
    evaluate(context = {}) {
      const body = vehiclePose(context.pose, 'sensor-mounted pose');
      const anchors = sensorAnchors(context.sensorAnchors);
      const sensor = sensorId ? anchors.get(sensorId) : [...anchors.values()][0];
      if (!sensor) fail(`Unknown sensor anchor: ${String(sensorId)}`);
      const position = poseTransform(body, sensor.position);
      const forward = forwardFromYawPitch(sensor.yaw, sensor.pitch);
      const result = poseResult({position, target: vecAdd(position, forward),
        projection: perspectiveProjection(options.projection)});
      return Object.freeze({...result, sensorId: sensor.id,
        fovHorizontalRad: finiteNumber(sensor.fovHorizontalRad ?? Math.PI / 3, 'sensor fov')});
    }});
}

const ORTHO_AXIS_VIEWS = Object.freeze({
  front: {position: [0, 1.2, -8], target: [0, 1.2, 0], up: [0, 1, 0]},
  side: {position: [8, 1.2, 0], target: [0, 1.2, 0], up: [0, 1, 0]},
  rear: {position: [0, 1.2, 8], target: [0, 1.2, 0], up: [0, 1, 0]},
  top: {position: [0, 8, 1e-6], target: [0, 0, 0], up: [0, 0, -1]}});

function createOrthoEngineeringRig(options = {}) {
  const axis = Object.hasOwn(ORTHO_AXIS_VIEWS, options.axis ?? '') ? options.axis : 'front';
  const width = finiteNumber(options.width ?? 6, 'width', 0.1, 1000);
  const height = finiteNumber(options.height ?? 4, 'height', 0.1, 1000);
  return Object.freeze({mode: 'orthographic-engineering',
    snapshot: () => Object.freeze({axis, width, height}),
    evaluate(context = {}) {
      const view = ORTHO_AXIS_VIEWS[axis];
      const focus = vec3(context.focus ?? view.target, 'ortho focus');
      const position = vecAdd(focus, vecSub(view.position, view.target));
      return poseResult({position, target: focus, up: view.up,
        projection: orthographicProjection({width, height,
          near: finiteNumber(options.near ?? 0.1, 'near', 1e-4, 1e6),
          far: finiteNumber(options.far ?? 100, 'far', 0.1, 1e7)})});
    }});
}

// ---------------------------------------------------------------------------
// §8 camera animation
// ---------------------------------------------------------------------------

// Keyframes: [{tMs, position, target, fovDegrees?}] with strictly increasing
// times. evaluate(tMs) interpolates deterministically (smoothstep or linear)
// and clamps outside the track — no hidden clock.
export function createCameraAnimator(options = {}) {
  const keyframes = options.keyframes;
  if (!Array.isArray(keyframes) || keyframes.length < 2) fail('Camera animation needs at least two keyframes');
  const easing = options.easing ?? 'smooth';
  if (!['smooth', 'linear'].includes(easing)) fail(`Unknown easing: ${String(easing)}`);
  let lastT = -Infinity;
  const track = Object.freeze(keyframes.map((k, i) => {
    const tMs = finiteNumber(k.tMs, `keyframe ${i} time`, 0, 1e9);
    if (tMs <= lastT) fail(`Keyframe times must strictly increase (keyframe ${i})`);
    lastT = tMs;
    return {tMs, position: vec3(k.position, `keyframe ${i} position`),
      target: vec3(k.target, `keyframe ${i} target`),
      fovDegrees: k.fovDegrees === undefined ? null : finiteNumber(k.fovDegrees, `fov of keyframe ${i}`, 1, 170)};
  }));
  const ease = easing === 'smooth' ? smoothstep : (t => t);
  function evaluate(tMs) {
    // A synthetic clock may start before the track origin; evaluate clamps.
    finiteNumber(tMs, 'time', -1e9, 1e9);
    if (tMs <= track[0].tMs) return frameAt(track[0], track[0], 0);
    const last = track[track.length - 1];
    if (tMs >= last.tMs) return frameAt(last, last, 0);
    let i = 0;
    while (track[i + 1].tMs < tMs) i++;
    const a = track[i], b = track[i + 1];
    return frameAt(a, b, ease((tMs - a.tMs) / (b.tMs - a.tMs)));
  }
  function frameAt(a, b, t) {
    const position = vecLerp(a.position, b.position, t);
    const target = vecLerp(a.target, b.target, t);
    const fov = a.fovDegrees === null || b.fovDegrees === null
      ? (a.fovDegrees ?? b.fovDegrees ?? 60)
      : a.fovDegrees + (b.fovDegrees - a.fovDegrees) * t;
    return Object.freeze({t: (b.tMs === a.tMs ? a.tMs : a.tMs + (b.tMs - a.tMs) * t),
      position, target, fovDegrees: fov});
  }
  return Object.freeze({easing: easing, keyframes: track, evaluate,
    durationMs: track[track.length - 1].tMs - track[0].tMs});
}

// ---------------------------------------------------------------------------
// §8 cinematic camera paths
// ---------------------------------------------------------------------------

// Catmull-Rom path through waypoints with an arc-length lookup table.
// Deterministic: poseAtDistance and poseAtTime are pure functions of the path.
export function createCinematicPath(options = {}) {
  const waypoints = options.waypoints;
  if (!Array.isArray(waypoints) || waypoints.length < 2) fail('A cinematic path needs at least two waypoints');
  const points = Object.freeze(waypoints.map((w, i) => {
    if (!w || typeof w !== 'object') fail(`Waypoint ${i} is malformed`);
    return {position: vec3(w.position, `waypoint ${i} position`),
      target: w.target === undefined ? null : vec3(w.target, `target of waypoint ${i}`)};
  }));
  const samplesPerSegment = Math.round(finiteNumber(options.samplesPerSegment ?? 32, 'samplesPerSegment', 4, 256));
  // Control point sequence with duplicated endpoints (standard Catmull-Rom).
  const controls = [points[0].position, ...points.map(p => p.position), points[points.length - 1].position];
  const lut = []; // {distance, segment, t}
  let distance = 0;
  let previous = points[0].position;
  lut.push({distance: 0, segment: 0, t: 0});
  for (let seg = 0; seg < points.length - 1; seg++) {
    for (let s = 1; s <= samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      const p = catmullRom(controls[seg], controls[seg + 1], controls[seg + 2], controls[seg + 3], t);
      distance += vecDistanceLocal(p, previous);
      previous = p;
      lut.push({distance, segment: seg, t});
    }
  }
  const totalLength = distance;
  if (totalLength <= 0) fail('Cinematic path has zero length');
  function positionAtDistance(s) {
    finiteNumber(s, 'distance', 0, totalLength);
    // Binary search the LUT.
    let lo = 0, hi = lut.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (lut[mid].distance <= s) lo = mid; else hi = mid;
    }
    const a = lut[lo], b = lut[hi];
    const span = b.distance - a.distance;
    const localT = span > 0 ? (s - a.distance) / span : 0;
    const t = clamp(a.t + (b.t - a.t) * localT, 0, 1);
    return catmullRom(controls[a.segment], controls[a.segment + 1], controls[a.segment + 2], controls[a.segment + 3], t);
  }
  // Look slightly ahead along the path so the camera leads its motion. The
  // tangent is a central difference, which stays defined at the path ends.
  function lookAheadTarget(position, s) {
    const ahead = positionAtDistance(clamp(s + 0.5, 0, totalLength));
    const behind = positionAtDistance(clamp(s - 0.5, 0, totalLength));
    let dir = vecSub(ahead, behind);
    if (vecLength(dir) < 1e-9) dir = vecSub(ahead, position);
    if (vecLength(dir) < 1e-9) dir = vecSub(position, behind);
    if (vecLength(dir) < 1e-9) fail('Cinematic path tangent is degenerate');
    return vecAdd(position, vecNormalize(dir));
  }
  return Object.freeze({waypoints: points, totalLengthMeters: totalLength,
    knotDistances: Object.freeze(lut.filter((_, i) => i % samplesPerSegment === 0).map(e => e.distance)),
    poseAtDistance(s) {
      const position = positionAtDistance(s);
      const target = points.length === 2
        ? vecLerp(points[0].target ?? [0, 0.7, 0], points[1].target ?? [0, 0.7, 0], clamp(s / totalLength, 0, 1))
        : lookAheadTarget(position, s);
      return poseResult({position, target, projection: perspectiveProjection(options.projection)});
    },
    poseAtTime(tMs, travel = {}) {
      const time = finiteNumber(tMs, 'time', 0, 1e9);
      const speed = finiteNumber(travel.speedMps ?? 1, 'speedMps', 1e-4, 100);
      return this.poseAtDistance(clamp(speed * time / 1000, 0, totalLength));
    }});
}

// ---------------------------------------------------------------------------
// §8 cinematic sequence state machine
// ---------------------------------------------------------------------------

export const SEQUENCE_STATES = Object.freeze(['idle', 'playing', 'paused', 'complete']);

// Shots: [{id, durationMs, path?|animator?}]. Every shot must reference a
// deterministic camera source. tick(nowMs) advances on the caller's clock.
export function createCinematicSequence(options = {}) {
  const shots = options.shots;
  if (!Array.isArray(shots) || shots.length === 0) fail('A cinematic sequence needs at least one shot');
  const loop = options.loop === true;
  const normalized = shots.map((s, i) => {
    if (!s || typeof s.id !== 'string' || !s.id) fail(`Shot ${i} needs an id`);
    const durationMs = finiteNumber(s.durationMs, `duration of shot ${s.id}`, 1, 1e7);
    if (!s.path && !s.animator) fail(`Shot ${s.id} needs a path or an animator`);
    return {id: s.id, durationMs, path: s.path ?? null, animator: s.animator ?? null};
  });
  const totalMs = normalized.reduce((acc, s) => acc + s.durationMs, 0);
  let state = 'idle';
  let elapsedMs = 0; // time within the current shot
  let shotIndex = 0;
  let startedAt = null;
  function poseAtShotLocal(shot, localMs) {
    if (shot.path) return shot.path.poseAtTime(localMs);
    return shot.animator.evaluate(localMs);
  }
  return Object.freeze({
    snapshot: () => Object.freeze({state, shotId: normalized[shotIndex]?.id ?? null,
      elapsedMs, shotIndex, totalMs}),
    play(nowMs) {
      finiteNumber(nowMs, 'clock', 0, 1e12);
      if (state === 'complete') { elapsedMs = 0; shotIndex = 0; }
      state = 'playing';
      startedAt = nowMs;
      return this.snapshot();
    },
    pause(nowMs) {
      finiteNumber(nowMs, 'clock', 0, 1e12);
      if (state !== 'playing') fail(`Cannot pause from ${state}`);
      state = 'paused';
      return this.snapshot();
    },
    resume(nowMs) {
      finiteNumber(nowMs, 'clock', 0, 1e12);
      if (state !== 'paused') fail(`Cannot resume from ${state}`);
      state = 'playing';
      startedAt = nowMs;
      return this.snapshot();
    },
    stop() {
      state = 'idle'; elapsedMs = 0; shotIndex = 0; startedAt = null;
      return this.snapshot();
    },
    // Advance to the given synthetic clock instant and report the active shot.
    tick(nowMs) {
      finiteNumber(nowMs, 'clock', 0, 1e12);
      if (state !== 'playing') return Object.freeze({...this.snapshot(), pose: null});
      const delta = nowMs - startedAt;
      startedAt = nowMs;
      elapsedMs += delta;
      while (elapsedMs >= normalized[shotIndex].durationMs) {
        elapsedMs -= normalized[shotIndex].durationMs;
        shotIndex++;
        if (shotIndex >= normalized.length) {
          if (loop) { shotIndex = 0; }
          else { shotIndex = normalized.length - 1; elapsedMs = normalized[shotIndex].durationMs; state = 'complete'; break; }
        }
      }
      const shot = normalized[shotIndex];
      const pose = poseAtShotLocal(shot, Math.min(elapsedMs, shot.durationMs));
      return Object.freeze({...this.snapshot(), pose});
    }});
}

// ---------------------------------------------------------------------------
// §8 camera bookmarks and reproducible persistence
// ---------------------------------------------------------------------------

export const CAMERA_STATE_SCHEMA = 'studio.camera-state/1';

// Deterministic serialization: canonical key order, fixed precision, checksum.
// Two saves of equal camera state always produce byte-identical output.
export function serializeCameraState(state) {
  if (!state || typeof state !== 'object') fail('Camera state is required');
  const position = vec3(state.position, 'state position');
  const target = vec3(state.target, 'state target');
  const up = vec3(state.up ?? [0, 1, 0], 'state up');
  const projection = state.projection;
  if (!projection || !['perspective', 'orthographic'].includes(projection.type)) {
    fail('Camera state needs a perspective or orthographic projection');
  }
  const params = projection.type === 'perspective'
    ? {fovRadians: finiteNumber(projection.fovRadians ?? Math.PI / 3, 'fovRadians', 1e-4, Math.PI - 1e-4),
       aspect: finiteNumber(projection.aspect ?? 16 / 9, 'aspect', 1e-4, 1e4),
       near: finiteNumber(projection.near ?? 0.1, 'near', 1e-4, 1e6),
       far: finiteNumber(projection.far ?? 500, 'far', 0.1, 1e7)}
    : {width: finiteNumber(projection.width ?? 10, 'width', 1e-4, 1e6),
       height: finiteNumber(projection.height ?? 6, 'height', 1e-4, 1e6),
       near: finiteNumber(projection.near ?? 0.1, 'near', 1e-4, 1e6),
       far: finiteNumber(projection.far ?? 500, 'far', 0.1, 1e7)};
  const canonical = {schema: CAMERA_STATE_SCHEMA,
    position: position.map(round6), target: target.map(round6), up: up.map(round6),
    projection: {type: projection.type, ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, round6(v)]))}};
  const checksum = fnv1aHex(canonicalJSON(canonical));
  return JSON.stringify({...canonical, checksum});
}

function round6(n) { return Math.round(n * 1e6) / 1e6; }

function canonicalJSON(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalJSON).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + sortedMemberNames(value).map(k => JSON.stringify(k) + ':' + canonicalJSON(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

export function deserializeCameraState(text) {
  if (typeof text !== 'string') fail('Camera state must be serialized text');
  let parsed;
  try { parsed = JSON.parse(text); } catch { fail('Camera state is not valid JSON'); }
  if (!parsed || parsed.schema !== CAMERA_STATE_SCHEMA) fail(`Unsupported camera state schema: ${String(parsed?.schema)}`);
  const {checksum, ...body} = parsed;
  if (typeof checksum !== 'string' || checksum !== fnv1aHex(canonicalJSON(body))) {
    fail('Camera state checksum mismatch: the persisted state was altered');
  }
  const state = Object.freeze({position: vec3(body.position, 'position'),
    target: vec3(body.target, 'target'), up: vec3(body.up, 'up'),
    projection: Object.freeze({type: body.projection.type,
      ...Object.fromEntries(Object.entries(body.projection).filter(([k]) => k !== 'type'))})});
  return state;
}

export function createBookmarkStore() {
  const entries = new Map();
  return Object.freeze({
    save(name, state) {
      if (typeof name !== 'string' || !name.trim()) fail('Bookmark name is required');
      const serialized = serializeCameraState(state);
      deserializeCameraState(serialized); // round-trip proof before storing
      entries.set(name, serialized);
      return Object.freeze({name, bytes: serialized.length});
    },
    restore(name) {
      if (!entries.has(name)) fail(`Unknown bookmark: ${String(name)}`);
      return deserializeCameraState(entries.get(name));
    },
    remove(name) {
      if (!entries.has(name)) fail(`Unknown bookmark: ${String(name)}`);
      entries.delete(name);
      return entries.size;
    },
    list: () => Object.freeze([...entries.keys()].sort()),
    size: () => entries.size});
}

// ---------------------------------------------------------------------------
// §8 synchronized viewports and split-screen layouts
// ---------------------------------------------------------------------------

export const VIEWPORT_SYNC_MODES = Object.freeze(['mirror', 'independent']);

// A viewport group shares one monotonic frame counter. In 'mirror' mode the
// driver viewport's pose is broadcast to every other viewport each tick; in
// 'independent' mode each viewport evaluates its own rig.
export function createViewportGroup(options = {}) {
  const viewports = options.viewports;
  if (!Array.isArray(viewports) || viewports.length === 0) fail('A viewport group needs at least one viewport');
  const syncMode = options.syncMode ?? 'mirror';
  if (!VIEWPORT_SYNC_MODES.includes(syncMode)) fail(`Unknown sync mode: ${String(syncMode)}`);
  const ids = new Set();
  const rigs = viewports.map((v, i) => {
    if (!v || typeof v.id !== 'string' || !v.id) fail(`Viewport ${i} needs an id`);
    if (ids.has(v.id)) fail(`Duplicate viewport id: ${v.id}`);
    ids.add(v.id);
    if (!v.rig) fail(`Viewport ${v.id} needs a camera rig`);
    return {id: v.id, rig: v.rig};
  });
  let frameId = 0;
  let mirroredPose = null;
  return Object.freeze({
    syncMode,
    viewportIds: Object.freeze(rigs.map(r => r.id)),
    snapshot: () => Object.freeze({frameId, syncMode, viewports: rigs.map(r => r.id)}),
    tick(nowMs, context = {}, driverId) {
      finiteNumber(nowMs, 'clock', 0, 1e12);
      if (driverId !== undefined && !ids.has(driverId)) fail(`Unknown driver viewport: ${String(driverId)}`);
      frameId++;
      const poses = new Map();
      for (const viewport of rigs) {
        if (syncMode === 'mirror' && viewport.id !== (driverId ?? rigs[0].id) && mirroredPose) {
          poses.set(viewport.id, mirroredPose);
        } else {
          const pose = viewport.rig.evaluate(context);
          poses.set(viewport.id, pose);
          if (viewport.id === (driverId ?? rigs[0].id)) mirroredPose = pose;
        }
      }
      return Object.freeze({frameId, poses: Object.freeze(Object.fromEntries(poses))});
    }});
}

// Split-screen layout: normalized rectangles over a [0,1]x[0,1] canvas.
// The layout is computed, never hand-drawn: areas sum to exactly 1 and no two
// rectangles overlap (pinned in tests).
export function computeSplitLayout(options = {}) {
  const panes = options.panes ?? 2;
  if (![1, 2, 4].includes(panes)) fail(`Unsupported pane count: ${String(panes)}`);
  const orientation = options.orientation ?? 'horizontal';
  if (!['horizontal', 'vertical'].includes(orientation)) fail(`Unknown split orientation: ${orientation}`);
  const rects = [];
  if (panes === 1) {
    rects.push({id: 'pane-0', x: 0, y: 0, width: 1, height: 1});
  } else if (panes === 2) {
    if (orientation === 'horizontal') {
      rects.push({id: 'pane-0', x: 0, y: 0, width: 0.5, height: 1});
      rects.push({id: 'pane-1', x: 0.5, y: 0, width: 0.5, height: 1});
    } else {
      rects.push({id: 'pane-0', x: 0, y: 0, width: 1, height: 0.5});
      rects.push({id: 'pane-1', x: 0, y: 0.5, width: 1, height: 0.5});
    }
  } else {
    for (let i = 0; i < 4; i++) {
      rects.push({id: `pane-${i}`, x: (i % 2) * 0.5, y: Math.floor(i / 2) * 0.5, width: 0.5, height: 0.5});
    }
  }
  return Object.freeze(rects.map(r => Object.freeze(r)));
}

// ---------------------------------------------------------------------------
// §8 capture sessions: screenshot, video, frame sequence
// ---------------------------------------------------------------------------

export const CAPTURE_MODES = Object.freeze(['screenshot', 'video', 'frame-sequence']);

// A capture session schedules deterministic frame descriptors on the caller's
// synthetic clock. It computes indices, timestamps, filenames and camera-state
// checksums — never pixels. Pixel encoding happens only in the browser runtime
// (canvas capture); an encoded video file requires the browser MediaRecorder
// pipeline, which is outside the admitted dependency set and is reported as
// PARTIAL, never as operational encoded video.
export function createCaptureSession(options = {}) {
  const mode = options.mode ?? 'frame-sequence';
  if (!CAPTURE_MODES.includes(mode)) fail(`Unknown capture mode: ${String(mode)}`);
  const width = Math.round(finiteNumber(options.width ?? 1920, 'width', 64, 8192));
  const height = Math.round(finiteNumber(options.height ?? 1080, 'height', 64, 8192));
  const fps = finiteNumber(options.fps ?? 30, 'fps', 1, 120);
  const maxFrames = Math.round(finiteNumber(options.maxFrames ?? 3600, 'maxFrames', 1, 100000));
  if (mode === 'screenshot' && maxFrames < 1) fail('Screenshot capture needs at least one frame');
  let state = 'idle';
  let frames = [];
  let startedAt = null;
  const frameIntervalMs = 1000 / fps;
  return Object.freeze({
    mode, width, height, fps,
    snapshot: () => Object.freeze({state, frameCount: frames.length, mode, width, height, fps}),
    start(nowMs) {
      finiteNumber(nowMs, 'clock', 0, 1e12);
      if (state !== 'idle') fail(`Cannot start capture from ${state}`);
      state = 'recording';
      startedAt = nowMs;
      frames = [];
      return this.snapshot();
    },
    // Request a frame at the caller's clock instant; returns the deterministic
    // descriptor or null when the slot is already filled or the cap is reached.
    requestFrame(nowMs, cameraState) {
      finiteNumber(nowMs, 'clock', 0, 1e12);
      if (state !== 'recording') fail(`Cannot capture frames while ${state}`);
      if (mode === 'screenshot' && frames.length >= 1) return null;
      if (frames.length >= maxFrames) return null;
      const elapsed = nowMs - startedAt;
      if (elapsed < frames.length * frameIntervalMs - 1e-9) return null; // too early for this slot
      const index = frames.length;
      const stateText = typeof cameraState === 'string' ? cameraState
        : cameraState ? canonicalJSON(cameraState) : null;
      const descriptor = Object.freeze({index, tMs: round6(elapsed),
        filename: mode === 'screenshot' ? 'screenshot.png' : `frame-${String(index + 1).padStart(6, '0')}.png`,
        width, height, fps,
        cameraStateChecksum: stateText ? fnv1aHex(canonicalJSON(JSON.parse(stateText))) : null});
      frames.push(descriptor);
      return descriptor;
    },
    stop(nowMs) {
      finiteNumber(nowMs, 'clock', 0, 1e12);
      if (state !== 'recording') fail(`Cannot stop capture while ${state}`);
      state = 'complete';
      const manifest = Object.freeze({mode, width, height, fps, frames: Object.freeze(frames.slice()),
        frameCount: frames.length,
        durationMs: frames.length > 1 ? frames[frames.length - 1].tMs : 0,
        manifestChecksum: fnv1aHex(canonicalJSON({mode, width, height, fps,
          frames: frames.map(f => [f.index, f.tMs, f.filename, f.cameraStateChecksum])})),
        encodingNote: mode === 'video'
          ? 'Frame-sequence manifest only: no video encoder is part of the admitted dependency set; '
            + 'encoded output requires the browser MediaRecorder pipeline and is not claimed here.'
          : mode === 'screenshot'
            ? 'Frame descriptor only: pixel encoding happens in the browser runtime canvas capture.'
            : 'Deterministic PNG frame sequence manifest; encoding is a browser/tooling step.'});
      return manifest;
    }});
}