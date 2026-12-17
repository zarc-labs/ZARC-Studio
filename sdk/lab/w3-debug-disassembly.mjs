/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * DBG-016 Disassembly view for the virtual ECU debug surface. Two honest
 * scopes are provided and never conflated:
 *  1. virtualDisassembly — a deterministic synthetic instruction projection
 *     over the declared virtual program model (deployed application identity
 *     and declared ECU behaviour). It is a documented virtual surface, NOT
 *     machine code and NOT the output of any disassembler.
 *  2. Real machine-code disassembly is delegated to an operator-supplied,
 *     objdump-backed host toolchain. This repository ships no such tool, so
 *     the delegation refuses with a stated reason when it is absent — never
 *     fabricated.
 * No files, no processes, no sockets, no wall clock in this module. */
import {CODES, expect} from '../core/errors.mjs';

const check = (v, m) => expect(v, CODES.INVALID_INPUT, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const safeInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;

export const DISASSEMBLY_LIMITS = Object.freeze({instructions: 64, defaultInstructions: 32});
export const DISASSEMBLY_SCOPE = Object.freeze({
  basis: 'synthetic-projection',
  statement: 'Deterministic synthetic instruction listing projected from the declared virtual program model; not machine code, not disassembler output, never physical qualification',
  realDisassembly: 'delegated-to-objdump-backed-host-tool; refuses when the tool is absent',
});

const PROLOGUE = Object.freeze(['push {r4, r5, lr}', 'mov r6, sp']);
const EPILOGUE = Object.freeze(['pop {r4, r5, pc}']);
const BEHAVIOUR_BODY = Object.freeze({
  passthrough: Object.freeze(['ldr r0, [r4]', 'str r0, [r5]']),
  gain: Object.freeze(['ldr r0, [r4]', 'ldr r1, [r4, #4]', 'mul r0, r0, r1', 'str r0, [r5]']),
  limit: Object.freeze(['ldr r0, [r4]', 'cmp r0, r7', 'bgt skip-high', 'str r0, [r5]', 'skip-high:']),
  integrator: Object.freeze(['ldr r0, [r4]', 'ldr r2, [r6]', 'add r2, r2, r0', 'str r2, [r6]', 'str r2, [r5]']),
});

/** Bounded synthetic disassembly projection for one deployed virtual ECU.
 * Addresses advance by 4 from the declared code-region base. The listing is a
 * deterministic function of the declared behaviour and deployment state. */
export function virtualDisassembly(state, config, ecuId, options = {}) {
  check(state && plain(state.ecus) && Object.hasOwn(state.ecus, ecuId), 'Unknown ECU');
  check(config && Array.isArray(config.ecus), 'Invalid virtual ECU configuration');
  const ecu = config.ecus.find(e => e.id === ecuId);
  check(ecu, 'Unknown ECU');
  const s = state.ecus[ecuId];
  check(s.deployed, 'Target ECU carries no deployed application; there is no virtual code section to disassemble');
  const application = (config.applications ?? []).find(a => a.ecuId === ecuId);
  check(application, 'Target ECU carries no deployed application; there is no virtual code section to disassemble');
  const count = options.count === undefined ? DISASSEMBLY_LIMITS.defaultInstructions : options.count;
  check(safeInt(count, 1, DISASSEMBLY_LIMITS.instructions), 'Disassembly instruction count limit exceeded');
  const body = BEHAVIOUR_BODY[ecu.behaviour] ?? BEHAVIOUR_BODY.passthrough;
  const lines = [...PROLOGUE, ...body, ...EPILOGUE];
  const instructions = Object.freeze(lines.slice(0, count).map((text, index) => Object.freeze({
    address: `0x${(0x08000000 + index * 4).toString(16).padStart(8, '0')}`,
    text,
  })));
  return Object.freeze({
    ecuId, application: application.artifact.name, section: '.text (virtual)',
    instructions, count: instructions.length, tick: state.tick,
    scope: DISASSEMBLY_SCOPE, quality: 'simulated',
    execution: 'NOT RUN', acceptance: 'NOT RUN',
  });
}