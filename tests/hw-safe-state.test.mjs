/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSafeStateModel, triggerEmergencyStop, requestRecovery, readSafeStateAudit, SAFE_STATES, SAFE_OUTPUTS, SAFE_STATE_MODEL_KIND, SAFE_STATE_LIMITS} from '../lab/hw-safe-state.mjs';
import {createAuthorizationGate, authorizeTarget} from '../lab/hw-physical-authorization.mjs';
import {isStudioError} from '../core/errors.mjs';

const model = extra => createSafeStateModel({targetId: 'vcu-01', ...extra});
const admission = (extra = {}) => authorizeTarget(createAuthorizationGate(),
  {targetId: 'vcu-01', targetKind: 'virtual', operation: 'safe-state'}).decisions.at(-1) ?? extra;
const throws = (fn, code) => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('safe-state model starts NORMAL with zeroed outputs and honest qualification', () => {
  const m = model();
  assert.equal(m.state, 'NORMAL');
  assert.equal(m.modelKind, SAFE_STATE_MODEL_KIND);
  assert.deepEqual(Object.keys(m.outputs), [...SAFE_OUTPUTS]);
  assert.ok(Object.values(m.outputs).every(v => v === 0));
  assert.match(m.qualification, /NOT QUALIFIED/);
  assert.equal(m.execution, 'NOT RUN');
  assert.deepEqual([...SAFE_STATES], ['NORMAL', 'SAFE_STATE']);
});

test('e-stop trigger transitions to SAFE_STATE, zeroes outputs and audits', () => {
  let m = triggerEmergencyStop(model(), {targetId: 'vcu-01', reason: 'operator e-stop drill'});
  assert.equal(m.state, 'SAFE_STATE');
  assert.equal(m.sequence, 1);
  assert.ok(Object.values(m.outputs).every(v => v === 0));
  const audit = readSafeStateAudit(m);
  assert.equal(audit.length, 1);
  assert.equal(audit[0].event, 'EMERGENCY_STOP');
  assert.equal(audit[0].reason, 'operator e-stop drill');
  // A repeated trigger is refused while already safe.
  throws(() => triggerEmergencyStop(m, {targetId: 'vcu-01', reason: 'again'}), 'conflict');
});

test('recovery requires an admitted virtual authorization decision from the HW-023 gate', () => {
  let m = triggerEmergencyStop(model(), {targetId: 'vcu-01', reason: 'drill'});
  // A refused (physical) authorization cannot recover the target.
  const physicalDecision = authorizeTarget(createAuthorizationGate(),
    {targetId: 'vcu-01', targetKind: 'physical', operation: 'safe-state'}).decisions.at(-1);
  throws(() => requestRecovery(m, {targetId: 'vcu-01', reason: 'resume', authorization: physicalDecision}), 'conflict');
  // A decision for another target or operation is refused too.
  const otherTarget = authorizeTarget(createAuthorizationGate(),
    {targetId: 'other', targetKind: 'virtual', operation: 'safe-state'}).decisions.at(-1);
  throws(() => requestRecovery(m, {targetId: 'vcu-01', reason: 'resume', authorization: otherTarget}), 'conflict');
  const otherOperation = authorizeTarget(createAuthorizationGate(),
    {targetId: 'vcu-01', targetKind: 'virtual', operation: 'connect'}).decisions.at(-1);
  throws(() => requestRecovery(m, {targetId: 'vcu-01', reason: 'resume', authorization: otherOperation}), 'conflict');
  // The admitted virtual decision recovers exactly once, with an audit entry.
  const admitted = admission();
  assert.equal(admitted.decision, 'ADMITTED');
  m = requestRecovery(m, {targetId: 'vcu-01', reason: 'drill complete', authorization: admitted});
  assert.equal(m.state, 'NORMAL');
  assert.equal(m.recoveryCount, 1);
  assert.ok(readSafeStateAudit(m).some(e => e.event === 'RECOVERY'));
  // Recovery outside SAFE_STATE is refused.
  throws(() => requestRecovery(m, {targetId: 'vcu-01', reason: 'again', authorization: admitted}), 'conflict');
});

test('physical safe-state targets are refused on every path', () => {
  assert.throws(() => model({targetKind: 'physical'}),
    e => isStudioError(e) && e.message.includes('owner decision 12'));
  // Even a fully admitted virtual authorization cannot open a physical model,
  // because the model itself refuses construction for physical targets.
  const g = authorizeTarget(createAuthorizationGate(), {targetId: 'hw-01', targetKind: 'physical', operation: 'safe-state'});
  assert.equal(g.decisions.at(-1).decision, 'REFUSED');
  throws(() => triggerEmergencyStop({targetId: 'hw', targetKind: 'physical', outputs: {}}, {targetId: 'hw', reason: 'x'}), 'invalid-input');
});

test('target mismatches and malformed requests are refused', () => {
  const m = model();
  throws(() => triggerEmergencyStop(m, {targetId: 'other', reason: 'wrong target'}), 'conflict');
  throws(() => triggerEmergencyStop(m, {targetId: 'vcu-01'}), 'invalid-input');
  throws(() => triggerEmergencyStop(m, {targetId: 'vcu-01', reason: ''}), 'invalid-input');
  throws(() => triggerEmergencyStop(m, {targetId: 'vcu-01', reason: 'x'.repeat(SAFE_STATE_LIMITS.reasonLength + 1)}), 'invalid-input');
  throws(() => triggerEmergencyStop({state: 'NORMAL'}, {targetId: 'vcu-01', reason: 'x'}), 'invalid-input');
});

test('audit trail is bounded chronologically', () => {
  let m = model();
  for (let i = 0; i < SAFE_STATE_LIMITS.auditEntries + 5; i++) {
    m = triggerEmergencyStop(m, {targetId: 'vcu-01', reason: `stop ${i}`});
    m = requestRecovery(m, {targetId: 'vcu-01', reason: `resume ${i}`, authorization: admission()});
  }
  const audit = readSafeStateAudit(m);
  assert.equal(audit.length, SAFE_STATE_LIMITS.auditEntries);
  assert.equal(audit.at(-1).event, 'RECOVERY');
  assert.equal(m.recoveryCount, SAFE_STATE_LIMITS.auditEntries + 5);
});