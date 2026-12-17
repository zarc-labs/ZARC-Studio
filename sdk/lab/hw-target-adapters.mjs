/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * HW-005 / HW-007 / HW-008 Virtual hardware support adapters. Adapter classes
 * for ARM Cortex-A, x86/x86-64 and automotive microcontroller (Cortex-M/R)
 * families are implemented as virtual target adapters only: each adapter binds
 * to a synthetic board description from the board registry (HW-019), declares
 * a closed capability vocabulary, and refuses every physical claim with the
 * owner-decision reason (decision 12, docs/governance/owner-decisions-2026-12-17.md;
 * HW-011 firmware programming and HW-026 physical verification remain open).
 * Host-side tooling is modelled separately from target adapters (HW-007):
 * host tooling executes on the Studio host and can never be granted to a
 * target adapter. No adapter emulates, flashes, executes or qualifies
 * anything; execution stays NOT RUN and vendor qualification stays NOT
 * QUALIFIED, including for the automotive MCU interfaces (HW-008), where no
 * vendor qualification is claimed. */
import {CODES, expect} from '../core/errors.mjs';
import {lookupBoard} from './hw-board-registry.mjs';

const check = (v, m, code = CODES.INVALID_INPUT) => expect(v, code, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));
const idOK = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(id);

export const ADAPTER_MODEL_KIND = 'synthetic-target-adapter';
export const VENDOR_QUALIFICATION = 'NOT QUALIFIED';
export const PHYSICAL_REFUSAL_REASON =
  'Physical hardware support is refused: physical hardware is excluded by owner decision 12 ' +
  '(docs/governance/owner-decisions-2026-12-17.md); HW-011 firmware programming and HW-026 ' +
  'physical verification remain open, and no adapter here touches a physical target.';

// Closed family vocabulary. Families never establish compatibility with
// another family or with any physical board (hw compatibility inventory).
const VIRTUAL_CAPABILITIES = Object.freeze([
  'virtual-target-execution', 'virtual-serial-console', 'virtual-device-discovery',
  'virtual-safe-state', 'virtual-connection-recovery', 'board-registry-binding',
]);
export const ADAPTER_FAMILIES = Object.freeze({
  // HW-005 ARM Cortex-A: application-class virtual targets.
  'arm-cortex-a': Object.freeze({
    isa: 'arm-a', cores: Object.freeze(['cortex-a53', 'cortex-a72', 'cortex-a78ae']),
    mmuRequired: true, hostAdjacent: false,
    capabilities: Object.freeze([...VIRTUAL_CAPABILITIES]),
    statement: 'Virtual Cortex-A adapter family; profiles are synthetic planning metadata, not silicon support.',
  }),
  // HW-007 x86/x86-64: host-adjacent virtual targets. Host tooling (build,
  // flash planning, debugging, measurement) is described by describeHostTooling
  // and is deliberately NOT a target-adapter capability.
  'x86-x86-64': Object.freeze({
    isa: 'x86-64', cores: Object.freeze(['x86-64', 'x86-64-v2', 'x86-64-v3']),
    mmuRequired: true, hostAdjacent: true,
    capabilities: Object.freeze([...VIRTUAL_CAPABILITIES]),
    statement: 'Virtual x86-64 adapter family for host-adjacent virtual targets; host tooling is a separate surface and no physical x86 target is supported.',
  }),
  // HW-008 automotive MCU: Cortex-M and Cortex-R variants. No vendor
  // qualification is claimed for any variant.
  'automotive-mcu': Object.freeze({
    isa: null, cores: Object.freeze(['cortex-m3', 'cortex-m4', 'cortex-m7', 'cortex-m33', 'cortex-r5', 'cortex-r52']),
    mmuRequired: false, hostAdjacent: false,
    capabilities: Object.freeze([...VIRTUAL_CAPABILITIES, 'mcu-interface-compliance']),
    statement: 'Virtual automotive MCU adapter family (Cortex-M/R variants); no vendor qualification is claimed and no physical MCU is supported.',
  }),
});

// Closed host-tooling roles (HW-007 boundary): these run on the Studio host,
// never on a target, and can never be granted to a target adapter.
export const HOST_TOOLING_ROLES = Object.freeze(['build', 'flash-plan', 'debug', 'measure']);
export function describeHostTooling(role) {
  check(typeof role === 'string' && HOST_TOOLING_ROLES.includes(role),
    'Unknown host-tooling role; only ' + HOST_TOOLING_ROLES.join(', ') + ' are described');
  return Object.freeze({
    kind: 'host-tooling', role, boundary: 'host-side tooling executes on the Studio host only; it is not a target adapter and never controls a physical target',
    physicalHardware: 'NOT RUN', acceptance: 'NOT RUN',
    statement: 'Host tooling is modelled separately from target adapters so a target capability can never be confused with a host capability.',
  });
}

/** Create one virtual target adapter bound to a registered synthetic board.
 * Physical claims, unknown families/cores, host-tooling capabilities and
 * unbound boards are all refused with distinct reasons. */
export function createTargetAdapter(spec, registry) {
  check(shape(spec, ['id', 'family', 'core', 'boardId', 'capabilities'], ['id', 'family', 'core', 'boardId']), 'Invalid adapter specification');
  check(idOK(spec.id), 'Invalid adapter identifier');
  check(Object.hasOwn(ADAPTER_FAMILIES, spec.family), 'Unknown adapter family; only the closed virtual families are admitted');
  const family = ADAPTER_FAMILIES[spec.family];
  check(family.cores.includes(spec.core), `Unknown core '${spec.core}' for family ${spec.family}`);
  check(registry && plain(registry.boards), 'Board binding requires a board registry (HW-019); adapters never bind to unregistered boards');
  const entry = lookupBoard(registry, spec.boardId);
  const board = entry.description;
  const expectedIsa = family.isa ?? (spec.core.startsWith('cortex-m') ? 'arm-m' : 'arm-r');
  check(board.socClass.isa === expectedIsa && board.socClass.core === spec.core,
    `Adapter core ${spec.core} does not match the registered board SoC class ${board.socClass.isa}/${board.socClass.core}`);
  check(family.mmuRequired ? board.socClass.mmu : true,
    'Adapter family requires an MMU but the registered board has none');
  const requested = spec.capabilities ?? family.capabilities;
  check(Array.isArray(requested) && requested.length > 0, 'Capabilities must be a non-empty list');
  check(!requested.includes('host-tool-execution'),
    'Host tooling cannot be granted to a target adapter; host tooling is a separate surface (describeHostTooling)');
  check(requested.every(c => VIRTUAL_CAPABILITIES.includes(c) || family.capabilities.includes(c)),
    'Unknown capability; only the closed virtual capability vocabulary is declarable');
  check(new Set(requested).size === requested.length, 'Duplicate capability declaration');
  return Object.freeze({
    id: spec.id, family: spec.family, core: spec.core, isa: expectedIsa,
    boardId: board.id, boardSha256: entry.descriptionSha256,
    capabilities: Object.freeze([...requested]),
    hostAdjacent: family.hostAdjacent,
    targetKind: 'virtual', vendorQualification: VENDOR_QUALIFICATION, modelKind: ADAPTER_MODEL_KIND,
    execution: 'NOT RUN', acceptance: 'NOT RUN', statement: family.statement,
  });
}

/** Refusal path for physical claims: any adapter asked to execute, flash or
 * verify on physical hardware is refused with the stated owner-decision
 * reason. There is no override. */
export function requestPhysicalExecution(adapter) {
  check(adapter && plain(adapter) && adapter.modelKind === ADAPTER_MODEL_KIND, 'Invalid adapter');
  check(false, PHYSICAL_REFUSAL_REASON, CODES.CONFLICT);
}

/** Honest virtual-only statement for one adapter. */
export function assertVirtualOnly(adapter) {
  check(adapter && plain(adapter) && adapter.modelKind === ADAPTER_MODEL_KIND, 'Invalid adapter');
  check(adapter.targetKind === 'virtual', 'Adapter is not a virtual adapter');
  return Object.freeze({
    adapterId: adapter.id, targetKind: 'virtual', vendorQualification: VENDOR_QUALIFICATION,
    execution: 'NOT RUN', physicalHardware: 'NOT RUN', acceptance: 'NOT RUN',
    statement: adapter.statement,
  });
}

/* HW-008 automotive MCU adapter interface: a closed interface definition with
 * a virtual implementation. Operations that would require physical hardware or
 * vendor tooling are declared as refused with stated reasons, never silently
 * omitted. */
export const AUTOMOTIVE_MCU_ADAPTER_INTERFACE = Object.freeze({
  name: 'zarc-studio.automotive-mcu-adapter-interface/1',
  operations: Object.freeze([
    Object.freeze({name: 'identify', implementation: 'virtual', statement: 'Reports the synthetic adapter and registered board identity.'}),
    Object.freeze({name: 'readCapabilities', implementation: 'virtual', statement: 'Returns the closed virtual capability vocabulary.'}),
    Object.freeze({name: 'requestVirtualExecution', implementation: 'virtual', statement: 'Plans a virtual execution only; execution stays NOT RUN.'}),
    Object.freeze({name: 'requestRecovery', implementation: 'virtual', statement: 'Delegates to the virtual connection-recovery surface (HW-022).'}),
    Object.freeze({name: 'requestSafeState', implementation: 'virtual', statement: 'Delegates to the virtual safe-state surface (HW-024).'}),
    Object.freeze({name: 'flashFirmware', implementation: 'refused', reason: 'HW-011 firmware programming requires physical hardware and remains open (owner decision 12).'}),
    Object.freeze({name: 'verifyOnHardware', implementation: 'refused', reason: 'HW-026 physical verification remains open (owner decision 12).'}),
  ]),
  qualification: 'No vendor qualification is claimed for any Cortex-M or Cortex-R variant; every implementation is virtual.',
});

/** Virtual implementation of the automotive MCU adapter interface for a
 * registered Cortex-M/R board. */
export function createAutomotiveMcuAdapter(spec, registry) {
  const adapter = createTargetAdapter({...spec, family: 'automotive-mcu'}, registry);
  check(adapter.isa === 'arm-m' || adapter.isa === 'arm-r', 'Automotive MCU adapter requires a Cortex-M or Cortex-R core');
  return Object.freeze({
    ...adapter,
    interface: AUTOMOTIVE_MCU_ADAPTER_INTERFACE,
    identify() {
      return Object.freeze({adapterId: adapter.id, core: adapter.core, isa: adapter.isa,
        boardId: adapter.boardId, boardSha256: adapter.boardSha256, targetKind: 'virtual',
        vendorQualification: VENDOR_QUALIFICATION, execution: 'NOT RUN'});
    },
    readCapabilities() {
      return Object.freeze({adapterId: adapter.id, capabilities: adapter.capabilities,
        refused: AUTOMOTIVE_MCU_ADAPTER_INTERFACE.operations
          .filter(op => op.implementation === 'refused')
          .map(op => Object.freeze({operation: op.name, reason: op.reason}))});
    },
    requestVirtualExecution() {
      return Object.freeze({adapterId: adapter.id, plan: 'virtual-only deployment planning', execution: 'NOT RUN',
        statement: 'No firmware is executed, emulated or flashed by this surface.'});
    },
  });
}