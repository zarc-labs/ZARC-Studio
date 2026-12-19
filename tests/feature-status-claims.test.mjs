// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Feature-status claim reconciliation gate.
//
// WHY THIS EXISTS. docs/feature-status.md publishes a numeric claim about the registers:
// "9 of 71 requirements carry internal evidence (requirements/trace.json: 6 INTERNAL TEST,
// 3 INTERNAL REVIEW; 62 NOT RUN); none accepted". The file has no generator. A register move
// strands that sentence silently, because nothing forces it to move with the registers:
// tools/register.py:194-199 proves each evidence record's pinned file digests still match the
// committed bytes, and docs/feature-status.md is one of the 18 pinned entries, but a change to
// requirements/register.json leaves that pin untouched and still consistent. The stranding is not
// hypothetical. docs/governance/realization-honesty-reconciliation-2026-12-16.md:15 records that
// this exact sentence once read "26 of 71" against a trace.json that said 9, and states the
// corrected figure "must be re-derived whenever the register moves". This gate is that
// enforcement: it recomputes every number from the registers independently and refuses a document
// that disagrees.
//
// WHAT IT DOES NOT DO. It does not verify evidence-record pin currency — tools/register.py already
// does, reached through `python tools/verify.py`. It does not approve the registers, review the
// evidence records or qualify any capability. When this gate fails it is reporting that the
// published prose is stale, not that the registers are wrong.
//
// REPAIR PATH, named rather than implied. Correcting a stranded figure is a two-step change, never
// a hand edit of the number: re-derive the sentence from requirements/trace.json, then re-pin
// evidence record V-STU-DOC-003 to the new bytes and preserve the prior digest in its limitations
// field, as the 2026-12-16 correction did. Skipping the second step fails `python tools/verify.py`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DOC = fileURLToPath(new URL('../docs/feature-status.md', import.meta.url));
const REGISTER = fileURLToPath(new URL('../requirements/register.json', import.meta.url));
const TRACE = fileURLToPath(new URL('../requirements/trace.json', import.meta.url));

const CLAIM = /(\d+) of (\d+) requirements carry internal evidence \(requirements\/trace\.json: (\d+) INTERNAL TEST, (\d+) INTERNAL REVIEW; (\d+) NOT RUN\)/;

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

function tally(items, get) {
  const out = {};
  for (const item of items) {
    const key = get(item);
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

function measured() {
  const rows = readJson(REGISTER).requirements;
  const records = readJson(TRACE).records;
  return {
    rows,
    records,
    total: rows.length,
    byStatus: tally(rows, (row) => row.status),
    traceEvidence: tally(records, (record) => record.evidence),
  };
}

test('the published feature-status figure agrees with the registers it describes', () => {
  const doc = readFileSync(DOC, 'utf8');
  const claims = [...doc.matchAll(new RegExp(CLAIM.source, 'g'))];
  assert.equal(claims.length, 1,
    'docs/feature-status.md must state the internal-evidence figure exactly once; '
    + `found ${claims.length}, so a second sentence could strand the first`);
  const [total, rows, internalTest, internalReview, notRun] = claims[0].slice(1).map(Number);
  const { total: rowCount, byStatus, traceEvidence } = measured();
  const tested = byStatus.TESTED ?? 0;
  assert.equal(rows, rowCount, 'the document names the wrong requirement count');
  assert.equal(total, tested,
    `document claims ${total} evidence-carrying requirements; the register records ${tested} TESTED`);
  assert.equal(internalTest, traceEvidence['INTERNAL TEST'] ?? 0,
    'the document misstates the INTERNAL TEST count');
  assert.equal(internalReview, traceEvidence['INTERNAL REVIEW'] ?? 0,
    'the document misstates the INTERNAL REVIEW count');
  assert.equal(notRun, traceEvidence['NOT RUN'] ?? 0,
    'the document misstates the NOT RUN count');
  assert.equal(internalTest + internalReview, tested,
    'the register splits evidence-carrying requirements into INTERNAL TEST and INTERNAL REVIEW only');
  assert.equal(notRun, byStatus.DRAFT ?? 0,
    'NOT RUN in the trace must equal DRAFT in the register');
});

test('the register and the trace describe the same requirement set', () => {
  const { rows, records } = measured();
  const rowIds = rows.map((row) => row.id);
  const traceIds = records.map((record) => record.requirement_id);
  assert.equal(new Set(rowIds).size, rowIds.length, 'register ids must be unique');
  assert.equal(new Set(traceIds).size, traceIds.length, 'trace ids must be unique');
  const rowSet = new Set(rowIds);
  const traceSet = new Set(traceIds);
  assert.deepEqual(traceIds.filter((id) => !rowSet.has(id)), [],
    'the trace names requirements the register does not carry');
  assert.deepEqual(rowIds.filter((id) => !traceSet.has(id)), [],
    'the register carries requirements the trace does not record');
});

test('register status and trace evidence agree row by row', () => {
  const { rows, records } = measured();
  const evidenceById = new Map(records.map((record) => [record.requirement_id, record.evidence]));
  const disagreement = [];
  for (const row of rows) {
    const evidence = evidenceById.get(row.id);
    const carries = row.status === 'TESTED';
    const isRun = evidence === 'INTERNAL TEST' || evidence === 'INTERNAL REVIEW';
    if (carries !== isRun) disagreement.push(`${row.id}: register ${row.status}, trace ${evidence}`);
    if (row.status === 'TESTED' && row.evidence !== evidence) {
      disagreement.push(`${row.id}: register evidence ${row.evidence}, trace ${evidence}`);
    }
  }
  assert.deepEqual(disagreement, [], 'register and trace disagree about which requirements carry evidence');
});

test('the document still claims no accepted or verified feature', () => {
  const doc = readFileSync(DOC, 'utf8');
  const { byStatus } = measured();
  const accepted = Object.keys(byStatus).filter((status) => status !== 'DRAFT' && status !== 'TESTED');
  assert.deepEqual(accepted, [],
    'the register carries a status beyond DRAFT/TESTED; the document claims none are accepted');
  assert.match(doc, /No feature is verified\./,
    'the document must keep its no-feature-is-verified statement');
  assert.match(doc, /none accepted/,
    'the published figure sentence must keep its "none accepted" qualifier');
});
