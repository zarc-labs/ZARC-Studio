// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Acceptance tests for the bounded binary scene serialization (mission §46).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { encodeSceneBinary, decodeSceneBinary, SCENE_BINARY_LIMITS, SCENE_BINARY_MAGIC } from '../lab/de-scene-binary.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function cube(name = 'cube') {
 const corners = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
 const quads = [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]];
 const indices = [];
 for (const [a,b,c,d] of quads) indices.push(a,b,c,a,c,d);
 return { name, positions: corners.flat(), indices, normals: [0,0,-1, 0,0,-1, 0,0,-1, 0,0,-1, 0,0,1, 0,0,1, 0,0,1, 0,0,1], uvs: [0,0, 1,0, 1,1, 0,1, 0,0, 1,0, 1,1, 0,1] };
}

test('a scene round-trips through the binary format exactly', () => {
 const scene = { name: 'reference', meshes: [cube('box'), { name: 'point', positions: [0.5, -0.25, 1], indices: [0, 0, 0] }] };
 const bytes = encodeSceneBinary(scene);
 assert.ok(bytes instanceof Uint8Array);
 const back = decodeSceneBinary(bytes);
 assert.equal(back.name, 'reference');
 assert.equal(back.meshes.length, 2);
 assert.deepEqual(back.meshes[0], { name: 'box', positions: cube().positions, indices: cube().indices, normals: cube().normals, uvs: cube().uvs });
 assert.deepEqual(back.meshes[1], { name: 'point', positions: [0.5, -0.25, 1], indices: [0, 0, 0], normals: null, uvs: null });
});

test('the binary form is smaller than JSON for float-heavy geometry', () => {
 // 500 vertices of exactly-Float32-representable values: JSON must print each
 // float32 value at full precision (~20 characters) while the binary body
 // pays 4 bytes per float.
 const positions = [], indices = [];
 for (let i = 0; i < 500; i++) {
  positions.push(Math.fround(i * 0.37), Math.fround(-i * 0.11), Math.fround(i * 0.53));
  if (i + 2 < 500) indices.push(i, i + 1, i + 2);
 }
 const scene = { name: 'floats', meshes: [{ name: 'cloud', positions, indices }] };
 const bytes = encodeSceneBinary(scene);
 const json = JSON.stringify(scene);
 assert.ok(bytes.length < json.length / 2, 'binary beats JSON on size for float-heavy scenes: ' + bytes.length + ' vs ' + json.length);
 const back = decodeSceneBinary(bytes);
 assert.deepEqual(back.meshes[0].positions, positions);
 assert.deepEqual(back.meshes[0].indices, indices);
});

test('encoding is deterministic: the same scene always yields the same bytes', () => {
 const scene = { name: 'det', meshes: [cube()] };
 const a = encodeSceneBinary(scene);
 const b = encodeSceneBinary(scene);
 assert.equal(digest(a), digest(b));
});

test('decoding refuses drifted, truncated or tampered documents', () => {
 const good = encodeSceneBinary({ name: 'ref', meshes: [cube()] });
 const badMagic = Uint8Array.from(good); badMagic[0] ^= 0xff;
 assert.throws(() => decodeSceneBinary(badMagic), /ZSBN magic/);
 const wrongVersion = Uint8Array.from(good); new DataView(wrongVersion.buffer).setUint16(4, 2, true);
 assert.throws(() => decodeSceneBinary(wrongVersion), /Unsupported scene binary version/);
 assert.throws(() => decodeSceneBinary(good.subarray(0, good.byteLength - 4)), /truncated against the declared geometry/);
 const trailing = new Uint8Array(good.byteLength + 1); trailing.set(good, 0); trailing[trailing.byteLength - 1] = 0;
 assert.throws(() => decodeSceneBinary(trailing), /Trailing bytes/);
 const countMismatch = Uint8Array.from(good); new DataView(countMismatch.buffer).setUint32(6, 2, true);
 assert.throws(() => decodeSceneBinary(countMismatch), /mesh inventory does not match/);
 assert.throws(() => decodeSceneBinary(new Uint8Array(10)), /at least the 14-byte header/);
});

test('the encoder refuses non-Float32 geometry and budget violations', () => {
 // 0.1 is not exactly Float32-representable: refuse rather than truncate.
 assert.throws(() => encodeSceneBinary({ name: 'x', meshes: [{ name: 'm', positions: [0.1, 0, 0], indices: [0, 0, 0] }] }), /not exactly Float32-representable/);
 assert.throws(() => encodeSceneBinary({ name: 'x', meshes: [{ name: 'm', positions: [NaN, 0, 0], indices: [0, 0, 0] }] }), /Nonfinite position/);
 assert.throws(() => encodeSceneBinary({ name: 'x', meshes: [{ name: 'm', positions: [0, 0, 0], indices: [1, 0, 0] }] }), /Index out of range/);
 assert.throws(() => encodeSceneBinary({ name: '', meshes: [cube()] }), /Invalid scene or mesh name/);
 assert.throws(() => encodeSceneBinary({ name: 'x', meshes: [] }), /Mesh budget/);
 const many = Array.from({ length: SCENE_BINARY_LIMITS.meshes + 1 }, (_, i) => cube('m' + i));
 assert.throws(() => encodeSceneBinary({ name: 'x', meshes: many }), /Mesh budget/);
 const huge = { name: 'x', meshes: [{ name: 'm', positions: new Array((SCENE_BINARY_LIMITS.vertices + 1) * 3).fill(0), indices: [0, 0, 0] }] };
 assert.throws(() => encodeSceneBinary(huge), /vertex budget/);
});