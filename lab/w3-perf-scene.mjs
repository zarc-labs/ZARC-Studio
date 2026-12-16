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