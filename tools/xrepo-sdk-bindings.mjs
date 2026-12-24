/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Cross-repository SDK binding verification for the Studio ↔ OAIF integration
// surface (mission section 59, inventory item S59-07; spec recorded in
// closures/u2/findings.md).
//
// This tool is a bounded, read-only, DRAFT-level verification. OAIF contracts
// are DRAFT with normative_admission:false in every authority file, so nothing
// here claims normative admission, contract approval, conformance, certification
// or product acceptance. contract_approval stays PENDING and the verified
// agreement is bounded to the subset of the OAIF draft surface that
// studio/oaif-consumer.mjs admits today.
//
// What is verified, at the exact pinned OAIF revision:
//  - the sibling checkout resolves through the same identity/clean-revision
//    gates as tools/oaif-consumer-source.mjs and matches the pinned commit;
//  - the OAIF JavaScript bindings (bindings/js/d07_model_metadata.mjs and
//    bindings/generated/envelope_metadata.mjs) are present and execute as
//    committed code at that revision;
//  - the envelope binding's declared field surface (required, optional,
//    identity, revision, unit, bounds) agrees field-for-field with what the
//    Studio consumer projection actually admits, probed behaviorally through
//    createOaifConsumer (drop-one-required refusal matrix, optional-field
//    probes, unknown-field refusal, bound-edge probes, identity refusals);
//  - the d07 binding's operation catalog covers the contract surface the
//    Studio consumer admits, and its ratio-unit scales agree arithmetically
//    with the Studio-admitted ppm bound (scale 1/1000000 vs value_ppm <=
//    1000000). This is an arithmetic agreement, not semantic equivalence;
//  - the experimental one-to-many-delivery contract declared by the
//    Studio-consumed candidate manifest byte-pins (sha256) to the delivery
//    artifact present in the checkout;
//  - malformed vectors are refused fail-closed by the Studio consumer and
//    unknown binding lookups refuse or return null rather than inventing data.
//
// What is NOT verified: semantic equivalence beyond the admitted subset, the
// Python or C bindings' runtime behavior (Python parity is a separate bounded
// subprocess test), wire/transport claims, hardware qualification, and any
// normative upgrade. A normative upgrade requires approved OAIF contracts
// (owner/governance input, tracked with S59-02) and is deliberately out of
// scope here.
//
// Usage: node tools/xrepo-sdk-bindings.mjs
// Exit code: 0 when every evaluated check passes or the sibling checkout is an
// explicit skip; 1 when a check fails (including a revision-pin mismatch,
// which is fail-closed: bindings are never evaluated at an unpinned revision).
// Imported under a rename on purpose: core/oaif-revision.mjs states the OAIF 2.0.0 review
// candidate (932cdee7…), while this module's own exported PINNED_OAIF_REVISION below is the
// pre-freeze legacy revision this verification still runs against (d5e841f8…). They are different
// revisions, not duplicates; collapsing the names would silently move the legacy legs onto the
// candidate and change CANDIDATE_200_COMMIT to the legacy commit.
import {PINNED_OAIF_REVISION as CANDIDATE_200_REVISION} from '../core/oaif-revision.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createOaifConsumer } from '../studio/oaif-consumer.mjs';
import { createSiblingReader, inspectOaifRoot } from './oaif-consumer-source.mjs';

const TOOLING_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const REPORT_SCHEMA = 'studio.xrepo-sdk-bindings/1';
export const PINNED_OAIF_REVISION = 'd5e841f82bcedac9b63a7b71b7390f444e53927f';

/* The pinned revision above is a pre-freeze OAIF commit whose tree still carries the
   retired layout (api/, candidates/, conformance/, generators/, idl/, metamodel/,
   registry/, specifications/, test-vectors/). None of those directories exists in the
   pinned OAIF 2.0.0 review candidate, so this verification can never run against the
   candidate authority: its result is a DRAFT-level legacy check, superseded for
   authority purposes by docs/oaif-2.0.0-candidate-reference.json, and the 2.0.0 layout
   legs below are BLOCKED_PENDING_APPROVAL. */
export const CANDIDATE_REFERENCE_DOCUMENT = 'docs/oaif-2.0.0-candidate-reference.json';
export const CANDIDATE_200_COMMIT = CANDIDATE_200_REVISION;
export const CANDIDATE_200_TREE = '69285762bd0720a38ba51d8f2b89a501153d3cf2';
export const CANDIDATE_200_STATUS = 'FROZEN_REVIEW_CANDIDATE';
export const CONSUMER_CUTOVER = 'NOT_AUTHORIZED';
export const RETIRED_LAYOUT_DISPOSITION = 'BLOCKED_PENDING_APPROVAL';
export const LAYOUT_RETIRED = 'ABSENT_ROOT_AT_PINNED_CANDIDATE';
export const LAYOUT_PINNED = 'ROOT_PRESENT_AT_PINNED_CANDIDATE';
export const RETIRED_LAYOUT_ROOTS = Object.freeze([
 'api', 'candidates', 'conformance', 'docs', 'generators', 'idl', 'metamodel', 'registry', 'specifications', 'test-vectors',
]);
/* Upstream-authority digests measured from zarc-labs/OAIF at the candidate commit.
   These are the values the reference document must agree with; they are not derived
   from any file this repository can regenerate. */
export const CANDIDATE_200_AUTHORITY = Object.freeze({
 'governance/baseline-2.0.0.json': Object.freeze({ git_blob: 'ad65c4ef7df670c08f7ab5108cbb8a327aa10b77', sha256: 'b2ada6b42b9b5d77d7ca4e1b919dffaea48518635058063d446e2a7e8a9de051', size: 18756 }),
 'governance/release-gates.json': Object.freeze({ git_blob: 'e0e4919c5bcda977ced5cfa8e557b786a84294bf', sha256: 'b5a87fa3fc1c80c9a4412c52dffba7f6093b1389cad371038d3882900c1bcfda', size: 729 }),
 'schemas/interface.schema.json': Object.freeze({ git_blob: '53e52b7fd041218389be9629ee3d83718f5ec071', sha256: '7726c5039d35c3719054b2d72ae51bdb6ee7932cda558705fae5f7abdc61dd88', size: 38583 }),
 'schemas/profiles.json': Object.freeze({ git_blob: 'b70c2d87cb657cdce6e312b40bf35338e75f15a7', sha256: '4ef1977d9e456655863d94625ed0f4411188cfe87e0352ef289a68a60301c984', size: 1886 }),
});

/** Truthful layout disposition of one planned OAIF artifact path at the pinned candidate. */
export function candidateArtifactLayout(candidatePath) {
 return typeof candidatePath === 'string' && RETIRED_LAYOUT_ROOTS.includes(candidatePath.split('/')[0])
  ? LAYOUT_RETIRED
  : LAYOUT_PINNED;
}


// The OAIF binding surface consumed by this verification (read-only).
export const BINDING_ARTIFACTS = Object.freeze([
 'bindings/js/d07_model_metadata.mjs',
 'bindings/d07/generated/model_metadata.mjs',
 'bindings/d07/generated/model_metadata.json',
 'bindings/generated/envelope_metadata.mjs',
 'bindings/python/oaif_d07.py',
 'bindings/d07/generated/model_metadata.py',
]);

// The draft contract surface studio/oaif-consumer.mjs admits today (its
// RECORD_ROWS projections and consumption areas). Mirrored here so the d07
// operation-coverage check can name every admitted contract; the envelope
// field-agreement check ties observation-envelope to Studio behaviorally.
export const STUDIO_ADMITTED_CONTRACTS = Object.freeze([
 'draft.oaif.observation/1',
 'draft.oaif.observation-envelope/1',
 'draft.oaif.resource-measurement/1',
 'draft.oaif.diagnostic-correlation/1',
 'draft.oaif.governed-service/1',
 'draft.oaif.service-lifecycle/1',
 'draft.oaif.compatibility/1',
]);

// Declared mapping from each Studio-admitted contract to the d07 binding
// operation rows that address its domain. draft.oaif.observation/1 has no
// dedicated operation row in the D07 catalog (its sequence/clock semantics
// live under the record-sequence and clock-quality contracts, which the Studio
// consumer does not admit), and that gap is reported rather than papered over.
export const CONTRACT_OPERATION_MAP = Object.freeze({
 'draft.oaif.observation-envelope/1': ['envelope.freshness', 'envelope.register', 'envelope.replace-epoch', 'envelope.consume'],
 'draft.oaif.resource-measurement/1': ['measurement.counter-delta'],
 'draft.oaif.diagnostic-correlation/1': ['diagnostic.correlate'],
 'draft.oaif.governed-service/1': ['governed-service.request'],
 'draft.oaif.service-lifecycle/1': ['service.transition'],
 'draft.oaif.compatibility/1': ['compatibility.negotiate'],
});
export const OBSERVATION_OPERATION_NOTE =
 'draft.oaif.observation/1 has no dedicated d07 operation row; its sequence/clock semantics are addressed by the record-sequence and clock-quality contracts, which the Studio consumer does not admit. No equivalence is claimed for observation records beyond the field-level vector consumption checks.';

// The measurement units the Studio consumer pairs with quantities
// (mirrors MEASUREMENT_UNITS in studio/oaif-consumer.mjs). Reported against
// the d07 unit catalog; units absent from the catalog are named, not claimed.
export const STUDIO_MEASUREMENT_UNITS = Object.freeze(['B', 'ns', 'uJ']);

const ENVELOPE_VECTOR_PATH = 'test-vectors/draft-observation-envelope-v1.json';
const OBSERVATION_VECTOR_PATH = 'test-vectors/draft-observation-v1.json';
const MEASUREMENT_VECTOR_PATH = 'test-vectors/draft-resource-measurement-v1.json';
const REGISTRY_PATH = 'registry/draft-interfaces.json';
const DELIVERY_PATH = 'candidates/0.1.0-candidate.1/delivery.json';
const MANIFEST_PATH = 'candidates/0.1.0-candidate.1/manifest.json';
const DELIVERY_CONTRACT_ID = 'synthetic.one-to-many-delivery/1';

// A minimal record that satisfies the Studio envelope projection; every probe
// mutates exactly one declared aspect of it.
function baseEnvelopeRecord() {
 return {
  contract: 'draft.oaif.observation-envelope/1', revision: '1.0.0',
  producer: 'lab.source', stream: 'stream.a', quantity: 'ratio',
  build: 'build.1', configuration: 'config.1', epoch: 'boot.1', clock_domain: 'lab.clock',
  sequence: 1, clock: { quality: 'local', timestamp_ms: 100 },
  status: 'available', unit: '1', value_ppm: 500000,
 };
}

// Run one synthetic envelope vector through the real Studio consumer with an
// injected reader, and report how the consumer treated it.
async function probeEnvelopeRecord(record, documentContract = 'draft.oaif.observation-envelope/1') {
 const document = { contract: documentContract, revision: '1.0.0', status: 'REVIEW_ONLY', vectors: [{ id: 'probe', record, expected: true }] };
 const consumer = createOaifConsumer({
  read: async path => path === ENVELOPE_VECTOR_PATH
   ? { status: 'available', text: JSON.stringify(document) }
   : { status: 'unavailable', reason: 'probe reader serves only the envelope vector path' },
 });
 const report = await consumer.consume();
 const artifact = report.areas.flatMap(area => area.artifacts).find(item => item.path === ENVELOPE_VECTOR_PATH);
 return artifact;
}

const sha256Hex = bytes => createHash('sha256').update(bytes).digest('hex');

/**
 * Compare the pinned 2.0.0 candidate reference document against the upstream-authority
 * digests recorded in this module. Deterministic and checkout-free: it reads only files in
 * this repository, and it fails when the reference document disagrees with upstream.
 * Returns [status, detail].
 */
function candidateAuthorityCheck() {
 const problems = [];
 let document;
 try {
  document = JSON.parse(readFileSync(join(TOOLING_ROOT, CANDIDATE_REFERENCE_DOCUMENT), 'utf8'));
 } catch (error) {
  return ['fail', 'BLOCKED_PENDING_APPROVAL: the pinned candidate reference ' + CANDIDATE_REFERENCE_DOCUMENT +
   ' is unreadable (' + (error instanceof Error ? error.message : 'unknown error') + '); no 2.0.0 candidate authority is recorded'];
 }
 if (document.candidate_commit !== CANDIDATE_200_COMMIT) problems.push('candidate_commit ' + String(document.candidate_commit) + ' != upstream ' + CANDIDATE_200_COMMIT);
 if (document.candidate_tree !== CANDIDATE_200_TREE) problems.push('candidate_tree ' + String(document.candidate_tree) + ' != upstream ' + CANDIDATE_200_TREE);
 if (document.candidate_status !== CANDIDATE_200_STATUS) problems.push('candidate_status ' + String(document.candidate_status) + ' != ' + CANDIDATE_200_STATUS);
 if (document.candidate_version !== '2.0.0') problems.push('candidate_version ' + String(document.candidate_version) + ' != 2.0.0');
 if (document.consumer_disposition?.consumer_cutover !== CONSUMER_CUTOVER) problems.push('consumer_cutover ' + String(document.consumer_disposition?.consumer_cutover) + ' != ' + CONSUMER_CUTOVER);
 if (document.consumer_disposition?.normative_admission !== 'NOT_APPROVED') problems.push('normative_admission is not NOT_APPROVED');
 for (const [upstreamPath, expected] of Object.entries(CANDIDATE_200_AUTHORITY)) {
  const anchor = upstreamPath === 'governance/baseline-2.0.0.json' ? document.upstream_integrity_record
   : upstreamPath === 'governance/release-gates.json' ? document.release_gates_record
    : document.authority_digest_anchors?.[upstreamPath];
  if (!anchor) { problems.push('no recorded anchor for ' + upstreamPath); continue; }
  if (anchor.sha256 !== expected.sha256) problems.push(upstreamPath + ' sha256 ' + String(anchor.sha256) + ' != upstream ' + expected.sha256);
  if (anchor.git_blob !== expected.git_blob) problems.push(upstreamPath + ' git_blob ' + String(anchor.git_blob) + ' != upstream ' + expected.git_blob);
  if (anchor.size !== expected.size) problems.push(upstreamPath + ' size ' + String(anchor.size) + ' != upstream ' + expected.size);
 }
 const retired = document.retired_candidate_layout?.absent_top_level_paths ?? [];
 for (const legacyPath of [ENVELOPE_VECTOR_PATH, OBSERVATION_VECTOR_PATH, MEASUREMENT_VECTOR_PATH, REGISTRY_PATH, DELIVERY_PATH, MANIFEST_PATH, ...BINDING_ARTIFACTS]) {
  if (RETIRED_LAYOUT_ROOTS.includes(legacyPath.split('/')[0]) && !retired.includes(legacyPath.split('/')[0])) {
   problems.push('this tool reads ' + legacyPath + ' under a retired root the reference does not list as absent');
  }
 }
 if (document.legacy_pin_defect?.upstream_manifest_git_blob !== '1d8ac911d37173dacdb1122472ed6b91315c8fb4') {
  problems.push('the legacy candidate manifest upstream blob is not recorded as 1d8ac911d37173dacdb1122472ed6b91315c8fb4');
 }
 if (problems.length) return ['fail', 'the 2.0.0 candidate reference disagrees with the recorded upstream authority: ' + problems.join(' | ')];
 return ['pass', 'docs/oaif-2.0.0-candidate-reference.json agrees with the upstream OAIF digests measured at ' + CANDIDATE_200_COMMIT +
  ' (integrity record ad65c4ef…, gate snapshot e0e4919c…, ' + Object.keys(CANDIDATE_200_AUTHORITY).length + ' anchors);' +
  ' consumer_cutover ' + CONSUMER_CUTOVER + ', normative_admission NOT_APPROVED; the legacy paths read by this tool are ' +
  RETIRED_LAYOUT_DISPOSITION + ' at the pinned candidate (upstream_remeasure NOT_RUN)'];
}

/**
 * Run the bounded binding verification over the resolved sibling checkout.
 * Never writes to the sibling; never evaluates bindings at an unpinned
 * revision. An absent checkout is an explicit skip, never an empty success.
 */
export async function verifySdkBindings({ env = process.env, repositoryRoot } = {}) {
 const source = await inspectOaifRoot({ env, repositoryRoot });
 const checks = [];
 const check = (id, status, detail) => checks.push({ id, status, detail });
 const checkIds = ['checkout-identity-and-pin', 'binding-surface-present', 'envelope-field-agreement', 'draft-vector-consumption', 'registry-agreement', 'd07-operation-coverage', 'unit-scale-agreement', 'delivery-experimental-pin', 'fail-closed-refusals'];
 const skipAll = (status, detail, except = []) => {
  for (const id of checkIds) {
   if (!except.includes(id)) check(id, status, detail);
  }
 };

 /* Runs whether or not a sibling checkout exists: the 2.0.0 candidate authority is a digest
    comparison against the pinned reference document, so an absent checkout can never turn it
    into a vacuous pass, and a substituted reference document makes it fail. */
 const [authorityStatus, authorityDetail] = candidateAuthorityCheck();
 check('candidate-200-authority', authorityStatus, authorityDetail);

 if (!source.available) {
  skipAll('skipped', 'BLOCKED_PENDING_APPROVAL: sibling OAIF checkout unresolved and the pinned 2.0.0 candidate tree carries none of the legacy paths this verification reads; ' + source.reason);
  return finish({ source, checks });
 }

 if (source.revision !== PINNED_OAIF_REVISION) {
  check('checkout-identity-and-pin', 'fail',
   'sibling OAIF checkout is at revision ' + source.revision + ', not the pinned ' + PINNED_OAIF_REVISION +
   '; binding verification is fail-closed and refuses to evaluate bindings at an unpinned revision. Update the sibling checkout to the pinned revision or re-pin after review.');
  skipAll('skipped', 'revision pin not matched; bindings were not evaluated', ['checkout-identity-and-pin']);
  return finish({ source, checks });
 }
 check('checkout-identity-and-pin', 'pass',
  'clean zarc-labs/OAIF checkout at pinned revision ' + source.revision + ' (resolved via ' + source.source + ' "' + source.specifier + '")');

 const read = createSiblingReader(source.root);

 // 1. The binding surface is present and readable at the pinned revision.
 const surface = [];
 for (const path of BINDING_ARTIFACTS) {
  const result = await read(path);
  surface.push({ path, status: result.status });
  if (result.status !== 'available') {
   check('binding-surface-present', 'fail', 'OAIF binding artifact ' + path + ' is ' + result.status + ': ' + result.reason);
   skipAll('skipped', 'binding surface incomplete at the pinned revision', ['checkout-identity-and-pin', 'binding-surface-present']);
   return finish({ source, checks });
  }
 }
 check('binding-surface-present', 'pass', BINDING_ARTIFACTS.length + ' binding artifacts present and readable at the pinned revision');

 // Execute the committed OAIF binding code at the pinned revision. The
 // specifier is computed, so no literal cross-repository import edge exists;
 // the code evaluated is exactly the clean committed tree verified above.
 const d07 = await import(pathToFileURL(join(source.root, 'bindings/js/d07_model_metadata.mjs')).href);
 const envelope = (await import(pathToFileURL(join(source.root, 'bindings/generated/envelope_metadata.mjs')).href)).METADATA;

 // 2. Consume the same draft vectors through the real Studio consumer.
 const consumption = await createOaifConsumer({ read }).consume();
 const artifacts = consumption.areas.flatMap(area => area.artifacts);
 const artifactAt = path => artifacts.find(item => item.path === path);

 // Draft-vector consumption: the observation, envelope and measurement vector
 // documents the Studio consumer admits are consumed with projected rows.
 const vectorPaths = [OBSERVATION_VECTOR_PATH, ENVELOPE_VECTOR_PATH, MEASUREMENT_VECTOR_PATH];
 const vectorRows = [];
 for (const path of vectorPaths) {
  const artifact = artifactAt(path);
  if (!artifact || artifact.status !== 'consumed' || !Array.isArray(artifact.rows) || artifact.rows.length === 0) {
   check('draft-vector-consumption', 'fail', 'Studio consumer did not consume ' + path + ': ' + (artifact ? artifact.status + ' ' + (artifact.reason ?? '') : 'artifact absent from the consumption report'));
   skipAll('skipped', 'draft vector consumption failed', ['checkout-identity-and-pin', 'binding-surface-present', 'draft-vector-consumption']);
   return finish({ source, checks });
  }
  const admitted = artifact.rows.filter(row => row.expected === true);
  if (admitted.length === 0 || admitted.some(row => !row.record || typeof row.record !== 'object')) {
   check('draft-vector-consumption', 'fail', 'Studio consumer projected no admitted record rows for ' + path);
   skipAll('skipped', 'draft vector consumption failed', ['checkout-identity-and-pin', 'binding-surface-present', 'draft-vector-consumption']);
   return finish({ source, checks });
  }
  vectorRows.push({ path, rows: artifact.row_count, admitted: admitted.length, digest: artifact.digest });
 }
 check('draft-vector-consumption', 'pass',
  vectorRows.map(row => row.path + ': ' + row.admitted + '/' + row.rows + ' admitted rows').join('; ') +
  '; rows are Studio projections of the pinned draft vectors, not OAIF binding output');

 // Registry agreement: every admitted contract is declared DRAFT in the
 // registry the Studio consumer admits (normative_admission false is enforced
 // by the consumer's own interface-entries projection, which consumed cleanly).
 const registry = artifactAt(REGISTRY_PATH);
 if (!registry || registry.status !== 'consumed') {
  check('registry-agreement', 'fail', 'registry/draft-interfaces.json was not consumed: ' + (registry ? registry.status : 'absent'));
 } else {
  const declared = new Map(registry.rows.map(row => [row.id, row]));
  const missing = STUDIO_ADMITTED_CONTRACTS.filter(id => !declared.has(id));
  const notDraft = STUDIO_ADMITTED_CONTRACTS.filter(id => declared.has(id) && declared.get(id).status !== 'DRAFT');
  check('registry-agreement', missing.length === 0 && notDraft.length === 0 ? 'pass' : 'fail',
   missing.length || notDraft.length
    ? 'admitted contracts missing from the registry: ' + JSON.stringify(missing) + '; not DRAFT: ' + JSON.stringify(notDraft)
    : STUDIO_ADMITTED_CONTRACTS.length + ' Studio-admitted contracts all declared DRAFT in the registry the Studio consumer admits');
 }

 // 3. Envelope binding vs Studio projection: field-level agreement on the
 // admitted subset, probed behaviorally through the real Studio consumer.
 const failures = [];
 const counts = { required: 0, optional: 0, bounds: 0, identity: 0 };
 if (envelope.contract !== 'draft.oaif.observation-envelope/1' || envelope.revision !== '1.0.0' || envelope.unit !== '1') {
  failures.push('envelope binding identity ' + envelope.contract + '@' + envelope.revision + ' unit ' + envelope.unit + ' does not match the contract the Studio projection admits');
 }
 if (!Array.isArray(envelope.required_fields) || envelope.required_fields.length === 0) failures.push('envelope binding declares no required fields');
 if (!Array.isArray(envelope.optional_fields)) failures.push('envelope binding declares no optional field list');

 for (const field of envelope.required_fields ?? []) {
  const record = baseEnvelopeRecord();
  delete record[field];
  const artifact = await probeEnvelopeRecord(record);
  counts.required += 1;
  if (artifact.status !== 'refused') failures.push('Studio accepted an envelope record missing binding-required field "' + field + '"');
 }
 for (const field of envelope.optional_fields ?? []) {
  let record;
  if (field === 'value_ppm') {
   // Optionality in both directions: the Studio projection pairs value_ppm
   // with status, so an unavailable record must omit it and an available one
   // must carry it (the base record already demonstrates the latter).
   record = baseEnvelopeRecord();
   delete record.value_ppm;
   record.status = 'unavailable';
   counts.optional += 1;
   const absent = await probeEnvelopeRecord(record);
   if (absent.status !== 'consumed') failures.push('Studio refused an unavailable envelope record that omits the binding-optional field "value_ppm"');
   record = baseEnvelopeRecord();
  } else {
   record = baseEnvelopeRecord();
   record[field] = 'corr.1';
  }
  const artifact = await probeEnvelopeRecord(record);
  counts.optional += 1;
  if (artifact.status !== 'consumed') failures.push('Studio refused an envelope record carrying binding-optional field "' + field + '"');
  if (field === 'correlation') {
   const row = artifact.status === 'consumed' ? artifact.rows[0]?.record : null;
   if (!row || row.correlation !== 'corr.1') failures.push('Studio envelope projection did not carry the optional correlation field into the projected row');
  }
 }
 const extra = { ...baseEnvelopeRecord(), unexpected: 'x' };
 if ((await probeEnvelopeRecord(extra)).status !== 'refused') failures.push('Studio accepted an envelope record with a field outside the binding-declared surface');
 counts.optional += 1;

 // Bound-edge probes derive from the binding-declared maxima.
 if (typeof envelope.integer_max !== 'number' || typeof envelope.value_max !== 'number') {
  failures.push('envelope binding declares no numeric maxima');
 } else {
  for (const [mutate, expect] of [
   [record => { record.value_ppm = envelope.value_max; }, 'consumed'],
   [record => { record.value_ppm = envelope.value_max + 1; }, 'refused'],
   [record => { record.clock = { quality: 'local', timestamp_ms: envelope.integer_max }; }, 'consumed'],
   [record => { record.clock = { quality: 'local', timestamp_ms: envelope.integer_max + 1 }; }, 'refused'],
  ]) {
   const record = baseEnvelopeRecord();
   mutate(record);
   counts.bounds += 1;
   const artifact = await probeEnvelopeRecord(record);
   if (artifact.status !== expect) failures.push('Studio bound probe at ' + expect + ' did not match the binding-declared maximum (got ' + artifact.status + ')');
  }
 }

 // Identity-field probes: a non-identifier value in any binding-declared
 // identity field must be refused by the Studio projection.
 for (const field of envelope.identity_fields ?? []) {
  const record = baseEnvelopeRecord();
  record[field] = 'not a valid identifier';
  counts.identity += 1;
  if ((await probeEnvelopeRecord(record)).status !== 'refused') failures.push('Studio accepted a non-identifier value in binding identity field "' + field + '"');
 }
 // A vector document naming a contract the Studio projection does not admit
 // for this shape must be refused rather than passed through.
 if ((await probeEnvelopeRecord(baseEnvelopeRecord(), 'draft.oaif.observation/1')).status !== 'refused') {
  failures.push('Studio passed an envelope vector under a non-admitted document contract');
 }

 check('envelope-field-agreement', failures.length === 0 ? 'pass' : 'fail', failures.length === 0
  ? 'field-level agreement on the admitted subset: ' + counts.required + '/' + counts.required + ' required-field drops refused by Studio, ' +
    counts.optional + ' optional-field probes matched the binding-declared optionality, ' + counts.bounds + ' bound-edge probes matched integer_max=' + envelope.integer_max + '/value_max=' + envelope.value_max +
    ', ' + counts.identity + '/' + counts.identity + ' identity-field refusals matched, identity/revision/unit/contract agree, unknown-field and non-admitted-document probes refused; draft-level, no conformance claim'
  : failures.join(' | '));

 // 4. d07 operation coverage over the Studio-admitted contract surface.
 const operationIds = new Set(d07.operationIds());
 const uncovered = [];
 const mapped = [];
 for (const [contract, operations] of Object.entries(CONTRACT_OPERATION_MAP)) {
  for (const operation of operations) {
   mapped.push(operation);
   if (!operationIds.has(operation)) uncovered.push(contract + ' -> ' + operation);
  }
 }
 check('d07-operation-coverage', uncovered.length === 0 && mapped.length > 0 ? 'pass' : 'fail',
  uncovered.length === 0
   ? mapped.length + ' d07 binding operations cover the ' + Object.keys(CONTRACT_OPERATION_MAP).length + ' mapped Studio-admitted contracts; ' + OBSERVATION_OPERATION_NOTE
   : 'missing d07 operation rows: ' + uncovered.join(', '));

 // 5. Ratio-unit arithmetic agreement (not semantic equivalence).
 const oneScale = d07.unitScale('one');
 const ppmScale = d07.unitScale('ppm');
 const unitIds = new Set(d07.units().map(unit => unit.id));
 const measurementCoverage = STUDIO_MEASUREMENT_UNITS.filter(unit => unitIds.has(unit));
 const measurementGaps = STUDIO_MEASUREMENT_UNITS.filter(unit => !unitIds.has(unit));
 const scaleOk = oneScale?.[0] === 1n && oneScale?.[1] === 1n && ppmScale?.[0] === 1n && ppmScale?.[1] === 1000000n;
 check('unit-scale-agreement', scaleOk ? 'pass' : 'fail',
  (scaleOk ? '' : 'FAIL: ') + 'd07 unit "one" scale 1/1 and "ppm" scale 1/1000000 agree arithmetically with the Studio-admitted observation bound value_ppm <= 1000000 (unit "1"); ' +
  'measurement-unit catalog coverage: ' + (measurementCoverage.join(', ') || 'none') + ' present in the d07 catalog, ' + (measurementGaps.join(', ') || 'none') + ' absent — no equivalence claimed for absent units');

 // 6. Experimental delivery contract: the manifest row the Studio consumer
 // projects byte-pins the delivery artifact present in the checkout.
 const manifest = artifactAt(MANIFEST_PATH);
 const deliveryRow = manifest?.status === 'consumed' ? manifest.rows.find(row => row.id === DELIVERY_CONTRACT_ID) : null;
 const deliveryRead = await read(DELIVERY_PATH);
 if (!deliveryRow) {
  check('delivery-experimental-pin', 'fail', 'the Studio-consumed candidate manifest does not project a row for ' + DELIVERY_CONTRACT_ID);
 } else if (deliveryRead.status !== 'available') {
  check('delivery-experimental-pin', 'fail', 'delivery artifact ' + DELIVERY_PATH + ' is ' + deliveryRead.status + ': ' + deliveryRead.reason);
 } else {
  const digest = sha256Hex(new TextEncoder().encode(deliveryRead.text));
  let schemaConst = null;
  try { schemaConst = JSON.parse(deliveryRead.text)?.properties?.schema?.const ?? null; } catch { schemaConst = null; }
  const ok = digest === deliveryRow.sha256 && schemaConst === DELIVERY_CONTRACT_ID;
  check('delivery-experimental-pin', ok ? 'pass' : 'fail', ok
   ? 'experimental ' + DELIVERY_CONTRACT_ID + ' (synthetic, SYNTHETIC_HOST evidence class only) byte-pins to the manifest row the Studio consumer projects: sha256 ' + digest.slice(0, 16) + '… matches; no production or wire claim'
   : 'delivery pin mismatch: computed sha256 ' + digest + ' vs manifest ' + deliveryRow.sha256 + '; schema const ' + String(schemaConst));
 }

 // 7. Fail-closed refusals at both layers.
 const refusals = [];
 const notJson = createOaifConsumer({ read: async path => path === ENVELOPE_VECTOR_PATH ? { status: 'available', text: '{not json' } : { status: 'unavailable', reason: 'probe' } });
 const notJsonReport = await notJson.consume();
 const notJsonArtifact = notJsonReport.areas.flatMap(area => area.artifacts).find(item => item.path === ENVELOPE_VECTOR_PATH);
 if (notJsonArtifact.status !== 'refused') refusals.push('Studio consumer did not refuse a non-JSON envelope artifact');
 const badObservation = { contract: 'draft.oaif.observation/1', revision: '1.0.0', status: 'REVIEW_ONLY', vectors: [{ id: 'probe', expected: true, record: { ...baseEnvelopeRecord() } }] };
 const badConsumer = createOaifConsumer({ read: async path => path === OBSERVATION_VECTOR_PATH ? { status: 'available', text: JSON.stringify(badObservation) } : { status: 'unavailable', reason: 'probe' } });
 const badReport = await badConsumer.consume();
 const badArtifact = badReport.areas.flatMap(area => area.artifacts).find(item => item.path === OBSERVATION_VECTOR_PATH);
 if (badArtifact.status !== 'refused') refusals.push('Studio consumer did not refuse an observation vector carrying envelope records');
 let threw = false;
 try { d07.modelFormat('missing-model'); } catch { threw = true; }
 if (!threw) refusals.push('d07 binding modelFormat did not throw for a missing model');
 if (d07.unitScale('missing-unit') !== null) refusals.push('d07 binding unitScale did not return null for a missing unit');
 if (d07.recordFields('portable-types-1', 'missing-type') !== null) refusals.push('d07 binding recordFields did not return null for a missing type');
 if (d07.typeKind('portable-types-1', 'missing-type') !== null) refusals.push('d07 binding typeKind did not return null for a missing type');
 const quality = d07.enumMembers('portable-types-1', 'quality');
 if (!Array.isArray(quality) || quality.length === 0) refusals.push('d07 binding enumMembers did not project the declared quality enum (positive control)');
 check('fail-closed-refusals', refusals.length === 0 ? 'pass' : 'fail', refusals.length === 0
  ? 'malformed vectors refused fail-closed by the Studio consumer (non-JSON artifact, record/contract mismatch) and unknown d07 lookups throw or return null; positive control: the declared quality enum projects'
  : refusals.join(' | '));

 return finish({ source, checks });
}

function finish({ source, checks }) {
 const failed = checks.some(entry => entry.status === 'fail');
 // The always-run 2.0.0 candidate authority leg must never make a legacy-only skip read as
 // "consumed/verified": the headline follows the legacy binding legs alone.
 const legacySkipped = checks.filter(entry => entry.id !== 'candidate-200-authority').every(entry => entry.status === 'skipped');
 const reportLines = failed
  ? [source.revision === PINNED_OAIF_REVISION
    ? 'sdk-bindings: failed at revision ' + source.revision + ' (a draft-level check failed), see checks'
    : 'sdk-bindings: refused at revision ' + (source.revision ?? 'unresolved') + ' (pinned ' + PINNED_OAIF_REVISION + ' not matched), draft-level; see checks']
  : legacySkipped
   ? ['sdk-bindings: skipped (BLOCKED_PENDING_APPROVAL: sibling OAIF checkout unresolved — ' + (source.reason ?? 'no reason') + '), draft-level legacy legs not run; pinned legacy revision ' + PINNED_OAIF_REVISION + ' was not evaluated; 2.0.0 candidate authority leg ran against the pinned upstream digests only']
   : ['sdk-bindings: consumed/verified at revision ' + source.revision + ', draft-level, equivalence bounded to admitted subset'];
 return Object.freeze({
  schema: REPORT_SCHEMA,
  scope: 'READ_ONLY_DRAFT_CONTRACT_VERIFICATION',
  source_authority: 'zarc-labs/OAIF',
  contract_approval: 'PENDING',
  normative_admission: false,
  semantic_equivalence: 'NOT ESTABLISHED OUTSIDE THE ADMITTED SUBSET',
  acceptance: 'NOT RUN',
  physical_qualification: 'NOT RUN',
  independent_verification: 'NOT RUN',
  pinned_revision: PINNED_OAIF_REVISION,
  resolved_revision: source.revision ?? null,
  candidate_reference: Object.freeze({
   document: CANDIDATE_REFERENCE_DOCUMENT,
   candidate_commit: CANDIDATE_200_COMMIT,
   candidate_tree: CANDIDATE_200_TREE,
   candidate_status: CANDIDATE_200_STATUS,
   consumer_cutover: CONSUMER_CUTOVER,
   normative_admission: 'NOT_APPROVED',
   legacy_pin_superseded_by: CANDIDATE_REFERENCE_DOCUMENT,
   layout_disposition: RETIRED_LAYOUT_DISPOSITION,
   upstream_remeasure: source.revision === CANDIDATE_200_COMMIT ? 'RUN' : 'NOT_RUN',
   retired_roots_read_by_this_tool: Object.freeze(RETIRED_LAYOUT_ROOTS.filter(root =>
    [ENVELOPE_VECTOR_PATH, OBSERVATION_VECTOR_PATH, MEASUREMENT_VECTOR_PATH, REGISTRY_PATH, DELIVERY_PATH, MANIFEST_PATH].some(p => p.split('/')[0] === root))),
  }),
  checkout: { root: source.root, source: source.source, specifier: source.specifier, available: source.available, reason: source.reason ?? null },
  checks: Object.freeze(checks.map(entry => Object.freeze({ ...entry }))),
  report_lines: Object.freeze(reportLines),
  totals: Object.freeze({
   checks: checks.length,
   passed: checks.filter(entry => entry.status === 'pass').length,
   failed: checks.filter(entry => entry.status === 'fail').length,
   skipped: checks.filter(entry => entry.status === 'skipped').length,
  }),
 });
}

// CLI entry: print the report and exit non-zero only on a failed check.
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
 const report = await verifySdkBindings();
 console.log(JSON.stringify(report, null, 1));
 process.exitCode = report.totals.failed > 0 ? 1 : 0;
}