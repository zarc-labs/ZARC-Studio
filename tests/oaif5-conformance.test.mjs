// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// The OAIF 5.0.0 conformance proof for the browser surface. Nothing here mocks a
// digest, seeds a fixture or replaces the corpus: the vectors are the vendored
// upstream bytes, the reader is studio/oaif5-authority.mjs, the engine is
// core/oaif-canonical.mjs, and the hasher is the platform WebCrypto implementation.
// A run that reports 35/35 has executed the same code the lab view executes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join, resolve, dirname} from 'node:path';
import {
  OAIF_AUTHORITY, OAIF_CARRIER_PINS, CARRIER_CONSUMER_CUTOVER, CARRIER_QUALIFICATION,
  corpus, payload, payloadBytes, payloadNames, checkCarrierPins,
} from '../studio/oaif5-authority.mjs';
import {
  scoreCorpus, scoreVector, describeScore, conformanceLimits, vectorProfileProblem,
} from '../studio/oaif5-conformance.mjs';
import {
  PINNED_OAIF_REVISION, PINNED_OAIF_TREE, OAIF_RELEASE, OAIF_INTERFACE_FORMAT,
  OAIF_CANONICAL_PROFILE, OAIF_CANONICAL_PROFILE_VERSION, OAIF_SCHEMA_ID_BASE,
} from '../core/oaif-revision.mjs';
import {sha256Hex} from '../core/oaif-canonical.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VENDORED = 'examples/oaif-5.0.0';
const readVendored = (relative) => readFileSync(join(ROOT, VENDORED, relative));
const index = () => JSON.parse(readFileSync(join(ROOT, VENDORED, 'index.json'), 'utf8'));

/* The carrier is only evidence if the bytes inside it are the bytes on disk. This
   leg is the one a hand-edited carrier cannot survive. */
test('every carried payload equals the vendored upstream file it claims', async () => {
  const rows = new Map(index().files.map((row) => [row.originPath, row]));
  const names = payloadNames();
  assert.equal(names.length, Object.keys(OAIF_CARRIER_PINS).length, 'pins cover exactly the payloads');
  assert.equal(names.filter((name) => name.startsWith('vector:OAIF-')).length, 35);
  assert.equal(names.filter((name) => name.startsWith('source:')).length, 19);
  for (const name of names) {
    const pin = OAIF_CARRIER_PINS[name];
    const disk = readVendored(pin.originPath);
    const carried = Buffer.from(payloadBytes(name));
    assert.deepEqual(carried, disk, 'carrier bytes drifted from the vendored file: ' + pin.originPath);
    assert.equal(carried.length, pin.bytes, 'byte pin is wrong for ' + pin.originPath);
    assert.equal(createHash('sha256').update(disk).digest('hex'), pin.sha256, 'sha pin is wrong for ' + pin.originPath);
    assert.equal(rows.get(pin.originPath).sha256, pin.sha256, 'the pin disagrees with the vendored index for ' + pin.originPath);
  }
  const report = await checkCarrierPins((bytes) => sha256Hex(bytes));
  assert.equal(report.payloads, names.length);
  assert.equal(report.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(report.qualification, 'NOT_RUN');
});

test('the carrier states one authority, and it is the single revision home', () => {
  assert.equal(OAIF_AUTHORITY.release, OAIF_RELEASE);
  assert.equal(OAIF_AUTHORITY.commit, PINNED_OAIF_REVISION);
  assert.equal(OAIF_AUTHORITY.tree, PINNED_OAIF_TREE);
  assert.equal(OAIF_AUTHORITY.interface_format, OAIF_INTERFACE_FORMAT);
  assert.equal(OAIF_AUTHORITY.canonical_profile, OAIF_CANONICAL_PROFILE);
  assert.equal(OAIF_AUTHORITY.canonical_profile_version, OAIF_CANONICAL_PROFILE_VERSION);
  assert.equal(OAIF_AUTHORITY.schema_id_namespace, OAIF_SCHEMA_ID_BASE);
  /* The axes stay distinct: a release number is not an interface token. */
  assert.notEqual(OAIF_AUTHORITY.release, OAIF_AUTHORITY.interface_format.split('/')[1]);
  assert.equal(OAIF_AUTHORITY.profiles.length, 19, 'the declared profile vocabulary is 19 profiles');
  assert.equal(OAIF_AUTHORITY.element_types.length, 15, 'the declared tensor element vocabulary is 15 types');
  assert.equal(conformanceLimits().maxSourceBytes, 1_048_576);
  assert.equal(conformanceLimits().maxNesting, 48);
  assert.equal(conformanceLimits().maxParsedNodes, 50_000);
});

test('the corpus the browser scores is the vendored 35-vector corpus, unaltered', () => {
  const {manifest, vectors} = corpus();
  const diskManifest = JSON.parse(readVendored('conformance/manifest.json').toString('utf8'));
  assert.deepEqual(manifest, diskManifest, 'the carried manifest is not the vendored manifest');
  assert.equal(manifest.counts.total, 35);
  assert.equal(vectors.length, 35);
  assert.deepEqual(vectors.map((row) => row.vector), diskManifest.vectors.map((row) => row.vector));
  const counts = (predicate) => vectors.filter(predicate).length;
  assert.equal(counts((row) => row.outcome === 'ACCEPT'), 22);
  assert.equal(counts((row) => row.outcome === 'REFUSE'), 13);
  assert.equal(counts((row) => row.reader === 'strict-json'), 33);
  assert.equal(counts((row) => row.reader === 'restricted-yaml'), 2);
  assert.equal(counts((row) => row.input.mode === 'inline_text'), 26);
  assert.equal(counts((row) => row.input.mode === 'tracked_file'), 6);
  assert.equal(counts((row) => row.input.mode === 'inline_hex'), 3);
  for (const row of diskManifest.vectors) {
    const file = readVendored('conformance/' + row.path);
    assert.equal(file.length, row.octets, 'manifest octet pin is wrong for ' + row.vector);
    assert.equal(createHash('sha256').update(file).digest('hex'), row.sha256, 'manifest digest pin is wrong for ' + row.vector);
    assert.deepEqual(JSON.parse(file.toString('utf8')), vectors.find((vector) => vector.vector === row.vector));
  }
});

test('all 35 vectors score PASS against the real engine, with no mock in the path', async () => {
  const score = await scoreCorpus();
  assert.equal(score.vectors, 35);
  assert.equal(score.failed, 0, 'failing vectors: ' + score.failing.join(', '));
  assert.equal(score.passed, 35);
  assert.equal(score.all_pass, true);
  assert.equal(score.accept_scored, 22);
  assert.equal(score.refuse_scored, 13);
  assert.equal(score.profile, OAIF_CANONICAL_PROFILE);
  assert.equal(score.profile_version, OAIF_CANONICAL_PROFILE_VERSION);
  assert.equal(score.carrier.payloads, payloadNames().length);
  for (const row of score.results) {
    assert.equal(row.result, 'PASS', row.vector + ' did not pass');
    assert.ok(row.checks.length, row.vector + ' passed without scoring a single check');
    assert.ok(row.checks.every((check) => check.pass), row.vector + ' reports a failing check as PASS');
    assert.equal(row.consumer_cutover, CARRIER_CONSUMER_CUTOVER);
    assert.equal(row.qualification, CARRIER_QUALIFICATION);
  }
  assert.match(describeScore(score), /35\/35 vectors matched/);
  assert.match(describeScore(score), /consumer_cutover NOT_AUTHORIZED, qualification NOT_RUN/);
});

/* A runner that ignores its expectations also reports 35/35. These legs make the
   digest load-bearing: a constant hash cannot reproduce the pins or the vectors. */
test('the digest is consumed, not assumed: a fake SHA-256 cannot reproduce the pins', async () => {
  await assert.rejects(() => scoreCorpus({digestHex: async () => '0'.repeat(64)}), /drifted from its authority pin/);
  const {vectors} = corpus();
  const row = await scoreVector(vectors.find((vector) => vector.vector === 'OAIF-CAN-001'), {digestHex: async () => '0'.repeat(64)});
  assert.equal(row.result, 'FAIL', 'a constant digest changed nothing, so no leg depends on it');
  assert.deepEqual(row.checks.filter((check) => !check.pass).map((check) => check.name), ['sha256']);
});

test('a tampered expectation turns that vector leg red and leaves the others green', async () => {
  const {vectors} = corpus();
  /* Each entry names the leg the tamper must turn red, so a runner that fails an
     unrelated leg, or fails nothing, cannot pass this test by accident. */
  const tamper = [
    ['OAIF-CAN-001', 'sha256', (row) => { row.expected.sha256 = flipHex(row.expected.sha256); }],
    ['OAIF-CAN-007', 'canonical_text', (row) => { row.expected.canonical_text += ' '; }],
    ['OAIF-CAN-013', 'octets', (row) => { row.expected.octets += 1; }],
    ['OAIF-CAN-021', 'canonical_hex', (row) => { row.expected.canonical_hex = flipHex(row.expected.canonical_hex); }],
    ['OAIF-CAN-022', 'canonical_text', (row) => { row.expected.canonical_text = '{}'; }],
    ['OAIF-REF-001', 'message_contains', (row) => { row.expected.refusal.message_contains = 'a phrase upstream never writes'; }],
    ['OAIF-REF-012', 'stage', (row) => { row.expected.refusal.stage = 'some-later-stage'; }],
    ['OAIF-REF-013', 'message_contains', (row) => { row.expected.refusal.message_contains = ''; }],
  ];
  const digestHex = (bytes) => sha256Hex(bytes);
  for (const [id, leg, change] of tamper) {
    const original = vectors.find((row) => row.vector === id);
    assert.ok(original, 'the corpus no longer holds ' + id);
    const untouched = await scoreVector(original, {digestHex});
    assert.equal(untouched.result, 'PASS', id + ' fails even untampered, so this leg would prove nothing');
    const poisoned = structuredClone(original);
    change(poisoned);
    const row = await scoreVector(poisoned, {digestHex});
    assert.equal(row.result, 'FAIL', id + ' still passed after ' + leg + ' was tampered');
    const red = row.checks.filter((check) => !check.pass);
    assert.deepEqual(red.map((check) => check.name), [leg], id + ': the red leg is not ' + leg);
    const expectedAfter = original.outcome === 'REFUSE' ? poisoned.expected.refusal[leg] : poisoned.expected[leg];
    assert.deepEqual(red[0].expected, expectedAfter, id + ': the red leg does not name the tampered expectation');
  }
  const whole = await scoreCorpus();
  assert.equal(whole.failed, 0, 'the in-memory tampering leaked into the corpus the runner reloads');
});

/* One hex digit, changed: the smallest edit that cannot leave the value intact.
   Used for both a 64-digit digest and a variable-length canonical hex. */
function flipHex(hex) {
  assert.match(hex, /^[0-9a-f]{2,}$/);
  const first = hex[0] === '0' ? '1' : '0';
  return first + hex.slice(1);
}

test('a vector that claims another profile is refused before any byte is canonicalised', () => {
  const {vectors} = corpus();
  const foreign = structuredClone(vectors[0]);
  foreign.profile = 'oaif-canonical-json/0';
  assert.match(String(vectorProfileProblem(foreign)), /is not the carried profile/);
  const badReader = structuredClone(vectors[0]);
  badReader.reader = 'lenient-json';
  assert.match(String(vectorProfileProblem(badReader)), /unknown reader/);
  const badMode = structuredClone(vectors[0]);
  badMode.input = {mode: 'socket'};
  assert.match(String(vectorProfileProblem(badMode)), /unknown input mode/);
  assert.equal(vectorProfileProblem(vectors[0]), null, 'an untampered vector must not be refused');
});

test('the refusal the corpus pins is the refusal the engine throws, at the pinned stage', async () => {
  const {vectors} = corpus();
  const refusals = vectors.filter((row) => row.outcome === 'REFUSE');
  assert.equal(refusals.length, 13);
  for (const vector of refusals) {
    assert.equal(vector.expected.refusal.stage, 'read-or-canonicalise', vector.vector + ': the corpus pins another stage');
    let thrown = null;
    try {
      await scoreVector(vector, {digestHex: (bytes) => sha256Hex(bytes)});
    } catch (error) {
      thrown = error;
    }
    assert.equal(thrown, null, vector.vector + ' ' + vector.title + ': the runner threw instead of reporting a refusal');
    const row = await scoreVector(vector, {digestHex: (bytes) => sha256Hex(bytes)});
    assert.equal(row.result, 'PASS', vector.vector + ': ' + JSON.stringify(row.checks.filter((check) => !check.pass)));
    assert.ok(row.produced?.message, vector.vector + ': the report carries no refusal message');
    assert.equal(row.produced.stage, 'read-or-canonicalise');
    assert.match(row.produced.message, new RegExp(vector.expected.refusal.message_contains.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});
