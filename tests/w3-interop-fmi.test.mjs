/* SPDX-License-Identifier: Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FMI_LIMITS, FMI_SUPPORT_LEVELS, readStoredZip, parseModelDescription, importFmuArchive, exportCoSimulationDescriptor} from '../lab/w3-interop-fmi.mjs';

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
  assert.equal(FMI_SUPPORT_LEVELS.container.deflatedZip, 'pending');
  assert.equal(FMI_SUPPORT_LEVELS.container.storedZip, 'subset-implemented');
  assert.match(FMI_SUPPORT_LEVELS.interpretation, /not FMI execution/);
});