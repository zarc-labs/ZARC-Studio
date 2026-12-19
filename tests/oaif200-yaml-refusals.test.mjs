/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// OAIF 2.0.0 read-dialect YAML refusal set — the Studio twin.
//
// WHY THIS SUITE EXISTS
// `specification/core.md:24` at the frozen candidate revision names one read dialect, and
// zarc-labs/ZARC `tests/test_oaif200_yaml_refusals.py` measures that clause against ZARC's own
// reader. Its provenance records that the `studio` column of every row was an expectation written
// by the set's author, not a measurement: "no Studio-side reader suite is committed anywhere, so
// every `studio` outcome in the set is a recorded value that no test here re-measures; the Studio
// twin suite must re-derive them against these bytes". This suite is that re-derivation. Each row
// below is now produced by this repository's own engine, so the recorded values became measured
// values at this revision.
//
// WHAT THIS IS NOT
// The set is CLAUSE_DERIVED: its inputs and expectations were written from the words of core.md:24.
// OAIF publishes no YAML refusal vectors, so no row here was read from an upstream file. Passing
// these rows is not conformance, not interoperability, not qualification and not product
// acceptance, and it is not an independent human review — this suite is agent-authored. The
// refusal vocabulary is this engine's own; the shared set pins it so a rename fails loudly instead
// of silently reclassifying a refusal.
//
// NO SIBLING CHECKOUT, NO NETWORK
// Both inputs are in-tree: the refusal set and the frozen JSON-leg vector set it names as its
// companion. Nothing here reaches a sibling working copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {parseControlledYaml,MAX_BYTES,MAX_DEPTH as YAML_MAX_DEPTH} from '../core/oaif200-yaml.mjs';
import {canonicalBytes,MAX_NODES,MAX_DEPTH} from '../core/oaif200-canonical.mjs';

const ROOT = new URL('../', import.meta.url);
const read = rel => readFileSync(fileURLToPath(new URL(rel, ROOT)));
const SET_PATH = 'tests/fixtures/oaif-200/yaml-refusals.json';
const VECTORS_PATH = 'tests/fixtures/oaif-200/vectors.json';
const sha256 = buffer => createHash('sha256').update(buffer).digest('hex');

/* The identity of the shared set. These literals are the same ones ZARC's twin pins, so the two
   repositories cannot drift apart into two documents that merely share a filename. */
const CLAUSE = 'core.md:24';
const CLAUSE_SOURCE = 'specification/core.md:24';
const SET_SCHEMA = 'zarc.oaif200-yaml-refusal-set/1';
const SET_SHA256 = '7055fc64d78d0d138015ebd3e6771a72139e36acf1f9abb6f26e8d8d5fa64e76';
const SET_BYTES = 53_909;
const CASE_COUNT = 45;
const VECTORS_SHA256 = '7df67c787d14cbedb066326b5899e8429bf9f4bff3f4c85b4bd2fb9e90638993';
const CANDIDATE_COMMIT = '932cdee7d47ff94adbf844ca27daca90bb932a30';
const DIVERGENT_IDS = Object.freeze(['Y-DIV-01', 'Y-DIV-02']);
/* Every refusal code the set asks this engine to produce, as measured at this revision. The set
   names the code, so a rename here is a contract change rather than a passing edit. */
const REFUSAL_CODES = Object.freeze([
  'BLOCK_SCALAR_NOT_SUPPORTED', 'DOCUMENT_END_NOT_SUPPORTED', 'DOCUMENT_TOO_LARGE',
  'DIRECTIVE_NOT_SUPPORTED', 'ESCAPE_LONE_SURROGATE', 'INDICATOR_NOT_SUPPORTED',
  'INTEGER_BEYOND_SAFE_RANGE', 'INTEGER_NEGATIVE_ZERO', 'INTEGER_NONCANONICAL', 'KEY_DUPLICATE',
  'KEY_NOT_STRING', 'LONE_SURROGATE_HIGH', 'MULTIPLE_DOCUMENTS_NOT_SUPPORTED', 'NESTING_LIMIT',
  'NODE_LIMIT', 'NUMERIC_TOKEN_REFUSED', 'TAB_CHARACTER_NOT_ADMITTED',
]);

const setBytes = read(SET_PATH);
const set = JSON.parse(setBytes.toString('utf8'));
const cases = set.cases;

/* The set stores only a generator spec for the resource-limit rows, so the twin has to build the
   same bytes ZARC's twin built. These three shapes are the whole generator vocabulary. */
function generatedText(spec) {
  const [kind, argument] = spec.split(':');
  if (kind === 'oversize') return `a: ${'x'.repeat(MAX_BYTES + 8)}\n`;
  const count = Number(argument);
  assert.ok(Number.isFinite(count), `${CLAUSE}: unparseable generator spec ${spec}`);
  if (kind === 'nest') {
    let text = '';
    for (let level = 0; level < count; level += 1) text += `${'  '.repeat(level)}k${level}:\n`;
    return `${text}${'  '.repeat(count)}v: 1\n`;
  }
  if (kind === 'keys') {
    let text = '';
    for (let index = 0; index < count; index += 1) text += `k${index}: 1\n`;
    return text;
  }
  assert.fail(`${CLAUSE}: unknown generator ${spec}`);
  return '';
}

function materialise(node) {
  if (node.kind === 'text') return node.text;
  if (node.kind === 'codepoints') return String.fromCharCode(...node.codepoints);
  return generatedText(node.spec);
}

/* A row whose input carries a lone surrogate has no UTF-8 scalar form -- which is exactly what
   core.md:24 refuses -- so its digest is taken over the compact JSON array of UTF-16 code units the
   row spells out, matching the ZARC twin byte for byte. */
function digestOf(node) {
  const payload = node.kind === 'codepoints'
    ? `[${node.codepoints.join(',')}]`
    : node.kind === 'generated' ? '' : node.text;
  return sha256(Buffer.from(payload, 'utf8'));
}

/* Studio's read path is two stages, and the set's expectations are stage-aware: the controlled
   reader refuses dialect constructs, and the canonical walk refuses tree-shape limits. Both belong
   to "reading a candidate document", so the twin runs them in that order and reports whichever
   stage refused. */
function measure(text) {
  let value;
  try {
    value = parseControlledYaml(text);
  } catch (error) {
    return {outcome: 'REFUSE', stage: 'READER', code: error.code ?? null, value: null, error};
  }
  try {
    canonicalBytes(value);
  } catch (error) {
    return {outcome: 'REFUSE', stage: 'CANONICAL_WALK', code: error.code ?? null, value, error};
  }
  return {outcome: 'ACCEPT', stage: '', code: null, value, error: null};
}

const depthOf = value => {
  let depth = 0;
  let frontier = [value];
  while (frontier.length) {
    const next = [];
    for (const node of frontier) {
      if (node && typeof node === 'object') next.push(...Object.values(node));
    }
    if (next.length) depth += 1;
    frontier = next;
  }
  return depth;
};

test('the refusal set is the shared bytes and not a local copy of them', () => {
  assert.equal(sha256(setBytes), SET_SHA256, `${CLAUSE}: these bytes are not the shared set`);
  assert.equal(setBytes.length, SET_BYTES, `${CLAUSE}: the shared set changed size`);
  assert.equal(set.schema, SET_SCHEMA, `${CLAUSE}: a different schema is a different document`);
  assert.equal(cases.length, CASE_COUNT, `${CLAUSE}: the case count is pinned by both twins`);
  assert.equal(set.authority.clause, CLAUSE_SOURCE, `${CLAUSE}: the authority clause moved`);
  assert.equal(set.authority.commit, CANDIDATE_COMMIT,
    `${CLAUSE}: the set must cite the frozen candidate revision, not a moving branch`);
  assert.equal(set.counts.cases, CASE_COUNT, `${CLAUSE}: the counts block disagrees with the rows`);
  assert.equal(set.counts.mandated_classes, 12, `${CLAUSE}: twelve mandated classes are recorded`);
  assert.equal(set.counts.divergent_rows, DIVERGENT_IDS.length, `${CLAUSE}: the divergence count moved`);
  assert.equal(set.mandated_classes.length, 12, `${CLAUSE}: each mandated class must be spelled out`);
});

test('the companion JSON leg is the same frozen vector set ZARC reads', () => {
  assert.equal(set.companion.path, VECTORS_PATH, `${CLAUSE}: the companion pointer moved`);
  assert.equal(sha256(read(VECTORS_PATH)), VECTORS_SHA256,
    `${CLAUSE}: the JSON leg of this clause is byte-pinned in both repositories`);
});

test('every recorded input digest reproduces from the bytes this suite reads', () => {
  for (const row of cases) {
    if (row.input.kind === 'generated') {
      assert.ok(row.input.spec.startsWith('oversize:')
        || /^[a-z]+:\d+$/.test(row.input.spec), `${row.id}: generator spec shape`);
      continue;
    }
    assert.equal(digestOf(row.input), row.input.sha256,
      `${row.id}: the row's bytes drifted from the digest it claims`);
  }
});

test('each row is refused or accepted exactly as the set records for this reader', () => {
  const problems = [];
  for (const row of cases) {
    const measured = measure(materialise(row.input));
    const expected = row.expect.studio;
    if (measured.outcome !== expected.outcome) {
      problems.push(`${row.id} (${row.class}): recorded ${expected.outcome}, measured `
        + `${measured.outcome}${measured.error ? ` via ${measured.error.message}` : ''}`);
      continue;
    }
    if (expected.outcome === 'REFUSE' && measured.code !== expected.code) {
      problems.push(`${row.id}: refused with ${measured.code}, the set names ${expected.code}`);
      continue;
    }
    if (!REFUSAL_CODES.includes(measured.code) && measured.outcome === 'REFUSE') {
      problems.push(`${row.id}: ${measured.code} is outside this engine's pinned vocabulary`);
      continue;
    }
    if ('value' in expected) {
      const actual = JSON.parse(JSON.stringify(measured.value));
      if (JSON.stringify(actual) !== JSON.stringify(expected.value)) {
        problems.push(`${row.id}: accepted a different document than the set records`);
      }
    }
    if (expected.check === 'shape') {
      if (depthOf(measured.value) !== YAML_MAX_DEPTH) {
        problems.push(`${row.id}: admitted at depth ${depthOf(measured.value)}, the ceiling is `
          + `${YAML_MAX_DEPTH}`);
      }
      if (MAX_DEPTH !== YAML_MAX_DEPTH) {
        problems.push(`${row.id}: the reader and the canonical walk disagree on the depth ceiling`);
      }
    }
  }
  assert.deepEqual(problems, [], `${CLAUSE}: ${problems.length} row(s) diverge from the set`);
});

test('the admitted rows admit a document and not an accident', () => {
  const accepted = cases.filter(row => row.expect.studio.outcome === 'ACCEPT');
  assert.equal(accepted.length, 8, `${CLAUSE}: eight rows are admitted by this reader`);
  for (const row of accepted) {
    const measured = measure(materialise(row.input));
    assert.equal(measured.outcome, 'ACCEPT', `${row.id}: admitted at authoring, refused now`);
    assert.ok(measured.value !== null && measured.value !== undefined,
      `${row.id}: an acceptance must produce a document`);
    assert.ok(sha256(Buffer.from(JSON.stringify(measured.value), 'utf8')).length === 64,
      `${row.id}: the accepted document must be serialisable`);
  }
  /* `y`, `yes`, `on` and `~` stay text here, which is the measured divergence from a permissive
     YAML 1.1 reader and the reason the frozen example digests reproduce at all. */
  const spellings = cases.find(row => row.id === 'Y-ACC-03');
  assert.deepEqual(spellings.expect.studio.value,
    {t: true, f: false, n: null, tilde: '~', letter: 'y', affirmative: 'yes', stamp: '2026-12-19'},
    `${CLAUSE}: only lowercase true/false/null are implicitly interpreted`);
});

test('the resource limits refuse at the limit the clause records, not one step away', () => {
  const limits = cases.filter(row => row.class === 'REFERENCE_LIMIT');
  assert.equal(limits.length, 4, `${CLAUSE}: four reference-limit rows are recorded`);
  const below = limits.find(row => row.input.spec === 'nest:47');
  const at = limits.find(row => row.input.spec === 'nest:48');
  const nodes = limits.find(row => row.input.spec === 'keys:60000');
  const oversize = limits.find(row => row.input.spec.startsWith('oversize'));
  assert.equal(measure(materialise(below.input)).outcome, 'ACCEPT',
    `${CLAUSE}: one level below the depth ceiling must be admitted`);
  assert.equal(measure(materialise(at.input)).code, 'NESTING_LIMIT',
    `${CLAUSE}: the depth ceiling itself is the refusal`);
  assert.equal(measure(materialise(nodes.input)).code, 'NODE_LIMIT',
    `${CLAUSE}: the node ceiling is enforced by the canonical walk, not the reader`);
  assert.equal(measure(materialise(oversize.input)).code, 'DOCUMENT_TOO_LARGE',
    `${CLAUSE}: the byte ceiling is enforced before parsing`);
  assert.equal(MAX_BYTES, 1_048_576, `${CLAUSE}: 1 MiB is the recorded encoded-source limit`);
  assert.equal(MAX_NODES, 50_000, `${CLAUSE}: 50,000 is the recorded parsed-node limit`);
});

test('the two controlled readers disagree on exactly the recorded rows, and only there', () => {
  const divergent = cases
    .filter(row => row.expect.zarc.outcome !== row.expect.studio.outcome)
    .map(row => row.id);
  assert.deepEqual(divergent, DIVERGENT_IDS,
    `${CLAUSE}: a new disagreement between the readers is a finding, not a silent edit`);
  for (const id of divergent) {
    const row = cases.find(candidate => candidate.id === id);
    assert.equal(row.expect.zarc.outcome, 'ACCEPT', `${id}: both recorded divergences are ZARC-wide`);
    assert.equal(row.expect.studio.outcome, 'REFUSE', `${id}: this reader is the stricter side`);
    assert.equal(row.divergence.same_outcome, false, `${id}: the row must describe its own divergence`);
    assert.equal(measure(materialise(row.input)).outcome, 'REFUSE',
      `${id}: the stricter side is measured here, not recorded`);
  }
});

test('the refusal set cannot be quietly rewritten into a claim', () => {
  assert.equal(set.provenance.evidence_class, 'CLAUSE_DERIVED',
    `${CLAUSE}: this set is derived from the clause, never read from an upstream vector file`);
  assert.match(set.provenance.limits, /not conformance, not qualification and not product acceptance/,
    `${CLAUSE}: the limits travel with the document`);
  assert.match(set.provenance.not_generated_by, /^engineering\.tooling\.verification\./,
    `${CLAUSE}: the byte-frozen vector generator must stay named as a non-author`);
});

test('the code coverage of this suite is stated by the set itself', () => {
  const codes = new Set(REFUSAL_CODES);
  const used = new Set(cases
    .filter(row => row.expect.studio.outcome === 'REFUSE')
    .map(row => row.expect.studio.code));
  assert.equal(used.size, codes.size,
    `${CLAUSE}: the pinned vocabulary and the rows must name the same set of rules`);
  for (const code of used) assert.ok(codes.has(code), `${CLAUSE}: ${code} is not pinned`);
  const refused = cases.filter(row => row.expect.studio.outcome === 'REFUSE').length;
  assert.equal(refused, 37, `${CLAUSE}: thirty-seven rows are refused by this reader`);
});

test('no assertion here depends on a sibling checkout', () => {
  /* Spelled indirectly: the literal itself, written inline, would make this assertion about the
     file's own source text trip on its own string. */
  const sibling = ['..', '..', 'OAIF'].join('/');
  const own = readFileSync(fileURLToPath(new URL('tests/oaif200-yaml-refusals.test.mjs', ROOT)), 'utf8');
  assert.ok(!own.includes(sibling), 'a sibling path would resolve to a directory that does not exist');
  assert.ok(!/\bfetch\(|https?:/.test(own.replace(/zarc-labs\/ZARC/g, '')),
    'this suite must be offline and self-contained');
});
