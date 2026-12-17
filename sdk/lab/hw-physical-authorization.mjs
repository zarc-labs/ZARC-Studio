/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * HW-023 Physical target authorization gate. Per owner decision 12
 * (docs/governance/owner-decisions-2026-12-17.md) all hardware surfaces are
 * virtual: this gate admits virtual target operations only and refuses every
 * physical target request with a stated reason — HW-011 firmware programming
 * and HW-026 physical verification remain open, so no physical target is
 * authorized in this wave. The gate keeps a bounded audit trail of decisions;
 * decisions are immutable records and there is no override path. */
import {CODES, expect} from '../core/errors.mjs';

const check = (v, m, code = CODES.INVALID_INPUT) => expect(v, code, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));
const idOK = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(id);

export const AUTHORIZATION_LIMITS = Object.freeze({auditEntries: 32});
export const AUTHORIZATION_SCHEMA = 'zarc-studio.target-authorization-gate/1';
export const AUTHORIZATION_OPERATIONS = Object.freeze(['connect', 'observe', 'console', 'recovery', 'safe-state']);
export const AUTHORIZATION_DECISIONS = Object.freeze(['ADMITTED', 'REFUSED']);
export const PHYSICAL_REFUSAL_REASON =
  'Physical target authorization is refused: physical hardware is excluded by owner decision 12 ' +
  '(docs/governance/owner-decisions-2026-12-17.md). HW-011 firmware programming and HW-026 physical ' +
  'verification remain open; until real hardware exists, only virtual targets are authorized.';

/** Create an empty authorization gate with a bounded audit trail. */
export function createAuthorizationGate(spec = {}) {
  check(shape(spec, ['operator'], []), 'Invalid authorization gate specification');
  if (spec.operator !== undefined)
    check(typeof spec.operator === 'string' && spec.operator.length > 0 && spec.operator.length <= 64, 'Invalid operator label');
  return Object.freeze({
    schema: AUTHORIZATION_SCHEMA, operator: spec.operator ?? null,
    decisions: Object.freeze([]), execution: 'NOT RUN', acceptance: 'NOT RUN',
    scope: 'Authorization decisions for virtual targets only; physical targets are refused by owner decision',
  });
}

/** Authorize one target request. Virtual targets with a known operation are
 * admitted (honestly labelled virtual); physical targets are refused with the
 * stated owner-decision reason; unknown operations and malformed requests are
 * refused as invalid input. Returns a new gate carrying the decision. */
export function authorizeTarget(gate, request) {
  check(gate && gate.schema === AUTHORIZATION_SCHEMA && Array.isArray(gate.decisions), 'Invalid authorization gate');
  check(shape(request, ['targetId', 'targetKind', 'operation'], ['targetId', 'targetKind', 'operation']), 'Invalid authorization request');
  check(idOK(request.targetId), 'Invalid target identifier');
  check(AUTHORIZATION_OPERATIONS.includes(request.operation),
    `Unknown operation '${request.operation}'; only ${AUTHORIZATION_OPERATIONS.join(', ')} are authorized operations`);
  let decision;
  if (request.targetKind === 'virtual') {
    decision = Object.freeze({
      decision: 'ADMITTED', targetId: request.targetId, targetKind: 'virtual', operation: request.operation,
      reason: 'Virtual target admitted; authorization applies to virtual targets only and is not physical qualification',
      qualification: 'NOT QUALIFIED', execution: 'NOT RUN',
    });
  } else if (request.targetKind === 'physical') {
    decision = Object.freeze({
      decision: 'REFUSED', targetId: request.targetId, targetKind: 'physical', operation: request.operation,
      reason: PHYSICAL_REFUSAL_REASON, qualification: 'NOT QUALIFIED', execution: 'NOT RUN',
    });
  } else {
    check(false, `Unknown target kind '${request.targetKind}'; only 'virtual' and 'physical' are recognised, and only virtual is admissible`);
  }
  const decisions = [...gate.decisions, decision];
  const bounded = decisions.length > AUTHORIZATION_LIMITS.auditEntries ? decisions.slice(decisions.length - AUTHORIZATION_LIMITS.auditEntries) : decisions;
  return Object.freeze({...gate, decisions: Object.freeze(bounded)});
}

/** Read the most recent decision for a target, if any. */
export function lastDecision(gate, targetId) {
  check(gate && gate.schema === AUTHORIZATION_SCHEMA && Array.isArray(gate.decisions), 'Invalid authorization gate');
  const matching = gate.decisions.filter(d => d.targetId === targetId);
  return matching.length ? Object.freeze({...matching[matching.length - 1]}) : null;
}