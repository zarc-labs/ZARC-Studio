/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAuthorizationGate, authorizeTarget, lastDecision, AUTHORIZATION_OPERATIONS, AUTHORIZATION_SCHEMA, PHYSICAL_REFUSAL_REASON, AUTHORIZATION_LIMITS} from '../lab/hw-physical-authorization.mjs';
import {isStudioError} from '../core/errors.mjs';

const gate = () => createAuthorizationGate();
const request = extra => ({targetId: 'vcu-01', targetKind: 'virtual', operation: 'connect', ...extra});
const throws = (fn, code) => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('virtual targets are admitted with honest virtual-only wording', () => {
  let g = gate();
  for (const operation of AUTHORIZATION_OPERATIONS) g = authorizeTarget(g, request({operation}));
  assert.equal(g.decisions.length, AUTHORIZATION_OPERATIONS.length);
  const decision = lastDecision(g, 'vcu-01');
  assert.equal(decision.decision, 'ADMITTED');
  assert.equal(decision.targetKind, 'virtual');
  assert.match(decision.reason, /virtual targets only/);
  assert.equal(decision.qualification, 'NOT QUALIFIED');
  assert.equal(decision.execution, 'NOT RUN');
  assert.equal(g.schema, AUTHORIZATION_SCHEMA);
  assert.equal(g.execution, 'NOT RUN');
});

test('physical targets are refused with the stated owner-decision reason', () => {
  const g = authorizeTarget(gate(), request({targetKind: 'physical'}));
  const decision = lastDecision(g, 'vcu-01');
  assert.equal(decision.decision, 'REFUSED');
  assert.equal(decision.reason, PHYSICAL_REFUSAL_REASON);
  assert.match(decision.reason, /owner decision 12/);
  assert.match(decision.reason, /HW-011/);
  assert.match(decision.reason, /HW-026/);
  assert.match(decision.reason, /only virtual targets are authorized/);
  // Every operation is refused for physical targets; there is no override.
  let all = gate();
  for (const operation of AUTHORIZATION_OPERATIONS) all = authorizeTarget(all, request({targetKind: 'physical', operation}));
  assert.ok(all.decisions.every(d => d.decision === 'REFUSED'));
});

test('unknown operations, kinds and malformed requests are refused', () => {
  const g = gate();
  throws(() => authorizeTarget(g, request({operation: 'flash'})), 'invalid-input');
  throws(() => authorizeTarget(g, request({targetKind: 'emulated'})), 'invalid-input');
  throws(() => authorizeTarget(g, request({targetId: ''})), 'invalid-input');
  throws(() => authorizeTarget(g, {targetId: 'x', targetKind: 'virtual'}), 'invalid-input');
  throws(() => authorizeTarget(g, 'not-a-request'), 'invalid-input');
  throws(() => authorizeTarget({schema: 'wrong'}, request()), 'invalid-input');
  throws(() => createAuthorizationGate({operator: 42}), 'invalid-input');
});

test('audit trail is bounded and lastDecision reports null when absent', () => {
  assert.equal(lastDecision(gate(), 'nobody'), null);
  let g = gate();
  for (let i = 0; i < AUTHORIZATION_LIMITS.auditEntries + 10; i++)
    g = authorizeTarget(g, request({targetId: `t-${i}`}));
  assert.equal(g.decisions.length, AUTHORIZATION_LIMITS.auditEntries);
  assert.equal(lastDecision(g, 't-0'), null, 'oldest decisions are dropped at the bound');
  assert.equal(lastDecision(g, `t-${AUTHORIZATION_LIMITS.auditEntries + 9}`).decision, 'ADMITTED');
});