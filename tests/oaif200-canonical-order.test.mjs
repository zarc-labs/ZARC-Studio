// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

/* The code-point ordering migration, proved against the shared vector set.

   Three jobs, in order:

   1. Falsify the migration. OAIF `specification/core.md:26` and UTF-16 code-unit order disagree only
      for a key set holding a BMP character in U+D800..U+FFFF beside a supplementary-plane one, so a
      suite that never exercises that pair cannot tell the two comparators apart. Vector C-02 of the
      published set carries BOTH digests: the code-point result and
      `digest_if_keys_sorted_by_code_unit`. This suite demands migrated Studio canonicalisers
      reproduce the first and refuse the second, so reverting any site to a bare `.sort()` turns this
      red instead of silently restoring the divergence.
   2. Prove the rest of the rule survived the change. C-03 (raw non-ASCII), C-04 (array order
      preserved), C-06 (ordering at every depth) and C-05 (the digest excludes the file's final LF)
      each publish the digest of the one mutation that breaks them. The migration touched member
      order only; these legs measure that nothing else moved.
   3. Close the residual behind itself. A sweep over the tracked sources refuses any canonical-shaped
      member sort that orders by code units, with a short list of named, dated and exact-site
      exemptions and a positive control that re-measures the detector every run, so the divergence
      cannot reopen and cannot grow without a test failing.

   Every expectation is read from `tests/fixtures/oaif-200/vectors.json`, which this suite opens
   read-only. The fixture is byte-pinned by `tests/zarc-oaif-200-vectors.test.mjs` and is not modified
   here. */

import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

import {
  OAIF_CANONICAL_ORDER_CLAUSE,
  compareCodePoints,
  compareCodeUnits,
  sortedMemberNames,
} from '../core/canonical-order.mjs';
import {canonicalJson} from '../lab/hw-board-registry.mjs';
import {sha256Hex} from '../lab/adas-sha256.mjs';
import {approvalDigest} from '../tools/safety-approval.mjs';
import {
  canonicalText as ruleCanonicalText,
  compareCodePoints as ruleCompareCodePoints,
  sortedMemberNames as ruleSortedMemberNames,
} from '../tools/oaif-200-rule.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = path.join(ROOT, 'tests', 'fixtures', 'oaif-200', 'vectors.json');
const vector = id => {
  const found = JSON.parse(readFileSync(FIXTURE, 'utf8')).vectors.find(entry => entry.id === id);
  assert.ok(found, 'the published set must carry vector ' + id);
  return found;
};
const codePoints = value => [...value].map(character => character.codePointAt(0).toString(16).padStart(4, '0'));
const sha256 = text => createHash('sha256').update(text, 'utf8').digest('hex');

/* Negative controls: each one is the shape the published vector says is wrong, assembled here so the
   assertion compares a digest against the fixture's own published alternative rather than against a
   hand-typed hex. `compareCodeUnits` is exported by the shared module for exactly this purpose. */
const controls = {
  codeUnitKeys: value => {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(controls.codeUnitKeys).join(',') + ']';
    return '{' + Object.keys(value).sort(compareCodeUnits)
      .map(k => JSON.stringify(k) + ':' + controls.codeUnitKeys(value[k])).join(',') + '}';
  },
  asciiEscaped: value => canonicalJson(value).replace(/[\u0080-\uffff]/g,
    ch => '\\u' + ch.codePointAt(0).toString(16).padStart(4, '0')),
  sortedArrays: value => {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) {
      return '[' + value.map(item => controls.sortedArrays(item)).sort(compareCodePoints).join(',') + ']';
    }
    return '{' + sortedMemberNames(value).map(k => JSON.stringify(k) + ':' + controls.sortedArrays(value[k])).join(',') + '}';
  },
  topLevelKeysOnly: value => {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(item => controls.topLevelKeysOnly(item)).join(',') + ']';
    const inner = k => {
      const child = value[k];
      if (child === null || typeof child !== 'object') return JSON.stringify(child);
      const walk = c => Array.isArray(c) ? '[' + c.map(walk).join(',') + ']'
        : (c !== null && typeof c === 'object')
          ? '{' + Object.keys(c).map(k2 => JSON.stringify(k2) + ':' + walk(c[k2])).join(',') + '}' : JSON.stringify(c);
      return walk(child);
    };
    return '{' + sortedMemberNames(value).map(k => JSON.stringify(k) + ':' + inner(k)).join(',') + '}';
  },
};

test('the published C-02 key pair genuinely separates the two orders', () => {
  const published = vector('C-02');
  const keys = Object.keys(published.input);
  assert.deepEqual(keys.map(codePoints).sort(), [['1f600'], ['e000']].sort(),
    'precondition: C-02 holds one private-use BMP character and one supplementary-plane character');
  const codeUnitOrder = [...keys].sort();
  const codePointOrder = [...keys].sort(compareCodePoints);
  assert.notDeepEqual(codeUnitOrder, codePointOrder,
    'a code-unit comparator and a code-point comparator must disagree on this pair, or the vector proves nothing');
  for (const [left, right] of [codeUnitOrder, codePointOrder]) {
    assert.equal(compareCodePoints(left, right) * compareCodeUnits(left, right), -1,
      'the shared comparator must invert the code-unit verdict, not merely differ in magnitude');
  }
  assert.deepEqual(codePointOrder, published.expect.key_order, 'C-02 publishes the code-point order');
});

test('migrated Studio canonicalisers reproduce vector C-02 and refuse its code-unit negative', () => {
  const published = vector('C-02');
  const expected = published.expect.digest;
  const wrong = published.negative.digest_if_keys_sorted_by_code_unit;
  assert.notEqual(expected, wrong, 'precondition: the published negative is a different digest');

  /* Real canonicalisers from three layers, so a revert at any one of them is named here rather than
     hidden behind a re-implementation of the rule inside this suite. */
  const text = canonicalJson(published.input);
  assert.equal(text, published.expect.canonical_text, 'lab/hw-board-registry.mjs emits canonical member order');
  assert.equal(sha256Hex(text), expected, 'lab/hw-board-registry.mjs canonicalJson + lab/adas-sha256.mjs');
  assert.equal(approvalDigest(structuredClone(published.input)), expected, 'tools/safety-approval.mjs approvalDigest');

  assert.equal(sha256(controls.codeUnitKeys(published.input)), wrong,
    'precondition: the code-unit form yields the published negative digest');
  assert.notEqual(sha256(text), wrong, 'a Studio canonicaliser ordered by UTF-16 code units is not core.md:26');
  assert.notEqual(controls.codeUnitKeys(published.input), text,
    'precondition: the two forms differ only in member order');
});

test('the migration left the rest of the canonical class intact (C-03, C-04, C-06)', () => {
  const cases = [
    ['C-03', 'digest_if_ascii_escaped', controls.asciiEscaped],
    ['C-04', 'digest_if_arrays_sorted', controls.sortedArrays],
    ['C-06', 'digest_if_only_top_level_keys_sorted', controls.topLevelKeysOnly],
  ];
  for (const [id, negativeKey, build] of cases) {
    const published = vector(id);
    const text = canonicalJson(published.input);
    assert.equal(text, published.expect.canonical_text, id + ' canonical text');
    assert.equal(sha256(text), published.expect.digest, id + ' through lab/hw-board-registry.mjs');
    assert.equal(approvalDigest(structuredClone(published.input)), published.expect.digest,
      id + ' through tools/safety-approval.mjs');
    /* The negative controls have to be applied to the document as it was WRITTEN, not to the
       fixture's `input` object, whose member order was already normalised when the set was authored. */
    assert.equal(sha256(build(JSON.parse(published.input_text))), published.negative[negativeKey],
      id + ' precondition: the published negative reproduces from the named mutation');
    assert.notEqual(sha256(text), published.negative[negativeKey],
      id + ' the migrated canonicaliser shows the refused behaviour');
  }
});

test('the digest covers the compact bytes without the file final LF (vector C-05)', () => {
  const published = vector('C-05');
  const text = canonicalJson(published.input);
  assert.equal(text, published.expect.canonical_text, 'C-05 canonical text');
  assert.ok(!text.endsWith('\n') && !text.endsWith('\r'), 'a canonical serialiser emits no trailing newline');
  assert.equal(text.replace(/"(?:[^"\\]|\\.)*"/g, '""').match(/\s/g), null,
    'the canonical form carries no insignificant whitespace outside string contents');
  assert.equal(sha256(text), published.expect.digest, 'digest over the canonical bytes alone');
  assert.equal(sha256Hex(text), published.expect.digest, 'the domain SHA-256 agrees with node:crypto');
  assert.equal(sha256(text + '\n'), published.negative.sha256_of_the_lf_terminated_bytes,
    'precondition: appending the final LF yields the published negative digest');
  assert.notEqual(sha256(text), published.negative.sha256_of_the_lf_terminated_bytes,
    'C-05 fails if a canonicaliser digests the LF-terminated bytes');
  assert.deepEqual(published.expect.key_order, Object.keys(JSON.parse(published.input_text)),
    'C-05 records the order the input document was written in, which canonicalisation reorders');
  assert.deepEqual(sortedMemberNames(published.input), ['a', 'b'], 'and emits code-point order');
});

test('the shared comparator and the independent rule implementation agree', () => {
  /* Independence is the reason tools/oaif-200-rule.mjs exists: the vector set is agreement between two
     implementations of one clause text, so core/canonical-order.mjs does not import it. This leg is
     the cross-check that keeps the two orders from drifting apart. */
  const corpus = [
    ['', 'a'], ['a', 'b'], ['a', 'ab'], ['ab', 'a'], ['\uE000', '\u{1F600}'], ['\u{1F600}', '\uE000'],
    ['\u{10FFFF}', '\uFFFF'], ['\u{10FFFF}', '\uFFFD'], ['z', '\u{1F600}'], ['é', '\u{1F4A9}'],
    ['\u{1F600}', '\u{1F601}'], ['\uD800\uDC00', '\uFFFF'], ['A', 'a'], ['_', 'a'], ['~', 'z'], ['0', '10'],
  ];
  for (const [left, right] of corpus) {
    assert.equal(Math.sign(compareCodePoints(left, right)), Math.sign(ruleCompareCodePoints(left, right)),
      'compareCodePoints disagrees with the rule implementation on ' + JSON.stringify([left, right]));
  }
  for (const value of [{'b': 1, 'a': 2}, {'\uE000': 1, '\u{1F600}': 2}, {'z': 1, '\u{1F600}': 2, '\uE000': 3},
    {'10': 1, '9': 2, 'a': 3}, {'': 1, ' ': 2, '~': 3}]) {
    assert.deepEqual(sortedMemberNames(value), ruleSortedMemberNames(value),
      'sortedMemberNames disagrees with the rule implementation');
  }
  /* And the two implementations produce one byte string for the whole published canonical class. */
  for (const id of ['C-02', 'C-03', 'C-04', 'C-05', 'C-06']) {
    const published = vector(id);
    assert.equal(ruleCanonicalText(published.input), canonicalJson(published.input),
      id + ' the rule implementation and the migrated canonicaliser disagree on the bytes');
  }
  assert.equal(OAIF_CANONICAL_ORDER_CLAUSE, 'specification/core.md:26');
});

test('sortedMemberNames is a pure code-point order and leaves the source object alone', () => {
  const value = {'\u{1F600}': 1, '\uE000': 2, b: 3, a: 4};
  const before = Object.keys(value).join(',');
  assert.deepEqual(sortedMemberNames(value), ['a', 'b', '\uE000', '\u{1F600}']);
  assert.equal(Object.keys(value).join(','), before, 'the source object is untouched');
  assert.deepEqual(sortedMemberNames({'10': 1, '9': 2, 'a': 3}), ['10', '9', 'a'],
    'members order as strings, not as numeric key slots');
});

/* The sweep. Shape detection over source text: it recognises a canonicaliser as a line that both
   orders a member list with the default (comparator-free) sort and joins it with the canonical
   separators (a `'{'`/`'}'` literal, or a `[k, ` pair), which is how every inventoried site is
   written. It is not a reachability proof, and it is deliberately narrow: it does not fire on
   field-inventory comparisons against a fixed ASCII list, on numeric or ordinal sorts, or on list
   orderings that never reach a digest. Those are incidental sorting, not canonicalisation, and
   "fixing" them would change unrelated behaviour for no rule reason.
   The sweep runs over EVERY tracked non-sdk `.mjs`, test files included, and it never narrowed to
   dodge a finding. Relief is only through CANONICALISER_EXEMPTIONS below, which is exact-site. */
const CODE_UNIT_MEMBER_ORDER = /Object\.keys\([A-Za-z_$][\w$.]*\)\.sort\(\)|\.sort\(\( ?a, ?b ?\) ?=> ?a ?< ?b ?\? ?-1/;
const CANONICAL_JOIN = /'\{'|'\}'|\[\s*k\s*,/;
const CODE_POINT_ORDER = /sortedMemberNames|compareCodePoints|compareCodeUnits/;

/* Every exemption is a (path, line) pair plus the reason it is not a canonicaliser, so the sweep
   cannot be widened by adding a directory, a glob or a prefix. Each site is pinned by NUMBER: if the
   line moves, the leg fails and a person re-reads it. One entry exists and it is not a canonical
   surface that reaches a Studio-authored digest:
   - contracts/schema-subset.mjs:57 — the vendored validator's own member order, inert because nothing
     imports its canonical() and no digest is taken over its output (proved below).

   A second entry relieved `tests/oaif2-canonical-order.test.mjs:96` until 2026-12-19. It is gone
   because the site it named no longer exists, not because its reason expired: #831 rewrote that
   negative control to order members through the named `compareCodeUnits`, which CODE_UNIT_MEMBER_ORDER
   does not match, so the sweep sees no offender there and the exact-site leg below reported the entry as
   stale — which is the behaviour it was written to have. The file is now clean by construction rather
   than by relief, and the leg after this one measures that instead of granting it.

   Recorded rather than fixed here, because it changes what the gate refuses: `compareCodeUnits` sits in
   CODE_POINT_ORDER, the escape hatch meant for code-point-aware ordering, so any line spelling
   `.sort(compareCodeUnits)` escapes the sweep as if it conformed. Measured 2026-12-19, three such lines
   are in the tree — tests/oaif2-canonical-order.test.mjs:99, tests/oaif200-canonical-order.test.mjs:69
   and tests/zarc-oaif-200-vectors.test.mjs:355 — and all three are deliberate negative controls, so the
   hole is not currently walked through. Closing it means dropping `compareCodeUnits` from the hatch and
   re-arguing those three sites as named exemptions, which is an owner decision about gate semantics, not
   a repair this branch should make silently. */
const EXEMPT_CANONICALISER = 'contracts/schema-subset.mjs';
const EXEMPT_TEST_CONTROL = 'tests/oaif2-canonical-order.test.mjs';
const CANONICALISER_EXEMPTIONS = [
  {file: EXEMPT_CANONICALISER, line: 57},
].map(entry => entry.file + ':' + entry.line);

/* The sweep body, as a pure function of (relative paths, root) so the positive control below can run
   it over a synthetic tree. Shape only; it reads no import graph, which is why the exemption list has
   to be exact-site rather than inferred. */
function scanForCodeUnitCanonicalisers(files, root) {
  const offenders = [];
  const exempted = [];
  for (const file of files) {
    const lines = readFileSync(path.join(root, file), 'utf8').split('\n');
    lines.forEach((line, index) => {
      if (!CODE_UNIT_MEMBER_ORDER.test(line) || !CANONICAL_JOIN.test(line)) return;
      if (CODE_POINT_ORDER.test(line)) return;
      const site = file + ':' + (index + 1);
      (CANONICALISER_EXEMPTIONS.includes(site) ? exempted : offenders)
        .push(site + ' ' + line.trim().slice(0, 90));
    });
  }
  return {offenders, exempted};
}

const trackedSources = () => execFileSync('git', ['-C', ROOT, 'ls-files', '-z'],
  {encoding: 'utf8', maxBuffer: 64 << 20}).split('\0').filter(Boolean)
  .filter(file => file.endsWith('.mjs') && !file.startsWith('sdk/') && !file.startsWith('node_modules/'));

test('no canonicaliser outside the named owner-gated exemption orders members by code unit', () => {
  const sources = trackedSources();
  assert.ok(sources.length > 700, 'the sweep must see the tree, saw ' + sources.length + ' sources');
  const {offenders, exempted} = scanForCodeUnitCanonicalisers(sources, ROOT);
  /* Reporting sites, not a bare count, so a new offender names itself. */
  assert.deepEqual(offenders, [], 'canonical members sorted by UTF-16 code units:\n' + offenders.join('\n'));
  /* The exemption list must be exactly the declared sites and no looser: an entry that stops matching
     is stale, and a further hit inside an exempted file is a new finding rather than absorbed. */
  assert.deepEqual(exempted.map(site => site.split(' ')[0]).sort(), [...CANONICALISER_EXEMPTIONS].sort(),
    'the exemption must stay exactly the named sites: ' + exempted.join(', '));
});

/* POSITIVE CONTROL for the leg above. A zero-offender result proves nothing on its own: it is equally
   consistent with "the tree is clean" and with "the detector stopped detecting". This builds a
   throwaway tree holding a production-shaped canonicaliser and demands the sweep report it, so the
   catching power of CODE_UNIT_MEMBER_ORDER + CANONICAL_JOIN - CODE_POINT_ORDER is measured every run.
   It deliberately also pins the three shapes the sweep must NOT flag, so the exemption list cannot be
   quietly widened into a blanket relief. */
test('the code-unit sweep still catches a production-path canonicaliser (positive control)', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'zarc-codeunit-sweep-'));
  try {
    const write = (name, lines) => {
      const target = path.join(dir, name);
      mkdirSync(path.dirname(target), {recursive: true});
      writeFileSync(target, lines.join('\n') + '\n', 'utf8');
    };
    /* The probe sources are ASSEMBLED rather than written verbatim. Their quoted literals would
       otherwise be a bare `.sort()` on a line carrying a canonical brace, which is exactly the shape
       the sweep hunts — so a naive probe turns this very file into an offender and the gate can only
       be satisfied by exempting the gate. Assembling keeps the gate honest: the offending text exists
       only in the synthetic tree on disk, and this file stays clean by construction rather than by
       relief. `'{'` is spelled away the same way (CODE_UNIT_MEMBER_ORDER / CANONICAL_JOIN are the two
       patterns the assembled lines are built to satisfy once written). */
    const q = String.fromCharCode(39);
    const braceJoin = q + '{' + q;
    const defaultSort = 'Object.keys(value).' + 'sort()';
    const ltSort = 'Object.keys(value).' + 'sort((a, b) => a < b ? -1 : 1)';
    const offending = order => '  return ' + braceJoin + ' + ' + order + ';';

    // 1. The real fault: a member list sorted by the language default, joined with canonical braces.
    write('lab/production-canonicaliser.mjs', [
      'export function canonicalJson(value) {',
      offending(defaultSort),
      '}',
    ]);
    // 2. The same fault spelled as an explicit less-than comparator (the sweep's other alternative).
    write('services/comparator-canonicaliser.mjs', [offending(ltSort)]);
    // 3. Correctly migrated: the shared helper owns the order, so nothing matches at all.
    write('core/migrated.mjs', [
      '  return ' + braceJoin + ' + sortedMemberNames(value)',
      "    .map(k => JSON.stringify(k) + ':' + JSON.stringify(value[k])).join(',') + '}';",
    ]);
    // 4. The code-point escape hatch: a bare default sort whose line also names a comparator.
    write('core/comparator-named.mjs', [
      offending(defaultSort) + ' // compareCodeUnits',
    ]);
    // 5. Incidental sorting that never reaches a canonical join: no brace or [k, pair on the line.
    write('lab/incidental.mjs', ['  const names = ' + defaultSort + ';', '  return names.length;']);
    /* 6. Exemptions are SITES, not prefixes: a hit on the declared line 57 of an exempted path is
          relieved, a second hit anywhere else in that same path is still reported. */
    write('contracts/schema-subset.mjs', [
      ...Array.from({length: 56}, (_, i) => '  const pad' + i + ' = ' + i + ';'),
      offending(defaultSort),
      offending(defaultSort),
    ]);

    const files = ['lab/production-canonicaliser.mjs', 'services/comparator-canonicaliser.mjs',
      'core/migrated.mjs', 'core/comparator-named.mjs', 'lab/incidental.mjs', 'contracts/schema-subset.mjs'];
    const {offenders, exempted} = scanForCodeUnitCanonicalisers(files, dir);
    const flagged = offenders.map(site => site.split(' ')[0]).sort();
    assert.deepEqual(flagged, ['contracts/schema-subset.mjs:58', 'lab/production-canonicaliser.mjs:2',
      'services/comparator-canonicaliser.mjs:1'],
      'the sweep must report every production-shaped code-unit canonicaliser, and nothing else: '
        + offenders.join(' | '));
    /* The declared exemption fired on exactly its own site, and the extra hit one line later in the
       same file was still reported — the relief cannot grow by adding lines under an exempted path. */
    assert.deepEqual(exempted.map(site => site.split(' ')[0]), ['contracts/schema-subset.mjs:57'],
      'an exemption must cover exactly its declared site: ' + exempted.join(' | '));
    /* And the detector is not merely reporting "any line": the migrated form, the comparator-named form
       and the incidental sort are absent from both lists, which is what keeps the leg narrow enough to
       stay green on field inventories and ordinal sorts. */
    const reported = [...flagged, ...exempted.map(site => site.split(' ')[0])];
    for (const silent of ['core/migrated.mjs', 'core/comparator-named.mjs', 'lab/incidental.mjs']) {
      assert.ok(!reported.some(site => site.startsWith(silent + ':')),
        'the sweep must not fire on code-point-ordered or non-canonical sorts: ' + silent);
    }
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('the exempted site feeds no digest in this tree', () => {
  /* Why the exemption is inert, stated as a check instead of prose: contracts/schema-subset.mjs uses
     its canonical() to compare `const` and `enum` members inside its own module. No tracked module
     imports that function and no hash is taken over its output. If either stops being true the
     exemption is no longer inert and this leg says so. */
  const importers = execFileSync('git', ['-C', ROOT, 'grep', '-l', 'schema-subset.mjs', '--', '*.mjs'],
    {encoding: 'utf8', maxBuffer: 8 << 20}).split('\n').filter(Boolean)
    .filter(file => !file.startsWith('sdk/') && !file.startsWith('node_modules/'));
  assert.ok(importers.length > 0, 'precondition: the vendored validator has consumers');
  const importingCanonical = importers.filter(file => {
    const source = readFileSync(path.join(ROOT, file), 'utf8');
    return /import\s*\{[^}]*\bcanonical\b[^}]*\}\s*from\s*['"][^'"]*schema-subset\.mjs/.test(source);
  });
  assert.deepEqual(importingCanonical, [],
    'nothing may import schema-subset canonical(): ' + importingCanonical.join(', '));
  const hashed = readFileSync(path.join(ROOT, EXEMPT_CANONICALISER), 'utf8')
    .split('\n').filter(line => /canonical\(/.test(line) && /digest|sha256|createHash|subtle/i.test(line));
  assert.deepEqual(hashed, [], 'the exempt canonicaliser must not be digested in place: ' + hashed.join(' | '));
});

test('the test control in the sibling suite needs no exemption and stays a refused negative', () => {
  /* This suite used to relieve a LITERAL inside tests/oaif2-canonical-order.test.mjs. It no longer
     does, so the inertness of that control has to be measured the harder way: the sweep must find
     nothing there at all. Four facts, each checked rather than asserted in prose — no exemption names
     the host, the sweep run over the host alone is silent, the host is a leaf that nothing imports and
     its code-unit output reaches only the fixture's published WRONG digest. If the control is deleted,
     repurposed to produce an expected digest, or reverted to the language-default `.sort()` that the
     sweep does match, this leg fails together with the sweep leg above. */
  const host = EXEMPT_TEST_CONTROL;
  assert.equal(CANONICALISER_EXEMPTIONS.some(site => site.startsWith(host + ':')), false,
    'the control must be clean without relief, not relieved: ' + CANONICALISER_EXEMPTIONS.join(', '));
  const {offenders, exempted} = scanForCodeUnitCanonicalisers([host], ROOT);
  assert.deepEqual([...offenders, ...exempted], [],
    'the sweep reports the control host as a code-unit canonicaliser: '
      + [...offenders, ...exempted].join(', '));
  const importers = execFileSync('git', ['-C', ROOT, 'grep', '-l', 'oaif2-canonical-order', '--', '*.mjs'],
    {encoding: 'utf8', maxBuffer: 8 << 20}).split('\n').filter(Boolean)
    .filter(file => !file.startsWith('sdk/') && !file.startsWith('node_modules/')
      && !file.startsWith('tests/') && file !== host);
  assert.deepEqual(importers, [],
    'no production module may import the control: ' + importers.join(', '));
  const source = readFileSync(path.join(ROOT, host), 'utf8');
  assert.equal(/^\s*export\s/m.test(source), false, 'the host must stay a leaf test file');
  const uses = source.split('\n').filter(line => /^\s*assert\.\w+\(.*codeUnitCanonical\(/.test(line));
  assert.ok(uses.length > 0, 'precondition: the control is actually exercised');
  assert.ok(uses.every(line => /assert\.(equal|notEqual)\(/.test(line)
    && /digest_if_keys_sorted_by_code_unit|wrong/.test(line)),
    'the control may only feed a refused digest: ' + uses.join(' | '));
  assert.match(source, /digest_if_keys_sorted_by_code_unit/,
    'the refusal the control exists to demonstrate must still be asserted');
  /* It escapes the sweep by spelling its comparator, which is the same code-unit order under a name.
     If that spelling ever becomes a bare `.sort()` again, the sweep leg sees it without relief. */
  assert.match(source, /Object\.keys\([^)]*\)\.sort\(compareCodeUnits\)/,
    'the control must keep naming its code-unit comparator explicitly: '
      + host + ' no longer writes the language default');
});

