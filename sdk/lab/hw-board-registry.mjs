/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * HW-019 Board-description registry: a versioned, SHA-pinned registry of
 * synthetic board descriptions (id, SoC class, memory map, peripherals) that
 * backs the virtual hardware adapters (HW-005, HW-007, HW-008, HW-009). Every
 * entry is virtual planning metadata labelled synthetic; no physical board is
 * described, probed or qualified, vendor qualification stays NOT QUALIFIED,
 * and physical board claims are refused (owner decision 12,
 * docs/governance/owner-decisions-2026-12-17.md). Pins are SHA-256 over the
 * canonical JSON form of each description, so a reviewer can re-derive them
 * independently of this module. Registries are immutable: every change returns
 * a new frozen registry with a bumped version. */
import {CODES, expect} from '../core/errors.mjs';
import {sortedMemberNames} from '../core/canonical-order.mjs';
import {sha256Hex} from './adas-sha256.mjs';

const check = (v, m, code = CODES.INVALID_INPUT) => expect(v, code, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));
const idOK = id => typeof id === 'string' && /^[a-z0-9][a-z0-9._-]{0,47}$/.test(id);

export const BOARD_LIMITS = Object.freeze({boards: 16, memoryRegions: 16, peripherals: 32, maxVersion: 4096});
export const BOARD_REGISTRY_SCHEMA = 'zarc-studio.board-registry/1';
export const BOARD_MODEL_KIND = 'synthetic-board-description';
export const VENDOR_QUALIFICATION = 'NOT QUALIFIED';
export const MEMORY_KINDS = Object.freeze(['ram', 'flash', 'peripheral']);
export const ENDIANNESSES = Object.freeze(['little', 'big']);
// Closed SoC-class vocabulary; classes never establish compatibility with
// another class (docs/hardware-compatibility-inventory.md).
export const SOC_CLASSES = Object.freeze({
  'arm-a': ['cortex-a53', 'cortex-a72', 'cortex-a78ae'],
  'arm-m': ['cortex-m3', 'cortex-m4', 'cortex-m7', 'cortex-m33'],
  'arm-r': ['cortex-r5', 'cortex-r52'],
  'riscv32': ['generic-rv32'],
  'riscv64': ['generic-rv64'],
  'x86-64': ['x86-64', 'x86-64-v2', 'x86-64-v3'],
});
export const PERIPHERAL_CLASSES = Object.freeze(['uart', 'can', 'gpio', 'pwm', 'adc', 'timer', 'ethernet', 'usb', 'i2c', 'spi', 'watchdog']);

/** Deterministic canonical JSON: object members in OAIF `core.md:26` order
 * (Unicode code point), arrays keep order. Pins and equality checks compare
 * canonical strings, never key order. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalJson).join(',') + ']';
  return '{' + sortedMemberNames(value).map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') + '}';
}

function normalizeRegion(region, seenNames) {
  check(shape(region, ['name', 'baseKiB', 'sizeKiB', 'kind']), 'Invalid memory region');
  check(typeof region.name === 'string' && /^[a-z0-9][a-z0-9._-]{0,31}$/.test(region.name) && !seenNames.has(region.name), 'Invalid or duplicate memory region name');
  seenNames.add(region.name);
  check(Number.isSafeInteger(region.baseKiB) && region.baseKiB >= 0 && region.baseKiB <= 2 ** 32, 'Invalid region base');
  check(Number.isSafeInteger(region.sizeKiB) && region.sizeKiB >= 1 && region.sizeKiB <= 2 ** 32, 'Invalid region size');
  check(MEMORY_KINDS.includes(region.kind), 'Unknown memory region kind');
  return {name: region.name, baseKiB: region.baseKiB, sizeKiB: region.sizeKiB, kind: region.kind};
}

/** Validate one synthetic board description. Physical or vendor-qualified
 * claims are refused with the owner-decision reason; the registry never
 * admits a board it cannot describe honestly. */
export function normalizeBoardDescription(description) {
  check(shape(description, ['id', 'socClass', 'memory', 'peripherals', 'targetKind', 'vendorQualification'],
    ['id', 'socClass', 'memory', 'peripherals', 'targetKind']), 'Invalid board description');
  check(idOK(description.id), 'Invalid board identifier');
  check(description.targetKind === 'virtual',
    'Physical board descriptions are refused: physical hardware is excluded by owner decision 12 (docs/governance/owner-decisions-2026-12-17.md); HW-011 and HW-026 remain open');
  if (description.vendorQualification !== undefined)
    check(description.vendorQualification === VENDOR_QUALIFICATION, 'Vendor qualification claims are refused; every board stays NOT QUALIFIED');
  const soc = description.socClass;
  check(shape(soc, ['isa', 'core', 'mmu', 'endianness']), 'Invalid SoC class');
  check(Object.hasOwn(SOC_CLASSES, soc.isa) && SOC_CLASSES[soc.isa].includes(soc.core), 'Unknown SoC class or core');
  check(typeof soc.mmu === 'boolean', 'SoC MMU flag must be boolean');
  check(ENDIANNESSES.includes(soc.endianness), 'Unknown endianness');
  check(shape(description.memory, ['regions']), 'Invalid memory map');
  check(Array.isArray(description.memory.regions) && description.memory.regions.length > 0
    && description.memory.regions.length <= BOARD_LIMITS.memoryRegions, 'Memory region limit exceeded');
  const names = new Set(), regions = description.memory.regions.map(r => normalizeRegion(r, names));
  for (let i = 0; i < regions.length; i++)
    for (let j = i + 1; j < regions.length; j++) {
      const a = regions[i], b = regions[j];
      check(a.baseKiB + a.sizeKiB <= b.baseKiB || b.baseKiB + b.sizeKiB <= a.baseKiB, 'Overlapping memory regions');
    }
  check(Array.isArray(description.peripherals) && description.peripherals.length <= BOARD_LIMITS.peripherals, 'Peripheral limit exceeded');
  check(description.peripherals.every(p => PERIPHERAL_CLASSES.includes(p)), 'Unknown peripheral class');
  check(new Set(description.peripherals).size === description.peripherals.length, 'Duplicate peripheral class');
  return Object.freeze({
    id: description.id,
    socClass: Object.freeze({isa: soc.isa, core: soc.core, mmu: soc.mmu, endianness: soc.endianness}),
    memory: Object.freeze({regions: Object.freeze(regions.map(r => Object.freeze(r)))}),
    peripherals: Object.freeze([...description.peripherals]),
    targetKind: 'virtual', vendorQualification: VENDOR_QUALIFICATION, modelKind: BOARD_MODEL_KIND,
    execution: 'NOT RUN', acceptance: 'NOT RUN',
  });
}

export function boardPin(description) {
  return sha256Hex(canonicalJson(description));
}

/** Synthetic seed inventory. These describe no real board, product or
 * revision; they exist so adapters have honest virtual boards to bind to. */
export const SYNTHETIC_BOARD_DESCRIPTIONS = Object.freeze([
  normalizeBoardDescription({id: 'synthetic-cortex-a78ae-vehicle-computer', targetKind: 'virtual',
    socClass: {isa: 'arm-a', core: 'cortex-a78ae', mmu: true, endianness: 'little'},
    memory: {regions: [{name: 'dram', baseKiB: 0, sizeKiB: 4194304, kind: 'ram'}, {name: 'boot-flash', baseKiB: 4194304, sizeKiB: 16384, kind: 'flash'}]},
    peripherals: ['uart', 'can', 'ethernet', 'usb', 'gpio', 'timer']}),
  normalizeBoardDescription({id: 'synthetic-cortex-r52-automotive-mcu', targetKind: 'virtual',
    socClass: {isa: 'arm-r', core: 'cortex-r52', mmu: true, endianness: 'little'},
    memory: {regions: [{name: 'sram', baseKiB: 0, sizeKiB: 2048, kind: 'ram'}, {name: 'code-flash', baseKiB: 2048, sizeKiB: 4096, kind: 'flash'}]},
    peripherals: ['uart', 'can', 'gpio', 'pwm', 'watchdog', 'timer']}),
  normalizeBoardDescription({id: 'synthetic-cortex-m7-automotive-mcu', targetKind: 'virtual',
    socClass: {isa: 'arm-m', core: 'cortex-m7', mmu: false, endianness: 'little'},
    memory: {regions: [{name: 'sram', baseKiB: 0, sizeKiB: 512, kind: 'ram'}, {name: 'code-flash', baseKiB: 512, sizeKiB: 2048, kind: 'flash'}]},
    peripherals: ['uart', 'can', 'gpio', 'pwm', 'adc', 'watchdog']}),
  normalizeBoardDescription({id: 'synthetic-x86-64-vehicle-pc', targetKind: 'virtual',
    socClass: {isa: 'x86-64', core: 'x86-64-v3', mmu: true, endianness: 'little'},
    memory: {regions: [{name: 'dram', baseKiB: 0, sizeKiB: 8388608, kind: 'ram'}]},
    peripherals: ['uart', 'ethernet', 'usb', 'gpio']}),
]);

function project(registry) {
  const ids = Object.keys(registry.boards).sort();
  return canonicalJson({version: registry.version, boards: ids.map(id => ({id, pin: registry.boards[id].descriptionSha256}))});
}

/** Create a registry seeded with the synthetic descriptions. The registry pin
 * commits to the exact version and per-board description pins. */
export function createBoardRegistry({version = 1, seed = true} = {}) {
  check(Number.isSafeInteger(version) && version >= 1 && version <= BOARD_LIMITS.maxVersion, 'Invalid registry version');
  const boards = {};
  if (seed) for (const description of SYNTHETIC_BOARD_DESCRIPTIONS) {
    boards[description.id] = Object.freeze({description, descriptionVersion: 1, descriptionSha256: boardPin(description)});
  }
  const registry = Object.freeze({
    schema: BOARD_REGISTRY_SCHEMA, version, boards: Object.freeze(boards),
    registryPin: '', scope: 'Synthetic virtual board descriptions only; no physical board, revision or vendor claim follows',
    execution: 'NOT RUN', acceptance: 'NOT RUN',
  });
  return Object.freeze({...registry, registryPin: sha256Hex(project(registry))});
}

/** Register one board. Unknown ids are refused; duplicate ids and limit
 * overruns are refused with distinct reasons. Returns a new frozen registry. */
export function registerBoard(registry, description) {
  check(registry && registry.schema === BOARD_REGISTRY_SCHEMA && plain(registry.boards), 'Invalid board registry');
  check(registry.version < BOARD_LIMITS.maxVersion, 'Registry version limit exceeded', CODES.LIMIT_EXCEEDED);
  check(Object.keys(registry.boards).length < BOARD_LIMITS.boards, 'Board registry limit exceeded', CODES.LIMIT_EXCEEDED);
  const normalized = normalizeBoardDescription(description);
  check(!Object.hasOwn(registry.boards, normalized.id), 'Board identifier already registered', CODES.CONFLICT);
  const entry = Object.freeze({description: normalized, descriptionVersion: 1, descriptionSha256: boardPin(normalized)});
  const boards = Object.freeze({...registry.boards, [normalized.id]: entry});
  const next = {schema: BOARD_REGISTRY_SCHEMA, version: registry.version + 1, boards, registryPin: '',
    scope: registry.scope, execution: 'NOT RUN', acceptance: 'NOT RUN'};
  return Object.freeze({...next, registryPin: sha256Hex(project(next))});
}

/** Look up a board. Unknown boards are refused with unknown-identifier: the
 * registry never guesses a description for an id it does not hold. */
export function lookupBoard(registry, id) {
  check(registry && registry.schema === BOARD_REGISTRY_SCHEMA && plain(registry.boards), 'Invalid board registry');
  check(typeof id === 'string' && Object.hasOwn(registry.boards, id),
    `Unknown board '${id}': the registry holds no description for this identifier and refuses to invent one`, CODES.UNKNOWN_IDENTIFIER);
  return registry.boards[id];
}

/** Verify a caller-supplied pin against the registered description. A mismatch
 * is refused (conflict); pins are re-derivable via canonicalJson/boardPin. */
export function verifyBoardPin(registry, id, pin) {
  const entry = lookupBoard(registry, id);
  check(typeof pin === 'string' && /^[a-f0-9]{64}$/.test(pin), 'Invalid board pin');
  check(pin === entry.descriptionSha256,
    `Board pin mismatch for '${id}': supplied ${pin} does not match the registered description`, CODES.CONFLICT);
  return true;
}