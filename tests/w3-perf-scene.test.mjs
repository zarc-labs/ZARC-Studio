/* SPDX-License-Identifier: MIT */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpatialIndex, extractFrustum, cullAabbs, selectLod, instanceBatches, estimateOcclusion, SCENE_LIMITS } from '../lab/w3-perf-scene.mjs';

const BOX = (x, y, z, s = 1) => ({ min: [x, y, z], max: [x + s, y + s, z + s] });
const FRONT = { eye: [0, 0, 0], forward: [0, 0, 1], up: [0, 1, 0], fovYRad: Math.PI / 2, aspect: 1, near: 1, far: 100 };

test('spatial index returns exact intersecting candidates and nothing else', () => {
 const index = createSpatialIndex({ bounds: { min: [0, 0, 0], max: [100, 10, 100] }, cellSize: 10 });
 index.insert('near', BOX(10, 0, 10, 2));
 index.insert('far', BOX(80, 0, 80, 2));
 index.insert('touch', BOX(30, 0, 30, 1));
 assert.deepEqual(index.query(BOX(11, 0, 11, 1)), ['near']);
 assert.deepEqual(index.query(BOX(29, 0, 29, 3)), ['touch']);
 assert.deepEqual(index.query(BOX(0, 0, 0, 100)), ['far', 'near', 'touch']);
 assert.equal(index.count(), 3);
 index.remove('near');
 assert.equal(index.count(), 2);
 assert.throws(() => index.remove('near'), /unknown item/);
});

test('spatial index refuses malformed geometry and duplicates', () => {
 const index = createSpatialIndex({ bounds: { min: [0, 0, 0], max: [10, 10, 10] }, cellSize: 5 });
 assert.throws(() => index.insert('a', { min: [5, 0, 0], max: [1, 0, 0] }), /inverted/);
 assert.throws(() => index.insert('a', { min: [0, 0, 'x'], max: [1, 1, 1] }), /invalid/);
 index.insert('a', BOX(0, 0, 0, 1));
 assert.throws(() => index.insert('a', BOX(2, 0, 2, 1)), /duplicate/);
 assert.throws(() => createSpatialIndex({ bounds: { min: [0, 0, 0], max: [10, 10, 10] }, cellSize: 0 }), /invalid cell size/);
 assert.throws(() => createSpatialIndex({ bounds: { min: [0, 0, 0], max: [100000, 10, 10] }, cellSize: 1 }), /cell budget/);
});

test('frustum keeps in-view boxes and culls behind, left and far geometry', () => {
 const frustum = extractFrustum(FRONT);
 assert.equal(frustum.planes.length, SCENE_LIMITS.maxPlanes);
 const result = cullAabbs([
  { id: 'ahead', bounds: BOX(-0.5, -0.5, 10, 1) },
  { id: 'behind', bounds: BOX(-0.5, -0.5, -5, 1) },
  { id: 'before-near', bounds: { min: [-0.5, -0.5, 0.1], max: [0.5, 0.5, 0.6] } },
  { id: 'beyond-far', bounds: BOX(-0.5, -0.5, 150, 1) },
  { id: 'off-axis', bounds: BOX(60, 0, 50, 1) },
 ], frustum);
 assert.deepEqual(result.visible, ['ahead']);
 assert.deepEqual(result.culled, ['before-near', 'behind', 'beyond-far', 'off-axis']);
});

test('frustum rejects degenerate camera parameters', () => {
 assert.throws(() => extractFrustum({ ...FRONT, forward: [0, 0, 0] }), /degenerate/);
 assert.throws(() => extractFrustum({ ...FRONT, up: [0, 0, 1] }), /degenerate/);
 assert.throws(() => extractFrustum({ ...FRONT, near: 0 }), /invalid near/);
 assert.throws(() => extractFrustum({ ...FRONT, far: 0.5 }), /invalid far/);
 assert.throws(() => extractFrustum({ ...FRONT, aspect: -1 }), /invalid aspect/);
});

test('lod selection picks the finest admitted band and falls back to coarsest', () => {
 const bands = [{ lod: 'high', minScreenHeightPx: 512 }, { lod: 'mid', minScreenHeightPx: 128 }, { lod: 'low', minScreenHeightPx: 0 }];
 assert.equal(selectLod({ projectedHeightPx: 600, bands }), 'high');
 assert.equal(selectLod({ projectedHeightPx: 400, bands }), 'mid');
 assert.equal(selectLod({ projectedHeightPx: 0.5, bands }), 'low');
 assert.equal(selectLod({ projectedHeightPx: 10, bands: [{ lod: 'only-high', minScreenHeightPx: 512 }] }), 'only-high');
 assert.throws(() => selectLod({ projectedHeightPx: -1, bands }), /invalid projected/);
 assert.throws(() => selectLod({ projectedHeightPx: 1, bands: [] }), /invalid LOD/);
 assert.throws(() => selectLod({ projectedHeightPx: 1, bands: [{ lod: 'x', maxScreenHeightPx: 4 }] }), /invalid LOD/);
});

test('instancing batches group by geometry key deterministically', () => {
 const batches = instanceBatches([
  { id: 'b-2', geometryKey: 'wheel' },
  { id: 'b-1', geometryKey: 'wheel' },
  { id: 'b-3', geometryKey: 'bracket' },
 ]);
 assert.equal(batches.length, 2);
 assert.deepEqual(batches[0], { geometryKey: 'bracket', count: 1, instanceIds: ['b-3'] });
 assert.deepEqual(batches[1], { geometryKey: 'wheel', count: 2, instanceIds: ['b-1', 'b-2'] });
 assert.throws(() => instanceBatches([{ id: 'x', geometryKey: 'k' }, { id: 'x', geometryKey: 'j' }]), /duplicate/);
 assert.throws(() => instanceBatches([{ id: 'x', geometryKey: '' }]), /invalid key/);
});

test('segment occlusion reports declared-occluder blocking, labelled as an estimate', () => {
 const result = estimateOcclusion({ eye: [0, 0, 0], target: [0, 0, 10], occluders: [{ id: 'wall', ...BOX(-1, -1, 4, 3) }] });
 assert.equal(result.occluded, true);
 assert.equal(result.occludedBy, 'wall');
 assert.match(result.basis, /not a hardware occlusion query/);
 const clear = estimateOcclusion({ eye: [0, 0, 0], target: [0, 0, 10], occluders: [{ id: 'wall', ...BOX(5, 5, 4, 1) }] });
 assert.equal(clear.occluded, false);
 assert.throws(() => estimateOcclusion({ eye: [1, 1, 1], target: [1, 1, 1], occluders: [] }), /coincide/);
});