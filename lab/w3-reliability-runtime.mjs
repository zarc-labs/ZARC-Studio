// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STU-REL (mission §47): crash-consistent journaling, bounded retention,
   degradation visibility and cancellation for long-running studio sessions.
   Pure in-memory models: no storage authority, no host processes. Recovery is
   real replay-with-truncation over checksummed records, tested against
   injected corruption; every failure path stays visible and diagnosable
   instead of being silently swallowed. */

export const RELIABILITY_LIMITS = Object.freeze({
 maxJournalRecords: 4096,
 maxRetention: 32,
 maxSubsystems: 32,
 maxReasonLength: 200,
 JOURNAL_VERSION: 1,
});

const fail = message => { throw new Error('Reliability runtime: ' + message); };
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const reason = value => {
 if (typeof value !== 'string' || !value.trim().length || value.length > RELIABILITY_LIMITS.maxReasonLength || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) fail('invalid or sensitive reason');
 return value;
};

/* Deterministic FNV-1a over the canonical JSON of a record payload. A
   consistency checksum for injected-corruption tests, not a cryptographic
   claim: the report says so. */
export function recordChecksum(payload) {
 const text = JSON.stringify(payload);
 let hash = 0x811c9dc5;
 for (let index = 0; index < text.length; index++) {
  hash ^= text.charCodeAt(index);
  hash = Math.imul(hash, 0x01000193) >>> 0;
 }
 return hash.toString(16).padStart(8, '0');
}

/* Append-only journal with per-record checksums and an explicit supported
   version. Replay walks the recorded prefix and stops at the first record it
   cannot trust: the state before that record is returned together with a
   diagnostic naming the truncation point, so an interrupted save or a torn
   write degrades to the last consistent state, visibly. */
export function createJournal({ limit = 256, version = RELIABILITY_LIMITS.JOURNAL_VERSION } = {}) {
 if (!Number.isSafeInteger(limit) || limit < 1 || limit > RELIABILITY_LIMITS.maxJournalRecords) fail('invalid journal limit');
 if (version !== RELIABILITY_LIMITS.JOURNAL_VERSION) fail('unsupported journal version');
 const records = [];
 let stopped = false, sequence = 0;
 function append(operation) {
  if (stopped) fail('journal is stopped; no further writes');
  if (records.length >= limit) fail('journal record budget exhausted');
  if (!plain(operation) || !Object.keys(operation).length || Object.keys(operation).length > 16) fail('invalid operation payload');
  if (JSON.stringify(operation).length > 100000) fail('operation payload exceeds bound');
  const record = Object.freeze({ sequence: ++sequence, version, operation, checksum: recordChecksum({ sequence, version, operation }) });
  records.push(record);
  return record;
 }
 function stop(cause) { stopped = true; return { stopped: true, cause: reason(cause ?? 'manual stop') }; }
 function snapshot() { return { records: records.map(record => ({ ...record })), stopped, sequence }; }
 return Object.freeze({ append, stop, snapshot });
}

/* Replay a recorded journal prefix. Returns the reduced state plus honest
   diagnostics: where truncation happened and why. Unsupported versions and
   broken checksums are refused loudly, never skipped silently. */
export function replayJournal(snapshot, { supportedVersions = [RELIABILITY_LIMITS.JOURNAL_VERSION], reduce = (state, operation) => ({ ...state, ...operation }) } = {}) {
 if (!plain(snapshot) || !Array.isArray(snapshot.records)) fail('invalid journal snapshot');
 if (typeof reduce !== 'function') fail('invalid reducer');
 let state = {};
 const diagnostics = [];
 let replayed = 0;
 for (const record of snapshot.records) {
  const diagnose = (kind, detail) => { diagnostics.push(Object.freeze({ kind, sequence: record?.sequence ?? null, detail })); };
  if (!plain(record) || !Number.isSafeInteger(record.sequence)) { diagnose('MALFORMED_RECORD', 'record is not a well-formed journal entry'); break; }
  if (!supportedVersions.includes(record.version)) { diagnose('UNSUPPORTED_VERSION', `journal version ${record.version} is not supported`); break; }
  const expected = recordChecksum({ sequence: record.sequence, version: record.version, operation: record.operation });
  if (record.checksum !== expected) { diagnose('CHECKSUM_MISMATCH', `record ${record.sequence} failed its consistency checksum`); break; }
  try {
   state = reduce(state, record.operation);
  } catch (error) {
   diagnose('REDUCER_FAILURE', String(error?.message ?? error).slice(0, RELIABILITY_LIMITS.maxReasonLength));
   break;
  }
  replayed++;
 }
 return Object.freeze({ state, replayed, truncated: replayed < snapshot.records.length, diagnostics: Object.freeze(diagnostics) });
}

/* Bounded snapshot retention: keep the newest N revisions, evict the oldest
   and report what was evicted. Retention never grows without bound. */
export function createRetentionWindow({ capacity = 8 } = {}) {
 if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > RELIABILITY_LIMITS.maxRetention) fail('invalid retention capacity');
 const retained = [];
 let revision = 0;
 function capture(value) {
  if (!plain(value)) fail('invalid snapshot');
  revision++;
  retained.push({ revision, value });
  const evicted = retained.length > capacity ? retained.splice(0, retained.length - capacity) : [];
  return { revision, evicted: evicted.map(entry => entry.revision) };
 }
 return Object.freeze({
  capture,
  latest: () => retained.length ? { ...retained.at(-1) } : null,
  snapshot: () => retained.map(entry => ({ ...entry })),
 });
}

/* Degradation monitor: subsystems report healthy/degraded/failed with a
   visible reason; the aggregate is derived, never optimistic. A failed
   subsystem keeps the session FAILED and names the cause. */
export function createDegradationMonitor() {
 const statuses = new Map();
 const STATUSES = ['healthy', 'degraded', 'failed'];
 function report(subsystem, status, detail = null) {
  if (typeof subsystem !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(subsystem)) fail('invalid subsystem');
  if (!STATUSES.includes(status)) fail('invalid status');
  if (statuses.size >= RELIABILITY_LIMITS.maxSubsystems && !statuses.has(subsystem)) fail('subsystem budget exhausted');
  statuses.set(subsystem, { status, detail: detail === null ? null : reason(detail) });
 }
 function aggregate() {
  const entries = [...statuses.entries()].map(([subsystem, entry]) => ({ subsystem, ...entry }));
  const failed = entries.filter(entry => entry.status === 'failed');
  const degraded = entries.filter(entry => entry.status === 'degraded');
  return {
   overall: failed.length ? 'FAILED' : degraded.length ? 'DEGRADED' : entries.length ? 'OK' : 'NO_REPORTS',
   entries,
   guidance: failed.length ? 'failed subsystems must be surfaced to the operator before continuing' : degraded.length ? 'degraded operation is permitted with a visible notice' : null,
  };
 }
 return Object.freeze({ report, aggregate });
}

/* Cancellation token: cooperative cancellation with a visible reason. A
   cancelled token refuses further work instead of half-finishing it. */
export function createCancellationToken() {
 let cancelled = false, cancellation = null;
 function cancel(why) {
  if (cancelled) return cancellation;
  cancelled = true;
  cancellation = Object.freeze({ reason: reason(why ?? 'cancelled') });
  return cancellation;
 }
 function throwIfCancelled() {
  if (cancelled) throw new Error('Operation cancelled: ' + cancellation.reason);
 }
 return Object.freeze({ cancel, throwIfCancelled, cancelled: () => cancelled });
}

/* Corrupted-project and version gating for imported envelopes. Digest mismatch
   is corruption; an unsupported version is refused explicitly. Both are
   fail-closed with diagnosable messages. */
export function validateEnvelope(envelope, { supportedVersions = [RELIABILITY_LIMITS.JOURNAL_VERSION] } = {}) {
 if (!plain(envelope) || !['schema', 'version', 'payload', 'digest'].every(field => Object.hasOwn(envelope, field)) || Object.keys(envelope).length !== 4) fail('invalid envelope');
 if (typeof envelope.schema !== 'string' || !/^zarc\.[a-z-]+\/1$/.test(envelope.schema)) fail('unsupported or malformed envelope schema');
 if (!supportedVersions.includes(envelope.version)) fail(`unsupported envelope version ${String(envelope.version)}`);
 const digest = recordChecksum(envelope.payload);
 if (digest !== envelope.digest) fail('corrupted project envelope: payload digest mismatch');
 return { schema: envelope.schema, version: envelope.version, payload: envelope.payload, digest };
}

export function sealEnvelope(payload, version = RELIABILITY_LIMITS.JOURNAL_VERSION, schema = 'zarc.studio-envelope/1') {
 return Object.freeze({ schema, version, payload, digest: recordChecksum(payload) });
}