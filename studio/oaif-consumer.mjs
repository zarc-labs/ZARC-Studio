/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Read-only consumption of OAIF contract artifacts for the Studio integration
// surface (plan section 7.3). Every artifact named here is a DRAFT review
// artifact or the experimental review candidate 0.1.0-candidate.1, so contract
// approval is PENDING and nothing in this module admits a contract, accepts a
// product, establishes semantic equivalence or qualifies hardware.
//
// The studio layer refuses Node built-ins, so this module holds no filesystem
// authority: document bytes arrive through the reader injected by a
// tooling-layer host (tools/oaif-consumer-source.mjs). An absent checkout, an
// absent artifact or an unreadable artifact is reported as an explicit skip
// reason, and a malformed artifact is reported as a refusal. Neither case is
// ever reported as an empty success.
//
// Pin resolution. A host may inject the frozen 2.0.0 candidate pin as data
// (`pin`) together with `requirePinned`. The pin lives at CANDIDATE_PIN_DOCUMENT
// and is produced by the candidate engine work (zarc-labs/ZARC-Studio pull
// request 813); it is NOT on pre-main, so an absent pin is a named state and is
// never an import error and never a silent pass. This module never imports the
// engine — it reads the pin as an injected mapping only. With `requirePinned`,
// bytes that no pin row certifies can never be reported as `consumed`: they land
// in the distinct `unresolved` status, which is how a sibling checkout is kept
// down to an unverified cache instead of becoming an ambient authority.

import {PINNED_OAIF_REVISION} from '../core/oaif-revision.mjs';
import {isStrictPlainObject} from '../core/contracts.mjs';
export const CONSUMPTION_SCHEMA = 'studio.oaif-draft-consumption/1';
export const SOURCE_AUTHORITY = 'zarc-labs/OAIF';
export const CONTRACT_APPROVAL = 'PENDING';
export const MAX_ARTIFACT_BYTES = 2 * 1024 * 1024;
export const MAX_ROWS = 4096;

/* Candidate authority reference. The plan below was written against the OAIF layout that
   existed before the 2.0.0 freeze. At the pinned candidate revision 932cdee7… those top-level
   paths are absent from the tree, so a skip here means "not present at the pinned candidate",
   never "verified". The reference document is pinned by upstream digest in
   docs/oaif-2.0.0-candidate-reference.json and asserted by tests/zarc-oaif-200-reference.test.mjs;
   these literals are kept in sync with that document by that test rather than read from disk,
   because the studio layer holds no filesystem authority. */
export const CANDIDATE_REFERENCE_DOCUMENT = 'docs/oaif-2.0.0-candidate-reference.json';
export const PINNED_CANDIDATE_COMMIT = PINNED_OAIF_REVISION;
export const PINNED_CANDIDATE_VERSION = '2.0.0';
export const CANDIDATE_STATUS = 'FROZEN_REVIEW_CANDIDATE';
export const CONSUMER_CUTOVER = 'NOT_AUTHORIZED';
export const RETIRED_LAYOUT_DISPOSITION = 'BLOCKED_PENDING_APPROVAL';
export const OPEN_LAYOUT_DISPOSITION = 'PINNED_CANDIDATE';
export const LAYOUT_RETIRED = 'ABSENT_ROOT_AT_PINNED_CANDIDATE';
export const LAYOUT_PINNED = 'ROOT_PRESENT_AT_PINNED_CANDIDATE';
export const RETIRED_LAYOUT_ROOTS = Object.freeze([
 'api', 'candidates', 'conformance', 'docs', 'generators', 'idl', 'metamodel', 'registry', 'specifications', 'test-vectors',
]);

/* Candidate pin surface. Referenced by path as data, never imported. */
export const CANDIDATE_PIN_DOCUMENT = 'docs/oaif-2.0.0-candidate-pin.json';
export const CANDIDATE_PIN_SCHEMA = 'zarc-studio.oaif200-candidate-pin/1';
export const PIN_RESOLUTION_SCHEMA = 'studio.oaif-consumer-pin-resolution/1';
/** Distinct per-artifact outcome when a host demanded a pinned resolution. */
export const UNRESOLVED_ARTIFACT_STATUS = 'unresolved';

/** Pin document states. Every non-ready state names itself; none is silent. */
export const PIN_STATE = Object.freeze({
 READY: 'PIN_READY',
 ABSENT: 'UNRESOLVED_PIN_ABSENT',
 INCOMPLETE: 'UNRESOLVED_PIN_INCOMPLETE',
 SCHEMA: 'UNRESOLVED_PIN_SCHEMA',
});

/** Per-artifact pin outcomes. A cache row and a pin row never share a token. */
export const PIN_RESOLUTION = Object.freeze({
 VERIFIED: 'PINNED_VERIFIED',
 CACHE_MISMATCH: 'CACHE_DIGEST_MISMATCH',
 PATH_ABSENT: 'PIN_PATH_ABSENT',
 NO_PIN: 'UNRESOLVED_NO_PIN',
 NO_CRYPTO: 'UNVERIFIED_NO_CRYPTO',
});

/**
 * Normalise an injected candidate pin into rows keyed by vendored path.
 * Shape only; no upstream authority is inferred from a well-formed document.
 * @param {object|null} pin the parsed CANDIDATE_PIN_DOCUMENT, or nothing
 * @returns {object} a frozen resolution record carrying a named state
 */
export function resolveCandidatePin(pin) {
 const base = Object.freeze({
  schema: PIN_RESOLUTION_SCHEMA, document: CANDIDATE_PIN_DOCUMENT,
  commit: null, candidate_version: null, file_count: 0, rows: Object.freeze({}),
 });
 if (pin === null || pin === undefined) {
  return Object.freeze({ ...base, state: PIN_STATE.ABSENT, available: false, reason: 'no candidate pin was supplied' });
 }
 if (!plain(pin)) {
  return Object.freeze({ ...base, state: PIN_STATE.INCOMPLETE, available: false, reason: 'candidate pin mapping refused' });
 }
 if (pin.schema !== CANDIDATE_PIN_SCHEMA) {
  return Object.freeze({ ...base, state: PIN_STATE.SCHEMA, available: false, reason: 'unexpected candidate pin schema' });
 }
 const files = Array.isArray(pin.files) ? pin.files : [];
 const commit = hex(pin.commit, 20) ? pin.commit : null;
 const version = typeof pin.candidate_version === 'string' && pin.candidate_version.length <= 32 ? pin.candidate_version : null;
 if (!commit || !files.length) {
  return Object.freeze({
   ...base, state: PIN_STATE.INCOMPLETE, available: false,
   reason: commit ? 'candidate pin carries no rows' : 'candidate pin records no 40-hex commit',
  });
 }
 const rows = {};
 for (const row of files) {
  if (!plain(row) || typeof row.path !== 'string' || !hex(row.sha256, 32)) continue;
  rows[row.path] = Object.freeze({ sha256: row.sha256, bytes: uint(row.bytes) ? row.bytes : null });
 }
 return Object.freeze({
  ...base, state: PIN_STATE.READY, available: true, reason: null,
  commit, candidate_version: version, file_count: files.length, rows: Object.freeze(rows),
 });
}

/**
 * Certify one artifact's bytes against the pin. A missing pin, a path the pin
 * does not carry, an unavailable digest and a differing digest are four
 * different named outcomes; none of them reads as a match.
 */
export function resolveArtifactPin(resolution, path, digest) {
 if (!resolution || !resolution.available) {
  return Object.freeze({ status: PIN_RESOLUTION.NO_PIN, verified: false, expected_sha256: null, actual_sha256: null, reason: resolution?.reason ?? 'no candidate pin was supplied' });
 }
 const row = Object.hasOwn(resolution.rows, path) ? resolution.rows[path] : null;
 if (!row) {
  return Object.freeze({ status: PIN_RESOLUTION.PATH_ABSENT, verified: false, expected_sha256: null, actual_sha256: null, reason: 'no candidate pin row for this path' });
 }
 if (typeof digest !== 'string' || !hex(digest, 32)) {
  return Object.freeze({ status: PIN_RESOLUTION.NO_CRYPTO, verified: false, expected_sha256: row.sha256, actual_sha256: null, reason: 'SHA-256 unavailable' });
 }
 if (digest !== row.sha256) {
  return Object.freeze({ status: PIN_RESOLUTION.CACHE_MISMATCH, verified: false, expected_sha256: row.sha256, actual_sha256: digest, reason: 'cache digest differs from pinned row digest' });
 }
 return Object.freeze({ status: PIN_RESOLUTION.VERIFIED, verified: true, expected_sha256: row.sha256, actual_sha256: digest, reason: null });
}

/** Truthful layout disposition of one planned artifact path at the pinned candidate. */
export function candidateArtifactLayout(candidatePath) {
 return typeof candidatePath === 'string' && RETIRED_LAYOUT_ROOTS.includes(candidatePath.split('/')[0])
  ? LAYOUT_RETIRED
  : LAYOUT_PINNED;
}


const plain = isStrictPlainObject;
const refuse = message => { throw new TypeError('OAIF draft artifact refused: ' + message); };
const require = ok => { if (!ok) refuse('structure or bound violation'); };
const identifier = x => typeof x === 'string' && x.length <= 64 && /^[A-Za-z][A-Za-z0-9._-]*$/.test(x);
// Contract identifiers carry a revision suffix after a slash, for example
// draft.oaif.observation/1.
const contractId = x => typeof x === 'string' && x.length <= 64 && /^[A-Za-z][A-Za-z0-9._-]*\/[A-Za-z0-9._-]*$/.test(x);
const repositoryRef = x => typeof x === 'string' && x.length <= 128 && /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9._-]+$/.test(x);
const lowerToken = x => typeof x === 'string' && /^[a-z][a-z0-9-]{1,31}$/.test(x);
const upperToken = x => typeof x === 'string' && /^[A-Z][A-Z0-9_-]{1,31}$/.test(x);
const artifactPath = x => typeof x === 'string' && x.length <= 200 && /^[A-Za-z0-9._/-]+$/.test(x) && !x.startsWith('/') && !x.split('/').includes('..');
const hex = (x, length) => typeof x === 'string' && x.length === length * 2 && /^[a-f0-9]+$/.test(x);
const uint = x => Number.isSafeInteger(x) && x >= 0;

// Exact key sets. An unknown field is refused rather than dropped, so a reader
// can never silently widen a draft contract it is only inspecting.
function shape(record, required, optional = []) {
 require(plain(record));
 const keys = Object.keys(record);
 require(required.every(key => Object.hasOwn(record, key)) && keys.every(key => required.includes(key) || optional.includes(key)));
 return record;
}

const OBSERVATION_REQUIRED = ['contract', 'major', 'minor', 'producer', 'epoch', 'sequence', 'clock_domain', 'timestamp_ms', 'quality', 'status', 'unit', 'mandatory'];
const ENVELOPE_REQUIRED = ['contract', 'revision', 'producer', 'stream', 'quantity', 'build', 'configuration', 'epoch', 'clock_domain', 'sequence', 'clock', 'status', 'unit'];
const MEASUREMENT_REQUIRED = ['contract', 'revision', 'measurement', 'scope', 'origin', 'quantity', 'unit', 'clock_domain', 'epoch', 'interval_start', 'interval_end', 'status'];
const CORRELATION_REQUIRED = ['contract', 'revision', 'correlation', 'producer', 'epoch', 'clock_domain', 'timestamp_ms', 'quality', 'build_sha256', 'configuration_sha256'];
// The profile pairs each quantity with exactly one unit; a free pairing is not
// admitted, so a drifted unit cannot pass as a valid measurement.
const MEASUREMENT_UNITS = { 'memory-peak': 'B', 'storage-read': 'B', 'storage-write': 'B', 'cpu-time': 'ns', 'energy': 'uJ', 'network-received': 'B', 'network-sent': 'B' };

function observationRow(record) {
 shape(record, OBSERVATION_REQUIRED, ['uncertainty_us', 'value_ppm', 'optional']);
 require(record.contract === 'draft.oaif.observation/1' && record.major === 1 && record.minor === 0 && record.unit === '1');
 require(identifier(record.producer) && identifier(record.epoch) && identifier(record.clock_domain));
 require(uint(record.sequence) && uint(record.timestamp_ms) && Array.isArray(record.mandatory) && record.mandatory.length === 0);
 require(['synchronized', 'local'].includes(record.quality) && ['available', 'unavailable'].includes(record.status));
 require(record.quality === 'synchronized' ? uint(record.uncertainty_us) && record.uncertainty_us <= 4294967295 : !Object.hasOwn(record, 'uncertainty_us'));
 require(record.status === 'available' ? uint(record.value_ppm) && record.value_ppm <= 1000000 : !Object.hasOwn(record, 'value_ppm'));
 return {
  producer: record.producer, epoch: record.epoch, sequence: record.sequence, clock_domain: record.clock_domain,
  timestamp_ms: record.timestamp_ms, quality: record.quality, status: record.status, unit: record.unit,
  ...(Object.hasOwn(record, 'uncertainty_us') ? { uncertainty_us: record.uncertainty_us } : {}),
  ...(Object.hasOwn(record, 'value_ppm') ? { value_ppm: record.value_ppm } : {}),
 };
}

function envelopeRow(record) {
 shape(record, ENVELOPE_REQUIRED, ['correlation', 'value_ppm']);
 require(record.contract === 'draft.oaif.observation-envelope/1' && record.revision === '1.0.0' && record.unit === '1');
 for (const field of ['producer', 'stream', 'quantity', 'build', 'configuration', 'epoch', 'clock_domain']) require(identifier(record[field]));
 require(uint(record.sequence) && ['available', 'unavailable'].includes(record.status));
 const clock = record.clock;
 require(plain(clock) && ['synchronized', 'holdover', 'local', 'lost'].includes(clock.quality));
 // The declared profile admits exactly four clock shapes: synchronized and
 // holdover carry a timestamp and an uncertainty, local carries a timestamp
 // only, and lost carries the quality alone.
 if (clock.quality === 'synchronized' || clock.quality === 'holdover') {
  require(uint(clock.timestamp_ms) && clock.timestamp_ms <= 9007199254740991 && uint(clock.uncertainty_us) && clock.uncertainty_us <= 9007199254740991 && Object.keys(clock).length === 3);
 } else if (clock.quality === 'local') {
  require(uint(clock.timestamp_ms) && clock.timestamp_ms <= 9007199254740991 && Object.keys(clock).length === 2);
 } else {
  require(Object.keys(clock).length === 1);
 }
 if (record.status === 'available') require(uint(record.value_ppm) && record.value_ppm <= 1000000 && clock.quality !== 'lost');
 else require(!Object.hasOwn(record, 'value_ppm'));
 if (Object.hasOwn(record, 'correlation')) require(identifier(record.correlation));
 return {
  producer: record.producer, stream: record.stream, quantity: record.quantity, build: record.build,
  configuration: record.configuration, epoch: record.epoch, clock_domain: record.clock_domain, sequence: record.sequence,
  clock_quality: clock.quality, clock_timestamp_ms: clock.timestamp_ms, status: record.status, unit: record.unit,
  ...(Object.hasOwn(record, 'correlation') ? { correlation: record.correlation } : {}),
  ...(Object.hasOwn(record, 'value_ppm') ? { value_ppm: record.value_ppm } : {}),
 };
}

function measurementRow(record) {
 shape(record, MEASUREMENT_REQUIRED, ['value', 'reason']);
 require(record.contract === 'draft.oaif.resource-measurement/1' && record.revision === '1.0.0');
 require(identifier(record.measurement) && identifier(record.clock_domain) && identifier(record.epoch));
 require(['host-process', 'host-domain', 'target', 'supplied-samples'].includes(record.scope));
 require(['observed', 'supplied'].includes(record.origin));
 require(record.scope !== 'supplied-samples' || record.origin === 'supplied');
 require(Object.hasOwn(MEASUREMENT_UNITS, record.quantity) && record.unit === MEASUREMENT_UNITS[record.quantity]);
 require(uint(record.interval_start) && uint(record.interval_end) && record.interval_start <= record.interval_end);
 require(['available', 'unavailable'].includes(record.status));
 if (record.status === 'available') require(uint(record.value) && !Object.hasOwn(record, 'reason'));
 else require(lowerToken(record.reason) && !Object.hasOwn(record, 'value'));
 return {
  measurement: record.measurement, scope: record.scope, origin: record.origin, quantity: record.quantity, unit: record.unit,
  clock_domain: record.clock_domain, epoch: record.epoch, interval_start: record.interval_start, interval_end: record.interval_end,
  status: record.status, ...(record.status === 'available' ? { value: record.value } : { reason: record.reason }),
 };
}

const RECORD_ROWS = {
 'draft.oaif.observation/1': observationRow,
 'draft.oaif.observation-envelope/1': envelopeRow,
 'draft.oaif.resource-measurement/1': measurementRow,
};

// A vector document is {contract, revision, status, vectors:[{id, record, expected}]}.
// The declared contract decides the row projection; a document that names a
// contract this layer does not project is refused rather than passed through.
// A negative vector (expected:false) intentionally violates the profile, so its
// record is recorded by declared shape only and never validated as a record.
function recordVectorRows(document) {
 require(plain(document) && document.status === 'REVIEW_ONLY' && Array.isArray(document.vectors));
 const project = RECORD_ROWS[document.contract];
 require(typeof document.revision === 'string' && /^1\.0\.0$/.test(document.revision) && typeof project === 'function');
 require(document.vectors.length <= MAX_ROWS);
 const rows = [];
 for (const vector of document.vectors) {
  shape(vector, ['id', 'record', 'expected']);
  require(identifier(vector.id) && typeof vector.expected === 'boolean');
  if (!vector.expected) {
   const record = vector.record;
   const keys = plain(record) ? Object.keys(record) : [];
   require(keys.length <= 32 && keys.every(key => typeof key === 'string' && key.length <= 64));
   rows.push({
    id: vector.id, expected: false,
    record_kind: record === null ? 'null' : Array.isArray(record) ? 'array' : typeof record,
    record_keys: [...keys].sort(),
   });
   continue;
  }
  rows.push({ id: vector.id, expected: true, record: project(vector.record) });
 }
 return rows;
}

// The JSON review profile is consumed as declared surface only: identifier,
// title, closedness and declared sizes. No schema is evaluated or admitted.
function schemaProfileRows(document) {
 require(plain(document) && document.type === 'object' && document.additionalProperties === false);
 require(typeof document.$id === 'string' && document.$id.length <= 128 && document.$id.startsWith('urn:oaif:'));
 require(typeof document.title === 'string' && document.title.length <= 200);
 require(Array.isArray(document.required) && document.required.every(item => typeof item === 'string') && plain(document.properties));
 return [{
  identifier: document.$id, title: document.title, closed: true,
  required_count: document.required.length, property_count: Object.keys(document.properties).length,
  conditional_count: Array.isArray(document.allOf) ? document.allOf.length : 0,
 }];
}

function interfaceEntryRows(document) {
 require(plain(document) && document.schema === 'oaif.draft-interface-registry/1' && document.status === 'REVIEW_ONLY' && document.normative_admission === false);
 require(Array.isArray(document.entries) && document.entries.length > 0 && document.entries.length <= 512);
 const seen = new Set();
 return document.entries.map(entry => {
  shape(entry, ['id', 'revision', 'kind', 'status', 'specification', 'vectors', 'rights_clearance', 'review_checks'], ['schema', 'vector_section', 'idl']);
  require(contractId(entry.id) && !seen.has(entry.id));
  seen.add(entry.id);
  require(entry.status === 'DRAFT' && upperToken(entry.rights_clearance) && lowerToken(entry.kind));
  require(typeof entry.revision === 'string' && /^\d+\.\d+\.\d+$/.test(entry.revision));
  for (const field of ['specification', 'vectors', 'schema', 'vector_section', 'idl']) {
   if (Object.hasOwn(entry, field)) require(artifactPath(entry[field]));
  }
  require(Array.isArray(entry.review_checks) && entry.review_checks.length <= 32 && entry.review_checks.every(lowerToken));
  return {
   id: entry.id, revision: entry.revision, kind: entry.kind, status: entry.status,
   specification: entry.specification, vectors: entry.vectors,
   schema: Object.hasOwn(entry, 'schema') ? entry.schema : null,
   idl: Object.hasOwn(entry, 'idl') ? entry.idl : null,
   vector_section: Object.hasOwn(entry, 'vector_section') ? entry.vector_section : null,
   rights_clearance: entry.rights_clearance, review_checks: [...entry.review_checks],
  };
 });
}

function serviceTraceRows(document) {
 require(plain(document) && document.contract === 'draft.oaif.governed-service/1' && document.revision === '1.0.0' && document.status === 'REVIEW_ONLY');
 require(Array.isArray(document.vectors) && document.vectors.length <= 64);
 return document.vectors.map(vector => {
  shape(vector, ['id', 'descriptors', 'steps', 'events']);
  require(identifier(vector.id) && Array.isArray(vector.descriptors) && vector.descriptors.length <= 64);
  require(Array.isArray(vector.steps) && vector.steps.length <= 512 && uint(vector.events));
  const declared = new Set();
  for (const descriptor of vector.descriptors) {
   shape(descriptor, ['id', 'dependencies', 'deadline_ms']);
   require(identifier(descriptor.id) && !declared.has(descriptor.id) && uint(descriptor.deadline_ms));
   declared.add(descriptor.id);
   require(Array.isArray(descriptor.dependencies) && descriptor.dependencies.length <= 64 && descriptor.dependencies.every(id => identifier(id)));
  }
  const outcomes = new Set();
  for (const step of vector.steps) {
   shape(step, ['input', 'expected', 'states']);
   require(Array.isArray(step.input) && step.input.length <= 32 && upperToken(step.expected));
   require(plain(step.states) && Object.keys(step.states).length <= 64);
   outcomes.add(step.expected);
  }
  return {
   id: vector.id, descriptor_count: vector.descriptors.length,
   dependency_edges: vector.descriptors.reduce((total, descriptor) => total + descriptor.dependencies.length, 0),
   step_count: vector.steps.length, event_count: vector.events.length,
   expected_outcomes: [...outcomes].sort(),
  };
 });
}

// The stateful vector document carries four contract sections; only the
// service-lifecycle section is projected here. The other sections are named by
// section_identities and are deliberately not consumed.
function statefulServiceRows(document) {
 require(plain(document) && document.status === 'REVIEW_ONLY' && plain(document.section_identities));
 const identity = document.section_identities.service;
 require(plain(identity) && identity.contract === 'draft.oaif.service-lifecycle/1' && identity.revision === '1.0.0');
 require(Array.isArray(document.service) && document.service.length <= 64);
 return document.service.map(section => {
  shape(section, ['id', 'dependencies', 'steps']);
  require(identifier(section.id) && plain(section.dependencies) && Object.keys(section.dependencies).length <= 64);
  require(Array.isArray(section.steps) && section.steps.length <= 512);
  const declared = Object.keys(section.dependencies);
  for (const id of declared) {
   require(identifier(id) && Array.isArray(section.dependencies[id]) && section.dependencies[id].length <= 64);
   require(section.dependencies[id].every(dependency => declared.includes(dependency)));
  }
  const outcomes = new Set();
  for (const step of section.steps) {
   shape(step, ['input', 'expected', 'states']);
   require(Array.isArray(step.input) && step.input.length <= 32 && upperToken(step.expected) && plain(step.states));
   outcomes.add(step.expected);
  }
  return {
   id: section.id, declared_services: declared.length,
   dependency_edges: declared.reduce((total, id) => total + section.dependencies[id].length, 0),
   step_count: section.steps.length, expected_outcomes: [...outcomes].sort(),
  };
 });
}

// Configuration semantics available in DRAFT: the diagnostic-correlation
// record binds an observation to exact build and configuration identity
// digests. No dedicated OAIF configuration contract exists yet.
function correlationRecordRows(document) {
 require(plain(document) && document.contract === 'draft.oaif.diagnostic-correlation/1' && document.revision === '1.0.0' && document.status === 'REVIEW_ONLY');
 require(Array.isArray(document.vectors) && document.vectors.length <= 64);
 const rows = [];
 for (const vector of document.vectors) {
  shape(vector, ['id', 'allocation', 'records', 'expected']);
  require(identifier(vector.id) && plain(vector.allocation) && Array.isArray(vector.records) && vector.records.length <= MAX_ROWS);
  const allocated = new Map();
  for (const [correlation, producers] of Object.entries(vector.allocation)) {
   require(identifier(correlation) && Array.isArray(producers) && producers.length > 0 && producers.length <= 64);
   require(producers.every(identifier) && new Set(producers).size === producers.length);
   allocated.set(correlation, producers);
  }
  require(Array.isArray(vector.expected) && vector.expected.length === 2);
  require(['OK', 'INCOMPATIBLE', 'INVALID'].includes(vector.expected[0]) && (vector.expected[1] === null || typeof vector.expected[1] === 'object'));
  const seen = new Set();
  // Only an accepted (OK) collection is validated record by record. A refused
  // collection intentionally carries malformed, duplicate or unexpected
  // records, so it is projected as a bounded summary instead.
  if (vector.expected[0] !== 'OK') {
   require(vector.records.length <= MAX_ROWS && vector.records.every(record => plain(record)));
   rows.push({
    id: vector.id, expected_result: vector.expected[0], allocation_groups: allocated.size,
    record_count: vector.records.length,
    allocated_producers: [...allocated.entries()].map(([correlation, producers]) => ({ correlation, producers: [...producers] })),
    records: [],
   });
   continue;
  }
  const records = vector.records.map(record => {
   shape(record, CORRELATION_REQUIRED);
   require(record.contract === 'draft.oaif.diagnostic-correlation/1' && record.revision === '1.0.0');
   require(identifier(record.correlation) && identifier(record.producer) && identifier(record.epoch) && identifier(record.clock_domain));
   require(uint(record.timestamp_ms) && ['valid', 'degraded', 'unknown', 'unavailable'].includes(record.quality));
   require(hex(record.build_sha256, 32) && hex(record.configuration_sha256, 32));
   const key = record.correlation + '\u0000' + record.producer;
   require(!seen.has(key));
   seen.add(key);
   return {
    correlation: record.correlation, producer: record.producer, epoch: record.epoch, clock_domain: record.clock_domain,
    timestamp_ms: record.timestamp_ms, quality: record.quality,
    build_sha256: record.build_sha256, configuration_sha256: record.configuration_sha256,
   };
  });
  rows.push({
   id: vector.id, expected_result: vector.expected[0], allocation_groups: allocated.size,
   record_count: records.length,
   allocated_producers: [...allocated.entries()].map(([correlation, producers]) => ({ correlation, producers: [...producers] })),
   records,
  });
 }
 return rows;
}

// Interoperability evidence in DRAFT is an open review matrix: every row is a
// proposed mapping with every disposition NOT_QUALIFIED and no independent
// evidence. The experimental candidate record is projected beside it.
function compatibilityRowRows(document) {
 require(plain(document) && document.schema === 'oaif.compatibility-matrix-review/1' && document.status === 'REVIEW_ONLY');
 require(Array.isArray(document.dimensions) && document.dimensions.length > 0 && document.dimensions.length <= 32 && document.dimensions.every(lowerToken));
 require(typeof document.note === 'string' && document.note.length <= 512);
 require(Array.isArray(document.rows) && document.rows.length <= 512);
 return document.rows.map(row => {
  shape(row, ['source', 'target', 'reason', 'dispositions']);
  for (const side of [row.source, row.target]) {
   require(plain(side) && contractId(side.id) && typeof side.revision === 'string' && /^\d+\.\d+\.\d+$/.test(side.revision));
  }
  require(typeof row.reason === 'string' && row.reason.length <= 512 && plain(row.dispositions));
  require(Object.keys(row.dispositions).length === document.dimensions.length);
  for (const dimension of document.dimensions) require(upperToken(row.dispositions[dimension]));
  return {
   source: row.source.id, source_revision: row.source.revision, target: row.target.id, target_revision: row.target.revision,
   reason: row.reason, dispositions: Object.fromEntries(document.dimensions.map(dimension => [dimension, row.dispositions[dimension]])),
  };
 });
}

function candidateRecordRows(document) {
 require(plain(document) && document.schema === 'oaif.review-candidate/1' && document.status === 'REVIEW_CANDIDATE' && document.normative_admission === false);
 require(typeof document.version === 'string' && document.version.length <= 64 && repositoryRef(document.authority));
 require(typeof document.scope === 'string' && document.scope.length <= 512);
 require(Array.isArray(document.contracts) && document.contracts.length > 0 && document.contracts.length <= 64);
 return document.contracts.map(contract => {
  shape(contract, ['id', 'path', 'license', 'bytes', 'git_blob', 'sha256', 'source', 'consumer_reference']);
  require(contractId(contract.id) && artifactPath(contract.path) && uint(contract.bytes) && contract.bytes <= MAX_ARTIFACT_BYTES);
  require(/^[A-Za-z0-9][A-Za-z0-9. +-]{0,31}$/.test(contract.license));
  require(hex(contract.git_blob, 20) && hex(contract.sha256, 32));
  for (const reference of [contract.source, contract.consumer_reference]) {
   require(plain(reference) && repositoryRef(reference.repository) && hex(reference.commit, 20) && artifactPath(reference.path));
  }
  return {
   id: contract.id, path: contract.path, license: contract.license, bytes: contract.bytes,
   git_blob: contract.git_blob, sha256: contract.sha256,
   source_repository: contract.source.repository, source_commit: contract.source.commit, source_path: contract.source.path,
   consumer_repository: contract.consumer_reference.repository, consumer_commit: contract.consumer_reference.commit,
   consumer_path: contract.consumer_reference.path,
  };
 });
}

const PROJECTIONS = {
 'record-vectors': recordVectorRows,
 'schema-profile': schemaProfileRows,
 'interface-entries': interfaceEntryRows,
 'service-traces': serviceTraceRows,
 'stateful-service-section': statefulServiceRows,
 'correlation-records': correlationRecordRows,
 'compatibility-rows': compatibilityRowRows,
 'candidate-records': candidateRecordRows,
};

// The six plan section 7.3 consumption areas over the OAIF draft surface that
// exists today. Each note states what the area does and does not establish.
export const CONSUMPTION_AREAS = Object.freeze([
 {
  area: 'engineering-observations',
  note: 'Read-only observation and typed observation envelope fragments plus their declared JSON profiles. Fragments are not complete records and no semantic equivalence is established.',
  artifacts: Object.freeze([
   { path: 'test-vectors/draft-observation-v1.json', projection: 'record-vectors' },
   { path: 'test-vectors/draft-observation-envelope-v1.json', projection: 'record-vectors' },
   { path: 'schemas/draft-observation-v1.json', projection: 'schema-profile' },
   { path: 'schemas/draft-observation-envelope-v1.json', projection: 'schema-profile' },
  ]),
 },
 {
  area: 'interface-inspection',
  note: 'The draft interface registry as declared: identifiers, revisions, kinds, specification and vector paths, review checks and recorded rights clearance. Specification prose is named but not consumed.',
  artifacts: Object.freeze([{ path: 'registry/draft-interfaces.json', projection: 'interface-entries' }]),
 },
 {
  area: 'service-representation',
  note: 'Governed service traces and the service-lifecycle section of the stateful vectors. The clock, sequence and compatibility sections of that document are not consumed here.',
  artifacts: Object.freeze([
   { path: 'test-vectors/draft-governed-service-v1.json', projection: 'service-traces' },
   { path: 'test-vectors/draft-stateful-v1.json', projection: 'stateful-service-section' },
  ]),
 },
 {
  area: 'configuration-semantics',
  note: 'Build and configuration identity digests carried by draft.oaif.diagnostic-correlation/1 records. OAIF has no dedicated configuration contract in DRAFT, so this area is partial by construction.',
  artifacts: Object.freeze([{ path: 'test-vectors/draft-diagnostic-correlation-v1.json', projection: 'correlation-records' }]),
 },
 {
  area: 'virtual-execution-metadata',
  note: 'Host and supplied-sample resource measurement metadata: scope, origin, quantity, unit and interval in the declared clock domain. Host scopes are declarations, not physical measurement, and no host qualification is claimed.',
  artifacts: Object.freeze([{ path: 'test-vectors/draft-resource-measurement-v1.json', projection: 'record-vectors' }]),
 },
 {
  area: 'interoperability-evidence',
  note: 'The open review compatibility matrix and the MIT experimental candidate 0.1.0-candidate.1. Every matrix disposition is NOT_QUALIFIED and the candidate carries no independent or production acceptance.',
  artifacts: Object.freeze([
   { path: 'metamodel/compatibility-review-01/matrix.json', projection: 'compatibility-rows' },
   { path: 'candidates/0.1.0-candidate.1/manifest.json', projection: 'candidate-records' },
  ]),
 },
].map(area => Object.freeze({ ...area, artifacts: Object.freeze(area.artifacts.map(artifact => Object.freeze({ ...artifact, layout: candidateArtifactLayout(artifact.path) }))) })));

async function digestOf(bytes) {
 if (!globalThis.crypto?.subtle) return null;
 const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
 return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Build a read-only consumer over an injected artifact reader.
 *
 * `read` receives a repository-relative OAIF artifact path and returns
 * `{status:'available', text}` or `{status:'unavailable', reason}`. It is
 * never given authority to write, and this module never opens a file itself.
 *
 * `pin` is an optional candidate pin mapping (see CANDIDATE_PIN_DOCUMENT). With
 * `requirePinned` an artifact whose bytes no pin row certifies is reported as
 * `unresolved` instead of `consumed`, so an ambient sibling checkout stays a
 * cache and can never read as verified coverage.
 */
export function createOaifConsumer({ read, pin = null, requirePinned = false } = {}) {
 if (typeof read !== 'function') throw new TypeError('a read-only artifact reader is required');
 return Object.freeze({
  schema: CONSUMPTION_SCHEMA,
  plan: CONSUMPTION_AREAS,
  async consume() {
   const resolution = resolveCandidatePin(pin);
   const areas = [];
   for (const area of CONSUMPTION_AREAS) {
    const artifacts = [];
    for (const spec of area.artifacts) {
     let result;
     try {
      result = await read(spec.path);
     } catch (error) {
      result = { status: 'unavailable', reason: 'reader refused ' + spec.path + ': ' + (error instanceof Error ? error.message : 'unknown error') };
     }
     const layout = candidateArtifactLayout(spec.path);
     const skip = reason => artifacts.push({ path: spec.path, projection: spec.projection, layout, status: 'skipped', reason });
     const reject = reason => artifacts.push({ path: spec.path, projection: spec.projection, layout, status: 'refused', reason, resolution: pinned });
     if (!plain(result) || result.status !== 'available') {
      skip(plain(result) && typeof result.reason === 'string' && result.reason.length <= 512 ? result.reason : 'reader returned no reason');
      continue;
     }
     if (typeof result.text !== 'string') { skip('reader returned no artifact text'); continue; }
     const bytes = new TextEncoder().encode(result.text);
     if (bytes.byteLength === 0 || bytes.byteLength > MAX_ARTIFACT_BYTES) {
      skip('artifact is outside the ' + MAX_ARTIFACT_BYTES + ' byte read bound');
      continue;
     }
     const digest = await digestOf(bytes);
     const pinned = resolveArtifactPin(resolution, spec.path, digest);
     if (requirePinned && !pinned.verified) {
      artifacts.push({
       path: spec.path, projection: spec.projection, layout, status: UNRESOLVED_ARTIFACT_STATUS,
       reason: 'pinned resolution required: ' + pinned.status, resolution: pinned,
      });
      continue;
     }
     let document;
     try {
      document = JSON.parse(result.text);
     } catch {
      reject('artifact is not JSON');
      continue;
     }
     let rows;
     try {
      rows = PROJECTIONS[spec.projection](document);
     } catch (error) {
      reject(error instanceof Error ? error.message : 'projection refused the artifact');
      continue;
     }
     artifacts.push({
      path: spec.path, projection: spec.projection, layout, status: 'consumed',
      digest, resolution: pinned, row_count: rows.length,
      truncated: rows.length > MAX_ROWS, rows: rows.slice(0, MAX_ROWS),
     });
    }
    const consumed = artifacts.filter(artifact => artifact.status === 'consumed').length;
    const unresolved = artifacts.filter(artifact => artifact.status === UNRESOLVED_ARTIFACT_STATUS).length;
    areas.push(Object.freeze({
     area: area.area, note: area.note,
     status: unresolved > 0 ? UNRESOLVED_ARTIFACT_STATUS : consumed > 0 ? 'consumed' : 'skipped',
     reason: unresolved > 0
      ? [...new Set(artifacts.filter(artifact => artifact.status === UNRESOLVED_ARTIFACT_STATUS).map(artifact => artifact.reason))].join(' | ')
      : consumed > 0 ? null : [...new Set(artifacts.map(artifact => artifact.reason))].join(' | '),
     artifacts: Object.freeze(artifacts),
    }));
   }
   const artifacts = areas.flatMap(area => area.artifacts);
   const retired = artifacts.filter(artifact => artifact.layout === LAYOUT_RETIRED);
   return Object.freeze({
    schema: CONSUMPTION_SCHEMA,
    scope: 'READ_ONLY_CONSUMPTION',
    source_authority: SOURCE_AUTHORITY,
    contract_approval: CONTRACT_APPROVAL,
    normative_admission: false,
    acceptance: 'NOT RUN',
    semantic_equivalence: 'NOT ESTABLISHED',
    physical_qualification: 'NOT RUN',
    independent_verification: 'NOT RUN',
    /* A skip is not coverage: at the pinned candidate none of the retired-layout artifacts
       exist, so this surface is blocked pending an owner-admitted 2.0.0 re-plan. */
    candidate_reference: Object.freeze({
     document: CANDIDATE_REFERENCE_DOCUMENT,
     candidate_commit: PINNED_CANDIDATE_COMMIT,
     candidate_version: PINNED_CANDIDATE_VERSION,
     candidate_status: CANDIDATE_STATUS,
     consumer_cutover: CONSUMER_CUTOVER,
     normative_admission: 'NOT_APPROVED',
    }),
    /* The pin this run resolved against, or the named state that says it could not.
       `UNRESOLVED_PIN_ABSENT` is the expected state on pre-main: the candidate pin
       document ships with the unmerged candidate engine work. */
    candidate_pin: Object.freeze({
     document: CANDIDATE_PIN_DOCUMENT,
     resolution_schema: PIN_RESOLUTION_SCHEMA,
     state: resolution.state,
     available: resolution.available,
     reason: resolution.reason,
     commit: resolution.commit,
     candidate_version: resolution.candidate_version,
     pin_row_count: resolution.file_count,
     pinned_resolution_required: requirePinned === true,
    }),
    candidate_layout: Object.freeze({
     disposition: retired.length ? RETIRED_LAYOUT_DISPOSITION : OPEN_LAYOUT_DISPOSITION,
     retired_artifacts: retired.length,
     planned_artifacts: artifacts.length,
     upstream_remeasure: 'NOT_RUN',
     re_plan_approval: 'OWNER_DECISION_REQUIRED',
    }),
    areas,
    totals: Object.freeze({
     areas: areas.length,
     areas_consumed: areas.filter(area => area.status === 'consumed').length,
     areas_skipped: areas.filter(area => area.status === 'skipped').length,
     areas_unresolved: areas.filter(area => area.status === UNRESOLVED_ARTIFACT_STATUS).length,
     artifacts: artifacts.length,
     artifacts_consumed: artifacts.filter(artifact => artifact.status === 'consumed').length,
     artifacts_skipped: artifacts.filter(artifact => artifact.status === 'skipped').length,
     artifacts_refused: artifacts.filter(artifact => artifact.status === 'refused').length,
     artifacts_unresolved: artifacts.filter(artifact => artifact.status === UNRESOLVED_ARTIFACT_STATUS).length,
     artifacts_pinned_verified: artifacts.filter(artifact => artifact.resolution?.verified === true).length,
     rows: artifacts.reduce((total, artifact) => total + (artifact.row_count ?? 0), 0),
    }),
   });
  },
 });
}
// The normative declaration path is distinct from historic 2.0 review records.
export {openOaifContract,releaseAuthority,OAIF_FORMAT} from './oaif4-contract.mjs';
