/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2026 ZARC Labs Apache-2.0 */
/* Consumer leg of the shared OAIF 2.0.0 format-token fixture (matrix D-15).

   What this suite is. The steward repository zarc-labs/ZARC derives one census of every
   distinct format token in its vendored authority, authors one synthetic instance per token
   with four refusal inputs, and publishes the whole thing at
   tests/fixtures/oaif-200/format-tokens.json. Studio copies that file byte-for-byte — the
   same steward/copy pattern as tests/fixtures/oaif-200/vectors.json — and executes it
   against Studio's OWN strict reader (tools/oaif-200-rule.mjs) and Studio's OWN schema
   subset (contracts/schema-subset.mjs). The derived record at
   docs/governance/oaif-200-format-token-coverage-2026-12-19.json is a projection of those
   live runs; this suite re-executes the runs and byte-compares the record, so a status
   cannot survive an edit to prose alone.

   What it is not. The synthetic expectations were authored by the steward's generator, so
   agreement on them is real but not independent (AGREEMENT_NOT_INDEPENDENT, rule 8). Studio
   holds no vendored candidate tree under Milestone A, so the ZARC single-sided legs are
   recorded NOT_RUN here and never upgraded. The one AGREE_MEASURED row is the C-01 leg of
   the shared vector set, anchored to a digest OAIF itself publishes. No row here is
   conformance, certification, qualification, target interoperability or independent review;
   product acceptance is NOT_RUN.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CONSUMER, COUNTERPART, EVIDENCE_VOCABULARY, EXERCISE_KINDS, RECORD_SCHEMA, VECTORS_PIN,
  FIXTURE_REL, GOLDEN_REL, RECORD_REL, REFERENCE_REL, VECTORS_REL,
  bestClass, buildRecord, checkAll, gitBlob, loadFixture, runStudioExercises,
  serialize, sha256, tokenRefusalId,
} from '../tools/oaif-200-format-tokens.mjs';
import { strictParse, canonicalBytes, canonicalText, canonicalDigest } from '../tools/oaif-200-rule.mjs';
import { validate } from '../contracts/schema-subset.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(REPO, rel));

/* Measured on the byte copy taken from zarc-labs/ZARC at the tip of
   feat/oaif200-format-token-coverage, not re-derived here. */
const FIXTURE_PIN = Object.freeze({
  sha256: 'f873e4ee85a109fec6a74d18b87b1288d240c24a9f4f02e6351a82649b4f3c8c',
  git_blob: 'e00f19fe6635ecdc77dd67ffb0de920d32979463',
  size: 59456,
});

const CANDIDATE_COMMIT = '932cdee7d47ff94adbf844ca27daca90bb932a30';
const INSTANCE_TOKENS = Object.freeze([
  'oaif.composition/2.0.0', 'oaif.model-plan/2.0.0', 'oaif.wire-plan/2.0.0',
  'oaif.value/2.0.0', 'oaif.profiles/2', 'oaif.baseline/2.0.0', 'oaif/2.0.0',
  'oaif.release-gates/2', 'oaif.binding-catalog/2.0.0', 'oaif.binding/2.0.0',
]);
const SCHEMA_ONLY_TOKENS = Object.freeze([
  'oaif.native-plan/2.0.0', 'oaif.qualification-report/2.0.0', 'oaif.review-payload/2.0.0',
]);

test('the copied format-token fixture is byte-identical to the steward publication', () => {
  const data = read(FIXTURE_REL);
  assert.equal(data.length, FIXTURE_PIN.size);
  assert.equal(sha256(data), FIXTURE_PIN.sha256);
  assert.equal(gitBlob(data), FIXTURE_PIN.git_blob);
});

test('the fixture declares the frozen candidate authority the reference pin already gates', () => {
  const fixture = loadFixture();
  assert.equal(fixture.authority.commit, CANDIDATE_COMMIT);
  assert.equal(fixture.authority.tree, '69285762bd0720a38ba51d8f2b89a501153d3cf2');
  const reference = strictParse(read(REFERENCE_REL).toString('utf8'));
  assert.equal(reference.candidate_commit, fixture.authority.commit);
  assert.equal(reference.candidate_tree, fixture.authority.tree);
  assert.equal(fixture.steward.repository, COUNTERPART);
  assert.equal(fixture.consumer_copy.repository, CONSUMER);
  assert.match(fixture.digest_rule, /core\.md:26/);
});

test('the census in the fixture is thirteen tokens: ten carried by instances, three const-only', () => {
  const fixture = loadFixture();
  assert.deepEqual(fixture.census.tokens.map((entry) => entry.token).sort(),
    [...INSTANCE_TOKENS].sort());
  assert.deepEqual(fixture.census.schema_only_tokens.map((entry) => entry.token).sort(),
    [...SCHEMA_ONLY_TOKENS].sort());
  assert.equal(fixture.blocks.length, 10);
  for (const entry of fixture.census.tokens) {
    assert.ok(entry.declared_at.instance_count >= 1, entry.token);
    if (entry.declared_at.schema) {
      // the recorded declaration site must actually carry the token (checked via the
      // fixture's digest of that schema file, which the steward derived from the bytes)
      const name = String(entry.declared_at.schema).split('/').pop();
      assert.ok(fixture.schema_file_digests[name], entry.token + ' missing schema digest');
    }
  }
});

test('Studio reproduces parse, canonicalization and schema acceptance for all ten tokens', () => {
  const fixture = loadFixture();
  const legs = runStudioExercises(fixture, validate);
  for (const token of INSTANCE_TOKENS) {
    const block = fixture.blocks.find((b) => b.token === token);
    const parsed = strictParse(block.input_text);
    assert.deepEqual(Object.keys(parsed), block.key_order, token + ' authored order');
    assert.equal(canonicalText(parsed), block.canonical_text, token + ' canonical text');
    assert.equal(canonicalDigest(parsed), block.digest, token + ' digest');
    assert.equal(sha256(canonicalBytes(parsed)), block.digest, token + ' digest recomputed');
    assert.notEqual(block.input_text, block.canonical_text + '\n',
      token + ' authored text must differ from canonical form to be evidence of anything');
    assert.deepEqual(validate(parsed, block.projection), [], token + ' schema pass');
    assert.equal(legs[token].every((leg) => leg.status === 'PASS'), true, token);
  }
});

test('all forty refusal inputs refuse through Studio code for the stated reason', () => {
  const fixture = loadFixture();
  const ids = [];
  for (const block of fixture.blocks) {
    const byId = Object.fromEntries(block.refusals.map((r) => [r.id, r]));
    assert.deepEqual(Object.keys(byId).sort(),
      ['F-CLOSED', 'F-CONST', 'F-DUP', 'F-RANGE'], block.token);
    const stale = strictParse(byId['F-CONST'].input_text);
    assert.equal(stale.format, 'oaif/1.0.0', block.token + ' stale token admitted');
    assert.match(validate(stale, block.projection).join(' '),
      /format.*expected constant|expected constant.*format/, block.token + ' F-CONST');
    const duplicate = byId['F-DUP'];
    assert.throws(() => strictParse(duplicate.input_text), (error) =>
      error.rule === 'duplicate-member' && error.message.includes('duplicate member'),
      block.token + ' F-DUP');
    const outOfRange = byId['F-RANGE'];
    assert.throws(() => strictParse(outOfRange.input_text), (error) =>
      error.rule === 'integer-range' && error.message.includes('9007199254740992'),
      block.token + ' F-RANGE');
    const extra = strictParse(byId['F-CLOSED'].input_text);
    assert.match(validate(extra, block.projection).join(' '),
      /unexpected property "zarc_extra"/, block.token + ' F-CLOSED');
    for (const refusal of block.refusals) ids.push(tokenRefusalId(block.token, refusal.id));
  }
  assert.equal(ids.length, 40);
});

test('the shared vector set stays untouched at its published identity', () => {
  const data = read(VECTORS_REL);
  assert.equal(data.length, VECTORS_PIN.size);
  assert.equal(sha256(data), VECTORS_PIN.sha256);
  assert.equal(gitBlob(data), VECTORS_PIN.git_blob);
});

test('the golden-vector carry names thirteen published oaif/2.0.0 documents at the pinned revision', () => {
  const golden = strictParse(read(GOLDEN_REL).toString('utf8'));
  assert.equal(golden.schema, 'zarc-studio.oaif-golden-vectors/1');
  assert.equal(golden.upstream_revision, CANDIDATE_COMMIT);
  assert.equal(golden.vectors.length, 13);
  for (const row of golden.vectors) {
    assert.match(row.source, /^format:\s*oaif\/2\.0\.0\s*$/m, row.path);
  }
});

test('the committed coverage record equals a fresh live derivation byte for byte', () => {
  assert.ok(existsSync(path.join(REPO, RECORD_REL)), RECORD_REL + ' is not committed');
  const fixture = loadFixture();
  assert.equal(read(RECORD_REL).toString('utf8'), serialize(buildRecord(fixture, validate)),
    'committed record differs from a fresh derivation; statuses cannot be inflated by '
    + 'editing prose');
  assert.equal(checkAll(validate).status, 'PASS');
});

test('the record classes no row above what Studio actually measured', () => {
  const record = strictParse(read(RECORD_REL).toString('utf8'));
  assert.equal(record.schema, RECORD_SCHEMA);
  assert.equal(record.consumer, CONSUMER);
  assert.equal(record.counterpart, COUNTERPART);
  const seen = [];
  for (const row of record.rows) {
    assert.ok(Array.isArray(row.exercises) && row.exercises.length >= 2, row.token);
    assert.equal(row.token_class, bestClass(row.exercises.map((e) => e.evidence_class)),
      row.token + ' headline class');
    for (const exercise of row.exercises) {
      seen.push([row.token, exercise]);
      assert.ok(EVIDENCE_VOCABULARY.includes(exercise.evidence_class),
        row.token + ' class outside the matrix vocabulary');
      assert.ok(EXERCISE_KINDS.includes(exercise.kind), row.token + ' kind outside the set');
      if (exercise.evidence_class === 'NOT_RUN' || exercise.status === 'NOT_RUN') {
        assert.ok(exercise.reason, row.token + ' ' + exercise.id + ' NOT_RUN without a reason');
      }
      // Studio measures no vendored-tree leg: anything claiming SINGLE_SIDE here is inflation.
      assert.notEqual(exercise.evidence_class, 'SINGLE_SIDE_MEASURED',
        row.token + ' claims a single-sided vendored-bytes leg this side never ran');
      if (exercise.evidence_class === 'AGREE_MEASURED') {
        assert.equal(exercise.id, 'X-VECTORS-UPSTREAM-ANCHOR', row.token);
        assert.equal(exercise.basis, 'shared-vector-set', row.token);
        assert.equal(record.shared_vectors.git_blob, VECTORS_PIN.git_blob);
      }
    }
  }
  assert.equal(seen.length, 48); // 10*4 + vectors + golden + 3*2
  const agree = seen.filter(([, e]) => e.evidence_class === 'AGREE_MEASURED');
  assert.equal(agree.length, 1);
  assert.equal(agree[0][0], 'oaif/2.0.0');
});

test('schema-const-only tokens are inventoried and refused exercise, never asserted', () => {
  const record = strictParse(read(RECORD_REL).toString('utf8'));
  for (const token of SCHEMA_ONLY_TOKENS) {
    const row = record.rows.find((r) => r.token === token);
    assert.ok(row, token + ' missing from the record');
    assert.equal(row.token_class, 'NOT_RUN', token);
    const ids = row.exercises.map((e) => e.id).sort();
    assert.deepEqual(ids, ['X-CENSUS-INVENTORY', 'X-NO-EXERCISE'], token);
    const noExercise = row.exercises.find((e) => e.id === 'X-NO-EXERCISE');
    assert.equal(noExercise.evidence_class, 'NOT_RUN', token);
    assert.match(noExercise.reason, /no instance document/, token);
  }
});

test('the record counts describe the rows they sit next to', () => {
  const record = strictParse(read(RECORD_REL).toString('utf8'));
  const byClass = {};
  const byKind = {};
  const byTokenClass = {};
  for (const row of record.rows) {
    byTokenClass[row.token_class] = (byTokenClass[row.token_class] || 0) + 1;
    for (const exercise of row.exercises) {
      byClass[exercise.evidence_class] = (byClass[exercise.evidence_class] || 0) + 1;
      byKind[exercise.kind] = (byKind[exercise.kind] || 0) + 1;
    }
  }
  assert.equal(record.counts.tokens, record.rows.length);
  assert.deepEqual(record.counts.by_exercise_class, byClass);
  assert.deepEqual(record.counts.by_kind, byKind);
  assert.deepEqual(record.counts.by_token_class, byTokenClass);
  assert.match(record.claim_limit, /NOT_RUN/);
  assert.equal(record.fixture.sha256, sha256(read(FIXTURE_REL)));
  assert.equal(record.fixture.size, FIXTURE_PIN.size);
});
