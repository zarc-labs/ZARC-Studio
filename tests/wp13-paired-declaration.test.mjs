/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs */
// WP13 paired matrix, declaration legs: scenario (e) mandatory extension gaps and permitted opaque
// data, (f) named scalar plus every member category, (g) evolution and mixed changes.
//
// EXPECTATION SOURCES. The vocabulary, the cardinalities, the identifier syntax, the artifact-pin
// pattern and the clause identifiers asserted here are read out of the vendored OAIF 5.0.0 bytes —
// schemas/interface.schema.json, specification/core.md, governance/enforcement.json and the shipped
// example declarations — all of which are individually SHA-256 pinned by examples/oaif-5.0.0/index.json.
// Where the release names no value, this file says so instead of inventing one: the change-label
// vocabulary is asserted to be Studio's own, and the leg fails if it ever starts posing as upstream.
//
// One gap is characterised, not endorsed: `specification/core.md` puts a refusal duty on a tool that
// does not recognise a contract's mandatory extension, and Studio's admission does not yet implement
// that refusal. The test below pins the measured behaviour with the gap in its name so a future fix
// turns it red rather than letting the row quietly read as a pass.
//
// HONESTY BOUNDARY: nothing here is a conformance certificate, an approval or a qualification; the
// carrier statuses asserted below stay NOT_AUTHORIZED / NOT_RUN / NOT_RECORDED.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalBytes, readOaifSource} from '../core/oaif-canonical.mjs';
import {sortedMemberNames} from '../core/canonical-order.mjs';
import {OAIF_AUTHORITY} from '../studio/oaif5-authority.mjs';
import {
  CHANGE_VOCABULARY, CHANGE_VOCABULARY_ORIGIN, classifyEvolution, placementLaw, canonicalKey,
} from '../studio/oaif5-zonal.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = join(ROOT, 'examples/oaif-5.0.0');
const readVendor = (relative) => readFileSync(join(VENDOR, relative), 'utf8');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const textOf = (bytes) => new TextDecoder().decode(bytes);
const GRAMMAR = JSON.parse(readVendor('schemas/interface.schema.json'));
const INDEX = JSON.parse(readVendor('index.json'));
const indexPin = (originPath) => INDEX.files.find((row) => row.originPath === originPath);
const {openOaifContract, Oaif5Refusal, ADMISSION_SCOPE} = await import('../studio/oaif5-contract.mjs');

const baseDocument = () => JSON.parse(readVendor('examples/temperature.json'));
const admit = async (doc) => openOaifContract(new TextEncoder().encode(JSON.stringify(doc)));
const infoOf = async (doc) => (await admit(doc)).inspect();

/** One refusal, at one class, at one position — no contract object escapes the throw. */
async function refuses(doc, type, field, label) {
  await assert.rejects(admit(doc), (error) => {
    assert.ok(error instanceof Oaif5Refusal, label + ': expected Oaif5Refusal, got ' + error.name);
    assert.equal(error.type, type, label + ': refusal class');
    assert.equal(error.field, field, label + ': refusal position');
    assert.equal(error.stage, 'declaration-admission', label + ': refusal stage');
    return true;
  }, label + ': the document was admitted');
}

/* ------------------------------------------------------------------ (e) extensions */

test('wp13-e the grammar declares the extension rules this suite asserts against', () => {
  const ext = GRAMMAR.properties.extensions;
  const req = GRAMMAR.properties.required_extensions;
  assert.equal(GRAMMAR.additionalProperties, false, 'the top level no longer closes its field set');
  assert.ok(ext.propertyNames.pattern, 'extensions declares no identifier syntax');
  assert.ok(req.minProperties >= 1, 'required_extensions declares no minimum, so an empty map proves nothing');
  assert.deepEqual(req.additionalProperties.required, ['specification', 'scope']);
  assert.equal(req.additionalProperties.additionalProperties, false, 'required_extensions entries are open now');
  assert.deepEqual(GRAMMAR.$defs.artifactRef.required, ['uri', 'version', 'sha256']);
  /* A pin is a pin: the digest pattern is the release's, quoted not paraphrased. */
  assert.equal(GRAMMAR.$defs.artifactRef.properties.sha256.pattern, '^[0-9a-f]{64}(?![\\s\\S])');
});

test('wp13-e permitted opaque extension data survives import and re-export untouched', async () => {
  const doc = baseDocument();
  /* Synthetic payload, deliberately irregular: nested, non-ASCII keys, an array whose order matters,
     a control character and a large integer token. Labelled synthetic in the value itself. */
  doc.extensions = {
    'org.example.vendor.imu_frame': {
      note: 'SYNTHETIC fixture payload authored for this suite, not release data',
      'ünïcode key': [{z: 1, a: 2, '😀': '😀'}, 'ünïcode'],
      'z_last': true,
      ctrl: 'a\u0000b',
      count: 9007199254740991,
    },
    'org.example.vendor.plain': {n: 1},
  };
  const info = await infoOf(doc);
  assert.equal(info.status, 'ACCEPTED', 'permitted opaque data was refused');
  assert.equal(info.scope, ADMISSION_SCOPE);
  const roundTrip = JSON.parse(textOf(canonicalBytes(readOaifSource(
    new TextEncoder().encode((await admit(doc)).canonical()), 'strict-json'))));
  assert.deepEqual(roundTrip.extensions, doc.extensions, 'an opaque extension value changed on re-export');
  assert.deepEqual(sortedMemberNames(roundTrip.extensions), ['org.example.vendor.imu_frame', 'org.example.vendor.plain'],
    'the extension keys are not emitted in code-point order');
  /* The expected member order is hand-derived from the pinned corpus rule
     "object-keys-sorted-by-code-point": U+0063 'c' precedes U+006E 'n', which precedes U+007A 'z',
     which precede U+00FC 'ü'; within the two 'c' keys, 'o' (U+006F) precedes 't' (U+0074). */
  assert.deepEqual(sortedMemberNames(roundTrip.extensions['org.example.vendor.imu_frame']),
    ['count', 'ctrl', 'note', 'z_last', 'ünïcode key'],
    'the opaque member order is not the code-point order the pinned rule declares');
  assert.deepEqual(roundTrip.extensions['org.example.vendor.imu_frame']['ünïcode key'][0],
    doc.extensions['org.example.vendor.imu_frame']['ünïcode key'][0], 'a nested opaque object changed');
  /* The whole document is a fixed point, so the opaque data is preserved by identity, not by luck. */
  const again = (await admit(roundTrip)).canonical();
  assert.equal(again, (await admit(doc)).canonical(), 're-exporting an admitted document changed its bytes');
});

test('wp13-e a mandatory-extension gap earns the grammar rule that bound it', async () => {
  const pin = {uri: 'https://example.invalid/spec/1', version: '1.0.0', sha256: 'a'.repeat(64)};
  const entry = {specification: pin, scope: 'SYNTHETIC scope for the wp13 refusal table'};
  const named = (extension) => ({...baseDocument(), extensions: extension, required_extensions: {'org.example.vendor.imu_frame': entry}});
  const cases = [
    ['an extension id outside the declared namespace syntax', () => ({...baseDocument(),
      required_extensions: {'notDotted': entry}}), 'INVALID_SYNTAX', 'required_extensions.notDotted'],
    ['a mandatory extension entry without its scope', () => ({...baseDocument(),
      required_extensions: {'org.example.vendor.imu_frame': {specification: pin}}}),
    'MISSING_REQUIRED_FIELD', 'required_extensions.org.example.vendor.imu_frame.scope'],
    ['an artifact pin without its digest', () => ({...baseDocument(),
      required_extensions: {'org.example.vendor.imu_frame': {scope: 's',
        specification: {uri: pin.uri, version: pin.version}}}}),
    'MISSING_REQUIRED_FIELD', 'required_extensions.org.example.vendor.imu_frame.specification.sha256'],
    ['an artifact pin that is not lowercase hex', () => ({...baseDocument(),
      required_extensions: {'org.example.vendor.imu_frame': {scope: 's',
        specification: {...pin, sha256: 'A'.repeat(64)}}}}),
    'INVALID_SYNTAX', 'required_extensions.org.example.vendor.imu_frame.specification.sha256'],
    ['a field the entry does not declare', () => ({...baseDocument(),
      required_extensions: {'org.example.vendor.imu_frame': {...entry, extra: 1}}}),
    'UNKNOWN_FIELD', 'required_extensions.org.example.vendor.imu_frame.extra'],
    ['an empty mandatory-extension map', () => ({...baseDocument(), required_extensions: {}}),
      'OUT_OF_DECLARED_BOUNDS', 'required_extensions'],
  ];
  const classes = [];
  for (const [label, build, type, field] of cases) {
    await refuses(build(), type, field, label);
    classes.push(type);
  }
  assert.ok(new Set(classes).size >= 4, 'the table collapsed onto ' + classes.join(',') + ', so it discriminates too little');
  /* The control: the same entry with every declared field present is structurally admitted. */
  assert.equal((await infoOf(named({}))).status, 'ACCEPTED', 'the mandatory-extension control no longer admits');
});

test('wp13-e GAP: Studio does not yet refuse an extension it cannot admit, though core.md requires it', async () => {
  /* The duty, quoted from the pinned bytes rather than paraphrased: a tool that does not recognise
     the exact pinned specification must refuse validation or admission for that contract. */
  const spec = readVendor('specification/core.md');
  assert.match(spec, /MUST refuse validation or admission for that contract/);
  assert.match(spec, /admits no external mandatory extension/);
  const doc = {...baseDocument(),
    required_extensions: {'org.example.vendor.imu_frame': {
      specification: {uri: 'https://example.invalid/spec/1', version: '1.0.0', sha256: 'b'.repeat(64)},
      scope: 'SYNTHETIC unregistered extension used to measure the gap'}}};
  const info = await infoOf(doc);
  /* CHARACTERISATION, not endorsement. When studio/oaif5-contract.mjs implements the refusal this
     assertion turns red on purpose: change it to `refuses(doc, 'UNSUPPORTED_EXTENSION', …)` and move
     the WP13-e matrix row from PARTIAL to DONE. Leaving it silent would read as a pass. */
  assert.equal(info.status, 'ACCEPTED',
    'WP13-e gap appears to be closed: Studio now refuses an unadmitted mandatory extension. '
    + 'Invert this characterisation and update docs/interop/wp13-paired-matrix.md row (e).');
  assert.equal(info.consumer_cutover, 'NOT_AUTHORIZED', 'a structural pass started claiming a cutover');
  assert.equal(info.qualification, 'NOT_RUN', 'a structural pass started claiming a qualification');
});

/* ------------------------------------------------------------------ (f) members and named types */

const exampleDeclarations = () => {
  const walk = (dir, acc = []) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path, acc);
      else if (/\.(json|yaml)$/.test(name)) acc.push(path);
    }
    return acc;
  };
  return walk(join(VENDOR, 'examples'));
};

test('wp13-f every member category the release declares is admitted from a released example', async () => {
  const declaredKinds = GRAMMAR.$defs.member.oneOf.map((row) => row.properties.kind.const);
  assert.deepEqual(declaredKinds, [...OAIF_AUTHORITY.member_kinds],
    'the carrier member-kind list disagrees with the carried interface grammar');
  assert.equal(declaredKinds.length, 5, declaredKinds.join(','));
  const covered = new Map();
  const pinnedSources = [];
  for (const path of exampleDeclarations()) {
    const originPath = 'examples/' + path.slice(join(VENDOR, 'examples').length + 1).replace(/\\/g, '/');
    const bytes = readFileSync(path);
    assert.equal(sha(bytes), indexPin(originPath)?.sha256, originPath + ' drifted from the vendored index pin');
    if (!originPath.endsWith('.yaml') && !originPath.endsWith('.json')) continue;
    let doc;
    try {
      doc = readOaifSource(new Uint8Array(bytes), originPath.endsWith('.yaml') ? 'restricted-yaml' : 'strict-json');
    } catch { continue; }
    if (doc.format !== GRAMMAR.properties.format.const) continue;
    const contract = await admit(doc);
    const info = contract.inspect();
    assert.equal(info.status, 'ACCEPTED', originPath + ': a released declaration was not admitted');
    for (const [name, row] of Object.entries(info.interactions)) {
      assert.ok(declaredKinds.includes(row.kind), originPath + '.' + name + ': kind ' + row.kind + ' is undeclared');
      if (!covered.has(row.kind)) covered.set(row.kind, originPath + '#' + name);
    }
    pinnedSources.push(originPath);
  }
  assert.deepEqual([...covered.keys()].sort(), [...declaredKinds].sort(),
    'the released examples cover ' + [...covered.keys()].join(',') + '; the release declares ' + declaredKinds.join(','));
  assert.ok(pinnedSources.length >= 14, 'only ' + pinnedSources.length + ' released declarations were exercised');
});

test('wp13-f named scalar inheritance across type forms is accepted and projected', async () => {
  const scalarForms = GRAMMAR.$defs.namedType.oneOf.map((row) => row.properties.kind.const);
  assert.ok(scalarForms.includes('scalar'), 'the release no longer declares a scalar named type');
  const doc = baseDocument();
  /* The forms below are built from the carried namedType alternatives: an enum's `values` is a map of
     name to integer tag and a record field declares both `type` and `required`, per the grammar. */
  const enumVariant = GRAMMAR.$defs.namedType.oneOf.find((row) => row.properties.kind.const === 'enum');
  const recordVariant = GRAMMAR.$defs.namedType.oneOf.find((row) => row.properties.kind.const === 'record');
  assert.equal(enumVariant.properties.values.type, 'object', 'the release changed how an enum spells its values');
  assert.deepEqual(recordVariant.properties.fields.additionalProperties.required, ['type', 'required']);
  doc.types = {
    Kelvin: {kind: 'scalar', base: 'float64', unit: 'K', range: ['0', '1000']},
    CabinTemp: {kind: 'nullable', value: 'Kelvin'},
    Mode: {kind: 'enum', values: {off: 0, heat: 1, cool: 2}},
    Reading: {kind: 'record', fields: {at: {type: 'int64', required: true}, value: {type: 'CabinTemp', required: true}}},
  };
  doc.members.reading = {kind: 'property', type: 'Reading', access: 'read'};
  doc.members.mode = {kind: 'property', type: 'Mode', access: 'read'};
  const info = await infoOf(doc);
  assert.equal(info.status, 'ACCEPTED', 'valid named-type inheritance was refused: ' + JSON.stringify(info));
  assert.deepEqual(info.interactions.reading.roles, {type: 'Reading'});
  assert.deepEqual(sortedMemberNames(info.interactions), ['mode', 'reading', 'temperature']);
  /* A reference inside a record field that resolves to nothing is refused at its own position. */
  const broken = structuredClone(doc);
  broken.types.Reading.fields.value.type = 'Nowhere';
  await refuses(broken, 'DANGLING_TYPE_REFERENCE', 'types.Reading.fields.value.type', 'a dangling field reference');
  /* A named-type chain deeper than the release's own path limit is refused, limit quoted from the pin. */
  const limit = OAIF_AUTHORITY.named_type_path_limit.nodes;
  assert.ok(Number.isInteger(limit) && limit > 1, 'the carrier states no usable named-type path limit');
  assert.ok(readVendor('specification/core.md').includes(String(limit)), 'the path limit ' + limit + ' is not in the pinned spec text');
  const deep = baseDocument();
  deep.types = {};
  for (let index = 0; index <= limit; index += 1) {
    deep.types['Chain' + index] = index === limit
      ? {kind: 'scalar', base: 'float32'}
      : {kind: 'nullable', value: 'Chain' + (index + 1)};
  }
  deep.members.temperature.type = 'Chain0';
  await refuses(deep, 'TYPE_GRAPH_TOO_DEEP', 'types.Chain0', 'a chain one node past the declared limit');
});

test('wp13-f a conflicting or under-bounded member refuses at the member', async () => {
  const noBounds = baseDocument();
  noBounds.members.temperature.range = ['-40'];
  await refuses(noBounds, 'INVALID_MEMBER_SHAPE', 'members.temperature', 'a one-endpoint range');
  const unitless = baseDocument();
  unitless.members.temperature.unit = 'not a unit code';
  await refuses(unitless, 'INVALID_MEMBER_SHAPE', 'members.temperature', 'a unit code that is prose');
  const widening = baseDocument();
  widening.members.temperature.access = 'readwrite';
  await refuses(widening, 'UNKNOWN_MEMBER_ACCESS', 'members.temperature.access', 'an access the release does not declare');
  /* Range ordering and float-grid widening are the reference tool's decision, and Studio says so in
     the machine-readable field instead of pretending the comparison happened. */
  const row = (await admit(baseDocument())).admit('temperature');
  assert.equal(row.value_envelope.type_resolution, 'NOT_PERFORMED_IN_STUDIO');
  assert.match(row.value_envelope.note, /no range or size rule/);
  assert.ok(!Object.hasOwn(row, 'admitted_values') && !Object.hasOwn(row, 'endpoints_compared'),
    'the member projection started claiming value or endpoint decisions it does not make');
});

/* ------------------------------------------------------------------ (g) evolution */

test('wp13-g the evolution clause and its enforcement class come from the pinned bytes', () => {
  const enforcement = JSON.parse(readVendor('governance/enforcement.json'));
  const spec = readVendor('specification/core.md');
  const law = new Map(placementLaw().map((row) => [row.clause, row]));
  assert.ok(law.has('OAIF2-084'), 'the placement law carries no evolution clause');
  assert.ok(spec.includes('### OAIF2-084'), 'the pinned specification no longer states OAIF2-084');
  assert.equal(enforcement['OAIF2-084'], law.get('OAIF2-084').enforcement,
    'the clause class shown by Studio differs from governance/enforcement.json');
  assert.ok(String(law.get('OAIF2-084').text).length > 0, 'the carried evolution clause text is empty');
  assert.match(String(law.get('OAIF2-084').studio_check), /subtraction outranks addition/);
});

test('wp13-g a mixed change is classified from the closed vocabulary with both sides listed', () => {
  const declared = GRAMMAR.properties.profiles.items.enum;
  assert.ok(declared.length >= 2, 'the grammar declares too few profiles to build a mixed change');
  const base = {id: 'org.example.zone', profiles: [declared[0], declared[1], declared[2]]};
  const mixed = classifyEvolution(base, {id: 'org.example.zone', profiles: [declared[0], declared[3]]});
  assert.equal(mixed.result, 'CLASSIFIED');
  assert.deepEqual(mixed.removed, [declared[1], declared[2]], 'the removed side is incomplete');
  assert.deepEqual(mixed.added, [declared[3]], 'the added side is incomplete');
  assert.equal(mixed.change, 'profile_removed', 'subtraction does not outrank addition as the clause states');
  assert.ok(CHANGE_VOCABULARY.includes(mixed.change));
  assert.deepEqual(mixed.vocabulary, [...CHANGE_VOCABULARY]);
  assert.equal(classifyEvolution(base, base).change, 'profile_unchanged');
  assert.equal(classifyEvolution(base, {id: 'org.example.zone', profiles: [...declared.slice(0, 4)]}).change, 'profile_added');
  assert.equal(mixed.compatibility, 'NOT_REPORTED', 'an evolution was reported as a compatibility verdict');
  assert.equal(mixed.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(mixed.qualification, 'NOT_RUN');
  assert.throws(() => canonicalKey([declared[0], declared[0]]), /duplicate/);
  assert.throws(() => canonicalKey(['NotAProfile']), /undeclared profile/);
});

test('wp13-g the change labels stay labelled as Studio names for the release slots', () => {
  /* Independent check: the labels must not appear anywhere in the vendored release bytes. If one
     ever does, the carrier flag has to flip, or Studio is mislabelling upstream tokens as its own. */
  const walkVendored = (dir, acc = []) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walkVendored(path, acc);
      else acc.push(path);
    }
    return acc;
  };
  const allVendorText = walkVendored(VENDOR)
    .filter((path) => !path.endsWith('.png') && !path.endsWith('.glb'))
    .map((path) => readFileSync(path, 'utf8')).join('\n');
  const labels = ['profile_removed', 'profile_added', 'profile_unchanged'];
  const presentInVendor = labels.filter((label) => allVendorText.includes(label));
  assert.deepEqual(presentInVendor, [], 'the release names a change label the carrier reports as Studio-owned');
  assert.equal(CHANGE_VOCABULARY_ORIGIN.labels, 'STUDIO');
  assert.equal(CHANGE_VOCABULARY_ORIGIN.named_in_release_bytes, false);
  assert.deepEqual(CHANGE_VOCABULARY_ORIGIN.naming_paths, []);
  assert.equal(CHANGE_VOCABULARY_ORIGIN.clause, 'OAIF2-084');
  assert.match(CHANGE_VOCABULARY_ORIGIN.rule, /not stated by the release/);
  assert.deepEqual([...CHANGE_VOCABULARY], labels, 'the Studio vocabulary is no longer the three slots it names');
});

test('wp13-g different identities are refused as evolution, never classified', () => {
  const declared = GRAMMAR.properties.profiles.items.enum;
  const before = {id: 'org.example.first', profiles: [declared[0]]};
  const after = {id: 'org.example.second', profiles: [declared[0]]};
  const result = classifyEvolution(before, after);
  assert.equal(result.result, 'REFUSED');
  assert.equal(result.clause, 'OAIF2-084');
  assert.match(result.detail, /different interfaces/);
  assert.ok(!Object.hasOwn(result, 'change'), 'a refused pair still reported a change class');
  /* An undeclared profile on either side is refused too, and never counted as a change. */
  const unknown = classifyEvolution(before, {id: 'org.example.first', profiles: ['NotAProfile']});
  assert.equal(unknown.result, 'REFUSED');
  assert.match(unknown.detail, /undeclared profile/);
});
