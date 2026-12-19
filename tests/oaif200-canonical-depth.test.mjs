// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs

/* Canonicalisation depth and ordering conformance for OAIF 2.0.0.

   Rule authority, read-only: upstream `zarc-labs/OAIF` at the frozen candidate
   `932cdee7d47ff94adbf844ca27daca90bb932a30` (tree
   `69285762bd0720a38ba51d8f2b89a501153d3cf2`), as pinned by
   `docs/oaif-2.0.0-candidate-pin.json`. Two clauses govern everything asserted
   here, and both are cited by the in-tree rule implementation
   `tools/oaif-200-rule.mjs:8-11` rather than restated as a second schema:

     - `specification/core.md:26` — canonical form: object members sorted by
       Unicode CODE POINT, compact separators, array order preserved, UTF-8.
     - `specification/core.md:24` — the READ path refuses duplicate member
       names, non-integer number tokens, non-canonical integers, integers past
       2^53-1, invalid surrogate code points and over-deep documents.

   No OAIF byte is fetched, vendored or modified by this suite; upstream digests
   are held as literals only. This is an agent-authored engineering record and
   is not a review, approval, qualification or acceptance.

   What each leg exists to catch is written on the leg. Two of them (the
   integer-like member legs) are the residual that
   `docs/governance/oaif-200-canonical-order-2026-12-19.md` recorded as open and
   unproven: a canonicaliser that sorted correctly and then rebuilt an object
   lost the order again to the engine, because ECMAScript enumerates
   integer-like own keys numerically and ahead of all others whatever insertion
   order was used. */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

import {sortedMemberNames, compareCodeUnits, compareCodePoints} from '../core/canonical-order.mjs';
import {
  canonicalBytes as canonicalBytes200, Oaif200Refusal, MAX_DEPTH,
} from '../core/oaif200-canonical.mjs';
import {
  canonicalBytes as canonicalBytes2, encodeCanonical, parseStrictJson,
  scanJsonNesting, OAIF2_LIMITS, InvalidContract,
} from '../core/oaif2-canonical.mjs';
import {canonicalBytes as ruleCanonicalBytes, canonicalText} from '../tools/oaif-200-rule.mjs';
import {approvalDigest} from '../tools/safety-approval.mjs';
import {safetyChangeImpact, validateSafetyProject} from '../lab/safety-project.mjs';
import {createOaifDeepConsumer} from '../services/oaif-deep-consumer.mjs';
import {createVendoredReader} from '../tools/oaif-consumer-source.mjs';
import {validateContract, reportHasFinding} from '../core/oaif200-validate.mjs';
import {parseControlledYaml} from '../core/oaif200-yaml.mjs';

const sha256 = value => createHash('sha256').update(value).digest('hex');
const textOf = bytes => new TextDecoder().decode(bytes);

/* An integer-like member name is the only shape where the engine's own
   enumeration order can override a comparator. `-1` is U+002D … and `10`, `2`
   are canonical array indices, so code-point order is `-1,10,2,a` while the
   engine enumerates `2,10,-1,a` (ascending index first, then insertion). */
const INTEGER_KEYED = {'2': 'two', '10': 'ten', '-1': 'minus', a: 'alpha'};
const CODE_POINT_ORDER = ['-1', '10', '2', 'a'];

test('sortedMemberNames gives code-point order the engine would reverse', () => {
  // Establishes the premise of the two integer legs below, independently of any
  // canonicaliser, so a failure here cannot be mistaken for a serializer bug.
  assert.deepEqual(sortedMemberNames(INTEGER_KEYED), CODE_POINT_ORDER);
  // The engine's own enumeration order for the same keys.
  assert.deepEqual(Object.keys(INTEGER_KEYED), ['2', '10', '-1', 'a']);
  // And that the two orders really disagree: without this the leg proves nothing.
  assert.notDeepEqual(Object.keys(INTEGER_KEYED), CODE_POINT_ORDER);
});

test('approvalDigest orders integer-like members by code point, not by engine enumeration', () => {
  // Catches: rebuilding the sorted document through Object.fromEntries and then
  // calling JSON.stringify, which silently re-sequences integer-like keys.
  const document = {fields: INTEGER_KEYED, note: 'integer-like member names'};

  const wanted = '{' + CODE_POINT_ORDER
    .map(key => JSON.stringify(key) + ':' + JSON.stringify(INTEGER_KEYED[key])).join(',') + '}';
  const expected = sha256('{"fields":' + wanted + ',"note":"integer-like member names"}');
  assert.equal(approvalDigest(document), expected,
    'approvalDigest must digest the core.md:26 member order');

  // The exact byte string the unfixed implementation produced: same members, same
  // comparator, wrong order. Asserting it differs is what makes this leg
  // falsifiable — a regression to Object.fromEntries reproduces it.
  const engineSequenced = '{"fields":'
    + JSON.stringify(JSON.parse(JSON.stringify(Object.fromEntries(
      sortedMemberNames(INTEGER_KEYED).map(k => [k, INTEGER_KEYED[k]]))))).replace(/^\{/, '{')
    + ',"note":"integer-like member names"}';
  assert.notEqual(sha256(engineSequenced), expected,
    'control: the engine-sequenced rebuild must be a different digest');
  assert.equal(approvalDigest(document), expected);
  assert.notEqual(approvalDigest(document), sha256(engineSequenced));
});

test('approvalDigest is byte-deterministic across repeated calls and unmoved for BMP-only documents', () => {
  // Determinism leg: the same input serialises to identical bytes every run.
  const document = {b: 1, a: [3, {z: 'y', 'ä': 2}], '10': 'ten', '2': 'two'};
  const first = approvalDigest(document);
  for (let i = 0; i < 64; i += 1) assert.equal(approvalDigest(document), first, 'run ' + i);
  // A document with no integer-like member must be unchanged by the fix, so the
  // migration moves no existing digest. Reordering the source keys must not move it.
  const bmp = {beta: 1, alpha: 2, gamma: [{q: 1, p: 2}]};
  const shuffled = {gamma: [{p: 2, q: 1}], alpha: 2, beta: 1};
  assert.equal(approvalDigest(bmp), approvalDigest(shuffled));
});

test('safetyChangeImpact is insensitive to member insertion order and still value-sensitive', () => {
  // The canonicaliser behind equal() must order members by code point (core.md:26)
  // without the engine re-sequencing them. Reachable shapes here are field-name
  // constrained, so this leg pins the two semantics a canonicaliser must have —
  // member order irrelevant, array order significant — and the source-level guard
  // below pins that the rebuild defect cannot come back.
  const project = {
    schema: 'zarc-studio.safety-project/1', projectId: 'P-IMPACT', title: 'base',
    scope: 'scope', vehicleProjectSha256: '0'.repeat(64), revision: 1,
    items: [{id: 'I1', name: 'n', function: 'f', boundary: 'b', assumptions: 'a'}],
    hazards: [{id: 'H1', itemId: 'I1', description: 'd', operatingSituation: 'o', consequence: 'c', assessment: null}],
    goals: [{id: 'G1', statement: 's', hazardIds: ['H1'], requirementIds: [], architectureRefs: [], evidenceRefs: []}],
  };
  const base = validateSafetyProject(project);

  // Same content, every member inserted in the opposite order.
  const reordered = JSON.parse(JSON.stringify(base, (key, value) =>
    (value && typeof value === 'object' && !Array.isArray(value))
      ? Object.fromEntries(Object.keys(value).reverse().map(k => [k, value[k]])) : value));
  reordered.revision = 2;
  const impact = safetyChangeImpact(base, reordered);
  assert.deepEqual([impact.changes.items.added, impact.changes.items.removed, impact.changes.items.modified], [[], [], []],
    'member insertion order is not a safety change');
  assert.deepEqual([impact.changes.hazards.modified, impact.changes.goals.modified], [[], []]);

  // A real value change still registers: the ordering fix must not blind equality.
  const changed = JSON.parse(JSON.stringify(base));
  changed.revision = 3;
  changed.items[0].name = 'renamed';
  assert.deepEqual(safetyChangeImpact(base, changed).changes.items.modified, ['I1']);

  // Array order IS significant: reversing a hazard-reference list is a change the
  // canonicaliser must not normalise away.
  const arrayMoved = JSON.parse(JSON.stringify(base));
  arrayMoved.revision = 4;
  arrayMoved.items.push({id: 'I2', name: 'n2', function: 'f2', boundary: 'b2', assumptions: 'a2'});
  arrayMoved.hazards.push({id: 'H2', itemId: 'I2', description: 'd2', operatingSituation: 'o2', consequence: 'c2', assessment: null});
  arrayMoved.goals[0].hazardIds = ['H1', 'H2'];
  assert.deepEqual(safetyChangeImpact(base, arrayMoved).changes.goals.modified, ['G1'],
    'a changed reference list is a modification, not noise');
});

test('neither migrated canonicaliser rebuilds a sorted document through an object again', async () => {
  // Source-level guard for the residual recorded in
  // docs/governance/oaif-200-canonical-order-2026-12-19.md: `Object.fromEntries`
  // after `sortedMemberNames` hands the ordering back to the engine, which
  // enumerates integer-like keys numerically. A revert must fail this leg even
  // where no reachable fixture exercises the difference today.
  const {readFileSync} = await import('node:fs');
  const sites = [
    ['tools/safety-approval.mjs', 'approvalDigest'],
    ['lab/safety-project.mjs', 'safetyChangeImpact'],
  ];
  for (const [file, symbol] of sites) {
    const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.match(source, /sortedMemberNames/, file + ' must keep using the shared comparator');
    assert.doesNotMatch(source, /Object\.fromEntries\(\s*sortedMemberNames/,
      file + ': ' + symbol + ' must not rebuild a sorted document through an object');
  }
});

test('parseStrictJson refuses a duplicate member instead of taking the last value', () => {
  // Catches core.md:24 lossiness: native JSON.parse keeps the last value and
  // reports success, so an artifact's earlier mandatory semantics vanish silently.
  assert.throws(() => parseStrictJson('{"a":1,"a":2}'), InvalidContract);
  assert.deepEqual(JSON.parse('{"a":1,"a":2}'), {a: 2},
    'control: the lossy behaviour the strict decoder exists to replace');
});

test('the strict read path enforces the nesting bound before building a tree', () => {
  // Catches core.md:24 over-deep acceptance.
  const nest = depth => '['.repeat(depth) + ']'.repeat(depth);
  assert.doesNotThrow(() => parseStrictJson(nest(OAIF2_LIMITS.maxDepth)), 'at the bound');
  assert.throws(() => parseStrictJson(nest(OAIF2_LIMITS.maxDepth + 1)), InvalidContract,
    'one past the bound must be refused');
  assert.throws(() => scanJsonNesting(nest(OAIF2_LIMITS.maxDepth + 1)), InvalidContract);
  // The scanner is quote- and escape-aware, so structural-looking text inside a
  // string is not structure: a legitimate document must not be refused, and a
  // hostile one must not inflate the count. scanJsonNesting returns the FINAL
  // depth, so a balanced document returns 0 whether or not it threw on the way.
  const inString = '{"s":"' + '['.repeat(400) + '"}';
  assert.equal(scanJsonNesting(inString), 0, 'string braces must not count as structure');
  assert.doesNotThrow(() => scanJsonNesting(inString));
  assert.equal(scanJsonNesting('{"s":"\\"{ escape does not end the string","t":1}'), 0);
  assert.doesNotThrow(() => parseStrictJson(inString),
    'a deep run of braces inside a string is text, not nesting');
  // An escaped quote cannot terminate the string early to smuggle structure in.
  assert.throws(() => scanJsonNesting('{"s":"\\"","t":' + nest(OAIF2_LIMITS.maxDepth + 1) + '}'),
    InvalidContract, 'the bound still applies outside the string');
});

test('a lone surrogate fails closed instead of being escaped into the canonical form', () => {
  // core.md:24 — invalid surrogate code points are refused. V8 would happily
  // well-form the lone surrogate into a \udXXX escape and hide the defect.
  const lone = '{"k":"\ud800"}';
  assert.throws(() => canonicalBytes2(JSON.parse(lone)), InvalidContract,
    'oaif2 canonicalBytes must refuse a lone surrogate');
  assert.throws(() => canonicalBytes200({k: '\ud800'}), Oaif200Refusal,
    'oaif200 canonicalBytes must refuse a lone surrogate');
  try {
    canonicalBytes200({k: '\ud800'});
    assert.fail('unreachable');
  } catch (error) {
    assert.equal(error.code, 'SURROGATE_HIGH', 'the refusal must name the rule it enforced');
  }
  // A valid pair is a scalar value and is admitted, emitted raw.
  assert.equal(textOf(canonicalBytes200({k: '\u{1F600}'})), '{"k":"\u{1F600}"}');
});

test('an over-deep document fails closed on the encode side too', () => {
  // MAX_DEPTH is shared authority; the guard must not be read-path only.
  const nest = depth => {
    let value = null;
    for (let i = 0; i < depth; i += 1) value = {n: value};
    return value;
  };
  assert.throws(() => canonicalBytes200(nest(MAX_DEPTH + 2)), Oaif200Refusal);
  assert.throws(() => canonicalBytes2(nest(OAIF2_LIMITS.maxDepth + 2)), InvalidContract);
});

test('unknown mandatory semantics fail closed rather than being coerced or ignored', () => {
  // core.md:24 as implemented by Studio's contract layer: an unadmitted key, an
  // absent mandatory entry and an unknown mandatory extension are each a finding.
  // None of them may be silently dropped, because a consumer that guessed would
  // report satisfied semantics it never evaluated.
  const profilesDocument = {profiles: {'zarc.test/base': {}}};
  const base = {
    format: 'oaif/2.0.0', id: 'zarc.test/unknown-mandatory', version: '1.0.0',
    description: 'a contract', members: [],
  };

  const unknownKey = validateContract({
    contract: {...base, mandatory_semantics: 'unhandled'}, profilesDocument,
  });
  assert.ok(reportHasFinding(unknownKey, 'UNKNOWN_TOP_LEVEL_KEY'),
    'an unadmitted top-level key must be refused: ' + unknownKey.findings.map(f => f.code).join(','));

  const missing = validateContract({
    contract: {format: base.format, id: base.id, version: base.version, members: []}, profilesDocument,
  });
  assert.ok(reportHasFinding(missing, 'MISSING_REQUIRED_KEY'),
    'an absent mandatory entry must be refused, not defaulted: ' + missing.findings.map(f => f.code).join(','));

  const extension = validateContract({
    contract: {...base, required_extensions: {'com.example.ext': {
      specification: {uri: 'https://example.test/spec', version: '1.0.0', sha256: '0'.repeat(64)},
      scope: 'test', undocumented: true,
    }}},
    profilesDocument,
  });
  const codes = extension.findings.map(f => f.code);
  assert.ok(reportHasFinding(extension, 'REQUIRED_EXTENSION_UNKNOWN_KEY'),
    'an unknown key on a mandatory extension must be a finding: ' + codes.join(','));
  assert.ok(reportHasFinding(extension, 'UNSUPPORTED_REQUIRED_EXTENSION'),
    'the candidate admits no mandatory external extension: semantics stay NOT_ASSESSED');
});

test('the deep OAIF artifact reader refuses a duplicate member it used to lose silently', async () => {
  // Catches: services/oaif-deep-consumer.mjs decoding an OAIF-facing artifact
  // with native JSON.parse, i.e. accepting a document the candidate's read path
  // refuses and silently dropping the earlier member.
  const target = path => path.endsWith('bindings/catalog.json');
  const cases = [
    ['{"a":1,"a":2}', /duplicate key/],
    ['{"n":1.5}', /non-integer/],
    ['{"n":-0}', /noncanonical/],
    ['['.repeat(OAIF2_LIMITS.maxDepth + 1) + ']'.repeat(OAIF2_LIMITS.maxDepth + 1), /nesting limit/],
  ];
  for (const [body, reason] of cases) {
    const consumer = createOaifDeepConsumer({
      read: async path => target(path) ? {status: 'available', text: body} : createVendoredReader({})(path),
    });
    const result = await consumer.consume();
    const artifact = result.areas.flatMap(area => area.artifacts)
      .find(entry => target(entry.path));
    assert.equal(artifact.status, 'refused', body.slice(0, 24) + ': must be refused, not projected');
    assert.match(artifact.reason, /artifact is not JSON/);
    assert.match(artifact.reason, reason, 'the refusal must name the rule enforced');
  }
});

test('the deep OAIF artifact reader still admits every vendored artifact', async () => {
  // Guards the tightening above from becoming a regression: the pinned candidate
  // bytes must consume exactly as before.
  const result = await createOaifDeepConsumer({read: createVendoredReader({})}).consume();
  const refused = result.areas.flatMap(area => area.artifacts).filter(entry => entry.status === 'refused');
  assert.deepEqual(refused.map(entry => entry.path + ': ' + entry.reason), [],
    'no vendored OAIF artifact may be refused by the strict decoder');
  assert.ok(result.totals.artifacts_consumed > 0, 'the set must still be consumed');
});

test('canonical JSON is idempotent: JSON -> canonical -> parse -> canonical is byte-stable', () => {
  // The determinism claim: a second canonicalisation of canonical bytes changes
  // nothing, at any depth, for every document the read path admits.
  const documents = [
    {z: 1, a: {y: [1, 2, {b: 'x'}]}, '10': 1, '2': 2, '-1': 3},
    {'\u{1F600}': 'astral', e: 'é', E: 'E', 'z': 0},
    {list: [{}, [], null, true, false, 0, -0 === 0 ? 0 : -0]},
    {nested: [{nested: [{nested: [{deep: ['a', 'b']}]}]}]},
  ];
  for (const document of documents) {
    const first = canonicalBytes2(document);
    const again = canonicalBytes2(parseStrictJson(textOf(first)));
    assert.equal(textOf(again), textOf(first), 'idempotence: ' + textOf(first));
    const ruleFirst = textOf(ruleCanonicalBytes(document));
    assert.equal(ruleFirst, textOf(first),
      'Studio production encoder and the vector-proven rule encoder must agree byte for byte');
  }
});

test('YAML -> canonical JSON -> canonical JSON round-trips to identical bytes', () => {
  // The controlled-YAML surface must reach the same canonical bytes as the JSON
  // surface, and re-canonicalising must be a no-op.
  const yaml = [
    'interface_id: zarc.test/round-trip',
    'version: 1.0.0',
    'members:',
    '  - name: b',
    '    kind: property',
    '  - name: a',
    '    kind: property',
    '',
  ].join('\n');
  const fromYaml = parseControlledYaml(yaml);
  const first = canonicalBytes2(fromYaml);
  const second = canonicalBytes2(parseStrictJson(textOf(first)));
  const third = canonicalBytes2(parseStrictJson(textOf(second)));
  assert.equal(textOf(second), textOf(first), 'round-trip must be byte-identical');
  assert.equal(textOf(third), textOf(first), 'and stable under a third pass');
  // Member order is code-point order in the output even though the YAML mapped
  // them in the opposite order, and array order is preserved (core.md:26).
  assert.equal(textOf(first), '{"interface_id":"zarc.test/round-trip","members":[{"kind":"property","name":"b"},{"kind":"property","name":"a"}],"version":"1.0.0"}');
  assert.notEqual(encodeCanonical(fromYaml), encodeCanonical({...fromYaml, members: [...fromYaml.members].reverse()}),
    'array order is significant and must not be normalised away');
});

test('the rule encoder and Studio encoders agree for the astral/BMP separation pair', () => {
  // The pair core.md:26 and UTF-16 code-unit order disagree on. Kept as a
  // cross-implementation agreement leg, not a restatement of the vector file.
  const document = {'\u{1F600}': 'grinning', '\u{E000}': 'private-use'};
  assert.equal(compareCodePoints('\u{1F600}', '\u{E000}'), 1,
    'by code point the astral character sorts last');
  assert.equal(compareCodeUnits('\u{1F600}', '\u{E000}'), -1,
    'by code unit it sorts first — the divergence core.md:26 forbids');
  const canonical = encodeCanonical(document);
  assert.equal(canonical, textOf(ruleCanonicalBytes(document)));
  assert.ok(canonical.indexOf('"\\u{') === -1 && canonical.indexOf('\u{1F600}') > canonical.indexOf('\u{E000}'),
    'canonical bytes emit the astral member last and raw: ' + canonical);
  // And the wrong order is measurably different, so a silent revert cannot pass.
  const wrongOrder = '{"\u{1F600}":"grinning","\u{E000}":"private-use"}';
  assert.notEqual(canonical, wrongOrder);
  assert.notEqual(sha256(canonical), sha256(wrongOrder));
});
