/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * HW-017 Virtual device discovery surface. Discovery enumerates a declared,
 * synthetic device inventory only: every device must be declared before it
 * can be discovered or resolved, undeclared devices and undeclared classes are
 * refused, and physical device discovery is refused outright with the
 * owner-decision reason (decision 12, docs/governance/owner-decisions-2026-12-17.md).
 * No USB stack, host enumeration or physical probe is touched; the inventory
 * is deterministic (sorted by identifier) and bounded. */
import {CODES, expect} from '../core/errors.mjs';

const check = (v, m, code = CODES.INVALID_INPUT) => expect(v, code, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));
const idOK = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(id);

export const DISCOVERY_LIMITS = Object.freeze({devices: 16});
export const DISCOVERY_MODEL_KIND = 'synthetic-device-inventory';
export const VIRTUAL_DEVICE_CLASSES = Object.freeze([
  'virtual-can-adapter', 'virtual-debug-probe', 'virtual-serial-console',
  'virtual-block-storage', 'virtual-network-interface',
]);
export const PHYSICAL_DISCOVERY_REFUSAL =
  'Physical device discovery is refused: physical hardware is excluded by owner decision 12 ' +
  '(docs/governance/owner-decisions-2026-12-17.md); no USB enumeration, probe scan or physical ' +
  'device access is performed or claimed.';

/** Declare a bounded synthetic device inventory. Every device names its
 * virtual target; undeclared classes, duplicates and overruns are refused. */
export function createSyntheticDeviceInventory(spec = {}) {
  check(shape(spec, ['devices'], ['devices']), 'Invalid device inventory specification');
  check(Array.isArray(spec.devices) && spec.devices.length > 0 && spec.devices.length <= DISCOVERY_LIMITS.devices, 'Device inventory limit exceeded');
  const seen = new Set();
  const devices = spec.devices.map(d => {
    check(shape(d, ['id', 'class', 'targetId', 'targetKind'], ['id', 'class', 'targetId']), 'Invalid device entry');
    check(idOK(d.id) && !seen.has(d.id), 'Invalid or duplicate device identifier');
    seen.add(d.id);
    check(VIRTUAL_DEVICE_CLASSES.includes(d.class),
      `Unknown device class '${d.class}'; only the closed virtual device vocabulary is declarable`);
    check(idOK(d.targetId), 'Device requires a virtual target identifier');
    check(d.targetKind === undefined || d.targetKind === 'virtual',
      'Physical devices are refused: ' + PHYSICAL_DISCOVERY_REFUSAL);
    return Object.freeze({id: d.id, class: d.class, targetId: d.targetId, declared: true, modelKind: DISCOVERY_MODEL_KIND});
  });
  return Object.freeze({devices: Object.freeze(devices), modelKind: DISCOVERY_MODEL_KIND,
    execution: 'NOT RUN', acceptance: 'NOT RUN'});
}

/** Deterministic discovery: sorted declared devices plus an honest scope
 * statement. Nothing is probed; discovery reports declarations only. */
export function discoverDevices(inventory) {
  check(inventory && plain(inventory) && Array.isArray(inventory.devices), 'Invalid synthetic device inventory');
  const sorted = [...inventory.devices].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return Object.freeze({
    devices: Object.freeze(sorted.map(d => Object.freeze({...d}))),
    scope: 'Declared synthetic devices only; discovery reports declarations and probes nothing',
    physicalDiscovery: 'REFUSED — ' + PHYSICAL_DISCOVERY_REFUSAL,
    execution: 'NOT RUN', acceptance: 'NOT RUN',
  });
}

/** Resolve one device by identifier. An undeclared or unknown device is
 * refused with unknown-identifier: discovery never invents a device. */
export function resolveDevice(inventory, id) {
  check(inventory && plain(inventory) && Array.isArray(inventory.devices), 'Invalid synthetic device inventory');
  check(typeof id === 'string' && inventory.devices.some(d => d.id === id),
    `Device '${id}' is not declared in the synthetic inventory; undeclared devices are refused`, CODES.UNKNOWN_IDENTIFIER);
  return Object.freeze({...inventory.devices.find(d => d.id === id)});
}

/** Attach one more declared device to an existing inventory. Undeclared
 * classes, duplicates and limit overruns are refused. */
export function attachDevice(inventory, device) {
  check(inventory && plain(inventory) && Array.isArray(inventory.devices), 'Invalid synthetic device inventory');
  check(inventory.devices.length < DISCOVERY_LIMITS.devices, 'Device inventory limit exceeded', CODES.LIMIT_EXCEEDED);
  check(shape(device, ['id', 'class', 'targetId', 'targetKind'], ['id', 'class', 'targetId']), 'Invalid device entry');
  check(idOK(device.id) && !inventory.devices.some(d => d.id === device.id), 'Invalid or duplicate device identifier', CODES.CONFLICT);
  check(VIRTUAL_DEVICE_CLASSES.includes(device.class),
    `Unknown device class '${device.class}'; only the closed virtual device vocabulary is declarable`);
  check(idOK(device.targetId), 'Device requires a virtual target identifier');
  check(device.targetKind === undefined || device.targetKind === 'virtual',
    'Physical devices are refused: ' + PHYSICAL_DISCOVERY_REFUSAL);
  return Object.freeze({...inventory,
    devices: Object.freeze([...inventory.devices,
      Object.freeze({id: device.id, class: device.class, targetId: device.targetId, declared: true, modelKind: DISCOVERY_MODEL_KIND})])});
}

/** Physical discovery is always refused; this entry point exists so callers
 * and tests can pin the refusal, not merely its absence. */
export function discoverPhysicalDevices() {
  check(false, PHYSICAL_DISCOVERY_REFUSAL, CODES.CONFLICT);
}