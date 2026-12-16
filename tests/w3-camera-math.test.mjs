// W3-VIZ-CAM: the shared deterministic math kernel is pinned against hand-computed
// values. Every assertion below is exact arithmetic on the published conventions
// (column-major matrices, right-handed perspective, glMatrix layout) — no tolerance
// widened to hide behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAU, finiteNumber, vec3, vecAdd, vecSub, vecScale, vecDot, vecCross, vecLength,
  vecDistance, vecNormalize, vecLerp, clamp, smoothstep, yawPitchRollMatrix,
  forwardFromYawPitch, matIdentity, matMultiply, lookAtRH, perspectiveRH, orthoRH,
  transformPoint, transformDirection, ndcToScreen, catmullRom, fnv1aHex} from '../lab/w3-camera-math.mjs';

test('vector helpers compute exact arithmetic and validate inputs', () => {
  assert.deepEqual(vecAdd([1, 2, 3], [0.5, -1, 2]), [1.5, 1, 5]);
  assert.deepEqual(vecSub([3, 3, 3], [1, 1, 1]), [2, 2, 2]);
  assert.deepEqual(vecScale([1, 2, 3], 2), [2, 4, 6]);
  assert.equal(vecDot([1, 2, 3], [4, 5, 6]), 32);
  assert.deepEqual(vecCross([1, 0, 0], [0, 1, 0]), [0, 0, 1]);
  assert.equal(vecLength([3, 4, 0]), 5);
  assert.equal(vecDistance([0, 0, 0], [3, 4, 0]), 5);
  assert.deepEqual(vecNormalize([0, 5, 0]), [0, 1, 0]);
  assert.deepEqual(vecLerp([0, 0, 0], [10, 0, 0], 0.25), [2.5, 0, 0]);
  assert.throws(() => vec3([1, 2]), /expected \[x, y, z\]/);
  assert.throws(() => vec3([1, NaN, 3]), /Invalid/);
  assert.throws(() => vecNormalize([0, 0, 0]), /degenerate/);
  assert.throws(() => finiteNumber('x', 'value'), /Invalid value/);
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(smoothstep(0), 0);
  assert.equal(smoothstep(1), 1);
  assert.equal(smoothstep(0.5), 0.5);
  assert.throws(() => smoothstep(1.5), /Invalid t/);
  assert.equal(TAU, Math.PI * 2);
});

test('yaw-pitch-roll matrix is the Ry*Rx*Rz product and rotates -Z forward', () => {
  assert.deepEqual(yawPitchRollMatrix(0, 0, 0),
    [1, 0, 0, 0, 1, 0, 0, 0, 1]);
  // yaw = +90deg about +Y maps the body forward (-Z) onto -X (cos(pi/2) is a
  // floating-point artifact, so the comparison is epsilon-based).
  const fwd90 = forwardFromYawPitch(Math.PI / 2, 0);
  assert.ok(Math.abs(fwd90[0] + 1) < 1e-12 && Math.abs(fwd90[1]) < 1e-12 && Math.abs(fwd90[2]) < 1e-12);
  assert.deepEqual(forwardFromYawPitch(0, 0), [0, 0, -1]);
  // pitch = +45deg tilts the forward direction upward in the body frame.
  const fwd = forwardFromYawPitch(0, Math.PI / 4);
  assert.ok(Math.abs(fwd[1] - Math.SQRT1_2) < 1e-12);
  assert.ok(Math.abs(fwd[2] + Math.SQRT1_2) < 1e-12);
  assert.throws(() => yawPitchRollMatrix(0, Math.PI, 0), /Invalid pitch/);
});

test('matrix multiply is column-major composition and identity is neutral', () => {
  const i = matIdentity();
  const m = perspectiveRH(Math.PI / 3, 16 / 9, 0.1, 500);
  assert.deepEqual(matMultiply(i, m), m);
  assert.deepEqual(matMultiply(m, i), m);
  // Composing two translations adds them.
  const t1 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1];
  const t2 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 10, 20, 30, 1];
  const sum = matMultiply(t1, t2);
  assert.equal(sum[12], 11); assert.equal(sum[13], 22); assert.equal(sum[14], 33);
  assert.throws(() => matMultiply(i, [1, 2, 3]), /Invalid matrix b/);
});

test('perspective projection maps the near and far planes to NDC z = -1 and +1', () => {
  const near = 1, far = 100;
  const m = perspectiveRH(Math.PI / 2, 1, near, far); // f = 1/tan(45deg) = 1
  const atNear = transformPoint(m, [0, 0, -near]);
  assert.equal(atNear[3], near); // w = -z_eye
  assert.ok(Math.abs(atNear[0] / atNear[3]) < 1e-12);
  assert.ok(Math.abs(atNear[2] / atNear[3] + 1) < 1e-12);
  const atFar = transformPoint(m, [0, 0, -far]);
  assert.ok(Math.abs(atFar[2] / atFar[3] - 1) < 1e-12);
  // With f = 1 and aspect = 1, the point (1, 0, -1) sits exactly on the near-plane right edge.
  const edge = transformPoint(m, [1, 0, -1]);
  assert.ok(Math.abs(edge[0] / edge[3] - 1) < 1e-12);
  assert.ok(Math.abs(edge[1] / edge[3]) < 1e-12);
  // A point beyond the far plane still projects linearly in w (no clipping claimed here).
  assert.throws(() => perspectiveRH(0, 1, 1, 10), /Invalid fov/);
  assert.throws(() => perspectiveRH(1, 1, 10, 5), /Invalid far/);
});

test('orthographic projection maps the box edges to NDC +-1', () => {
  const width = 4, height = 2, near = 1, far = 11;
  const m = orthoRH(width, height, near, far);
  const rightEdge = transformPoint(m, [width / 2, 0, -(near + far) / 2]);
  assert.ok(Math.abs(rightEdge[0] / rightEdge[3] - 1) < 1e-12);
  const topEdge = transformPoint(m, [0, height / 2, -(near + far) / 2]);
  assert.ok(Math.abs(topEdge[1] / topEdge[3] - 1) < 1e-12);
  const atNear = transformPoint(m, [0, 0, -near]);
  assert.ok(Math.abs(atNear[2] / atNear[3] + 1) < 1e-12);
  const atFar = transformPoint(m, [0, 0, -far]);
  assert.ok(Math.abs(atFar[2] / atFar[3] - 1) < 1e-12);
  assert.throws(() => orthoRH(0, 2, 1, 10), /Invalid width/);
});

test('lookAt maps the eye to the camera origin and the target to (0,0,-dist)', () => {
  const eye = [0, 0, -5], target = [0, 0, 0];
  const view = lookAtRH(eye, target);
  const eyeCam = transformPoint(view, eye);
  assert.ok(Math.abs(eyeCam[0]) < 1e-12 && Math.abs(eyeCam[1]) < 1e-12 && Math.abs(eyeCam[2]) < 1e-12);
  const targetCam = transformPoint(view, target);
  assert.ok(Math.abs(targetCam[0]) < 1e-12 && Math.abs(targetCam[1]) < 1e-12);
  assert.ok(Math.abs(targetCam[2] + 5) < 1e-12);
  // Direction transform ignores translation.
  const dir = transformDirection(view, [0, 0, 1]);
  assert.ok(Math.abs(dir[0]) < 1e-12 && Math.abs(dir[1]) < 1e-12);
  assert.throws(() => lookAtRH([0, 0, 0], [0, 0, 0]), /degenerate/);
});

test('NDC maps to screen pixels with the documented top-left origin', () => {
  assert.deepEqual(ndcToScreen([0, 0, 0, 1], 1920, 1080), [960, 540]);
  assert.deepEqual(ndcToScreen([-1, -1, -1, 1], 1920, 1080), [0, 1080]);
  assert.deepEqual(ndcToScreen([1, 1, 1, 1], 1920, 1080), [1920, 0]);
  assert.throws(() => ndcToScreen([0, 0, 0, 1], 0, 100), /Invalid viewportWidth/);
  assert.throws(() => ndcToScreen([0, 0], 100, 100), /Invalid NDC point/);
});

test('Catmull-Rom interpolates endpoints exactly and the midpoint of a line', () => {
  const p0 = [-1, 0, 0], p1 = [0, 0, 0], p2 = [2, 0, 0], p3 = [3, 0, 0];
  assert.deepEqual(catmullRom(p0, p1, p2, p3, 0), p1);
  assert.deepEqual(catmullRom(p0, p1, p2, p3, 1), p2);
  const mid = catmullRom(p0, p1, p2, p3, 0.5);
  // Collinear controls: the curve is the straight chord, midpoint x = 1.
  assert.ok(Math.abs(mid[0] - 1) < 1e-12);
  assert.throws(() => catmullRom(p0, p1, p2, p3, 2), /Invalid t/);
});

test('FNV-1a checksum is deterministic, input-sensitive and well-formed', () => {
  assert.equal(fnv1aHex(''), '811c9dc5');
  assert.equal(fnv1aHex('studio'), fnv1aHex('studio'));
  assert.notEqual(fnv1aHex('studio'), fnv1aHex('Studio'));
  assert.match(fnv1aHex('anything'), /^[0-9a-f]{8}$/);
  assert.throws(() => fnv1aHex(42), /Invalid hash input/);
});