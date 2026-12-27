/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// The single browser-side OAIF 5.0.0 conformance surface.
//
// It scores the vendored corpus against the vendored canonicalisation engine using
// ONLY the bytes carried by studio/oaif5-authority.mjs, so the same code path runs
// in the lab view and in the Node suite with no fixture injection, no stubbed
// digest and no expected value copied into this file: every expectation is read
// from the corpus payload it is about to be compared with. A mock here would prove
// that the mock agrees with itself, which is nothing.
//
// Scope honesty: matching all 35 vectors proves byte-identical canonicalisation of
// the declared profile and nothing else — not admission, not qualification, not a
// conformance certificate, not production readiness. The corpus says so itself, and
// every verdict below carries `consumer_cutover: 'NOT_AUTHORIZED'` and
// `qualification: 'NOT_RUN'`, because no test result clears those gates.
import {
  OAIF_AUTHORITY, OAIF_CARRIER_PINS, CARRIER_CONSUMER_CUTOVER, CARRIER_QUALIFICATION,
  corpus, payloadBytes, checkCarrierPins,
} from './oaif5-authority.mjs';
import {
  OAIF_LIMITS, OAIF_READERS, OAIF_INPUT_MODES, OAIF_NORMALIZATION_RULES, OaifRefusal,
  canonicalBytes, encodeCanonical, readOaifSource, readOaifText, hexToBytes, sha256Hex,
} from '../core/oaif-canonical.mjs';

const encoder = new TextEncoder();
const toHex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** The outcome gate every vector is scored against: the profile it claims to test. */
export function vectorProfileProblem(vector) {
  if (vector.profile !== OAIF_AUTHORITY.canonical_profile) {
    return 'vector profile ' + String(vector.profile) + ' is not the carried profile ' + OAIF_AUTHORITY.canonical_profile;
  }
  if (!OAIF_READERS.includes(vector.reader)) return 'unknown reader: ' + String(vector.reader);
  if (!OAIF_INPUT_MODES.includes(vector.input?.mode)) return 'unknown input mode: ' + String(vector.input?.mode);
  if (vector.outcome !== 'ACCEPT' && vector.outcome !== 'REFUSE') return 'unknown outcome: ' + String(vector.outcome);
  if (String(vector.normalization_rules) !== String(OAIF_NORMALIZATION_RULES)) {
    return 'vector normalization_rules disagree with the profile the carrier states';
  }
  return null;
}

/** The document bytes a vector feeds to its reader, and where they came from. */
function vectorSource(vector) {
  const mode = vector.input?.mode;
  if (mode === 'inline_text') {
    if (typeof vector.input.text !== 'string') throw new Error(vector.vector + ': inline_text carries no text');
    return {bytes: encoder.encode(vector.input.text), origin: 'vector input.inline_text'};
  }
  if (mode === 'inline_hex') {
    return {bytes: hexToBytes(vector.input.hex ?? ''), origin: 'vector input.inline_hex'};
  }
  if (mode === 'tracked_file') {
    const path = vector.input.path;
    if (typeof path !== 'string') throw new Error(vector.vector + ': tracked_file names no path');
    let bytes;
    try {
      bytes = payloadBytes('source:' + path);
    } catch {
      throw new Error(vector.vector + ': the tracked source is not in the carrier: ' + path);
    }
    return {bytes, origin: 'carrier source:' + path, path};
  }
  throw new Error(vector.vector + ': unknown input mode ' + String(mode));
}

function check(name, pass, expected, actual) {
  return {name, pass: Boolean(pass), expected, actual};
}

/** The checks one ACCEPT vector must satisfy: text, hex, octet count and digest. */
function scoreAccept(vector, value, digestHex) {
  const expected = vector.expected ?? {};
  const bytes = canonicalBytes(value);
  const text = decode(bytes);
  const promise = digestHex(bytes).then((actual) => {
    const checks = [
      check('canonical_text', text === expected.canonical_text, expected.canonical_text, text),
      check('canonical_hex', toHex(bytes) === expected.canonical_hex, expected.canonical_hex, toHex(bytes)),
      check('octets', bytes.length === expected.octets, expected.octets, bytes.length),
      check('sha256', actual === expected.sha256, expected.sha256, actual),
    ];
    return checks;
  });
  return {promise, produced: {canonical_text: text, canonical_hex: toHex(bytes), octets: bytes.length}};
}

const decoder = () => new globalThis.TextDecoder('utf-8');
const decode = (bytes) => decoder().decode(bytes);

/** The checks one REFUSE vector must satisfy: it refused, at the right stage, in the right words. */
function scoreRefuse(vector, failure) {
  const expected = vector.expected?.refusal ?? {};
  const stage = failure instanceof OaifRefusal ? failure.stage : 'unexpected-throw';
  const message = failure?.message ?? '';
  const matched = typeof expected.message_contains === 'string' && expected.message_contains.length > 0;
  return [
    check('refused', failure instanceof OaifRefusal, 'an OaifRefusal', failure?.name ?? 'no refusal'),
    check('stage', stage === expected.stage, expected.stage, stage),
    check('message_contains', matched && message.includes(expected.message_contains), expected.message_contains, message),
  ];
}

/**
 * Score one vector. `digestHex` is a real SHA-256 over bytes — the caller injects
 * WebCrypto, never a stand-in, because the digest is the thing under test.
 */
export async function scoreVector(vector, {digestHex} = {}) {
  if (typeof digestHex !== 'function') throw new TypeError('scoreVector requires a SHA-256 provider');
  const base = {
    vector: vector.vector, title: vector.title, reader: vector.reader, mode: vector.input?.mode,
    expected_outcome: vector.outcome, consumer_cutover: CARRIER_CONSUMER_CUTOVER, qualification: CARRIER_QUALIFICATION,
  };
  const profileProblem = vectorProfileProblem(vector);
  if (profileProblem) {
    return {...base, result: 'FAIL', checks: [check('profile', false, 'the carried profile and vocabulary', profileProblem)]};
  }
  let source;
  try {
    source = vectorSource(vector);
  } catch (error) {
    return {...base, result: 'FAIL', checks: [check('source', false, 'bytes the vector can be replayed from', String(error?.message ?? error))]};
  }
  let value = null;
  let failure = null;
  try {
    value = vector.input.mode === 'inline_text'
      ? readOaifText(vector.input.text, vector.reader)
      : readOaifSource(source.bytes, vector.reader);
  } catch (error) {
    failure = error;
  }
  if (vector.outcome === 'REFUSE') {
    const checks = scoreRefuse(vector, failure ?? new Error('the document was read and canonicalised'));
    let produced;
    if (failure instanceof OaifRefusal) produced = {stage: failure.stage, message: failure.message};
    else if (!failure) {
      try { produced = {canonical_text: decode(canonicalBytes(value))}; } catch { produced = undefined; }
    }
    return {...base, source: source.origin, result: checks.every((row) => row.pass) ? 'PASS' : 'FAIL', checks, produced};
  }
  if (failure) {
    return {
      ...base, source: source.origin, result: 'FAIL',
      checks: [check('read-or-canonicalise', false, 'the vector is accepted', failure.message ?? String(failure))],
    };
  }
  /* The tracked-file vectors pin their source too; a source that drifted would make
     the accepted digest meaningless, so the pin is scored, not assumed. */
  const guards = [];
  if (source.path) {
    const pin = OAIF_CARRIER_PINS['source:' + source.path];
    const hashed = await digestHex(source.bytes);
    guards.push(check('source_octets', source.bytes.length === vector.input.source_octets, vector.input.source_octets, source.bytes.length));
    guards.push(check('source_sha256', hashed === vector.input.source_sha256, vector.input.source_sha256, hashed));
    guards.push(check('carrier_pin', pin?.sha256 === vector.input.source_sha256, vector.input.source_sha256, pin?.sha256 ?? 'unpinned'));
  }
  const accept = scoreAccept(vector, value, digestHex);
  const checks = [...guards, ...(await accept.promise)];
  return {...base, source: source.origin, result: checks.every((row) => row.pass) ? 'PASS' : 'FAIL', checks, produced: accept.produced};
}

/** The limits the runner enforces, taken from the engine that enforces them. */
export const conformanceLimits = () => ({...OAIF_LIMITS, readers: [...OAIF_READERS], input_modes: [...OAIF_INPUT_MODES]});

/** Canonical text of a value, exported so a view can show a document as OAIF would hash it. */
export function canonicalText(value) {
  return encodeCanonical(value);
}

/**
 * Score the whole carried corpus. The carrier is verified first: if the embedded
 * bytes no longer equal the vendored authority bytes, the score says so instead of
 * reporting a corpus it silently stopped executing.
 */
export async function scoreCorpus({digestHex = (bytes) => sha256Hex(bytes)} = {}) {
  const carrier = await checkCarrierPins(digestHex);
  const {manifest, vectors} = corpus();
  if (manifest.profile !== OAIF_AUTHORITY.canonical_profile) throw new Error('corpus profile disagrees with the carrier');
  if (manifest.profile_version !== OAIF_AUTHORITY.canonical_profile_version) throw new Error('corpus profile_version disagrees with the carrier');
  const results = [];
  for (const vector of vectors) results.push(await scoreVector(vector, {digestHex}));
  const failed = results.filter((row) => row.result !== 'PASS');
  return {
    profile: manifest.profile,
    profile_version: manifest.profile_version,
    corpus_status: manifest.status,
    disclaimer: manifest.disclaimer,
    counts: manifest.counts,
    vectors: results.length,
    passed: results.length - failed.length,
    failed: failed.length,
    failing: failed.map((row) => row.vector),
    all_pass: failed.length === 0 && results.length === manifest.counts.total,
    accept_scored: results.filter((row) => row.expected_outcome === 'ACCEPT').length,
    refuse_scored: results.filter((row) => row.expected_outcome === 'REFUSE').length,
    carrier,
    results,
    consumer_cutover: CARRIER_CONSUMER_CUTOVER,
    qualification: CARRIER_QUALIFICATION,
  };
}

/** A one-line human summary for a panel: it never upgrades a result into a claim. */
export function describeScore(score) {
  return score.profile + ' — ' + score.passed + '/' + score.vectors + ' vectors matched'
    + (score.failed ? ' (failing: ' + score.failing.join(', ') + ')' : '')
    + '; consumer_cutover ' + score.consumer_cutover + ', qualification ' + score.qualification;
}
