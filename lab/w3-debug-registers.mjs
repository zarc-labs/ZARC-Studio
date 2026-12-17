/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * DBG-014 Register inspection for the virtual ECU debug surface. A bounded,
 * deterministic projection of the simulated ECU internals onto a declared
 * 32-bit register set. No files, no processes, no sockets, no wall clock:
 * every value is derived from the caller-driven virtual state and tagged
 * 'simulated'. This is never a physical CPU register state and never claims
 * hardware qualification. Registers are read-only here; write paths are
 * refused by absence (fail closed). */
import {CODES, expect} from '../core/errors.mjs';

const check = (v, m) => expect(v, CODES.INVALID_INPUT, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));

export const REGISTER_SET = Object.freeze({
  name: 'virtual-core-32',
  width: 32,
  count: 20,
  scope: 'Deterministic synthetic projection over simulated ECU internals; never a physical CPU register state',
});
export const REGISTER_LIMITS = Object.freeze({registers: REGISTER_SET.count, valueBytes: 8});
const LIFECYCLE_CODE = Object.freeze({STOPPED: 0, RUNNING: 1, PAUSED: 2});

const safeValue = (name, value) => {
  check(Number.isSafeInteger(value) && Math.abs(value) < 2 ** 31, `Register ${name} exceeds the bounded virtual value range`);
  return value;
};

/** Read the declared virtual register set for one ECU. Values are deterministic
 * functions of the simulated internals (tick, accumulator, output, budgets and
 * deployment state); nothing is measured from hardware. */
export function readVirtualRegisters(state, config, ecuId) {
  check(state && plain(state.ecus) && Object.hasOwn(state.ecus, ecuId), 'Unknown ECU');
  check(config && Array.isArray(config.ecus), 'Invalid virtual ECU configuration');
  const ecu = config.ecus.find(e => e.id === ecuId);
  check(ecu, 'Unknown ECU in the configuration');
  check(Number.isSafeInteger(ecu.memoryKib) && Number.isSafeInteger(ecu.cpuBudgetTicks) && Number.isSafeInteger(ecu.cost),
    'Register projection requires a normalized virtual ECU configuration');
  const s = state.ecus[ecuId];
  const scaled = v => safeValue('scaled', Math.round((Number.isFinite(v) ? v : 0) * 1000));
  const registers = Object.freeze([
    {name: 'r0', value: safeValue('r0', state.tick)},
    {name: 'r1', value: safeValue('r1', s.cpuTicks)},
    {name: 'r2', value: safeValue('r2', scaled(s.accumulator))},
    {name: 'r3', value: safeValue('r3', scaled(s.output))},
    {name: 'r4', value: safeValue('r4', scaled(s.lastInput))},
    {name: 'r5', value: safeValue('r5', s.resetCount)},
    {name: 'r6', value: safeValue('r6', s.deployed ? 1 : 0)},
    {name: 'r7', value: safeValue('r7', s.overrun ? 1 : 0)},
    {name: 'r8', value: safeValue('r8', ecu.memoryKib)},
    {name: 'r9', value: safeValue('r9', ecu.cpuBudgetTicks)},
    {name: 'r10', value: safeValue('r10', ecu.cost)},
    {name: 'r11', value: safeValue('r11', config.ecus.length)},
    {name: 'r12', value: safeValue('r12', ecu.id.length)},
    {name: 'r13', value: safeValue('r13', 0)},
    {name: 'r14', value: safeValue('r14', 0)},
    {name: 'r15', value: safeValue('r15', 0)},
    {name: 'pc', value: safeValue('pc', state.tick * 4)},
    {name: 'sp', value: safeValue('sp', 0x20000000 + ecu.memoryKib * 1024)},
    {name: 'lr', value: safeValue('lr', 0)},
    {name: 'status', value: safeValue('status', LIFECYCLE_CODE[s.lifecycle] ?? -1)},
  ]);
  check(registers.length <= REGISTER_LIMITS.registers, 'Register set limit exceeded');
  return Object.freeze({
    set: REGISTER_SET.name, width: REGISTER_SET.width, ecuId, tick: state.tick,
    registers, quality: 'simulated', scope: REGISTER_SET.scope,
    execution: 'NOT RUN', acceptance: 'NOT RUN',
  });
}