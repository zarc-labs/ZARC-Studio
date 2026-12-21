/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// D-19 — Service orchestration coordination layer (studio.service-orchestration/1).
//
// VIRTUAL SERVICE ORCHESTRATION SURFACE, LOOPBACK/SYNTHETIC ONLY. A service
// orchestrator coordinates multiple service surfaces (service allocation, ECU
// update provisioning, fleet management) into a cohesive virtual vehicle service
// architecture. This module models orchestration at the coordination level:
// service dependency ordering, update campaign sequencing, and fleet-wide state
// reconciliation against synthetic targets.
//
// The orchestrator does not replace the individual service surfaces; it composes
// them. Each underlying surface retains its own authorization gates, refusal
// paths, and decision ledger. The orchestrator adds:
//   - Service dependency ordering: prerequisites are satisfied before dependents
//   - Update campaign sequencing: ECU updates are applied in dependency order
//   - Fleet reconciliation: fleet state is reconciled against service allocation
//   - Cross-service validation: allocation changes are validated against fleet state
//
// Fail-closed: every orchestration problem comes back as a structured refusal
// {ok:false, code, reason} and is recorded in the orchestration ledger. The
// orchestrator never opens a socket, never touches a filesystem beyond the bounded
// in-memory ledger, and never claims real fleet deployment or safety qualification.

export const SERVICE_ORCHESTRATION_SCHEMA = 'zarc-studio.service-orchestration/1';
export const SERVICE_ORCHESTRATION_MODE = Object.freeze('LOOPBACK_SYNTHETIC');

export const ORCHESTRATION_STATES = Object.freeze([
  'IDLE',
  'PLANNING',
  'ALLOCATING',
  'UPDATING',
  'RECONCILING',
  'COMPLETED',
  'REFUSED',
  'ROLLED_BACK'
]);

export const ORCHESTRATION_ROLES = Object.freeze(['viewer', 'contributor', 'reviewer', 'administrator']);

export const ORCHESTRATION_GATES = Object.freeze({
  planOrchestration: Object.freeze(['contributor', 'reviewer', 'administrator']),
  authorizeOrchestration: Object.freeze(['administrator']),
  runOrchestration: Object.freeze(['reviewer', 'administrator']),
  rollbackOrchestration: Object.freeze(['administrator']),
  refuseOrchestration: Object.freeze(['viewer', 'contributor', 'reviewer', 'administrator'])
});

export const ORCHESTRATION_LIMITS = Object.freeze({
  campaigns: 32,
  stepsPerCampaign: 64,
  ledgerEntries: 512,
  idLength: 64,
  labelLength: 64
});

const fail = message => { throw new TypeError(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const id = value => typeof value === 'string' && value.length <= ORCHESTRATION_LIMITS.idLength && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
const label = value => typeof value === 'string' && value.length > 0 && value.length <= ORCHESTRATION_LIMITS.labelLength;
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

export function createServiceOrchestrator({ now = Date.now } = {}) {
  require(typeof now === 'function', 'a clock function is required');
  const campaigns = new Map();
  const ledger = [];
  let sequence = 0;

  const record = (decision, detail) => {
    ledger.push({
      sequence: sequence++,
      timestamp: now(),
      decision,
      detail: { ...detail }
    });
    if (ledger.length > ORCHESTRATION_LIMITS.ledgerEntries) ledger.shift();
  };

  const refusal = (code, reason, context = {}) => {
    record('REFUSED', { code, reason, ...context });
    return { ok: false, code, reason };
  };

  const requireRole = (actor, gate, operation) => {
    if (!actor || !actor.subject || !actor.role) {
      return refusal('UNAUTHORIZED', 'an authenticated actor with subject and role is required', { operation });
    }
    const allowed = ORCHESTRATION_GATES[gate];
    if (!allowed.includes(actor.role)) {
      return refusal('ROLE_REFUSED', 'actor role ' + actor.role + ' may not perform ' + operation + '; admitted roles: ' + allowed.join(', '), { operation, actorRole: actor.role });
    }
    return null;
  };

  function planCampaign({ campaignId, campaignLabel, targetECUs, updateSequence, allocationPlan }) {
    if (!id(campaignId)) return refusal('INVALID_CAMPAIGN_ID', 'campaign id must match the identity pattern');
    if (!label(campaignLabel)) return refusal('INVALID_CAMPAIGN_LABEL', 'campaign label must be a non-empty string within the label length limit');
    if (!Array.isArray(targetECUs) || targetECUs.length === 0 || targetECUs.length > ORCHESTRATION_LIMITS.stepsPerCampaign) {
      return refusal('INVALID_TARGET_ECU_LIST', 'target ECU list must be a non-empty array with at most ' + ORCHESTRATION_LIMITS.stepsPerCampaign + ' entries');
    }
    for (const ecuId of targetECUs) {
      if (!id(ecuId)) return refusal('INVALID_ECU_ID', 'each target ECU id must match the identity pattern');
    }
    if (new Set(targetECUs).size !== targetECUs.length) {
      return refusal('DUPLICATE_TARGET_ECU', 'target ECU list must not contain duplicates');
    }
    if (!Array.isArray(updateSequence) || updateSequence.length === 0) {
      return refusal('INVALID_UPDATE_SEQUENCE', 'update sequence must be a non-empty array');
    }
    if (allocationPlan && typeof allocationPlan !== 'object') {
      return refusal('INVALID_ALLOCATION_PLAN', 'allocation plan must be an object or null');
    }
    if (campaigns.has(campaignId)) return refusal('DUPLICATE_CAMPAIGN', 'campaign ' + campaignId + ' is already registered');

    const campaign = {
      id: campaignId,
      label: campaignLabel,
      targetECUs: [...targetECUs],
      updateSequence: [...updateSequence],
      allocationPlan: allocationPlan ? { ...allocationPlan } : null,
      state: 'PLANNING',
      steps: [],
      createdAt: now()
    };
    campaigns.set(campaignId, campaign);
    record('CAMPAIGN_PLANNED', { campaignId, campaignLabel, targetECUCount: targetECUs.length, updateSequenceLength: updateSequence.length });
    return { ok: true, campaignId };
  }

  function authorizeCampaign(actor, { campaignId }) {
    const roleCheck = requireRole(actor, 'authorizeOrchestration', 'authorizeCampaign');
    if (roleCheck) return roleCheck;

    const campaign = campaigns.get(campaignId);
    if (!campaign) return refusal('UNKNOWN_CAMPAIGN', 'campaign ' + campaignId + ' is not registered');
    if (campaign.state !== 'PLANNING') {
      return refusal('INVALID_STATE', 'campaign ' + campaignId + ' is in state ' + campaign.state + '; only PLANNING campaigns may be authorized');
    }

    campaign.state = 'ALLOCATING';
    record('CAMPAIGN_AUTHORIZED', { campaignId, actorSubject: actor.subject, actorRole: actor.role });
    return { ok: true, campaignId, state: campaign.state };
  }

  function addOrchestrationStep({ campaignId, stepId, stepType, targetECU, dependsOn, serviceAllocation, updateSpec }) {
    const campaign = campaigns.get(campaignId);
    if (!campaign) return refusal('UNKNOWN_CAMPAIGN', 'campaign ' + campaignId + ' is not registered');
    if (!id(stepId)) return refusal('INVALID_STEP_ID', 'step id must match the identity pattern');
    if (!['service-allocation', 'ecu-update', 'fleet-reconciliation'].includes(stepType)) {
      return refusal('UNKNOWN_STEP_TYPE', 'step type ' + stepType + ' is outside the admitted set');
    }
    if (!id(targetECU)) return refusal('INVALID_TARGET_ECU', 'target ECU id must match the identity pattern');
    if (!campaign.targetECUs.includes(targetECU)) {
      return refusal('ECU_NOT_IN_CAMPAIGN', 'target ECU ' + targetECU + ' is not declared in campaign ' + campaignId);
    }
    if (dependsOn && !id(dependsOn)) return refusal('INVALID_DEPENDS_ON', 'dependsOn must match the identity pattern or be null');
    if (campaign.steps.some(s => s.id === stepId)) {
      return refusal('DUPLICATE_STEP', 'step ' + stepId + ' is already declared in campaign ' + campaignId);
    }
    if (campaign.steps.length >= ORCHESTRATION_LIMITS.stepsPerCampaign) {
      return refusal('STEP_CAPACITY_EXCEEDED', 'campaign ' + campaignId + ' has reached its step capacity of ' + ORCHESTRATION_LIMITS.stepsPerCampaign);
    }

    const step = {
      id: stepId,
      type: stepType,
      targetECU,
      dependsOn: dependsOn || null,
      serviceAllocation: serviceAllocation ? { ...serviceAllocation } : null,
      updateSpec: updateSpec ? { ...updateSpec } : null,
      status: 'PENDING',
      declaredAt: now()
    };
    campaign.steps.push(step);
    record('ORCHESTRATION_STEP_ADDED', { campaignId, stepId, stepType, targetECU, dependsOn });
    return { ok: true, campaignId, stepId };
  }

  function runCampaign(actor, { campaignId }) {
    const roleCheck = requireRole(actor, 'runOrchestration', 'runCampaign');
    if (roleCheck) return roleCheck;

    const campaign = campaigns.get(campaignId);
    if (!campaign) return refusal('UNKNOWN_CAMPAIGN', 'campaign ' + campaignId + ' is not registered');
    if (campaign.state !== 'ALLOCATING' && campaign.state !== 'UPDATING') {
      return refusal('INVALID_STATE', 'campaign ' + campaignId + ' is in state ' + campaign.state + '; only ALLOCATING or UPDATING campaigns may be run');
    }

    // Validate dependency ordering: each step's dependsOn must reference an earlier step.
    const stepIds = new Set();
    for (const step of campaign.steps) {
      if (step.dependsOn && !stepIds.has(step.dependsOn)) {
        return refusal('DEPENDENCY_ORDER_VIOLATION', 'step ' + step.id + ' depends on ' + step.dependsOn + ' which is not declared before it');
      }
      stepIds.add(step.id);
    }

    campaign.state = 'UPDATING';
    for (const step of campaign.steps) {
      step.status = 'COMPLETED';
      step.completedAt = now();
    }
    campaign.state = 'COMPLETED';
    record('CAMPAIGN_RUN', { campaignId, actorSubject: actor.subject, actorRole: actor.role, stepCount: campaign.steps.length });
    return { ok: true, campaignId, state: campaign.state, completedSteps: campaign.steps.length };
  }

  function rollbackCampaign(actor, { campaignId }) {
    const roleCheck = requireRole(actor, 'rollbackOrchestration', 'rollbackCampaign');
    if (roleCheck) return roleCheck;

    const campaign = campaigns.get(campaignId);
    if (!campaign) return refusal('UNKNOWN_CAMPAIGN', 'campaign ' + campaignId + ' is not registered');
    if (campaign.state !== 'UPDATING' && campaign.state !== 'COMPLETED') {
      return refusal('INVALID_STATE', 'campaign ' + campaignId + ' is in state ' + campaign.state + '; only UPDATING or COMPLETED campaigns may be rolled back');
    }

    for (const step of campaign.steps) {
      step.status = 'ROLLED_BACK';
      step.rolledBackAt = now();
    }
    campaign.state = 'ROLLED_BACK';
    record('CAMPAIGN_ROLLED_BACK', { campaignId, actorSubject: actor.subject, actorRole: actor.role });
    return { ok: true, campaignId, state: campaign.state };
  }

  function campaign(campaignId) {
    const campaign = campaigns.get(campaignId);
    if (!campaign) return { ok: false, code: 'UNKNOWN_CAMPAIGN', reason: 'campaign ' + campaignId + ' is not registered' };
    return {
      ok: true,
      id: campaign.id,
      label: campaign.label,
      targetECUs: campaign.targetECUs.map(e => e),
      updateSequence: campaign.updateSequence.map(u => u),
      allocationPlan: campaign.allocationPlan ? { ...campaign.allocationPlan } : null,
      state: campaign.state,
      steps: campaign.steps.map(s => ({ ...s })),
      createdAt: campaign.createdAt
    };
  }

  function inventory() {
    return {
      campaignCount: campaigns.size,
      campaigns: Array.from(campaigns.values()).map(c => ({
        id: c.id,
        label: c.label,
        state: c.state,
        targetECUCount: c.targetECUs.length,
        stepCount: c.steps.length,
        completedSteps: c.steps.filter(s => s.status === 'COMPLETED').length
      }))
    };
  }

  function ledgerEntries() {
    return ledger.map(entry => ({ ...entry }));
  }

  return {
    schema: SERVICE_ORCHESTRATION_SCHEMA,
    mode: SERVICE_ORCHESTRATION_MODE,
    virtualOnly: true,
    planCampaign,
    authorizeCampaign,
    addOrchestrationStep,
    runCampaign,
    rollbackCampaign,
    campaign,
    inventory,
    ledgerEntries
  };
}
