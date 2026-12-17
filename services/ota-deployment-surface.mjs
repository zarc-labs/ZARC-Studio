/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// SDV-024 — Authorized OTA deployment interfaces (owner decision 2026-12-17, decision 1).
//
// VIRTUAL OTA DEPLOYMENT SURFACE, LOOPBACK/SYNTHETIC ONLY. A campaign manifest, a staged
// rollout state machine, role-gated authorization (admit/refuse), digest-pinned artefacts
// and rollback linkage are modelled here against synthetic targets. No real fleet, cloud
// service or vehicle deployment is claimed, reachable or implied; the surface never opens
// a socket and never touches a filesystem beyond the bounded in-memory ledger.
//
// Fail-closed: every policy problem comes back as a structured refusal {ok:false, code,
// reason} and is recorded in the decision ledger, so a refusal is always a recorded run.

export const OTA_SCHEMA = 'zarc-studio.ota-deployment-surface/1';
export const OTA_MODE = Object.freeze('LOOPBACK_SYNTHETIC');

export const OTA_STATES = Object.freeze(['DRAFT', 'ADMITTED', 'ROLLOUT', 'COMPLETED', 'REFUSED', 'ROLLED_BACK']);
export const OTA_ROLES = Object.freeze(['viewer', 'contributor', 'reviewer', 'administrator']);

// Role gates. admit requires the administrator role; every other role may only refuse.
// There is no path by which a viewer admits, advances or rolls back anything.
export const OTA_GATES = Object.freeze({
  registerArtifact: Object.freeze(['contributor', 'reviewer', 'administrator']),
  createCampaign: Object.freeze(['contributor', 'reviewer', 'administrator']),
  admitCampaign: Object.freeze(['administrator']),
  refuseCampaign: Object.freeze(['viewer', 'contributor', 'reviewer', 'administrator']),
  advanceStage: Object.freeze(['reviewer', 'administrator']),
  rollbackCampaign: Object.freeze(['administrator'])
});

export const OTA_LIMITS = Object.freeze({
  campaigns: 64,
  stagesPerCampaign: 8,
  ledgerEntries: 512,
  idLength: 64,
  artefactsPerCampaign: 8
});

const fail = message => { throw new TypeError(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const id = value => typeof value === 'string' && value.length <= OTA_LIMITS.idLength && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const share = value => Number.isSafeInteger(value) && value >= 1 && value <= 100;
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

function validateManifest(manifest) {
  if (!exact(manifest, ['campaignId', 'targetClass', 'artifactSha256', 'stages', 'rollbackFrom']))
    return 'the campaign manifest must carry exactly campaignId, targetClass, artifactSha256, stages and rollbackFrom';
  if (!id(manifest.campaignId)) return 'campaignId must be a bounded identifier';
  // Decision 1 admits synthetic targets only. A manifest that names anything else is
  // refused with a stated reason instead of being silently reinterpreted.
  if (manifest.targetClass !== 'synthetic')
    return "targetClass must be 'synthetic'; real fleet, cloud or vehicle targets are not admitted by this surface";
  if (!digest(manifest.artifactSha256)) return 'artifactSha256 must pin the artefact with a 64-hexadecimal sha256 digest';
  if (!Array.isArray(manifest.stages) || manifest.stages.length < 1 || manifest.stages.length > OTA_LIMITS.stagesPerCampaign)
    return `stages must list between 1 and ${OTA_LIMITS.stagesPerCampaign} rollout stages`;
  let previous = 0;
  for (const stage of manifest.stages) {
    if (!exact(stage, ['stage', 'sharePercent']) || !Number.isSafeInteger(stage.stage) || stage.stage < 1 || !share(stage.sharePercent))
      return 'every stage must carry an integer stage number and a sharePercent between 1 and 100';
    if (stage.sharePercent <= previous) return 'stage shares must increase strictly; the final stage must reach 100';
    previous = stage.sharePercent;
  }
  if (previous !== 100) return 'the final rollout stage must reach 100 percent';
  if (manifest.rollbackFrom !== null) {
    if (!exact(manifest.rollbackFrom, ['campaignId', 'artifactSha256']) || !id(manifest.rollbackFrom.campaignId) ||
        !digest(manifest.rollbackFrom.artifactSha256))
      return 'rollbackFrom must be null or link a prior campaignId with its pinned artefact digest';
  }
  return null;
}

export function createOtaDeploymentService({ now = Date.now } = {}) {
  require(typeof now === 'function', 'a clock function is required');
  const campaigns = new Map();
  const artefacts = new Map(); // campaignId -> Set of pinned sha256
  const ledger = [];
  let sequence = 0;

  const record = (campaignId, actor, decision, code, reason) => {
    ledger.push({ sequence: sequence++, campaignId: campaignId ?? null, actor: actor ?? null, decision, code, reason, at: now() });
    if (ledger.length > OTA_LIMITS.ledgerEntries) ledger.splice(0, ledger.length - OTA_LIMITS.ledgerEntries);
  };
  const refusal = (campaignId, actor, code, reason) => {
    record(campaignId, actor, 'REFUSED', code, reason);
    return { ok: false, code, reason, mode: OTA_MODE, virtualOnly: true };
  };
  const admitRole = (gate, actor) => {
    if (!actor || typeof actor !== 'object' || !id(actor.subject) || !OTA_ROLES.includes(actor.role))
      return 'the actor must be a registered subject with a collaboration role';
    if (!OTA_GATES[gate].includes(actor.role))
      return `role '${actor.role}' may not perform ${gate}; admitted roles: ${OTA_GATES[gate].join(', ')}`;
    return null;
  };

  return Object.freeze({
    schema: OTA_SCHEMA,
    mode: OTA_MODE,
    virtualOnly: true,

    registerArtifact(actor, { campaignId, sha256 } = {}) {
      // Artefacts are pinned against a campaign id; the campaign may be created
      // before or after its artefact is registered, but admission requires the pin.
      const problem = admitRole('registerArtifact', actor) ??
        (!id(campaignId) ? 'campaignId must be a bounded identifier' :
        !digest(sha256) ? 'sha256 must be a 64-hexadecimal digest' :
        null);
      if (problem) return refusal(campaignId, actor, 'ARTIFACT_REFUSED', problem);
      const pinned = artefacts.get(campaignId) ?? new Set();
      if (pinned.size >= OTA_LIMITS.artefactsPerCampaign) return refusal(campaignId, actor, 'ARTEFACT_LIMIT', 'the campaign artefact pin limit is exhausted');
      pinned.add(sha256);
      artefacts.set(campaignId, pinned);
      record(campaignId, actor, 'ARTIFACT_REGISTERED', 'ok', 'digest pinned: ' + sha256);
      return { ok: true, campaignId, sha256, mode: OTA_MODE };
    },

    createCampaign(actor, manifest) {
      const manifestProblem = validateManifest(manifest);
      const problem = manifestProblem ?? admitRole('createCampaign', actor) ??
        (campaigns.size >= OTA_LIMITS.campaigns ? 'the campaign limit is exhausted' :
        campaigns.has(manifest.campaignId) ? 'duplicate campaignId' :
        (manifest.rollbackFrom && !campaigns.has(manifest.rollbackFrom.campaignId) ? 'rollbackFrom names an unknown prior campaign' : null));
      if (problem) return refusal(manifest?.campaignId ?? null, actor, 'CAMPAIGN_REFUSED', problem);
      campaigns.set(manifest.campaignId, { manifest, state: 'DRAFT', stageIndex: 0, deployedShares: [] });
      record(manifest.campaignId, actor, 'CAMPAIGN_CREATED', 'ok', 'campaign manifest admitted in DRAFT');
      return { ok: true, campaignId: manifest.campaignId, state: 'DRAFT', mode: OTA_MODE };
    },

    admitCampaign(actor, campaignId) {
      const campaign = campaigns.get(campaignId);
      const problem = admitRole('admitCampaign', actor) ??
        (!campaign ? 'unknown campaign' :
        campaign.state !== 'DRAFT' ? `campaign is ${campaign.state}; only DRAFT may be admitted` :
        !artefacts.get(campaignId)?.has(campaign.manifest.artifactSha256) ? 'the pinned artefact digest is not registered; admission requires digest pinning' :
        null);
      if (problem) return refusal(campaignId, actor, 'ADMISSION_REFUSED', problem);
      campaign.state = 'ADMITTED';
      record(campaignId, actor, 'CAMPAIGN_ADMITTED', 'ok', 'authorization gate passed; staged rollout may begin');
      return { ok: true, campaignId, state: 'ADMITTED', mode: OTA_MODE };
    },

    refuseCampaign(actor, campaignId, reason) {
      const campaign = campaigns.get(campaignId);
      const problem = admitRole('refuseCampaign', actor) ??
        (!campaign ? 'unknown campaign' :
        ['COMPLETED', 'REFUSED', 'ROLLED_BACK'].includes(campaign.state) ? `campaign is ${campaign.state}; a terminal campaign cannot be refused` :
        typeof reason !== 'string' || !reason.trim() || reason.length > 512 ? 'a refusal needs a stated reason of at most 512 characters' :
        null);
      if (problem) return refusal(campaignId, actor, 'REFUSAL_REFUSED', problem);
      campaign.state = 'REFUSED';
      record(campaignId, actor, 'CAMPAIGN_REFUSED_BY_AUTHORIZATION', 'ok', reason.trim());
      return { ok: true, campaignId, state: 'REFUSED', reason: reason.trim(), mode: OTA_MODE };
    },

    advanceStage(actor, campaignId) {
      const campaign = campaigns.get(campaignId);
      const problem = admitRole('advanceStage', actor) ??
        (!campaign ? 'unknown campaign' :
        campaign.state !== 'ADMITTED' && campaign.state !== 'ROLLOUT' ? `campaign is ${campaign.state}; only ADMITTED or ROLLOUT may advance` :
        campaign.stageIndex >= campaign.manifest.stages.length ? 'every rollout stage has been deployed' :
        null);
      if (problem) return refusal(campaignId, actor, 'STAGE_REFUSED', problem);
      const stage = campaign.manifest.stages[campaign.stageIndex];
      // Digest pinning: deployment only proceeds when the pinned artefact digest is
      // registered, so a drifted or unregistered artefact is refused, never deployed.
      if (!artefacts.get(campaignId)?.has(campaign.manifest.artifactSha256))
        return refusal(campaignId, actor, 'ARTIFACT_DIGEST_MISMATCH', 'the pinned artefact digest is no longer registered; the stage is refused');
      campaign.state = 'ROLLOUT';
      campaign.stageIndex += 1;
      campaign.deployedShares.push(stage.sharePercent);
      const completed = campaign.stageIndex === campaign.manifest.stages.length;
      if (completed) campaign.state = 'COMPLETED';
      record(campaignId, actor, completed ? 'CAMPAIGN_COMPLETED' : 'STAGE_DEPLOYED', 'ok',
        `stage ${stage.stage} deployed at ${stage.sharePercent} percent (synthetic)`);
      return { ok: true, campaignId, stage: stage.stage, sharePercent: stage.sharePercent, state: campaign.state, mode: OTA_MODE };
    },

    rollbackCampaign(actor, campaignId, { reason } = {}) {
      const campaign = campaigns.get(campaignId);
      const problem = admitRole('rollbackCampaign', actor) ??
        (!campaign ? 'unknown campaign' :
        campaign.state !== 'ROLLOUT' ? `campaign is ${campaign.state}; only a campaign in ROLLOUT may be rolled back` :
        campaign.manifest.rollbackFrom === null ? 'rollback linkage is required: the campaign declares no rollbackFrom link' :
        typeof reason !== 'string' || !reason.trim() || reason.length > 512 ? 'a rollback needs a stated reason of at most 512 characters' :
        !campaigns.has(campaign.manifest.rollbackFrom.campaignId) ? 'the linked prior campaign is unknown' :
        null);
      if (problem) return refusal(campaignId, actor, 'ROLLBACK_REFUSED', problem);
      campaign.state = 'ROLLED_BACK';
      record(campaignId, actor, 'CAMPAIGN_ROLLED_BACK', 'ok',
        `${reason.trim()}; restored to linked campaign ${campaign.manifest.rollbackFrom.campaignId} at digest ${campaign.manifest.rollbackFrom.artifactSha256}`);
      return { ok: true, campaignId, state: 'ROLLED_BACK', rollbackTo: campaign.manifest.rollbackFrom, mode: OTA_MODE };
    },

    getCampaign(campaignId) {
      const campaign = campaigns.get(campaignId);
      if (!campaign) return { ok: false, code: 'UNKNOWN_CAMPAIGN', reason: 'unknown campaign', mode: OTA_MODE };
      return { ok: true, campaignId, state: campaign.state, manifest: campaign.manifest, deployedShares: [...campaign.deployedShares], mode: OTA_MODE };
    },

    inventory() {
      return [...campaigns.entries()].map(([campaignId, campaign]) => ({ campaignId, state: campaign.state }));
    },

    ledgerEntries() {
      return ledger.map(entry => ({ ...entry }));
    }
  });
}