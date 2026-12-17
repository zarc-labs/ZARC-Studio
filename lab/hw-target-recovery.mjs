/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * HW-022 Virtual target connection recovery. A recovery session reconnects a
 * virtual target with bounded retries, re-verifies the target identity on
 * every successful probe, and refuses on any identity mismatch (conflict)
 * instead of silently adopting a different target. Re-arming after failure is
 * itself bounded. Sessions are pure frozen state machines driven by caller
 * supplied probe results: no sockets, no wall clock and no physical reconnect
 * is performed (physical hardware is excluded by owner decision 12,
 * docs/governance/owner-decisions-2026-12-17.md). */
import {CODES, expect} from '../core/errors.mjs';
import {canonicalJson} from './hw-board-registry.mjs';
import {sha256Hex} from './adas-sha256.mjs';

const check = (v, m, code = CODES.INVALID_INPUT) => expect(v, code, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));
const idOK = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(id);

export const RECOVERY_LIMITS = Object.freeze({maxRetries: 8, defaultRetries: 3, maxReArm: 4, history: 32});
export const SESSION_STATES = Object.freeze(['DISCONNECTED', 'CONNECTED', 'FAILED']);
export const RECOVERY_MODEL_KIND = 'synthetic-recovery-session';

function identityOf(identity) {
  check(shape(identity, ['boardId', 'adapterId'], ['boardId', 'adapterId']), 'Invalid target identity');
  check(idOK(identity.boardId) && idOK(identity.adapterId), 'Invalid target identity fields');
  return Object.freeze({boardId: identity.boardId, adapterId: identity.adapterId,
    identitySha256: sha256Hex(canonicalJson(identity))});
}

/** Open a bounded recovery session for one virtual target. Physical targets
 * and invalid retry budgets are refused. */
export function createRecoverySession(spec) {
  check(shape(spec, ['targetId', 'identity', 'maxRetries', 'targetKind'], ['targetId', 'identity']), 'Invalid recovery session specification');
  check(idOK(spec.targetId), 'Invalid target identifier');
  check(spec.targetKind === undefined || spec.targetKind === 'virtual',
    'Physical target recovery is refused: physical hardware is excluded by owner decision 12 (docs/governance/owner-decisions-2026-12-17.md); recovery applies to virtual targets only');
  const maxRetries = spec.maxRetries ?? RECOVERY_LIMITS.defaultRetries;
  check(Number.isSafeInteger(maxRetries) && maxRetries >= 1 && maxRetries <= RECOVERY_LIMITS.maxRetries, 'Invalid retry budget');
  const identity = identityOf(spec.identity);
  return Object.freeze({
    targetId: spec.targetId, identity, maxRetries,
    state: 'DISCONNECTED', attempts: 0, reArmCount: 0, refusals: [], history: Object.freeze([]),
    modelKind: RECOVERY_MODEL_KIND, execution: 'NOT RUN', acceptance: 'NOT RUN',
    statement: 'Virtual reconnect only; no physical link is touched and identity is re-verified on every probe',
  });
}

function record(session, entry) {
  const history = [...session.history, {attempt: session.attempts, ...entry}];
  return history.length > RECOVERY_LIMITS.history ? history.slice(history.length - RECOVERY_LIMITS.history) : history;
}

/** One reconnect attempt with a caller-supplied probe result:
 * {connected: boolean, identity?: {boardId, adapterId}}.
 * - Failed probes consume the bounded retry budget; once spent, the session
 *   moves to FAILED and further reconnects are refused until re-armed.
 * - A failed probe consumes one retry and leaves the session DISCONNECTED,
 *   or moves it to FAILED once the budget is spent.
 * - A successful probe re-verifies identity: a mismatch is refused
 *   (conflict) and the connection is refused with the session untouched; only
 *   an exact identity match connects. The retry budget is spent by counting
 *   attempts: once maxRetries failed probes are used the session moves to
 *   FAILED and only an explicit re-arm can continue. */
export function reconnect(session, probe) {
  check(session && plain(session.identity), 'Invalid recovery session');
  check(session.state !== 'FAILED', 'Session has failed; re-arm it explicitly before reconnecting', CODES.CONFLICT);
  check(shape(probe, ['connected', 'identity'], []), 'Invalid probe result');
  check(typeof probe.connected === 'boolean', 'Probe result requires a boolean connected flag');
  const attempts = session.attempts + 1;
  if (!probe.connected) {
    const state = attempts >= session.maxRetries ? 'FAILED' : 'DISCONNECTED';
    const next = {...session, attempts, state, history: record(session, {connected: false, outcome: state})};
    return Object.freeze(state === 'FAILED' ? {...next, refusals: Object.freeze([...next.refusals, `reconnect ${attempts}: no connection; retry budget spent`])} : next);
  }
  if (probe.identity !== undefined) {
    const observed = identityOf(probe.identity);
    check(observed.identitySha256 === session.identity.identitySha256,
      `Identity mismatch on reconnect ${attempts}: observed ${observed.boardId}/${observed.adapterId} does not match the session identity ${session.identity.boardId}/${session.identity.adapterId}; the connection is refused`, CODES.CONFLICT);
  } else {
    const next = {...session, attempts, state: 'FAILED',
      refusals: Object.freeze([...session.refusals, `reconnect ${attempts}: probe carried no identity; identity re-verification is mandatory`]),
      history: record(session, {connected: true, outcome: 'refused-no-identity'})};
    return Object.freeze(next);
  }
  return Object.freeze({...session, attempts, state: 'CONNECTED',
    history: record(session, {connected: true, outcome: 'CONNECTED'})});
}

/** Re-arm a failed or exhausted session: a fresh bounded retry budget, with
 * the re-arm count itself bounded. The identity is never relaxed. */
export function reArmSession(session) {
  check(session && plain(session.identity), 'Invalid recovery session');
  check(session.reArmCount < RECOVERY_LIMITS.maxReArm, 'Re-arm limit exceeded', CODES.LIMIT_EXCEEDED);
  return Object.freeze({...session, state: 'DISCONNECTED', attempts: 0,
    reArmCount: session.reArmCount + 1, refusals: Object.freeze([]),
    history: record(session, {connected: false, outcome: 're-armed'})});
}

/** Disconnect voluntarily; the session stays re-armable. */
export function disconnect(session) {
  check(session && plain(session.identity), 'Invalid recovery session');
  return Object.freeze({...session, state: 'DISCONNECTED', attempts: 0,
    history: record(session, {connected: false, outcome: 'disconnected'})});
}