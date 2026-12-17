/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createBoardRegistry} from '../lab/hw-board-registry.mjs';
import {createTargetAdapter, assertVirtualOnly, requestPhysicalExecution, describeHostTooling, HOST_TOOLING_ROLES, ADAPTER_FAMILIES, AUTOMOTIVE_MCU_ADAPTER_INTERFACE, createAutomotiveMcuAdapter, PHYSICAL_REFUSAL_REASON, ADAPTER_MODEL_KIND} from '../lab/hw-target-adapters.mjs';
import {isStudioError} from '../core/errors.mjs';

const registry = () => createBoardRegistry();
const spec = extra => ({id: 'adapter-a78ae', family: 'arm-cortex-a', core: 'cortex-a78ae', boardId: 'synthetic-cortex-a78ae-vehicle-computer', ...extra});
const throws = (fn, code) => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('HW-005 virtual Cortex-A adapter declares profile and capabilities', () => {
  const adapter = createTargetAdapter(spec(), registry());
  assert.equal(adapter.modelKind, ADAPTER_MODEL_KIND);
  assert.equal(adapter.isa, 'arm-a');
  assert.equal(adapter.core, 'cortex-a78ae');
  assert.equal(adapter.targetKind, 'virtual');
  assert.equal(adapter.hostAdjacent, false);
  assert.equal(adapter.vendorQualification, 'NOT QUALIFIED');
  assert.equal(adapter.execution, 'NOT RUN');
  assert.ok(adapter.capabilities.includes('virtual-safe-state'));
  const statement = assertVirtualOnly(adapter);
  assert.equal(statement.physicalHardware, 'NOT RUN');
  assert.match(statement.statement, /Virtual Cortex-A adapter family/);
});

test('HW-005 physical execution claims are refused with the stated reason', () => {
  const adapter = createTargetAdapter(spec(), registry());
  assert.throws(() => requestPhysicalExecution(adapter),
    e => isStudioError(e) && e.code === 'conflict' && e.message === PHYSICAL_REFUSAL_REASON);
  assert.throws(() => requestPhysicalExecution(adapter), e => e.message.includes('owner decision 12'));
  assert.throws(() => requestPhysicalExecution({id: 'x'}), e => isStudioError(e));
});

test('adapters refuse unknown families, cores and unbound boards', () => {
  const r = registry();
  throws(() => createTargetAdapter(spec({family: 'powerpc'}), r), 'invalid-input');
  throws(() => createTargetAdapter(spec({core: 'cortex-x99'}), r), 'invalid-input');
  throws(() => createTargetAdapter(spec({boardId: 'unknown-board'}), r), 'unknown-identifier');
  throws(() => createTargetAdapter(spec({boardId: 'synthetic-cortex-m7-automotive-mcu'}), r), 'invalid-input');
  // No registry at all: binding is refused rather than skipped.
  throws(() => createTargetAdapter(spec()), 'invalid-input');
  throws(() => createTargetAdapter(spec({capabilities: ['telekinesis']}), r), 'invalid-input');
  throws(() => createTargetAdapter(spec({capabilities: ['virtual-can-adapter', 'virtual-can-adapter']}), r), 'invalid-input');
});

test('HW-007 virtual x86-64 adapter is host-adjacent and refuses host tooling grants', () => {
  const r = registry();
  const adapter = createTargetAdapter({id: 'adapter-x64', family: 'x86-x86-64', core: 'x86-64-v3', boardId: 'synthetic-x86-64-vehicle-pc'}, r);
  assert.equal(adapter.hostAdjacent, true);
  assert.equal(adapter.isa, 'x86-64');
  // Host tooling is a separate surface, never a target-adapter capability.
  assert.throws(() => createTargetAdapter({id: 'adapter-x64', family: 'x86-x86-64', core: 'x86-64-v3',
    boardId: 'synthetic-x86-64-vehicle-pc', capabilities: ['host-tool-execution']}, r),
  e => isStudioError(e) && e.message.includes('Host tooling cannot be granted'));
  // Host tooling roles are described, closed, and explicitly not targets.
  assert.deepEqual([...HOST_TOOLING_ROLES], ['build', 'flash-plan', 'debug', 'measure']);
  const tooling = describeHostTooling('build');
  assert.equal(tooling.kind, 'host-tooling');
  assert.match(tooling.boundary, /not a target adapter/);
  throws(() => describeHostTooling('burn-bootloader'), 'invalid-input');
});

test('HW-008 automotive MCU adapters cover Cortex-M/R with honest qualification statements', () => {
  const r = registry();
  const m7 = createTargetAdapter({id: 'mcu-m7', family: 'automotive-mcu', core: 'cortex-m7', boardId: 'synthetic-cortex-m7-automotive-mcu'}, r);
  assert.equal(m7.isa, 'arm-m');
  // Core must match the registered board: M4 on an M7 board is refused.
  throws(() => createTargetAdapter({id: 'mcu-m4', family: 'automotive-mcu', core: 'cortex-m4', boardId: 'synthetic-cortex-m7-automotive-mcu'}, r), 'invalid-input');
  throws(() => createTargetAdapter({id: 'mcu-r52', family: 'automotive-mcu', core: 'cortex-r52', boardId: 'synthetic-cortex-m7-automotive-mcu'}, r), 'invalid-input');
  // Cortex-A family cannot bind to an MCU board and vice versa.
  throws(() => createTargetAdapter(spec({family: 'arm-cortex-a', core: 'cortex-a53', boardId: 'synthetic-cortex-r52-automotive-mcu'}), r), 'invalid-input');
});

test('HW-008 MCU interface declares refused physical operations and a virtual implementation', () => {
  const iface = AUTOMOTIVE_MCU_ADAPTER_INTERFACE;
  const refused = iface.operations.filter(op => op.implementation === 'refused');
  assert.deepEqual(refused.map(op => op.name), ['flashFirmware', 'verifyOnHardware']);
  assert.match(refused[0].reason, /HW-011/);
  assert.match(refused[1].reason, /HW-026/);
  const adapter = createAutomotiveMcuAdapter({id: 'mcu-r52-adapter', core: 'cortex-r52', boardId: 'synthetic-cortex-r52-automotive-mcu'}, registry());
  const identity = adapter.identify();
  assert.equal(identity.vendorQualification, 'NOT QUALIFIED');
  assert.equal(identity.execution, 'NOT RUN');
  assert.equal(identity.targetKind, 'virtual');
  const capabilities = adapter.readCapabilities();
  assert.equal(capabilities.refused.length, 2);
  assert.match(capabilities.refused[0].reason, /physical hardware/);
  const plan = adapter.requestVirtualExecution();
  assert.equal(plan.execution, 'NOT RUN');
  assert.match(iface.qualification, /No vendor qualification is claimed/);
});

test('family vocabulary is closed and statements are honest', () => {
  assert.deepEqual(Object.keys(ADAPTER_FAMILIES), ['arm-cortex-a', 'x86-x86-64', 'automotive-mcu']);
  for (const family of Object.values(ADAPTER_FAMILIES))
    assert.match(family.statement, /no physical|Virtual/);
  assert.ok(ADAPTER_FAMILIES['automotive-mcu'].capabilities.includes('mcu-interface-compliance'));
  assert.ok(!ADAPTER_FAMILIES['arm-cortex-a'].capabilities.includes('mcu-interface-compliance'));
});