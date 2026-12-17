/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// DIA-019 — Authorized ECU update provider interfaces (owner decisions 1 and 12,
// docs/governance/owner-decisions-2026-12-17.md).
//
// VIRTUAL ECU UPDATE PROVIDER SURFACE, SYNTHETIC ONLY. Declared synthetic providers,
// role-gated provider admission, and an update-session lifecycle (DRAFT -> AUTHORIZED ->
// INSTALLING -> COMPLETED, with REFUSED and ROLLED_BACK paths) are modelled here against
// virtual ECUs. Per owner decision 1 no real fleet, cloud service or vehicle deployment is
// claimed; per owner decision 12 physical targets are refused with a stated reason and
// STU-SAFE-001 constrains physical targets to read-only defaults, so no update path exists
// for a physical target. Package verification is a synthetic digest-binding scheme
// (signature = sha256 of providerId|verificationKey|packageSha256): it establishes
// integrity and authorship within this local surface only, not a public trust chain.
// The surface never opens a socket and never touches a filesystem beyond the bounded
// in-memory ledger.
//
// Fail-closed: every policy problem comes back as a structured refusal {ok:false, code,
// reason} and is recorded in the decision ledger, so a refusal is always a recorded run.

import { createHash } from 'node:crypto';

export const ECU_UPDATE_SCHEMA = 'zarc-studio.ecu-update-provider/1';
export const ECU_UPDATE_MODE = Object.freeze('VIRTUAL_SYNTHETIC');

export const ECU_UPDATE_STATES = Object.freeze(['DRAFT', 'AUTHORIZED', 'INSTALLING', 'COMPLETED', 'REFUSED', 'ROLLED_BACK']);
export const ECU_UPDATE_ROLES = Object.freeze(['viewer', 'contributor', 'reviewer', 'administrator']);

// Role gates. Provider admission and session authorization require the administrator
// role; installation requires reviewer or administrator. There is no path by which a
// viewer registers a provider, authorizes a session or installs anything.
export const ECU_UPDATE_GATES = Object.freeze({
  registerProvider: Object.freeze(['contributor', 'reviewer', 'administrator']),
  authorizeProvider: Object.freeze(['administrator']),
  openSession: Object.freeze(['contributor', 'reviewer', 'administrator']),
  authorizeSession: Object.freeze(['administrator']),
  installSession: Object.freeze(['reviewer', 'administrator']),
  rollbackSession: Object.freeze(['administrator']),
  refuseSession: Object.freeze(['viewer', 'contributor', 'reviewer', 'administrator'])
});

export const ECU_UPDATE_LIMITS = Object.freeze({
  providers: 32,
  sessions: 64,
  ledgerEntries: 512,
  idLength: 64,
  labelLength: 64
});

export const PHYSICAL_TARGET_REFUSAL_REASON =
  'Updates to physical targets are refused: physical hardware is excluded by owner decision 12 ' +
  '(docs/governance/owner-decisions-2026-12-17.md) and STU-SAFE-001 constrains physical targets to ' +
  'read-only defaults. HW-011 firmware programming remains open, so until real hardware exists the ' +
  'ECU update provider interface operates on virtual ECUs only.';

const fail = message => { throw new TypeError(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const id = value => typeof value === 'string' && value.length <= ECU_UPDATE_LIMITS.idLength && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
const label = value => typeof value === 'string' && value.length >= 1 && value.length <= ECU_UPDATE_LIMITS.labelLength;
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

/** Synthetic package verification: sha256 over the provider identity, its pinned
 * verification key and the package digest. Exported so reviewers and tests can
 * reproduce the scheme; it is an integrity binding, not a trust chain. */
export function syntheticPackageSignature({ providerId, verificationKey, packageSha256 }) {
  return createHash('sha256').update(`${providerId}|${verificationKey}|${packageSha256}`).digest('hex');
}

export function createEcuUpdateService({ now = Date.now } = {}) {
  require(typeof now === 'function', 'a clock function is required');
  const providers = new Map();
  const sessions = new Map();
  const ledger = [];
  let sequence = 0;

  const record = (subjectId, actor, decision, code, reason) => {
    ledger.push({ sequence: sequence++, subjectId: subjectId ?? null, actor: actor ?? null, decision, code, reason, at: now() });
    if (ledger.length > ECU_UPDATE_LIMITS.ledgerEntries) ledger.splice(0, ledger.length - ECU_UPDATE_LIMITS.ledgerEntries);
  };
  const refusal = (subjectId, actor, code, reason) => {
    record(subjectId, actor, 'REFUSED', code, reason);
    return { ok: false, code, reason, mode: ECU_UPDATE_MODE, virtualOnly: true };
  };
  const admitRole = (gate, actor) => {
    if (!actor || typeof actor !== 'object' || !id(actor.subject) || !ECU_UPDATE_ROLES.includes(actor.role))
      return 'the actor must be a registered subject with a collaboration role';
    if (!ECU_UPDATE_GATES[gate].includes(actor.role))
      return `role '${actor.role}' may not perform ${gate}; admitted roles: ${ECU_UPDATE_GATES[gate].join(', ')}`;
    return null;
  };
  const verifyPackage = (provider, pkg) => {
    if (pkg === null || typeof pkg !== 'object' || pkg.signature === undefined || pkg.signature === null || pkg.signature === '')
      return 'the update package is unsigned; this surface admits signed, verified packages only';
    if (!digest(pkg.signature))
      return 'the package signature must be a 64-hexadecimal digest';
    if (pkg.signature !== syntheticPackageSignature({ providerId: provider.providerId, verificationKey: provider.verificationKey, packageSha256: pkg.sha256 }))
      return 'the package signature does not verify against the provider verification key; the package is unverified';
    return null;
  };

  return Object.freeze({
    schema: ECU_UPDATE_SCHEMA,
    mode: ECU_UPDATE_MODE,
    virtualOnly: true,

    registerProvider(actor, request) {
      // Provider registration admits declared synthetic providers only. Anything else
      // is refused with a stated reason instead of being silently reinterpreted.
      const { providerId, providerClass, verificationKey } = request ?? {};
      const problem = admitRole('registerProvider', actor) ??
        (!exact(request ?? {}, ['providerId', 'providerClass', 'verificationKey']) ?
          'the provider registration must carry exactly providerId, providerClass and verificationKey' :
        !id(providerId) ? 'providerId must be a bounded identifier' :
        providerClass !== 'synthetic' ? "providerClass must be 'synthetic'; this surface admits declared synthetic providers only (owner decision 1: no real fleet, cloud or vehicle deployment is claimed)" :
        !digest(verificationKey) ? 'verificationKey must pin the provider with a 64-hexadecimal digest' :
        providers.size >= ECU_UPDATE_LIMITS.providers ? 'the provider limit is exhausted' :
        providers.has(providerId) ? 'duplicate providerId' :
        null);
      if (problem) return refusal(providerId ?? null, actor, 'PROVIDER_REFUSED', problem);
      providers.set(providerId, { providerId, providerClass: 'synthetic', verificationKey, state: 'DECLARED' });
      record(providerId, actor, 'PROVIDER_REGISTERED', 'ok', 'synthetic provider declared with pinned verification key ' + verificationKey);
      return { ok: true, providerId, state: 'DECLARED', mode: ECU_UPDATE_MODE };
    },

    authorizeProvider(actor, providerId) {
      const provider = providers.get(providerId);
      const problem = admitRole('authorizeProvider', actor) ??
        (!provider ? 'unknown provider' :
        provider.state !== 'DECLARED' ? `provider is ${provider.state}; only a DECLARED provider may be admitted` :
        null);
      if (problem) return refusal(providerId, actor, 'PROVIDER_REFUSED', problem);
      provider.state = 'AUTHORIZED';
      record(providerId, actor, 'PROVIDER_AUTHORIZED', 'ok', 'authorization gate passed; the synthetic provider is admitted');
      return { ok: true, providerId, state: 'AUTHORIZED', mode: ECU_UPDATE_MODE };
    },

    openSession(actor, request) {
      if (!exact(request ?? {}, ['sessionId', 'providerId', 'targetId', 'targetKind', 'package', 'fromFirmware', 'toFirmware']))
        return refusal(request?.sessionId ?? null, actor, 'SESSION_REFUSED',
          'the update-session request must carry exactly sessionId, providerId, targetId, targetKind, package, fromFirmware and toFirmware');
      const pkg = request.package;
      const shapeProblem = admitRole('openSession', actor) ??
        (!id(request.sessionId) ? 'sessionId must be a bounded identifier' :
        !id(request.providerId) ? 'providerId must be a bounded identifier' :
        !id(request.targetId) ? 'targetId must be a bounded identifier' :
        !label(request.fromFirmware) || !label(request.toFirmware) ? 'firmware labels must be bounded non-empty strings' :
        pkg === null || typeof pkg !== 'object' || Array.isArray(pkg) ||
          !Object.keys(pkg).every(key => key === 'sha256' || key === 'signature') || !Object.hasOwn(pkg, 'sha256') ?
          'package must carry sha256 and may carry a signature, and nothing else' :
        !digest(pkg.sha256) ? 'package.sha256 must pin the package with a 64-hexadecimal digest' :
        sessions.size >= ECU_UPDATE_LIMITS.sessions ? 'the session limit is exhausted' :
        sessions.has(request.sessionId) ? 'duplicate sessionId' :
        null);
      if (shapeProblem) return refusal(request.sessionId, actor, 'SESSION_REFUSED', shapeProblem);
      // Owner decision 12 and STU-SAFE-001: physical targets keep read-only defaults.
      // A session naming a physical target is refused with the stated reason.
      if (request.targetKind === 'physical')
        return refusal(request.sessionId, actor, 'PHYSICAL_TARGET_REFUSED', PHYSICAL_TARGET_REFUSAL_REASON);
      if (request.targetKind !== 'virtual')
        return refusal(request.sessionId, actor, 'SESSION_REFUSED',
          `targetKind '${request.targetKind}' is not recognised; only 'virtual' and 'physical' exist, and only virtual targets are admissible`);
      const provider = providers.get(request.providerId);
      // An unknown or undeclared provider is unauthorized and is refused, never defaulted.
      if (!provider || provider.state !== 'AUTHORIZED')
        return refusal(request.sessionId, actor, 'PROVIDER_REFUSED',
          `provider '${request.providerId}' is not an admitted synthetic ECU update provider; only registered, authorized synthetic providers may open update sessions`);
      const packageProblem = verifyPackage(provider, pkg);
      if (packageProblem) return refusal(request.sessionId, actor, 'PACKAGE_UNVERIFIED', packageProblem);
      sessions.set(request.sessionId, {
        ...request, package: { ...pkg }, providerId: request.providerId,
        state: 'DRAFT', history: []
      });
      record(request.sessionId, actor, 'SESSION_OPENED', 'ok', 'update session opened in DRAFT against a virtual ECU');
      return { ok: true, sessionId: request.sessionId, state: 'DRAFT', mode: ECU_UPDATE_MODE };
    },

    authorizeSession(actor, sessionId) {
      const session = sessions.get(sessionId);
      const problem = admitRole('authorizeSession', actor) ??
        (!session ? 'unknown session' :
        session.state !== 'DRAFT' ? `session is ${session.state}; only DRAFT may be authorized` :
        null);
      if (problem) return refusal(sessionId, actor, 'SESSION_REFUSED', problem);
      const provider = providers.get(session.providerId);
      if (!provider || provider.state !== 'AUTHORIZED')
        return refusal(sessionId, actor, 'PROVIDER_REFUSED',
          `provider '${session.providerId}' is not an admitted synthetic ECU update provider; authorization requires an admitted provider`);
      // Fail-closed package verification at the authorization gate: unsigned or
      // unverified packages are refused, never installed.
      const packageProblem = verifyPackage(provider, session.package);
      if (packageProblem) return refusal(sessionId, actor, 'PACKAGE_UNVERIFIED', packageProblem);
      session.state = 'AUTHORIZED';
      record(sessionId, actor, 'SESSION_AUTHORIZED', 'ok', 'authorization gate passed; package verified against the provider key');
      return { ok: true, sessionId, state: 'AUTHORIZED', mode: ECU_UPDATE_MODE };
    },

    installSession(actor, sessionId) {
      const session = sessions.get(sessionId);
      const problem = admitRole('installSession', actor) ??
        (!session ? 'unknown session' :
        session.state !== 'AUTHORIZED' ? `session is ${session.state}; only AUTHORIZED sessions may install` :
        null);
      if (problem) return refusal(sessionId, actor, 'INSTALL_REFUSED', problem);
      const provider = providers.get(session.providerId);
      const packageProblem = verifyPackage(provider, session.package);
      if (packageProblem) return refusal(sessionId, actor, 'PACKAGE_UNVERIFIED', packageProblem);
      session.state = 'INSTALLING';
      session.history.push({ from: session.fromFirmware, to: session.toFirmware, at: now() });
      session.state = 'COMPLETED';
      record(sessionId, actor, 'SESSION_COMPLETED', 'ok',
        `virtual ECU ${session.targetId} updated from ${session.fromFirmware} to ${session.toFirmware} (synthetic)`);
      return { ok: true, sessionId, state: 'COMPLETED', targetId: session.targetId, mode: ECU_UPDATE_MODE };
    },

    rollbackSession(actor, sessionId, { reason } = {}) {
      const session = sessions.get(sessionId);
      const problem = admitRole('rollbackSession', actor) ??
        (!session ? 'unknown session' :
        session.state !== 'COMPLETED' ? `session is ${session.state}; only a COMPLETED session may be rolled back` :
        typeof reason !== 'string' || !reason.trim() || reason.length > 512 ? 'a rollback needs a stated reason of at most 512 characters' :
        null);
      if (problem) return refusal(sessionId, actor, 'ROLLBACK_REFUSED', problem);
      const applied = session.toFirmware;
      session.toFirmware = session.fromFirmware;
      session.state = 'ROLLED_BACK';
      record(sessionId, actor, 'SESSION_ROLLED_BACK', 'ok',
        `${reason.trim()}; virtual ECU ${session.targetId} restored from ${applied} to ${session.fromFirmware}`);
      return { ok: true, sessionId, state: 'ROLLED_BACK', firmware: session.fromFirmware, mode: ECU_UPDATE_MODE };
    },

    refuseSession(actor, sessionId, reason) {
      const session = sessions.get(sessionId);
      const problem = admitRole('refuseSession', actor) ??
        (!session ? 'unknown session' :
        ['COMPLETED', 'REFUSED', 'ROLLED_BACK'].includes(session.state) ? `session is ${session.state}; a terminal session cannot be refused` :
        typeof reason !== 'string' || !reason.trim() || reason.length > 512 ? 'a refusal needs a stated reason of at most 512 characters' :
        null);
      if (problem) return refusal(sessionId, actor, 'REFUSAL_REFUSED', problem);
      session.state = 'REFUSED';
      record(sessionId, actor, 'SESSION_REFUSED_BY_AUTHORIZATION', 'ok', reason.trim());
      return { ok: true, sessionId, state: 'REFUSED', reason: reason.trim(), mode: ECU_UPDATE_MODE };
    },

    getSession(sessionId) {
      const session = sessions.get(sessionId);
      if (!session) return { ok: false, code: 'UNKNOWN_SESSION', reason: 'unknown session', mode: ECU_UPDATE_MODE };
      return {
        ok: true, sessionId, state: session.state, providerId: session.providerId,
        targetId: session.targetId, targetKind: session.targetKind,
        firmware: { from: session.fromFirmware, to: session.toFirmware },
        package: { ...session.package }, history: session.history.map(entry => ({ ...entry })),
        mode: ECU_UPDATE_MODE
      };
    },

    providers() {
      return [...providers.values()].map(provider => ({ providerId: provider.providerId, state: provider.state }));
    },

    inventory() {
      return [...sessions.entries()].map(([sessionId, session]) => ({ sessionId, state: session.state, targetId: session.targetId }));
    },

    ledgerEntries() {
      return ledger.map(entry => ({ ...entry }));
    }
  });
}