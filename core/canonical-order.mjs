// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

/* The member-ordering half of OAIF canonicalisation, shared by every Studio
   canonical serialiser that produces digest-bearing bytes.

   Authority: `specification/core.md` of the pinned OAIF 6.0.0 release vendored
   at `examples/oaif-6.0.0/`, whose normalisation text states that "Key
   ordering MUST be by Unicode code point over the decoded scalar value, not
   over UTF-16 code units", names U+1F600 versus U+FFFF as the disagreement, and
   calls the code-point rule normative. The identity of that release — commit,
   tree, interface format and canonicalisation profile — is recorded once in
   `docs/oaif-6.0.0-release-pin.json` and is never restated here, so a re-pin
   cannot leave this file behind. `tests/oaif-canonical-order.test.mjs` reads the
   rule token from the pinned conformance manifest rather than trusting this
   sentence.

   JavaScript's default comparator walks UTF-16 CODE UNITS, which is a different
   total order: a supplementary-plane character is encoded as a lead surrogate
   U+D800..U+DBFF, so `😀` sorts before any BMP character in U+D800..U+FFFF (for
   instance U+E000) under code-unit order and after it under code-point order.
   That divergence is measurable here, not asserted: the pinned corpus publishes
   `object-keys-sorted-by-code-point` among its normalisation rules and vectors
   whose expected key order only the code-point rule produces.

   Lineage, not authority: this ordering was first adopted in this repository
   from `specification/core.md:26` of the frozen 2.0.0 review candidate, whose
   dated captures remain at `docs/oaif-2.0.0-candidate-pin.json` and
   `docs/governance/oaif-200-canonical-order-2026-12-19.md`. Nothing on the live
   surface depends on those bytes; they are kept as evidence.

   Scope of this module, stated so nobody over-reads it: it fixes the ORDER
   only. Each consumer keeps its own serializer, because the remaining
   properties of the profile — compact separators, no insignificant whitespace,
   non-ASCII emitted raw, array order preserved, UTF-8 bytes and no trailing
   newline — already hold at every migrated site, and rewriting those serializers
   would move digests for no rule reason. This module is not an alternative
   canonical model and not a validator: `core/oaif-canonical.mjs` is the
   representation engine, and it imports this comparator rather than keeping a
   second one, so the two cannot drift.

   `core` is environment-neutral: no Node built-in and no import. */

/** The rule token the pinned conformance corpus carries with every vector that
 * canonicalises an object, kept in one place so a refusal message and a test can
 * name the same authority. */
export const OAIF_CANONICAL_ORDER_RULE = 'object-keys-sorted-by-code-point';

/**
 * Total order over strings by Unicode code point, then by remaining length, so
 * a shorter prefix sorts first. Surrogate pairs advance two UTF-16 units and
 * count as one comparison unit.
 */
export function compareCodePoints(a, b) {
  let left = 0;
  let right = 0;
  while (left < a.length && right < b.length) {
    const ca = a.codePointAt(left);
    const cb = b.codePointAt(right);
    if (ca !== cb) return ca < cb ? -1 : 1;
    left += ca > 0xffff ? 2 : 1;
    right += cb > 0xffff ? 2 : 1;
  }
  if (left < a.length) return 1;
  if (right < b.length) return -1;
  return 0;
}

/**
 * The order the pinned profile refuses, reproduced here for one purpose: the
 * negative control in `tests/oaif-canonical-order.test.mjs` has to be able to
 * show that a code-unit comparator and a code-point comparator disagree, and it
 * must do so without depending on `Array.prototype.sort` defaults elsewhere in
 * the tree. No production canonicaliser may call this.
 */
export function compareCodeUnits(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Own enumerable member names of a mapping, in canonical code-point order.
 * Takes the value rather than the key array so a call site reads as one intent:
 * `sortedMemberNames(value).map(...)`.
 */
export function sortedMemberNames(value) {
  return Object.keys(value).sort(compareCodePoints);
}
