// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STU-PERF (mission §46): deterministic scene-performance primitives over
   synthetic reference geometry. Pure math over plain descriptors: no GPU, no
   renderer authority, no Node built-ins. Every result is a computation over
   declared inputs; nothing here measures a host, claims a frame rate or
   qualifies hardware. Occlusion is a declared-occluder segment test, not a
   hardware occlusion query, and the report labels it as such. */

export const SCENE_LIMITS = Object.freeze({
 maxItems: 4096,
 maxCellsPerAxis: 64,
 maxPlanes: 6,
 maxLodBands: 8,
 maxKeyLength: 128,
});

const fail = message => { throw new Error('Scene performance primitive: ' + message); };
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const vec3 = (value, label) => {
 if (!Array.isArray(value) || value.length !== 3 || value.some(component => typeof component !== 'number' || !Number.isFinite(component))) fail('invalid ' + label);
 return [...value];
};
const aabb = (value, label) => {
 if (!plain(value)) fail('invalid ' + label);
 const min = vec3(value.min, label + ' min'), max = vec3(value.max, label + ' max');
 if (min.some((component, axis) => component > max[axis])) fail('inverted ' + label);
 return { min, max };
};
const key = value => {
 if (typeof value !== 'string' || !value.length || value.length > SCENE_LIMITS.maxKeyLength || /[\u0000-\u001f]/.test(value)) fail('invalid key');
 return value;
};
const item = value => {
 if (typeof value !== 'string' || !value.length || value.length > SCENE_LIMITS.maxKeyLength) fail('invalid item id');
 return value;
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = vector => {
 const length = Math.hypot(...vector);
 if (!(length > 1e-9)) fail('degenerate direction');
 return vector.map(component => component / length);
};

/* Uniform-grid spatial index. Insert/query are exact AABB intersection over
   candidate cells; the grid only narrows the candidate set, never the answer. */
export function createSpatialIndex({ bounds, cellSize }) {
 const box = aabb(bounds, 'bounds');
 if (typeof cellSize !== 'number' || !Number.isFinite(cellSize) || cellSize <= 0) fail('invalid cell size');
 const extents = box.max.map((value, axis) => value - box.min[axis]);
 if (extents.some(extent => extent / cellSize > SCENE_LIMITS.maxCellsPerAxis)) fail('bounds exceed the cell budget for this cell size');
 const cells = new Map();
 const members = new Map();
 const cellOf = (min, max) => {
  const low = min.map((value, axis) => Math.floor((value - box.min[axis]) / cellSize));
  const high = max.map((value, axis) => Math.min(Math.floor((value - box.min[axis]) / cellSize), SCENE_LIMITS.maxCellsPerAxis - 1));
  return [low, high];
 };
 const addTo = (cellKey, id) => {
  if (!cells.has(cellKey)) cells.set(cellKey, new Set());
  cells.get(cellKey).add(id);
 };
 function insert(id, volume) {
  const name = item(id), extent = aabb(volume, 'item');
  if (members.has(name)) fail('duplicate item ' + name);
  if (members.size >= SCENE_LIMITS.maxItems) fail('item budget exhausted');
  const [low, high] = cellOf(extent.min, extent.max);
  for (let x = low[0]; x <= high[0]; x++) for (let y = low[1]; y <= high[1]; y++) for (let z = low[2]; z <= high[2]; z++) addTo(`${x},${y},${z}`, name);
  members.set(name, extent);
 }
 function remove(id) {
  const name = item(id);
  if (!members.has(name)) fail('unknown item ' + name);
  const extent = members.get(name);
  const [low, high] = cellOf(extent.min, extent.max);
  for (let x = low[0]; x <= high[0]; x++) for (let y = low[1]; y <= high[1]; y++) for (let z = low[2]; z <= high[2]; z++) {
   const bucket = cells.get(`${x},${y},${z}`);
   if (bucket) { bucket.delete(name); if (!bucket.size) cells.delete(`${x},${y},${z}`); }
  }
  members.delete(name);
 }
 const intersects = (a, b) => a.min.every((component, axis) => component <= b.max[axis] && b.min[axis] <= a.max[axis]);
 function query(volume) {
  const extent = aabb(volume, 'query');
  const [low, high] = cellOf(extent.min, extent.max);
  const found = new Set();
  for (let x = low[0]; x <= high[0]; x++) for (let y = low[1]; y <= high[1]; y++) for (let z = low[2]; z <= high[2]; z++) {
   for (const id of cells.get(`${x},${y},${z}`) ?? []) if (intersects(members.get(id), extent)) found.add(id);
  }
  return [...found].sort();
 }
 return Object.freeze({ insert, remove, query, count: () => members.size, cellCount: () => cells.size });
}

/* Perspective frustum as six half-space planes {normal, offset}: inside when
   dot(normal, point) + offset >= 0. Derived from declared eye/orientation and
   field of view; deterministic, renderer-independent. */
export function extractFrustum({ eye, forward, up, fovYRad, aspect, near, far }) {
 const origin = vec3(eye, 'eye'), f = norm(vec3(forward, 'forward')), u = vec3(up, 'up');
 if (typeof fovYRad !== 'number' || !Number.isFinite(fovYRad) || !(fovYRad > 0) || fovYRad >= Math.PI) fail('invalid vertical field of view');
 if (typeof aspect !== 'number' || !Number.isFinite(aspect) || !(aspect > 0) || aspect > 100) fail('invalid aspect');
 if (typeof near !== 'number' || !Number.isFinite(near) || !(near > 0)) fail('invalid near distance');
 if (typeof far !== 'number' || !Number.isFinite(far) || !(far > near)) fail('invalid far distance');
 const right = norm(cross(f, u));
 const trueUp = norm(cross(right, f));
 const tanY = Math.tan(fovYRad / 2), tanX = tanY * aspect;
 // A plane through the eye spanned by two in-plane directions; the normal is
 // oriented so the view axis direction f is strictly inside.
 const planeThrough = first => {
  const normal = norm(cross(first[0], first[1]));
  const oriented = dot(normal, f) < 0 ? normal.map(component => -component) : normal;
  return { normal: oriented, offset: -dot(oriented, origin) };
 };
 const scaled = (along, across, amount) => norm([
  along[0] + across[0] * amount, along[1] + across[1] * amount, along[2] + across[2] * amount,
 ]);
 return Object.freeze({
  planes: Object.freeze([
   planeThrough([scaled(f, right, tanX), trueUp]),
   planeThrough([scaled(f, right, -tanX), trueUp]),
   planeThrough([scaled(f, trueUp, tanY), right]),
   planeThrough([scaled(f, trueUp, -tanY), right]),
   Object.freeze({ normal: f, offset: -dot(f, origin) - near }),
   Object.freeze({ normal: f.map(component => -component), offset: dot(f, origin) + far }),
  ]),
 });
}

export function cullAabbs(entries, frustum) {
 if (!Array.isArray(entries) || entries.length > SCENE_LIMITS.maxItems) fail('invalid entry budget');
 if (!plain(frustum) || !Array.isArray(frustum.planes) || frustum.planes.length !== SCENE_LIMITS.maxPlanes) fail('invalid frustum');
 const visible = [], culled = [];
 for (const entry of entries) {
  if (!plain(entry)) fail('invalid entry');
  const name = item(entry.id), extent = aabb(entry.bounds, 'entry bounds');
  let outside = false;
  for (const plane of frustum.planes) {
   if (!plain(plane)) fail('invalid plane');
   const normal = vec3(plane.normal, 'plane normal'), offset = plane.offset;
   if (typeof offset !== 'number' || !Number.isFinite(offset)) fail('invalid plane offset');
   // The most positive corner of the box decides half-space membership.
   const corner = extent.min.map((component, axis) => normal[axis] >= 0 ? extent.max[axis] : component);
   if (dot(normal, corner) + offset < 0) { outside = true; break; }
  }
  (outside ? culled : visible).push(name);
 }
 return Object.freeze({ visible: visible.sort(), culled: culled.sort() });
}

/* Level-of-detail selection: each band declares the minimum projected screen
   height at which it is still worth rendering; the first band in the given
   (finest-first) order whose threshold the item meets wins, else the
   coarsest declared band. Deterministic over declared screen metrics, never
   a measured host frame budget. */
export function selectLod({ projectedHeightPx, bands }) {
 if (typeof projectedHeightPx !== 'number' || !Number.isFinite(projectedHeightPx) || projectedHeightPx < 0) fail('invalid projected height');
 if (!Array.isArray(bands) || !bands.length || bands.length > SCENE_LIMITS.maxLodBands) fail('invalid LOD bands');
 let coarsest = null;
 for (const band of bands) {
  if (!plain(band) || typeof band.lod !== 'string' || !band.lod.length || band.lod.length > 64 || typeof band.minScreenHeightPx !== 'number' || !Number.isFinite(band.minScreenHeightPx) || band.minScreenHeightPx < 0) fail('invalid LOD band');
  if (coarsest === null || band.minScreenHeightPx < coarsest.minScreenHeightPx) coarsest = band;
  if (projectedHeightPx >= band.minScreenHeightPx) return band.lod;
 }
 return coarsest.lod;
}

/* Screen-space projection: the declared projected height in pixels of a
   world-space object at a declared distance, from the pinhole relation
   h_px = viewportHeightPx * worldHeight / (2 * distance * tan(fovYRad/2)).
   Pure math over declared camera and object descriptors — never a measured
   host render result. */
export function projectedHeightPx({ worldHeight, distance, viewportHeightPx, fovYRad }) {
 if (typeof worldHeight !== 'number' || !Number.isFinite(worldHeight) || worldHeight < 0) fail('invalid world height');
 if (typeof distance !== 'number' || !Number.isFinite(distance) || !(distance > 0)) fail('invalid distance');
 if (!Number.isSafeInteger(viewportHeightPx) || viewportHeightPx < 1 || viewportHeightPx > 8192) fail('invalid viewport height');
 if (typeof fovYRad !== 'number' || !Number.isFinite(fovYRad) || !(fovYRad > 0) || fovYRad >= Math.PI) fail('invalid vertical field of view');
 return viewportHeightPx * worldHeight / (2 * distance * Math.tan(fovYRad / 2));
}

/* Per-object screen-space LOD plan: for each declared entry, compute its
   projected screen height and feed the existing band selector (selectLod).
   This is the screen-space selection layer over cumulative LOD levels — a
   deterministic planning result over declared descriptors, not a measured
   frame-budget decision. */
export function screenSpaceLodPlan({ camera, entries, bands }) {
 if (!plain(camera)) fail('invalid camera');
 const viewportHeightPx = camera.viewportHeightPx, fovYRad = camera.fovYRad;
 if (!Array.isArray(entries) || !entries.length || entries.length > SCENE_LIMITS.maxItems) fail('invalid entry budget');
 const seen = new Set();
 const plan = [];
 for (const entry of entries) {
  if (!plain(entry)) fail('invalid entry');
  const name = item(entry.id);
  if (seen.has(name)) fail('duplicate entry id ' + name);
  seen.add(name);
  const projected = projectedHeightPx({ worldHeight: entry.worldHeight, distance: entry.distance, viewportHeightPx, fovYRad });
  plan.push({ id: name, projectedHeightPx: projected, lod: selectLod({ projectedHeightPx: projected, bands }) });
 }
 return Object.freeze(plan.sort((a, b) => a.id < b.id ? -1 : 1));
}

/* Continuous LOD morphing weight: the crossfade scalar between the selected band and
   its FINER declared neighbour. weight 0 means fully the selected band; weight 1 means
   fully the finer neighbour, which selectLod admits exactly at the finer threshold — so
   the blend is continuous across the band switch. weight 1 with morphToward null marks
   the finest declared band (nothing finer to morph toward). Bands with equal thresholds
   degenerate to a step (no division by zero). Deterministic over declared screen metrics;
   never a measured transition and never a frame-budget claim. */
export function lodMorphWeight({ projectedHeightPx, bands }) {
 if (typeof projectedHeightPx !== 'number' || !Number.isFinite(projectedHeightPx) || projectedHeightPx < 0) fail('invalid projected height');
 if (!Array.isArray(bands) || !bands.length || bands.length > SCENE_LIMITS.maxLodBands) fail('invalid LOD bands');
 const ordered = bands.map(band => {
  if (!plain(band) || typeof band.lod !== 'string' || !band.lod.length || band.lod.length > 64 || typeof band.minScreenHeightPx !== 'number' || !Number.isFinite(band.minScreenHeightPx) || band.minScreenHeightPx < 0) fail('invalid LOD band');
  return band;
 }).sort((a, b) => b.minScreenHeightPx - a.minScreenHeightPx);
 let index = -1;
 for (let i = 0; i < ordered.length; i++) {
  if (projectedHeightPx >= ordered[i].minScreenHeightPx) { index = i; break; }
 }
 if (index < 0) index = ordered.length - 1; // below every threshold: coarsest band
 const selected = ordered[index];
 const finer = ordered[index - 1] ?? null;
 if (!finer) return Object.freeze({ lod: selected.lod, morphToward: null, weight: 1,
  basis: 'finest declared band; nothing finer to morph toward' });
 const span = finer.minScreenHeightPx - selected.minScreenHeightPx;
 const weight = span > 0
  ? Math.min(1, Math.max(0, (projectedHeightPx - selected.minScreenHeightPx) / span))
  : 1;
 return Object.freeze({ lod: selected.lod, morphToward: finer.lod, weight,
  basis: 'linear crossfade weight toward the finer adjacent band; deterministic planning scalar, never a measured transition' });
}

/* Per-mesh material LOD sets: every entry declares which material key it uses at each
   LOD level, and the plan validates the declaration against the declared material list
   and the band set, then resolves the material for the entry's selected band. This is
   the material-selection layer over screen-space LOD — a deterministic planning result
   over declared descriptors, never a measured draw decision. */
export function planMaterialLod({ entries, bands, materials }) {
 if (!Array.isArray(bands) || !bands.length || bands.length > SCENE_LIMITS.maxLodBands) fail('invalid LOD bands');
 const bandLods = bands.map(band => {
  if (!plain(band) || typeof band.lod !== 'string' || !band.lod.length || band.lod.length > 64) fail('invalid LOD band');
  return band.lod;
 });
 if (!Array.isArray(materials) || !materials.length) fail('invalid material list');
 const available = new Set();
 for (const material of materials) {
  if (typeof material !== 'string' || !material.length || material.length > 64) fail('invalid material key');
  if (available.has(material)) fail('duplicate material key ' + material);
  available.add(material);
 }
 if (!Array.isArray(entries) || !entries.length || entries.length > SCENE_LIMITS.maxItems) fail('invalid entry budget');
 const seen = new Set();
 const plan = [];
 for (const entry of entries) {
  if (!plain(entry)) fail('invalid entry');
  const name = item(entry.id);
  if (seen.has(name)) fail('duplicate entry id ' + name);
  seen.add(name);
  const sets = entry.lodMaterials;
  if (!plain(sets)) fail('entry ' + name + ' lacks a material LOD set');
  for (const lod of bandLods) {
   const declared = Object.hasOwn(sets, lod) ? sets[lod] : undefined;
   if (typeof declared !== 'string' || !available.has(declared)) fail('entry ' + name + ' does not declare an admitted material for LOD ' + lod);
  }
  const lod = selectLod({ projectedHeightPx: entry.projectedHeightPx, bands });
  plan.push({ id: name, lod, material: sets[lod], lodMaterials: Object.freeze({ ...sets }),
   basis: 'declared per-mesh material LOD set resolved over the selected band' });
 }
 return Object.freeze(plan.sort((a, b) => a.id < b.id ? -1 : 1));
}

/* Instancing batches: entries sharing a geometry key collapse into one batch.
   A planning primitive over declared descriptors; the renderer decides how to
   draw, this only computes the grouping. */
export function instanceBatches(entries) {
 if (!Array.isArray(entries) || entries.length > SCENE_LIMITS.maxItems) fail('invalid entry budget');
 const batches = new Map();
 const seen = new Set();
 for (const entry of entries) {
  if (!plain(entry)) fail('invalid entry');
  const name = item(entry.id), geometry = key(entry.geometryKey);
  if (seen.has(name)) fail('duplicate entry id ' + name);
  seen.add(name);
  if (!batches.has(geometry)) batches.set(geometry, []);
  batches.get(geometry).push(name);
 }
 return [...batches.entries()].map(([geometryKey, instanceIds]) => ({ geometryKey, count: instanceIds.length, instanceIds: instanceIds.sort() }))
  .sort((a, b) => a.geometryKey < b.geometryKey ? -1 : 1);
}

/* Cell visibility solver: flood-fill over a declared uniform cell grid from
   the eye cell through non-occluder cells (6-neighbourhood). Occluder cells
   block propagation; unreachable non-occluder cells are reported as occluded.
   A deterministic planning model over declared geometry — labelled, never a
   hardware occlusion query and never a measured visibility result. */
export function solveCellVisibility({ dimensions, eyeCell, occluderCells }) {
 if (!Array.isArray(dimensions) || dimensions.length !== 3 || dimensions.some(dimension => !Number.isSafeInteger(dimension) || dimension < 1 || dimension > SCENE_LIMITS.maxCellsPerAxis)) fail('invalid grid dimensions');
 const [nx, ny, nz] = dimensions;
 const total = nx * ny * nz;
 if (total > SCENE_LIMITS.maxItems) fail('grid exceeds the cell budget');
 const cellOf = value => {
  if (!Array.isArray(value) || value.length !== 3 || value.some((component, axis) => !Number.isSafeInteger(component) || component < 0 || component >= dimensions[axis])) fail('cell outside the grid');
  return value[0] + nx * (value[1] + ny * value[2]);
 };
 const eye = cellOf(eyeCell);
 if (!Array.isArray(occluderCells) || occluderCells.length > SCENE_LIMITS.maxItems) fail('invalid occluder budget');
 const blocked = new Set();
 for (const occluder of occluderCells) {
  const index = cellOf(occluder);
  if (blocked.has(index)) fail('duplicate occluder cell');
  blocked.add(index);
 }
 if (blocked.has(eye)) fail('the eye cell cannot be an occluder');
 const visible = new Set([eye]);
 const stack = [eye];
 const decode = index => [index % nx, Math.floor(index / nx) % ny, Math.floor(index / (nx * ny))];
 while (stack.length) {
  const [x, y, z] = decode(stack.pop());
  for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
   const nextX = x + dx, nextY = y + dy, nextZ = z + dz;
   if (nextX < 0 || nextX >= nx || nextY < 0 || nextY >= ny || nextZ < 0 || nextZ >= nz) continue;
   const next = nextX + nx * (nextY + ny * nextZ);
   if (blocked.has(next) || visible.has(next)) continue;
   visible.add(next);
   stack.push(next);
  }
 }
 const cells = [...visible].map(index => decode(index))
  .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
  .map(([x, y, z]) => `${x},${y},${z}`);
 return Object.freeze({
  visible: Object.freeze(cells),
  visibleCells: visible.size,
  occludedCells: total - blocked.size - visible.size,
  occluderCells: blocked.size,
  basis: 'declared-cell flood-fill visibility; not a hardware occlusion query',
 });
}

/* GPU memory budget estimator: declared-resource byte accounting for meshes
   and textures with a hard ceiling. Mesh bytes count position (12 B/vertex),
   optional normals (12 B) and uvs (8 B), plus 12 B per triangle of uint32
   indices; texture bytes count RGBA8 (4 B/px) with a 4/3 mip-chain factor.
   This is a planning estimate over declared descriptors — labelled, never a
   measured GPU allocation and never a hardware qualification. */
export function estimateGpuMemoryBudget({ meshes, textures, maxBytes }) {
 if (typeof maxBytes !== 'number' || !Number.isSafeInteger(maxBytes) || maxBytes < 1) fail('invalid memory budget');
 if (!Array.isArray(meshes) || meshes.length > SCENE_LIMITS.maxItems) fail('invalid mesh budget');
 if (!Array.isArray(textures) || textures.length > SCENE_LIMITS.maxItems) fail('invalid texture budget');
 let meshBytes = 0;
 const meshIds = new Set();
 for (const mesh of meshes) {
  if (!plain(mesh)) fail('invalid mesh');
  const name = item(mesh.id);
  if (meshIds.has(name)) fail('duplicate mesh ' + name);
  meshIds.add(name);
  const vertices = mesh.vertices, triangles = mesh.triangles;
  if (!Number.isSafeInteger(vertices) || vertices < 0 || !Number.isSafeInteger(triangles) || triangles < 0) fail('invalid mesh counts');
  const withNormals = mesh.withNormals === true, withUvs = mesh.withUvs === true;
  meshBytes += vertices * (12 + (withNormals ? 12 : 0) + (withUvs ? 8 : 0)) + triangles * 12;
 }
 let textureBytes = 0;
 const textureIds = new Set();
 for (const texture of textures) {
  if (!plain(texture)) fail('invalid texture');
  const name = item(texture.id);
  if (textureIds.has(name)) fail('duplicate texture ' + name);
  textureIds.add(name);
  const width = texture.width, height = texture.height;
  if (!Number.isSafeInteger(width) || width < 1 || !Number.isSafeInteger(height) || height < 1) fail('invalid texture size');
  textureBytes += Math.ceil(width * height * 4 * 4 / 3);
 }
 const totalBytes = meshBytes + textureBytes;
 if (totalBytes > maxBytes) fail('declared GPU resources exceed the budget: ' + totalBytes + ' > ' + maxBytes);
 return Object.freeze({
  totalBytes, meshBytes, textureBytes, maxBytes,
  meshes: meshIds.size, textures: textureIds.size,
  basis: 'declared-resource estimate; not a measured GPU allocation',
 });
}

/* Coarse occlusion estimate: does the eye-to-target segment cross any declared
   occluder volume (slab method)? Labelled an estimate over declared geometry,
   never a hardware occlusion query result. */
export function estimateOcclusion({ eye, target, occluders }) {
 const origin = vec3(eye, 'eye'), aim = vec3(target, 'target');
 if (!Array.isArray(occluders) || occluders.length > SCENE_LIMITS.maxItems) fail('invalid occluder budget');
 const direction = aim.map((component, axis) => component - origin[axis]);
 if (direction.every(component => component === 0)) fail('eye and target coincide');
 let occludedBy = null;
 for (const occluder of occluders) {
  const box = aabb(occluder, 'occluder');
  let enter = 0, exit = 1;
  for (let axis = 0; axis < 3; axis++) {
   if (direction[axis] === 0) {
    if (origin[axis] < box.min[axis] || origin[axis] > box.max[axis]) { enter = 2; break; }
    continue;
   }
   let t0 = (box.min[axis] - origin[axis]) / direction[axis];
   let t1 = (box.max[axis] - origin[axis]) / direction[axis];
   if (t0 > t1) [t0, t1] = [t1, t0];
   enter = Math.max(enter, t0);
   exit = Math.min(exit, t1);
   if (enter > exit) break;
  }
  if (enter <= exit && enter >= 0 && enter <= 1) { occludedBy = occluder.id ?? null; break; }
 }
 return Object.freeze({ occluded: occludedBy !== null, occludedBy, basis: 'declared-occluder segment estimate; not a hardware occlusion query' });
}
// S38-15: canvas DPR adaptivity. Babylon's hardware scaling level divides the
// canvas backing-store resolution, so a device-pixel-ratio-aware level renders
// the 3D canvas at the display's native density instead of one CSS pixel per
// device pixel. The DPR is bounded (default 2, matching the 2D chart cap in
// studio/app.mjs); absent/invalid DPR degrades to 1, so headless and Node runs
// are unchanged. Pure arithmetic; a browser read-back remains the evidence gate.
export function resolveHardwareScaling({baseScaling=1,devicePixelRatio=null,maxDpr=2}={}){
 if(!Number.isFinite(baseScaling)||baseScaling<=0||baseScaling>4){throw new TypeError('Invalid base hardware scaling');}
 if(!Number.isFinite(maxDpr)||maxDpr<1||maxDpr>4){throw new TypeError('Invalid DPR cap');}
 const dpr=Number.isFinite(devicePixelRatio)&&devicePixelRatio>0?Math.min(devicePixelRatio,maxDpr):1;
 return Object.freeze({scaling:baseScaling/dpr,dpr,devicePixelRatioClamped:Number.isFinite(devicePixelRatio)&&devicePixelRatio>maxDpr,basis:'quality scaling divided by the bounded device pixel ratio; pure arithmetic, browser read-back not claimed here'});
}
