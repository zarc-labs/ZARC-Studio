/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpatialIndex, extractFrustum, cullAabbs, selectLod, instanceBatches, estimateOcclusion, solveCellVisibility, estimateGpuMemoryBudget, projectedHeightPx, screenSpaceLodPlan, lodMorphWeight, planMaterialLod, resolveHardwareScaling, SCENE_LIMITS } from '../lab/w3-perf-scene.mjs';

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

test('cell visibility flood-fills from the eye cell around declared occluders', () => {
 // 4x1x1 corridor with a wall at x=2: only x=0 and x=1 stay visible.
 const result = solveCellVisibility({ dimensions: [4, 1, 1], eyeCell: [0, 0, 0], occluderCells: [[2, 0, 0]] });
 assert.deepEqual(result.visible, ['0,0,0', '1,0,0']);
 assert.equal(result.visibleCells, 2);
 assert.equal(result.occludedCells, 1);
 assert.equal(result.occluderCells, 1);
 assert.match(result.basis, /not a hardware occlusion query/);
 // A full ring seals the eye cell in.
 const sealed = solveCellVisibility({ dimensions: [3, 3, 3], eyeCell: [1, 1, 1], occluderCells: [
  [0, 1, 1], [2, 1, 1], [1, 0, 1], [1, 2, 1], [1, 1, 0], [1, 1, 2],
 ] });
 assert.deepEqual(sealed.visible, ['1,1,1']);
 assert.equal(sealed.occludedCells, 27 - 6 - 1);
 // 3D propagation around a pillar.
 const around = solveCellVisibility({ dimensions: [3, 1, 3], eyeCell: [0, 0, 0], occluderCells: [[1, 0, 1]] });
 assert.equal(around.visibleCells, 8, 'all but the pillar cell are reachable');
 assert.throws(() => solveCellVisibility({ dimensions: [2, 2, 2], eyeCell: [3, 0, 0], occluderCells: [] }), /outside the grid/);
 assert.throws(() => solveCellVisibility({ dimensions: [2, 2, 2], eyeCell: [0, 0, 0], occluderCells: [[0, 0, 0]] }), /cannot be an occluder/);
 assert.throws(() => solveCellVisibility({ dimensions: [0, 2, 2], eyeCell: [0, 0, 0], occluderCells: [] }), /invalid grid dimensions/);
 assert.throws(() => solveCellVisibility({ dimensions: [2, 2, 2], eyeCell: [0, 0, 0], occluderCells: [[1, 0, 1], [1, 0, 1]] }), /duplicate occluder/);
 assert.throws(() => solveCellVisibility({ dimensions: [SCENE_LIMITS.maxCellsPerAxis, SCENE_LIMITS.maxCellsPerAxis, 2], eyeCell: [0, 0, 0], occluderCells: [] }), /cell budget/);
});

test('GPU memory budget estimator accounts declared resources and refuses over-budget scenes', () => {
 const budget = estimateGpuMemoryBudget({
  meshes: [{ id: 'm', vertices: 100, triangles: 50, withNormals: true, withUvs: true }],
  textures: [{ id: 't', width: 256, height: 256 }],
  maxBytes: 10_000_000,
 });
 // mesh: 100*(12+12+8) + 50*12 = 3800; texture: ceil(256*256*4*4/3) = 349526 (hmm compute)
 assert.equal(budget.meshBytes, 100 * 32 + 50 * 12);
 assert.equal(budget.textureBytes, Math.ceil(256 * 256 * 4 * 4 / 3));
 assert.equal(budget.totalBytes, budget.meshBytes + budget.textureBytes);
 assert.equal(budget.maxBytes, 10_000_000);
 assert.match(budget.basis, /not a measured GPU allocation/);
 assert.throws(() => estimateGpuMemoryBudget({ meshes: [{ id: 'm', vertices: 1_000_000, triangles: 1 }], textures: [], maxBytes: 1000 }), /exceed the budget/);
 assert.throws(() => estimateGpuMemoryBudget({ meshes: [{ id: 'm', vertices: 1, triangles: 1 }, { id: 'm', vertices: 1, triangles: 1 }], textures: [], maxBytes: 1000 }), /duplicate mesh/);
 assert.throws(() => estimateGpuMemoryBudget({ meshes: [], textures: [{ id: 't', width: 0, height: 4 }], maxBytes: 1000 }), /invalid texture size/);
 assert.throws(() => estimateGpuMemoryBudget({ meshes: [], textures: [], maxBytes: 0 }), /invalid memory budget/);
});

test('screen-space LOD planning selects bands from the pinhole projection', () => {
 // 2 m tall object at 10 m, 1080p viewport, 60 deg vertical fov.
 const projected = projectedHeightPx({ worldHeight: 2, distance: 10, viewportHeightPx: 1080, fovYRad: Math.PI / 3 });
 const expected = 1080 * 2 / (2 * 10 * Math.tan(Math.PI / 6));
 assert.ok(Math.abs(projected - expected) < 1e-9);
 const bands = [{ lod: 'high', minScreenHeightPx: 200 }, { lod: 'low', minScreenHeightPx: 50 }];
 const plan = screenSpaceLodPlan({
  camera: { viewportHeightPx: 1080, fovYRad: Math.PI / 3 },
  entries: [
   { id: 'near', worldHeight: 2, distance: 5 },
   { id: 'far', worldHeight: 2, distance: 10 },
   { id: 'tiny', worldHeight: 0.1, distance: 10 },
  ],
  bands,
 });
 assert.deepEqual(plan.map(entry => entry.id), ['far', 'near', 'tiny'], 'plan is sorted by id');
 assert.equal(plan.find(entry => entry.id === 'near').lod, 'high');
 assert.equal(plan.find(entry => entry.id === 'far').lod, 'low');
 // Below every threshold the coarsest declared band wins.
 assert.equal(plan.find(entry => entry.id === 'tiny').lod, 'low');
 // Deterministic: the same declared inputs always produce the same plan.
 const again = screenSpaceLodPlan({ camera: { viewportHeightPx: 1080, fovYRad: Math.PI / 3 }, entries: [{ id: 'far', worldHeight: 2, distance: 10 }], bands });
 assert.deepEqual(again, plan.filter(entry => entry.id === 'far'));
 assert.throws(() => projectedHeightPx({ worldHeight: 1, distance: 0, viewportHeightPx: 1080, fovYRad: 1 }), /invalid distance/);
 assert.throws(() => projectedHeightPx({ worldHeight: 1, distance: 1, viewportHeightPx: 0, fovYRad: 1 }), /invalid viewport height/);
 assert.throws(() => screenSpaceLodPlan({ camera: { viewportHeightPx: 1080, fovYRad: 1 }, entries: [{ id: 'a', worldHeight: 1, distance: 1 }, { id: 'a', worldHeight: 1, distance: 2 }], bands }), /duplicate entry id/);
 assert.throws(() => screenSpaceLodPlan({ camera: { viewportHeightPx: 1080, fovYRad: 1 }, entries: [{ id: 'a', worldHeight: 1, distance: 1 }], bands: [] }), /invalid LOD bands/);
});

test('continuous LOD morph weight crossfades toward the finer adjacent band', () => {
 const bands = [{ lod: 'high', minScreenHeightPx: 200 }, { lod: 'low', minScreenHeightPx: 50 }];
 // Mid-band: selected 'low', morphing toward 'high' proportionally to the band span.
 const mid = lodMorphWeight({ projectedHeightPx: 150, bands });
 assert.equal(mid.lod, 'low');
 assert.equal(mid.morphToward, 'high');
 assert.ok(Math.abs(mid.weight - (150 - 50) / (200 - 50)) < 1e-12);
 // At the band's own threshold the weight is exactly 0 (fully the selected band).
 assert.equal(lodMorphWeight({ projectedHeightPx: 50, bands }).weight, 0);
 // At the finer threshold the weight reaches 1 exactly where selectLod switches bands.
 assert.equal(lodMorphWeight({ projectedHeightPx: 200, bands }).lod, 'high');
 const atFiner = lodMorphWeight({ projectedHeightPx: 199, bands });
 assert.equal(atFiner.lod, 'low');
 assert.ok(atFiner.weight > 0.99);
 // The finest band has nothing finer to morph toward.
 const finest = lodMorphWeight({ projectedHeightPx: 500, bands });
 assert.equal(finest.morphToward, null);
 assert.equal(finest.weight, 1);
 // Below every threshold the coarsest band wins with weight 0.
 const coarsest = lodMorphWeight({ projectedHeightPx: 10, bands });
 assert.equal(coarsest.lod, 'low');
 assert.equal(coarsest.weight, 0);
 // Equal thresholds degenerate to a bounded step, never a division by zero.
 const flat = lodMorphWeight({ projectedHeightPx: 50, bands: [{ lod: 'a', minScreenHeightPx: 100 }, { lod: 'b', minScreenHeightPx: 100 }] });
 assert.ok(flat.weight === 0 || flat.weight === 1);
 assert.ok(Number.isFinite(flat.weight));
 // Refusals.
 assert.throws(() => lodMorphWeight({ projectedHeightPx: -1, bands }), /invalid projected height/);
 assert.throws(() => lodMorphWeight({ projectedHeightPx: 10, bands: [] }), /invalid LOD bands/);
 assert.throws(() => lodMorphWeight({ projectedHeightPx: 10, bands: [{ lod: 'a' }] }), /invalid LOD band/);
});

test('per-mesh material LOD sets resolve over the selected band and refuse gaps', () => {
 const bands = [{ lod: 'high', minScreenHeightPx: 200 }, { lod: 'low', minScreenHeightPx: 50 }];
 const materials = ['mat-high', 'mat-low', 'mat-mid'];
 const plan = planMaterialLod({
  bands, materials,
  entries: [
   { id: 'near', projectedHeightPx: 300, lodMaterials: { high: 'mat-high', low: 'mat-low' } },
   { id: 'far', projectedHeightPx: 100, lodMaterials: { high: 'mat-mid', low: 'mat-low' } },
  ],
 });
 assert.deepEqual(plan.map(entry => entry.id), ['far', 'near'], 'plan is sorted by id');
 const near = plan.find(entry => entry.id === 'near');
 assert.equal(near.lod, 'high');
 assert.equal(near.material, 'mat-high');
 const far = plan.find(entry => entry.id === 'far');
 assert.equal(far.lod, 'low');
 assert.equal(far.material, 'mat-low');
 // A gap in the declared set is refused, never defaulted.
 assert.throws(() => planMaterialLod({ bands, materials, entries: [{ id: 'a', projectedHeightPx: 300, lodMaterials: { high: 'mat-high' } }] }), /does not declare an admitted material for LOD low/);
 // An unknown material key is refused.
 assert.throws(() => planMaterialLod({ bands, materials, entries: [{ id: 'a', projectedHeightPx: 300, lodMaterials: { high: 'nope', low: 'mat-low' } }] }), /admitted material/);
 // A missing set entirely is refused.
 assert.throws(() => planMaterialLod({ bands, materials, entries: [{ id: 'a', projectedHeightPx: 300 }] }), /lacks a material LOD set/);
 // Duplicate material keys and duplicate entry ids are refused.
 assert.throws(() => planMaterialLod({ bands, materials: ['x', 'x'], entries: [{ id: 'a', projectedHeightPx: 300, lodMaterials: { high: 'x', low: 'x' } }] }), /duplicate material key/);
 assert.throws(() => planMaterialLod({ bands, materials, entries: [{ id: 'a', projectedHeightPx: 300, lodMaterials: { high: 'mat-high', low: 'mat-low' } }, { id: 'a', projectedHeightPx: 100, lodMaterials: { high: 'mat-high', low: 'mat-low' } }] }), /duplicate entry id/);
 assert.throws(() => planMaterialLod({ bands, materials: [], entries: [{ id: 'a', projectedHeightPx: 300, lodMaterials: { high: 'mat-high', low: 'mat-low' } }] }), /invalid material list/);
});

// S38-15: DPR-adaptive hardware scaling arithmetic.
test('resolveHardwareScaling divides quality scaling by a bounded device pixel ratio', () => {
 const absent = resolveHardwareScaling({});
 assert.equal(absent.scaling, 1);
 assert.equal(absent.dpr, 1);
 assert.equal(absent.devicePixelRatioClamped, false);
 assert.match(absent.basis, /pure arithmetic/);
 assert.equal(resolveHardwareScaling({ baseScaling: 1, devicePixelRatio: 2 }).scaling, 0.5);
 assert.equal(resolveHardwareScaling({ baseScaling: 1.5, devicePixelRatio: 2 }).scaling, 0.75);
 // The DPR is bounded: 3 and 10 both clamp to the default cap of 2.
 const clamped = resolveHardwareScaling({ devicePixelRatio: 10 });
 assert.equal(clamped.scaling, 0.5);
 assert.equal(clamped.dpr, 2);
 assert.equal(clamped.devicePixelRatioClamped, true);
 assert.equal(resolveHardwareScaling({ devicePixelRatio: 3, maxDpr: 3 }).scaling, 1 / 3);
 // Invalid or non-positive DPR degrades to 1 (headless/Node behaviour is unchanged).
 assert.equal(resolveHardwareScaling({ devicePixelRatio: 0 }).scaling, 1);
 assert.equal(resolveHardwareScaling({ devicePixelRatio: -2 }).scaling, 1);
 assert.equal(resolveHardwareScaling({ devicePixelRatio: Number.NaN }).scaling, 1);
 assert.throws(() => resolveHardwareScaling({ baseScaling: 0 }), /Invalid base hardware scaling/);
 assert.throws(() => resolveHardwareScaling({ baseScaling: 5 }), /Invalid base hardware scaling/);
 assert.throws(() => resolveHardwareScaling({ maxDpr: 0 }), /Invalid DPR cap/);
});
