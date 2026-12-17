// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STU-SEC (mission §48): authorization gates, input validation and controlled
   operation decisions. Decision-only: this module refuses or permits, it never
   executes, never touches physical systems and never infers approval.
   Consequential operations (physical vehicle control, external ECU programming,
   production deployment) stay separately controlled and require an explicit,
   scoped, non-expired authorization; anything else is refused by default.
   Audit records reuse the security-events log with its mandatory redaction. */

import { createEventLog } from './security-events.mjs';

export const SECURITY_LIMITS = Object.freeze({
 maxNameLength: 200,
 maxTextBytes: 2000000,
 AUTHORIZED: 'PERMITTED',
 REFUSED: 'REFUSED',
});

export const ROLES = Object.freeze(['viewer', 'operator', 'engineer', 'integrator']);

/* Action gate table: role membership plus whether the action is consequential.
   Consequential actions additionally require an explicit scoped grant. */
export const ACTIONS = Object.freeze({
 'read-project': { roles: ['viewer', 'operator', 'engineer', 'integrator'], consequential: false },
 'modify-project': { roles: ['engineer', 'integrator'], consequential: false },
 'run-simulation': { roles: ['operator', 'engineer'], consequential: false },
 'export-report': { roles: ['operator', 'engineer', 'integrator'], consequential: false },
 'authorize-physical-control': { roles: ['integrator'], consequential: true },
 'program-external-ecu': { roles: ['integrator'], consequential: true },
 'deploy-production': { roles: ['integrator'], consequential: true },
});

export const CONSEQUENTIAL_OPERATIONS = Object.freeze(['physical-vehicle-control', 'external-ecu-programming', 'production-deployment']);
const IMPORT_TYPES = Object.freeze(['json', 'csv', 'txt']);

const fail = message => { throw new Error('Security gate: ' + message); };
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const failClosed = (action, role, detail) => ({ decision: SECURITY_LIMITS.REFUSED, action, role, detail, executed: false });

/* Role-based decision. Unknown actions, unknown roles and missing grants are
   refused with a visible reason; the table is never widened at runtime. */
export function authorize(action, role, grant = null) {
 if (typeof action !== 'string' || !Object.hasOwn(ACTIONS, action)) return failClosed(action, role, 'unknown action; refusing by default');
 if (!ROLES.includes(role)) return failClosed(action, role, 'unknown role');
 const rule = ACTIONS[action];
 if (!rule.roles.includes(role)) return failClosed(action, role, `role ${role} is not permitted ${action}`);
 if (!rule.consequential) return { decision: SECURITY_LIMITS.AUTHORIZED, action, role, detail: 'role membership suffices' };
 if (!plain(grant) || grant.explicit !== true || grant.scope !== action) return failClosed(action, role, 'consequential operation requires an explicit scoped grant');
 return { decision: SECURITY_LIMITS.AUTHORIZED, action, role, detail: 'explicit scoped grant presented' };
}

/* Controlled-operation broker: every attempt is decided by `authorize` and
   recorded in the redacting security event log. Permits are decisions for a
   downstream executor, never execution authority. */
export function createControlledOperations({ limit = 256 } = {}) {
 const audit = createEventLog({ limit });
 function attempt({ at, action, role, grant = null, subject = 'controlled-operation' }) {
  const decision = authorize(action, role, grant);
  audit.record({
   at, kind: 'security', actor: role, subject,
   outcome: decision.decision === SECURITY_LIMITS.AUTHORIZED ? 'permitted' : 'refused',
   detail: { reason: decision.detail, reference: String(action).slice(0, 100) },
  });
  return { ...decision, executionAuthority: false, note: 'decision only; no executor is invoked by this gate' };
 }
 return Object.freeze({ attempt, audit: () => audit.snapshot() });
}

/* Imported-file validation: reject path traversal, control characters, wrong
   declared types and oversize text before any importer sees the bytes. */
export function validateImportedDocument({ name, declaredType, text }) {
 if (typeof name !== 'string' || !name.length || name.length > SECURITY_LIMITS.maxNameLength) fail('invalid document name');
 const base = name.replace(/\\/g, '/');
 if (base.includes('..') || base.startsWith('/') || /^[a-zA-Z]:/.test(base) || base.split('/').some(part => part === '' || part === '.')) fail('unsafe document path');
 if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(base)) fail('control characters in document name');
 if (!IMPORT_TYPES.includes(declaredType)) fail('unsupported declared import type');
 if (typeof text !== 'string' || new TextEncoder().encode(text).length > SECURITY_LIMITS.maxTextBytes) fail('document text exceeds bound or is not text');
 return Object.freeze({ name: base, declaredType, bytes: new TextEncoder().encode(text).length });
}

/* Physical-system isolation gate. Simulation never gains physical authority:
   a consequential physical operation is decided only against an explicit
   scoped, unexpired authorization on a virtual clock, and the decision record
   states that nothing was executed. */
export function requestPhysicalOperation({ operation, role, authorization, now }) {
 if (!CONSEQUENTIAL_OPERATIONS.includes(operation)) fail('not a consequential physical operation');
 if (typeof now !== 'number' || !Number.isFinite(now) || now < 0) fail('invalid evaluation time');
 const base = authorize(operation === 'physical-vehicle-control' ? 'authorize-physical-control' : operation === 'external-ecu-programming' ? 'program-external-ecu' : 'deploy-production', role, authorization);
 if (base.decision !== SECURITY_LIMITS.AUTHORIZED) return { ...base, operation, executed: false };
 if (typeof authorization.validUntil !== 'number' || !Number.isFinite(authorization.validUntil) || authorization.validUntil <= now) {
  return failClosed(operation, role, 'authorization expired or without a validity bound');
 }
 if (authorization.authorizedBy !== true && typeof authorization.approver !== 'string') {
  return failClosed(operation, role, 'authorization lacks a named approver');
 }
 return {
  decision: SECURITY_LIMITS.AUTHORIZED, operation, role, executed: false,
  detail: 'explicit unexpired scoped authorization presented; decision only',
  isolation: 'simulation and physical systems remain isolated; this gate grants no channel between them',
 };
}