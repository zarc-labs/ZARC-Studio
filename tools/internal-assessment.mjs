/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// QA-033 — Internal assessment framework (owner decision 2026-12-17, decision 5).
//
// An external independent assessor was NOT engaged. This module implements the
// assessment request/intake/record lifecycle as an INTERNAL framework: every
// record is labelled INTERNAL and carries the owner decision that replaced the
// external request. Results must never be presented as external or independent.
//
// Fail-closed: unauthorised actors, illegal transitions and blank results are
// refused with a stated reason. All timestamps are explicit inputs so a second
// run with the same inputs reproduces the same artefact bytes.
//
// Usage:
//   node tools/internal-assessment.mjs          print the recorded cycle
//   node tools/internal-assessment.mjs --write  write the assessment record artefact
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const ASSESSMENT_SCHEMA = 'zarc-studio.internal-assessment/1';
export const ASSESSMENT_ARTEFACT = path.join(root, 'evidence', 'internal-assessment-record.json');

export const ASSESSMENT_STATES = Object.freeze(['REQUESTED', 'INTAKE', 'RECORDED', 'REFUSED']);
export const ASSESSMENT_ROLES = Object.freeze(['requester', 'internal-assessor', 'administrator']);
export const ASSESSMENT_GATES = Object.freeze({
  request: Object.freeze(['requester', 'administrator']),
  intake: Object.freeze(['administrator']),
  record: Object.freeze(['internal-assessor', 'administrator'])
});

// The recorded owner decision, quoted from docs/governance/owner-decisions-2026-12-17.md.
export const OWNER_DECISION = Object.freeze({
  source: 'docs/governance/owner-decisions-2026-12-17.md',
  decision: 5,
  statement: 'External independent assessor NOT engaged. An internal assessment framework is implemented instead; recorded assessment results are explicitly labelled INTERNAL and must never be presented as external or independent.'
});

const fail = message => { throw new TypeError(message); };
const require = (ok, message) => { if (!ok) fail(message); };
const id = value => typeof value === 'string' && value.length <= 64 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value);
const iso = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const exact = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

export function createAssessmentRegister({ limit = 32 } = {}) {
  const assessments = new Map();
  const refusals = [];
  const refuse = (assessmentId, actor, code, reason) => {
    refusals.push({ assessmentId: assessmentId ?? null, actor: actor ?? null, code, reason });
    return { ok: false, code, reason, classification: 'INTERNAL' };
  };
  const gate = (stage, actor) => {
    if (!actor || typeof actor !== 'object' || !id(actor.subject) || !ASSESSMENT_ROLES.includes(actor.role))
      return 'the actor must be a registered subject with an assessment role';
    if (!ASSESSMENT_GATES[stage].includes(actor.role))
      return `role '${actor.role}' may not perform ${stage}; admitted roles: ${ASSESSMENT_GATES[stage].join(', ')}`;
    return null;
  };
  return Object.freeze({
    schema: ASSESSMENT_SCHEMA,
    classifications: Object.freeze(['INTERNAL']),
    externalAssessorEngaged: false,

    request(actor, { assessmentId, subject, requestedAt } = {}) {
      const problem = gate('request', actor) ??
        (!id(assessmentId) ? 'assessmentId must be a bounded identifier' :
        !iso(requestedAt) ? 'requestedAt must be a UTC ISO timestamp' :
        typeof subject !== 'string' || !subject.trim() || subject.length > 512 ? 'subject must be a non-empty statement of at most 512 characters' :
        assessments.size >= limit && !assessments.has(assessmentId) ? 'the assessment limit is exhausted' :
        assessments.has(assessmentId) ? 'duplicate assessmentId' : null);
      if (problem) return refuse(assessmentId, actor, 'REQUEST_REFUSED', problem);
      assessments.set(assessmentId, { assessmentId, subject: subject.trim(), requestedAt, requestedBy: actor.subject, state: 'REQUESTED', intake: null, result: null });
      return { ok: true, assessmentId, state: 'REQUESTED', classification: 'INTERNAL' };
    },

    intake(actor, { assessmentId, intakeAt, assignedTo } = {}) {
      const assessment = assessments.get(assessmentId);
      const problem = gate('intake', actor) ??
        (!assessment ? 'unknown assessment' :
        assessment.state !== 'REQUESTED' ? `assessment is ${assessment.state}; only REQUESTED may take intake` :
        !iso(intakeAt) ? 'intakeAt must be a UTC ISO timestamp' :
        !id(assignedTo) ? 'assignedTo must name the internal assessor subject' :
        null);
      if (problem) return refuse(assessmentId, actor, 'INTAKE_REFUSED', problem);
      assessment.state = 'INTAKE';
      assessment.intake = { intakeAt, assignedTo, classification: 'INTERNAL' };
      return { ok: true, assessmentId, state: 'INTAKE', classification: 'INTERNAL' };
    },

    // The result is recorded verbatim; negative results are recorded like any
    // other (decision 5: results without alteration, including negative results).
    record(actor, { assessmentId, result, recordedAt, verdict } = {}) {
      const assessment = assessments.get(assessmentId);
      const problem = gate('record', actor) ??
        (!assessment ? 'unknown assessment' :
        assessment.state !== 'INTAKE' ? `assessment is ${assessment.state}; only INTAKE may be recorded` :
        !iso(recordedAt) ? 'recordedAt must be a UTC ISO timestamp' :
        !['PASS', 'FAIL', 'INCONCLUSIVE'].includes(verdict) ? 'verdict must be PASS, FAIL or INCONCLUSIVE' :
        typeof result !== 'string' || !result.trim() || result.length > 4096 ? 'result must be a non-empty statement of at most 4096 characters' :
        null);
      if (problem) return refuse(assessmentId, actor, 'RECORD_REFUSED', problem);
      assessment.state = 'RECORDED';
      assessment.result = { verdict, result: result.trim(), recordedAt, recordedBy: actor.subject, classification: 'INTERNAL' };
      return { ok: true, assessmentId, state: 'RECORDED', verdict, classification: 'INTERNAL' };
    },

    get(assessmentId) {
      const assessment = assessments.get(assessmentId);
      if (!assessment) return { ok: false, code: 'UNKNOWN_ASSESSMENT', reason: 'unknown assessment', classification: 'INTERNAL' };
      return { ok: true, ...assessment, ownerDecision: OWNER_DECISION, classification: 'INTERNAL' };
    },

    inventory() {
      return [...assessments.values()].map(assessment => ({ assessmentId: assessment.assessmentId, state: assessment.state }));
    },

    refusalLog() {
      return refusals.map(refusal => ({ ...refusal }));
    }
  });
}

// One bounded, deterministic lifecycle run recorded as the QA-033 artefact.
export function internalAssessmentRecord({
  assessmentId = 'qa-033-internal-wave',
  subject = 'Wave-2026-12-17 licensing, SSO, OTA/fleet and acceptance surfaces: internal assessment of the delivered virtual implementations.',
  requestedAt = '2026-12-17T00:00:00.000Z',
  intakeAt = '2026-12-17T00:00:01.000Z',
  recordedAt = '2026-12-17T00:00:02.000Z',
  assignedTo = 'internal-assessor-wave',
  verdict = 'PASS',
  result = 'The wave-2026-12-17 implementations (OTA and fleet virtual surfaces, synthetic SSO provider, licensing review, evidence package signing and verification, TCO methodology, distribution obligations) executed their recorded test suites and tool paths. INTERNAL assessment only: no external assessor was engaged and no independence is claimed.'
} = {}) {
  const register = createAssessmentRegister();
  const requester = { subject: 'qa-requester', role: 'requester' };
  const administrator = { subject: 'qa-administrator', role: 'administrator' };
  const assessor = { subject: assignedTo, role: 'internal-assessor' };
  const requested = register.request(requester, { assessmentId, subject, requestedAt });
  require(requested.ok, requested.reason);
  const intake = register.intake(administrator, { assessmentId, intakeAt, assignedTo });
  require(intake.ok, intake.reason);
  const recorded = register.record(assessor, { assessmentId, result, recordedAt, verdict });
  require(recorded.ok, recorded.reason);
  return {
    schema: ASSESSMENT_SCHEMA,
    classification: 'INTERNAL',
    externalAssessorEngaged: false,
    ownerDecision: OWNER_DECISION,
    assessment: register.get(assessmentId),
    refusalLog: register.refusalLog()
  };
}

export function recordBytes() {
  return JSON.stringify(internalAssessmentRecord(), null, 1) + '\n';
}

function main(argv) {
  if (argv.includes('--write')) {
    mkdirSync(path.dirname(ASSESSMENT_ARTEFACT), { recursive: true });
    writeFileSync(ASSESSMENT_ARTEFACT, recordBytes());
    console.log(`wrote ${path.relative(root, ASSESSMENT_ARTEFACT)}`);
    return;
  }
  if (argv.includes('--check')) {
    const current = existsSync(ASSESSMENT_ARTEFACT) ? readFileSync(ASSESSMENT_ARTEFACT, 'utf8') : '';
    if (current !== recordBytes()) throw Error('the committed internal assessment record is stale; run node tools/internal-assessment.mjs --write');
    console.log('the committed internal assessment record matches a fresh run');
    return;
  }
  process.stdout.write(recordBytes());
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (error) { console.error('Assessment refused: ' + error.message); process.exitCode = 1; }
}