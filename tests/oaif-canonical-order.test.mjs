/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// The code-point member order, proved against the pinned release bytes rather than asserted.
//
// This suite replaces the control that was carried out of the retired 2.0.0-era island. Two things
// had to survive that retirement: the ordering law itself (now stated against the vendored release
// specification and conformance corpus) and the negative control that makes the law non-vacuous
// (a UTF-16 code-unit comparator and a code-point comparator must be shown to DISAGREE).
//
// It also refuses a duplicate implementation. core/canonical-order.mjs owns the comparator and
// core/oaif-canonical.mjs imports it; a second copy in the engine — which is what this repository
// carried until now — would let the two orderings drift while every digest still looked plausible.
//
// Honesty boundary: this proves an ordering and a byte-level agreement over published vectors. It
// authorizes nothing, admits no normative status for any revision, and records no reviewer,
// approver, acceptance or conformance result.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const readJson = relative => JSON.parse(readFileSync(new URL('../' + relative, import.meta.url), 'utf8'));

/** Every key the vectors use, plus the supplementary-plane pair the rule is named for. */
const PROBES = ['0', 'A', 'Z', '_', '_z', 'a', '~', '\u{1F600}', '\uE000', '\uFFFF', 'ü', 'bü',
  'café', 'É', '中文', '', 'aa', 'a\u{1F600}', '\u{1F600}a', '😀x', 'x😀'];

test('the ordering rule is read from the pinned corpus, not typed into the module', async () => {
  const { OAIF_CANONICAL_ORDER_RULE } = await import('../core/canonical-order.mjs');
  const manifest = readJson('examples/oaif-6.0.0/conformance/manifest.json');
  assert.ok(manifest.normalization_rules.includes(OAIF_CANONICAL_ORDER_RULE),
    `the rule token ${OAIF_CANONICAL_ORDER_RULE} is not among the pinned corpus rules `
    + `${JSON.stringify(manifest.normalization_rules)}`);
  const engine = await import('../core/oaif-canonical.mjs');
  assert.ok(engine.OAIF_NORMALIZATION_RULES.includes(OAIF_CANONICAL_ORDER_RULE),
    'the representation engine states a rule set that omits the ordering rule it implements');
  assert.equal(engine.OAIF_CANONICAL_PROFILE, manifest.profile,
    'the engine states a canonicalisation profile different from the pinned corpus');
});

test('one comparator implementation is shared by both core modules', async () => {
  const order = await import('../core/canonical-order.mjs');
  const engine = await import('../core/oaif-canonical.mjs');
  assert.equal(engine.compareCodePoints, order.compareCodePoints,
    'core/oaif-canonical.mjs carries its own comparator instead of importing the one owner; a second '
    + 'implementation can drift from the ordering every Studio serialiser uses');
});

test('code-point order and UTF-16 code-unit order disagree, which makes the rule measurable', async () => {
  const { compareCodePoints, compareCodeUnits } = await import('../core/canonical-order.mjs');
  const plane1 = '\u{1F600}';
  const bmp = '\uE000';
  assert.ok(compareCodePoints(plane1, bmp) > 0,
    'by code point U+1F600 sorts after U+E000; the pinned specification names exactly this pair');
  assert.ok(compareCodeUnits(plane1, bmp) < 0,
    'the refused code-unit order no longer disagrees with the code-point order — the negative control '
    + 'is vacuous and the suite proves nothing about which comparator ran');
  const disagreements = [];
  for (const left of PROBES) {
    for (const right of PROBES) {
      if (Math.sign(compareCodePoints(left, right)) !== Math.sign(compareCodeUnits(left, right))) {
        disagreements.push([left, right]);
      }
    }
  }
  assert.ok(disagreements.length > 0, 'no probe pair separates the two orders, so the control proves nothing');
});

test('the comparator is a total order that agrees with an independent code-point reference', async () => {
  const { compareCodePoints, sortedMemberNames } = await import('../core/canonical-order.mjs');
  const rank = value => Array.from(value).map(character => character.codePointAt(0));
  const reference = (left, right) => {
    const a = rank(left);
    const b = rank(right);
    for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
      if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
    }
    return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
  };
  const pairs = [];
  for (const left of PROBES) {
    for (const right of PROBES) pairs.push([left, right]);
  }
  const drifted = pairs.filter(([left, right]) => Math.sign(compareCodePoints(left, right))
    !== Math.sign(reference(left, right)));
  assert.deepEqual(drifted, [], `${drifted.length} of ${pairs.length} probe pairs disagree with the `
    + 'independent code-point reference implementation');
  for (const [left, right] of pairs) {
    const forward = compareCodePoints(left, right);
    const reverse = compareCodePoints(right, left);
    assert.equal(forward === 0 ? 0 : forward, reverse === 0 ? 0 : -reverse,
      `antisymmetry fails for ${left}|${right}`);
  }
  const sorted = [...PROBES].sort(compareCodePoints);
  assert.deepEqual(sorted, [...PROBES].sort(reference), 'sorting with the module comparator differs from sorting with the reference');
  const first = sorted[0];
  assert.deepEqual(sortedMemberNames({ [sorted[2]]: 3, [sorted[0]]: 1, [sorted[1]]: 2 }),
    [first, sorted[1], sorted[2]], 'sortedMemberNames does not emit code-point order');
});

test('sortedMemberNames fixes the integer-like key order JavaScript imposes on a rebuild', async () => {
  const { sortedMemberNames } = await import('../core/canonical-order.mjs');
  const rebuilt = Object.fromEntries([['~', 9], ['a', 1], ['0', 8], ['A', 6]]);
  assert.deepEqual(Object.keys(rebuilt), ['0', '~', 'a', 'A'],
    'precondition: an ECMAScript object enumerates the integer-like key first whatever the insertion order was');
  assert.deepEqual(sortedMemberNames(rebuilt), ['0', 'A', 'a', '~'],
    'sortedMemberNames must return code-point order over the decoded names, not enumeration order');
});

test('every flat pinned vector canonicalises to the key order this comparator produces', async () => {
  const { sortedMemberNames } = await import('../core/canonical-order.mjs');
  const manifest = readJson('examples/oaif-6.0.0/conformance/manifest.json');
  const accepted = manifest.vectors.filter(row => row.outcome === 'ACCEPT' && row.reader === 'strict-json');
  let checked = 0;
  const wrong = [];
  for (const row of accepted) {
    const vector = readJson('examples/oaif-6.0.0/conformance/' + row.path);
    if (vector.input.mode !== 'inline_text') continue;
    const parsed = JSON.parse(vector.input.text);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
    const scalars = Object.values(parsed).every(value => value === null || typeof value !== 'object');
    if (!scalars || Object.keys(parsed).length === 0) continue;
    const rebuilt = '{' + sortedMemberNames(parsed)
      .map(key => JSON.stringify(key) + ':' + JSON.stringify(parsed[key])).join(',') + '}';
    if (rebuilt !== vector.expected.canonical_text) wrong.push([row.vector, rebuilt, vector.expected.canonical_text]);
    checked += 1;
  }
  assert.ok(checked >= 3, `only ${checked} flat pinned vectors were exercised; the control is too thin to hold`);
  assert.deepEqual(wrong, [], `${wrong.length} of ${checked} flat pinned vectors canonicalise to a key `
    + `order this comparator does not produce: ${JSON.stringify(wrong[0])}`);
});
