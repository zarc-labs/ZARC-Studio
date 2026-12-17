/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRecoverySession, reconnect, reArmSession, disconnect, RECOVERY_LIMITS, SESSION_STATES, RECOVERY_MODEL_KIND} from '../lab/hw-target-recovery.mjs';
import {isStudioError} from '../core/errors.mjs';

const identity = {boardId: 'synthetic-cortex-a78ae-vehicle-computer', adapterId: 'adapter-a78ae'};
const session = extra => createRecoverySession({targetId: 'vcu-01', identity, ...extra});
const throws = (fn, code) => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('recovery session opens disconnected with a bounded retry budget', () => {
  const s = session();
  assert.equal(s.state, 'DISCONNECTED');
  assert.equal(s.maxRetries, RECOVERY_LIMITS.defaultRetries);
  assert.equal(s.modelKind, RECOVERY_MODEL_KIND);
  assert.equal(s.execution, 'NOT RUN');
  assert.deepEqual([...SESSION_STATES], ['DISCONNECTED', 'CONNECTED', 'FAILED']);
  assert.match(s.identity.identitySha256, /^[a-f0-9]{64}$/);
  assert.equal(session({maxRetries: 5}).maxRetries, 5);
});

test('bounded retries: failed probes consume the budget then fail the session', () => {
  let s = session({maxRetries: 2});
  s = reconnect(s, {connected: false});
  assert.equal(s.state, 'DISCONNECTED');
  assert.equal(s.attempts, 1);
  s = reconnect(s, {connected: false});
  assert.equal(s.state, 'FAILED');
  assert.equal(s.attempts, 2);
  // Further reconnects on a failed session are refused until re-armed.
  throws(() => reconnect(s, {connected: true, identity}), 'conflict');
  // Budget exhaustion moves the session to FAILED; further reconnects are
  // refused until an explicit re-arm.
  let live = session({maxRetries: 1});
  live = reconnect(live, {connected: false});
  assert.equal(live.state, 'FAILED');
  throws(() => reconnect(live, {connected: false}), 'conflict');
});

test('successful reconnect re-verifies identity and connects only on a match', () => {
  let s = session();
  s = reconnect(s, {connected: true, identity});
  assert.equal(s.state, 'CONNECTED');
  assert.equal(s.attempts, 1);
  // A different target on the same wire is refused, not adopted, and the
  // session is left untouched (fail-closed, no silent adoption).
  let other = session();
  const mismatched = {boardId: 'synthetic-cortex-m7-automotive-mcu', adapterId: 'other'};
  assert.throws(() => reconnect(other, {connected: true, identity: mismatched}),
    e => isStudioError(e) && e.code === 'conflict' && e.message.includes('Identity mismatch'));
  assert.throws(() => reconnect(other, {connected: true, identity: mismatched}),
    e => isStudioError(e) && e.code === 'conflict');
  assert.equal(other.state, 'DISCONNECTED');
  assert.equal(other.attempts, 0);
});

test('probes without identity are refused: re-verification is mandatory', () => {
  let s = session();
  s = reconnect(s, {connected: true});
  assert.equal(s.state, 'FAILED');
  assert.ok(s.refusals.some(r => r.includes('identity re-verification is mandatory')));
});

test('re-arm is bounded and never relaxes identity', () => {
  let s = session({maxRetries: 1});
  s = reconnect(s, {connected: false});
  assert.equal(s.state, 'FAILED');
  let re = reArmSession(s);
  assert.equal(re.state, 'DISCONNECTED');
  assert.equal(re.attempts, 0);
  assert.equal(re.reArmCount, 1);
  assert.deepEqual(re.identity, s.identity);
  assert.equal(re.maxRetries, s.maxRetries);
  for (let i = 0; i < RECOVERY_LIMITS.maxReArm - 1; i++) re = reArmSession(re);
  assert.equal(re.reArmCount, RECOVERY_LIMITS.maxReArm);
  throws(() => reArmSession(re), 'limit-exceeded');
});

test('physical target recovery is refused; malformed inputs are rejected', () => {
  assert.throws(() => session({targetKind: 'physical'}),
    e => isStudioError(e) && e.message.includes('owner decision 12'));
  throws(() => session({identity: {boardId: 'x'}}), 'invalid-input');
  throws(() => session({maxRetries: 0}), 'invalid-input');
  throws(() => session({maxRetries: RECOVERY_LIMITS.maxRetries + 1}), 'invalid-input');
  throws(() => session({targetId: ''}), 'invalid-input');
  let s = session();
  throws(() => reconnect(s, {}), 'invalid-input');
  throws(() => reconnect(s, {connected: 'yes'}), 'invalid-input');
  throws(() => reconnect({state: 'DISCONNECTED'}, {connected: false}), 'invalid-input');
});

test('disconnect returns to DISCONNECTED with a fresh attempt count', () => {
  let s = reconnect(session(), {connected: true, identity});
  s = disconnect(s);
  assert.equal(s.state, 'DISCONNECTED');
  assert.equal(s.attempts, 0);
  assert.ok(s.history.some(h => h.outcome === 'disconnected'));
});