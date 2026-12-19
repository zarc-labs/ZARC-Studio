// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

/* RI-11: exercises the ordering and identity claims of the Node OAIF 2.0.0 canonical
   core (`core/oaif2-canonical.mjs`) that the discovery suite leaves unproven.

   What is already proved elsewhere, and therefore NOT repeated here: BMP key order,
   astral-vs-astral order, lone-surrogate refusal on the direct helper, non-integer
   numbers, array-order sensitivity, YAML numeric-token refusal, ambiguous-scalar
   retention, YAML subset refusals, trailing-LF exclusion and the 13 golden digests —
   all in `tests/oaif2-canonical.test.mjs`.

   What this suite adds, and why each leg is load-bearing:

   1. A SEPARATING ORDER CONTROL. `tests/oaif2-canonical.test.mjs:115` names code-point
      vs code-unit order but uses U+1F4A9 against U+1F600. Both are supplementary plane,
      so their lead surrogates are equal (both U+D83D) and the two orders COINCIDE: that
      leg stays green under a bare `.sort()`. Vector C-02 is the pair that actually
      separates — U+E000 against U+1F600 — and it publishes BOTH digests. Legs 1 and 2
      hold this core to the published code-point digest and refuse the published
      code-unit one, so a revert to the language default turns this red.
   2. TOTALITY. A comparator that only ever sees distinct first code points is untested
      for the prefix case, and `Object.keys` re-sequences integer-like member names into
      ascending numeric slots BEFORE any comparator runs, which is the classic way a
      JS canonicaliser silently breaks a declared key order.
   3. THE NUMERIC REFUSALS THE RULE TEXT NAMES. core.md:24 bounds structural integers to
      +/-(2^53-1) and refuses nonstandard constants; only the non-integer case is asserted
      today.
   4. BOTH NESTING UNITS. The candidate applies its 48-level limit twice — `scan_json_depth`
      over raw container characters in the text and `check_tree` over tree depth (root at
      depth 1, keys counted as nodes, refused above 49). They are not equivalent, and
      neither was exercised at all before this suite.
   5. CROSS-REPRESENTATION AGREEMENT. core.md:24 admits two authoring formats for one
      document. The YAML reader is digest-pinned against the upstream examples; the JSON
      reader has never been asserted to reach the same bytes for the same document, nor
      canonicalisation to be a fixed point.
   6. ONE DECLARED MODEL, THREE CODE PATHS. Studio carries three implementations of
      core.md:26. Independent implementations are the point, but nothing asserted they
      still agree; this suite pins their agreement AND their measured, deliberate
      disagreement on the nesting limit, so a drift is named rather than assumed.

   Authority: zarc-labs/OAIF revision 932cdee7d47ff94adbf844ca27daca90bb932a30 (tree
   69285762bd0720a38ba51d8f2b89a501153d3cf2), `specification/core.md:24` and `:26`, read
   from the pinned objects. No OAIF byte is fetched or vendored here; the digests and
   negative controls come from `tests/fixtures/oaif-200/vectors.json`, which this suite
   opens read-only and never modifies. Agreement with the reference implementation is
   review evidence only and is not a consumer-cutover claim. */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OAIF2_LIMITS,
  InvalidContract,
  canonicalBytes,
  canonicalFileBytes,
  checkTree,
  compareCodePointStrings,
  digestHex,
  parseStrictJson,
  scanJsonNesting,
  sortedKeys,
  strictInt,
} from '../core/oaif2-canonical.mjs';
import { compareCodeUnits } from '../core/canonical-order.mjs';
import { parseYamlSubset } from '../core/oaif2-yaml-subset.mjs';
import { canonicalBytes as pythonMirrorBytes, MAX_DEPTH as MIRROR_MAX_DEPTH } from '../core/oaif200-canonical.mjs';
import { canonicalText as ruleCanonicalText, MAX_NESTING_DEPTH } from '../tools/oaif-200-rule.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VECTORS = Object.fromEntries(
  JSON.parse(readFileSync(join(REPO, 'tests', 'fixtures', 'oaif-200', 'vectors.json'), 'utf8'))
    .vectors.map(vector => [vector.id, vector]));

const txt = bytes => new TextDecoder('utf8').decode(bytes);
const sha256 = text => createHash('sha256').update(text, 'utf8').digest('hex');
const vector = id => {
  const found = VECTORS[id];
  assert.ok(found, 'the published set must carry vector ' + id);
  return found;
};
/* Some vectors publish an `input` object, others only the text they were authored from.
   Resolving it here keeps a leg from silently testing `undefined`. */
const vectorValue = published => (Object.prototype.hasOwnProperty.call(published, 'input')
  ? published.input
  : parseStrictJson(published.input_text));

/* The order core.md:26 refuses, written through the shared module's explicit
   code-unit comparator on purpose: this is the shape a revert produces, so it must
   not be routed through production code. It is spelled `compareCodeUnits` rather
   than a bare `.sort()` so the sweep in tests/oaif200-canonical-order.test.mjs can
   tell a deliberate negative control from an unmigrated canonicaliser without
   needing an exemption for this file — the same treatment that estate already uses
   for its other control (tests/zarc-oaif-200-vectors.test.mjs). Behaviour is
   unchanged: the default comparator IS code-unit ordering. */
const codeUnitCanonical = value => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(codeUnitCanonical).join(',') + ']';
  return '{' + Object.keys(value).sort(compareCodeUnits)
    .map(key => JSON.stringify(key) + ':' + codeUnitCanonical(value[key])).join(',') + '}';
};

/* ---------------------------------------------- 1. the separating control exists */

test('vector C-02 separates code-point from code-unit order for this core', () => {
  const published = vector('C-02');
  const keys = Object.keys(published.input);
  const codePoints = keys.map(key => [...key].map(ch => ch.codePointAt(0)));
  assert.deepEqual(codePoints, [[0xe000], [0x1f600]],
    'precondition: C-02 holds one private-use BMP character and one supplementary-plane character');
  const codeUnitOrder = [...keys].sort();
  const codePointOrder = [...keys].sort(compareCodePointStrings);
  assert.notDeepEqual(codeUnitOrder, codePointOrder,
    'the two orders must disagree on this pair, or the vector proves nothing about them');
  assert.deepEqual(codePointOrder, published.expect.key_order, 'C-02 publishes the code-point order');
  assert.notEqual(published.expect.digest, published.negative.digest_if_keys_sorted_by_code_unit);
});

test('the Node core reproduces vector C-02 and refuses its published code-unit digest', async () => {
  const published = vector('C-02');
  const text = txt(canonicalBytes(published.input));
  assert.equal(text, published.expect.canonical_text, 'canonical text through core/oaif2-canonical.mjs');
  assert.equal(await digestHex(published.input), published.expect.digest, 'published code-point digest');
  const wrong = published.negative.digest_if_keys_sorted_by_code_unit;
  assert.equal(sha256(codeUnitCanonical(published.input)), wrong,
    'precondition: the code-unit form yields the published negative digest');
  assert.notEqual(await digestHex(published.input), wrong,
    'a core.md:26 canonicaliser ordered by UTF-16 code units is not what this core emits');
  // The same must hold on the other side of the text boundary, not only for a live object.
  assert.equal(txt(canonicalBytes(parseStrictJson(published.input_text))), published.expect.canonical_text,
    're-reading the authored text reaches the same member order');
});

/* ---------------------------------------------- 2. order is total, not incidental */

test('member ordering is a total order that survives numeric key slots', () => {
  // Prefix tie-break: a shorter prefix sorts first, and the walk must not read past the
  // shorter string (the loop exits on the first exhausted side).
  assert.deepEqual(sortedKeys(['ab', 'a', 'abc']), ['a', 'ab', 'abc']);
  assert.deepEqual(sortedKeys(['', ' ', '~', 'z']), ['', ' ', 'z', '~'],
    'a plain code-point walk puts U+007A before U+007E, unlike a collating compare');
  assert.deepEqual(sortedKeys(['\u00e9', 'e\u0301', 'E']), ['E', 'e\u0301', '\u00e9'],
    'no normalization or case folding: raw code points only');
  assert.equal(compareCodePointStrings('a', 'a'), 0, 'equal strings tie at zero');
  assert.equal(Math.sign(compareCodePointStrings('a', 'ab')), -1);
  assert.equal(Math.sign(compareCodePointStrings('ab', 'a')), 1);
  assert.equal(compareCodePointStrings('\u{10FFFF}', '\u{10FFFE}'), 1);
  assert.equal(compareCodePointStrings('z', '\u{1F600}'), -1,
    'a BMP letter precedes any supplementary-plane code point');

  // The hazard the rescue record named: Object.keys hands integer-like names back in
  // ascending NUMERIC slot order, ahead of every string key, whatever the insertion
  // order was. Re-sorting is what makes the declared order hold.
  const numeric = { a: 3, '10': 1, '9': 2, '01': 4 };
  assert.deepEqual(Object.keys(numeric), ['9', '10', 'a', '01'],
    'precondition: the engine really does re-sequence integer-like names');
  assert.equal(txt(canonicalBytes(numeric)), '{"01":4,"10":1,"9":2,"a":3}',
    'canonical members order as strings by code point, not as numeric key slots');

  // Purity: canonicalisation must not mutate the document it is called on.
  const source = { c: 1, b: 2, a: 3 };
  const before = Object.keys(source).join(',');
  sortedKeys(Object.keys(source));
  canonicalBytes(source);
  assert.equal(Object.keys(source).join(','), before, 'canonicalisation leaves the source object alone');
});

test('ordering is independent of insertion order at every depth', async () => {
  const published = vector('C-06');
  // C-06 is the vector whose whole point is that sorting is recursive: sorting only the
  // top level yields its own published negative digest.
  assert.equal(txt(canonicalBytes(published.input)), published.expect.canonical_text);
  assert.equal(await digestHex(published.input), published.expect.digest);
  assert.notEqual(await digestHex(published.input), published.negative.digest_if_only_top_level_keys_sorted);
  const shuffled = { b: { a: [{ y: 2, x: 3 }], z: 1 }, a: [1, { q: 1, p: 2 }] };
  assert.equal(txt(canonicalBytes(shuffled)), txt(canonicalBytes(published.input)),
    'a differently-inserted but equal document canonicalises identically');
  assert.equal(await digestHex(shuffled), published.expect.digest);
});

/* ---------------------------------------------- 3. the numeric refusal surface */

test('non-finite, negative-zero and out-of-range numbers are refused, not approximated', () => {
  // core.md:24 bounds structural integers to +/-(2^53-1); allow_nan=False refuses the
  // rest. Both refusals must be reachable from the digest path, not only from checkTree.
  const refused = [NaN, Infinity, -Infinity, -0, 2 ** 53, 2 ** 53 + 1, -(2 ** 53) - 1, 1.5, -2.75, 1e300];
  for (const value of refused) {
    assert.throws(() => canonicalBytes({ n: value }), InvalidContract, String(value));
    assert.throws(() => checkTree({ n: value }), InvalidContract, 'checkTree ' + String(value));
  }
  assert.equal(txt(canonicalBytes({ n: Number.MAX_SAFE_INTEGER })), '{"n":9007199254740991}');
  assert.equal(txt(canonicalBytes({ n: -Number.MAX_SAFE_INTEGER })), '{"n":-9007199254740991}');
  assert.equal(txt(canonicalBytes({ n: 0 })), '{"n":0}', 'a plain zero is structural');
  assert.throws(() => canonicalFileBytes({ n: NaN }), InvalidContract,
    'the file form runs the same refusals, not only canonicalBytes');
});

test('strictInt reproduces the reference token grammar', () => {
  assert.equal(strictInt('9007199254740991'), 9007199254740991);
  assert.equal(strictInt('-9007199254740991'), -9007199254740991);
  assert.equal(strictInt('0'), 0);
  for (const token of ['-0', '007', '+5', '1e3', '1.0', '', '99999999999999999', '9007199254740992']) {
    assert.throws(() => strictInt(token), InvalidContract, JSON.stringify(token));
  }
  // The 17-character ceiling is the reference's textual guard. Measured here rather than
  // assumed independent: every 17-digit integer is >= 10^16 > 2^53-1, so on this path the
  // magnitude test already refuses it and the ceiling is an early-out, not a wider rule.
  assert.throws(() => strictInt('10000000000000000'), InvalidContract);
  assert.equal(Number.isSafeInteger(10000000000000000), false,
    'precondition: 10^16 is past 2^53-1, so both guards reach the same verdict');
  assert.equal(strictInt('9007199254740990'), 9007199254740990,
    'a 16-digit token inside the bound is admitted, so the ceiling is not a length cap alone');
});

test('the JSON text path refuses the constants and forms core.md:24 names', () => {
  for (const [label, source] of [
    ['duplicate name', '{"a":1,"a":2}'],
    ['nested duplicate name', '{"o":{"a":1,"a":2}}'],
    ['NaN', '{"a":NaN}'],
    ['Infinity', '{"a":Infinity}'],
    ['-Infinity', '{"a":-Infinity}'],
    ['exponent', '{"a":1e2}'],
    ['decimal', '{"a":1.0}'],
    ['negative zero', '{"a":-0}'],
    ['out of range', '{"a":99999999999999999}'],
    ['trailing text', '{"a":1}x'],
    ['leading text', ' x'],
  ]) {
    assert.throws(() => parseStrictJson(source), InvalidContract, label + ': ' + source);
  }
});

/* ---------------------------------------------- 4. both nesting units */

const nestArrays = n => '['.repeat(n) + ']'.repeat(n);
const nestObjects = n => '{"n":'.repeat(n) + '1' + '}'.repeat(n);

test('the read path enforces the text nesting limit in the candidate\'s own unit', () => {
  assert.equal(OAIF2_LIMITS.maxDepth, 48, 'core.md:24 limits nesting to 48 levels');
  // scan_json_depth refuses when the OPEN-CONTAINER level exceeds MAX_DEPTH, and it is
  // quote- and escape-aware, so braces inside a string are not structure.
  assert.equal(scanJsonNesting('{"a":"[[[[[[}{},{}"}, "b":{}'), 0, 'string contents do not count');
  assert.doesNotThrow(() => scanJsonNesting('{"a":"\\\\"}'), 'an escaped backslash must not eat the quote');
  for (const n of [1, 47, 48]) {
    assert.doesNotThrow(() => scanJsonNesting(nestArrays(n)), 'arrays at ' + n);
    assert.doesNotThrow(() => parseStrictJson(nestArrays(n)), 'read arrays at ' + n);
    assert.doesNotThrow(() => parseStrictJson(nestObjects(n)), 'read objects at ' + n);
  }
  for (const n of [49, 50, 64]) {
    assert.throws(() => scanJsonNesting(nestArrays(n)), InvalidContract, 'arrays scan at ' + n);
    assert.throws(() => parseStrictJson(nestArrays(n)), InvalidContract, 'read arrays at ' + n);
    assert.throws(() => parseStrictJson(nestObjects(n)), InvalidContract, 'read objects at ' + n);
  }
});

test('the two candidate depth gates refuse different documents, and both are enforced', () => {
  // The measured asymmetry: check_tree walks a root at depth 1 and counts object keys as
  // nodes, so an array-only chain reaches tree depth 49 legitimately while a 49-deep
  // object is already over. A reader implementing only one gate accepts what the
  // reference reader refuses, so both limits are asserted here rather than merged.
  assert.equal(OAIF2_LIMITS.maxDepth + 1, 49, 'check_tree rejects depth > MAX_DEPTH + 1');
  assert.throws(() => checkTree(JSON.parse(nestObjects(49))), InvalidContract,
    'a 49-deep object exceeds tree depth because keys count as nodes');
  assert.doesNotThrow(() => checkTree(JSON.parse(nestArrays(49))),
    'a 49-deep array is within tree depth but outside the text limit');
  // ...which is exactly why the text scan runs first, and why it now bites:
  assert.throws(() => canonicalBytes(parseStrictJson(nestArrays(49))), InvalidContract);
  assert.doesNotThrow(() => canonicalBytes(parseStrictJson(nestArrays(48))));
  // encodeNode keeps its own guard so a live object cannot bypass the reader.
  assert.throws(() => canonicalBytes(JSON.parse(nestObjects(49))), InvalidContract);
  assert.throws(() => canonicalBytes(JSON.parse(nestArrays(50))), InvalidContract);
  assert.doesNotThrow(() => canonicalBytes(JSON.parse(nestArrays(49))));
});

test('the node and byte limits refuse before the document is walked to completion', () => {
  assert.equal(OAIF2_LIMITS.maxBytes, 1048576, 'core.md:24 caps encoded source at 1 MiB');
  assert.equal(OAIF2_LIMITS.maxNodes, 50000, 'core.md:24 caps parsed nodes at 50,000');
  const atLimit = '[' + Array.from({ length: OAIF2_LIMITS.maxNodes - 1 }, () => '1').join(',') + ']';
  assert.doesNotThrow(() => parseStrictJson(atLimit), 'one fewer than the ceiling is admitted');
  const overLimit = '[' + Array.from({ length: OAIF2_LIMITS.maxNodes }, () => '1').join(',') + ']';
  assert.throws(() => parseStrictJson(overLimit), InvalidContract, 'the ceiling is exclusive');
  assert.throws(() => parseStrictJson('"' + 'x'.repeat(OAIF2_LIMITS.maxBytes) + '"'), InvalidContract,
    'the 1 MiB source cap fires on the text');
  // Keys are nodes too, exactly as the reference pushes them onto its pending stack.
  const wide = {};
  for (let i = 0; i < OAIF2_LIMITS.maxNodes; i += 1) wide['k' + i] = 1;
  assert.throws(() => checkTree(wide), InvalidContract, 'a key-bearing object counts its keys');
});

/* ---------------------------------------------- 5. cross-representation agreement */

test('the JSON text path and the controlled YAML path agree on one document', async () => {
  const cases = [
    [{ b: 1, a: [1, 2] }, 'b: 1\na: [1, 2]\n'],
    [{ z: { y: 1, x: [true, null, 's'] } }, 'z:\n  y: 1\n  x:\n    - true\n    - null\n    - s\n'],
    [{ '\uE000': 2, '\u{1F600}': 1 }, '"\uE000": 2\n"\u{1F600}": 1\n'],
    [{ n: Number.MAX_SAFE_INTEGER }, 'n: 9007199254740991\n'],
    [{ s: 'a: b, c #d' }, 's: "a: b, c #d"\n'],
  ];
  for (const [object, yamlSource] of cases) {
    const jsonText = txt(canonicalBytes(object));
    const viaJson = txt(canonicalBytes(parseStrictJson(jsonText)));
    const viaYaml = txt(canonicalBytes(parseYamlSubset(yamlSource)));
    assert.equal(viaJson, viaYaml, 'bytes disagree for ' + JSON.stringify(object) + ' / ' + yamlSource.trim());
    assert.equal(viaJson, jsonText, 'the JSON round trip is the identity on canonical bytes');
    assert.equal(await digestHex(parseStrictJson(jsonText)), await digestHex(parseYamlSubset(yamlSource)),
      'and both representations carry one digest');
  }
  // Both readers must refuse the same out-of-range quantity, from the same clause.
  assert.throws(() => parseStrictJson('{"n":9007199254740992}'), InvalidContract, 'json out of range');
  assert.throws(() => parseYamlSubset('n: 9007199254740992\n'), InvalidContract, 'yaml out of range');
  assert.throws(() => parseStrictJson('{"n":1.5}'), InvalidContract, 'json non-integer');
  assert.throws(() => parseYamlSubset('n: 1.5\n'), InvalidContract, 'yaml non-integer');
});

test('canonicalisation is a fixed point and the file form differs only by the LF', async () => {
  for (const id of ['C-01', 'C-02', 'C-03', 'C-04', 'C-05', 'C-06']) {
    const published = vector(id);
    const first = canonicalBytes(vectorValue(published));
    const again = canonicalBytes(parseStrictJson(txt(first)));
    assert.equal(txt(again), txt(first), id + ' re-canonicalising canonical bytes is the identity');
    const file = canonicalFileBytes(vectorValue(published));
    assert.equal(file.length, first.length + 1, id + ' the file form adds exactly one byte');
    assert.equal(file[file.length - 1], 0x0a, id + ' and that byte is the LF');
    assert.equal(txt(file.slice(0, file.length - 1)), txt(first), id + ' the body is unchanged');
    assert.equal(await digestHex(vectorValue(published)), sha256(txt(first)),
      id + ' the digest covers the compact bytes without the file delimiter');
  }
});

test('the remaining published canonical negatives stay distinct through this core', async () => {
  // C-03 raw non-ASCII, C-04 array order preserved, C-05 no trailing LF in the digest.
  const escaped = value => txt(canonicalBytes(value))
    .replace(/[\u0080-\uffff]/g, ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  const sortedArrays = value => {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) {
      return '[' + value.map(sortedArrays).sort(compareCodePointStrings).join(',') + ']';
    }
    return '{' + sortedKeys(Object.keys(value))
      .map(k => JSON.stringify(k) + ':' + sortedArrays(value[k])).join(',') + '}';
  };
  const checks = [
    ['C-03', 'digest_if_ascii_escaped', value => sha256(escaped(value))],
    ['C-04', 'digest_if_arrays_sorted', value => sha256(sortedArrays(value))],
    ['C-05', 'sha256_of_the_lf_terminated_bytes', value => sha256(txt(canonicalBytes(value)) + '\n')],
  ];
  for (const [id, negativeKey, build] of checks) {
    const published = vector(id);
    assert.equal(txt(canonicalBytes(published.input)), published.expect.canonical_text, id + ' text');
    assert.equal(await digestHex(published.input), published.expect.digest, id + ' digest');
    assert.equal(build(JSON.parse(published.input_text)), published.negative[negativeKey],
      id + ' precondition: the published negative reproduces from the named mutation');
    assert.notEqual(await digestHex(published.input), published.negative[negativeKey],
      id + ' this core shows the refused behaviour');
  }
});

/* ---------------------------------------------- 6. three paths, one declared model */

const AGREEMENT_CORPUS = [
  { '\uE000': 1, '\u{1F600}': 2 }, { Z: 1, a: 2, '\u00e4': 3, '\u00e9': 4 },
  { '10': 1, '9': 2, a: 3, '1': 4 }, { '': 1, ' ': 2, '~': 3 }, { nested: { deep: [1, { k: 'v' }, null] } },
  { ctrl: 'a\u0001b\u001fc', quote: 'a\u0022b\\c', slash: 'a/b', ls: '\u2028\u2029' },
  { astral: '\u{1F600}', combining: 'e\u0301', cjk: '\u66F2', tab: 'a\t b' },
  { neg: -1, zero: 0, max: Number.MAX_SAFE_INTEGER }, { l: [[], {}, null, true, false, ''] },
];

test('the three Studio implementations of core.md:26 still emit one byte string', () => {
  for (const value of AGREEMENT_CORPUS) {
    const node = txt(canonicalBytes(value));
    const mirror = txt(pythonMirrorBytes(value));
    const rule = ruleCanonicalText(value);
    assert.equal(mirror, node, 'core/oaif200-canonical.mjs disagrees with core/oaif2-canonical.mjs on ' + node);
    assert.equal(rule, node, 'tools/oaif-200-rule.mjs disagrees with core/oaif2-canonical.mjs on ' + node);
  }
});

/* The measured scope of that agreement. The candidate's `canonical(doc)` runs its tree check
   INSIDE the serialiser, so a non-integer or out-of-range number is refused even when it arrives
   as a live value rather than as text. `core/oaif2-canonical.mjs` and `core/oaif200-canonical.mjs`
   reproduce that composition; `tools/oaif-200-rule.mjs` puts those refusals on its reader
   (`strictParse`, core.md:24) and its core.md:26 serializer accepts any finite JSON number, with
   the negative-zero choice stated in its own source comment. That is a real difference in the
   refusal set, so it is asserted here as a measured boundary rather than papered over by only
   comparing documents all three accept. */
test('the two candidate-bounded cores refuse what the reference canonical() refuses at the serializer', () => {
  const verdict = run => {
    try { run(); return 'ACCEPTED'; } catch { return 'REFUSED'; }
  };
  // Each row is the reference behaviour measured from the pinned candidate bytes.
  const rows = [
    ['NaN', { n: NaN }, 'REFUSED'],
    ['Infinity', { n: Infinity }, 'REFUSED'],
    ['-Infinity', { n: -Infinity }, 'REFUSED'],
    ['non-integer 1.5', { n: 1.5 }, 'REFUSED'],
    ['float zero 0.0', { n: 0.0 }, 'ACCEPTED'],
    ['negative zero', { n: -0 }, 'REFUSED'],
    ['above 2^53-1', { n: 2 ** 53 }, 'REFUSED'],
    ['exactly 2^53-1', { n: Number.MAX_SAFE_INTEGER }, 'ACCEPTED'],
  ];
  for (const [label, value, expected] of rows) {
    assert.equal(verdict(() => canonicalBytes(value)), expected, 'core/oaif2-canonical.mjs ' + label);
    assert.equal(verdict(() => pythonMirrorBytes(value)), expected, 'core/oaif200-canonical.mjs ' + label);
  }
  // The refusal is the module's own typed refusal, not a TypeError escaping the encoder.
  for (const value of [{ n: NaN }, { n: 1.5 }, { n: -0 }, { n: 2 ** 53 }]) {
    assert.throws(() => canonicalBytes(value), InvalidContract, 'core/oaif2-canonical.mjs typed refusal');
  }
  // The rule serializer diverges on precisely the numbers its reader owns. Named, not hidden.
  assert.equal(verdict(() => ruleCanonicalText({ n: NaN })), 'REFUSED',
    'the non-finite refusal is shared by all three paths');
  assert.equal(verdict(() => ruleCanonicalText({ n: 1.5 })), 'ACCEPTED',
    'tools/oaif-200-rule.mjs canonicalText is a core.md:26 serializer, not a check_tree gate');
  assert.equal(verdict(() => ruleCanonicalText({ n: 2 ** 53 })), 'ACCEPTED',
    'so an out-of-range number only meets a refusal on its read path');
  assert.throws(() => parseStrictJson('{"n":1.5}'), InvalidContract,
    'and that read path does refuse it: the rule set is complete across both paths');
  assert.throws(() => parseStrictJson('{"n":9007199254740992}'), InvalidContract);
});

test('the nesting limits of the three paths are measured, not assumed equal', () => {
  /* The two canonical cores copy the candidate's authoring limit of 48; the independent rule
     implementation in tools/oaif-200-rule.mjs is written against a wider bound. Feeding the
     SAME live document to all three shows the difference instead of hiding it behind a
     corpus nobody thought to test, and pins each number so a silent change lands here. */
  assert.equal(OAIF2_LIMITS.maxDepth, 48);
  assert.equal(MIRROR_MAX_DEPTH, 48);
  assert.equal(MAX_NESTING_DEPTH, 256);

  const verdict = run => {
    try { run(); return 'ACCEPTED'; } catch { return 'REFUSED'; }
  };
  const deep = nestObjectValue(60);
  assert.equal(verdict(() => canonicalBytes(deep)), 'REFUSED', 'core/oaif2-canonical.mjs stops at 48');
  assert.equal(verdict(() => pythonMirrorBytes(deep)), 'REFUSED', 'core/oaif200-canonical.mjs stops at 48');
  assert.equal(verdict(() => ruleCanonicalText(deep)), 'ACCEPTED',
    'tools/oaif-200-rule.mjs is measured to admit what the candidate-bounded cores refuse');
  assert.equal(verdict(() => ruleCanonicalText(nestObjectValue(257))), 'REFUSED',
    'and its own bound is 256, not unbounded');
  // The reader gate is what closes the gap on the JSON path: the rule text would otherwise
  // hand a 60-deep document to the core, whose tree check alone would admit an array chain.
  assert.equal(verdict(() => parseStrictJson(nestObjects(60))), 'REFUSED');
  assert.equal(verdict(() => canonicalBytes(parseStrictJson(nestArrays(48)))), 'ACCEPTED');
  assert.equal(verdict(() => parseStrictJson(nestArrays(49))), 'REFUSED');
});

/* A live object nested `n` deep, built without going through a text parser so the nesting
   limit under test is the serializer's own rather than the reader's. */
function nestObjectValue(n) {
  let value = 1;
  for (let i = 0; i < n; i += 1) value = { n: value };
  return value;
}
