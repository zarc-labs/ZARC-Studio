// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

/* The member-ordering half of OAIF 2.0.0 canonicalisation, shared by every
   Studio canonical serialiser that produces digest-bearing bytes.

   Authority: `specification/core.md:26` of the frozen 2.0.0 review candidate,
   zarc-labs/OAIF commit 932cdee7d47ff94adbf844ca27daca90bb932a30 (tree
   69285762bd0720a38ba51d8f2b89a501153d3cf2), as recorded by
   `docs/oaif-2.0.0-candidate-pin.json`. The clause orders object members by
   Unicode CODE POINT. JavaScript's default comparator walks UTF-16 CODE UNITS,
   which is a different total order: a supplementary-plane character is encoded
   as a lead surrogate U+D800..U+DBFF, so `😀` sorts before any BMP character in
   U+D800..U+FFFF (for instance U+E000) under code-unit order and after it under
   code-point order. `tests/fixtures/oaif-200/vectors.json` publishes both
   digests for that pair as vector C-02, so the divergence is measurable rather
   than asserted.

   Scope of this module, stated so nobody over-reads it: it fixes the ORDER
   only. Each consumer keeps its own serializer, because the remaining
   properties of `core.md:26` — compact separators, no insignificant
   whitespace, non-ASCII emitted raw, array order preserved, UTF-8 bytes and no
   trailing newline — already hold at every migrated site, and rewriting those
   serializers would move digests for no rule reason. This module is not an
   alternative canonical model and not a validator: the rule implementation the
   shared vector set is proved against stays `tools/oaif-200-rule.mjs`, and
   `tests/oaif200-canonical-order.test.mjs` asserts the two orderings agree.

   `core` is environment-neutral: no Node built-in and no import. */

/** The clause every migrated canonicaliser implements, kept in one place so a
 * refusal message and a test can name the same authority. */
export const OAIF_CANONICAL_ORDER_CLAUSE = 'specification/core.md:26';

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
 * The order `core.md:26` refuses, reproduced here for one purpose: the negative
 * control in `tests/oaif200-canonical-order.test.mjs` has to be able to show
 * that a code-unit comparator and a code-point comparator disagree, and it must
 * do so without depending on `Array.prototype.sort` defaults elsewhere in the
 * tree. No production canonicaliser may call this.
 */
export function compareCodeUnits(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Own enumerable member names of a mapping, in canonical (`core.md:26`) order.
 * Takes the value rather than the key array so a call site reads as one intent:
 * `sortedMemberNames(value).map(...)`.
 */
export function sortedMemberNames(value) {
  return Object.keys(value).sort(compareCodePoints);
}
