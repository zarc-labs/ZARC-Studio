/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs */
// WP13 paired matrix, row (b): a declaration authored by Studio's own code, read back through the
// Studio half of the ZARC admission contract — the author tool, the envelope reader, and the pin that
// a verdict read back is never an approval.
//
// FIXTURES. The base/edited pair is REAL: it comes from `tools/wp13-author-declaration.mjs`, which
// reads the SHA-256-pinned vendored declaration and refuses to emit if the pin has drifted. The
// admission envelope is NOT real: ZARC is not checked out for this suite, so every envelope below is
// a *contract fixture authored from the agreed field list* (schema, base_digest, edited_digest,
// changed_paths, intended_changes, unintended_changes, stable_unrelated, dispositions, refusals,
// conformance_claim, production_default_changed, release). Assertions here are about how STUDIO
// behaves on such an envelope. Nothing here claims what ZARC does, and no expected ZARC result was
// invented to make a pleasant assertion — where a ZARC status appears, it appears only to pin how
// Studio maps it, and the mapping is stated in studio/oaif5-admission-pair.mjs.
//
// HONESTY BOUNDARY: `authoritative: false` is the load-bearing assertion in this file. Parsing a
// verdict is not an approval, a conformance claim, a sign-off or a qualification.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalBytes} from '../core/oaif-canonical.mjs';
import {
  parseZarcAdmission, ADMISSION_SCHEMA, STUDIO_ADMITTED_STATUSES, ENVELOPE_NO_DIGEST,
} from '../studio/oaif5-admission-pair.mjs';
import {Oaif5Refusal} from '../studio/oaif5-contract.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = join(ROOT, 'examples/oaif-5.0.0');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

const authored = JSON.parse(execFileSync(process.execPath, ['tools/wp13-author-declaration.mjs'],
  {cwd: ROOT, encoding: 'utf8'}));
/* The pinned source, read here rather than trusted from the tool's word. */
const pinned = JSON.parse(readFileSync(join(VENDOR, 'examples/temperature.json'), 'utf8'));
const digestOf = (doc) => sha(canonicalBytes(doc));
const baseDigest = digestOf(authored.base);
const editedDigest = digestOf(authored.edited);

/** A contract fixture authored from the agreed field list, not a captured ZARC verdict. */
const disposition = (status = 'VALID_CANDIDATE') => ({
  status, kind: 'declaration', errors: [], findings: [], semantic_rules: [],
  conformance_claim: 'NONE', partial_conformance: false,
});
const envelope = () => ({
  schema: ADMISSION_SCHEMA,
  base_digest: baseDigest,
  edited_digest: editedDigest,
  changed_paths: ['members.temperature.range[1]'],
  intended_changes: ['members.temperature.range[1]'],
  unintended_changes: [],
  stable_unrelated: true,
  dispositions: {base: disposition(), edited: disposition()},
  refusals: [],
  conformance_claim: 'NONE',
  production_default_changed: false,
  release: '5.0.0',
});

/* ------------------------------------------------------------------ the author, proved independently */

const text = (doc) => new TextDecoder().decode(canonicalBytes(doc));
const joinPath = (parts) => parts.reduce((a, p) => (p.startsWith('[') ? a + p : a ? a + '.' + p : p), '');

test('wp13-b the author reads the pinned corpus and its base IS that pinned document', () => {
  /* Lineage, re-derived here: the canonical bytes of the tool's base equal the canonical bytes of the
     file read straight off disk, which index.json pins. */
  assert.equal(text(authored.base), text(pinned), "the author's base is not the vendored pinned declaration");
  const index = JSON.parse(readFileSync(join(VENDOR, 'index.json'), 'utf8'));
  const pin = index.files.find((row) => row.originPath === 'examples/temperature.json');
  assert.ok(pin?.sha256, 'the vendored index states no pin for examples/temperature.json');
  assert.equal(sha(readFileSync(join(VENDOR, 'examples/temperature.json'))), pin.sha256,
    'the vendored source drifted from its index pin');
  assert.equal(authored.source, 'examples/oaif-5.0.0/examples/temperature.json', 'the author misstates its source');
  assert.equal(authored.schema, 'zarc-pair/1', 'the author emits the wrong pair schema');
});

test('wp13-b base and edited differ at exactly the position the author declares', () => {
  /* Not the author's word: the difference is recomputed here with Studio's own canonicaliser plus an
     independent leaf walk, and the two methods have to agree with the declared change list. */
  assert.notEqual(text(authored.base), text(authored.edited), 'canonicalBytes found no difference at all');
  assert.deepEqual(authored.intended_changes.length, 1, 'this row authors exactly one deliberate change');
  const differs = leafDiff(authored.base, authored.edited);
  assert.deepEqual(differs, authored.intended_changes,
    'the pair differs at ' + JSON.stringify(differs) + ' but the author declares ' + JSON.stringify(authored.intended_changes));
  /* And the canonical form isolates that one change: only one line differs, and it is the declared one. */
  assert.match(text(authored.edited), /"range":\["-40","105"\]/, 'the edit is not present in canonical form');
  assert.match(text(authored.base), /"range":\["-40","85"\]/, 'the base was edited in place');
});

/** Every leaf position that differs, walked here rather than imported from the tool. */
function leafDiff(before, after, at = [], acc = []) {
  if (before === after) return acc;
  const plain = (v) => typeof v === 'object' && v !== null;
  if (Array.isArray(before) || Array.isArray(after)) {
    if (!Array.isArray(before) || !Array.isArray(after)) acc.push(joinPath(at));
    else before.forEach((row, i) => leafDiff(row, after[i], [...at, '[' + i + ']'], acc));
    return acc;
  }
  if (!plain(before) || !plain(after)) acc.push(joinPath(at));
  else for (const key of new Set([...Object.keys(before), ...Object.keys(after)]).values()) {
    if (!Object.hasOwn(before, key) || !Object.hasOwn(after, key)) acc.push(joinPath([...at, key]));
    else leafDiff(before[key], after[key], [...at, key], acc);
  }
  return acc;
}

test('wp13-b the author emits data only and carries no verdict of any kind', () => {
  assert.deepEqual(Object.keys(authored).sort(), ['base', 'edited', 'intended_changes', 'schema', 'source']);
  /* The purity claim made concrete: no status, digest, disposition or conformance word appears. */
  const flat = JSON.stringify(authored).toLowerCase();
  for (const banned of ['verdict', 'conformance', '"status"', 'accepted', 'admitted', 'sha256', 'digest']) {
    assert.ok(!flat.includes(banned), 'the author output carries the verdict-shaped token ' + banned);
  }
});

test('wp13-b Studio itself structurally admits both sides of the authored pair', async () => {
  /* Studio's own admission, run on the authored data — this is what makes the pair worth sending.
     It is NOT the ZARC verdict and does not stand in for one. */
  const {openOaifContract} = await import('../studio/oaif5-contract.mjs');
  for (const [side, doc] of [['base', authored.base], ['edited', authored.edited]]) {
    const info = (await openOaifContract(new TextEncoder().encode(JSON.stringify(doc)))).inspect();
    assert.equal(info.status, 'ACCEPTED', 'Studio does not structurally admit its own ' + side);
    assert.equal(info.consumer_cutover, 'NOT_AUTHORIZED', 'a structural pass claimed a cutover');
    assert.equal(info.qualification, 'NOT_RUN', 'a structural pass claimed a qualification');
  }
});

/* ------------------------------------------------------------------ the reader, on a contract fixture */

test('wp13-b a contract-fixture envelope parses and reports the pair stable-and-unrelated', () => {
  const view = parseZarcAdmission(envelope());
  assert.equal(view.stableUnrelated, true, 'the round trip lost the stable-unrelated report');
  assert.deepEqual(view.unintendedChanges, []);
  assert.equal(view.refusalCount, 0);
  assert.equal(view.baseDigest, baseDigest, 'the reader did not carry the base digest through');
  assert.equal(view.editedDigest, editedDigest, 'the reader did not carry the edited digest through');
  assert.deepEqual(view.changedPaths, ['members.temperature.range[1]']);
  assert.equal(view.accepted, false, 'a ZARC candidate status was read as a Studio admission');
  assert.equal(view.editedStatus, 'VALID_CANDIDATE', 'the verbatim ZARC status was not preserved');
});

test('wp13-b the reader accepts an envelope as JSON text or as an object, identically', () => {
  const asText = parseZarcAdmission(JSON.stringify(envelope()));
  assert.deepEqual({...asText}, {...parseZarcAdmission(envelope())}, 'text and object inputs disagree');
});

test('wp13-b reading a verdict back is never an approval, and never claims conformance', () => {
  /* THE mandatory pin. Every field a reader might mistake for clearance says otherwise, including on
     the most favourable envelope the contract allows. */
  const happy = parseZarcAdmission(envelope());
  assert.equal(happy.authoritative, false, 'a parsed verdict presented itself as authoritative');
  assert.equal(happy.conformanceClaim, 'NONE', 'a parsed verdict carried a conformance claim');
  const friendliest = envelope();
  friendliest.dispositions.edited.status = 'ACCEPTED';
  const promoted = parseZarcAdmission(friendliest);
  assert.equal(promoted.authoritative, false, 'an accepted status promoted the read-back to authority');
  assert.equal(promoted.conformanceClaim, 'NONE', 'an accepted status smuggled a conformance claim');
  assert.equal(Object.isFrozen(promoted), true, 'the product view is mutable and so can be edited into an approval');
});

test('wp13-b accepted is Studio vocabulary only; ZARC statuses are mapped, never equated', () => {
  /* The mapping is stated, and both directions are pinned so it cannot drift into an equation. */
  assert.deepEqual([...STUDIO_ADMITTED_STATUSES], ['ACCEPTED', 'ADMITTED_DECLARATION_MEMBER']);
  for (const status of ['VALID_CANDIDATE', 'SEMANTIC_FINDINGS', 'INVALID', 'REFUSED']) {
    const env = envelope();
    env.dispositions.edited.status = status;
    const view = parseZarcAdmission(env);
    assert.equal(view.accepted, false, 'ZARC ' + status + ' was read as a Studio admission');
    assert.equal(view.editedStatus, status, status + ' was not preserved verbatim');
  }
  for (const status of STUDIO_ADMITTED_STATUSES) {
    const env = envelope();
    env.dispositions.edited.status = status;
    assert.equal(parseZarcAdmission(env).accepted, true, 'Studio status ' + status + ' did not read as accepted');
  }
  assert.deepEqual([...new Set(STUDIO_ADMITTED_STATUSES)].filter((s) => ['VALID_CANDIDATE',
    'SEMANTIC_FINDINGS', 'INVALID', 'REFUSED'].includes(s)), [], 'the two vocabularies are no longer disjoint');
});

/* ------------------------------------------------------------------ every refusal branch, with controls */

test('wp13-b an absent or unknown schema identifier refuses, and its presence parses', () => {
  const absent = envelope();
  delete absent.schema;
  assert.throws(() => parseZarcAdmission(absent), (e) => e instanceof Oaif5Refusal && e.type === 'MISSING_REQUIRED_FIELD'
    && e.field === 'schema', 'an envelope without a schema parsed');
  const wrong = envelope();
  wrong.schema = 'zarc-admission/2';
  assert.throws(() => parseZarcAdmission(wrong), (e) => e instanceof Oaif5Refusal && e.type === 'OUT_OF_DECLARED_BOUNDS'
    && e.field === 'schema', 'an unknown schema parsed');
  /* CONTROL */
  assert.equal(parseZarcAdmission(envelope()).authoritative, false);
});

test('wp13-b each change list must be an array of strings, and each one parses when correct', () => {
  for (const key of ['changed_paths', 'intended_changes', 'unintended_changes']) {
    const missing = envelope();
    delete missing[key];
    assert.throws(() => parseZarcAdmission(missing), (e) => e instanceof Oaif5Refusal
      && e.type === 'MISSING_REQUIRED_FIELD' && e.field === key, key + ': absent list parsed');
    const nonArray = envelope();
    nonArray[key] = 'members.temperature';
    assert.throws(() => parseZarcAdmission(nonArray), (e) => e instanceof Oaif5Refusal
      && e.type === 'INVALID_SYNTAX' && e.field === key, key + ': non-array list parsed');
    const nonString = envelope();
    nonString[key] = [{path: 'members.temperature'}];
    assert.throws(() => parseZarcAdmission(nonString), (e) => e instanceof Oaif5Refusal
      && e.type === 'INVALID_SYNTAX' && e.field === key + '[0]', key + ': non-string entry parsed');
    /* CONTROL: the untouched envelope states all three as arrays of strings, and each one survives
       into the view as an array. Without this the refusals above could be firing on anything at all. */
    const control = parseZarcAdmission(envelope());
    const viewKey = {changed_paths: 'changedPaths', intended_changes: 'intendedChanges',
      unintended_changes: 'unintendedChanges'}[key];
    assert.ok(Array.isArray(control[viewKey]), key + ': the control view lost ' + viewKey);
    assert.deepEqual(control[viewKey], envelope()[key], key + ': the control list did not survive intact');
  }
});

test('wp13-b a digest that is not 64-character lower-case hex refuses, and a real one parses', () => {
  for (const key of ['base_digest', 'edited_digest']) {
    for (const bad of ['A'.repeat(64), 'f'.repeat(63), 'f'.repeat(65), '', 'z'.repeat(64), null, 42]) {
      const env = envelope();
      env[key] = bad;
      assert.throws(() => parseZarcAdmission(env), (e) => e instanceof Oaif5Refusal
        && e.type === 'INVALID_SYNTAX' && e.field === key, key + ': ' + JSON.stringify(bad) + ' parsed');
    }
    const absent = envelope();
    delete absent[key];
    assert.throws(() => parseZarcAdmission(absent), (e) => e instanceof Oaif5Refusal
      && e.type === 'MISSING_REQUIRED_FIELD', key + ': an absent digest parsed');
    /* CONTROL: the digests this suite actually computed from the authored pair parse. */
    const view = parseZarcAdmission(envelope());
    assert.equal(key === 'base_digest' ? view.baseDigest : view.editedDigest, sha(canonicalBytes(
      key === 'base_digest' ? authored.base : authored.edited)), key + ': control digest did not survive');
    assert.equal(key === 'base_digest' ? view.hasBaseDigest : view.hasEditedDigest, true,
      key + ': a real hex digest was reported as absent');
  }
});

/* ------------------------------------------------- the producer's no-digest sentinel: reported, not thrown */

test('wp13-b the no-digest sentinel is the producer value measured at ZARC contracts.py:187', () => {
  /* Cross-repo contract value pinned literally: if Studio's constant drifts from the token ZARC emits
     (`_UNCANONICAL = "UNCANONICAL"` on branch impl/oaif5-wp13-paired-admission, tip 37f728ac), the
     reader silently goes back to throwing on adverse evidence. */
  assert.equal(ENVELOPE_NO_DIGEST, 'UNCANONICAL');
});

test('wp13-b a base digest of the sentinel parses and reports no base digest, edited untouched', () => {
  const env = envelope();
  env.base_digest = ENVELOPE_NO_DIGEST;
  const view = parseZarcAdmission(env);
  assert.equal(view.baseDigest, null, 'the sentinel was not reported as a null base digest');
  assert.equal(view.hasBaseDigest, false, 'a refused-to-canonicalise base reported a digest present');
  assert.equal(view.editedDigest, editedDigest, 'the sentinel on one side disturbed the other');
  assert.equal(view.hasEditedDigest, true, 'the surviving hex digest was reported absent');
  /* Reporting the producer's refusal changes nothing about authority or status mapping. */
  assert.equal(view.authoritative, false, 'a sentinel path reached an authority claim');
  assert.equal(view.accepted, false, 'a sentinel path promoted the ZARC candidate');
  assert.equal(view.editedStatus, 'VALID_CANDIDATE', 'the verbatim status was lost on the sentinel path');
});

test('wp13-b an edited digest of the sentinel parses and reports no edited digest, base untouched', () => {
  const env = envelope();
  env.edited_digest = ENVELOPE_NO_DIGEST;
  const view = parseZarcAdmission(env);
  assert.equal(view.editedDigest, null, 'the sentinel was not reported as a null edited digest');
  assert.equal(view.hasEditedDigest, false, 'a refused-to-canonicalise edited reported a digest present');
  assert.equal(view.baseDigest, baseDigest, 'the sentinel on one side disturbed the other');
  assert.equal(view.hasBaseDigest, true, 'the surviving hex digest was reported absent');
  assert.equal(view.authoritative, false, 'a sentinel path reached an authority claim');
});

test('wp13-b the full negative-path pair (both sentinels) parses as evidence, not as a syntax fault', () => {
  /* The shape the WP13 suites will actually generate when ZARC refuses a document it could not
     canonicalise: a reader that throws here cannot display the adverse verdict it exists to show. */
  const env = envelope();
  env.base_digest = ENVELOPE_NO_DIGEST;
  env.edited_digest = ENVELOPE_NO_DIGEST;
  env.stable_unrelated = false;
  env.dispositions.edited.status = 'REFUSED';
  const view = parseZarcAdmission(env);
  assert.equal(view.baseDigest, null);
  assert.equal(view.editedDigest, null);
  assert.equal(view.hasBaseDigest, false);
  assert.equal(view.hasEditedDigest, false);
  assert.equal(view.accepted, false, 'REFUSED read as an admission on the sentinel path');
  assert.equal(view.editedStatus, 'REFUSED', 'the adverse verbatim status was not preserved');
  assert.equal(view.authoritative, false);
});

test('wp13-b sentinel-lookalikes still refuse: the gate accepts the exact token and nothing else', () => {
  /* Positive controls proving digest() did not become "any string". Wrong case, trailing space, a
     near-miss name, and the non-string values all refuse with the SAME type and field as before. */
  for (const key of ['base_digest', 'edited_digest']) {
    for (const bad of ['uncanonical', 'UNCANONICAL ', 'NO_DIGEST', 'UNCANONICA', 'UNCANONICALS',
      ENVELOPE_NO_DIGEST.toLowerCase(), '', null, 42]) {
      const env = envelope();
      env[key] = bad;
      assert.throws(() => parseZarcAdmission(env), (e) => e instanceof Oaif5Refusal
        && e.type === 'INVALID_SYNTAX' && e.field === key,
      key + ': near-sentinel ' + JSON.stringify(bad) + ' parsed instead of refusing');
    }
    /* An ABSENT digest keeps refusing MISSING_REQUIRED_FIELD: the sentinel branch did not swallow it. */
    const absent = envelope();
    delete absent[key];
    assert.throws(() => parseZarcAdmission(absent), (e) => e instanceof Oaif5Refusal
      && e.type === 'MISSING_REQUIRED_FIELD' && e.field === key, key + ': an absent digest parsed');
    /* CONTROL: the exact sentinel on this key parses (the refusal loop above is not a blanket ban). */
    const ok = envelope();
    ok[key] = ENVELOPE_NO_DIGEST;
    assert.equal(parseZarcAdmission(ok)[key === 'base_digest' ? 'baseDigest' : 'editedDigest'], null,
      key + ': the exact sentinel did not parse to null');
  }
});

test('wp13-b any conformance claim other than the literal NONE refuses, and NONE parses', () => {
  for (const bad of ['PARTIAL', 'FULL', 'none', '', null, true]) {
    const env = envelope();
    env.conformance_claim = bad;
    assert.throws(() => parseZarcAdmission(env), (e) => e instanceof Oaif5Refusal
      && e.type === 'OUT_OF_DECLARED_BOUNDS' && e.field === 'conformance_claim',
    'conformance claim ' + JSON.stringify(bad) + ' parsed');
  }
  const absent = envelope();
  delete absent.conformance_claim;
  assert.throws(() => parseZarcAdmission(absent), (e) => e instanceof Oaif5Refusal
    && e.type === 'MISSING_REQUIRED_FIELD', 'an absent conformance claim parsed');
  /* CONTROL */
  assert.equal(parseZarcAdmission(envelope()).conformanceClaim, 'NONE');
});

test('wp13-b a disposition claiming conformance refuses at its own position, NONE parses', () => {
  const env = envelope();
  env.dispositions.edited.conformance_claim = 'PARTIAL';
  assert.throws(() => parseZarcAdmission(env), (e) => e instanceof Oaif5Refusal
    && e.type === 'OUT_OF_DECLARED_BOUNDS' && e.field === 'dispositions.edited.conformance_claim',
  'a disposition carrying a conformance claim parsed');
  /* CONTROL */
  assert.equal(parseZarcAdmission(envelope()).refusalCount, 0);
});

test('wp13-b a changed production default refuses, and false parses', () => {
  for (const bad of [true, 'yes', 1, null]) {
    const env = envelope();
    env.production_default_changed = bad;
    assert.throws(() => parseZarcAdmission(env), (e) => e instanceof Oaif5Refusal
      && e.type === 'OUT_OF_DECLARED_BOUNDS' && e.field === 'production_default_changed',
    'production_default_changed ' + JSON.stringify(bad) + ' parsed');
  }
  const absent = envelope();
  delete absent.production_default_changed;
  assert.throws(() => parseZarcAdmission(absent), (e) => e instanceof Oaif5Refusal
    && e.type === 'MISSING_REQUIRED_FIELD', 'an absent production-default flag parsed');
  /* CONTROL */
  assert.equal(parseZarcAdmission(envelope()).productionDefaultChanged, false);
});

test('wp13-b stable_unrelated contradicting a non-empty unintended list refuses, and either agreement parses', () => {
  const lying = envelope();
  lying.unintended_changes = ['members.temperature.unit'];
  /* stable_unrelated stays true, which is now a contradiction. */
  assert.throws(() => parseZarcAdmission(lying), (e) => e instanceof Oaif5Refusal
    && e.type === 'OUT_OF_DECLARED_BOUNDS' && e.field === 'stable_unrelated',
  'an envelope claiming stability while naming an unintended change parsed');
  /* CONTROL 1: retract the claim, keep the change — consistent, and parses. */
  lying.stable_unrelated = false;
  const honest = parseZarcAdmission(lying);
  assert.equal(honest.stableUnrelated, false);
  assert.deepEqual(honest.unintendedChanges, ['members.temperature.unit'], 'an unintended change was dropped');
  /* CONTROL 2: keep the claim, drop the change — the happy envelope. */
  assert.equal(parseZarcAdmission(envelope()).stableUnrelated, true);
  /* A non-boolean flag is refused too, not coerced. */
  for (const bad of ['true', 1, null]) {
    const env = envelope();
    env.stable_unrelated = bad;
    assert.throws(() => parseZarcAdmission(env), (e) => e instanceof Oaif5Refusal
      && e.type === 'MISSING_REQUIRED_FIELD' && e.field === 'stable_unrelated',
    'stable_unrelated ' + JSON.stringify(bad) + ' parsed');
  }
});

test('wp13-b a refusal entry missing any required key refuses at that key, a whole one parses', () => {
  const entry = () => ({document: 'edited', origin: 'declaration-admission', detail: 'SYNTHETIC detail', location: 'members.temperature'});
  for (const key of ['document', 'origin', 'detail', 'location']) {
    const env = envelope();
    env.refusals = [entry()];
    delete env.refusals[0][key];
    assert.throws(() => parseZarcAdmission(env), (e) => e instanceof Oaif5Refusal
      && e.type === 'MISSING_REQUIRED_FIELD' && e.field === 'refusals[0].' + key,
    'a refusal entry without ' + key + ' parsed');
  }
  const shaped = envelope();
  shaped.refusals = ['just a string'];
  assert.throws(() => parseZarcAdmission(shaped), (e) => e instanceof Oaif5Refusal
    && e.type === 'INVALID_SYNTAX' && e.field === 'refusals[0]', 'a non-object refusal entry parsed');
  const absent = envelope();
  delete absent.refusals;
  assert.throws(() => parseZarcAdmission(absent), (e) => e instanceof Oaif5Refusal
    && e.type === 'MISSING_REQUIRED_FIELD' && e.field === 'refusals', 'an absent refusals list parsed');
  /* CONTROL: the full entry parses and is counted, not summarised away. */
  const whole = envelope();
  whole.refusals = [entry(), entry()];
  assert.equal(parseZarcAdmission(whole).refusalCount, 2, 'refusal entries were not counted');
  assert.equal(parseZarcAdmission(envelope()).refusalCount, 0);
});

test('wp13-b an incomplete disposition refuses at the missing key, a full one parses', () => {
  for (const key of ['status', 'kind', 'errors', 'findings', 'semantic_rules', 'conformance_claim', 'partial_conformance']) {
    const env = envelope();
    delete env.dispositions.base[key];
    assert.throws(() => parseZarcAdmission(env), (e) => e instanceof Oaif5Refusal
      && e.type === 'MISSING_REQUIRED_FIELD' && e.field === 'dispositions.base.' + key,
    'a disposition without ' + key + ' parsed');
  }
  const missingSide = envelope();
  delete missingSide.dispositions.edited;
  assert.throws(() => parseZarcAdmission(missingSide), (e) => e instanceof Oaif5Refusal
    && e.type === 'MISSING_REQUIRED_FIELD' && e.field === 'dispositions.edited', 'an envelope with no edited side parsed');
  const noDispositions = envelope();
  delete noDispositions.dispositions;
  assert.throws(() => parseZarcAdmission(noDispositions), (e) => e instanceof Oaif5Refusal
    && e.type === 'MISSING_REQUIRED_FIELD' && e.field === 'dispositions', 'an envelope with no dispositions parsed');
  /* CONTROL */
  assert.equal(parseZarcAdmission(envelope()).baseStatus, 'VALID_CANDIDATE');
});

test('wp13-b unparseable or non-object payloads refuse rather than yielding a partial view', () => {
  for (const bad of ['{', '[]', 'null', '"a string"', '3']) {
    assert.throws(() => parseZarcAdmission(bad), (e) => e instanceof Oaif5Refusal
      && e.field === 'document', 'payload ' + bad + ' produced a view');
  }
  for (const bad of [null, undefined, [], 3, true]) {
    assert.throws(() => parseZarcAdmission(bad), (e) => e instanceof Oaif5Refusal
      && e.type === 'INVALID_SYNTAX' && e.field === 'document', 'payload of type ' + typeof bad + ' produced a view');
  }
  /* CONTROL: the JSON text of the fixture parses to the same view as the object. */
  assert.deepEqual({...parseZarcAdmission(JSON.stringify(envelope()))}, {...parseZarcAdmission(envelope())});
});

/* ------------------------------------------------------------------ the recorded gap */

test('wp13-b GAP: this suite never runs ZARC, so cross-product digest agreement is UNPROVEN here', () => {
  /* What Studio computes, from its own canonicaliser, for the pinned base it authored from. Measured
     value, not a claim about ZARC: canonicalBytes(pinned base) digests to
     496316193dac6dbb886ddeeb39a16c6898bb10b45c52f14c8d3ed0146c844314.
     ZARC is not a dependency of this suite and is not checked out when it runs, so NO assertion of
     agreement with a ZARC-produced digest can be made here; the fixture digests are Studio's own.
     Closing this row means running both over one pair in an integrated tree, which is exactly what
     row (b) is for. When that happens, delete this characterisation and replace it with the equality
     it stands in for — leaving it silent would let the row read as a pass. */
  const view = parseZarcAdmission(envelope());
  assert.equal(view.baseDigest, baseDigest, 'the fixture stopped carrying Studio-measured digests');
  assert.notEqual(view.baseDigest, view.editedDigest, 'a one-position edit did not move the canonical digest');
  /* The boundary made checkable: the studio layer sets may_import_node:false, so no Node built-in may
     appear in an import specifier. Comments naming one are not imports, hence the statement scan. */
  const source = readFileSync(join(ROOT, 'studio/oaif5-admission-pair.mjs'), 'utf8');
  const specifiers = source.split('\n').filter((line) => line.startsWith('import'))
    .flatMap((line) => [...line.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]));
  assert.deepEqual(specifiers.filter((s) => s.startsWith('node:')), [],
    'the Studio reader imports ' + specifiers.filter((s) => s.startsWith('node:')).join(',') + ', so it is no longer pure data');
  assert.deepEqual(specifiers, ['./oaif5-contract.mjs'], 'the reader grew an import outside its declared edge');
});
