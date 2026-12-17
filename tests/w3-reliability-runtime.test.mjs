/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createJournal, replayJournal, createRetentionWindow, createDegradationMonitor, createCancellationToken, validateEnvelope, sealEnvelope, recordChecksum, RELIABILITY_LIMITS } from '../lab/w3-reliability-runtime.mjs';

const merge = (state, operation) => ({ ...state, ...operation });

test('journal replay reduces the full prefix of a healthy journal', () => {
 const journal = createJournal();
 journal.append({ speed: 1 });
 journal.append({ speed: 2, gear: 'D' });
 const result = replayJournal(journal.snapshot(), { reduce: merge });
 assert.equal(result.replayed, 2);
 assert.equal(result.truncated, false);
 assert.deepEqual(result.state, { speed: 2, gear: 'D' });
 assert.deepEqual(result.diagnostics, []);
});

test('interrupted save recovers to the last consistent record with a visible diagnostic', () => {
 const journal = createJournal();
 journal.append({ revision: 1 });
 journal.append({ revision: 2 });
 const snapshot = journal.snapshot();
 // Torn write: the final record's payload no longer matches its checksum.
 const torn = { ...snapshot, records: snapshot.records.map((record, index) => index === 1 ? { ...record, operation: { revision: 99 } } : record) };
 const result = replayJournal(torn, { reduce: merge });
 assert.equal(result.replayed, 1);
 assert.equal(result.truncated, true);
 assert.equal(result.state.revision, 1);
 assert.equal(result.diagnostics.length, 1);
 assert.equal(result.diagnostics[0].kind, 'CHECKSUM_MISMATCH');
 assert.equal(result.diagnostics[0].sequence, 2);
});

test('unsupported journal versions are refused loudly', () => {
 const journal = createJournal();
 journal.append({ ok: true });
 const snapshot = journal.snapshot();
 const future = { ...snapshot, records: snapshot.records.map(record => ({ ...record, version: record.version + 1 })) };
 const result = replayJournal(future, { reduce: merge, supportedVersions: [RELIABILITY_LIMITS.JOURNAL_VERSION] });
 assert.equal(result.replayed, 0);
 assert.equal(result.diagnostics[0].kind, 'UNSUPPORTED_VERSION');
 assert.throws(() => createJournal({ version: 7 }), /unsupported journal version/);
});

test('journal refuses invalid payloads and writes after stop', () => {
 const journal = createJournal({ limit: 2 });
 assert.throws(() => journal.append(null), /invalid operation/);
 assert.throws(() => journal.append({}), /invalid operation/);
 journal.append({ a: 1 });
 journal.append({ b: 2 });
 assert.throws(() => journal.append({ c: 3 }), /budget exhausted/);
 const stopped = journal.stop('shutdown requested');
 assert.equal(stopped.cause, 'shutdown requested');
 assert.throws(() => journal.append({ d: 4 }), /stopped/);
});

test('reducer failures truncate the replay with a diagnostic, never silently', () => {
 const journal = createJournal();
 journal.append({ value: 1 });
 journal.append({ value: 'poison' });
 const result = replayJournal(journal.snapshot(), { reduce: (state, operation) => { if (typeof operation.value !== 'number') throw Error('non-numeric value'); return merge(state, operation); } });
 assert.equal(result.replayed, 1);
 assert.equal(result.diagnostics[0].kind, 'REDUCER_FAILURE');
 assert.match(result.diagnostics[0].detail, /non-numeric/);
});

test('retention window keeps the newest revisions and reports evictions', () => {
 const window = createRetentionWindow({ capacity: 2 });
 assert.deepEqual(window.capture({ revisionData: 'a' }), { revision: 1, evicted: [] });
 window.capture({ revisionData: 'b' });
 assert.deepEqual(window.capture({ revisionData: 'c' }), { revision: 3, evicted: [1] });
 assert.equal(window.latest().value.revisionData, 'c');
 assert.equal(window.snapshot().length, 2);
 assert.throws(() => createRetentionWindow({ capacity: 0 }), /invalid retention capacity/);
 assert.throws(() => window.capture('not-plain'), /invalid snapshot/);
});

test('degradation monitor aggregates honestly and names causes', () => {
 const monitor = createDegradationMonitor();
 assert.equal(monitor.aggregate().overall, 'NO_REPORTS');
 monitor.report('renderer', 'degraded', 'quality reduced');
 assert.equal(monitor.aggregate().overall, 'DEGRADED');
 monitor.report('simulation', 'failed', 'adapter crashed');
 const aggregate = monitor.aggregate();
 assert.equal(aggregate.overall, 'FAILED');
 assert.match(aggregate.guidance, /surfaced to the operator/);
 assert.equal(aggregate.entries.find(entry => entry.subsystem === 'simulation').detail, 'adapter crashed');
 assert.throws(() => monitor.report('Renderer', 'healthy'), /invalid subsystem/);
 assert.throws(() => monitor.report('x', 'meh'), /invalid status/);
 assert.throws(() => monitor.report('x', 'failed', 'bad\u0000reason'), /invalid or sensitive reason/);
});

test('cancellation token refuses further work with a visible reason', () => {
 const token = createCancellationToken();
 assert.equal(token.cancelled(), false);
 token.throwIfCancelled();
 const cancellation = token.cancel('operator stopped the run');
 assert.equal(token.cancelled(), true);
 assert.equal(cancellation.reason, 'operator stopped the run');
 assert.throws(() => token.throwIfCancelled(), /cancelled: operator stopped the run/);
 assert.equal(token.cancel('again'), cancellation);
});

test('envelope validation detects corruption and unsupported versions fail-closed', () => {
 const sealed = sealEnvelope({ document: 'hello' });
 const validated = validateEnvelope(sealed);
 assert.equal(validated.digest, recordChecksum({ document: 'hello' }));
 const corrupted = { ...sealed, payload: { document: 'tampered' } };
 assert.throws(() => validateEnvelope(corrupted), /corrupted project envelope/);
 assert.throws(() => validateEnvelope({ ...sealed, version: 99 }), /unsupported envelope version 99/);
 assert.throws(() => validateEnvelope({ schema: 'not-valid', version: 1, payload: {}, digest: 'x' }), /unsupported or malformed/);
 assert.throws(() => validateEnvelope({ version: 1, payload: {}, digest: 'x' }), /invalid envelope/);
});