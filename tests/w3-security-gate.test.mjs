/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { authorize, createControlledOperations, validateImportedDocument, requestPhysicalOperation, ROLES, ACTIONS, CONSEQUENTIAL_OPERATIONS, SECURITY_LIMITS } from '../lab/w3-security-gate.mjs';

test('role-based decisions follow the declared gate table', () => {
 assert.equal(authorize('read-project', 'viewer').decision, SECURITY_LIMITS.AUTHORIZED);
 assert.equal(authorize('modify-project', 'viewer').decision, SECURITY_LIMITS.REFUSED);
 assert.equal(authorize('modify-project', 'engineer').decision, SECURITY_LIMITS.AUTHORIZED);
 const refused = authorize('run-simulation', 'viewer');
 assert.match(refused.detail, /not permitted/);
});

test('unknown actions and roles are refused by default', () => {
 const unknown = authorize('delete-everything', 'integrator');
 assert.equal(unknown.decision, SECURITY_LIMITS.REFUSED);
 assert.match(unknown.detail, /unknown action/);
 assert.equal(authorize('read-project', 'supervisor').decision, SECURITY_LIMITS.REFUSED);
});

test('consequential operations require an explicit scoped grant', () => {
 assert.equal(authorize('deploy-production', 'integrator').decision, SECURITY_LIMITS.REFUSED);
 const grant = { explicit: true, scope: 'deploy-production' };
 assert.equal(authorize('deploy-production', 'integrator', grant).decision, SECURITY_LIMITS.AUTHORIZED);
 assert.equal(authorize('deploy-production', 'integrator', { explicit: true, scope: 'program-external-ecu' }).decision, SECURITY_LIMITS.REFUSED);
 assert.equal(authorize('deploy-production', 'operator', grant).decision, SECURITY_LIMITS.REFUSED);
});

test('controlled-operation broker audits every attempt with redaction', () => {
 const broker = createControlledOperations();
 const permitted = broker.attempt({ at: 1, action: 'run-simulation', role: 'operator', subject: 'sim-42' });
 assert.equal(permitted.decision, SECURITY_LIMITS.AUTHORIZED);
 assert.equal(permitted.executionAuthority, false);
 const refused = broker.attempt({ at: 2, action: 'program-external-ecu', role: 'engineer' });
 assert.equal(refused.decision, SECURITY_LIMITS.REFUSED);
 const audit = broker.audit();
 assert.equal(audit.events.length, 2);
 assert.equal(audit.events[0].outcome, 'permitted');
 assert.equal(audit.events[1].outcome, 'refused');
 // A secret-shaped subject is refused by the audit log itself.
 assert.throws(() => broker.attempt({ at: 3, action: 'read-project', role: 'viewer', subject: 'api_key: abcdef123456' }), /sensitive/);
});

test('imported documents are validated against traversal, types and size', () => {
 const accepted = validateImportedDocument({ name: 'imports/measurement.csv', declaredType: 'csv', text: 'a,b\n1,2' });
 assert.equal(accepted.name, 'imports/measurement.csv');
 assert.equal(accepted.bytes, 7);
 assert.throws(() => validateImportedDocument({ name: '../escape.json', declaredType: 'json', text: '{}' }), /unsafe document path/);
 assert.throws(() => validateImportedDocument({ name: 'C:\\windows\\system32.json', declaredType: 'json', text: '{}' }), /unsafe document path/);
 assert.throws(() => validateImportedDocument({ name: 'ok\u0000.json', declaredType: 'json', text: '{}' }), /control characters/);
 assert.throws(() => validateImportedDocument({ name: 'run.exe', declaredType: 'exe', text: 'x' }), /unsupported declared import type/);
 assert.throws(() => validateImportedDocument({ name: 'big.json', declaredType: 'json', text: 'x'.repeat(SECURITY_LIMITS.maxTextBytes + 1) }), /exceeds bound/);
});

test('physical operations stay refused without explicit unexpired authorization', () => {
 const expired = { explicit: true, scope: 'authorize-physical-control', validUntil: 100, approver: 'safety-owner' };
 const refused = requestPhysicalOperation({ operation: 'physical-vehicle-control', role: 'integrator', authorization: expired, now: 200 });
 assert.equal(refused.decision, SECURITY_LIMITS.REFUSED);
 assert.match(refused.detail, /expired/);
 assert.equal(refused.executed, false);
 const valid = requestPhysicalOperation({ operation: 'physical-vehicle-control', role: 'integrator', authorization: { ...expired, validUntil: 300 }, now: 200 });
 assert.equal(valid.decision, SECURITY_LIMITS.AUTHORIZED);
 assert.equal(valid.executed, false);
 assert.match(valid.isolation, /remain isolated/);
 // Wrong role never reaches the physical gate even with a grant.
 assert.equal(requestPhysicalOperation({ operation: 'production-deployment', role: 'operator', authorization: { ...expired, validUntil: 300 }, now: 200 }).decision, SECURITY_LIMITS.REFUSED);
 assert.throws(() => requestPhysicalOperation({ operation: 'touch-grass', role: 'integrator', authorization: null, now: 0 }), /not a consequential/);
 assert.throws(() => requestPhysicalOperation({ operation: 'production-deployment', role: 'integrator', authorization: null, now: -5 }), /invalid evaluation time/);
});

test('gate vocabulary stays closed', () => {
 assert.deepEqual(ROLES, ['viewer', 'operator', 'engineer', 'integrator']);
 assert.equal(Object.keys(ACTIONS).length, 7);
 assert.deepEqual(CONSEQUENTIAL_OPERATIONS, ['physical-vehicle-control', 'external-ecu-programming', 'production-deployment']);
 for (const action of Object.keys(ACTIONS)) {
  assert.equal(typeof ACTIONS[action].consequential, 'boolean');
  assert.ok(ACTIONS[action].roles.every(role => ROLES.includes(role)));
 }
});