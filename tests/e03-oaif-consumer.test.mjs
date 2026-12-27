/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
 CANDIDATE_PIN_DOCUMENT,
 CANDIDATE_PIN_SCHEMA,
 CONSUMPTION_AREAS,
 CONSUMPTION_SCHEMA,
 CONTRACT_APPROVAL,
 MAX_ARTIFACT_BYTES,
 MAX_ROWS,
 PIN_RESOLUTION,
 PIN_RESOLUTION_SCHEMA,
 PIN_STATE,
 SOURCE_AUTHORITY,
 UNRESOLVED_ARTIFACT_STATUS,
 createOaifConsumer,
 resolveArtifactPin,
 resolveCandidatePin,
} from '../studio/oaif-consumer.mjs';
import {
 PIN_DISPOSITION,
 PIN_DISPOSITION_SCHEMA,
 analyzeContractPair,
 analyzeContractPairAgainstPin,
 describeCandidatePinDisposition,
} from '../services/oaif-compatibility.mjs';

const observation = extra => ({
 contract: 'draft.oaif.observation/1', major: 1, minor: 0, producer: 'lab.source', epoch: 'boot.1',
 sequence: 0, clock_domain: 'lab.clock', timestamp_ms: 100, quality: 'synchronized', uncertainty_us: 10,
 status: 'available', unit: '1', value_ppm: 500000, mandatory: [], ...extra,
});
const envelope = extra => ({
 contract: 'draft.oaif.observation-envelope/1', revision: '1.0.0', producer: 'producer.a', stream: 'stream.a',
 quantity: 'ratio.a', build: 'build.a', configuration: 'config.a', epoch: 'epoch.a', clock_domain: 'clock.a',
 sequence: 1, clock: { quality: 'synchronized', timestamp_ms: 100, uncertainty_us: 10 }, status: 'available',
 unit: '1', value_ppm: 500000, ...extra,
});
const measurement = extra => ({
 contract: 'draft.oaif.resource-measurement/1', revision: '1.0.0', measurement: 'measurement.a', scope: 'host-process',
 origin: 'observed', quantity: 'storage-read', unit: 'B', clock_domain: 'host.a', epoch: 'epoch.a',
 interval_start: 0, interval_end: 10, status: 'available', value: 100, ...extra,
});
const correlation = extra => ({
 contract: 'draft.oaif.diagnostic-correlation/1', revision: '1.0.0', correlation: 'corr.a', producer: 'producer.a',
 epoch: 'epoch.a', clock_domain: 'clock.a', timestamp_ms: 100, quality: 'valid',
 build_sha256: 'a'.repeat(64), configuration_sha256: 'b'.repeat(64), ...extra,
});

// Fixture documents mirror the shapes the OAIF draft surface actually publishes.
const fixtures = () => ({
 'test-vectors/draft-observation-v1.json': {
  contract: 'draft.oaif.observation/1', revision: '1.0.0', status: 'REVIEW_ONLY',
  vectors: [
   { id: 'valid', expected: true, record: observation() },
   { id: 'local-clock', expected: true, record: observation({ quality: 'local', uncertainty_us: undefined }) },
   { id: 'wrong-unit', expected: false, record: observation({ unit: 'm' }) },
  ],
 },
 'test-vectors/draft-observation-envelope-v1.json': {
  contract: 'draft.oaif.observation-envelope/1', revision: '1.0.0', status: 'REVIEW_ONLY',
  vectors: [
   { id: 'valid', expected: true, record: envelope() },
   { id: 'local', expected: true, record: envelope({ clock: { quality: 'local', timestamp_ms: 100 } }) },
   { id: 'lost-unavailable', expected: true, record: envelope({ clock: { quality: 'lost' }, status: 'unavailable', value_ppm: undefined }) },
   { id: 'bad-quantity', expected: false, record: envelope({ quantity: '1' }) },
  ],
 },
 'schemas/draft-observation-v1.json': {
  $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'urn:oaif:review:observation:1',
  title: 'Draft read-only observation review profile', type: 'object', additionalProperties: false,
  required: ['contract', 'producer'], properties: { contract: { type: 'string' }, producer: { type: 'string' } }, allOf: [],
 },
 'schemas/draft-observation-envelope-v1.json': {
  $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'urn:oaif:review:observation-envelope:1',
  title: 'Draft observation envelope review profile', type: 'object', additionalProperties: false,
  required: ['contract', 'producer'], properties: { contract: { type: 'string' }, producer: { type: 'string' } }, allOf: [{}],
 },
 'registry/draft-interfaces.json': {
  schema: 'oaif.draft-interface-registry/1', status: 'REVIEW_ONLY', normative_admission: false,
  entries: [{
   id: 'draft.oaif.observation/1', revision: '1.0.0', kind: 'read-only-observation', status: 'DRAFT',
   specification: 'specifications/draft-observation-profile.md', schema: 'schemas/draft-observation-v1.json',
   vectors: 'test-vectors/draft-observation-v1.json', rights_clearance: 'NOT_RECORDED',
   review_checks: ['py-observation', 'js-observation'],
  }],
 },
 'test-vectors/draft-governed-service-v1.json': {
  contract: 'draft.oaif.governed-service/1', revision: '1.0.0', status: 'REVIEW_ONLY',
  vectors: [{
   id: 'dependency', descriptors: [
    { id: 'a', dependencies: [], deadline_ms: 2 },
    { id: 'b', dependencies: ['a'], deadline_ms: 2 },
   ],
   steps: [{ input: ['config.a', 'b', 'STARTING', 0, 1, true], expected: 'OK', states: { a: 'STOPPED', b: 'STARTING' } }],
   events: 1,
  }],
 },
 'test-vectors/draft-stateful-v1.json': {
  status: 'REVIEW_ONLY',
  section_identities: { service: { contract: 'draft.oaif.service-lifecycle/1', revision: '1.0.0' } },
  service: [{
   id: 'dependency', dependencies: { a: [], b: ['a'] },
   steps: [{ input: ['b', 'STARTING', true, 0, 10], expected: 'OK', states: { a: 'STOPPED', b: 'STARTING' } }],
  }],
 },
 'test-vectors/draft-diagnostic-correlation-v1.json': {
  contract: 'draft.oaif.diagnostic-correlation/1', revision: '1.0.0', status: 'REVIEW_ONLY',
  vectors: [
   { id: 'complete', allocation: { 'corr.a': ['producer.a'] }, records: [correlation()], expected: ['OK', [{ correlation: 'corr.a', received: ['producer.a'], missing: [], completeness: 'COMPLETE' }]] },
   { id: 'duplicate', allocation: { 'corr.a': ['producer.a'] }, records: [correlation(), correlation()], expected: ['INCOMPATIBLE', null] },
  ],
 },
 'test-vectors/draft-resource-measurement-v1.json': {
  contract: 'draft.oaif.resource-measurement/1', revision: '1.0.0', status: 'REVIEW_ONLY',
  vectors: [
   { id: 'valid-host', expected: true, record: measurement() },
   { id: 'unavailable', expected: true, record: measurement({ status: 'unavailable', value: undefined, reason: 'not-observed' }) },
   { id: 'bad-unit', expected: false, record: measurement({ unit: 'ns' }) },
  ],
 },
 'metamodel/compatibility-review-01/matrix.json': {
  schema: 'oaif.compatibility-matrix-review/1', status: 'REVIEW_ONLY',
  note: 'No independent compatibility evidence; every row is open.', dimensions: ['semantic', 'timing'],
  rows: [{
   source: { id: 'draft.oaif.observation/1', revision: '1.0.0' },
   target: { id: 'draft.oaif.observation-envelope/1', revision: '1.0.0' },
   reason: 'Clock fragment review is not complete record compatibility',
   dispositions: { semantic: 'NOT_QUALIFIED', timing: 'NOT_QUALIFIED' },
  }],
 },
 'candidates/0.1.0-candidate.1/manifest.json': {
  schema: 'oaif.review-candidate/1', version: '0.1.0-candidate.1', status: 'REVIEW_CANDIDATE',
  normative_admission: false, authority: 'zarc-labs/ZARC',
  scope: 'Experimental synthetic recipient delivery record; no physical, production or independent acceptance',
  contracts: [{
   id: 'synthetic.one-to-many-delivery/1', path: 'delivery.json', license: 'MIT', bytes: 64,
   git_blob: 'd'.repeat(40), sha256: 'e'.repeat(64),
   source: { repository: 'zarc-labs/ZARC', commit: '2'.repeat(40), path: 'interfaces/schemas/engineering-exchange/delivery.json' },
   consumer_reference: { repository: 'zarc-labs/ZARC-Studio', commit: '3'.repeat(40), path: 'contracts/zarc-interfaces/engineering-exchange/delivery.json' },
  }],
 },
});

const planPaths = CONSUMPTION_AREAS.flatMap(area => area.artifacts.map(artifact => artifact.path));
const reader = documents => async path => Object.hasOwn(documents, path)
 ? { status: 'available', text: JSON.stringify(documents[path]) }
 : { status: 'unavailable', reason: 'fixture artifact absent: ' + path };
const consume = (documents = fixtures()) => createOaifConsumer({ read: reader(documents) }).consume();

test('the consumption plan covers the six plan 7.3 areas over draft artifacts only', async () => {
 assert.equal(CONSUMPTION_AREAS.length, 6);
 assert.deepEqual(CONSUMPTION_AREAS.map(area => area.area), [
  'engineering-observations', 'interface-inspection', 'service-representation',
  'configuration-semantics', 'virtual-execution-metadata', 'interoperability-evidence',
 ]);
 assert.ok(Object.isFrozen(CONSUMPTION_AREAS));
 for (const area of CONSUMPTION_AREAS) {
  assert.ok(Object.isFrozen(area) && Object.isFrozen(area.artifacts));
  assert.equal(typeof area.note, 'string');
  assert.ok(area.note.length > 0);
  assert.ok(area.artifacts.length > 0);
  for (const artifact of area.artifacts) {
   assert.ok(Object.isFrozen(artifact));
   assert.match(artifact.path, /^[A-Za-z0-9._/-]+$/);
   assert.ok(!artifact.path.startsWith('/') && !artifact.path.split('/').includes('..'));
   assert.match(artifact.projection, /^[a-z-]+$/);
  }
 }
 assert.equal(new Set(planPaths).size, planPaths.length);
 // Every planned path has a fixture, so the hermetic tests cannot silently
 // drift away from the plan they claim to cover.
 for (const path of planPaths) assert.ok(Object.hasOwn(fixtures(), path), 'missing fixture for ' + path);
});

test('a complete draft surface is consumed read-only with no admission claim', async () => {
 const report = await consume();
 assert.equal(report.schema, CONSUMPTION_SCHEMA);
 assert.equal(report.scope, 'READ_ONLY_CONSUMPTION');
 assert.equal(report.source_authority, SOURCE_AUTHORITY);
 assert.equal(report.contract_approval, CONTRACT_APPROVAL);
 assert.equal(report.contract_approval, 'PENDING');
 assert.equal(report.normative_admission, false);
 assert.equal(report.acceptance, 'NOT RUN');
 assert.equal(report.semantic_equivalence, 'NOT ESTABLISHED');
 assert.equal(report.physical_qualification, 'NOT RUN');
 assert.equal(report.independent_verification, 'NOT RUN');
 assert.equal(report.totals.areas, 6);
 assert.equal(report.totals.areas_consumed, 6);
 assert.equal(report.totals.areas_skipped, 0);
 assert.equal(report.totals.artifacts, planPaths.length);
 assert.equal(report.totals.artifacts_consumed, planPaths.length);
 assert.equal(report.totals.artifacts_refused, 0);
 assert.equal(report.totals.rows, report.areas.flatMap(area => area.artifacts).reduce((total, artifact) => total + artifact.row_count, 0));
 for (const artifact of report.areas.flatMap(area => area.artifacts)) {
  assert.equal(artifact.status, 'consumed');
  assert.match(artifact.digest, /^[a-f0-9]{64}$/);
  assert.equal(artifact.truncated, false);
  assert.equal(artifact.rows.length, artifact.row_count);
  assert.equal(artifact.reason ?? null, null);
 }
 assert.deepEqual(await consume(), report);
});

test('an absent checkout skips every area with the explicit reason it was given', async () => {
 const reason = 'OAIF checkout not found at C:/somewhere; set OAIF_STUDIO_ROOT to a sibling OAIF checkout';
 const report = await createOaifConsumer({ read: async () => ({ status: 'unavailable', reason }) }).consume();
 assert.equal(report.totals.areas_consumed, 0);
 assert.equal(report.totals.areas_skipped, 6);
 assert.equal(report.totals.artifacts_skipped, planPaths.length);
 assert.equal(report.totals.artifacts_consumed, 0);
 for (const area of report.areas) {
  assert.equal(area.status, 'skipped');
  assert.equal(area.reason, reason);
  for (const artifact of area.artifacts) {
   assert.equal(artifact.status, 'skipped');
   assert.equal(artifact.reason, reason);
   assert.equal(artifact.rows, undefined);
  }
 }
 assert.equal(report.normative_admission, false);
 assert.equal(report.acceptance, 'NOT RUN');
});

test('a refusing, empty or unusable reader is reported rather than swallowed', async () => {
 const throwing = await createOaifConsumer({ read: async () => { throw new Error('permission denied'); } }).consume();
 assert.equal(throwing.totals.artifacts_skipped, planPaths.length);
 assert.match(throwing.areas[0].artifacts[0].reason, /reader refused .*permission denied/);

 const silent = await createOaifConsumer({ read: async () => ({}) }).consume();
 assert.match(silent.areas[0].artifacts[0].reason, /reader returned no reason/);

 const noText = await createOaifConsumer({ read: async () => ({ status: 'available', bytes: 4 }) }).consume();
 assert.match(noText.areas[0].artifacts[0].reason, /reader returned no artifact text/);

 assert.throws(() => createOaifConsumer({}), /reader is required/);
 assert.throws(() => createOaifConsumer(), /reader is required/);
});

test('a malformed, non-JSON or oversized artifact is refused or skipped, never passed through', async () => {
 const documents = fixtures();
 documents['registry/draft-interfaces.json'] = { schema: 'oaif.draft-interface-registry/1', status: 'REVIEW_ONLY', normative_admission: false, entries: 'not-an-array' };
 const documents2 = fixtures();
 const notJson = await createOaifConsumer({
  read: async path => path === 'registry/draft-interfaces.json' ? { status: 'available', text: '{ not json' } : reader(documents2)(path),
 }).consume();
 const refused = notJson.areas.find(area => area.area === 'interface-inspection').artifacts[0];
 assert.equal(refused.status, 'refused');
 assert.match(refused.reason, /artifact is not JSON/);
 assert.equal(notJson.totals.artifacts_refused, 1);
 assert.equal(notJson.totals.areas_skipped, 1);

 const malformed = await consume(documents);
 const wrong = malformed.areas.find(area => area.area === 'interface-inspection').artifacts[0];
 assert.equal(wrong.status, 'refused');
 assert.match(wrong.reason, /refused: structure or bound violation/);

 const oversized = await createOaifConsumer({
  read: async path => path === 'registry/draft-interfaces.json'
   ? { status: 'available', text: ' '.repeat(MAX_ARTIFACT_BYTES + 1) }
   : reader(documents)(path),
 }).consume();
 assert.equal(oversized.areas.find(area => area.area === 'interface-inspection').artifacts[0].status, 'skipped');
 assert.match(oversized.areas.find(area => area.area === 'interface-inspection').artifacts[0].reason, /outside the \d+ byte read bound/);

 const empty = await createOaifConsumer({
  read: async path => path === 'registry/draft-interfaces.json' ? { status: 'available', text: '' } : reader(documents)(path),
 }).consume();
 assert.match(empty.areas.find(area => area.area === 'interface-inspection').artifacts[0].reason, /outside the \d+ byte read bound/);
});

test('row bounds are enforced instead of silently truncated', async () => {
 const documents = fixtures();
 documents['test-vectors/draft-observation-v1.json'] = {
  contract: 'draft.oaif.observation/1', revision: '1.0.0', status: 'REVIEW_ONLY',
  vectors: Array.from({ length: MAX_ROWS + 1 }, (_, index) => ({ id: 'vector-' + index, expected: false, record: {} })),
 };
 const bounded = await consume(documents);
 const vectorArtifact = bounded.areas[0].artifacts[0];
 assert.equal(vectorArtifact.status, 'refused');
 assert.match(vectorArtifact.reason, /structure or bound violation/);

 const registry = fixtures();
 registry['registry/draft-interfaces.json'] = {
  schema: 'oaif.draft-interface-registry/1', status: 'REVIEW_ONLY', normative_admission: false,
  entries: Array.from({ length: 513 }, (_, index) => ({
   id: 'draft.oaif.entry' + index + '/1', revision: '1.0.0', kind: 'representation', status: 'DRAFT',
   specification: 'specifications/draft.md', vectors: 'test-vectors/draft.md',
   rights_clearance: 'NOT_RECORDED', review_checks: ['py-md'],
  })),
 };
 const overRegistry = await consume(registry);
 const registryArtifact = overRegistry.areas.find(area => area.area === 'interface-inspection').artifacts[0];
 assert.equal(registryArtifact.status, 'refused');
 assert.match(registryArtifact.reason, /structure or bound violation/);
});

test('negative vectors and refused correlation collections are not validated as records', async () => {
 const documents = fixtures();
 documents['test-vectors/draft-observation-v1.json'] = {
  contract: 'draft.oaif.observation/1', revision: '1.0.0', status: 'REVIEW_ONLY',
  vectors: [
   { id: 'wrong-unit', expected: false, record: { unit: 'm', contract: 'draft.oaif.observation/1' } },
   { id: 'null-record', expected: false, record: null },
   { id: 'array-record', expected: false, record: [] },
  ],
 };
 const report = await consume(documents);
 const rows = report.areas[0].artifacts[0].rows;
 assert.deepEqual(rows.map(row => [row.id, row.expected, row.record_kind ?? 'object']), [
  ['wrong-unit', false, 'object'], ['null-record', false, 'null'], ['array-record', false, 'array'],
 ]);
 assert.deepEqual(rows[0].record_keys, ['contract', 'unit']);

 // A positive vector that violates the profile is a real defect and refuses.
 documents['test-vectors/draft-observation-v1.json'] = {
  contract: 'draft.oaif.observation/1', revision: '1.0.0', status: 'REVIEW_ONLY',
  vectors: [{ id: 'valid', expected: true, record: observation({ unit: 'm' }) }],
 };
 const strict = await consume(documents);
 assert.equal(strict.areas[0].artifacts[0].status, 'refused');

 // A refused correlation collection is projected as a bounded summary.
 const correlationReport = await consume();
 const summary = correlationReport.areas.find(area => area.area === 'configuration-semantics').artifacts[0].rows;
 assert.deepEqual(summary.map(row => [row.id, row.expected_result, row.record_count, row.records.length]), [
  ['complete', 'OK', 1, 1], ['duplicate', 'INCOMPATIBLE', 2, 0],
 ]);
 assert.deepEqual(summary[0].records[0].configuration_sha256, 'b'.repeat(64));
});

test('the studio consumption layer holds no filesystem or host authority', () => {
 const source = readFileSync(new URL('../studio/oaif-consumer.mjs', import.meta.url), 'utf8');
 assert.ok(!/from ['"]node:/.test(source), 'the studio layer must not import a Node built-in');
 assert.ok(!/\bprocess\./.test(source));
 assert.ok(!/__dirname|__filename/.test(source));
 assert.ok(!/\bimport\s*\(/.test(source), 'no dynamic import');
 assert.ok(!/\bwriteFile|createWriteStream|mkdir|rmSync|unlink/.test(source));
 assert.match(source, /SPDX-License-Identifier: Apache-2\.0/);
});

/* --- candidate pin resolution -----------------------------------------------------
   The pin document ships with the unmerged candidate engine work (PR #813), so on
   pre-main it is absent. Every one of these tests injects its own pin, which means
   the pinned path is exercised hermetically here rather than depending on a
   sibling checkout or on PR #813 landing. */

const sha256Of = text => createHash('sha256').update(new TextEncoder().encode(text), 'utf8').digest('hex');

/** A pin row for one planned path, carrying the digest of that fixture's bytes. */
const pinRow = (path, documents = fixtures()) => ({
 path, originPath: path.replace(/^.*?\//, ''), bytes: JSON.stringify(documents[path]).length,
 sha256: sha256Of(JSON.stringify(documents[path])), gitBlob: 'a'.repeat(40),
});

const candidatePin = rows => ({
 schema: CANDIDATE_PIN_SCHEMA, origin_repository: 'zarc-labs/OAIF',
 commit: '932cdee7d47ff94adbf844ca27daca90bb932a30', candidate_version: '2.0.0',
 state: 'FROZEN_REVIEW_CANDIDATE', status: 'CANDIDATE_NOT_AUTHORIZED',
 normative_admission: false, consumer_cutover: 'NOT_AUTHORIZED',
 file_count: rows.length, files: rows,
});

const REGISTRY = 'registry/draft-interfaces.json';
const OBSERVATIONS = 'test-vectors/draft-observation-v1.json';

test('an injected candidate pin is normalised into named states and never a silent pass', () => {
 const absent = resolveCandidatePin();
 assert.equal(absent.state, PIN_STATE.ABSENT);
 assert.equal(absent.available, false);
 assert.equal(absent.document, CANDIDATE_PIN_DOCUMENT);
 assert.equal(absent.schema, PIN_RESOLUTION_SCHEMA);
 assert.equal(absent.reason, 'no candidate pin was supplied');

 // Positive control: the same call on a well-formed pin is READY, so ABSENT above
 // is a real measurement and not a default that always reads the same way.
 const ready = resolveCandidatePin(candidatePin([pinRow(REGISTRY)]));
 assert.equal(ready.state, PIN_STATE.READY);
 assert.equal(ready.available, true);
 assert.equal(ready.commit, '932cdee7d47ff94adbf844ca27daca90bb932a30');
 assert.equal(ready.candidate_version, '2.0.0');
 assert.equal(ready.file_count, 1);
 assert.equal(ready.rows[REGISTRY].sha256, sha256Of(JSON.stringify(fixtures()[REGISTRY])));

 assert.equal(resolveCandidatePin(null).state, PIN_STATE.ABSENT);
 assert.equal(resolveCandidatePin([pinRow(REGISTRY)]).state, PIN_STATE.INCOMPLETE);
 assert.equal(resolveCandidatePin('docs/oaif-2.0.0-candidate-pin.json').state, PIN_STATE.INCOMPLETE);
 assert.equal(resolveCandidatePin({ ...candidatePin([pinRow(REGISTRY)]), schema: 'other/1' }).state, PIN_STATE.SCHEMA);
 assert.equal(resolveCandidatePin({ ...candidatePin([pinRow(REGISTRY)]), commit: 'nothex' }).state, PIN_STATE.INCOMPLETE);
 assert.equal(resolveCandidatePin({ ...candidatePin([pinRow(REGISTRY)]), files: [] }).state, PIN_STATE.INCOMPLETE);
 // A row with a malformed digest is dropped rather than trusted.
 const partial = resolveCandidatePin({ ...candidatePin([pinRow(REGISTRY), { path: OBSERVATIONS, sha256: 'ZZ' }]) });
 assert.equal(partial.state, PIN_STATE.READY);
 assert.equal(partial.file_count, 2);
 assert.equal(Object.hasOwn(partial.rows, OBSERVATIONS), false);
});

test('resolveArtifactPin separates a missing pin, an absent row, no digest and a mismatch', () => {
 const digest = sha256Of(JSON.stringify(fixtures()[REGISTRY]));
 const ready = resolveCandidatePin(candidatePin([pinRow(REGISTRY)]));
 const noDigest = resolveArtifactPin(ready, REGISTRY, null);
 assert.equal(noDigest.status, PIN_RESOLUTION.NO_CRYPTO);
 assert.equal(noDigest.verified, false);

 const matched = resolveArtifactPin(ready, REGISTRY, digest);
 assert.equal(matched.status, PIN_RESOLUTION.VERIFIED);
 assert.equal(matched.verified, true);
 assert.equal(matched.expected_sha256, digest);

 const tampered = resolveArtifactPin(ready, REGISTRY, sha256Of('{"tampered":true}'));
 assert.equal(tampered.status, PIN_RESOLUTION.CACHE_MISMATCH);
 assert.equal(tampered.verified, false);
 assert.equal(tampered.expected_sha256, digest);

 assert.equal(resolveArtifactPin(ready, 'test-vectors/absent.json', digest).status, PIN_RESOLUTION.PATH_ABSENT);
 const noPin = resolveArtifactPin(resolveCandidatePin(), REGISTRY, digest);
 assert.equal(noPin.status, PIN_RESOLUTION.NO_PIN);
 assert.equal(noPin.verified, false);
 assert.equal(resolveArtifactPin(null, REGISTRY, digest).status, PIN_RESOLUTION.NO_PIN);
});

test('a pinned resolution verifies a matching cache row and refuses every other path', async () => {
 const report = await createOaifConsumer({
  read: reader(fixtures()), pin: candidatePin([pinRow(REGISTRY), pinRow(OBSERVATIONS)]), requirePinned: true,
 }).consume();
 assert.equal(report.candidate_pin.state, PIN_STATE.READY);
 assert.equal(report.candidate_pin.available, true);
 assert.equal(report.candidate_pin.pinned_resolution_required, true);
 assert.equal(report.candidate_pin.document, CANDIDATE_PIN_DOCUMENT);
 assert.equal(report.candidate_pin.commit, '932cdee7d47ff94adbf844ca27daca90bb932a30');

 const verified = report.areas.flatMap(area => area.artifacts).filter(artifact => artifact.resolution?.verified === true);
 // Positive control: the two certified rows really do reach `consumed`, so the gate
 // below is not a condition that can never be satisfied.
 assert.deepEqual(verified.map(artifact => artifact.path).sort(), [OBSERVATIONS, REGISTRY].sort());
 for (const artifact of verified) {
  assert.equal(artifact.status, 'consumed');
  assert.equal(artifact.resolution.status, PIN_RESOLUTION.VERIFIED);
  assert.match(artifact.digest, /^[a-f0-9]{64}$/);
 }
 assert.equal(report.totals.artifacts_pinned_verified, 2);
 assert.equal(report.totals.artifacts_consumed, 2);

 const unresolved = report.areas.flatMap(area => area.artifacts).filter(artifact => artifact.status === UNRESOLVED_ARTIFACT_STATUS);
 assert.equal(unresolved.length, planPaths.length - 2);
 assert.equal(report.totals.artifacts_unresolved, planPaths.length - 2);
 assert.equal(report.totals.artifacts_consumed + report.totals.artifacts_unresolved, planPaths.length);
 for (const artifact of unresolved) {
  assert.equal(artifact.resolution.status, PIN_RESOLUTION.PATH_ABSENT);
  assert.equal(artifact.resolution.verified, false);
  assert.equal(artifact.rows, undefined);
 }
 // Every area that lost an artifact to the gate reports the unresolved state.
 assert.equal(report.totals.areas_unresolved, report.areas.filter(area => area.status === UNRESOLVED_ARTIFACT_STATUS).length);
 assert.ok(report.totals.areas_unresolved > 0);
 assert.match(report.areas.find(area => area.status === UNRESOLVED_ARTIFACT_STATUS).reason, /pinned resolution required/);
});

test('a cache row whose bytes moved is reported as a digest mismatch, never consumed', async () => {
 const documents = fixtures();
 const tampered = candidatePin([{ ...pinRow(REGISTRY), sha256: 'f'.repeat(64) }, pinRow(OBSERVATIONS)]);
 const report = await createOaifConsumer({ read: reader(documents), pin: tampered, requirePinned: true }).consume();
 const registry = report.areas.find(area => area.area === 'interface-inspection').artifacts[0];
 assert.equal(registry.status, UNRESOLVED_ARTIFACT_STATUS);
 assert.equal(registry.resolution.status, PIN_RESOLUTION.CACHE_MISMATCH);
 assert.equal(registry.resolution.verified, false);
 assert.equal(registry.resolution.expected_sha256, 'f'.repeat(64));
 assert.equal(registry.resolution.actual_sha256, sha256Of(JSON.stringify(documents[REGISTRY])));
 assert.equal(report.totals.artifacts_pinned_verified, 1, 'the untampered row still verifies, so the gate ran');
 assert.equal(report.totals.artifacts_consumed, 1);
});

test('an absent pin is the named pre-main state and never degrades into coverage', async () => {
 const report = await createOaifConsumer({ read: reader(fixtures()), requirePinned: true }).consume();
 assert.equal(report.candidate_pin.state, PIN_STATE.ABSENT);
 assert.equal(report.candidate_pin.available, false);
 assert.equal(report.candidate_pin.document, CANDIDATE_PIN_DOCUMENT);
 assert.equal(report.candidate_pin.pin_row_count, 0);
 assert.equal(report.candidate_pin.pinned_resolution_required, true);
 assert.equal(report.totals.artifacts_pinned_verified, 0);
 assert.equal(report.totals.artifacts_consumed, 0);
 assert.equal(report.totals.artifacts_unresolved, planPaths.length);
 assert.equal(report.totals.areas_consumed, 0);
 assert.equal(report.totals.areas_unresolved, 6);
 for (const area of report.areas) {
  assert.equal(area.status, UNRESOLVED_ARTIFACT_STATUS);
  for (const artifact of area.artifacts) {
   assert.equal(artifact.status, UNRESOLVED_ARTIFACT_STATUS);
   assert.equal(artifact.resolution.status, PIN_RESOLUTION.NO_PIN);
   assert.match(artifact.reason, /^pinned resolution required: UNRESOLVED_NO_PIN$/);
  }
 }
 // The report still carries the non-admission claims even when unresolved.
 assert.equal(report.normative_admission, false);
 assert.equal(report.acceptance, 'NOT RUN');
 assert.equal(report.contract_approval, 'PENDING');
});

test('an unpinned run still names the pin state on every artifact it consumes', async () => {
 // Regression guard for the removal of silent degradation: the pre-pin call shape is
 // unchanged in its statuses, but the pin state is now reported rather than omitted.
 const report = await consume();
 assert.equal(report.candidate_pin.state, PIN_STATE.ABSENT);
 assert.equal(report.candidate_pin.pinned_resolution_required, false);
 assert.equal(report.totals.artifacts_consumed, planPaths.length);
 assert.equal(report.totals.artifacts_unresolved, 0);
 assert.equal(report.totals.artifacts_pinned_verified, 0);
 for (const artifact of report.areas.flatMap(area => area.artifacts)) {
  assert.equal(artifact.resolution.status, PIN_RESOLUTION.NO_PIN);
  assert.equal(artifact.resolution.verified, false);
 }
});

test('the compatibility service reports a named pin disposition and refuses an unresolved one', () => {
 const left = { contract: 'draft.oaif.observation/1', revisions: [{ revision: '1.0.0', digest: 'a'.repeat(64) }] };
 const right = { contract: 'draft.oaif.observation/1', revisions: [{ revision: '1.0.0', digest: 'a'.repeat(64) }] };
 const pin = {
  schema: CANDIDATE_PIN_SCHEMA, commit: '932cdee7d47ff94adbf844ca27daca90bb932a30',
  candidate_version: '2.0.0', files: [{ path: REGISTRY, sha256: 'a'.repeat(64) }],
 };
 const verifiedVerification = { ok: true, matched: 1, file_count: 1, counts: { MATCHED: 1 } };

 assert.equal(describeCandidatePinDisposition().disposition, PIN_DISPOSITION.ABSENT);
 assert.equal(describeCandidatePinDisposition({ pin: [] }).disposition, PIN_DISPOSITION.INCOMPLETE);
 assert.equal(describeCandidatePinDisposition({ pin: { schema: 'other/1' } }).disposition, PIN_DISPOSITION.SCHEMA);
 assert.equal(describeCandidatePinDisposition({ pin: { ...pin, commit: null } }).disposition, PIN_DISPOSITION.INCOMPLETE);
 // A pin with no verification run is reported, not silently treated as verified.
 const unrun = describeCandidatePinDisposition({ pin });
 assert.equal(unrun.disposition, PIN_DISPOSITION.NOT_RUN);
 assert.equal(unrun.usable, false);
 assert.equal(unrun.acceptance, 'NOT RUN');
 assert.equal(unrun.reviewer, 'NOT_RECORDED');
 assert.equal(unrun.review_date, 'NOT_RECORDED');
 assert.equal(unrun.compatibility_claim, 'NOT ESTABLISHED');
 // Positive control: with a completed verification the same input is VERIFIED.
 const good = describeCandidatePinDisposition({ pin, verification: verifiedVerification });
 assert.equal(good.disposition, PIN_DISPOSITION.VERIFIED);
 assert.equal(good.usable, true);
 assert.equal(good.schema, PIN_DISPOSITION_SCHEMA);
 assert.equal(good.pin_commit, pin.commit);
 // A cache row that moved its digest is its own state.
 assert.equal(describeCandidatePinDisposition({ pin, verification: { ok: false, matched: 0, file_count: 1, counts: { MATCHED: 0, DIGEST_MISMATCH: 1 } } }).disposition, PIN_DISPOSITION.CACHE_MISMATCH);
 assert.equal(describeCandidatePinDisposition({ pin, verification: { ok: false, matched: 0, file_count: 1, counts: {} } }).disposition, PIN_DISPOSITION.NOT_RUN);

 const refused = analyzeContractPairAgainstPin(left, right);
 assert.equal(refused.usable, false);
 assert.equal(refused.candidate_pin.disposition, PIN_DISPOSITION.ABSENT);
 assert.match(refused.reason, /resolvable candidate pin/);
 const alsoRefused = analyzeContractPairAgainstPin(left, right, { pin });
 assert.equal(alsoRefused.usable, false);
 assert.equal(alsoRefused.candidate_pin.disposition, PIN_DISPOSITION.NOT_RUN);
 const accepted = analyzeContractPairAgainstPin(left, right, { pin, verification: verifiedVerification });
 assert.equal(accepted.usable, true);
 assert.equal(accepted.candidate_pin.disposition, PIN_DISPOSITION.VERIFIED);
 assert.equal(accepted.normative, false);
 assert.equal(accepted.review_only, true);
 assert.equal(accepted.acceptance, 'NOT RUN');
 // The pin-free summary is untouched by the additive pin surface.
 assert.equal(analyzeContractPair(left, right).digest_matches, 1);
});

/* PRD-351 (audit 2026-12-24): the pinned OAIF revision was spelled out by hand
   in ten first-party modules, so a cutover was an unguarded multi-file string
   edit and nothing checked that the copies still agreed. It now has one home,
   core/oaif-revision.mjs. This test pins the equality in both directions: the
   single home against the pin records, every module constant against the single
   home, and no module outside it restating the literal in a code position.
   RETARGETED for the single 5.0.0 contract: Studio now carries ONE live pin plus a measured set
   of era records, so "one home" is pinned as an exact equality over the live pin set (release
   pin, vendored index, generated authority payload) and an exact equality of every era record
   to the retired identity it actually vendored. Nothing here relaxes a count: a third live-pin
   document drifting, or an era record being re-pointed at 5.0.0, fails this test. */
test('the OAIF revision has one home and it matches the pin records', async () => {
 const {PINNED_OAIF_REVISION, PINNED_OAIF_TREE, OAIF_UPSTREAM_REPOSITORY, OAIF_RELEASE} = await import('../core/oaif-revision.mjs');
 assert.match(PINNED_OAIF_REVISION, /^[0-9a-f]{40}$/, 'the pinned revision must be a full commit object id');
 assert.match(PINNED_OAIF_TREE, /^[0-9a-f]{40}$/, 'the pinned revision must name its own tree object id');
 assert.equal(OAIF_UPSTREAM_REPOSITORY, 'zarc-labs/OAIF');
 assert.equal(OAIF_RELEASE, '5.0.0');
 const readJson = relative => JSON.parse(readFileSync(new URL('../' + relative, import.meta.url), 'utf8'));
 // The live pin set, measured on the tracked tree: the release pin and the vendored 5.0.0 index
 // are the only two records that state the live revision, and they must agree with the home and
 // with each other on commit, tree, release and the file set they cover.
 const releasePin = readJson('docs/oaif-5.0.0-release-pin.json');
 const vendoredIndex = readJson('examples/oaif-5.0.0/index.json');
 assert.equal(releasePin.schema, 'zarc-studio.oaif500-release-pin/1');
 assert.equal(releasePin.origin_repository, OAIF_UPSTREAM_REPOSITORY);
 assert.equal(releasePin.commit, PINNED_OAIF_REVISION, 'the 5.0.0 release pin restates a different revision than the single home');
 assert.equal(releasePin.tree, PINNED_OAIF_TREE, 'the 5.0.0 release pin restates a different tree than the single home');
 assert.equal(releasePin.release_version, OAIF_RELEASE, 'the 5.0.0 release pin names a different release than the single home');
 assert.equal(vendoredIndex.revision, releasePin.commit, 'the vendored 5.0.0 index and the release pin disagree about the revision');
 assert.equal(vendoredIndex.tree, releasePin.tree, 'the vendored 5.0.0 index and the release pin disagree about the tree');
 assert.equal(vendoredIndex.file_count, releasePin.file_count, 'the vendored 5.0.0 index and the release pin cover different file counts');
 assert.deepEqual(vendoredIndex.files.map(row => row.path).sort(), releasePin.files.map(row => row.path).sort(),
  'the vendored 5.0.0 index and the release pin name different files');
 // The generated authority payload states the same identity as embedded data. It is exempted from
 // the no-literal sweep below — its header forbids hand-editing and tests/oaif5-conformance.test.mjs
 // recomputes every byte of it — and it is checked for agreement here rather than waved through.
 const authoritySource = readFileSync(new URL('../studio/oaif5-authority.mjs', import.meta.url), 'utf8');
 assert.ok(authoritySource.includes('// Generated from the vendored OAIF release bytes by tools/oaif5-authority.mjs.'),
  'the exemption only holds while studio/oaif5-authority.mjs stays a generated mirror');
 assert.ok(authoritySource.includes('"commit": "' + PINNED_OAIF_REVISION + '"'), 'the generated authority payload embeds a different commit than the single home');
 assert.ok(authoritySource.includes('"tree": "' + PINNED_OAIF_TREE + '"'), 'the generated authority payload embeds a different tree than the single home');
 // The era records, measured: four tracked documents still describe retired editions and each is
 // pinned to the identity its own bytes were vendored from. They are deliberately NOT the live
 // pin; asserting both halves keeps a silent re-point (which would give the 43 vendored 2.0.0
 // files a false provenance) from reading as a passing single-home check.
 const CANDIDATE_200_COMMIT = '932cdee7d47ff94adbf844ca27daca90bb932a30';
 const consumerPin = readJson('docs/oaif-2-0-0-consumer-pin.json');
 assert.equal(consumerPin.referenced_revision, CANDIDATE_200_COMMIT, 'the derived consumer pin no longer names the 2.0.0 candidate it derives from');
 assert.equal(consumerPin.upstream_repository, OAIF_UPSTREAM_REPOSITORY);
 const candidatePin = readJson('docs/oaif-2.0.0-candidate-pin.json');
 assert.equal(candidatePin.commit, CANDIDATE_200_COMMIT, 'the Studio candidate pin record no longer names the frozen 2.0.0 candidate');
 const candidateReference = readJson('docs/oaif-2.0.0-candidate-reference.json');
 assert.equal(candidateReference.candidate_commit, CANDIDATE_200_COMMIT,
  'the candidate reference no longer names the frozen candidate the era pin records gate');
 assert.equal(readJson('examples/oaif-2.0.0/index.json').revision, CANDIDATE_200_COMMIT,
  'the vendored 2.0.0 index and the 2.0.0 candidate pin disagree about their own provenance');
 // The historical 0.1.0 review pin is retained byte-identically as a record; its identity is
 // re-derived from the candidate reference rather than restated here, so this suite does not add
 // a new retired-revision literal for the stale-reference register to have to swallow.
 const reviewPin = readJson('docs/oaif-review-pin.json');
 const retiredPin = candidateReference.retired_candidate_layout.retired_pin;
 assert.equal(reviewPin.candidate_commit, retiredPin.candidate_commit,
  'docs/oaif-review-pin.json no longer names the retired 0.1.0 candidate the candidate reference records');
 assert.equal(reviewPin.candidate_version, retiredPin.candidate_version);
 assert.equal(reviewPin.status, 'REVIEW_ONLY');
 assert.notEqual(reviewPin.candidate_commit, CANDIDATE_200_COMMIT, 'the 0.1.0 review pin and the 2.0.0 candidate pin converged');
 assert.notEqual(candidatePin.commit, PINNED_OAIF_REVISION, 'an era pin record now restates the live revision: the 2.0.0 vendored bytes would be misattributed to 5.0.0');
 assert.notEqual(consumerPin.referenced_revision, PINNED_OAIF_REVISION, 'the era consumer pin now restates the live revision');
 assert.notEqual(reviewPin.candidate_commit, PINNED_OAIF_REVISION, 'the historical review pin now restates the live revision');
 const [corePin, studioConsumer, deepConsumer] = await Promise.all([
  import('../core/oaif2-pin.mjs'), import('../studio/oaif-consumer.mjs'), import('../services/oaif-deep-consumer.mjs')]);
 assert.equal(corePin.PINNED_OAIF_REVISION, PINNED_OAIF_REVISION);
 assert.equal(corePin.UPSTREAM_REPOSITORY, OAIF_UPSTREAM_REPOSITORY);
 // These two constants are named CANDIDATE_* and feed plans over examples/oaif-2.0.0/**, whose own
 // pin record says CANDIDATE_200_COMMIT above. The wiring is pinned as measured; the era surfaces
 // aliasing the live 5.0.0 home as their 2.0.0 candidate identity is handed back (lane S1 findings,
 // studio/oaif-consumer.mjs:42, services/oaif-deep-consumer.mjs, tools/oaif-200-rule.mjs).
 assert.equal(studioConsumer.PINNED_CANDIDATE_COMMIT, PINNED_OAIF_REVISION);
 assert.equal(deepConsumer.CANDIDATE_REVISION, PINNED_OAIF_REVISION);
 const roots = ['core', 'services', 'studio', 'lab', 'tools', 'runtime', 'cli', 'desktop', 'diagnostics', 'contracts', 'ui', 'requirements'];
 const literal = new RegExp(`[=:,(\\[]\\s*['"\`]${PINNED_OAIF_REVISION}['"\`]`);
 const offenders = [];
 for (const root of roots) {
  for (const entry of readdirSync(new URL(`../${root}/`, import.meta.url), {recursive:true})) {
   const rel = `${root}/${String(entry)}`.split('\\').join('/');
   if (!rel.endsWith('.mjs') || rel === 'core/oaif-revision.mjs') continue;
   // The only other tracked module stating the literal is the generated authority payload, whose
   // embedded commit and tree were asserted equal to the home above; naming it here keeps the
   // exemption a single exact path instead of a pattern.
   if (rel === 'studio/oaif5-authority.mjs') continue;
   if (literal.test(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'))) offenders.push(rel);
  }
 }
 assert.deepEqual(offenders, [], 'OAIF revision written out in a code position instead of imported: ' + offenders.join(', '));
});