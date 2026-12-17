/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync} from 'node:zlib';
import {FMI_LIMITS, FMI_SUPPORT_LEVELS, readStoredZip, readZipContainer, zipCryptoDecrypt, parseModelDescription, importFmuArchive, exportCoSimulationDescriptor} from '../lab/w3-interop-fmi.mjs';

// A minimal stored-only ZIP writer, independent of the module under test.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) { let c = i; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; }
  return t;
})();
function crc32(bytes) { let crc = 0xffffffff; for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8); return (crc ^ 0xffffffff) >>> 0; }
function writeStoredZip(entries, {method = 0} = {}) {
  const enc = new TextEncoder();
  const local = [], central = [];
  let offset = 0;
  for (const {name, bytes} of entries) {
    const nameB = enc.encode(name);
    const crc = crc32(bytes);
    const head = new Uint8Array(30 + nameB.length);
    const hv = new DataView(head.buffer);
    hv.setUint32(0, 0x04034b50, true); hv.setUint16(4, 20, true); hv.setUint16(8, method, true);
    hv.setUint32(14, crc, true); hv.setUint32(18, bytes.length, true); hv.setUint32(22, bytes.length, true);
    hv.setUint16(26, nameB.length, true);
    head.set(nameB, 30);
    local.push(head, bytes);
    const cent = new Uint8Array(46 + nameB.length);
    const cv = new DataView(cent.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, bytes.length, true); cv.setUint32(24, bytes.length, true);
    cv.setUint16(28, nameB.length, true); cv.setUint32(42, offset, true);
    cent.set(nameB, 46);
    central.push(cent);
    offset += head.length + bytes.length;
  }
  const directorySize = central.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, directorySize, true); ev.setUint32(16, offset, true);
  return new Uint8Array([...local, ...central, eocd].flatMap(b => [...b]));
}

// Independent encrypt-side ZipCrypto writer (PKWARE documented schedule), used
// only to build test fixtures; the module under test never shares code with it.
function zipCryptoEncrypt(plain, password) {
  const step = (crcValue, byte) => (CRC_TABLE[(crcValue ^ byte) & 0xff] ^ (crcValue >>> 8)) >>> 0;
  const keys = [0x12345678, 0x23456789, 0x34567890];
  const update = byte => {
    keys[0] = step(keys[0], byte);
    keys[1] = (keys[1] + (keys[0] & 0xff)) >>> 0;
    keys[1] = (Math.imul(keys[1], 134775813) + 1) >>> 0;
    keys[2] = step(keys[2], (keys[1] >>> 24) & 0xff);
  };
  for (const byte of new TextEncoder().encode(password)) update(byte);
  const out = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i += 1) {
    const k = (keys[2] | 2) >>> 0;
    const stream = (Math.imul(k, k ^ 1) >>> 8) & 0xff;
    out[i] = plain[i] ^ stream;
    update(plain[i]);
  }
  return out;
}

// Deterministic 11-byte pseudo-random encryption header (reader skips it; the
// 12th byte must carry the high byte of the entry CRC).
function encryptionHeader(crc) {
  let state = 0x9e3779b9;
  const head = new Uint8Array(12);
  for (let i = 0; i < 11; i += 1) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    head[i] = (state >>> 16) & 0xff;
  }
  head[11] = (crc >>> 24) & 0xff;
  return head;
}

// General container writer: stored/deflated payloads, optional central-directory
// extra field and optional traditional PKWARE encryption with a fixed password.
function writeContainerZip(entries, {method = 0, flags = 0, extra = null, encryptWith = null} = {}) {
  const useFlags = flags | (encryptWith !== null ? 0x0001 : 0);
  const enc = new TextEncoder();
  const local = [], central = [];
  let offset = 0;
  for (const {name, bytes} of entries) {
    const nameB = enc.encode(name);
    const crc = crc32(bytes);
    let payload = bytes;
    let compSize = bytes.length;
    if (method === 8) {
      payload = new Uint8Array(deflateRawSync(Buffer.from(bytes)));
      compSize = payload.length;
    }
    if (encryptWith !== null) {
      const head = encryptionHeader(crc);
      const cipher = zipCryptoEncrypt(bytes, encryptWith);
      payload = new Uint8Array([...head, ...cipher]);
      compSize = payload.length;
    }
    const head = new Uint8Array(30 + nameB.length);
    const hv = new DataView(head.buffer);
    hv.setUint32(0, 0x04034b50, true); hv.setUint16(4, 20, true); hv.setUint16(6, useFlags, true); hv.setUint16(8, method, true);
    hv.setUint32(14, crc, true); hv.setUint32(18, compSize, true); hv.setUint32(22, bytes.length, true);
    hv.setUint16(26, nameB.length, true);
    local.push(head, payload);
    const extraB = extra ?? new Uint8Array(0);
    const cent = new Uint8Array(46 + nameB.length + extraB.length);
    const cv = new DataView(cent.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, useFlags, true); cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, compSize, true); cv.setUint32(24, bytes.length, true);
    cv.setUint16(28, nameB.length, true); cv.setUint16(30, extraB.length, true); cv.setUint16(32, 0, true);
    cv.setUint32(42, offset, true);
    cent.set(nameB, 46); cent.set(extraB, 46 + nameB.length);
    central.push(cent);
    offset += head.length + payload.length;
  }
  const directorySize = central.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, directorySize, true); ev.setUint32(16, offset, true);
  return new Uint8Array([...local, ...central, eocd].flatMap(b => [...b]));
}

// ZIP64 stored writer: central-directory sentinels + 0x0001 extra fields +
// ZIP64 EOCD record + locator + sentinel 32-bit EOCD.
function writeZip64StoredZip(entries) {
  const enc = new TextEncoder();
  const local = [], central = [];
  let offset = 0;
  for (const {name, bytes} of entries) {
    const nameB = enc.encode(name);
    const crc = crc32(bytes);
    const head = new Uint8Array(30 + nameB.length);
    const hv = new DataView(head.buffer);
    hv.setUint32(0, 0x04034b50, true); hv.setUint16(4, 45, true); hv.setUint16(8, 0, true);
    hv.setUint32(14, crc, true); hv.setUint32(18, bytes.length, true); hv.setUint32(22, bytes.length, true);
    hv.setUint16(26, nameB.length, true);
    head.set(nameB, 30);
    local.push(head, bytes);
    // ZIP64 extra field: uncompressed(8) + compressed(8) + local offset(8).
    const extra = new Uint8Array(28);
    const xv = new DataView(extra.buffer);
    xv.setUint16(0, 0x0001, true); xv.setUint16(2, 24, true);
    xv.setBigUint64(4, BigInt(bytes.length), true);
    xv.setBigUint64(12, BigInt(bytes.length), true);
    xv.setBigUint64(20, BigInt(offset), true);
    const cent = new Uint8Array(46 + nameB.length + extra.length);
    const cv = new DataView(cent.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 45, true); cv.setUint16(6, 45, true); cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, 0xffffffff, true); cv.setUint32(24, 0xffffffff, true);
    cv.setUint16(28, nameB.length, true); cv.setUint16(30, extra.length, true); cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true); cv.setUint32(38, 0, true);
    cv.setUint32(42, 0xffffffff, true);
    cent.set(nameB, 46); cent.set(extra, 46 + nameB.length);
    central.push(cent);
    offset += head.length + bytes.length;
  }
  const directorySize = central.reduce((n, c) => n + c.length, 0);
  const z64 = new Uint8Array(56);
  const zv = new DataView(z64.buffer);
  zv.setUint32(0, 0x06064b50, true); zv.setUint32(4, 44, true);
  zv.setUint16(12, 45, true); zv.setUint16(14, 45, true);
  zv.setBigUint64(24, BigInt(entries.length), true); zv.setBigUint64(32, BigInt(entries.length), true);
  zv.setBigUint64(40, BigInt(directorySize), true); zv.setBigUint64(48, BigInt(offset), true);
  const locator = new Uint8Array(20);
  const lv = new DataView(locator.buffer);
  lv.setUint32(0, 0x07064b50, true); lv.setUint32(4, 0, true);
  lv.setBigUint64(8, BigInt(offset + directorySize), true); lv.setUint32(16, 1, true);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, 0xffff, true); ev.setUint16(10, 0xffff, true);
  ev.setUint32(12, 0xffffffff, true); ev.setUint32(16, 0xffffffff, true);
  return new Uint8Array([...local, ...central, z64, locator, eocd].flatMap(b => [...b]));
}

// Conformance fixture: encrypted ZIP crafted independently in Python from the
// documented PKWARE schedule (password 'w4-fixture-pw'), never by the module.
const ENCRYPTED_FIXTURE_B64 = 'UEsDBBQAAQAAAAAhAAD0HYgP/wEAAPMBAAAVAAAAbW9kZWxfZGVzY3JpcHRpb24ueG1s0CaZrJkFNAGpKtkPVtX218hMU9AW8keALcR19dkNUcfb0s1XO67vuOe4nIogkxsZgZQEHXhQmRj16denoHNy2ceQqK1gxOjnSdBy2Sa8oYQzxfnozTBNRRb8hL2FFzGPfzMGMEBKEXr5C1w4urPa23qkEw4wdr4zGAScUgbSPlwefOW1dDIA38oEPqmq67Irgufj/sig1tyqpCGYTaTOzzc83EPl8z9ndOp2PGwpVXXTJ/yF9Ro3JuVkHNJpi7jyw4/AtYWegeTLE9tTRmCBu9/rumnfS4ohkfcpt7Mc6QoEW1kgK3hoEeNUU25y9y/0y6uqYW2GuB3nw146FV4x9W3Qbml6rUIsxMl+VepV0jmx1ddrJvosUwgreDzj5EZUGoO/mgRYgS7riGUW3SYEXCORGHdMZZdvuYXg0gyhuZlQ6caYF5E6NxoOfrC5Uywoi6O3dLpS9pLXplmkpybNnKloaXluAXQq9r1oQpG/LZ+/tgtNgtakWyRRpZCzCzxaaHUkaS425Mx+Zt7wQECyJbB5OivqXE5chcAggzEQ2+n8vmgKWNGMuSfBYvjzlLO/ie+HUD4MJ+gparSYd4GFw/jIByYVXC2Xxv3IzBNFaLABd5cU90VXxxwydPn7Mq/52qUiR/3OVKQDon0eK6jJtAfxQ5IHSZljJ3+elBkIwFBLAQIUABQAAQAAAAAhAAD0HYgP/wEAAPMBAAAVAAAAAAAAAAAAAAAAAAAAAABtb2RlbF9kZXNjcmlwdGlvbi54bWxQSwUGAAAAAAEAAQBDAAAAMgIAAAAA';
const ENCRYPTED_FIXTURE = Uint8Array.from(Buffer.from(ENCRYPTED_FIXTURE_B64, 'base64'));

const MANIFEST = `<?xml version="1.0" encoding="UTF-8"?>
<fmiModelDescription fmiVersion="2.0" guid="11111111-2222-3333-4444-555555555555" modelIdentifier="ZarcToy" description="bounded test fixture" generationTool="ZARC test">
  <CoSimulation modelVariablesKind="all" canRunAsSequence="true"/>
  <DefaultExperiment startTime="0.0" stopTime="1.0" tolerance="1e-6"/>
  <ModelVariables>
    <ScalarVariable name="throttle" value="parameter" causality="input" variability="tunable">
      <Real start="0.0" unit="1"/>
    </ScalarVariable>
    <ScalarVariable name="speed" value="calculated" causality="output" variability="continuous">
      <Real unit="m/s"/>
    </ScalarVariable>
    <ScalarVariable name="gear" value="fixed" causality="local">
      <Integer min="1" max="6"/>
    </ScalarVariable>
  </ModelVariables>
  <Animations>
    <Geometry name="g"/>
  </Animations>
</fmiModelDescription>`;

test('bounded manifest subset parse extracts the admitted declaration only', () => {
  const parsed = parseModelDescription(MANIFEST);
  assert.equal(parsed.manifest.fmiVersion, '2.0');
  assert.equal(parsed.manifest.modelIdentifier, 'ZarcToy');
  assert.equal(parsed.manifest.guid, '11111111-2222-3333-4444-555555555555');
  assert.deepEqual(parsed.manifest.markers, ['CoSimulation']);
  assert.deepEqual(parsed.manifest.defaultExperiment, {startTime: '0.0', stopTime: '1.0', tolerance: '1e-6'});
  assert.equal(parsed.manifest.variables.length, 3);
  const speed = parsed.manifest.variables.find(v => v.name === 'speed');
  assert.equal(speed.causality, 'output');
  assert.equal(speed.type, 'Real');
  assert.equal(speed.unit, 'm/s');
  // The subset boundary is recorded, never silently ignored.
  assert.ok(parsed.unsupported.includes('Animations'));
  assert.ok(parsed.unsupported.includes('Animations>Geometry'));
  assert.match(parsed.interpretation, /not FMI conformance/);
});

test('stored-only container import round-trips the embedded manifest', () => {
  const archive = writeStoredZip([
    {name: 'model_description.xml', bytes: new TextEncoder().encode(MANIFEST)},
    {name: 'binaries/x64/linux/libZarcToy.so', bytes: new Uint8Array([0, 1, 2, 3])}
  ]);
  const imported = importFmuArchive(archive);
  assert.equal(imported.version, 1);
  assert.equal(imported.manifest.modelIdentifier, 'ZarcToy');
  assert.equal(imported.entries, 2);
  assert.equal(imported.execution, 'not-performed');
  assert.equal(imported.supportLevels.execution.fmi2DoStep, 'pending');
});

test('deflated, corrupt and traversal archives are refused with explicit reasons', () => {
  const deflated = writeStoredZip([{name: 'model_description.xml', bytes: new TextEncoder().encode(MANIFEST)}], {method: 8});
  assert.throws(() => readStoredZip(deflated), /pending; only stored entries/);
  const broken = writeStoredZip([{name: 'model_description.xml', bytes: new TextEncoder().encode(MANIFEST)}]);
  // First entry data starts at 30 + len('model_description.xml'); corrupt a data byte.
  broken[30 + 'model_description.xml'.length + 10] ^= 0xff;
  assert.throws(() => readStoredZip(broken), /CRC mismatch/);
  const traversal = writeStoredZip([{name: '../escape.xml', bytes: new Uint8Array([1])}]);
  assert.throws(() => readStoredZip(traversal), /traversal/);
  assert.throws(() => readStoredZip(new Uint8Array(40)), /end-of-central-directory/);
  assert.throws(() => importFmuArchive(writeStoredZip([{name: 'readme.txt', bytes: new Uint8Array([1])}])), /no model_description.xml/);
});

test('deflated entries decompress through the bounded container reader', () => {
  const plain = new TextEncoder().encode(MANIFEST);
  const archive = writeContainerZip([
    {name: 'model_description.xml', bytes: plain},
    {name: 'binaries/x64/linux/libZarcToy.so', bytes: new Uint8Array(4096).fill(7)}
  ], {method: 8});
  const entries = readZipContainer(archive);
  assert.equal(entries.size, 2);
  assert.deepEqual(entries.get('model_description.xml'), plain);
  assert.equal(entries.get('binaries/x64/linux/libZarcToy.so').length, 4096);
  const imported = importFmuArchive(archive);
  assert.equal(imported.manifest.modelIdentifier, 'ZarcToy');
  assert.equal(imported.execution, 'not-performed');
});

test('ZIP64 directories and entries are parsed from sentinels and extra fields', () => {
  const plain = new TextEncoder().encode(MANIFEST);
  const archive = writeZip64StoredZip([
    {name: 'model_description.xml', bytes: plain},
    {name: 'readme.txt', bytes: new Uint8Array([1, 2, 3])}
  ]);
  const entries = readZipContainer(archive);
  assert.equal(entries.size, 2);
  assert.deepEqual(entries.get('model_description.xml'), plain);
  const imported = importFmuArchive(archive);
  assert.equal(imported.manifest.modelIdentifier, 'ZarcToy');
  // A ZIP64 sentinel without the matching extra field is refused, not guessed.
  const truncated = Uint8Array.from(archive);
  const tv = new DataView(truncated.buffer, truncated.byteOffset, truncated.byteLength);
  let centralStart = -1;
  for (let i = 0; i + 4 <= truncated.length; i += 1) {
    if (tv.getUint32(i, true) === 0x02014b50) { centralStart = i; break; }
  }
  assert.ok(centralStart > 0);
  // Overwrite the 0x0001 extra-field header ID of the first central entry with
  // an unknown ID so the sentinel loses its override source.
  const extraAt = centralStart + 46 + 'model_description.xml'.length;
  truncated[extraAt] = 0x77;
  truncated[extraAt + 1] = 0x77;
  assert.throws(() => readZipContainer(truncated), /without a ZIP64 extra field/);
});

test('encrypted entries decrypt only with an explicit password and refuse WinZip AES', () => {
  // Independently crafted Python fixture (documented PKWARE schedule).
  const imported = importFmuArchive(ENCRYPTED_FIXTURE, {password: 'w4-fixture-pw'});
  assert.equal(imported.manifest.modelIdentifier, 'ZarcEnc');
  assert.equal(imported.execution, 'not-performed');
  // Wrong password yields garbage plaintext, caught by the CRC check (the
  // header check byte is stored in clear, so it cannot catch a bad password).
  assert.throws(() => importFmuArchive(ENCRYPTED_FIXTURE, {password: 'wrong-password'}), /CRC mismatch/);
  // Missing password is refused explicitly.
  assert.throws(() => importFmuArchive(ENCRYPTED_FIXTURE), /explicit password/);
  // Round-trip through the test-side encryptor.
  const plain = new TextEncoder().encode(MANIFEST);
  const archive = writeContainerZip([{name: 'model_description.xml', bytes: plain}], {encryptWith: 'round-trip-pw'});
  const entries = readZipContainer(archive, {password: 'round-trip-pw'});
  assert.deepEqual(entries.get('model_description.xml'), plain);
  assert.throws(() => readZipContainer(archive, {password: 'other'}), /CRC mismatch/);
  // zipCryptoDecrypt is exported for bounded reuse and matches the round-trip.
  assert.deepEqual(zipCryptoDecrypt(zipCryptoEncrypt(plain, 'k'), 'k'), plain);
  // WinZip AES (0x9901 extra field) is pending, never silently parsed.
  // Field layout: headerId(2)=0x9901, dataSize(2)=7, version(2)=1, vendor(2)="AE", strength(1)=1, method(2)=8.
  const aesExtra = new Uint8Array([0x01, 0x99, 0x07, 0x00, 0x01, 0x00, 0x45, 0x41, 0x01, 0x08, 0x00]);
  const aes = writeContainerZip([{name: 'model_description.xml', bytes: plain}], {flags: 0x0001, extra: aesExtra, encryptWith: 'aes-pw'});
  assert.throws(() => readZipContainer(aes, {password: 'aes-pw'}), /WinZip AES .* pending/);
});

test('unknown compression methods and oversized inflation are refused with bounds', () => {
  const plain = new TextEncoder().encode(MANIFEST);
  // Method 12 (bzip2) is outside the admitted subset.
  const bzip2 = writeContainerZip([{name: 'model_description.xml', bytes: plain}], {method: 12});
  assert.throws(() => readZipContainer(bzip2), /compression method 12 is pending/);
  // A deflated entry whose real output exceeds its declared size is refused.
  const bombPlain = new Uint8Array(200_000); // highly compressible
  const lying = writeContainerZip([{name: 'model_description.xml', bytes: bombPlain}], {method: 8});
  // Overwrite the central-directory uncompressed size with a small lie.
  const view = new DataView(lying.buffer, lying.byteOffset, lying.byteLength);
  let centralAt = -1;
  for (let i = 0; i + 4 <= lying.length; i += 1) {
    if (view.getUint32(i, true) === 0x02014b50) { centralAt = i; break; }
  }
  assert.ok(centralAt > 0);
  view.setUint32(centralAt + 24, 10, true);
  assert.throws(() => readZipContainer(lying), /Corrupt or oversized deflated ZIP entry/);
  // Entry count bound is enforced through the container reader too.
  const many = Array.from({length: FMI_LIMITS.entries + 1}, (_, i) => ({name: 'e' + i + '.txt', bytes: new Uint8Array([i & 0xff])}));
  assert.throws(() => readZipContainer(writeContainerZip(many)), /entry count outside published bound/);
});

test('exported skeleton is NOT_QUALIFIED and round-trips through the bounded reader', () => {
  const exported = exportCoSimulationDescriptor({
    modelIdentifier: 'ZarcExported',
    description: 'round-trip fixture',
    variables: [
      {name: 'throttle', causality: 'input', unit: '1', start: 0},
      {name: 'speed', causality: 'output', unit: 'm/s'}
    ]
  });
  assert.equal(exported.qualification, 'NOT_QUALIFIED');
  assert.match(exported.xml, /fmiVersion="2.0"/);
  assert.match(exported.xml, /canRunAsSequence="true"/);
  const archive = writeStoredZip([{name: 'model_description.xml', bytes: new TextEncoder().encode(exported.xml)}]);
  const imported = importFmuArchive(archive);
  assert.equal(imported.manifest.modelIdentifier, 'ZarcExported');
  assert.deepEqual(imported.manifest.variables.map(v => [v.name, v.causality]), [['throttle', 'input'], ['speed', 'output']]);
});

test('export refuses invalid identifiers, causalities and oversized variable lists', () => {
  assert.throws(() => exportCoSimulationDescriptor({modelIdentifier: '../bad', variables: [{name: 'x', causality: 'input'}]}), /identifier/);
  assert.throws(() => exportCoSimulationDescriptor({modelIdentifier: 'Ok', variables: [{name: 'x', causality: 'teleport'}]}), /causality/);
  assert.throws(() => exportCoSimulationDescriptor({modelIdentifier: 'Ok', variables: []}), /variable list/);
  const many = Array.from({length: FMI_LIMITS.exportVariables + 1}, (_, i) => ({name: 'v' + i, causality: 'local'}));
  assert.throws(() => exportCoSimulationDescriptor({modelIdentifier: 'Ok', variables: many}), /variable list/);
});

test('support levels state pending truthfully for every execution capability', () => {
  for (const level of Object.values(FMI_SUPPORT_LEVELS.execution)) assert.equal(level, 'pending');
  for (const level of Object.values(FMI_SUPPORT_LEVELS.qualification)) assert.equal(level, 'pending');
  assert.equal(FMI_SUPPORT_LEVELS.container.deflatedZip, 'subset-implemented');
  assert.equal(FMI_SUPPORT_LEVELS.container.storedZip, 'subset-implemented');
  assert.equal(FMI_SUPPORT_LEVELS.container.zip64, 'subset-implemented');
  assert.equal(FMI_SUPPORT_LEVELS.container.encryptedZip, 'subset-implemented');
  assert.equal(FMI_SUPPORT_LEVELS.container.winZipAes, 'pending');
  assert.match(FMI_SUPPORT_LEVELS.interpretation, /not FMI execution/);
});