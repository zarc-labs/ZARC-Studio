// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Size-optimized binary scene serialization (mission §46, efficient scene
   serialization). Pure domain code: a deterministic little-endian binary
   encoder/decoder with strict budgets, no Node built-ins, no filesystem and
   no wall clock, so the same scene always encodes to the same bytes.

   Layout (all little-endian):
     u32  magic 'ZSBN' (0x4e42535a)
     u16  format version (1)
     u32  mesh count
     u32  metadata byte length
     meta metadata JSON (UTF-8): {schema,name,meshes:[{name,vertexCount,
          triangleCount,hasNormals,hasUvs}]}
     body per mesh, in metadata order: Float32 positions (count*3),
          Uint32 indices (triangles*3), optional Float32 normals
          (count*3), optional Float32 uvs (count*2)

   Geometry precision is Float32: float64 inputs that are not exactly
   representable as Float32 are refused, never silently truncated. The
   decoder re-validates every count against the metadata and refuses
   trailing bytes, so a drifted or tampered document fails closed. */

export const SCENE_BINARY_MAGIC = 0x4e42535a; // 'ZSBN'
export const SCENE_BINARY_VERSION = 1;
export const SCENE_BINARY_SCHEMA = 'zarc.studio-scene-binary/1';
export const SCENE_BINARY_LIMITS = Object.freeze({
 meshes: 64,
 vertices: 200000,
 indices: 600000,
 metaBytes: 65536,
 totalBytes: 67108864,
 nameBytes: 128,
});

const fail = message => { throw new Error('Scene binary: ' + message); };
const need = (ok, message) => { if (!ok) fail(message); };
const sceneName = value => {
 need(typeof value === 'string' && value.length > 0 && value.length <= SCENE_BINARY_LIMITS.nameBytes && !/[\x00-\x1f\x7f]/.test(value), 'Invalid scene or mesh name');
 return value;
};
const exactKeys = (object, expected) => {
 const keys = Object.keys(object).sort();
 return keys.length === expected.length && JSON.stringify(keys) === JSON.stringify([...expected].sort());
};
const float32 = (values, label) => {
 const out = new Float32Array(values.length);
 for (let i = 0; i < values.length; i++) {
  need(typeof values[i] === 'number' && Number.isFinite(values[i]), 'Nonfinite ' + label);
  out[i] = values[i];
  need(out[i] === values[i], label + ' is not exactly Float32-representable at index ' + i);
 }
 return out;
};

export function encodeSceneBinary(scene) {
 need(scene && typeof scene === 'object' && !Array.isArray(scene), 'Scene must be an object');
 const name = sceneName(scene.name);
 const meshes = scene.meshes;
 need(Array.isArray(meshes) && meshes.length > 0 && meshes.length <= SCENE_BINARY_LIMITS.meshes, 'Mesh budget is 1..' + SCENE_BINARY_LIMITS.meshes);
 const meshMeta = [], sections = [];
 for (const mesh of meshes) {
  need(mesh && typeof mesh === 'object' && !Array.isArray(mesh), 'Invalid mesh');
  const meshName = sceneName(mesh.name);
  const positions = mesh.positions;
  need(Array.isArray(positions) && positions.length > 0 && positions.length % 3 === 0 && positions.length / 3 <= SCENE_BINARY_LIMITS.vertices, 'Mesh positions must be a finite multiple of three within the vertex budget');
  const indices = mesh.indices;
  need(Array.isArray(indices) && indices.length > 0 && indices.length % 3 === 0 && indices.length <= SCENE_BINARY_LIMITS.indices, 'Mesh indices must be a triangle list within the index budget');
  const count = positions.length / 3;
  const pos = float32(positions, 'position');
  const idx = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
   need(Number.isSafeInteger(indices[i]) && indices[i] >= 0 && indices[i] < count, 'Index out of range at ' + i);
   idx[i] = indices[i];
  }
  let norm = null, uvs = null;
  if (mesh.normals != null) {
   need(Array.isArray(mesh.normals) && mesh.normals.length === positions.length, 'Normals must match positions');
   norm = float32(mesh.normals, 'normal');
  }
  if (mesh.uvs != null) {
   need(Array.isArray(mesh.uvs) && mesh.uvs.length === count * 2, 'UVs must be two values per vertex');
   uvs = float32(mesh.uvs, 'uv');
  }
  meshMeta.push({ name: meshName, vertexCount: count, triangleCount: indices.length / 3, hasNormals: norm !== null, hasUvs: uvs !== null });
  sections.push({ pos, idx, norm, uvs });
 }
 const meta = new TextEncoder().encode(JSON.stringify({ schema: SCENE_BINARY_SCHEMA, name, meshes: meshMeta }));
 need(meta.length <= SCENE_BINARY_LIMITS.metaBytes, 'Metadata exceeds the byte budget');
 let bodyBytes = 0;
 for (const section of sections) {
  bodyBytes += section.pos.byteLength + section.idx.byteLength + (section.norm ? section.norm.byteLength : 0) + (section.uvs ? section.uvs.byteLength : 0);
 }
 const total = 14 + meta.length + bodyBytes;
 need(total <= SCENE_BINARY_LIMITS.totalBytes, 'Scene exceeds the total byte budget');
 const out = new Uint8Array(total);
 const view = new DataView(out.buffer);
 view.setUint32(0, SCENE_BINARY_MAGIC, true);
 view.setUint16(4, SCENE_BINARY_VERSION, true);
 view.setUint32(6, meshes.length, true);
 view.setUint32(10, meta.length, true);
 out.set(meta, 14);
 let cursor = 14 + meta.length;
 for (const section of sections) {
  out.set(new Uint8Array(section.pos.buffer, section.pos.byteOffset, section.pos.byteLength), cursor); cursor += section.pos.byteLength;
  out.set(new Uint8Array(section.idx.buffer, section.idx.byteOffset, section.idx.byteLength), cursor); cursor += section.idx.byteLength;
  if (section.norm) { out.set(new Uint8Array(section.norm.buffer, section.norm.byteOffset, section.norm.byteLength), cursor); cursor += section.norm.byteLength; }
  if (section.uvs) { out.set(new Uint8Array(section.uvs.buffer, section.uvs.byteOffset, section.uvs.byteLength), cursor); cursor += section.uvs.byteLength; }
 }
 return out;
}

export function decodeSceneBinary(input) {
 need(input instanceof Uint8Array && input.byteLength >= 14, 'Scene binary input must be at least the 14-byte header');
 const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
 need(view.getUint32(0, true) === SCENE_BINARY_MAGIC, 'Missing ZSBN magic');
 need(view.getUint16(4, true) === SCENE_BINARY_VERSION, 'Unsupported scene binary version');
 const meshCount = view.getUint32(6, true);
 need(meshCount > 0 && meshCount <= SCENE_BINARY_LIMITS.meshes, 'Mesh count is outside the admitted budget');
 const metaBytes = view.getUint32(10, true);
 need(metaBytes > 0 && metaBytes <= SCENE_BINARY_LIMITS.metaBytes && 14 + metaBytes <= input.byteLength, 'Metadata length is inconsistent with the input');
 let meta;
 try { meta = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input.subarray(14, 14 + metaBytes))); }
 catch { fail('Metadata is not valid JSON'); }
 need(meta && typeof meta === 'object' && !Array.isArray(meta) && exactKeys(meta, ['meshes', 'name', 'schema']), 'Unsupported metadata field');
 need(meta.schema === SCENE_BINARY_SCHEMA, 'Unsupported metadata schema');
 const name = sceneName(meta.name);
 need(Array.isArray(meta.meshes) && meta.meshes.length === meshCount, 'Metadata mesh inventory does not match the header');
 const meshes = [];
 let cursor = 14 + metaBytes;
 for (const entry of meta.meshes) {
  need(entry && typeof entry === 'object' && !Array.isArray(entry) && exactKeys(entry, ['hasNormals', 'hasUvs', 'name', 'triangleCount', 'vertexCount']), 'Unsupported mesh metadata field');
  const meshName = sceneName(entry.name);
  const count = entry.vertexCount, triangles = entry.triangleCount;
  need(Number.isSafeInteger(count) && count > 0 && count <= SCENE_BINARY_LIMITS.vertices, 'Vertex count is outside the admitted budget');
  need(Number.isSafeInteger(triangles) && triangles > 0 && triangles * 3 <= SCENE_BINARY_LIMITS.indices, 'Triangle count is outside the admitted budget');
  need(typeof entry.hasNormals === 'boolean' && typeof entry.hasUvs === 'boolean', 'Invalid optional-attribute flags');
  const posBytes = count * 12, idxBytes = triangles * 12;
  const normBytes = entry.hasNormals ? posBytes : 0;
  const uvBytes = entry.hasUvs ? count * 8 : 0;
  need(cursor + posBytes + idxBytes + normBytes + uvBytes <= input.byteLength, 'Body is truncated against the declared geometry');
  const positions = new Array(count * 3);
  for (let i = 0; i < count * 3; i++) {
   const value = view.getFloat32(cursor + i * 4, true);
   need(Number.isFinite(value), 'Nonfinite position at ' + i);
   positions[i] = value;
  }
  cursor += posBytes;
  const indices = new Array(triangles * 3);
  for (let i = 0; i < triangles * 3; i++) {
   const value = view.getUint32(cursor + i * 4, true);
   need(value < count, 'Index out of range at ' + i);
   indices[i] = value;
  }
  cursor += idxBytes;
  let normals = null, uvs = null;
  if (entry.hasNormals) {
   normals = new Array(count * 3);
   for (let i = 0; i < count * 3; i++) {
    const value = view.getFloat32(cursor + i * 4, true);
    need(Number.isFinite(value), 'Nonfinite normal at ' + i);
    normals[i] = value;
   }
   cursor += normBytes;
  }
  if (entry.hasUvs) {
   uvs = new Array(count * 2);
   for (let i = 0; i < count * 2; i++) {
    const value = view.getFloat32(cursor + i * 4, true);
    need(Number.isFinite(value), 'Nonfinite uv at ' + i);
    uvs[i] = value;
   }
   cursor += uvBytes;
  }
  meshes.push({ name: meshName, positions, indices, normals, uvs });
 }
 need(cursor === input.byteLength, 'Trailing bytes after the scene body');
 return { name, meshes };
}