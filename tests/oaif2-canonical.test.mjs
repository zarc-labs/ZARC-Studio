// SPDX-License-Identifier: Apache-2.0
// Proves the Node canonical core agrees with the two other implementations of
// the OAIF 2.0.0 canonical form on the frozen candidate's own vectors.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { digestHex, canonicalBytes, assertSurrogateFree, InvalidContract } from '../core/oaif2-canonical.mjs';
import { parseYamlSubset } from '../core/oaif2-yaml-subset.mjs';

const dec = new TextDecoder('utf8');
const txt = (b) => dec.decode(b instanceof Uint8Array ? b : Buffer.from(b));
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..');
const REFERENCE = process.env.OAIF2_REFERENCE || 'C:/workspace/scratch/oaif200-ref';
const AUTHORITY = process.env.ZARC_AUTHORITY
  || 'C:/workspace/wt/zarc-oaif2/docs/governance/oaif-2-0-0-candidate-pin.json';

const haveVectors = existsSync(AUTHORITY) && existsSync(join(REFERENCE, 'examples'));
const pin = haveVectors ? JSON.parse(readFileSync(AUTHORITY, 'utf8')) : null;
const read = (rel) => readFileSync(join(REFERENCE, rel));

// Vendored so the golden vectors run on any checkout. A suite that only bites when a
// sibling tree happens to be present is the fail-open pattern this migration exists to end.
const FIXTURE = JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'oaif200', 'golden-vectors.json'), 'utf8'));

test('the vendored fixture is the pinned upstream bytes, not a transcription', async () => {
  assert.equal(FIXTURE.schema, 'zarc-studio.oaif-golden-vectors/1');
  assert.equal(FIXTURE.vectors.length, 13);
  for (const row of FIXTURE.vectors) {
    const buf = Buffer.from(row.source, 'utf8');
    assert.equal(buf.length, row.bytes, row.path);
    assert.equal(createHash('sha256').update(buf).digest('hex'), row.source_sha256, row.path);
    assert.equal(await digestHex(parseYamlSubset(row.source)), row.semantic_digest, row.path);
  }
});

test('consumer pin derives its status from the ZARC authority record', (t) => {
  const local = JSON.parse(readFileSync(join(REPO, 'docs', 'oaif-2-0-0-consumer-pin.json'), 'utf8'));
  assert.equal(local.schema, 'zarc-studio.oaif-consumer-pin/1');
  assert.equal(local.authority.pin_repository, 'zarc-labs/ZARC');
  assert.equal(local.authority.pin_path, 'docs/governance/oaif-2-0-0-candidate-pin.json');
  assert.equal(local.referenced_revision, FIXTURE.upstream_revision);
  assert.equal(local.status.derived, true);
  if (!haveVectors) {
    t.skip('ZARC authority record not present in this checkout, so its derivation cannot be compared');
    return;
  }
  assert.equal(local.referenced_revision, pin.upstream.revision);
});

// The 0.1.0 review pin is an audited, byte-pinned authority record:
// docs/governance/prog-c/C10-ownership.json lists it under pre_existing_audited and
// docs/oaif-2.0.0-candidate-reference.json `legacy_pin_defect.why_not_edited` records that
// the file is "left byte-identical" and that the reference document IS the corrective
// record. So the supersession of its 2.0.0 claims is asserted where it is actually
// recorded, and the pin itself is pinned here as unedited: an earlier revision of this
// test demanded a `superseded_by` key inside the pin, which made the audit record and the
// authority file contradict each other. Removing that demand is not a relaxation: the
// digest, blob, size and pointer-free assertions below are what a silent edit would trip.
test('the superseded 0.1.0 pin keeps its historical claims auditable', () => {
  const bytes = readFileSync(join(REPO, 'docs', 'oaif-review-pin.json'));
  const legacy = JSON.parse(bytes.toString('utf8'));
  assert.equal(legacy.candidate_version, '0.1.0-candidate.1');
  assert.equal(legacy.status, 'REVIEW_ONLY');
  assert.equal(legacy.normative_admission, false);
  assert.equal(legacy.superseded_by, undefined,
    'the forbidden-and-untouched pin must not carry a pointer added from this side; the supersession lives in the reference document');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),
    '02e6bb82d36618d94f8b161e03f3f377264ea65ced6e688ab5f476e72af7abe1');
  assert.equal(bytes.length, 564);
  const reference = JSON.parse(readFileSync(join(REPO, 'docs', 'oaif-2.0.0-candidate-reference.json'), 'utf8'));
  assert.equal(reference.legacy_pin_defect.disposition, 'RETAINED_BYTE_IDENTICAL_AS_HISTORICAL_RECORD');
  assert.equal(reference.legacy_pin_defect.pin_document_sha256,
    '02e6bb82d36618d94f8b161e03f3f377264ea65ced6e688ab5f476e72af7abe1');
  assert.match(reference.legacy_pin_defect.superseded_by,
    /^docs\/oaif-2\.0\.0-candidate-reference\.json for all 2\.0\.0 candidate consumption/,
    'the corrective record must name itself as the supersession, not the pinned authority file');
});

test('consumer pin is not a byte-for-byte copy of the ZARC authority record', (t) => {
  if (!haveVectors) {
    t.skip('ZARC authority record not present, so cross-repo blob identity cannot be measured');
    return;
  }
  const local = readFileSync(join(REPO, 'docs', 'oaif-2-0-0-consumer-pin.json'));
  const upstream = readFileSync(AUTHORITY);
  assert.notEqual(createHash('sha256').update(local).digest('hex'),
    createHash('sha256').update(upstream).digest('hex'),
    'an identical cross-repo blob trips the duplication gate');
});

test('all 13 pinned examples canonicalize to upstream semantic digests', { skip: !haveVectors && 'no vectors' }, async () => {
  const entries = Object.entries(pin.contract_digests);
  assert.equal(entries.length, 13);
  for (const [path, expected] of entries) {
    assert.equal(await digestHex(parseYamlSubset(read(path).toString('utf8'))), expected, path);
  }
});

test('canonical bytes exclude the trailing LF that the file form adds', async () => {
  const body = canonicalBytes({ a: 1 });
  assert.notEqual(body[body.length - 1], 0x0a, 'canonical bytes must not carry the LF');
  assert.equal(await digestHex({ a: 1 }), createHash('sha256').update(body).digest('hex'));
});

test('keys sort by unicode code point', async () => {
  const bytes = canonicalBytes({ 'é': 3, 'ä': 4, a: 2, Z: 1 });
  assert.equal(txt(bytes), '{"Z":1,"a":2,"ä":4,"é":3}');
});

test('astral keys order by code point, not utf-16 code unit', async () => {
  const a = canonicalBytes({ '\u{1F600}': 1, '\u{1F4A9}': 2 });
  const b = canonicalBytes({ '\u{1F4A9}': 2, '\u{1F600}': 1 });
  assert.equal(txt(a), '{"\u{1F4A9}":2,"\u{1F600}":1}');
  assert.equal(txt(a), txt(b));
});

test('lone surrogates are refused rather than well-formed', () => {
  for (const value of ['\ud800', 'x\udfff']) {
    assert.throws(() => assertSurrogateFree(value), InvalidContract, JSON.stringify(value));
  }
});

test('non-integer structural numbers are refused', () => {
  for (const value of [1.5, 0.1, -2.75]) {
    assert.throws(() => canonicalBytes({ n: value }), InvalidContract, String(value));
  }
});

test('array order changes the digest while object order does not', async () => {
  assert.notEqual(txt(canonicalBytes({ l: [1, 2] })), txt(canonicalBytes({ l: [2, 1] })));
  assert.equal(txt(canonicalBytes({ x: 1, y: 2 })), txt(canonicalBytes({ y: 2, x: 1 })));
});

test('yaml numeric tokens that are not structural integers are refused', () => {
  for (const source of ['n: 1.5\n', 'n: 1e3\n', 'n: +5\n', 'n: 007\n']) {
    assert.throws(() => parseYamlSubset(source), InvalidContract, source.trim());
  }
});

test('ambiguous yaml scalars stay strings rather than being coerced', () => {
  for (const [source, value] of [['n: 1_000\n', '1_000'], ['n: 0x10\n', '0x10'], ['n: yes\n', 'yes']]) {
    assert.deepEqual(parseYamlSubset(source), { n: value });
  }
});

test('restricted yaml refuses structure outside the subset', () => {
  for (const [label, source] of Object.entries({
    tab: 'a:\n\tb: 1\n', anchor: 'a: &x 1\n', alias: 'a: *x\n', tag: 'a: !!str 1\n',
  })) {
    assert.throws(() => parseYamlSubset(source), InvalidContract, label);
  }
});
