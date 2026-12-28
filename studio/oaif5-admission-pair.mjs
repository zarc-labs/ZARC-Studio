/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs */
// WP13 row b, Studio half: the reader of a ZARC admission verdict for a paired declaration.
//
// WHAT THIS MODULE IS. It parses the envelope ZARC publishes for a base/edited declaration pair and
// projects it into a Studio-side product view. It performs no validation of its own, admits nothing,
// and reaches no conclusion about the declaration: it reports what the envelope says and refuses an
// envelope that does not hold to the agreed field list.
//
// ADVERSE VERDICTS ARE REPORTED, NOT THROWN. A digest field may hold the producer's `UNCANONICAL`
// sentinel (see ENVELOPE_NO_DIGEST below): the reader then reports a null digest with
// `hasBaseDigest`/`hasEditedDigest` false rather than refusing, so the negative-path pair a WP13 run
// produces can actually be displayed. The hex rule itself is not relaxed for any other value.
//
// WHAT A SUCCESSFUL PARSE DOES NOT ESTABLISH. The product view carries `authoritative: false` on
// every success path, without exception. Reading a verdict back is not an approval, a conformance
// claim, a sign-off or a qualification, and no combination of accepted statuses can promote it: this
// module imports no approval, and `conformance_claim` outside the literal "NONE" is refused rather
// than downgraded. See AGENTS.md "Honesty boundary" and the carrier's own scope statement
// (`ADMISSION_SCOPE` in studio/oaif5-contract.mjs).
//
// STATUS VOCABULARY — MEASURED, NOT ASSUMED. Studio's own admitted statuses are exactly
// 'ACCEPTED' (studio/oaif5-contract.mjs:609) and 'ADMITTED_DECLARATION_MEMBER' (same file:650).
// ZARC's `validate_declaration` returns the disjoint set 'REFUSED' / 'INVALID' / 'VALID_CANDIDATE' /
// 'SEMANTIC_FINDINGS' (measured in the ZARC tree at
// src/engineering/integration/oaif/contracts.py:155-178). The two vocabularies share no member, so
// no equation between them is claimed here. `accepted` is derived ONLY by looking up
// `dispositions.edited.status` in Studio's own list; a ZARC-produced 'VALID_CANDIDATE' therefore
// reports `accepted: false` by construction, and the verbatim status is preserved on the view as
// `editedStatus` so a reader sees what ZARC actually said instead of a promoted paraphrase. Treating
// a candidate as an admission is the exact conflation this reader exists to prevent.
//
// REFUSAL TYPE. Throws the repo's existing `Oaif5Refusal`. Its constructor is
// `(type, field, reason)` and it fixes `stage` to 'declaration-admission' internally; that shared
// class is pinned by an existing assertion (tests/wp13-paired-declaration.test.mjs:53) so this module
// does not alter it. The position that earned each refusal is carried in `field`.
//
// BOUNDARY. Pure data: no node:fs, no node:path, no node:crypto. The `studio` layer sets
// `may_import_node: false` (architecture/boundaries.json, layer "studio").
import {Oaif5Refusal} from './oaif5-contract.mjs';

/** The envelope schema this reader admits. Anything else is refused, not guessed at. */
export const ADMISSION_SCHEMA = 'zarc-admission/1';

/** The only conformance claim a ZARC envelope may carry. ZARC sets "NONE" unconditionally. */
export const ADMITTED_CONFORMANCE_CLAIM = 'NONE';

/** Studio's own admitted statuses, read out of the admission module rather than restated as policy. */
export const STUDIO_ADMITTED_STATUSES = Object.freeze(['ACCEPTED', 'ADMITTED_DECLARATION_MEMBER']);

/**
 * CROSS-REPO CONTRACT VALUE. The producer's sentinel meaning "this document could not be
 * canonicalised", so the envelope carries no digest for that side. Measured at ZARC
 * `src/engineering/integration/oaif/contracts.py:187` (`_UNCANONICAL = "UNCANONICAL"`), branch
 * `impl/oaif5-wp13-paired-admission` at tip `37f728ac`; `_digest_field` returns it whenever its
 * canonicaliser raises. It is not hex by design — the producer's comment states a reader must be able
 * to tell "no digest" from "a digest that happens to look odd". The negative-path pair the WP13 suites
 * generate carries exactly this value, so a reader that demanded hex everywhere would throw on adverse
 * evidence instead of reporting it. Matched case-sensitively and in full; any other non-hex value is
 * still a syntax violation and refuses.
 */
export const ENVELOPE_NO_DIGEST = 'UNCANONICAL';

/** The keys every disposition in the agreed envelope must state. */
export const DISPOSITION_KEYS = Object.freeze([
  'status', 'kind', 'errors', 'findings', 'semantic_rules', 'conformance_claim', 'partial_conformance',
]);

/** The keys every refusal entry in the agreed envelope must state. */
export const REFUSAL_KEYS = Object.freeze(['document', 'origin', 'detail', 'location']);

const HEX64 = /^[0-9a-f]{64}$/;
const isPlainObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const refuse = (type, field, reason) => { throw new Oaif5Refusal(type, field, reason); };

/** Parse a string payload, refusing malformed input rather than returning a partial view. */
function asObject(payload) {
  if (isPlainObject(payload)) return payload;
  if (typeof payload !== 'string') {
    refuse('INVALID_SYNTAX', 'document', 'an admission envelope must be an object or the JSON text of one; got '
      + (payload === null ? 'null' : Array.isArray(payload) ? 'array' : typeof payload));
  }
  let parsed;
  try {
    parsed = JSON.parse(payload);
  } catch (error) {
    refuse('INVALID_SYNTAX', 'document', 'the envelope is not parseable JSON: ' + (error?.message ?? String(error)));
  }
  if (!isPlainObject(parsed)) {
    refuse('INVALID_SYNTAX', 'document', 'the envelope parses to a ' + (Array.isArray(parsed) ? 'array' : typeof parsed)
      + ', not an object');
  }
  return parsed;
}

/** Presence plus array-of-strings shape, for the three path lists the envelope must state. */
function stringList(env, key) {
  if (!Object.hasOwn(env, key)) refuse('MISSING_REQUIRED_FIELD', key, 'the envelope states no ' + key);
  const value = env[key];
  if (!Array.isArray(value)) {
    refuse('INVALID_SYNTAX', key, key + ' must be an array; got ' + typeof value);
  }
  value.forEach((row, index) => {
    if (typeof row !== 'string') {
      refuse('INVALID_SYNTAX', key + '[' + index + ']', key + ' entries must be strings; got '
        + (row === null ? 'null' : typeof row));
    }
  });
  return [...value];
}

/**
 * Read one digest field: the producer's 64-hex canonical digest, or its `ENVELOPE_NO_DIGEST`
 * sentinel when the document could not be canonicalised. The sentinel reports `null` — an adverse
 * verdict is evidence to display, not a syntax violation. Every other value refuses exactly as before.
 */
function digest(env, key) {
  if (!Object.hasOwn(env, key)) refuse('MISSING_REQUIRED_FIELD', key, 'the envelope states no ' + key);
  const value = env[key];
  if (value === ENVELOPE_NO_DIGEST) return null;
  if (typeof value !== 'string' || !HEX64.test(value)) {
    refuse('INVALID_SYNTAX', key, key + ' must be 64-character lower-case hex or the literal '
      + ENVELOPE_NO_DIGEST + '; got ' + (typeof value === 'string' ? JSON.stringify(value) : typeof value));
  }
  return value;
}

function disposition(env, side) {
  if (!Object.hasOwn(env, 'dispositions') || !isPlainObject(env.dispositions)) {
    refuse('MISSING_REQUIRED_FIELD', 'dispositions', 'the envelope states no dispositions object');
  }
  const where = 'dispositions.' + side;
  if (!Object.hasOwn(env.dispositions, side)) refuse('MISSING_REQUIRED_FIELD', where, 'no ' + side + ' disposition');
  const row = env.dispositions[side];
  if (!isPlainObject(row)) refuse('INVALID_SYNTAX', where, 'a disposition must be an object; got ' + typeof row);
  for (const key of DISPOSITION_KEYS) {
    if (!Object.hasOwn(row, key)) refuse('MISSING_REQUIRED_FIELD', where + '.' + key, 'the ' + side + ' disposition omits ' + key);
  }
  if (typeof row.status !== 'string') {
    refuse('INVALID_SYNTAX', where + '.status', 'a disposition status must be a string; got ' + typeof row.status);
  }
  if (row.conformance_claim !== ADMITTED_CONFORMANCE_CLAIM) {
    refuse('OUT_OF_DECLARED_BOUNDS', where + '.conformance_claim', 'a disposition may claim no conformance; the envelope carries '
      + JSON.stringify(row.conformance_claim));
  }
  return row;
}

/**
 * Project a ZARC admission envelope into Studio's product view.
 * @param {string | object} payload the envelope, as JSON text or already parsed.
 * @returns a frozen normalised view carrying `authoritative: false`.
 */
export function parseZarcAdmission(payload) {
  const env = asObject(payload);

  if (!Object.hasOwn(env, 'schema')) {
    refuse('MISSING_REQUIRED_FIELD', 'schema', 'the envelope states no schema identifier');
  }
  if (env.schema !== ADMISSION_SCHEMA) {
    refuse('OUT_OF_DECLARED_BOUNDS', 'schema', 'this reader admits only ' + ADMISSION_SCHEMA + '; the envelope says '
      + JSON.stringify(env.schema));
  }

  const changedPaths = stringList(env, 'changed_paths');
  const intendedChanges = stringList(env, 'intended_changes');
  const unintendedChanges = stringList(env, 'unintended_changes');
  const baseDigest = digest(env, 'base_digest');
  const editedDigest = digest(env, 'edited_digest');

  if (!Object.hasOwn(env, 'conformance_claim')) {
    refuse('MISSING_REQUIRED_FIELD', 'conformance_claim', 'the envelope states no conformance claim');
  }
  if (env.conformance_claim !== ADMITTED_CONFORMANCE_CLAIM) {
    refuse('OUT_OF_DECLARED_BOUNDS', 'conformance_claim', 'an admission envelope may claim no conformance; it carries '
      + JSON.stringify(env.conformance_claim));
  }

  if (!Object.hasOwn(env, 'production_default_changed')) {
    refuse('MISSING_REQUIRED_FIELD', 'production_default_changed', 'the envelope states no production-default flag');
  }
  if (env.production_default_changed !== false) {
    refuse('OUT_OF_DECLARED_BOUNDS', 'production_default_changed', 'a WP13 pair may not report a changed production default; it carries '
      + JSON.stringify(env.production_default_changed));
  }

  if (typeof env.stable_unrelated !== 'boolean') {
    refuse('MISSING_REQUIRED_FIELD', 'stable_unrelated', 'stable_unrelated must be a boolean; got '
      + (env.stable_unrelated === undefined ? 'absent' : typeof env.stable_unrelated));
  }
  if (env.stable_unrelated === true && unintendedChanges.length > 0) {
    refuse('OUT_OF_DECLARED_BOUNDS', 'stable_unrelated', 'the envelope reports unrelated members stable while naming '
      + unintendedChanges.length + ' unintended change(s): ' + unintendedChanges.join(', '));
  }

  if (!Object.hasOwn(env, 'refusals')) {
    refuse('MISSING_REQUIRED_FIELD', 'refusals', 'the envelope states no refusals list');
  }
  if (!Array.isArray(env.refusals)) {
    refuse('INVALID_SYNTAX', 'refusals', 'refusals must be an array; got ' + typeof env.refusals);
  }
  env.refusals.forEach((row, index) => {
    const where = 'refusals[' + index + ']';
    if (!isPlainObject(row)) refuse('INVALID_SYNTAX', where, 'a refusal entry must be an object; got ' + typeof row);
    for (const key of REFUSAL_KEYS) {
      if (!Object.hasOwn(row, key)) {
        refuse('MISSING_REQUIRED_FIELD', where + '.' + key, 'a refusal entry must state ' + REFUSAL_KEYS.join('/') + '; it omits ' + key);
      }
    }
  });

  const base = disposition(env, 'base');
  const edited = disposition(env, 'edited');

  /* The mapping named in the header: Studio's list only, no ZARC token is equated to one. */
  const accepted = STUDIO_ADMITTED_STATUSES.includes(edited.status);

  return Object.freeze({
    accepted,
    stableUnrelated: env.stable_unrelated,
    unintendedChanges: [...unintendedChanges],
    refusalCount: env.refusals.length,
    baseDigest,
    editedDigest,
    /* digest() yields null only for the producer's ENVELOPE_NO_DIGEST sentinel (every other
       non-hex value refuses), so presence is exactly "a hex digest arrived". */
    hasBaseDigest: baseDigest !== null,
    hasEditedDigest: editedDigest !== null,
    conformanceClaim: env.conformance_claim,
    authoritative: false,
    /* Carried verbatim so a candidate is never read as an admission, and never re-labelled. */
    editedStatus: edited.status,
    baseStatus: base.status,
    changedPaths: [...changedPaths],
    intendedChanges: [...intendedChanges],
    productionDefaultChanged: env.production_default_changed,
    release: env.release ?? null,
  });
}
