/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * HW-024 Virtual safe-state and emergency-stop integration. A virtual
 * safe-state model plus an e-stop command path for virtual targets: triggering
 * the e-stop transitions the target into SAFE_STATE and zeroes its modelled
 * actuator outputs; recovery out of the safe state requires an explicit
 * admission decision from the physical-target authorization gate (HW-023),
 * which by owner decision 12 (docs/governance/owner-decisions-2026-12-17.md)
 * only ever admits virtual targets. Physical targets are refused on every
 * path. The model is deterministic and caller-driven: no wall clock, no
 * physical actuator, no safety certification — qualification stays NOT
 * QUALIFIED and this is not functional-safety evidence. */
import {CODES, expect} from '../core/errors.mjs';

const check = (v, m, code = CODES.INVALID_INPUT) => expect(v, code, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));
const idOK = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(id);

export const SAFE_STATE_LIMITS = Object.freeze({auditEntries: 32, reasonLength: 120});
export const SAFE_STATE_MODEL_KIND = 'synthetic-safe-state-model';
export const SAFE_STATES = Object.freeze(['NORMAL', 'SAFE_STATE']);
export const SAFE_OUTPUTS = Object.freeze(['actuator-command', 'enable-line']);

/** Create a safe-state model for one virtual target. Modelled outputs start
 * at zero in both states; the e-stop zeroes them again on entry. */
export function createSafeStateModel(spec) {
  check(shape(spec, ['targetId', 'targetKind'], ['targetId']), 'Invalid safe-state model specification');
  check(idOK(spec.targetId), 'Invalid target identifier');
  check(spec.targetKind === undefined || spec.targetKind === 'virtual',
    'Physical safe-state integration is refused: physical hardware is excluded by owner decision 12 (docs/governance/owner-decisions-2026-12-17.md); this model covers virtual targets only');
  return Object.freeze({
    targetId: spec.targetId, targetKind: spec.targetKind ?? 'virtual',
    state: 'NORMAL', sequence: 0, recoveryCount: 0,
    outputs: Object.freeze(Object.fromEntries(SAFE_OUTPUTS.map(name => [name, 0]))),
    audit: Object.freeze([]), modelKind: SAFE_STATE_MODEL_KIND,
    qualification: 'NOT QUALIFIED — virtual model; not functional-safety evidence',
    execution: 'NOT RUN', acceptance: 'NOT RUN',
  });
}

function audit(model, entry) {
  const events = [...model.audit, {sequence: model.sequence, ...entry}];
  const bounded = events.length > SAFE_STATE_LIMITS.auditEntries ? events.slice(events.length - SAFE_STATE_LIMITS.auditEntries) : events;
  return Object.freeze(bounded);
}

function requireVirtualTarget(model) {
  check(model && plain(model.outputs), 'Invalid safe-state model');
  check(model.targetKind === 'virtual',
    'Physical safe-state integration is refused: physical hardware is excluded by owner decision 12 (docs/governance/owner-decisions-2026-12-17.md)');
}

function matchTarget(model, targetId) {
  check(typeof targetId === 'string' && targetId === model.targetId,
    `Emergency-stop request targets '${targetId}' but the model covers '${model.targetId}'; refused`, CODES.CONFLICT);
}

/** E-stop command path: trigger the emergency stop. NORMAL -> SAFE_STATE,
 * outputs zeroed, audited. A second trigger while already in SAFE_STATE is
 * refused; a physical target is refused; a mismatched target is refused. */
export function triggerEmergencyStop(model, request) {
  requireVirtualTarget(model);
  check(shape(request, ['targetId', 'reason'], ['targetId', 'reason']), 'Invalid emergency-stop request');
  matchTarget(model, request.targetId);
  check(typeof request.reason === 'string' && request.reason.length > 0 && request.reason.length <= SAFE_STATE_LIMITS.reasonLength, 'Invalid e-stop reason');
  check(model.state === 'NORMAL', 'Already in SAFE_STATE; a repeated e-stop trigger is refused', CODES.CONFLICT);
  const sequence = model.sequence + 1;
  return Object.freeze({
    ...model, state: 'SAFE_STATE', sequence,
    outputs: Object.freeze(Object.fromEntries(SAFE_OUTPUTS.map(name => [name, 0]))),
    audit: audit({...model, sequence}, {event: 'EMERGENCY_STOP', reason: request.reason, from: 'NORMAL', to: 'SAFE_STATE'}),
  });
}

/** Recovery authorization path: leave SAFE_STATE only with an explicit
 * admitted authorization decision from the HW-023 gate that names this
 * virtual target and the 'safe-state' operation. Anything else is refused. */
export function requestRecovery(model, request) {
  requireVirtualTarget(model);
  check(shape(request, ['targetId', 'authorization', 'reason'], ['targetId', 'authorization', 'reason']), 'Invalid recovery request');
  matchTarget(model, request.targetId);
  check(typeof request.reason === 'string' && request.reason.length > 0 && request.reason.length <= SAFE_STATE_LIMITS.reasonLength, 'Invalid recovery reason');
  const authorization = request.authorization;
  check(plain(authorization) && authorization.decision === 'ADMITTED' && authorization.targetKind === 'virtual'
    && authorization.targetId === model.targetId && authorization.operation === 'safe-state',
    'Recovery refused: an admitted virtual safe-state authorization decision (HW-023 gate) naming this target is required', CODES.CONFLICT);
  check(model.state === 'SAFE_STATE', 'Recovery refused: the target is not in SAFE_STATE', CODES.CONFLICT);
  const sequence = model.sequence + 1;
  return Object.freeze({
    ...model, state: 'NORMAL', sequence, recoveryCount: model.recoveryCount + 1,
    outputs: Object.freeze(Object.fromEntries(SAFE_OUTPUTS.map(name => [name, 0]))),
    audit: audit({...model, sequence}, {event: 'RECOVERY', reason: request.reason, from: 'SAFE_STATE', to: 'NORMAL',
      authorizationTargetId: authorization.targetId}),
  });
}

/** Read the bounded audit trail (most recent first is not implied: entries
 * are chronological, oldest dropped at the bound). */
export function readSafeStateAudit(model) {
  check(model && Array.isArray(model.audit), 'Invalid safe-state model');
  return Object.freeze([...model.audit]);
}