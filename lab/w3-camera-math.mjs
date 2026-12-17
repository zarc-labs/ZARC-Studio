// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W3-VIZ-CAM (mission §7/§8): the shared deterministic 3D math kernel behind the
// engineering-visualization views and the camera/cinematic systems. Pure functions
// only: no DOM, no engine, no clock. Every entry point validates its inputs and
// throws an honest error instead of propagating NaN, so downstream geometry claims
// are always computed from finite, bounded data.
//
// Matrix convention: 4x4 matrices are flat 16-element arrays stored COLUMN-MAJOR
// (element row r, column c lives at index 4*c + r) and multiply column vectors:
//   out[r] = sum_c M[4*c + r] * v[c].
// This matches the glMatrix / OpenGL right-handed convention, which the numeric
// tests pin against hand-computed values and, in the NullEngine suite, against the
// installed Babylon.js projection helpers.

const fail = (message) => { throw new Error(message); };

export const TAU = Math.PI * 2;

export function finiteNumber(value, name, min = -Infinity, max = Infinity) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    fail(`Invalid ${name}: ${String(value)}`);
  }
  return value;
}

export function vec3(value, name = 'vector', min = -Infinity, max = Infinity) {
  if (!Array.isArray(value) || value.length !== 3) fail(`Invalid ${name}: expected [x, y, z]`);
  return Object.freeze(value.map((n, i) => finiteNumber(n, `${name}[${i}]`, min, max)));
}

export function vecAdd(a, b) { a = vec3(a); b = vec3(b); return Object.freeze([a[0] + b[0], a[1] + b[1], a[2] + b[2]]); }
export function vecSub(a, b) { a = vec3(a); b = vec3(b); return Object.freeze([a[0] - b[0], a[1] - b[1], a[2] - b[2]]); }
export function vecScale(a, s) { a = vec3(a); finiteNumber(s, 'scale'); return Object.freeze([a[0] * s, a[1] * s, a[2] * s]); }
export function vecDot(a, b) { a = vec3(a); b = vec3(b); return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function vecCross(a, b) {
  a = vec3(a); b = vec3(b);
  return Object.freeze([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
}
export function vecLength(a) { a = vec3(a); return Math.hypot(a[0], a[1], a[2]); }
export function vecDistance(a, b) { return vecLength(vecSub(a, b)); }

export function vecNormalize(a, name = 'vector') {
  a = vec3(a);
  const len = vecLength(a);
  if (len < 1e-9) fail(`Cannot normalize degenerate ${name}`);
  return Object.freeze([a[0] / len, a[1] / len, a[2] / len]);
}

export function vecLerp(a, b, t) {
  a = vec3(a); b = vec3(b);
  finiteNumber(t, 't', 0, 1);
  return Object.freeze([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
}

export function clamp(value, min, max) {
  finiteNumber(value, 'value');
  return value < min ? min : value > max ? max : value;
}

export function smoothstep(t) {
  finiteNumber(t, 't', 0, 1);
  return t * t * (3 - 2 * t);
}

// Yaw about +Y, pitch about +X, roll about +Z (intrinsic Y-X-Z, radians).
// Returns the 3x3 rotation as a flat row-major array [r00, r01, r02, r10, ...]
// acting on column vectors.
export function yawPitchRollMatrix(yaw, pitch, roll) {
  finiteNumber(yaw, 'yaw', -1e4, 1e4);
  finiteNumber(pitch, 'pitch', -Math.PI / 2, Math.PI / 2);
  finiteNumber(roll, 'roll', -1e4, 1e4);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // R = Ry * Rx * Rz ('+ 0' normalises -0 to +0 for exact deep-equality).
  return Object.freeze([
    cy * cr + sy * sp * sr + 0, -cy * sr + sy * sp * cr + 0, sy * cp + 0,
    cp * sr + 0, cp * cr + 0, -sp + 0,
    -sy * cr + cy * sp * sr + 0, sy * sr + cy * sp * cr + 0, cy * cp + 0]);
}

// Forward direction (-Z of the body frame) for a yaw/pitch orientation.
export function forwardFromYawPitch(yaw, pitch) {
  const m = yawPitchRollMatrix(yaw, pitch, 0);
  // '+ 0' normalises -0 to +0 so deep-equality assertions stay exact.
  return Object.freeze([-m[2] + 0, -m[5] + 0, -m[8] + 0]);
}

export function matIdentity() {
  return Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

// Column-major matrix multiply: result = a * b (b applied first to column vectors).
export function matMultiply(a, b) {
  if (!Array.isArray(a) || a.length !== 16) fail('Invalid matrix a');
  if (!Array.isArray(b) || b.length !== 16) fail('Invalid matrix b');
  const out = new Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[4 * k + row] * b[4 * col + k];
      out[4 * col + row] = sum;
    }
  }
  return Object.freeze(out);
}

// Right-handed view matrix looking from eye toward target (OpenGL convention).
// A view axis parallel to the declared up vector (straight up/down looks)
// falls back to a documented alternate reference axis instead of failing.
export function lookAtRH(eye, target, up = [0, 1, 0]) {
  eye = vec3(eye, 'eye'); target = vec3(target, 'target'); up = vec3(up, 'up');
  const z = vecNormalize(vecSub(eye, target), 'view axis');
  let x = vecCross(up, z);
  if (vecLength(x) < 1e-9) {
    // The up vector is parallel to the view axis: switch the reference axis.
    const altUp = Math.abs(z[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0];
    x = vecCross(altUp, z);
    if (vecLength(x) < 1e-9) fail('Cannot normalize degenerate view right');
  }
  const xn = vecNormalize(x, 'view right');
  const y = vecCross(z, xn);
  return Object.freeze([
    xn[0], y[0], z[0], 0,
    xn[1], y[1], z[1], 0,
    xn[2], y[2], z[2], 0,
    -vecDot(xn, eye), -vecDot(y, eye), -vecDot(z, eye), 1]);
}

// Right-handed perspective projection (glMatrix convention): fovy in radians,
// aspect = width/height, near/far in the same positive units. Maps the view
// frustum to NDC [-1,1]^3 with w = -z_eye.
export function perspectiveRH(fovy, aspect, near, far) {
  finiteNumber(fovy, 'fov', 1e-4, Math.PI - 1e-4);
  finiteNumber(aspect, 'aspect', 1e-4, 1e4);
  finiteNumber(near, 'near', 1e-4, 1e6);
  finiteNumber(far, 'far', near, 1e7);
  const f = 1 / Math.tan(fovy / 2);
  const m = new Array(16).fill(0);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  m[15] = 0;
  return Object.freeze(m);
}

// Right-handed orthographic projection of a centered box of the given size.
export function orthoRH(width, height, near, far) {
  finiteNumber(width, 'width', 1e-4, 1e6);
  finiteNumber(height, 'height', 1e-4, 1e6);
  finiteNumber(near, 'near', 1e-4, 1e6);
  finiteNumber(far, 'far', near, 1e7);
  const m = new Array(16).fill(0);
  m[0] = 2 / width;
  m[5] = 2 / height;
  m[10] = -2 / (far - near);
  m[14] = -(far + near) / (far - near);
  m[15] = 1;
  return Object.freeze(m);
}

// Transform a point by a column-major matrix; returns NDC [x, y, z, w].
export function transformPoint(m, v) {
  if (!Array.isArray(m) || m.length !== 16) fail('Invalid matrix');
  v = vec3(v, 'point');
  const [x, y, z] = v;
  return Object.freeze([
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
    m[3] * x + m[7] * y + m[11] * z + m[15]]);
}

// Transform a direction (w = 0), e.g. for normals or ray directions.
export function transformDirection(m, v) {
  if (!Array.isArray(m) || m.length !== 16) fail('Invalid matrix');
  v = vec3(v, 'direction');
  const [x, y, z] = v;
  return Object.freeze([
    m[0] * x + m[4] * y + m[8] * z,
    m[1] * x + m[5] * y + m[9] * z,
    m[2] * x + m[6] * y + m[10] * z,
    m[3] * x + m[7] * y + m[11] * z]);
}

// NDC to viewport pixels (top-left origin, y down, like canvas/DOM screens).
export function ndcToScreen(ndc, viewportWidth, viewportHeight) {
  finiteNumber(viewportWidth, 'viewportWidth', 1, 1e5);
  finiteNumber(viewportHeight, 'viewportHeight', 1, 1e5);
  if (!Array.isArray(ndc) || ndc.length !== 4) fail('Invalid NDC point');
  const x = (ndc[0] + 1) / 2 * viewportWidth;
  const y = (1 - ndc[1]) / 2 * viewportHeight;
  return Object.freeze([x, y]);
}

// Catmull-Rom interpolation of one segment (uniform, centripetal-free);
// p1 -> p2 for t in [0, 1] with the outer control points p0, p3.
export function catmullRom(p0, p1, p2, p3, t) {
  finiteNumber(t, 't', 0, 1);
  const out = [];
  for (let i = 0; i < 3; i++) {
    const a = p0[i], b = p1[i], c = p2[i], d = p3[i];
    out.push(0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t));
  }
  return Object.freeze(out);
}

// Deterministic 32-bit FNV-1a hash of a string, rendered as 8 hex characters.
// Used for camera-state checksums; it is an integrity tag, not a cryptographic claim.
export function fnv1aHex(text) {
  if (typeof text !== 'string') fail('Invalid hash input');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i) & 0xff;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}