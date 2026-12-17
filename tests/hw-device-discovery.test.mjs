/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSyntheticDeviceInventory, discoverDevices, resolveDevice, attachDevice, discoverPhysicalDevices, VIRTUAL_DEVICE_CLASSES, DISCOVERY_LIMITS, DISCOVERY_MODEL_KIND, PHYSICAL_DISCOVERY_REFUSAL} from '../lab/hw-device-discovery.mjs';
import {isStudioError} from '../core/errors.mjs';

const inventory = extra => createSyntheticDeviceInventory({devices: [
  {id: 'can-if-0', class: 'virtual-can-adapter', targetId: 'vcu-01'},
  {id: 'probe-0', class: 'virtual-debug-probe', targetId: 'mcu-01'},
], ...extra});
const throws = (fn, code) => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('discovery enumerates the declared synthetic inventory deterministically', () => {
  const report = discoverDevices(inventory());
  assert.deepEqual(report.devices.map(d => d.id), ['can-if-0', 'probe-0']); // sorted, not declaration order
  assert.ok(report.devices.every(d => d.declared === true && d.modelKind === DISCOVERY_MODEL_KIND));
  assert.match(report.scope, /probes nothing/);
  assert.match(report.physicalDiscovery, /REFUSED/);
  assert.equal(report.execution, 'NOT RUN');
});

test('undeclared devices are refused with unknown-identifier', () => {
  const inv = inventory();
  throws(() => resolveDevice(inv, 'mystery-device'), 'unknown-identifier');
  assert.throws(() => resolveDevice(inv, 'nope'), e => e.message.includes('not declared'));
  throws(() => resolveDevice(inv, 42), 'unknown-identifier');
});

test('undeclared device classes and physical devices are refused', () => {
  throws(() => inventory({devices: [{id: 'd', class: 'physical-can-adapter', targetId: 't'}]}), 'invalid-input');
  assert.throws(() => inventory({devices: [{id: 'd', class: 'virtual-can-adapter', targetId: 't', targetKind: 'physical'}]}),
    e => isStudioError(e) && e.message.includes('owner decision 12'));
  throws(() => attachDevice(inventory(), {id: 'd', class: 'usb-thumb-drive', targetId: 't'}), 'invalid-input');
  throws(() => attachDevice(inventory(), {id: 'd', class: 'virtual-can-adapter', targetId: 't', targetKind: 'physical'}), 'invalid-input');
});

test('attach appends declared devices; duplicates and overruns are refused', () => {
  const inv = inventory();
  const next = attachDevice(inv, {id: 'nic-0', class: 'virtual-network-interface', targetId: 'vcu-01'});
  assert.equal(next.devices.length, 3);
  assert.equal(resolveDevice(next, 'nic-0').class, 'virtual-network-interface');
  assert.equal(inv.devices.length, 2, 'original inventory unchanged');
  throws(() => attachDevice(next, {id: 'nic-0', class: 'virtual-network-interface', targetId: 'vcu-01'}), 'conflict');
  const full = createSyntheticDeviceInventory({devices: Array.from({length: DISCOVERY_LIMITS.devices},
    (_, i) => ({id: `d${i}`, class: 'virtual-gpio', targetId: 't'})).map(d => ({...d, class: 'virtual-can-adapter'}))});
  throws(() => attachDevice(full, {id: 'x', class: 'virtual-can-adapter', targetId: 't'}), 'limit-exceeded');
});

test('physical discovery is always refused with the stated reason', () => {
  assert.throws(() => discoverPhysicalDevices(),
    e => isStudioError(e) && e.code === 'conflict' && e.message === PHYSICAL_DISCOVERY_REFUSAL);
});

test('inventory shape, population and class vocabulary are validated', () => {
  assert.deepEqual([...VIRTUAL_DEVICE_CLASSES], ['virtual-can-adapter', 'virtual-debug-probe', 'virtual-serial-console', 'virtual-block-storage', 'virtual-network-interface']);
  throws(() => createSyntheticDeviceInventory({devices: []}), 'invalid-input');
  throws(() => createSyntheticDeviceInventory({devices: Array.from({length: DISCOVERY_LIMITS.devices + 1},
    (_, i) => ({id: `d${i}`, class: 'virtual-can-adapter', targetId: 't'}))}), 'invalid-input');
  throws(() => createSyntheticDeviceInventory({devices: [{id: 'dup', class: 'virtual-can-adapter', targetId: 't'}, {id: 'dup', class: 'virtual-can-adapter', targetId: 't'}]}), 'invalid-input');
  throws(() => createSyntheticDeviceInventory({devices: [{id: 'd', class: 'virtual-can-adapter'}]}), 'invalid-input');
  throws(() => createSyntheticDeviceInventory({}), 'invalid-input');
  throws(() => resolveDevice({devices: 'not-a-list'}, 'x'), 'invalid-input');
});