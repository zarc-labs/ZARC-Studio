/* SPDX-License-Identifier: Apache-2.0 */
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
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createOaifConsumer } from '../studio/oaif-consumer.mjs';
import { createSiblingReader, inspectOaifRoot } from './oaif-consumer-source.mjs';

export const REPORT_SCHEMA = 'studio.xrepo-sdk-bindings/1';
export const PINNED_OAIF_REVISION = 'f91799e17e83ff5e3c2ffb88a20ac3c97937c6d2';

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

 if (!source.available) {
  skipAll('skipped', source.reason);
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
 const skipped = checks.every(entry => entry.status === 'skipped');
 const reportLines = failed
  ? [source.revision === PINNED_OAIF_REVISION
     ? 'sdk-bindings: failed at revision ' + source.revision + ' (a draft-level check failed), see checks'
     : 'sdk-bindings: refused at revision ' + (source.revision ?? 'unresolved') + ' (pinned ' + PINNED_OAIF_REVISION + ' not matched), draft-level; see checks']
  : skipped
   ? ['sdk-bindings: skipped (sibling OAIF checkout unresolved: ' + (source.reason ?? 'no reason') + '), draft-level; pinned revision ' + PINNED_OAIF_REVISION + ' was not evaluated']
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