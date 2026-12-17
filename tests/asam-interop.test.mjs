/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// SIM-030 / SIM-031: draft-level virtual ASAM OSI and XIL surfaces per owner
// decision 3. Bounded synthetic structures only; no conformance claim exists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectOsiWorkspace, createOsiDatasetStore, describeAsamOsiSurface, OSI_SCHEMA, OSI_LIMITS } from '../lab/asam-osi.mjs';
import { createVirtualXilSurface, describeAsamXilSurface, XIL_LIMITS } from '../lab/asam-xil.mjs';

const definitions = [
  { namespace: 'vehicle', schemaVersion: 1, localId: 'Speed', sourceId: 'sim', clockDomain: 'simulation', type: 'number', unit: 'km/h', min: 0, max: 300, staleAfterMs: null },
  { namespace: 'vehicle', schemaVersion: 1, localId: 'Ignition', sourceId: 'sim', clockDomain: 'simulation', type: 'boolean', unit: '1', min: null, max: null, staleAfterMs: null },
  { namespace: 'powertrain', schemaVersion: 1, localId: 'Torque', sourceId: 'sim', clockDomain: 'simulation', type: 'integer', unit: 'Nm', min: -500, max: 500, staleAfterMs: null },
];

test('SIM-030 projects the workspace data model into a synthetic OSI-like structure', () => {
  const document = projectOsiWorkspace({ definitions });
  assert.equal(document.schema, OSI_SCHEMA);
  assert.equal(document.containers.length, 1);
  const dataset = document.containers[0].datasets[0];
  assert.equal(dataset.dids.length, 3);
  assert.equal(dataset.dids[0].datatype, 'Float64');
  assert.equal(dataset.dids[2].datatype, 'Int64');
  assert.match(document.conformance, /NONE/);
});

test('SIM-030 refuses invalid projections and unknown DIDs with stated reasons', () => {
  assert.throws(() => projectOsiWorkspace({ definitions: [] }), /inventory/);
  assert.throws(() => projectOsiWorkspace({ definitions: [{ ...definitions[0], type: 'complex' }] }), /type/);
  const store = createOsiDatasetStore(projectOsiWorkspace({ definitions }));
  assert.throws(() => store.read('DID_9999_Nope'), /Unknown DID/);
  assert.throws(() => store.read(''), /DID identifier/);
});

test('SIM-030 bounded read/write honours datatype and declared range', () => {
  const store = createOsiDatasetStore(projectOsiWorkspace({ definitions }));
  store.write('DID_0000_Speed', 120.5);
  assert.equal(store.read('DID_0000_Speed').value, 120.5);
  assert.throws(() => store.write('DID_0000_Speed', 'fast'), /datatype/);
  assert.throws(() => store.write('DID_0002_Torque', 501), /maximum/);
  assert.throws(() => store.write('DID_0002_Torque', 1.5), /datatype/);
  store.write('DID_0001_Ignition', true);
  assert.equal(store.read('DID_0001_Ignition').value, true);
  assert.equal(store.describe().conformance, 'NONE');
});

test('SIM-030 write budget is bounded and exhausts loudly', () => {
  const store = createOsiDatasetStore(projectOsiWorkspace({ definitions }));
  for (let index = 0; index < OSI_LIMITS.writes; index++) store.write('DID_0000_Speed', index % 300);
  assert.throws(() => store.write('DID_0000_Speed', 1), /budget exhausted/);
});

test('SIM-030 applicability record makes no conformance claim', () => {
  const record = describeAsamOsiSurface();
  assert.equal(record.register, 'STD-028');
  assert.equal(record.draftLevel, true);
  assert.match(record.conformance, /NONE/);
  assert.equal(record.acceptance, 'NOT RUN');
});

const bench = { steps: 0, step() { this.steps++; } };

test('SIM-031 opens bounded bus-measurement channels and acquires triggered samples', () => {
  const surface = createVirtualXilSurface({ bench });
  surface.openChannel({ id: 'ch-speed' });
  surface.publishMeasurement({ id: 'ch-speed', timeMs: 0, value: 10 });
  surface.publishMeasurement({ id: 'ch-speed', timeMs: 10, value: 80 });
  surface.publishMeasurement({ id: 'ch-speed', timeMs: 20, value: 20 });
  surface.configureAcquisition({ id: 'ch-speed', trigger: { kind: 'above', threshold: 50, limit: 8 } });
  const acquisition = surface.acquire({ id: 'ch-speed' });
  assert.equal(acquisition.captured.length, 1);
  assert.equal(acquisition.captured[0].value, 80);
  assert.equal(acquisition.basis, 'VIRTUAL_BENCH_ONLY');
  assert.equal(bench.steps, 1);
  surface.closeChannel('ch-speed');
  assert.equal(surface.describe().channels.length, 0);
});

test('SIM-031 refuses unsupported equipment and invalid triggers with reasons', () => {
  const surface = createVirtualXilSurface({ bench });
  assert.throws(() => surface.openChannel({ id: 'ch', equipment: 'oscilloscope' }), /NOT_SUPPORTED/);
  assert.throws(() => surface.openChannel({ id: 'ch', equipment: 'magic' }), /Unsupported equipment class/);
  surface.openChannel({ id: 'ch' });
  assert.throws(() => surface.openChannel({ id: 'ch' }), /already open/);
  assert.throws(() => surface.configureAcquisition({ id: 'ch', trigger: { kind: 'above' } }), /Threshold/);
  assert.throws(() => surface.configureAcquisition({ id: 'ch', trigger: { kind: 'always', limit: 9999 } }), /Acquisition limit/);
  assert.throws(() => surface.acquire({ id: 'ch' }), /No acquisition trigger/);
  assert.throws(() => surface.publishMeasurement({ id: 'missing', timeMs: 0, value: 1 }), /Unknown channel/);
  assert.throws(() => surface.publishMeasurement({ id: 'ch', timeMs: -1, value: 1 }), /logical milliseconds/);
  assert.throws(() => createVirtualXilSurface({}), /virtual bench/);
});

test('SIM-031 acquisition truncates at the declared limit', () => {
  const surface = createVirtualXilSurface({ bench });
  surface.openChannel({ id: 'ch' });
  for (let index = 0; index < 40; index++) surface.publishMeasurement({ id: 'ch', timeMs: index, value: index });
  surface.configureAcquisition({ id: 'ch', trigger: { kind: 'always', limit: 8 } });
  const acquisition = surface.acquire({ id: 'ch' });
  assert.equal(acquisition.captured.length, 8);
  assert.equal(acquisition.truncated, true);
});

test('SIM-031 applicability record makes no conformance claim', () => {
  const record = describeAsamXilSurface();
  assert.equal(record.register, 'STD-024');
  assert.equal(record.draftLevel, true);
  assert.match(record.conformance, /NONE/);
  assert.ok(record.refusedEquipment.length >= 3);
  assert.equal(record.acceptance, 'NOT RUN');
});

test('sample budgets are bounded constants', () => {
  assert.ok(XIL_LIMITS.channels > 0 && XIL_LIMITS.acquisitionLimit <= 1024);
});