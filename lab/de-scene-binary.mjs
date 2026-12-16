/* SPDX-License-Identifier: MIT */
/* Mission S46-14: size-optimized binary scene format for bounded 3D scene
   records (the syntheticScene box shape). Deterministic little-endian binary
   encoding with a structural round-trip guarantee and a NON-cryptographic
   64-bit integrity fingerprint (two FNV-1a/32 lanes) for change detection
   only — it is not a signature and provides no authenticity. Pure module: no
   Node built-ins, no IO; callers supply and persist bytes themselves. */

export const SCENE_BINARY_V1 = Object.freeze({
 magic: 'ZSCN',
 version: 1,
 maxRecords: 4096,
 maxIdBytes: 128,
 maxBytes: 4_194_304,
 fingerprint: 'FNV-1a/64 (two 32-bit lanes), non-cryptographic',
});

const fail = message => { throw new Error('Scene binary: ' + message); };
const ident = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value);
const finiteNumber = value => typeof value === 'number' && Number.isFinite(value);
const vec3 = value => Array.isArray(value) && value.length === 3 && value.every(finiteNumber);

const fnv32 = (bytes, offset) => {
 let hash = offset >>> 0;
 for (const byte of bytes) { hash ^= byte; hash = Math.imul(hash, 0x01000193) >>> 0; }
 return hash >>> 0;
};

function validateRecords(records) {
 if (!Array.isArray(records) || records.length < 1 || records.length > SCENE_BINARY_V1.maxRecords) fail('record count outside the bounded range');
 const ids = new Set();
 for (const record of records) {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) fail('invalid scene record');
  if (!ident(record.id) || ids.has(record.id)) fail('invalid or duplicate scene record id');
  ids.add(record.id);
  const { min, max } = record.bounds ?? {};
  if (!vec3(min) || !vec3(max)) fail('scene record bounds must be finite 3-vectors');
  for (let axis = 0; axis < 3; axis++) if (min[axis] > max[axis]) fail('scene record bounds are inverted');
  if (new TextEncoder().encode(record.id).length > SCENE_BINARY_V1.maxIdBytes) fail('scene record id exceeds the byte limit');
 }
 return records;
}

export function encodeSceneBinary(records) {
 validateRecords(records);
 const encoder = new TextEncoder();
 const sizes = records.map(record => 2 + encoder.encode(record.id).length + 48);
 const bodyBytes = sizes.reduce((total, size) => total + size, 0);
 const total = 9 + bodyBytes + 8; // magic+version+count header, records, fingerprint
 if (total > SCENE_BINARY_V1.maxBytes) fail('encoded scene exceeds the byte limit');
 const out = new Uint8Array(total);
 const view = new DataView(out.buffer);
 out.set([0x5a, 0x53, 0x43, 0x4e], 0); // 'ZSCN'
 out[4] = SCENE_BINARY_V1.version;
 view.setUint32(5, records.length, true);
 let cursor = 9;
 for (const record of records) {
  const idBytes = encoder.encode(record.id);
  view.setUint16(cursor, idBytes.length, true);
  cursor += 2;
  out.set(idBytes, cursor);
  cursor += idBytes.length;
  for (const value of [...record.bounds.min, ...record.bounds.max]) { view.setFloat64(cursor, value, true); cursor += 8; }
 }
 const bodyEnd = 9 + bodyBytes;
 const fingerprintView = new DataView(out.buffer, bodyEnd, 8);
 fingerprintView.setUint32(0, fnv32(out.subarray(0, bodyEnd), 0x811c9dc5), true);
 fingerprintView.setUint32(4, fnv32(out.subarray(0, bodyEnd), 0x01000193), true);
 return out;
}

export function decodeSceneBinary(bytes) {
 if (!(bytes instanceof Uint8Array) || bytes.length < 13) fail('input is not a bounded scene binary buffer');
 if (bytes[0] !== 0x5a || bytes[1] !== 0x53 || bytes[2] !== 0x43 || bytes[3] !== 0x4e) fail('missing scene binary magic');
 if (bytes[4] !== SCENE_BINARY_V1.version) fail('unsupported scene binary version');
 const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
 const count = view.getUint32(5, true);
 if (count < 1 || count > SCENE_BINARY_V1.maxRecords) fail('record count outside the bounded range');
 const bodyEnd = bytes.length - 8;
 const laneA = view.getUint32(bytes.length - 8, true);
 const laneB = view.getUint32(bytes.length - 4, true);
 if (laneA !== fnv32(bytes.subarray(0, bodyEnd), 0x811c9dc5) || laneB !== fnv32(bytes.subarray(0, bodyEnd), 0x01000193))
  fail('integrity fingerprint mismatch (non-cryptographic change detection)');
 let cursor = 9;
 const records = [];
 for (let index = 0; index < count; index++) {
  if (cursor + 2 > bodyEnd) fail('truncated record id length');
  const idLength = view.getUint16(cursor, true);
  cursor += 2;
  if (idLength < 1 || idLength > SCENE_BINARY_V1.maxIdBytes || cursor + idLength + 48 > bodyEnd) fail('truncated or oversized scene record');
  const id = new TextDecoder().decode(bytes.subarray(cursor, cursor + idLength));
  cursor += idLength;
  const min = [view.getFloat64(cursor, true), view.getFloat64(cursor + 8, true), view.getFloat64(cursor + 16, true)];
  const max = [view.getFloat64(cursor + 24, true), view.getFloat64(cursor + 32, true), view.getFloat64(cursor + 40, true)];
  cursor += 48;
  records.push({ id, bounds: { min, max } });
 }
 if (cursor !== bodyEnd) fail('trailing bytes after the declared records');
 validateRecords(records);
 return records;
}

export function sceneBinarySizeRatio(records) {
 const binary = encodeSceneBinary(records);
 const json = new TextEncoder().encode(JSON.stringify(records)).length;
 return { binaryBytes: binary.length, jsonBytes: json, ratio: json > 0 ? binary.length / json : null };
}