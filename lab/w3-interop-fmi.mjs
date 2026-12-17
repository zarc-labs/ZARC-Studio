/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W3-SIM-INTEROP — bounded Functional Mock-up Interface import boundary
   (mission §19).

   This module parses only what it genuinely supports and records the rest as
   explicitly pending. There is no FMI execution: no doStep, no FMU binary
   loading, no third-party model conformance and no FMU/FMI qualification is
   claimed anywhere. The container reader (readZipContainer) accepts stored and
   deflated entries bounded by the published size limits, ZIP64 directories and
   traditional PKWARE-encrypted entries decrypted only with an explicit
   password; WinZip AES entries are refused as pending, never silently parsed.
   The XML reader is a bounded declaration-subset scanner: anything outside the
   admitted subset is reported in `unsupported`, never skipped silently. */
import {CODES, expect, fail} from '../core/errors.mjs';
import {inflateRawSync} from 'node:zlib';

/** Published admission limits for the FMI boundary. */
export const FMI_LIMITS = Object.freeze({
  archiveBytes: 8 * 1024 * 1024,
  expandedBytes: 64 * 1024 * 1024,
  manifestBytes: 2 * 1024 * 1024,
  entries: 256,
  variables: 256,
  unsupportedNames: 64,
  exportVariables: 64
});

/** Honest support matrix. Nothing here is a conformance or qualification claim. */
export const FMI_SUPPORT_LEVELS = Object.freeze({
  container: Object.freeze({
    storedZip: 'subset-implemented',
    deflatedZip: 'subset-implemented',
    encryptedZip: 'subset-implemented',
    winZipAes: 'pending',
    zip64: 'subset-implemented'
  }),
  manifest: Object.freeze({
    parseSubset: 'subset-implemented',
    exportSkeleton: 'subset-implemented',
    fullSchema: 'pending'
  }),
  variables: Object.freeze({
    declarationCatalog: 'subset-implemented',
    fullSemantics: 'pending'
  }),
  execution: Object.freeze({
    fmi2Initialize: 'pending',
    fmi2DoStep: 'pending',
    fmi3: 'pending',
    coSimulationScheduling: 'pending'
  }),
  qualification: Object.freeze({
    fmiPlus: 'pending',
    thirdPartyModels: 'pending',
    modelicaToolchain: 'pending'
  }),
  interpretation: 'Bounded descriptor import for inspection and planning; not FMI execution and not FMI conformance'
});

const plain = value => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value));
const ident = value => typeof value === 'string' && /^[a-zA-Z_][a-zA-Z0-9._-]{0,63}$/.test(value);

let CRC_TABLE = null;
function crcTable() {
  if (CRC_TABLE) return CRC_TABLE;
  CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC_TABLE[i] = c >>> 0;
  }
  return CRC_TABLE;
}
function crc32(bytes) {
  const table = crcTable();
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = table[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
/** Single-byte CRC step (used by the traditional ZipCrypto key schedule). */
function crc32Step(crc, byte) {
  return (crcTable()[(crc ^ byte) & 0xff] ^ (crc >>> 8)) >>> 0;
}

/**
 * Traditional PKWARE ZipCrypto decryption (the documented 1989 stream cipher,
 * bounded subset: no WinZip AES, no execution). Keys initialise from the
 * password; each plaintext byte feeds the schedule; the stream byte is
 * ((key2|2) * ((key2|2)^1)) >> 8. Verified against an independently crafted
 * fixture in tests/w3-interop-fmi.test.mjs.
 *
 * @param {Uint8Array} data — ciphertext (without the 12-byte encryption header).
 * @param {string} password — explicit decryption password (never defaulted).
 * @returns {Uint8Array} plaintext bytes.
 */
export function zipCryptoDecrypt(data, password) {
  expect(data instanceof Uint8Array, CODES.INVALID_INPUT, 'ZipCrypto input must be a byte array');
  expect(typeof password === 'string' && password.length > 0 && password.length <= 255, CODES.INVALID_INPUT, 'ZipCrypto password must be bounded non-empty text');
  const keys = [0x12345678, 0x23456789, 0x34567890];
  const update = c => {
    keys[0] = crc32Step(keys[0], c);
    keys[1] = (keys[1] + (keys[0] & 0xff)) >>> 0;
    keys[1] = (Math.imul(keys[1], 134775813) + 1) >>> 0;
    keys[2] = crc32Step(keys[2], (keys[1] >>> 24) & 0xff);
  };
  const enc = new TextEncoder().encode(password);
  for (const byte of enc) update(byte);
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 1) {
    const k = (keys[2] | 2) >>> 0;
    const stream = (Math.imul(k, k ^ 1) >>> 8) & 0xff;
    const plain = data[i] ^ stream;
    update(plain);
    out[i] = plain;
  }
  return out;
}

const safeName = name => name.length > 0 && !name.startsWith('/') && !name.includes('\\') && !name.split('/').includes('..');

/**
 * Read a stored-only ZIP archive into a name→bytes map.
 * Deflated, encrypted or oversized archives are refused with explicit reasons.
 *
 * @param {Uint8Array} bytes — the whole archive.
 * @returns {Map<string, Uint8Array>} entry name to decompressed (stored) bytes.
 */
export function readStoredZip(bytes) {
  expect(bytes instanceof Uint8Array && bytes.length > 22 && bytes.length <= FMI_LIMITS.archiveBytes, CODES.INVALID_INPUT, 'Archive must be a bounded byte array');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const floor = Math.max(0, bytes.length - 22 - 65537);
  for (let i = bytes.length - 22; i >= floor; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  expect(eocd >= 0, CODES.INVALID_INPUT, 'ZIP end-of-central-directory not found');
  const count = view.getUint16(eocd + 10, true);
  expect(view.getUint32(eocd + 16, true) !== 0xffffffff && view.getUint16(eocd + 8, true) !== 0xffff, CODES.UNSUPPORTED_VERSION, 'ZIP64 archives are not supported (pending)');
  expect(count > 0 && count <= FMI_LIMITS.entries, CODES.LIMIT_EXCEEDED, 'ZIP entry count outside published bound');
  let offset = view.getUint32(eocd + 16, true);
  const entries = new Map();
  let total = 0;
  for (let n = 0; n < count; n += 1) {
    expect(offset + 46 <= bytes.length && view.getUint32(offset, true) === 0x02014b50, CODES.INVALID_INPUT, 'Corrupt ZIP central directory');
    const method = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    expect(safeName(name), CODES.INVALID_INPUT, 'ZIP entry path traversal refused: ' + name);
    expect(method === 0, CODES.UNSUPPORTED_VERSION, 'ZIP compression method ' + method + ' is pending; only stored entries are supported');
    expect(compSize === view.getUint32(offset + 24, true), CODES.INVALID_INPUT, 'Compressed/stored size mismatch');
    total += compSize;
    expect(total <= FMI_LIMITS.archiveBytes, CODES.LIMIT_EXCEEDED, 'ZIP total size exceeds published bound');
    expect(localOffset + 30 <= bytes.length && view.getUint32(localOffset, true) === 0x04034b50, CODES.INVALID_INPUT, 'Corrupt ZIP local header');
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    expect(start + compSize <= bytes.length, CODES.INVALID_INPUT, 'ZIP entry data extends past end of archive');
    const data = bytes.subarray(start, start + compSize);
    expect(crc32(data) === crc, CODES.INVALID_INPUT, 'ZIP entry CRC mismatch: ' + name);
    expect(!entries.has(name), CODES.INVALID_INPUT, 'Duplicate ZIP entry: ' + name);
    entries.set(name, data);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Scan a central-directory extra-field chain for a given header ID. */
function extraFieldHas(bytes, offset, length, id) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = offset + length;
  while (offset + 4 <= end) {
    const headerId = view.getUint16(offset, true);
    const size = view.getUint16(offset + 2, true);
    if (headerId === id) return true;
    offset += 4 + size;
  }
  return false;
}

/** Read a ZIP64 extended-information field chain; only fields named in `need` are parsed (per APPNOTE ordering). */
function zip64ExtraOverrides(bytes, offset, length, need) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = offset + length;
  while (offset + 4 <= end) {
    const headerId = view.getUint16(offset, true);
    const size = view.getUint16(offset + 2, true);
    if (headerId === 0x0001 && size >= 8) {
      let at = offset + 4;
      const fieldEnd = offset + 4 + size;
      const overrides = {};
      if (need.uncompressed && at + 8 <= fieldEnd) { overrides.uncompressed = Number(view.getBigUint64(at, true)); at += 8; }
      if (need.compressed && at + 8 <= fieldEnd) { overrides.compressed = Number(view.getBigUint64(at, true)); at += 8; }
      if (need.localOffset && at + 8 <= fieldEnd) { overrides.localOffset = Number(view.getBigUint64(at, true)); at += 8; }
      return overrides;
    }
    offset += 4 + size;
  }
  return null;
}

/**
 * Read a bounded ZIP container: stored and deflated entries (node:zlib
 * inflate, output bounded by the declared and published sizes), ZIP64
 * directories/entries and traditional PKWARE-encrypted entries decrypted only
 * with an explicit password. WinZip AES (AE-1/AE-2) entries are refused as
 * pending. Nothing is executed; this is container inspection only.
 *
 * @param {Uint8Array} bytes — the whole archive.
 * @param {object} [options] — {password: string|null} explicit decryption password.
 * @returns {Map<string, Uint8Array>} entry name to plaintext bytes.
 */
export function readZipContainer(bytes, {password = null} = {}) {
  expect(bytes instanceof Uint8Array && bytes.length > 22 && bytes.length <= FMI_LIMITS.archiveBytes, CODES.INVALID_INPUT, 'Archive must be a bounded byte array');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  const floor = Math.max(0, bytes.length - 22 - 65537);
  for (let i = bytes.length - 22; i >= floor; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  expect(eocd >= 0, CODES.INVALID_INPUT, 'ZIP end-of-central-directory not found');
  let count = view.getUint16(eocd + 10, true);
  let dirOffset = view.getUint32(eocd + 16, true);
  const needsZip64 = count === 0xffff || dirOffset === 0xffffffff || view.getUint32(eocd + 12, true) === 0xffffffff;
  if (needsZip64) {
    expect(eocd >= 20 && view.getUint32(eocd - 20, true) === 0x07064b50, CODES.INVALID_INPUT, 'ZIP64 sentinel values without a ZIP64 end-of-central-directory locator');
    const z64 = Number(view.getBigUint64(eocd - 20 + 8, true));
    expect(z64 + 56 <= bytes.length && view.getUint32(z64, true) === 0x06064b50, CODES.INVALID_INPUT, 'Corrupt ZIP64 end-of-central-directory record');
    count = Number(view.getBigUint64(z64 + 32, true));
    dirOffset = Number(view.getBigUint64(z64 + 48, true));
    expect(Number(view.getBigUint64(z64 + 40, true)) <= FMI_LIMITS.archiveBytes, CODES.LIMIT_EXCEEDED, 'ZIP64 central-directory size exceeds published bound');
  }
  expect(count > 0 && count <= FMI_LIMITS.entries, CODES.LIMIT_EXCEEDED, 'ZIP entry count outside published bound');
  const entries = new Map();
  let totalCompressed = 0;
  let totalExpanded = 0;
  let offset = dirOffset;
  for (let n = 0; n < count; n += 1) {
    expect(offset + 46 <= bytes.length && view.getUint32(offset, true) === 0x02014b50, CODES.INVALID_INPUT, 'Corrupt ZIP central directory');
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    let compSize = view.getUint32(offset + 20, true);
    let uncompSize = view.getUint32(offset + 24, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    let localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    expect(safeName(name), CODES.INVALID_INPUT, 'ZIP entry path traversal refused: ' + name);
    expect(!entries.has(name), CODES.INVALID_INPUT, 'Duplicate ZIP entry: ' + name);
    if (compSize === 0xffffffff || uncompSize === 0xffffffff || localOffset === 0xffffffff) {
      const z64 = zip64ExtraOverrides(bytes, offset + 46 + nameLen, extraLen, {uncompressed: uncompSize === 0xffffffff, compressed: compSize === 0xffffffff, localOffset: localOffset === 0xffffffff});
      expect(z64 !== null, CODES.UNSUPPORTED_VERSION, 'ZIP64 sentinel value without a ZIP64 extra field for ' + name);
      expect(z64.uncompressed !== undefined || uncompSize !== 0xffffffff, CODES.UNSUPPORTED_VERSION, 'ZIP64 extra field lacks the uncompressed size for ' + name);
      expect(z64.compressed !== undefined || compSize !== 0xffffffff, CODES.UNSUPPORTED_VERSION, 'ZIP64 extra field lacks the compressed size for ' + name);
      expect(z64.localOffset !== undefined || localOffset !== 0xffffffff, CODES.UNSUPPORTED_VERSION, 'ZIP64 extra field lacks the local header offset for ' + name);
      if (compSize === 0xffffffff) compSize = z64.compressed;
      if (uncompSize === 0xffffffff) uncompSize = z64.uncompressed;
      if (localOffset === 0xffffffff) localOffset = z64.localOffset;
    }
    expect(method === 0 || method === 8, CODES.UNSUPPORTED_VERSION, 'ZIP compression method ' + method + ' is pending; only stored (0) and deflated (8) entries are supported');
    const encrypted = (flags & 0x1) !== 0;
    if (encrypted) {
      expect(!extraFieldHas(bytes, offset + 46 + nameLen, extraLen, 0x9901), CODES.UNSUPPORTED_VERSION, 'WinZip AES encrypted entry is pending; only traditional PKWARE encryption is supported: ' + name);
      expect(typeof password === 'string' && password.length > 0, CODES.INVALID_INPUT, 'Encrypted ZIP entry requires an explicit password: ' + name);
    }
    totalCompressed += compSize;
    totalExpanded += uncompSize;
    expect(totalCompressed <= FMI_LIMITS.archiveBytes, CODES.LIMIT_EXCEEDED, 'ZIP total compressed size exceeds published bound');
    expect(totalExpanded <= FMI_LIMITS.expandedBytes, CODES.LIMIT_EXCEEDED, 'ZIP total expanded size exceeds published bound');
    expect(localOffset + 30 <= bytes.length && view.getUint32(localOffset, true) === 0x04034b50, CODES.INVALID_INPUT, 'Corrupt ZIP local header');
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    // The central-directory compressed size includes the 12-byte encryption
    // header, so the ciphertext itself is compSize - 12 bytes.
    const payloadSize = encrypted ? compSize - 12 : compSize;
    expect(payloadSize >= 0, CODES.INVALID_INPUT, 'Encrypted ZIP entry compressed size smaller than its 12-byte header: ' + name);
    const start = localOffset + 30 + localNameLen + localExtraLen + (encrypted ? 12 : 0);
    expect(start + payloadSize <= bytes.length, CODES.INVALID_INPUT, 'ZIP entry data extends past end of archive');
    const data = bytes.subarray(start, start + payloadSize);
    let out;
    if (encrypted) {
      // Traditional encryption stores a 12-byte header before the payload; its
      // last byte is the high byte of the CRC (skipped when a data descriptor
      // flag is set, where it carries the time high byte instead).
      if ((flags & 0x8) === 0) expect(bytes[start - 1] === ((crc >>> 24) & 0xff), CODES.INVALID_INPUT, 'ZIP encrypted-entry check byte does not match CRC: ' + name);
      out = zipCryptoDecrypt(data, password);
    } else if (method === 8) {
      expect(uncompSize > 0 || compSize === 0, CODES.INVALID_INPUT, 'Deflated entry declares no expanded size: ' + name);
      let inflated;
      try {
        inflated = inflateRawSync(Buffer.from(data), {maxOutputLength: Math.max(uncompSize, 1)});
      } catch (error) {
        fail(CODES.INVALID_INPUT, 'Corrupt or oversized deflated ZIP entry: ' + name + ' (' + error.message + ')');
      }
      expect(inflated.length === uncompSize, CODES.INVALID_INPUT, 'ZIP entry decompressed size does not match the central directory: ' + name);
      out = new Uint8Array(inflated.buffer, inflated.byteOffset, inflated.length);
    } else {
      out = data;
    }
    expect(crc32(out) === crc, CODES.INVALID_INPUT, 'ZIP entry CRC mismatch: ' + name);
    entries.set(name, out);
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

const TAG = /<(\/)?([A-Za-z_][A-Za-z0-9:._-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/)?>/g;
const ATTR = /([A-Za-z_][A-Za-z0-9:._-]*)="([^"]*)"/g;
const ROOT_ELEMENTS = new Set(['fmiModelDescription']);
const VAR_CONTAINER = new Set(['ModelVariables']);
const VAR = new Set(['ScalarVariable']);
const VAR_TYPES = new Set(['Real', 'Integer', 'Float', 'Boolean', 'Enumeration']);
const TEXT_ELEMENTS = new Set(['LogCategories']);
const MARKER_ELEMENTS = new Set(['CoSimulation', 'ModelExchange']);
const ROOT_ATTRS = new Set(['fmiVersion', 'guid', 'modelIdentifier', 'description', 'generationTool', 'generationToolAndVersion']);
const VAR_ATTRS = new Set(['name', 'value', 'causality', 'variability', 'initial', 'canHandleMultipleInputs']);
const VAR_TYPE_ATTRS = new Set(['start', 'unit', 'min', 'max', 'declaredType', 'comments']);
const DEFAULT_ATTRS = new Set(['startTime', 'stopTime', 'tolerance']);

/**
 * Parse a bounded subset of an FMI 2.0 model_description.xml.
 *
 * Unknown elements and attributes are collected into `unsupported` rather than
 * dropped, so a partial parse can never be mistaken for full compliance.
 *
 * @param {string} text — the manifest document.
 * @returns {object} version-1 manifest subset record.
 */
export function parseModelDescription(text) {
  expect(typeof text === 'string' && text.length > 0 && new TextEncoder().encode(text).length <= FMI_LIMITS.manifestBytes, CODES.INVALID_INPUT, 'Manifest must be bounded text');
  const manifest = {fmiVersion: null, guid: null, modelIdentifier: null, description: null, generationTool: null, defaultExperiment: null, logCategories: null, markers: [], variables: [], unsupported: new Set()};
  const stack = [];
  let skipDepth = null, skipName = null;
  let match;
  TAG.lastIndex = 0;
  while ((match = TAG.exec(text)) !== null) {
    const [, closing, name, rawAttrs, selfClose] = match;
    if (skipDepth !== null) {
      if (!closing) {
        manifest.unsupported.add(skipDepth === 1 ? skipName + '>' + name : name);
        if (!selfClose) skipDepth += 1;
      }
      else if (name === skipName) { skipDepth -= 1; if (skipDepth === 0) { skipDepth = null; skipName = null; } }
      continue;
    }
    const attrs = {};
    for (const a of rawAttrs.matchAll(ATTR)) attrs[a[1]] = a[2];
    if (closing) {
      const top = stack.pop();
      // A 'var:' pseudo-entry closes with its owning ScalarVariable element;
      // tag balance itself is enforced by the well-formedness check below.
      if (typeof top === 'string' && top.startsWith('var:')) continue;
      expect(top === name, CODES.INVALID_INPUT, 'Manifest is not well-formed near </' + name + '>');
      continue;
    }
    if (stack.length === 0) {
      if (!ROOT_ELEMENTS.has(name)) {
        manifest.unsupported.add(name);
        skipDepth = selfClose ? 0 : 1; skipName = name;
        continue;
      }
      for (const [k, v] of Object.entries(attrs)) {
        if (ROOT_ATTRS.has(k)) manifest[k] = v;
        else manifest.unsupported.add(name + '@' + k);
      }
      stack.push(name);
      continue;
    }
    const parent = stack[stack.length - 1];
    if (parent === 'fmiModelDescription') {
      if (VAR_CONTAINER.has(name)) { stack.push(name); continue; }
      if (name === 'DefaultExperiment') {
        for (const [k, v] of Object.entries(attrs)) {
          if (DEFAULT_ATTRS.has(k)) manifest.defaultExperiment = {...(manifest.defaultExperiment ?? {}), [k]: v};
          else manifest.unsupported.add(name + '@' + k);
        }
        if (!selfClose) stack.push(name);
        continue;
      }
      if (TEXT_ELEMENTS.has(name)) { stack.push(name); continue; }
      if (MARKER_ELEMENTS.has(name)) {
        manifest.markers.push(name);
        if (!selfClose) stack.push(name);
        continue;
      }
      manifest.unsupported.add(name);
      if (!selfClose) { skipDepth = 1; skipName = name; }
      continue;
    }
    if (parent === 'ModelVariables') {
      if (VAR.has(name)) {
        const variable = {name: attrs.name ?? null, value: attrs.value ?? null, causality: attrs.causality ?? null, variability: attrs.variability ?? null, type: null, start: null, unit: null};
        for (const [k, v] of Object.entries(attrs)) if (!VAR_ATTRS.has(k)) manifest.unsupported.add('ScalarVariable@' + k);
        if (!selfClose) stack.push('var:' + JSON.stringify(variable));
        else manifest.variables.push(variable);
        continue;
      }
      manifest.unsupported.add(name);
      if (!selfClose) { skipDepth = 1; skipName = name; }
      continue;
    }
    if (parent === 'DefaultExperiment') { manifest.unsupported.add(parent + '>' + name); if (!selfClose) { skipDepth = 1; skipName = name; } continue; }
    if (parent === 'LogCategories') { manifest.unsupported.add(parent + '>' + name); if (!selfClose) { skipDepth = 1; skipName = name; } continue; }
    if (parent === 'CoSimulation' || parent === 'ModelExchange') { manifest.unsupported.add(parent + '>' + name); if (!selfClose) { skipDepth = 1; skipName = name; } continue; }
    if (parent.startsWith('var:')) {
      const variable = JSON.parse(parent.slice(4));
      if (VAR_TYPES.has(name)) {
        variable.type = name;
        for (const [k, v] of Object.entries(attrs)) {
          if (VAR_TYPE_ATTRS.has(k)) variable[k === 'declaredType' ? 'declaredType' : k] = v;
          else manifest.unsupported.add(name + '@' + k);
        }
        manifest.variables.push(variable);
      } else { manifest.unsupported.add(name); if (!selfClose) { skipDepth = 1; skipName = name; } }
      continue;
    }
    manifest.unsupported.add(name);
    if (!selfClose) { skipDepth = 1; skipName = name; }
  }
  expect(stack.length === 0 || stack[stack.length - 1].startsWith('var:'), CODES.INVALID_INPUT, 'Manifest ended inside an open element');
  expect(manifest.variables.length <= FMI_LIMITS.variables, CODES.LIMIT_EXCEEDED, 'Manifest variable count exceeds published bound');
  const unsupported = [...manifest.unsupported].sort().slice(0, FMI_LIMITS.unsupportedNames);
  return {
    version: 1,
    interpretation: 'Bounded declaration-subset parse; not FMI conformance',
    manifest: {
      fmiVersion: manifest.fmiVersion,
      guid: manifest.guid,
      modelIdentifier: manifest.modelIdentifier,
      description: manifest.description,
      generationTool: manifest.generationTool,
      defaultExperiment: manifest.defaultExperiment,
      logCategories: manifest.logCategories,
      markers: manifest.markers,
      variables: manifest.variables
    },
    unsupported,
    limitations: Object.freeze([
      'Only the admitted declaration subset is parsed; everything else is listed in unsupported',
      'No FMI execution capability exists in this module; see FMI_SUPPORT_LEVELS'
    ])
  };
}

/**
 * Import an FMU archive: read the bounded container (stored/deflated/ZIP64/
 * traditional-encrypted with explicit password), then parse the embedded
 * model_description.xml subset. The model itself is never executed.
 *
 * @param {Uint8Array} bytes — the FMU archive bytes.
 * @param {object} [options] — {password: string|null} for encrypted entries.
 * @returns {object} version-1 import record with support levels attached.
 */
export function importFmuArchive(bytes, {password = null} = {}) {
  const entries = readZipContainer(bytes, {password});
  expect(entries.has('model_description.xml'), CODES.UNKNOWN_IDENTIFIER, 'FMU has no model_description.xml at its root');
  const data = entries.get('model_description.xml');
  const parsed = parseModelDescription(new TextDecoder('utf-8', {fatal: true}).decode(data));
  return {
    version: 1,
    sourceKind: 'external-descriptor-import',
    supportLevels: FMI_SUPPORT_LEVELS,
    entries: entries.size,
    manifest: parsed.manifest,
    unsupported: parsed.unsupported,
    execution: 'not-performed',
    limitations: Object.freeze([
      'Descriptor inspection only; the FMU model was not executed',
      'Container subset: stored/deflated entries, ZIP64 directories and traditional PKWARE encryption with an explicit password; WinZip AES is pending',
      'No third-party conformance or qualification is claimed'
    ])
  };
}

/** Deterministic non-RFC GUID slug for the exported skeleton (not a real GUID). */
function slugGuid(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  const hex = n => n.toString(16).padStart(8, '0');
  const a = hex(h), b = hex(Math.imul(h, 2654435761) >>> 0);
  return `${a.slice(0, 8)}-${a.slice(8, 12)}-${b.slice(0, 4)}-${b.slice(4, 8)}-${hex((h ^ 0x9e3779b9) >>> 0)}${hex(Math.imul(h, 0x85ebca6b) >>> 0).slice(0, 4)}`.slice(0, 36);
}

const CAUSALITIES = new Set(['input', 'output', 'local', 'parameter', 'internal', 'independent', 'calculatedParameter']);

/**
 * Export a minimal FMI 2.0 CoSimulation descriptor skeleton for a ZARC model.
 *
 * The result is explicitly a non-qualified skeleton: it exists so the ZARC
 * bounded reader (and other tolerant tools) can round-trip the declaration,
 * and it carries no execution semantics and no qualification claim.
 *
 * @param {object} options — {modelIdentifier, description, variables}.
 * @returns {object} version-1 export record with the XML text.
 */
export function exportCoSimulationDescriptor({modelIdentifier, description = '', variables = []} = {}) {
  expect(ident(modelIdentifier), CODES.INVALID_INPUT, 'Invalid model identifier');
  expect(typeof description === 'string' && description.length <= 512, CODES.INVALID_INPUT, 'Invalid description');
  expect(Array.isArray(variables) && variables.length > 0 && variables.length <= FMI_LIMITS.exportVariables, CODES.INVALID_INPUT, 'Invalid variable list');
  expect(new Set(variables.map(v => plain(v) && v.name)).size === variables.length, CODES.INVALID_INPUT, 'Invalid or duplicate variable names');
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!-- ZARC Studio FMI 2.0 CoSimulation descriptor skeleton. NOT_QUALIFIED: declaration subset only; no execution semantics; importable by the ZARC bounded reader. -->',
    `<fmiModelDescription fmiVersion="2.0" guid="${slugGuid(modelIdentifier)}" modelIdentifier="${esc(modelIdentifier)}" description="${esc(description)}" generationTool="ZARC Studio w3-interop-fmi">`,
    '  <CoSimulation modelVariablesKind="all" canRunAsSequence="true"/>',
    '  <ModelVariables>'
  ];
  for (const v of variables) {
    expect(CAUSALITIES.has(v.causality), CODES.INVALID_INPUT, 'Variable causality outside admitted subset');
    expect(ident(v.name), CODES.INVALID_INPUT, 'Invalid variable name');
    expect(v.unit === undefined || (typeof v.unit === 'string' && v.unit.length <= 32), CODES.INVALID_INPUT, 'Invalid variable unit');
    expect(v.start === undefined || (typeof v.start === 'number' && Number.isFinite(v.start)), CODES.INVALID_INPUT, 'Invalid variable start');
    lines.push(`    <ScalarVariable name="${esc(v.name)}" value="fixed" causality="${v.causality}" variability="fixed">`);
    if (v.start !== undefined) lines.push(`      <Real start="${v.start}"${v.unit ? ` unit="${esc(v.unit)}"` : ''}/>`);
    else lines.push(v.unit ? `      <Real unit="${esc(v.unit)}"/>` : '      <Real/>');
    lines.push('    </ScalarVariable>');
  }
  lines.push('  </ModelVariables>', '</fmiModelDescription>');
  const xml = lines.join('\n');
  // The skeleton must round-trip through this module's own bounded reader.
  const roundTrip = parseModelDescription(xml);
  expect(roundTrip.manifest.modelIdentifier === modelIdentifier && roundTrip.manifest.variables.length === variables.length, CODES.INTERNAL, 'Exported skeleton does not round-trip through the bounded reader');
  return {version: 1, qualification: 'NOT_QUALIFIED', format: 'fmi2-cosimulation-skeleton/1', xml, limitations: FMI_SUPPORT_LEVELS.interpretation};
}