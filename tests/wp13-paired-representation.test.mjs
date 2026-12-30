/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs */
// WP13 paired matrix, representation legs: scenario (a) unchanged re-export, (c) YAML/JSON agreed
// canonical output, (d) refuse at the intended rule with no partial state.
//
// WHY THE EXPECTATIONS ARE NOT REGENERATED HERE. Every value this suite compares against is either
// (i) a field of a pinned upstream vector in examples/oaif-6.0.0/conformance/vectors — bytes published
// by the release, whose own file digests are pinned by examples/oaif-6.0.0/conformance/manifest.json
// and whose sources are pinned by examples/oaif-6.0.0/index.json — or (ii) a ceiling or token quoted
// from the vendored specification text, or (iii) the identity of two runs of the code under test
// (a fixed point), which needs no expected value at all. Nothing in this file asks core/oaif-canonical
// .mjs what it produces and then writes that answer down as the expectation; the engine is never its
// own oracle. The digest is cross-checked through a second, independent SHA-256 provider
// (node:crypto) alongside the WebCrypto provider the engine uses.
//
// ENVIRONMENT: Node's test runner only. No Python, no ZARC checkout, no remote service, no new
// dependency — the same modules the browser lab view imports are what runs here.
//
// HONESTY BOUNDARY: matching pinned vectors proves byte-identical canonicalisation of the declared
// profile. It is not a conformance certificate, an approval, a qualification or a consumer cutover;
// the carried status fields are asserted to stay NOT_AUTHORIZED / NOT_RUN below.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  OAIF_LIMITS, OaifRefusal, canonicalBytes, canonicalFileBytes, digestCanonicalHex, encodeCanonical,
  hexToBytes, readOaifSource, readOaifText, sha256Hex,
} from '../core/oaif-canonical.mjs';
import {sortedMemberNames} from '../core/canonical-order.mjs';
import {MAX_NODES, OaifYamlRefusal, parseControlledYaml} from '../core/oaif-yaml.mjs';
import {OAIF_AUTHORITY, corpus, payloadBytes} from '../studio/oaif5-authority.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = 'examples/oaif-6.0.0';
const readVendored = (relative) => readFileSync(join(ROOT, VENDOR, relative));
const readVendoredText = (relative) => readFileSync(join(ROOT, VENDOR, relative), 'utf8');
const INDEX = JSON.parse(readVendoredText('index.json'));
const indexPin = (originPath) => INDEX.files.find((row) => row.originPath === originPath);
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const textOf = (bytes) => new TextDecoder().decode(bytes);

const vectors = () => corpus().vectors;
const acceptedVectors = () => vectors().filter((row) => row.outcome === 'ACCEPT');
const refusedVectors = () => vectors().filter((row) => row.outcome === 'REFUSE');

/** The bytes one vector feeds to its reader, taken from the pinned carrier, never re-typed here. */
function vectorSourceBytes(vector) {
  if (vector.input.mode === 'inline_text') return new TextEncoder().encode(vector.input.text);
  if (vector.input.mode === 'inline_hex') return hexToBytes(vector.input.hex ?? '');
  return payloadBytes('source:' + vector.input.path);
}

/* ---------------------------------------------------------------- (a) re-export */

test('wp13-a every pinned accept vector survives an unchanged re-export byte-for-byte', async () => {
  const rows = acceptedVectors();
  assert.ok(rows.length >= 20, 'only ' + rows.length + ' accept vectors are carried; the leg is too thin');
  for (const vector of rows) {
    const expected = vector.expected;
    const first = readOaifSource(vectorSourceBytes(vector), vector.reader);
    const firstText = textOf(canonicalBytes(first));
    /* Pass 1 is scored against the published expectation, not against a Studio output. */
    assert.equal(firstText, expected.canonical_text, vector.vector + ': canonical text differs from the pinned vector');
    assert.equal(await digestCanonicalHex(first), expected.sha256, vector.vector + ': digest differs from the pinned vector');
    assert.equal(canonicalBytes(first).length, expected.octets, vector.vector + ': octet count differs from the pinned vector');
    assert.equal(textOf(canonicalBytes(first)), expected.canonical_hex
      ? new TextDecoder().decode(hexToBytes(expected.canonical_hex)) : firstText,
    vector.vector + ': the pinned canonical_hex and canonical_text disagree with each other');
    /* Pass 2: the re-export of the export, re-read through the release's strict-json reader. */
    const second = readOaifText(firstText, 'strict-json');
    const secondText = textOf(canonicalBytes(second));
    assert.equal(secondText, firstText, vector.vector + ': a re-export changed the canonical bytes');
    assert.equal(await digestCanonicalHex(second), expected.sha256, vector.vector + ': a re-export changed the digest');
    /* Pass 3: the fixed point is stable, not oscillating between two forms. */
    assert.equal(textOf(canonicalBytes(readOaifText(secondText, 'strict-json'))), firstText,
      vector.vector + ': the third pass is not at the fixed point');
  }
});

test('wp13-a the release declaration round-trips through admission with identity, values and state intact', async () => {
  const originPath = 'examples/temperature.json';
  const source = readVendored(originPath);
  const pin = indexPin(originPath);
  assert.ok(pin, 'the vendored index no longer pins ' + originPath);
  /* The input leg: the bytes on disk still hash to what the release published for them. */
  assert.equal(sha(source), pin.sha256, originPath + ' drifted from the vendored index pin');
  assert.equal(source.length, pin.bytes, originPath + ' drifted from the vendored index byte count');
  const doc = JSON.parse(textOf(source));
  const {openOaifContract} = await import('../studio/oaif5-contract.mjs');
  const once = await openOaifContract(new Uint8Array(source), {sourceSha256: pin.sha256});
  const twice = await openOaifContract(new TextEncoder().encode(once.canonical()), {});
  /* Same canonical contract bytes and the same digest out of the import/export cycle. */
  assert.equal(twice.canonical(), once.canonical(), 're-export changed the canonical contract bytes');
  assert.equal(twice.declarationSha256, once.declarationSha256, 're-export changed the declaration digest');
  /* An independent SHA-256 provider agrees with the engine's WebCrypto result. */
  assert.equal(sha(canonicalBytes(JSON.parse(once.canonical()))), once.declarationSha256,
    'node:crypto and the engine disagree about the digest of the same canonical bytes');
  /* Member identity, in the order the release orders members. */
  const declaredMembers = sortedMemberNames(doc.members);
  assert.deepEqual(sortedMemberNames(JSON.parse(once.canonical()).members), declaredMembers,
    'the member identity set changed across the round trip');
  assert.deepEqual(sortedMemberNames(twice.inspect().interactions), declaredMembers,
    'the projected member identities differ from the declared ones');
  /* Exact values: no endpoint became a number, no unit code became a synonym. */
  assert.deepEqual(JSON.parse(once.canonical()), JSON.parse(textOf(source)), 'a value changed on the round trip');
  assert.deepEqual(twice.inspect().interactions, once.inspect().interactions, 'semantic state changed on re-export');
  assert.deepEqual(JSON.parse(once.canonical()).members.temperature.range, doc.members.temperature.range,
    'the exact range tokens did not survive the round trip');
  for (const endpoint of JSON.parse(once.canonical()).members.temperature.range) {
    assert.equal(typeof endpoint, 'string', 'an exact endpoint became ' + typeof endpoint);
  }
});

test('wp13-a the file form adds only the declared delimiter and re-reads to the same document', () => {
  const doc = JSON.parse(readVendoredText('examples/temperature.json'));
  const body = canonicalBytes(doc);
  const file = canonicalFileBytes(doc);
  assert.equal(file.length, body.length + 1, 'the file form is not the body plus one delimiter');
  assert.equal(file[file.length - 1], 0x0a, 'the file delimiter is not a single LF');
  assert.equal(textOf(file.subarray(0, body.length)), textOf(body), 'the file body differs from the canonical body');
  assert.equal(textOf(canonicalBytes(readOaifSource(file, 'strict-json'))), textOf(body),
    'reading the file form yields a document that canonicalises differently');
});

/* ---------------------------------------------------------------- (c) dialects */

test('wp13-c the pinned yaml vectors agree with the json reader on the same published bytes', async () => {
  const yaml = acceptedVectors().filter((row) => row.reader === 'restricted-yaml');
  assert.equal(yaml.length, 2, 'the release carries ' + yaml.length + ' restricted-yaml accept vectors');
  for (const vector of yaml) {
    const asYaml = readOaifSource(vectorSourceBytes(vector), 'restricted-yaml');
    const yamlText = textOf(canonicalBytes(asYaml));
    assert.equal(yamlText, vector.expected.canonical_text, vector.vector + ': the YAML form misses the pinned text');
    assert.equal(await digestCanonicalHex(asYaml), vector.expected.sha256, vector.vector + ': the YAML form misses the pinned digest');
    /* The agreed canonical output: the same document through the other read dialect is identical. */
    const asJson = readOaifText(yamlText, 'strict-json');
    assert.equal(textOf(canonicalBytes(asJson)), yamlText, vector.vector + ': the two dialects disagree');
    assert.equal(await digestCanonicalHex(asJson), vector.expected.sha256, vector.vector + ': the dialects hash apart');
  }
});

test('wp13-c the release ships one declaration as yaml and json and both forms agree exactly', async () => {
  const [jsonBytes, yamlBytes] = ['examples/temperature.json', 'examples/temperature.yaml'].map(readVendored);
  for (const [originPath, bytes] of [['examples/temperature.json', jsonBytes], ['examples/temperature.yaml', yamlBytes]]) {
    const pin = indexPin(originPath);
    assert.equal(sha(bytes), pin.sha256, originPath + ' drifted from its vendored index pin');
  }
  const jsonDoc = readOaifSource(jsonBytes, 'strict-json');
  const yamlDoc = readOaifSource(yamlBytes, 'restricted-yaml');
  const jsonText = textOf(canonicalBytes(jsonDoc));
  const yamlText = textOf(canonicalBytes(yamlDoc));
  assert.equal(yamlText, jsonText, 'the shipped YAML form canonicalises differently from the shipped JSON form');
  const [jsonDigest, yamlDigest] = [await digestCanonicalHex(jsonDoc), await digestCanonicalHex(yamlDoc)];
  assert.equal(yamlDigest, jsonDigest, 'the two dialects produce different digests for one contract');
  assert.match(jsonText, /"range":\["-40","85"\]/, 'the exact endpoint tokens are not quoted strings in the output');
  /* The release's own YAML declarations are admitted once their canonical form is handed over. */
  const {openOaifContract} = await import('../studio/oaif5-contract.mjs');
  const admitted = [];
  for (const originPath of ['examples/temperature.yaml', 'examples/observation.yaml', 'examples/embedded_speed.yaml']) {
    const doc = readOaifSource(readVendored(originPath), 'restricted-yaml');
    const info = (await openOaifContract(canonicalBytes(doc))).inspect();
    assert.equal(info.status, 'ACCEPTED', originPath + ': a released declaration was not admitted');
    admitted.push(info.identity);
  }
  assert.equal(new Set(admitted).size, 3, 'the YAML declarations do not carry distinct identities: ' + admitted.join(','));
});

test('wp13-c non-ascii keys stay raw, ordered by code point, per the pinned vectors', async () => {
  const nonAscii = acceptedVectors().filter((row) => /[^\x00-\x7f]/.test(row.expected.canonical_text ?? ''));
  assert.ok(nonAscii.length >= 2, 'only ' + nonAscii.length + ' pinned vectors carry non-ASCII output');
  for (const vector of nonAscii) {
    const produced = textOf(canonicalBytes(readOaifSource(vectorSourceBytes(vector), vector.reader)));
    assert.equal(produced, vector.expected.canonical_text, vector.vector + ': non-ASCII output drifted');
    assert.ok(!/\\u[0-9a-fA-F]{4}/.test(vector.expected.canonical_text) || !/\\u/.test(produced),
      vector.vector + ': a raw code point was escaped away');
    assert.equal(await digestCanonicalHex(readOaifSource(vectorSourceBytes(vector), vector.reader)),
      vector.expected.sha256, vector.vector + ': non-ASCII digest drifted');
  }
  /* The ordering law itself, read out of the pinned expectation: the published text lists its members
     in the order the shared comparator produces, and the engine emits that same order. JSON.parse
     keeps the textual key order, so the expectation comes from the vector, not from Studio. */
  const INTEGER_LIKE = /^(?:0|[1-9][0-9]*)$/;
  let ordered = 0;
  for (const vector of nonAscii) {
    const published = JSON.parse(vector.expected.canonical_text);
    const keys = Object.keys(published);
    if (keys.some((key) => INTEGER_LIKE.test(key)) || keys.length < 2) continue;
    assert.deepEqual(keys, sortedMemberNames(published),
      vector.vector + ': the pinned text is not in code-point order, so the anchor moved');
    const produced = JSON.parse(textOf(canonicalBytes(readOaifSource(vectorSourceBytes(vector), vector.reader))));
    assert.deepEqual(Object.keys(produced), keys, vector.vector + ': the engine emits another member order');
    ordered += 1;
  }
  assert.ok(ordered >= 1, 'no pinned non-ASCII vector anchors the ordering law');
});

test('wp13-c the exact tokens of the pinned release survive the canonical form unchanged', async () => {
  /* Every expectation here is read from the vendored bytes: VERSION, the interface grammar const and
     the identity-token model. None of it is copied from core/oaif-revision.mjs. */
  const release = readVendoredText('VERSION').trim();
  assert.equal(release, OAIF_AUTHORITY.release, 'the carrier release differs from the vendored VERSION bytes');
  const interfaceGrammar = JSON.parse(readVendoredText('schemas/interface.schema.json'));
  const formatToken = interfaceGrammar.properties.format.const;
  assert.match(formatToken, /^oaif\/3\.0\.0$/, 'the release grammar declares ' + formatToken + ', not the interface token');
  const tokenModel = readVendoredText('grammar/identity-token-model.md');
  assert.ok(tokenModel.includes('oaif/3.0.0'), 'the carried identity-token model no longer names oaif/3.0.0');
  const doc = JSON.parse(readVendoredText('examples/temperature.json'));
  const canonical = textOf(canonicalBytes(doc));
  assert.ok(canonical.includes('"' + formatToken + '"'), 'the canonical form lost the declared format token');
  assert.ok(!canonical.includes('/' + release), 'the canonical form carries a release-versioned token');
  assert.equal(JSON.parse(canonical).format, formatToken);
});

/* ---------------------------------------------------------------- (d) refusals */

test('wp13-d every pinned refusal vector refuses at the pinned stage in the pinned words', () => {
  const rows = refusedVectors();
  assert.equal(rows.length, 13, 'the corpus carries ' + rows.length + ' refusal vectors');
  for (const vector of rows) {
    const bytes = vectorSourceBytes(vector);
    const copy = new Uint8Array(bytes);
    let thrown = null;
    try {
      vector.input.mode === 'inline_text'
        ? readOaifText(vector.input.text, vector.reader)
        : readOaifSource(bytes, vector.reader);
    } catch (error) { thrown = error; }
    assert.ok(thrown instanceof OaifRefusal, vector.vector + ': ' + vector.title + ' did not refuse');
    assert.equal(thrown.stage, vector.expected.refusal.stage, vector.vector + ': refusal stage');
    assert.ok(thrown.message.includes(vector.expected.refusal.message_contains),
      vector.vector + ': the refusal omits ' + vector.expected.refusal.message_contains);
    /* No partial state: the reader consumed the input without mutating it, and produced nothing. */
    assert.deepEqual(bytes, copy, vector.vector + ': the refusal mutated the input bytes');
    assert.throws(() => encodeCanonical(thrown.value ?? null), 'a refusal still yielded a canonical document');
  }
});

test('wp13-d the ingress ceilings come from the vendored specification text, not from the engine', () => {
  const spec = readVendoredText('specification/core.md');
  const pinFile = JSON.parse(readFileSync(join(ROOT, 'docs/oaif-6.0.0-release-pin.json'), 'utf8'));
  assert.equal(pinFile.commit, OAIF_AUTHORITY.commit, 'the release pin describes another revision than the carrier');
  for (const [field, clause] of [['max_source_bytes', '1 MiB'], ['max_nesting_levels', '48'], ['max_parsed_nodes', '50,000']]) {
    assert.ok(spec.includes(clause), 'the pinned specification no longer states the ' + field + ' ceiling (' + clause + ')');
    assert.equal(pinFile.read_dialect[field], OAIF_LIMITS[
      field === 'max_source_bytes' ? 'maxSourceBytes' : field === 'max_nesting_levels' ? 'maxNesting' : 'maxParsedNodes'],
    'the engine ceiling disagrees with the pinned release pin for ' + field);
  }
  /* One byte past the published ceiling refuses; one byte inside it does not. */
  const over = new Uint8Array(pinFile.read_dialect.max_source_bytes + 1);
  assert.throws(() => readOaifSource(over, 'strict-json'), /1 MiB source limit/);
  assert.throws(() => readOaifSource(new Uint8Array(0), 'strict-json'), /empty source/);
});

test('wp13-d an unresolved reference refuses at the rule, and nothing is left admitted', async () => {
  const {openOaifContract, Oaif5Refusal} = await import('../studio/oaif5-contract.mjs');
  const grammar = JSON.parse(readVendoredText('schemas/interface.schema.json'));
  const primitives = grammar.$defs.namedType.oneOf.find((row) => row.properties.kind.const === 'scalar').properties.base.enum;
  const source = (change) => {
    const doc = JSON.parse(readVendoredText('examples/temperature.json'));
    change(doc);
    return new TextEncoder().encode(JSON.stringify(doc));
  };
  /* Valid inheritance control: a named scalar the property refers to. The identifier syntax the
     grammar declares for a type name is read from the carried bytes, so these names are not guesses. */
  const NAME_PATTERN = grammar.$defs.name.pattern;
  assert.ok(NAME_PATTERN, 'the carried grammar declares no type-name syntax to build fixtures against');
  const nameOk = (name) => new RegExp(NAME_PATTERN).test(name);
  assert.ok(nameOk('CabinTemp') && !nameOk('nowhere-to-be'),
    'the fixture names do not straddle the grammar\'s own declared type-name syntax');
  const inherited = source((doc) => {
    doc.types = {'CabinTemp': {kind: 'scalar', base: 'float32', unit: 'Cel', range: ['-40', '85']}};
    doc.members.temperature.type = 'CabinTemp';
  });
  const info = (await openOaifContract(inherited)).inspect();
  assert.equal(info.status, 'ACCEPTED', 'a declared named scalar was not admitted: ' + JSON.stringify(info.interactions));
  assert.deepEqual(info.interactions.temperature.roles, {type: 'CabinTemp'});
  const cases = [
    ['a dangling type reference', source((doc) => { doc.members.temperature.type = 'NowhereToBeFound'; }),
      'DANGLING_TYPE_REFERENCE', 'members.temperature.type'],
    ['a reserved primitive name', source((doc) => { doc.types = {float32: {kind: 'scalar', base: 'float32'}}; }),
      'RESERVED_TYPE_NAME', 'types.float32'],
    ['a numeric alias cycle', source((doc) => {
      doc.types = {typeA: {kind: 'nullable', value: 'typeB'}, typeB: {kind: 'nullable', value: 'typeA'}};
      doc.members.temperature.type = 'typeA';
    }), 'RECURSIVE_TYPE_REFERENCE', 'types.typeA'],
    ['a unit without its bounds', source((doc) => {
      doc.types = {'CabinBounded': {kind: 'scalar', base: 'float32', unit: 'Cel'}};
      doc.members.temperature.type = 'CabinBounded';
    }), 'INVALID_TYPE_FORM', 'types.CabinBounded'],
    ['a name outside the declared syntax', source((doc) => { doc.members.temperature.type = 'nowhere-to-be'; }),
      'INVALID_MEMBER_SHAPE', 'members.temperature'],
  ];
  for (const [label, bytes, type, field] of cases) {
    const copy = new Uint8Array(bytes);
    await assert.rejects(openOaifContract(bytes), (error) => {
      assert.ok(error instanceof Oaif5Refusal, label + ': not an Oaif5Refusal');
      assert.equal(error.type, type, label + ': refusal class');
      assert.equal(error.field, field, label + ': refusal position');
      assert.equal(error.stage, 'declaration-admission', label + ': refusal stage');
      return true;
    }, label + ': the mutation was admitted');
    assert.deepEqual(bytes, copy, label + ': the refusal mutated the input');
  }
  /* MEASURED LIMITATION, pinned so it stays visible: the missing-bounds refusal points at the type
     position; whether it also names the bound keyword is not guaranteed by this release's Studio
     surface, and WP13 does not upgrade that into a field-level diagnostic claim. */
  let boundsMessage = '';
  try {
    await openOaifContract(source((doc) => {
      doc.types = {'CabinBounded': {kind: 'scalar', base: 'float32', unit: 'Cel'}};
      doc.members.temperature.type = 'CabinBounded';
    }));
  } catch (error) { boundsMessage = error.message; }
  assert.ok(boundsMessage.includes('types.CabinBounded'), 'the bounds refusal does not name its position');
  /* A refusal poisons nothing the next reader sees: the control still admits, unchanged. */
  const again = (await openOaifContract(inherited)).inspect();
  assert.deepEqual(again.interactions, info.interactions, 'a refused document changed what the next admission reported');
  assert.equal(again.declaration_sha256, info.declaration_sha256);
});

test('wp13-d duplicate, unknown, malformed and oversize inputs refuse without a partial result', async () => {
  const {openOaifContract, Oaif5Refusal} = await import('../studio/oaif5-contract.mjs');
  const grammar = JSON.parse(readVendoredText('schemas/interface.schema.json'));
  const declaredTopLevel = Object.keys(grammar.properties);
  const base = new TextEncoder().encode(readVendoredText('examples/temperature.json'));
  const cases = [
    ['a duplicate member name', new TextEncoder().encode('{"format":"oaif/3.0.0","format":"oaif/3.0.0"}'), 'DUPLICATE_MEMBER'],
    ['a field the grammar does not declare', new TextEncoder().encode(
      JSON.stringify({...JSON.parse(textOf(base)), not_in_grammar: {opaque: 1}})), 'UNKNOWN_FIELD'],
    ['a malformed document', new TextEncoder().encode('{"format":'), 'SOURCE_NOT_JSON'],
    ['an oversize document', new Uint8Array(1024 * 1024 + 1), 'SOURCE_OVERSIZE'],
    ['a document with trailing content', new TextEncoder().encode(textOf(base) + ' {}'), 'SOURCE_NOT_JSON'],
  ];
  for (const [label, bytes, type] of cases) {
    const copy = new Uint8Array(bytes);
    let outcome = 'resolved';
    let contract = null;
    try { contract = await openOaifContract(bytes); } catch (error) {
      outcome = error instanceof Oaif5Refusal ? error.type : 'wrong-throw:' + error.name;
    }
    assert.equal(outcome, type, label + ': refused as ' + outcome);
    assert.equal(contract, null, label + ': a refusal handed back a contract object');
    assert.deepEqual(bytes, copy, label + ': the refused bytes were mutated');
  }
  /* The unknown-field refusal names the grammar's own declared set, so the engineer is not guessing. */
  await assert.rejects(openOaifContract(new TextEncoder().encode(
    JSON.stringify({...JSON.parse(textOf(base)), not_in_grammar: 1}))), (error) => {
    for (const name of declaredTopLevel) assert.ok(error.message.includes(name), 'the refusal omits ' + name);
    return true;
  }, 'the unknown-field refusal does not enumerate the declared fields');
  const ok = await openOaifContract(base);
  assert.equal(ok.inspect().status, 'ACCEPTED', 'the control document no longer admits');
});

/* ---------------------------------------------------------------- reader refusals */

test('wp13-d a lone surrogate refuses in a member name as it does in a member value', () => {
  /* Pinned vector OAIF-REF-009 covers the VALUE position only. The rule is about the document's
     UTF-8 form, so it binds a name exactly as hard: a name that survives here reaches
     `canonicalBytes` and is replaced with U+FFFD, which digests a byte sequence the source never
     held. Nothing here asks the engine what it produces — the expected words are the pinned
     reference text of OAIF-REF-009, and the expected shape is that the document is refused. */
  const REFUSED = 'invalid Unicode surrogate';
  const cases = [
    ['the pinned value position', '{"a":"\\ud800"}'],
    ['a top-level member name', '{"\\ud800":"a"}'],
    ['a nested member name', '{"a":{"\\ud800":1}}'],
    ['an array element object name', '{"a":[{"\\udfff":1}]}'],
  ];
  for (const [label, text] of cases) {
    let outcome = 'accepted';
    try {
      const value = readOaifText(text, 'strict-json');
      outcome = 'accepted:' + encodeCanonical(value);
    } catch (error) {
      outcome = error instanceof OaifRefusal && error.message.includes(REFUSED) ? 'refused' : 'wrong:' + error.message;
    }
    assert.equal(outcome, 'refused', label + ': a lone surrogate was not refused as ' + REFUSED);
  }
  /* Positive controls: a well-formed astral key and a BMP non-ascii key both survive, so the
     refusal above is about the lone surrogate and not about the key position in general. */
  assert.deepEqual(Object.keys(readOaifText('{"\\ud83d\\ude00":1}', 'strict-json')), ['\u{1F600}']);
  assert.deepEqual(Object.keys(readOaifText('{"ü":1}', 'strict-json')), ['ü']);
});

test('wp13-d an incomplete UTF-8 sequence refuses with the reference octet span', () => {
  /* Each expected string below was MEASURED from the reference decoder, not written from the
     implementation: `b'...'.decode('utf-8')` in Python, transcribed into the row. The engine must
     agree with it because refusal text is part of this read contract (the corpus scores
     `message_contains` against published reference messages, and OAIF-REF-011 pins exactly one of
     these shapes for the start-byte case). Nothing here asks the engine what it prints and writes
     that answer down. */
  const rows = [
    ['a lone dangling lead octet', [0xe2],
      "source: 'utf-8' codec can't decode byte 0xe2 in position 0: unexpected end of data"],
    ['a two-octet start of a four-octet sequence', [0xf0, 0x9f],
      "source: 'utf-8' codec can't decode bytes in position 0-1: unexpected end of data"],
    ['three of four after a brace', [0x7b, 0xf0, 0x9f, 0x98],
      "source: 'utf-8' codec can't decode bytes in position 1-3: unexpected end of data"],
    ['two of three after a brace', [0x7b, 0xe2, 0x82],
      "source: 'utf-8' codec can't decode bytes in position 1-2: unexpected end of data"],
    ['one lead then a byte that cannot continue it', [0xe2, 0x28],
      "source: 'utf-8' codec can't decode byte 0xe2 in position 0: invalid continuation byte"],
    ['two good octets then one that cannot continue', [0xe2, 0x82, 0x28],
      "source: 'utf-8' codec can't decode bytes in position 0-1: invalid continuation byte"],
    ['three good octets then one that cannot continue', [0xf0, 0x9f, 0x98, 0x28],
      "source: 'utf-8' codec can't decode bytes in position 0-2: invalid continuation byte"],
  ];
  for (const [label, bytes, expected] of rows) {
    const input = new Uint8Array(bytes);
    const copy = new Uint8Array(bytes);
    let outcome = 'accepted';
    try { readOaifSource(input, 'strict-json'); } catch (error) {
      outcome = error instanceof OaifRefusal ? error.message : 'wrong:' + String(error);
    }
    assert.equal(outcome, expected, label + ': the refusal is not the reference wording');
    assert.deepEqual(input, copy, label + ': the refusal mutated the input bytes');
  }
  /* Positive control: the same lead octets completed in order read cleanly, so the refusals above
     are about the incomplete sequence and not about non-ascii bytes in general. */
  assert.deepEqual(readOaifSource(new TextEncoder().encode('{"€":1}'), 'strict-json'), {'€': 1});
  assert.deepEqual(readOaifSource(new TextEncoder().encode('{"😀":1}'), 'strict-json'), {'😀': 1});
});

test('wp13-d an overlong, surrogate or out-of-range UTF-8 form refuses with the reference wording', () => {
  /* The predecessor lane deferred this row for want of a corpus vector, on the belief that the
     reference calls these `illegal UTF-8 start byte`. That premise is retracted here: measured on
     the reference decoder, every one of them is `invalid continuation byte` naming the LEAD octet,
     because the reference narrows the band of acceptable SECOND octets per lead instead of deriving
     a code point and range-checking it. The corpus pins no raw-byte vector for these four shapes
     (OAIF-REF-009 is a JSON `\ud800` escape, OAIF-REF-011 is a 0xff start byte), so each expected
     string below is transcribed from `b'...'.decode('utf-8')` in the reference decoder, which is
     the same instrument the seven rows above were taken from — not from this engine. The refusal
     SET is unchanged by the fix; only the text and the span of the band-miss-then-EOF rows are. */
  const rows = [
    ['overlong three-octet form', [0xe0, 0x80, 0x80],
      "source: 'utf-8' codec can't decode byte 0xe0 in position 0: invalid continuation byte"],
    ['UTF-8-encoded surrogate', [0xed, 0xa0, 0x80],
      "source: 'utf-8' codec can't decode byte 0xed in position 0: invalid continuation byte"],
    ['overlong four-octet form', [0xf0, 0x80, 0x80, 0x80],
      "source: 'utf-8' codec can't decode byte 0xf0 in position 0: invalid continuation byte"],
    ['above U+10FFFF', [0xf4, 0x90, 0x80, 0x80],
      "source: 'utf-8' codec can't decode byte 0xf4 in position 0: invalid continuation byte"],
    ['band miss on the last octet the source holds', [0xe0, 0x80],
      "source: 'utf-8' codec can't decode byte 0xe0 in position 0: invalid continuation byte"],
    ['surrogate band miss then EOF', [0xed, 0xa0],
      "source: 'utf-8' codec can't decode byte 0xed in position 0: invalid continuation byte"],
    ['range band miss then EOF', [0xf4, 0x90],
      "source: 'utf-8' codec can't decode byte 0xf4 in position 0: invalid continuation byte"],
    ['a permitted second octet then a bad third', [0xe0, 0xa0, 0x28],
      "source: 'utf-8' codec can't decode bytes in position 0-1: invalid continuation byte"],
    ['the shortest two-octet form is not a start byte at all', [0xc0, 0x80],
      "source: 'utf-8' codec can't decode byte 0xc0 in position 0: invalid start byte"],
    ['F5 is past the last legal lead', [0xf5],
      "source: 'utf-8' codec can't decode byte 0xf5 in position 0: invalid start byte"],
  ];
  for (const [label, bytes, expected] of rows) {
    const input = new Uint8Array(bytes);
    const copy = new Uint8Array(bytes);
    let outcome = 'accepted';
    try { readOaifSource(input, 'strict-json'); } catch (error) {
      outcome = error instanceof OaifRefusal ? error.message : 'wrong:' + String(error);
    }
    assert.equal(outcome, expected, label + ': the refusal is not the reference wording');
    assert.deepEqual(input, copy, label + ': the refusal mutated the input bytes');
  }
  /* Positive controls: the boundary code points the narrowed bands are meant to KEEP — U+0800 just
     above the three-octet floor, U+D7FF just under the surrogate range, U+10000 just above the
     four-octet floor and U+10FFFF the last legal code point — all still read. A band that refused
     these would be a widened gate, not a corrected one. */
  for (const text of ['\u0800', '\ud7ff', '\uffff', '\u{10000}', '\u{10ffff}']) {
    assert.deepEqual(readOaifSource(new TextEncoder().encode(JSON.stringify({a: text})), 'strict-json'),
      {a: text}, 'the band model lost the legal code point U+' + text.codePointAt(0).toString(16));
  }
});

/* ---------------------------------------------------------------- reader refusals */

test('wp13-d a controlled-YAML refusal names the line its own call site located', () => {
  /* The expected line numbers below are facts about the INPUT written by hand: each document is
     built so the refused construct sits on a known line, and nothing here reads the number back out
     of the engine to use as its own expectation. The reader threads `line.number` into 52 of its 62
     refusal sites and `OaifYamlRefusal` formats `(line N)` for exactly that purpose, so a refusal
     that arrives with `line: null` has thrown away the one thing that makes an authoring refusal
     actionable. Before this row existed the arity of `fail` silently dropped the third argument at
     every one of those 52 sites, so the feature was unreachable and unfalsifiable at once. */
  const rows = [
    ['a duplicate key on line 2', 'a: 1\na: 2\n', 'KEY_DUPLICATE', 'duplicate key "a"', 2],
    ['an indentation change on line 2', 'a: 1\n b: 2\n', 'INDENT_UNEXPECTED_MAPPING',
      'unexpected indentation in a block mapping', 2],
    ['an unknown escape on line 1', 'a: "\\q"\n', 'ESCAPE_UNKNOWN', 'unknown escape \\q', 1],
    ['an unknown escape on line 3', 'top: 1\nmid: 2\nsub: "x\\z y"\n', 'ESCAPE_UNKNOWN', 'unknown escape \\z', 3],
    ['a duplicate key inside a nested mapping on line 4', 'top:\n  x: 1\n  y: 2\n  y: 3\n',
      'KEY_DUPLICATE', 'duplicate key "y"', 4],
    ['an explicit document end on line 3', 'a: 1\nb: 2\n...\n', 'DOCUMENT_END_NOT_SUPPORTED',
      'an explicit document end is not supported', 3],
  ];
  for (const [label, text, code, detail, line] of rows) {
    let outcome = 'accepted';
    try { parseControlledYaml(text); } catch (error) {
      outcome = error instanceof OaifYamlRefusal
        ? error.code + '@' + error.line + '@' + error.message
        : 'wrong:' + String(error);
    }
    assert.equal(outcome, code + '@' + line + '@oaif yaml refused: ' + detail + ' (line ' + line + ')',
      label + ': the refusal lost the line its call site located');
  }
  /* Positive controls. A refusal the reader genuinely cannot position — the document-wide tab
     ban, which runs before any line exists — keeps `line: null` rather than inventing one, and a
     well-formed document still parses. Both keep the assertion above about the dropped argument
     rather than about refusals in general. */
  let global = null;
  try { parseControlledYaml('a: 1\n\tb: 2\n'); } catch (error) { global = error; }
  assert.equal(global.code, 'TAB_CHARACTER_NOT_ADMITTED');
  assert.equal(global.line, null, 'an unpositioned refusal invented a line number');
  assert.ok(!global.message.includes('(line'), 'the unpositioned refusal claimed a line');
  assert.deepEqual(parseControlledYaml('a: 1\nb:\n  c: 2\n'), {a: 1, b: {c: 2}});
});

test('wp13-d the parsed-node ceiling binds both read dialects at the same count', () => {
  /* `specification/core.md` §2 states one ceiling for the read dialects — 1 MiB, 48 levels, 50,000
     parsed nodes — and OAIF_LIMITS publishes it, but only `strict-json` enforced the third: the
     restricted-yaml reader checked the byte and depth ceilings and counted nothing, so a 588 KiB
     document of 49,999 mappings was admitted where the identical JSON spelling of the same document
     refused. The ceiling is restated as MAX_NODES in the YAML module for the same reason MAX_BYTES
     and MAX_DEPTH are (canonical imports yaml, never the other way), so the first assertion below
     binds the restatement to the published value instead of trusting the comment. The two documents
     built here are the SAME document in the two dialects, and each has 2 collections plus one scalar
     per entry: 49,998 entries is exactly 50,000 nodes, 49,999 is one past it. Both dialects must
     agree at both sides of that line — this is a parity claim, not a claim about either reader. */
  const pinFile = JSON.parse(readFileSync(join(ROOT, 'docs/oaif-6.0.0-release-pin.json'), 'utf8'));
  assert.equal(MAX_NODES, OAIF_LIMITS.maxParsedNodes, 'the YAML restatement drifted from OAIF_LIMITS');
  assert.equal(pinFile.read_dialect.max_parsed_nodes, MAX_NODES, 'the ceiling moved off the pinned release');
  assert.ok(readVendoredText('specification/core.md').includes('50,000'),
    'the pinned specification no longer states the parsed-node ceiling');
  const encoder = new TextEncoder();
  const entries = (n) => Array.from({length: n}, (_, index) => 'k' + index);
  const jsonSource = (n) => JSON.stringify({top: Object.fromEntries(entries(n).map((key) => [key, 1]))});
  const yamlSource = (n) => 'top:\n' + entries(n).map((key) => '  ' + key + ': 1').join('\n') + '\n';
  const read = (text, reader) => {
    try { return 'accepted:' + Object.keys(readOaifSource(encoder.encode(text), reader).top).length; }
    catch (error) {
      if (!(error instanceof OaifRefusal) && !(error instanceof OaifYamlRefusal)) return 'wrong:' + String(error);
      /* Parity is a claim about the RULE each reports. The two families decorate it differently —
         the engine prefixes `source: `, the YAML reader carries the prose in `detail` — so the
         decoration is stripped here and asserted separately below; otherwise the comparison could
         pass for two different rules or fail for one rule stated by two readers. */
      return 'refused:' + (error instanceof OaifYamlRefusal
        ? error.detail : error.message.replace(/^source: /, ''));
    }
  };
  assert.equal(read(jsonSource(49_998), 'strict-json'), 'accepted:49998');
  assert.equal(read(yamlSource(49_998), 'restricted-yaml'), 'accepted:49998');
  assert.equal(read(jsonSource(49_999), 'strict-json'), 'refused:parsed node limit exceeded');
  assert.equal(read(yamlSource(49_999), 'restricted-yaml'), 'refused:parsed node limit exceeded',
    'the YAML reader either missed the ceiling or reported a different rule for it');
  assert.throws(() => readOaifSource(encoder.encode(jsonSource(49_999)), 'strict-json'),
    (error) => error.message === 'source: parsed node limit exceeded',
    'the engine refusal lost the stage prefix the corpus pins');
  assert.throws(() => readOaifSource(encoder.encode(yamlSource(49_999)), 'restricted-yaml'),
    (error) => error.code === 'NODE_LIMIT' && error.line === null && !error.message.includes('(line'),
    'a document-wide ceiling invented a position or lost its rule name');
  /* Positive control: the ceilings are not being reached by accident at ordinary sizes, and the two
     dialects still produce one identical document — the refusal above is about the count, not about
     the YAML reader being stricter in general. */
  assert.deepEqual(readOaifSource(encoder.encode(yamlSource(40)), 'restricted-yaml'),
    readOaifSource(encoder.encode(jsonSource(40)), 'strict-json'));
  assert.equal(Object.keys(readOaifSource(encoder.encode(yamlSource(200)), 'restricted-yaml').top).length, 200);
});

/* ---------------------------------------------------------------- anchor table */

test('wp13-a the committed cross-product anchor table agrees with the pinned carrier', () => {
  /* docs/interop/wp13-paired-anchors.json is the evidence table the WP13 matrix cites. This leg exists so
     the table cannot drift from the release bytes it claims to quote: it is compared field by field to the
     carrier, and the carrier is the only place the upstream digests are read from in this repository. */
  const anchors = JSON.parse(readFileSync(join(ROOT, 'docs/interop/wp13-paired-anchors.json'), 'utf8'));
  assert.equal(anchors.schema, 'studio.wp13-paired-anchors/1');
  assert.equal(anchors.source.commit, OAIF_AUTHORITY.commit, 'the anchor table quotes another OAIF commit');
  assert.equal(anchors.source.tree, OAIF_AUTHORITY.tree, 'the anchor table quotes another OAIF tree');
  assert.equal(anchors.source.release, OAIF_AUTHORITY.release);
  assert.equal(anchors.source.interface_format, 'oaif/3.0.0', 'the anchor table moved the interface token');
  assert.equal(anchors.source.canonical_profile, OAIF_AUTHORITY.canonical_profile);
  assert.equal(anchors.source.canonical_profile_version, OAIF_AUTHORITY.canonical_profile_version);
  assert.equal(readVendoredText('VERSION').trim(), anchors.source.release, 'the anchor release is not the vendored VERSION');
  assert.equal(anchors.source.disposition.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(anchors.source.disposition.qualification, 'NOT_RUN');
  assert.equal(anchors.carrier.index_sha256, sha(readVendored('index.json')), 'the index digest the table quotes is stale');
  assert.equal(anchors.carrier.vendored_file_count, INDEX.files.length);
  assert.equal(anchors.carrier.vector_count, vectors().length, 'the table does not enumerate the whole corpus');
  assert.equal(anchors.carrier.accept_count + anchors.carrier.refuse_count, vectors().length);
  assert.equal(anchors.carrier.accept_count, acceptedVectors().length);
  assert.equal(anchors.carrier.refuse_count, refusedVectors().length);
  const byId = new Map(vectors().map((row) => [row.vector, row]));
  assert.deepEqual(anchors.vectors.map((row) => row.vector).sort(), [...byId.keys()].sort(),
    'the anchor table enumerates a different vector set than the corpus');
  for (const row of anchors.vectors) {
    const vector = byId.get(row.vector);
    assert.equal(row.outcome, vector.outcome, row.vector + ': outcome drifted');
    assert.equal(row.reader, vector.reader, row.vector + ': reader drifted');
    assert.equal(row.title, vector.title, row.vector + ': title drifted');
    assert.deepEqual(vector.normalization_rules, anchors.canonicalisation_rules,
      row.vector + ': the shared rule list is not the one this vector carries');
    if (row.source.mode === 'tracked_file') {
      assert.equal(row.source.source_sha256, vector.input.source_sha256, row.vector + ': source pin drifted');
      assert.equal(row.source.index_pin_sha256, indexPin(row.source.origin_path).sha256,
        row.vector + ': the index pin quoted is not the index pin published');
      assert.equal(sha(payloadBytes('source:' + vector.input.path)), vector.input.source_sha256,
        row.vector + ': the carried source bytes drifted from the vector pin');
    } else if (row.source.mode === 'inline_text') {
      assert.equal(row.source.input_sha256, sha(new TextEncoder().encode(vector.input.text)),
        row.vector + ': inline input digest drifted');
    } else {
      assert.equal(row.source.input_sha256, sha(new TextEncoder().encode(vector.input.hex)),
        row.vector + ': inline hex digest drifted');
    }
    if (vector.outcome === 'ACCEPT') {
      assert.equal(row.expected.sha256, vector.expected.sha256, row.vector + ': expected digest drifted');
      assert.equal(row.expected.octets, vector.expected.octets, row.vector + ': expected octets drifted');
      assert.equal(row.expected.canonical_text_sha256,
        sha(new TextEncoder().encode(vector.expected.canonical_text)), row.vector + ': published text digest drifted');
      assert.equal(textOf(canonicalBytes(readOaifSource(vectorSourceBytes(vector), vector.reader))),
        vector.expected.canonical_text, row.vector + ': the published canonical text no longer reproduces');
    } else {
      assert.equal(row.expected.refusal.stage, vector.expected.refusal.stage, row.vector + ': refusal stage drifted');
      assert.equal(row.expected.refusal.message_contains, vector.expected.refusal.message_contains,
        row.vector + ': refusal words drifted');
    }
  }
  const composition = JSON.parse(readVendoredText('examples/compositions/mixed_system.json'));
  assert.deepEqual(anchors.composition.contract_pins, composition.contracts,
    'the composition pins the table quotes are not the ones the release publishes');
  assert.equal(anchors.composition.file_sha256, sha(readVendored('examples/compositions/mixed_system.json')));
  assert.deepEqual(anchors.composition.declared_dependencies.map((row) => row.component).sort(),
    Object.keys(composition.components).sort(), 'the table lost a composition component');
  /* The one hand-derived anchor stays hand-derived: it must agree with the released grammar shape, and it
     is the ONLY expectation in the WP13 suites not read from published bytes. */
  assert.deepEqual(anchors.hand_derived.code_point_order.keys, ['count', 'ctrl', 'note', 'z_last', 'ünïcode key']);
  assert.match(anchors.hand_derived.code_point_order.derivation, /not read from core\/canonical-order\.mjs/);
});
