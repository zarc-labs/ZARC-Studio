/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
 CONSUMPTION_AREAS,
 CONSUMPTION_SCHEMA,
 CONTRACT_APPROVAL,
 MAX_ARTIFACT_BYTES,
 MAX_ROWS,
 SOURCE_AUTHORITY,
 createOaifConsumer,
} from '../studio/oaif-consumer.mjs';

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