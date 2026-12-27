/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// services/oaif-compatibility.mjs — the pin-disposition and revision-comparison surface.
//
// Carried here from the two suites retired with the OAIF 2.0.0-era consumption island
// (tests/e03-oaif-consumer.test.mjs:518-564 and tests/oaif-deep-consumer.test.mjs:539-558). After
// that deletion this service had no remaining reader in the tree: the census measured exactly two
// importers, both of them retired suites. The behaviour it guards is live and non-normative, so the
// coverage moved rather than vanished.
//
// Two mechanical changes came with the move, and neither touches a claim:
//  - CANDIDATE_PIN_SCHEMA is imported from the service that owns it. Its value was byte-equal to the
//    deleted studio/oaif-consumer.mjs:56 export, so the fixture still exercises the real schema and
//    the literal is not restated here.
//  - The pin's file row names a neutral artifact path instead of a retired upstream root. The row is
//    inert to the state machine under test (a disposition is a function of the pin's presence,
//    schema, commit and the verification counts, never of the artifact path), and naming a retired
//    root in a live path would add a row to the stale-reference register for no evidence.
//
// Honesty boundary: a VERIFIED disposition here means "a supplied verification result matched a
// supplied pin row". It is not acceptance, not conformance and not normative admission; the
// unresolved states refuse with `usable:false` and keep their NOT RUN / NOT_RECORDED fields.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
 CANDIDATE_PIN_SCHEMA,
 COMPARISON_SCHEMA,
 PIN_DISPOSITION,
 PIN_DISPOSITION_SCHEMA,
 analyzeContractPair,
 analyzeContractPairAgainstPin,
 compareRevisions,
 describeCandidatePinDisposition,
} from '../services/oaif-compatibility.mjs';

test('the compatibility service reports a named pin disposition and refuses an unresolved one', () => {
 const left = { contract: 'draft.oaif.observation/1', revisions: [{ revision: '1.0.0', digest: 'a'.repeat(64) }] };
 const right = { contract: 'draft.oaif.observation/1', revisions: [{ revision: '1.0.0', digest: 'a'.repeat(64) }] };
 const pin = {
  schema: CANDIDATE_PIN_SCHEMA, commit: 'c'.repeat(40),
  candidate_version: '2.0.0', files: [{ path: 'artifacts/observation-v1.json', sha256: 'a'.repeat(64) }],
 };
 const verifiedVerification = { ok: true, matched: 1, file_count: 1, counts: { MATCHED: 1 } };

 assert.equal(describeCandidatePinDisposition().disposition, PIN_DISPOSITION.ABSENT);
 assert.equal(describeCandidatePinDisposition({ pin: [] }).disposition, PIN_DISPOSITION.INCOMPLETE);
 assert.equal(describeCandidatePinDisposition({ pin: { schema: 'other/1' } }).disposition, PIN_DISPOSITION.SCHEMA);
 assert.equal(describeCandidatePinDisposition({ pin: { ...pin, commit: null } }).disposition, PIN_DISPOSITION.INCOMPLETE);
 // A pin with no verification run is reported, not silently treated as verified.
 const unrun = describeCandidatePinDisposition({ pin });
 assert.equal(unrun.disposition, PIN_DISPOSITION.NOT_RUN);
 assert.equal(unrun.usable, false);
 assert.equal(unrun.acceptance, 'NOT RUN');
 assert.equal(unrun.reviewer, 'NOT_RECORDED');
 assert.equal(unrun.review_date, 'NOT_RECORDED');
 assert.equal(unrun.compatibility_claim, 'NOT ESTABLISHED');
 // Positive control: with a completed verification the same input is VERIFIED.
 const good = describeCandidatePinDisposition({ pin, verification: verifiedVerification });
 assert.equal(good.disposition, PIN_DISPOSITION.VERIFIED);
 assert.equal(good.usable, true);
 assert.equal(good.schema, PIN_DISPOSITION_SCHEMA);
 assert.equal(good.pin_commit, pin.commit);
 // A cache row whose digest moved is its own state, never folded back into NOT_RUN.
 assert.equal(describeCandidatePinDisposition({ pin, verification: { ok: false, matched: 0, file_count: 1, counts: { MATCHED: 0, DIGEST_MISMATCH: 1 } } }).disposition, PIN_DISPOSITION.CACHE_MISMATCH);
 assert.equal(describeCandidatePinDisposition({ pin, verification: { ok: false, matched: 0, file_count: 1, counts: {} } }).disposition, PIN_DISPOSITION.NOT_RUN);

 const refused = analyzeContractPairAgainstPin(left, right);
 assert.equal(refused.usable, false);
 assert.equal(refused.candidate_pin.disposition, PIN_DISPOSITION.ABSENT);
 assert.match(refused.reason, /resolvable candidate pin/);
 const alsoRefused = analyzeContractPairAgainstPin(left, right, { pin });
 assert.equal(alsoRefused.usable, false);
 assert.equal(alsoRefused.candidate_pin.disposition, PIN_DISPOSITION.NOT_RUN);
 const accepted = analyzeContractPairAgainstPin(left, right, { pin, verification: verifiedVerification });
 assert.equal(accepted.usable, true);
 assert.equal(accepted.candidate_pin.disposition, PIN_DISPOSITION.VERIFIED);
 assert.equal(accepted.normative, false);
 assert.equal(accepted.review_only, true);
 assert.equal(accepted.acceptance, 'NOT RUN');
 // The pin-free summary is untouched by the additive pin surface.
 assert.equal(analyzeContractPair(left, right).digest_matches, 1);
});

test('Studio-side revision comparison is non-normative Studio logic', () => {
 const side = revisions => ({ contract: 'org.example.cabin_temperature',
  revisions: revisions.map(revision => ({ revision, digest: 'a'.repeat(64), representations: ['parsed-json'], offered: [], required: [] })) });
 assert.equal(compareRevisions('1.0.0', '1.0.0'), 0);
 assert.equal(compareRevisions('1.0.0', '2.1.0'), -1);
 assert.equal(compareRevisions('2.0.0', '1.9.9'), 1);
 assert.equal(compareRevisions('1.0', '1.0.0'), null);
 const pair = analyzeContractPair(side(['2.0.0', '1.0.0']), side(['1.0.0']));
 assert.equal(pair.schema, COMPARISON_SCHEMA);
 assert.equal(pair.normative, false);
 assert.equal(pair.contract_match, true);
 assert.deepEqual(pair.common_revisions, ['1.0.0']);
 assert.equal(pair.digest_matches, 1);
 assert.equal(pair.first_revision_order, 'LEFT_NEWER');
 assert.equal(pair.acceptance, 'NOT RUN');
 const unusable = analyzeContractPair(null, side(['1.0.0']));
 assert.equal(unusable.usable, false);
});
