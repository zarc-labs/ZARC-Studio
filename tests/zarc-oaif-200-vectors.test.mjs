/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2026 ZARC Labs Apache-2.0 */
/* Consumer leg of the shared OAIF 2.0.0 candidate vector set.

   What this suite is. The steward repository zarc-labs/ZARC generated one synthetic vector set from
   its vendored authority bytes and published it at tests/fixtures/oaif-200/vectors.json. Studio
   copies that file byte-for-byte and executes it against Studio's OWN rule implementation
   (tools/oaif-200-rule.mjs) and Studio's OWN schema validator (contracts/schema-subset.mjs).
   A pass is therefore agreement between two independent implementations of one frozen clause text,
   not a restatement of a single implementation's output.

   Where the numbers below came from. Every literal in the frozen blocks is a measurement, recorded
   here instead of being derived at run time:
   * the file identity triple (sha256 / git blob / size) was measured on Studio's copy after the
     copy was taken, and independently on the steward's committed blob at zarc-labs/ZARC
     c9994a8f8bb3fe048f7157c016064028fdf880a7 (`git cat-file blob … | sha256sum`);
   * the per-vector expectations were read out of that same copy;
   * C-01's anchor digest is the value OAIF itself publishes for examples/temperature.json, so the
     set is not one consumer's output — see tests/zarc-oaif-200-reference.test.mjs for how Studio
     pins upstream digests without holding upstream bytes.

   Drift note, measured rather than assumed. The set moved twice while this consumer leg was written,
   and Studio tracks the steward's published bytes rather than its own preference:
   * This work was briefed against sha256
     4fe2614d97dc34435d376f8039ed7e58c706db2adf9cc20d6168980be6dce3ec / 25291 bytes. That is the
     pre-amendment draft: the steward rewrote the same path and committed it as 15f8a219 at
     26571 bytes / 18c62bca9316eb3c56c891e8fc6837fbcf6ccf5c5376fc29c8322acc8d23aed4 before Studio's
     first copy was taken. That amendment is additive and corrective and softens nothing: it adds
     `projection_source` and `projection_limits` to the five structural vectors and replaces the
     placeholder `{"type":"object"}` member declarations with the keywords
     `schemas/interface.schema.json` actually declares (`type: string` plus `pattern` for `id` and
     `version`, `type: string` for `description`, `type: array` for `profiles`, `{}` for `facets`).
     No digest, negative control, refusal needle, acceptance case or structural verdict changed. Under
     the draft projection Studio's validator reported three additional `type` violations per vector,
     because the draft typed scalar slots as objects; the published projection does not, so the
     structural leg below asserts the full verdict with nothing filtered away.
   * Studio then reported that C-05 asserted an authoring order its own input could not show. The
     steward fixed exactly that at c9994a8f, which is the copy pinned in VECTOR_SET below: one line of
     the file changes — C-05 `input_text` now writes `b` before `a`, the order `expect.key_order`
     records — and the set digest moves to 7df67c78 at the same 26571 bytes. C-05's `expect.digest`,
     `expect.canonical_text` and negative control are bit-identical across the two revisions, because
     ordering is what the clause normalises and that control hashes the canonical bytes plus the
     excluded trailing LF; both facts were re-measured here rather than taken from the commit message.
   Nothing was adjusted to accommodate a moving target. Both superseded identities are recorded below
   and asserted against, so a copy of either earlier revision cannot pass as the published set, and a
   further amendment shows up as a red identity pin rather than a silent drift.

   What this suite does NOT prove. It checks rule agreement, not upstream bytes. Studio holds no
   authority bytes by design (Milestone A), so the two STEWARD_TRANSCRIPTION vectors can only agree
   with a transcription, and T-01's catalog tally cannot be recomputed here at all — it is reported
   NOT_RUN with that reason. It also leaves the eight pre-existing code-unit canonicalisers in place
   untouched; the residual they represent is named by a test below so it cannot be forgotten or
   silently widened. No leg touches the network, and no leg needs a sibling OAIF checkout. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  CORE_CLAUSES,
  IMPLEMENTED_RULES,
  MAX_NESTING_DEPTH,
  MAX_STRUCTURAL_INTEGER,
  OAIF_CANDIDATE,
  OaifReadError,
  OaifRuleError,
  canonicalBytes,
  canonicalDigest,
  canonicalText,
  compareCodePoints,
  sortedMemberNames,
  strictParse,
} from '../tools/oaif-200-rule.mjs';
import { checkSchemaKeywords, validate } from '../contracts/schema-subset.mjs';
import { compareCodeUnits } from '../core/canonical-order.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FIXTURE_PATH = 'tests/fixtures/oaif-200/vectors.json';
const REFERENCE_PATH = 'docs/oaif-2.0.0-candidate-reference.json';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const gitBlob = bytes => createHash('sha1')
  .update(Buffer.concat([Buffer.from('blob ' + bytes.length + '\0'), bytes])).digest('hex');
const raw = rel => readFileSync(path.join(ROOT, rel));
const digestOfText = text => sha256(Buffer.from(text, 'utf8'));
const BACKSLASH = String.fromCharCode(92);

/* ------------------------------------------------------------------ *
 * The published set, pinned as an identity rather than assumed
 * ------------------------------------------------------------------ */
const VECTOR_SET = Object.freeze({
  repository: 'zarc-labs/ZARC',
  branch: 'master/oaif-200-vectors',
  commit: 'c9994a8f8bb3fe048f7157c016064028fdf880a7',
  path: FIXTURE_PATH,
  schema: 'oaif.candidate-vectors/1',
  title: 'Shared synthetic end-to-end vectors for the OAIF 2.0.0 candidate',
  sha256: '7df67c787d14cbedb066326b5899e8429bf9f4bff3f4c85b4bd2fb9e90638993',
  git_blob: 'e97b5d640c5d23572e0eaf16bdd3bf986bb2e743',
  size: 26571,
  vectors: 22,
  classes: Object.freeze({
    canonical: 6,
    read_refusal: 8,
    read_acceptance: 1,
    structural: 5,
    truthfulness: 2,
  }),
  evidence_classes: Object.freeze({
    INDEPENDENT_UPSTREAM_ANCHOR: 1,
    RULE_DERIVED: 19,
    STEWARD_TRANSCRIPTION: 2,
  }),
  /* The draft this work was briefed against, kept so the amendment is a record and not a rumour. */
  superseded_draft: Object.freeze({
    sha256: '4fe2614d97dc34435d376f8039ed7e58c706db2adf9cc20d6168980be6dce3ec',
    size: 25291,
    difference: 'the projection carried {"type":"object"} placeholders and no projection_limits',
  }),
  /* The revision Studio's first copy matched, superseded by the C-05 correction above. Same path,
     same size, one line different. */
  superseded_revision: Object.freeze({
    commit: '15f8a21987af64f11b213dcb42b68b735d7fb5b4',
    sha256: '18c62bca9316eb3c56c891e8fc6837fbcf6ccf5c5376fc29c8322acc8d23aed4',
    git_blob: 'f033f5c1597a80e903dd117e4812a41747ccd3c8',
    size: 26571,
    difference: 'C-05 input_text was already canonical, so it could not show the authoring order its own expect.key_order recorded',
  }),
});

/* Expectations, frozen separately from the file so that a re-published set which quietly changes
   one of them fails here even if somebody also refreshes the hash above. */
const EXPECTED = Object.freeze({
  'C-01': Object.freeze({
    rules: Object.freeze(['R-DIGEST', 'R-KEYORDER']),
    digest: 'aa8a6ea7aef95749215713ea8e322f894f0a59082eae647356cb52f6d09fad03',
    key_order: Object.freeze(['format', 'id', 'version', 'description', 'members']),
    stored_file_sha256: 'd58c990d989590b88517f155905f2dcec5145aaedcfff318c477b72dc8f742b6',
    source: Object.freeze({
      path: 'examples/temperature.json',
      git_blob: '4db1ecb07dc390c41fc940f7c3a8985e9f2befe4',
      size: 347,
    }),
    anchor: Object.freeze({
      repository: 'zarc-labs/OAIF',
      path: 'examples/temperature.binding.json',
      json_pointer: '/contract/sha256',
    }),
    evidence_class: 'INDEPENDENT_UPSTREAM_ANCHOR',
  }),
  'C-02': Object.freeze({
    rules: Object.freeze(['R-KEYORDER']),
    /* U+E000 and U+1F600, written as escapes so the divergence is legible in this source. */
    digest: '871954531859c7572c6279f90eb83a594ddc3a289e8bdc28d2a84ffb8c1a1703',
    text: '{"\u{e000}":1,"\u{1f600}":2}',
    key_order: Object.freeze(['\u{e000}', '\u{1f600}']),
    negative: Object.freeze({
      digest_if_keys_sorted_by_code_unit: '28c95d1bbb2209223307e62f489020e8f9e0cfa16adf2daf6d88127a1e8dd22a',
    }),
  }),
  'C-03': Object.freeze({
    rules: Object.freeze(['R-KEYORDER']),
    digest: '55584bb88f1a86d4b785b3f510b7677a87265121eafe82b28b4bd2c29fc56c09',
    text: '{"k":"ok","note":"d\u00e9bit","unit":"Cel\u00b0"}',
    negative: Object.freeze({
      digest_if_ascii_escaped: '18098d5fa7b27b1ca7aa4f883c2751d168e2abf8ede92cea5a5f5fb4e7d315c8',
    }),
  }),
  'C-04': Object.freeze({
    rules: Object.freeze(['R-ARRAY']),
    digest: '2bf8657fed5de4ca2d3aeace31c10882aba631938747231ce090d85c62efe0a3',
    text: '{"v":[3,1,2]}',
    negative: Object.freeze({
      digest_if_arrays_sorted: 'b6b08b922eb614852ce7d593fb895d02cbac7a2c89d52118d59529f5b68bca4c',
    }),
  }),
  'C-05': Object.freeze({
    rules: Object.freeze(['R-DIGEST']),
    digest: '975ef0cd466d2828974f57463c62b5bd930494392c91c64fba569d35aadbf9bc',
    text: '{"a":[1,{"p":2,"q":1}],"b":{"a":[{"x":3,"y":2}],"z":1}}',
    key_order: Object.freeze(['b', 'a']),
    negative: Object.freeze({
      sha256_of_the_lf_terminated_bytes: '084fcec9497c9bb61e08fb44cf269f30be8ca6ac2ccd1b823e42e8438ff2cc8d',
    }),
  }),
  'C-06': Object.freeze({
    rules: Object.freeze(['R-KEYORDER', 'R-ARRAY']),
    digest: '975ef0cd466d2828974f57463c62b5bd930494392c91c64fba569d35aadbf9bc',
    text: '{"a":[1,{"p":2,"q":1}],"b":{"a":[{"x":3,"y":2}],"z":1}}',
    negative: Object.freeze({
      digest_if_only_top_level_keys_sorted: '0d74fd0f05951bc643c5f95a8e351a7c03fb7240660128d0866bb359cdcaa485',
    }),
  }),
  /* The handle tools/oaif-200-rule.mjs uses for each refusal, so the test asserts the reason and
     not merely that something threw. */
  refusal_handles: Object.freeze({
    'R-01': 'duplicate-member',
    'R-02': 'non-integer-number',
    'R-03': 'non-integer-number',
    'R-04': 'integer-range',
    'R-05': 'nonstandard-constant',
    'R-06': 'nonstandard-constant',
    'R-07': 'lone-surrogate',
    'R-08': 'multiple-documents',
  }),
  refusals: Object.freeze([
    Object.freeze({ id: 'R-01', rule: 'R-DUP', needle: 'duplicate member' }),
    Object.freeze({ id: 'R-02', rule: 'R-NONINT', needle: 'non-integer structural number' }),
    Object.freeze({ id: 'R-03', rule: 'R-NONINT', needle: 'non-integer structural number' }),
    Object.freeze({ id: 'R-04', rule: 'R-INTLIM', needle: 'exceeds' }),
    Object.freeze({ id: 'R-05', rule: 'R-DUP', needle: 'nonstandard constant' }),
    Object.freeze({ id: 'R-06', rule: 'R-DUP', needle: 'nonstandard constant' }),
    Object.freeze({ id: 'R-07', rule: 'R-SURR', needle: 'lone surrogate' }),
    Object.freeze({ id: 'R-08', rule: 'R-MULTI', needle: 'Extra data' }),
  ]),
  acceptance: Object.freeze({ id: 'R-09', rule: 'R-INTLIM', n: 9007199254740991 }),
  structural: Object.freeze([
    Object.freeze({ id: 'S-01', violations: Object.freeze([]), steward_count: 0 }),
    Object.freeze({ id: 'S-02', violations: Object.freeze(['format']), steward_count: 1 }),
    Object.freeze({ id: 'S-03', violations: Object.freeze(['description']), steward_count: 1 }),
    Object.freeze({ id: 'S-04', violations: Object.freeze(['zarc_private']), steward_count: 1 }),
    Object.freeze({ id: 'S-05', violations: Object.freeze([]), steward_count: 0 }),
  ]),
  projection_source: 'schemas/interface.schema.json',
  projection_limits: Object.freeze(['facets']),
  catalog: Object.freeze({
    rules: Object.freeze(['R-CATALOG']),
    requires_bytes: true,
    entries: 103,
    states: Object.freeze({ EXECUTABLE_SLICE: 48, PLANNED_NOT_TESTED: 55 }),
    exercise_kinds: Object.freeze({ MODEL: 8, NATIVE: 25, WIRE: 15 }),
    source: Object.freeze({
      path: 'bindings/catalog.json',
      git_blob: '8b03b1a4934f86f7ec1c42e0a92cc4de545fc5c0',
      size: 58600,
    }),
  }),
  gates: Object.freeze({
    rules: Object.freeze(['R-GATES']),
    requires_bytes: false,
    format: 'oaif.release-gates/2',
    candidate_version: '2.0.0',
    status: 'FROZEN_REVIEW_CANDIDATE',
    source: Object.freeze({
      path: 'governance/release-gates.json',
      git_blob: 'e0e4919c5bcda977ced5cfa8e557b786a84294bf',
      sha256: 'b5a87fa3fc1c80c9a4412c52dffba7f6093b1389cad371038d3882900c1bcfda',
      size: 729,
    }),
    /* Published in code-point order by the steward; the ordering itself is asserted below. */
    map: Object.freeze({
      binding_reference_slice_campaign: 'LOCAL_PASS',
      consumer_cutover: 'NOT_AUTHORIZED',
      design_baseline_freeze: 'OWNER_DIRECTED_CANDIDATE_FREEZE',
      external_binding_qualification: 'NOT_RUN',
      global_binding_completion: 'BLOCKED',
      hardware_and_runtime_qualification: 'NOT_RUN',
      independent_implementations: 'NOT_RUN',
      independent_review: 'NOT_RUN',
      normative_admission: 'NOT_APPROVED',
      owner_design_direction: 'RECORDED',
      production_qualification: 'NOT_RUN',
      release_authorization: 'NOT_GRANTED',
      rights_clearance: 'NOT_RECORDED',
    }),
  }),
  /* Values that must never be read as "passed" when a gate is carried by a consumer. */
  promoted_words: Object.freeze(['PASS', 'PASSED', 'APPROVED', 'GRANTED', 'AUTHORIZED', 'COMPLETE', 'DONE', 'QUALIFIED', 'CERTIFIED']),
});

/* The canonicalisers that ordered UTF-16 code units, inventoried when this consumer leg was written.
   The owner has since authorised consolidating them onto core.md:26 code-point ordering, so the list
   is now the inventory the leg below checks as MIGRATED rather than a residual carried open. One
   site stays open, and it is named with its reason: `contracts/` is a `SENSITIVE_PREFIXES` entry in
   `tools/dependency-change-gate.mjs`, so an agent cannot change a file there without an OWNER approval
   record it is not authorised to write. That site canonicalises `const`/`enum` identity for the
   vendored schema subset and feeds no digest, so the open item is inert; `tests/oaif200-canonical-order.test.mjs`
   sweeps the tree so neither the exemption nor a new code-unit canonicaliser can appear silently. */
const CODE_UNIT_CANONICALISERS = Object.freeze([
  'contracts/schema-subset.mjs',
  'lab/digital-twin.mjs',
  'lab/safety-project.mjs',
  'lab/security-store.mjs',
  'services/demo-c-campaign.mjs',
  'services/runtime-session-manager.mjs',
  'studio/runtime-observation.mjs',
  'tests/runtime-observation.test.mjs',
]);

/* Sites found by reading the tree that the original inventory did not name: each one canonicalises a
   JSON value into the exact bytes a digest, HMAC or checksum is taken over. */
const ADDITIONAL_CANONICALISERS = Object.freeze([
  'lab/hw-board-registry.mjs',
  'lab/w3-camera-cinematic-systems.mjs',
  'lab/w3-devws-codegen.mjs',
  'runtime/bridge.mjs',
  'tools/safety-approval.mjs',
]);

const CANONICAL_ORDER_MODULE = 'core/canonical-order.mjs';

/* The single exempt site, named in full so the exemption is a fact in this file rather than an
   absence. `tools/dependency-change-gate.mjs` lists `contracts/` in `SENSITIVE_PREFIXES`; its header
   states that a `DELEGATED_AGENT` record is reported as outstanding and fails the gate, so an agent
   cannot migrate a file there. */
const OWNER_GATED_CANONICALISER = 'contracts/schema-subset.mjs';

const document = () => JSON.parse(raw(FIXTURE_PATH).toString('utf8'));
const vectors = () => Object.fromEntries(document().vectors.map(vector => [vector.id, vector]));
/* The vector's own value: `input` when the set carries one, otherwise its text read through the
   strict path. C-01 publishes text only. */
const sourceValue = vector => vector.input !== undefined ? vector.input : strictParse(vector.input_text);

function nest(depth) {
  let value = [];
  for (let index = 0; index < depth; index += 1) value = [value];
  return value;
}

/* Studio's verdict, reduced to the member names the validator implicated and under which keyword.
   Nothing is dropped: `closed` plus `other` accounts for every error returned, and the leg asserts
   `other` is empty rather than ignoring it. */
function classify(errors) {
  const closed = [];
  const other = [];
  for (const message of errors) {
    const cut = message.indexOf(': ');
    assert.ok(cut > 0, 'unrecognised validator message: ' + message);
    const location = message.slice(0, cut);
    const rest = message.slice(cut + 2);
    const required = /^missing required property '(.+)'$/.exec(rest);
    const extra = /^unexpected property "(.+)"$/.exec(rest);
    let head;
    let name;
    if (/^expected constant /.test(rest)) { head = 'const'; name = location.replace(/^\$\./, ''); }
    else if (required) { head = 'required'; name = required[1]; }
    else if (extra) { head = 'additionalProperties'; name = extra[1]; }
    else if (/^expected type /.test(rest)) { head = 'type'; name = location.replace(/^\$\./, ''); }
    else assert.fail('unrecognised validator message: ' + message);
    assert.ok(name && !name.includes('.'), 'a closed-surface violation was reported below the top level: ' + message);
    (head === 'type' ? other : closed).push(name);
  }
  return { closed: closed.slice().sort(), other: other.slice().sort(), total: errors.length };
}

/* The order core.md:26 refuses, assembled through the shared module's named code-unit comparator. It
   was written as a bare `Object.keys(...).sort()` while the eight pre-migration sites still used that
   shape; the production sites now order by code point, so this helper keeps the negative control
   explicit instead of relying on a language default that also appears in live code. */
function codeUnitCanonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(codeUnitCanonical).join(',') + ']';
  return '{' + Object.keys(value).sort(compareCodeUnits)
    .map(key => JSON.stringify(key) + ':' + codeUnitCanonical(value[key])).join(',') + '}';
}

function asciiEscapedCanonical(value) {
  return canonicalText(value).replace(/[\u0080-\uffff]/g,
    ch => BACKSLASH + 'u' + ch.codePointAt(0).toString(16).padStart(4, '0'));
}

function sortedArraysCanonical(value) {
  const walk = node => Array.isArray(node)
    ? node.map(walk).slice().sort((a, b) => canonicalText(a) < canonicalText(b) ? -1 : 1)
    : (node && typeof node === 'object'
      ? Object.fromEntries(Object.entries(node).map(([key, item]) => [key, walk(item)]))
      : node);
  return canonicalText(walk(value));
}

/* A shallow normaliser: sorts the outermost object only and writes each member as authored, which is
   what a single-level `Object.keys(doc).sort()` implementation produces from the same text. It must
   read the TEXT, because the `input` field is published already canonical. */
function topLevelOnlyCanonical(text) {
  const authored = strictParse(text);
  return '{' + sortedMemberNames(authored)
    .map(key => JSON.stringify(key) + ':' + JSON.stringify(authored[key])).join(',') + '}';
}

/* ------------------------------------------------------------------ *
 * the copy
 * ------------------------------------------------------------------ */

test('the shared vector set in Studio is byte-identical to the steward publication', () => {
  const bytes = raw(FIXTURE_PATH);
  assert.equal(bytes.length, VECTOR_SET.size, 'the copy is not the published size');
  assert.equal(sha256(bytes), VECTOR_SET.sha256,
    'the copy is not the published file: the set is copied byte-for-byte and never re-derived');
  assert.equal(gitBlob(bytes), VECTOR_SET.git_blob, 'the copy is a different git object than the steward commit holds');
  assert.notEqual(sha256(bytes), VECTOR_SET.superseded_draft.sha256, 'the pre-amendment draft must not be what is on disk');
  assert.notEqual(sha256(bytes), VECTOR_SET.superseded_revision.sha256, 'the pre-correction revision must not be what is on disk');
  assert.notEqual(gitBlob(bytes), VECTOR_SET.superseded_revision.git_blob, 'the copy is the blob the C-05 correction replaced');
  /* A copied file stays a copied file: no CRLF, one trailing LF, valid UTF-8 (source-hygiene rules). */
  assert.equal(bytes.includes(0x0d), false, 'the copy must stay LF-terminated');
  assert.equal(bytes.at(-1), 0x0a, 'the copy must end with a single line feed');
  assert.notEqual(bytes.at(-2), 0x0a, 'the copy must not carry a blank final line');
  assert.equal(Buffer.from(bytes.toString('utf8'), 'utf8').equals(bytes), true, 'the copy is not valid UTF-8');
});

test('the copy declares the frozen candidate authority the reference pin already gates', () => {
  const source = document();
  assert.equal(source.schema, VECTOR_SET.schema);
  assert.equal(source.title, VECTOR_SET.title);
  assert.deepEqual({ ...source.authority }, {
    repository: OAIF_CANDIDATE.repository,
    commit: OAIF_CANDIDATE.commit,
    tree: OAIF_CANDIDATE.tree,
    version: OAIF_CANDIDATE.version,
    status: OAIF_CANDIDATE.status,
  }, 'the set describes a different candidate than the one Studio pins');
  assert.equal(source.steward.repository, VECTOR_SET.repository);
  assert.equal(source.steward.path, FIXTURE_PATH);
  assert.equal(source.consumer_copy.repository, 'zarc-labs/ZARC-Studio');
  assert.equal(source.consumer_copy.path, FIXTURE_PATH);
  assert.match(source.consumer_copy.identity, /byte-for-byte/);
  assert.match(source.digest_rule, /without the final LF \(specification\/core\.md:26\)/);
  assert.equal(source.vectors.length, VECTOR_SET.vectors);
  assert.deepEqual(source.counts.classes, VECTOR_SET.classes);
  assert.deepEqual(source.counts.evidence_classes, VECTOR_SET.evidence_classes);
  const tallied = {};
  for (const vector of source.vectors) tallied[vector.class] = (tallied[vector.class] || 0) + 1;
  assert.deepEqual(tallied, VECTOR_SET.classes, 'counts.classes does not describe the vectors present');
  const evidence = {};
  for (const vector of source.vectors) evidence[vector.evidence_class] = (evidence[vector.evidence_class] || 0) + 1;
  assert.deepEqual(evidence, VECTOR_SET.evidence_classes, 'counts.evidence_classes does not describe the vectors present');
});

test('every rule the vectors cite resolves to a recorded clause and is claimed by an implementor', () => {
  const source = document();
  const cited = new Set(source.vectors.flatMap(vector => vector.rules));
  assert.deepEqual([...cited].sort(), Object.keys(source.rules).sort(),
    'a rule is cited without being declared, or declared without being cited');
  const implemented = new Set(Object.values(IMPLEMENTED_RULES).flat());
  for (const [id, rule] of Object.entries(source.rules)) {
    assert.ok(rule.source && rule.statement, id + ' carries no source or statement');
    if (!rule.quote) continue;
    assert.match(rule.source, /^specification\/core\.md:(24|26)$/, id + ' quotes outside the two clauses');
    const clause = rule.source.replace('specification/', '');
    assert.ok([CORE_CLAUSES.read, CORE_CLAUSES.canonicalisation].includes(clause), id + ' names an unknown clause');
    assert.ok(implemented.has(id), id + ' is quoted but no module claims to implement it');
  }
  assert.equal(source.rules['R-KEYORDER'].source, 'specification/core.md:26');
  assert.equal(source.rules['R-KEYORDER'].quote, 'sorted object keys by code point');
  assert.equal(source.rules['R-DUP'].source, 'specification/core.md:24');
  assert.match(source.rules['R-DUP'].quote, /duplicate names/);
});

/* ------------------------------------------------------------------ *
 * core.md:26 — the canonical class
 * ------------------------------------------------------------------ */

test('the six canonical vectors reproduce their published digests and canonical text through Studio rules', () => {
  const published = vectors();
  for (const id of ['C-01', 'C-02', 'C-03', 'C-04', 'C-05', 'C-06']) {
    const vector = published[id];
    const expectation = EXPECTED[id];
    assert.equal(vector.class, 'canonical', id + ' is not a canonical vector');
    assert.deepEqual(vector.rules, expectation.rules, id + ' cites different rules than recorded');
    const value = sourceValue(vector);
    const digest = canonicalDigest(value);
    assert.equal(digest, expectation.digest, id + ' digest disagrees with the recorded expectation');
    assert.equal(digest, vector.expect.digest, id + ' disagrees with its own copy inside the file');
    assert.match(digest, /^[0-9a-f]{64}$/, id + ' digest must be lowercase hex sha256');
    if (expectation.text) {
      assert.equal(canonicalText(value), expectation.text, id + ' canonical text disagrees with the recorded form');
      assert.equal(canonicalText(value), vector.expect.canonical_text, id + ' canonical text drifted in the copy');
      assert.equal(Buffer.compare(canonicalBytes(value), Buffer.from(expectation.text, 'utf8')), 0,
        id + ' canonical bytes are not the UTF-8 encoding of the canonical text');
    }
    /* The digest excludes the delimiter, whatever the input text did. */
    assert.notEqual(canonicalBytes(value).at(-1), 0x0a, id + ' must not hash a trailing line feed');
    assert.equal(canonicalText(strictParse(canonicalText(value))), canonicalText(value),
      id + ' canonical form is not a fixpoint');
    assert.equal(canonicalDigest(strictParse(canonicalText(value))), digest, id + ' digest is not stable under re-parse');
  }
});

test('key order, array order and raw non-ASCII follow the clause rather than the JavaScript defaults', () => {
  const published = vectors();
  /* C-02 is the case the clause exists for: U+E000 before U+1F600 by code point, the opposite of
     what a code-unit comparison gives. */
  assert.equal(compareCodePoints('\u{e000}', '\u{1f600}'), -1, 'code-point comparison ordered a surrogate pair first');
  assert.equal('\u{e000}' < '\u{1f600}', false, 'precondition: code-unit comparison must order them apart');
  const astral = published['C-02'].input;
  assert.deepEqual(sortedMemberNames(astral), ['\u{e000}', '\u{1f600}']);
  assert.deepEqual(Object.keys(astral).sort(), ['\u{1f600}', '\u{e000}'],
    'precondition: the eight existing sites must still order this the other way');
  assert.equal(canonicalText({ '\u{1f600}': 2, '\u{e000}': 1 }), EXPECTED['C-02'].text,
    'the canonical form must not inherit the object\'s insertion order');
  /* C-01, C-02 and C-05 record the member order of their own input text, which is what the
     canonicaliser has to reorder. See the next test for what C-05's claim demonstrates. */
  for (const id of ['C-01', 'C-02', 'C-05']) {
    assert.deepEqual(Object.keys(strictParse(published[id].input_text)), EXPECTED[id].key_order,
      id + ' key_order is not the order its own input text is written in');
    assert.deepEqual(published[id].expect.key_order, EXPECTED[id].key_order, id + ' key_order drifted in the copy');
    assert.deepEqual(sortedMemberNames(sourceValue(published[id])), EXPECTED[id].key_order.slice().sort(compareCodePoints),
      id + ' canonical member order is not the code-point sort of its input');
  }
  /* C-04: array order is data, never sorted. */
  assert.deepEqual(JSON.parse(canonicalText(published['C-04'].input)).v, [3, 1, 2]);
  assert.equal(canonicalText(published['C-04'].input), EXPECTED['C-04'].text);
  /* C-03: non-ASCII is emitted raw, so the canonical text contains no escape sequence at all. */
  assert.equal(canonicalText(published['C-03'].input).includes(BACKSLASH), false,
    'the canonical form must not escape text it can emit raw');
  /* C-06: the ordering reaches every depth, including objects nested inside arrays. */
  assert.equal(canonicalText(strictParse(published['C-06'].input_text)), EXPECTED['C-06'].text,
    'ordering must apply inside array members, not only at the top level');
  /* Values that no admitted document may carry are refused rather than quietly rewritten. */
  assert.throws(() => canonicalText(undefined), OaifRuleError, 'undefined must not be rewritten as null');
  assert.throws(() => canonicalText(undefined), error => error.rule === 'undefined-value');
  assert.throws(() => canonicalText({ n: Number.NaN }), error => error.rule === 'nonstandard-constant');
  assert.throws(() => canonicalText('\u{d800}'), error => error.rule === 'lone-surrogate' && error.clause === CORE_CLAUSES.read);
  const tooDeep = nest(MAX_NESTING_DEPTH + 3);
  assert.throws(() => canonicalText(tooDeep), error => error.rule === 'nesting-too-deep');
  assert.ok(MAX_NESTING_DEPTH > 64, 'the nesting guard is a stack guard, not a content limit');
});

test('C-05 shows the authoring order it claims, and Studio pins the correction that made it so', () => {
  /* Studio's consumer run reported that this vector recorded an authoring order of ["b","a"] while
     publishing input_text that was already canonical, so nothing in the set could demonstrate the
     expectation it recorded. The steward corrected the vector rather than the report
     (zarc-labs/ZARC c9994a8f8bb3fe048f7157c016064028fdf880a7). These assertions measure the corrected
     state, so a regression back to an unfalsifiable key_order fails here instead of passing unnoticed.
     The digest side is re-pinned as well, because the file moved: C-05's rule is the excluded trailing
     LF, not input ordering, so the expected digest survived the correction unchanged — measured, not
     assumed. */
  const vector = vectors()['C-05'];
  assert.deepEqual(vector.expect.key_order, ['b', 'a'], 'the recorded key_order changed; re-measure and update this test');
  assert.deepEqual(Object.keys(strictParse(vector.input_text)), vector.expect.key_order,
    'C-05 expect.key_order is not the order its own input text is written in');
  /* The order the vector claims is genuinely un-sorted, so the canonicaliser has to reorder to prove
     anything: ["b","a"] is not the code-point sort of the member names. */
  assert.deepEqual(sortedMemberNames(vector.input), ['a', 'b'], 'the canonical order must be the code-point sort');
  assert.notDeepEqual(vector.expect.key_order, sortedMemberNames(vector.input),
    'a key_order claim that equals its own canonical order demonstrates nothing');
  assert.equal(compareCodePoints('a', 'b'), -1);
  /* Both representations of the corrected vector reach the one published digest and text. */
  assert.equal(canonicalText(strictParse(vector.input_text)), EXPECTED['C-05'].text);
  assert.equal(canonicalDigest(vector.input), EXPECTED['C-05'].digest);
  assert.equal(canonicalDigest(strictParse(vector.input_text)), EXPECTED['C-05'].digest,
    'the parsed value and the parsed text no longer canonicalise alike');
  assert.equal(canonicalDigest(vector.input), canonicalDigest(strictParse(vector.input_text)));
  /* What the control key means, measured rather than guessed. After the correction the vector's own
     input_text is LF-terminated but no longer canonical, so "sha256_of_the_lf_terminated_bytes" can
     only denote the canonical bytes with the excluded LF re-attached — which is what the controls test
     reproduces. Hashing input_text as written gives a different value; pinned so nobody re-derives the
     control the wrong way and reads the mismatch as a regression. */
  assert.equal(digestOfText(EXPECTED['C-05'].text + '\n'),
    EXPECTED['C-05'].negative.sha256_of_the_lf_terminated_bytes);
  assert.notEqual(digestOfText(vector.input_text),
    EXPECTED['C-05'].negative.sha256_of_the_lf_terminated_bytes);
});

test('every negative control differs from its positive digest and is reproduced by the wrong implementation it names', () => {
  const published = vectors();
  const controls = Object.freeze({
    'C-02': Object.freeze({ key: 'digest_if_keys_sorted_by_code_unit', produce: () => digestOfText(codeUnitCanonical(published['C-02'].input)) }),
    'C-03': Object.freeze({ key: 'digest_if_ascii_escaped', produce: () => digestOfText(asciiEscapedCanonical(published['C-03'].input)) }),
    'C-04': Object.freeze({ key: 'digest_if_arrays_sorted', produce: () => digestOfText(sortedArraysCanonical(published['C-04'].input)) }),
    'C-05': Object.freeze({ key: 'sha256_of_the_lf_terminated_bytes', produce: () => digestOfText(canonicalText(sourceValue(published['C-05'])) + '\n') }),
    'C-06': Object.freeze({ key: 'digest_if_only_top_level_keys_sorted', produce: () => digestOfText(topLevelOnlyCanonical(published['C-06'].input_text)) }),
  });
  for (const [id, { key, produce }] of Object.entries(controls)) {
    const vector = published[id];
    const recorded = vector.negative[key];
    assert.equal(recorded, EXPECTED[id].negative[key], id + ' negative control differs from the recorded value');
    assert.notEqual(recorded, vector.expect.digest, id + ' negative control equals the positive digest');
    /* A control is only worth having if the wrong implementation really produces it. */
    assert.equal(produce(), recorded, id + '/' + key + ' is not reproducible by the implementation it names');
    assert.notEqual(produce(), vector.expect.digest);
    assert.equal(Object.keys(vector.negative).filter(name => name !== 'why').length, 1, id + ' publishes more than one control');
  }
  /* C-01's control: hashing the stored file's bytes is the failure mode the vector exists to catch. */
  const anchor = published['C-01'];
  const stored = Buffer.from(anchor.input_text, 'utf8');
  assert.equal(anchor.expect.must_not_equal.stored_file_sha256, EXPECTED['C-01'].stored_file_sha256);
  assert.equal(sha256(stored), EXPECTED['C-01'].stored_file_sha256,
    'C-01 input_text is no longer byte-faithful to the stored upstream file');
  assert.equal(stored.length, EXPECTED['C-01'].source.size);
  assert.equal(gitBlob(stored), EXPECTED['C-01'].source.git_blob,
    'C-01 input_text is not the upstream git object the vector names');
  assert.deepEqual({ path: anchor.source.path, git_blob: anchor.source.git_blob, size: anchor.source.size },
    EXPECTED['C-01'].source);
  assert.deepEqual({ ...anchor.expectation_source }, EXPECTED['C-01'].anchor);
  assert.equal(anchor.evidence_class, EXPECTED['C-01'].evidence_class);
  assert.notEqual(canonicalDigest(strictParse(anchor.input_text)), sha256(stored),
    'the canonical digest must not collapse onto the file-hash failure mode');
});

/* ------------------------------------------------------------------ *
 * core.md:24 — the read class
 * ------------------------------------------------------------------ */

test('the strict reader refuses all eight refusal vectors under the clause that forbids them', () => {
  const source = document();
  const published = vectors();
  assert.equal(source.vectors.filter(vector => vector.class === 'read_refusal').length, EXPECTED.refusals.length);
  for (const { id, rule, needle } of EXPECTED.refusals) {
    const vector = published[id];
    assert.equal(vector.class, 'read_refusal');
    assert.deepEqual(vector.rules, [rule], id + ' cites a different rule than recorded');
    assert.equal(source.rules[rule].source, 'specification/core.md:24', id + ' rule moved off the read clause');
    assert.equal(vector.expect.refuse, true, id + ' no longer expects a refusal');
    assert.equal(vector.expect.error_contains, needle, id + ' needle differs from the recorded value');
    let thrown = null;
    try {
      strictParse(vector.input_text);
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown instanceof OaifReadError, id + ' was accepted, or refused with the wrong error type: ' + thrown);
    /* Refused for the stated reason, not merely refused. */
    assert.equal(thrown.clause, CORE_CLAUSES.read, id + ' refusal names the wrong clause');
    assert.equal(thrown.rule, EXPECTED.refusal_handles[id], id + ' refusal names the wrong handle');
    assert.ok(thrown.detail.includes(needle), id + ' detail does not name what was refused: ' + thrown.detail);
    assert.ok(thrown.message.includes(needle), id + ' message drops the stated reason');
    assert.equal(typeof thrown.position, 'number', id + ' refusal carries no offset');
    assert.equal(thrown.name, 'OaifReadError');
  }
});

test('the strict reader admits the in-range boundary beside the refusals, and nothing else', () => {
  const vector = vectors()[EXPECTED.acceptance.id];
  assert.equal(vector.class, 'read_acceptance');
  assert.deepEqual(vector.rules, [EXPECTED.acceptance.rule]);
  assert.equal(vector.expect.accept, true);
  const parsed = strictParse(vector.input_text);
  assert.deepEqual(parsed, { n: EXPECTED.acceptance.n });
  assert.equal(parsed.n, Number.MAX_SAFE_INTEGER);
  assert.equal(MAX_STRUCTURAL_INTEGER, BigInt(Number.MAX_SAFE_INTEGER));
  /* The symmetric bound and the first value past it, so the limit is a boundary and not a guess. */
  assert.deepEqual(strictParse('{"n":-9007199254740991}'), { n: -9007199254740991 });
  assert.throws(() => strictParse('{"n":-9007199254740992}'), error => error.rule === 'integer-range');
  assert.throws(() => strictParse('{"n":1.0}'), error => error.rule === 'non-integer-number');
  assert.throws(() => strictParse('{"n":1E3}'), error => error.rule === 'non-integer-number');
  assert.throws(() => strictParse('{"n":+1}'), error => error.rule === 'invalid-token');
  assert.throws(() => strictParse('{"a":1,}'), error => error.rule === 'invalid-structure', 'a trailing comma is not JSON');
  assert.throws(() => strictParse('[1,]'), error => error.rule === 'invalid-token');
  assert.throws(() => strictParse('{'), error => error.rule === 'invalid-structure');
  assert.throws(() => strictParse('{"a"}'), error => error.rule === 'invalid-structure');
  assert.throws(() => strictParse('{"n":01}'), error => error.rule === 'invalid-token');
  assert.throws(() => strictParse('{"n":-Infinity}'), error => error.rule === 'nonstandard-constant');
  assert.throws(() => strictParse('{"a":1,"a":2}'), error => error.rule === 'duplicate-member');
  assert.throws(() => strictParse('{"a":1} {"b":2}'), error => error.rule === 'multiple-documents');
  assert.throws(() => strictParse('true true'), error => error.rule === 'multiple-documents');
  assert.throws(() => strictParse('truex'), error => error.rule === 'invalid-token',
    'a literal must not be read as a prefix of a longer token');
  assert.throws(() => strictParse('&anchor 1'), error => error.rule === 'authoring-construct');
  assert.throws(() => strictParse('!!str x'), error => error.rule === 'authoring-construct');
  assert.throws(() => strictParse(''), error => error.rule === 'empty-stream');
  assert.throws(() => strictParse('   '), error => error.rule === 'empty-stream');
  assert.throws(() => strictParse(null), error => error.rule === 'not-text');
  assert.deepEqual(strictParse(' {"a": [1, {}, []], "b": [true, false, null]} '), { a: [1, {}, []], b: [true, false, null] });
  /* A raw supplementary-plane pair is valid text; only an unpaired half is refused. */
  assert.deepEqual(strictParse('{"\u{e000}":1}'), { '\u{e000}': 1 });
  assert.equal(strictParse('"\u{1f600}"'), '\u{1f600}', 'a raw surrogate pair must survive the scan intact');
  assert.equal(strictParse('"\\ud83d\\ude00"'), '\u{1f600}', 'a well-formed escape pair must survive intact');
  assert.throws(() => strictParse('{"s":"\u{d800}"}'), error => error.rule === 'lone-surrogate');
  assert.throws(() => strictParse('{"s":"\\udc00"}'), error => error.rule === 'lone-surrogate');
  assert.throws(() => strictParse('{"s":"\\ud800\\u0041"}'), error => error.rule === 'lone-surrogate');
  assert.throws(() => strictParse('{"s":"\\uZZZZ"}'), error => error.rule === 'invalid-escape');
  assert.throws(() => strictParse('{"s":"\\x41"}'), error => error.rule === 'invalid-escape');
  assert.throws(() => strictParse('{"s":"a\tb"}'), error => error.rule === 'invalid-token', 'a raw tab inside a string is refused');
});

test('live control: JSON.parse cannot enforce the read clause and the code-unit comparator reproduces the published negative', (t) => {
  const published = vectors();
  /* (a) the divergence is real, measured on the vector's own input rather than asserted in prose. */
  const astral = published['C-02'].input;
  const wrong = digestOfText(codeUnitCanonical(astral));
  assert.equal(wrong, published['C-02'].negative.digest_if_keys_sorted_by_code_unit,
    'Object.keys().sort() no longer reproduces the code-unit negative; the recorded divergence has moved');
  assert.notEqual(wrong, published['C-02'].expect.digest);
  assert.equal(canonicalDigest(astral), published['C-02'].expect.digest);
  t.diagnostic('C-02 live control: code-unit digest ' + wrong.slice(0, 16) + ' != code-point digest '
    + published['C-02'].expect.digest.slice(0, 16));

  /* (b) JSON.parse accepts what the clause refuses, so a consumer that only calls JSON.parse is
     making a claim rather than a check. */
  const duplicate = published['R-01'].input_text;
  assert.deepEqual(JSON.parse(duplicate), { format: 'oaif/2.0.0' }, 'precondition: JSON.parse is last-write-wins');
  assert.throws(() => strictParse(duplicate), error => error.rule === 'duplicate-member');
  const surrogate = published['R-07'].input_text;
  assert.equal(JSON.parse(surrogate).s.length, 1, 'precondition: JSON.parse accepts a lone surrogate escape');
  assert.equal(JSON.parse(surrogate).s.charCodeAt(0), 0xd800);
  assert.throws(() => strictParse(surrogate), error => error.rule === 'lone-surrogate');
  /* (c) a post-parse walk cannot recover a token JavaScript already collapsed. */
  assert.equal(JSON.parse(published['R-03'].input_text).n, 1000);
  assert.ok(Number.isInteger(JSON.parse(published['R-03'].input_text).n),
    'precondition: 1e3 is already the integer 1000 after JSON.parse, so only a scanner can refuse it');
  assert.throws(() => strictParse(published['R-03'].input_text), error => error.rule === 'non-integer-number');
});

test('the canonicaliser inventory is migrated to code-point order, with one named owner-gated exception', () => {
  /* This replaces the leg that held the divergence open as an owner decision. It still locks an
     inventory; it does not endorse a state. A migrated site must order members through the shared
     core.md:26 comparator, and the count is asserted rather than implied, so a ninth canonicaliser
     cannot be added to this file's list without also being checked here. */
  const migrated = [...CODE_UNIT_CANONICALISERS, ...ADDITIONAL_CANONICALISERS]
    .filter(site => site !== OWNER_GATED_CANONICALISER);
  assert.equal(migrated.length, 12, 'twelve canonicalisers were inventoried and all twelve must be listed');
  for (const site of migrated) {
    const source = raw(site).toString('utf8');
    assert.ok(source.includes(CANONICAL_ORDER_MODULE),
      site + ' must import the shared core.md:26 ordering module');
    assert.ok(/sortedMemberNames\(/.test(source),
      site + ' must order members through sortedMemberNames');
    assert.doesNotMatch(source, /Object\.keys\([A-Za-z_$][\w$.]*\)\.sort\(\)\.map\(k ?=> ?(JSON\.stringify|quoted)\(/,
      site + ' still orders canonical members with the code-unit comparator');
  }
  /* The exception is asserted open, not waved away: if the owner records a change there, this fails
     and the inventory is updated deliberately instead of the exemption quietly disappearing. */
  const gated = raw(OWNER_GATED_CANONICALISER).toString('utf8');
  assert.match(gated, /Object\.keys\([A-Za-z_$][\w$.]*\)\.sort\(\)/,
    OWNER_GATED_CANONICALISER + ' is the owner-gated residual; if it moved, retire the exemption here');
  assert.doesNotMatch(gated, new RegExp(CANONICAL_ORDER_MODULE.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
    OWNER_GATED_CANONICALISER + ' may not import across its layer boundary without an OWNER approval record');
});

/* ------------------------------------------------------------------ *
 * the structural class, against Studio's existing validator
 * ------------------------------------------------------------------ */

test('Studio accepts every published projection and reproduces its structural verdict in full', () => {
  const source = document();
  const published = vectors();
  assert.equal(source.vectors.filter(vector => vector.class === 'structural').length, EXPECTED.structural.length);
  for (const expectation of EXPECTED.structural) {
    const vector = published[expectation.id];
    assert.equal(vector.class, 'structural');
    assert.deepEqual(vector.rules, ['R-CLOSED']);
    assert.equal(vector.projection_source, EXPECTED.projection_source);
    assert.deepEqual(vector.projection_limits, EXPECTED.projection_limits);
    /* The projection is inside Studio's own dialect. checkSchemaKeywords throws rather than letting
       a foreign schema validate everything, so this is the load-bearing statement of the brief. */
    assert.doesNotThrow(() => checkSchemaKeywords(vector.projection),
      expectation.id + ' projection is outside the vendored schema subset');
    const errors = validate(vector.input, vector.projection);
    const verdict = classify(errors);
    /* Nothing is filtered to make this pass: the implicated members are exactly what the
       Python-derived expectation claims, and Studio reports no violation outside that set. */
    assert.deepEqual(verdict.closed, [...expectation.violations].sort(),
      expectation.id + ' Studio implicates different members than the recorded expectation');
    assert.deepEqual(verdict.closed, [...vector.expect.violations].sort(), expectation.id + ' verdict drifted in the copy');
    assert.deepEqual(verdict.other, [], expectation.id + ' Studio reports violations the expectation does not carry: '
      + JSON.stringify(verdict.other) + ' from ' + JSON.stringify(errors));
    assert.equal(verdict.total, expectation.steward_count,
      expectation.id + ' Studio violation count disagrees with steward_violation_count');
    assert.equal(errors.length, vector.expect.steward_violation_count, expectation.id + ' count drifted in the copy');
    if (expectation.violations.length === 0) assert.deepEqual(errors, [], expectation.id + ' must raise no violation at all');
  }
  /* The projection carries more than the steward's own model inspects: it declares `pattern` for id
     and version, and Studio enforces it. So the leg is agreeing on a stricter surface than the one
     the steward computed, not passing because it is inert. */
  const projection = published['S-01'].projection;
  assert.deepEqual(Object.keys(projection.properties.id).sort(), ['pattern', 'type']);
  assert.equal(projection.properties.id.type, 'string');
  assert.equal(projection.properties.facets.type, undefined, 'facets is the declared projection limit');
  assert.equal(projection.properties.profiles.type, 'array');
  assert.equal(validate({ ...published['S-01'].input, id: 'uppercase.invalid' }, projection).length, 1,
    'the pattern keyword must be load-bearing in Studio');
  assert.deepEqual(projection.required, ['format', 'id', 'version', 'description', 'members']);
  assert.equal(projection.additionalProperties, false);
});

/* ------------------------------------------------------------------ *
 * the truthfulness class
 * ------------------------------------------------------------------ */

test('the catalog truthfulness vector is reported NOT_RUN, never skipped and never faked', (t) => {
  const vector = vectors()['T-01'];
  assert.deepEqual(vector.rules, EXPECTED.catalog.rules);
  assert.deepEqual(vector.expect, {
    entries: EXPECTED.catalog.entries,
    states: EXPECTED.catalog.states,
    exercise_kinds: EXPECTED.catalog.exercise_kinds,
    planned_rows_null_kind_and_profile: true,
    qualifying_states_present: [],
  }, 'T-01 expectation differs from the recorded one');
  assert.deepEqual({ path: vector.source.path, git_blob: vector.source.git_blob, size: vector.source.size },
    EXPECTED.catalog.source);
  assert.equal(vector.requires_bytes, true, 'T-01 requires authority bytes; if that changes, run the leg');

  /* Look for the bytes. Studio must not have them (Milestone A posture, itself gated by
     tests/zarc-oaif-200-reference.test.mjs), so the tally cannot be recomputed here. */
  const candidates = ['docs/upstream/oaif-2.0.0/bindings/catalog.json', 'docs/oaif-2.0.0/bindings/catalog.json'];
  const present = candidates.filter(candidate => existsSync(path.join(ROOT, candidate)));
  if (present.length === 0) {
    const outcome = Object.freeze({
      status: 'NOT_RUN',
      reason: 'Studio holds no authority bytes by design (Milestone A)',
      looked_for: candidates,
    });
    assert.equal(outcome.status, 'NOT_RUN');
    assert.equal(outcome.reason, 'Studio holds no authority bytes by design (Milestone A)');
    assert.equal(outcome.looked_for.length, candidates.length, 'the not-run claim names what it looked for');
    assert.equal(existsSync(path.join(ROOT, 'docs', 'upstream')), false,
      'the not-run reason must be true: Studio must hold no vendored candidate tree');
    t.diagnostic('T-01: NOT_RUN - ' + outcome.reason + ' (looked for ' + outcome.looked_for.join(', ') + ')');
    /* What IS still checkable without the bytes: the recorded split is internally consistent and no
       planned row is promoted into a passing state. */
    assert.equal(vector.expect.states.EXECUTABLE_SLICE + vector.expect.states.PLANNED_NOT_TESTED, vector.expect.entries);
    assert.equal(Object.values(vector.expect.exercise_kinds).reduce((sum, n) => sum + n, 0),
      vector.expect.states.EXECUTABLE_SLICE);
    assert.deepEqual(vector.expect.qualifying_states_present, []);
    assert.equal(vector.expect.planned_rows_null_kind_and_profile, true);
    for (const state of Object.keys(vector.expect.states)) {
      assert.equal(EXPECTED.promoted_words.includes(state.toUpperCase()), false,
        'a catalog state must not read as a passed gate: ' + state);
    }
    return;
  }
  /* If the bytes ever land in Studio, the leg runs for real instead of staying a claim. */
  const catalog = JSON.parse(readFileSync(path.join(ROOT, present[0]), 'utf8'));
  const states = {};
  const kinds = {};
  for (const entry of catalog.entries) {
    states[entry.state] = (states[entry.state] || 0) + 1;
    if (entry.state === 'EXECUTABLE_SLICE') kinds[entry.exercise_kind] = (kinds[entry.exercise_kind] || 0) + 1;
    else assert.ok(entry.exercise_kind === null && entry.profile === null, 'planned row ' + entry.id + ' carries an exercise claim');
  }
  assert.equal(catalog.entries.length, vector.expect.entries);
  assert.deepEqual(states, vector.expect.states);
  assert.deepEqual(kinds, vector.expect.exercise_kinds);
  t.diagnostic('T-01: PASS against ' + present[0]);
});

test('the gate vector agrees with Studio record, labelled AGREEMENT_NOT_INDEPENDENT', (t) => {
  const vector = vectors()['T-02'];
  const reference = JSON.parse(raw(REFERENCE_PATH).toString('utf8'));
  const record = reference.release_gates_record;
  assert.deepEqual(vector.rules, EXPECTED.gates.rules);
  assert.equal(vector.requires_bytes, EXPECTED.gates.requires_bytes);
  assert.deepEqual(vector.expect.gates, EXPECTED.gates.map, 'T-02 gate map differs from the recorded one');
  assert.equal(vector.expect.format, EXPECTED.gates.format);
  assert.equal(vector.expect.status, EXPECTED.gates.status);
  assert.equal(vector.expect.candidate_version, EXPECTED.gates.candidate_version);
  assert.deepEqual({ path: vector.source.path, git_blob: vector.source.git_blob, sha256: vector.source.sha256, size: vector.source.size },
    EXPECTED.gates.source);

  /* The check Studio can actually perform: its own record carries the same values and identity. */
  assert.equal(record.format, vector.expect.format);
  assert.equal(record.candidate_version, vector.expect.candidate_version);
  assert.equal(record.git_blob, vector.source.git_blob);
  assert.equal(record.sha256, vector.source.sha256);
  assert.equal(record.size, vector.source.size);
  assert.deepEqual(Object.keys(record.gates).sort(), Object.keys(vector.expect.gates).sort());
  for (const [gate, value] of Object.entries(vector.expect.gates)) {
    assert.equal(record.gates[gate], value, 'gate ' + gate + ' disagrees with the vector copy');
  }
  assert.equal(record.candidate_version, OAIF_CANDIDATE.version);

  /* The rule itself: no upstream gate may be carried by a consumer as passed. */
  assert.deepEqual([...vector.expect.never_reported_passed].sort(), Object.keys(vector.expect.gates).sort(),
    'the never-passed list must cover every gate');
  for (const gate of vector.expect.never_reported_passed) {
    const studio = String(record.gates[gate]).toUpperCase();
    const copy = String(vector.expect.gates[gate]).toUpperCase();
    assert.equal(EXPECTED.promoted_words.includes(studio), false, gate + ' is carried as passed: ' + record.gates[gate]);
    assert.equal(EXPECTED.promoted_words.includes(copy), false, gate + ' is promoted in the vector copy');
  }
  assert.equal(record.gates.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(record.gates.release_authorization, 'NOT_GRANTED');
  assert.equal(record.gates.normative_admission, 'NOT_APPROVED');
  assert.equal(reference.candidate_status, vector.expect.status);

  /* Honest label. Both sides descend from one upstream document: the vector copy transcribes
     governance/release-gates.json and Studio's record transcribes the same file. Agreement therefore
     shows two transcriptions match; it does not independently measure the upstream values. */
  t.diagnostic('T-02: AGREEMENT_NOT_INDEPENDENT - Studio release_gates_record and the vector gate map agree, '
    + 'but both transcribe zarc-labs/OAIF ' + vector.source.path + ' at ' + OAIF_CANDIDATE.commit.slice(0, 12));
});

test('the published gate map is ordered by code point, where both comparators agree', () => {
  const keys = Object.keys(vectors()['T-02'].expect.gates);
  assert.deepEqual(keys, keys.slice().sort(compareCodePoints), 'the vector did not publish its gates in code-point order');
  /* The point of this check is not that the two comparators disagree here — every gate name is
     ASCII plus underscore, where code-unit and code-point order coincide, which is exactly why the
     ordering divergence needed C-02 rather than a name list like this one. What is asserted is that
     the set publishes its map in the order core.md:26 defines, so a consumer that sorts with either
     comparator reproduces the same text. */
  assert.deepEqual(keys.slice().sort(), keys.slice().sort(compareCodePoints),
    'for an ASCII-only key set the two comparators must agree');
  assert.equal(keys.length, 13);
});
