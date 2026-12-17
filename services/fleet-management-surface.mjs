/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// SDV-028 — Fleet-compatible management interfaces with proper authorization
// (owner decision 2026-12-17, decision 1).
//
// VIRTUAL FLEET MANAGEMENT SURFACE, LOOPBACK/SYNTHETIC ONLY. A fleet inventory,
// per-target state, command authorization and bounded batch operations are
// modelled here against synthetic virtual targets. No real fleet, cloud service
// or vehicle is managed, reachable or implied; the surface holds no transport.
//
// Fail-closed: every policy problem comes back as a structured refusal
// {ok:false, code, reason} and is recorded in the decision ledger, so a refusal
// is always a recorded run. Batch operations are atomic: an unknown target or a
// refused command refuses the whole batch and applies nothing.

export const FLEET_SCHEMA = 'zarc-studio.fleet-management-surface/1';
export const FLEET_MODE = Object.freeze('LOOPBACK_SYNTHETIC');

export const FLEET_TARGET_STATES = Object.freeze(['IDLE', 'ACTIVE', 'OFFLINE']);
export const FLEET_COMMANDS = Object.freeze(['query-state', 'snapshot', 'reset']);
export const FLEET_ROLES = Object.freeze(['viewer', 'contributor', 'reviewer', 'administrator']);

// Command authorization gates. Only reviewer and administrator roles may issue a
// command; viewer and unregistered actors are refused with a stated reason.
export const FLEET_GATES = Object.freeze({
  registerTarget: Object.freeze(['contributor', 'reviewer', 'administrator']),
  admitCommand: Object.freeze(['reviewer', 'administrator']),
  runBatch: Object.freeze(['reviewer', 'administrator']),
  markOffline: Object.freeze(['administrator'])
});

export const FLEET_LIMITS = Object.freeze({
  targets: 64,
  batchTargets: 16,
  commandsPerTarget: 64,
  ledgerEntries: 512,
  idLength: 64
});

const fail = message => { throw new TypeError(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const id = value => typeof value === 'string' && value.length <= FLEET_LIMITS.idLength && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

export function createFleetManagementService({ now = Date.now } = {}) {
  require(typeof now === 'function', 'a clock function is required');
  const targets = new Map();
  const ledger = [];
  let sequence = 0;

  const record = (targetId, actor, decision, code, reason) => {
    ledger.push({ sequence: sequence++, targetId: targetId ?? null, actor: actor ?? null, decision, code, reason, at: now() });
    if (ledger.length > FLEET_LIMITS.ledgerEntries) ledger.splice(0, ledger.length - FLEET_LIMITS.ledgerEntries);
  };
  const refusal = (targetId, actor, code, reason) => {
    record(targetId, actor, 'REFUSED', code, reason);
    return { ok: false, code, reason, mode: FLEET_MODE, virtualOnly: true };
  };
  const admitRole = (gate, actor) => {
    if (!actor || typeof actor !== 'object' || !id(actor.subject) || !FLEET_ROLES.includes(actor.role))
      return 'the actor must be a registered subject with a collaboration role';
    if (!FLEET_GATES[gate].includes(actor.role))
      return `role '${actor.role}' may not perform ${gate}; admitted roles: ${FLEET_GATES[gate].join(', ')}`;
    return null;
  };
  const applyCommand = (target, command, actor) => {
    if (target.status === 'OFFLINE') return `target ${target.targetId} is OFFLINE; a command is refused until it is re-registered`;
    if (target.commands.length >= FLEET_LIMITS.commandsPerTarget) return `target ${target.targetId} has exhausted its command limit`;
    target.commands.push({ command, actor: actor.subject, at: now() });
    if (command === 'reset') target.status = 'IDLE';
    else if (command === 'snapshot' || command === 'query-state') target.status = 'ACTIVE';
    return null;
  };

  return Object.freeze({
    schema: FLEET_SCHEMA,
    mode: FLEET_MODE,
    virtualOnly: true,

    registerTarget(actor, { targetId, kind = 'virtual' } = {}) {
      const problem = admitRole('registerTarget', actor) ??
        (!id(targetId) ? 'targetId must be a bounded identifier' :
        kind !== 'virtual' ? "kind must be 'virtual'; real fleet targets are not admitted by this surface" :
        targets.size >= FLEET_LIMITS.targets && !targets.has(targetId) ? 'the fleet inventory limit is exhausted' :
        targets.has(targetId) ? 'duplicate targetId' : null);
      if (problem) return refusal(targetId, actor, 'TARGET_REFUSED', problem);
      targets.set(targetId, { targetId, kind, status: 'IDLE', commands: [], registeredBy: actor.subject });
      record(targetId, actor, 'TARGET_REGISTERED', 'ok', 'synthetic virtual target registered in IDLE');
      return { ok: true, targetId, state: 'IDLE', mode: FLEET_MODE };
    },

    admitCommand(actor, { targetId, command } = {}) {
      const target = targets.get(targetId);
      const problem = admitRole('admitCommand', actor) ??
        (!target ? 'unknown target' :
        !FLEET_COMMANDS.includes(command) ? `command '${String(command)}' is outside the admitted command set ${FLEET_COMMANDS.join(', ')}` :
        null);
      if (problem) return refusal(targetId, actor, 'COMMAND_REFUSED', problem);
      const applied = applyCommand(target, command, actor);
      if (applied) return refusal(targetId, actor, 'COMMAND_REFUSED', applied);
      record(targetId, actor, 'COMMAND_APPLIED', 'ok', `command '${command}' applied to the synthetic target`);
      return { ok: true, targetId, command, state: target.status, mode: FLEET_MODE };
    },

    runBatch(actor, { targetIds, command } = {}) {
      const problem = admitRole('runBatch', actor) ??
        (!Array.isArray(targetIds) || targetIds.length < 1 || targetIds.length > FLEET_LIMITS.batchTargets ?
          `targetIds must list between 1 and ${FLEET_LIMITS.batchTargets} targets` :
        !FLEET_COMMANDS.includes(command) ? `command '${String(command)}' is outside the admitted command set ${FLEET_COMMANDS.join(', ')}` :
        null);
      if (problem) return refusal(null, actor, 'BATCH_REFUSED', problem);
      if (new Set(targetIds).size !== targetIds.length) return refusal(null, actor, 'BATCH_REFUSED', 'targetIds must not repeat a target');
      // Atomic admission: validate the whole batch before anything is applied.
      const unknown = targetIds.filter(targetId => !targets.has(targetId));
      if (unknown.length) return refusal(null, actor, 'BATCH_REFUSED', 'batch contains unknown target(s): ' + unknown.join(', '));
      const blocked = targetIds.filter(targetId => {
        const target = targets.get(targetId);
        return target.status === 'OFFLINE' || target.commands.length >= FLEET_LIMITS.commandsPerTarget;
      });
      if (blocked.length) return refusal(null, actor, 'BATCH_REFUSED', 'batch contains target(s) that refuse the command: ' + blocked.join(', '));
      for (const targetId of targetIds) applyCommand(targets.get(targetId), command, actor);
      record(null, actor, 'BATCH_APPLIED', 'ok', `command '${command}' applied to ${targetIds.length} synthetic target(s)`);
      return { ok: true, command, applied: targetIds.length, targetIds: [...targetIds], mode: FLEET_MODE };
    },

    markOffline(actor, { targetId } = {}) {
      const target = targets.get(targetId);
      const problem = admitRole('markOffline', actor) ??
        (!target ? 'unknown target' :
        target.status === 'OFFLINE' ? 'target is already OFFLINE' : null);
      if (problem) return refusal(targetId, actor, 'OFFLINE_REFUSED', problem);
      target.status = 'OFFLINE';
      record(targetId, actor, 'TARGET_MARKED_OFFLINE', 'ok', 'synthetic target moved to OFFLINE');
      return { ok: true, targetId, state: 'OFFLINE', mode: FLEET_MODE };
    },

    getTarget(targetId) {
      const target = targets.get(targetId);
      if (!target) return { ok: false, code: 'UNKNOWN_TARGET', reason: 'unknown target', mode: FLEET_MODE };
      return { ok: true, targetId, state: target.status, commandCount: target.commands.length, lastCommand: target.commands.at(-1)?.command ?? null, mode: FLEET_MODE };
    },

    inventory() {
      return [...targets.values()].map(target => ({ targetId: target.targetId, kind: target.kind, state: target.status }));
    },

    ledgerEntries() {
      return ledger.map(entry => ({ ...entry }));
    }
  });
}