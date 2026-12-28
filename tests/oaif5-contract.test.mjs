/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* What the OAIF 6.0.0 admission module really does, measured against the bytes it carries. No fixture
   is authored here: the declaration, both grammars and the refusal wording all come from the
   digest-pinned carrier in studio/oaif5-authority.mjs. Every refusal below is paired with the same
   document accepted unmutated, so a predicate that stopped reporting could not pass this suite. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {openOaifContract, Oaif5Refusal, OAIF_FORMAT, ADMISSION_SCOPE} from '../studio/oaif5-contract.mjs';
import {OAIF_AUTHORITY, OAIF_CARRIER_PINS, CARRIER_REFUSALS, payload} from '../studio/oaif5-authority.mjs';
import {inspectPinnedInput, contractView} from '../studio/oaif-review-panel.mjs';
import {runOaif5Command, usage} from '../tools/oaif5-consume.mjs';

const declaration = () => JSON.parse(payload('source:examples/temperature.json'));
const sourceOf = (doc) => new TextEncoder().encode(JSON.stringify(doc));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
/* One mutation at a time, so a reported class always has one cause. */
const mutate = (change) => { const doc = declaration(); change(doc); return sourceOf(doc); };

/* Asserts the whole refusal shape: an Oaif5Refusal, this class, this position, this stage. */
async function refuses(source, {type, field, includes = null, pin}, label) {
  await assert.rejects(openOaifContract(source, pin === undefined ? {} : {sourceSha256: pin}),
    (error) => {
      assert.ok(error instanceof Oaif5Refusal, label + ': expected an Oaif5Refusal, got ' + error.name);
      assert.equal(error.type, type, label + ': refusal class');
      assert.equal(error.field, field, label + ': refusal field');
      assert.equal(error.stage, 'declaration-admission', label + ': refusal stage');
      if (includes !== null) assert.ok(error.message.includes(includes), label + ': message omits ' + includes);
      return true;
    }, label + ': the mutation was admitted');
}

/* The control every refusal table leans on: the unmutated release declaration still opens. */
async function accepted(label) {
  const info = (await openOaifContract(sourceOf(declaration()))).inspect();
  assert.equal(info.status, 'ACCEPTED', label + ': the unmutated control no longer admits');
  return info;
}

test('the release\'s own declaration is admitted from the carried bytes against its true digest', async () => {
  const source = sourceOf(declaration());
  const contract = await openOaifContract(source, {sourceSha256: digest(source)});
  const info = contract.inspect();
  assert.equal(info.status, 'ACCEPTED');
  assert.equal(info.scope, ADMISSION_SCOPE);
  assert.equal(OAIF_FORMAT, OAIF_AUTHORITY.interface_format,
    'the admitted dialect comes from the carrier, not from a constant in the module');
  assert.equal(info.format, 'oaif/3.0.0');
  assert.equal(info.release, '6.0.0');
  assert.equal(info.oaif_commit, OAIF_AUTHORITY.commit);
  assert.equal(info.identity, 'org.example.cabin_temperature');
  assert.equal(info.revision, '1.0.0');
  assert.equal(info.source_sha256, digest(source));
  assert.equal(info.source_pin_verified, true);
  /* The grammar is named by the carrier row it was read from, so a swap of bytes is visible here. */
  assert.equal(info.grammar_origin_path, OAIF_CARRIER_PINS['schema:interface.schema.json'].originPath);
  assert.equal(info.grammar_sha256, OAIF_CARRIER_PINS['schema:interface.schema.json'].sha256);
  /* The declaration digest covers the canonical bytes, not the selection, and the canonical form is
     key-sorted, space-free and newline-free. */
  const canonical = contract.canonical();
  assert.equal(info.declaration_sha256, digest(sourceOf(JSON.parse(canonical))));
  assert.equal(canonical, JSON.stringify(JSON.parse(canonical)), 'the canonical form carries insignificant space');
  assert.ok(!canonical.endsWith('\n'), 'the canonical form ends with a newline');
  assert.deepEqual(Object.keys(info.interactions), ['temperature']);
  /* Control: the same bytes without a pin are admitted and report the absence. */
  const unpinned = (await openOaifContract(source)).inspect();
  assert.equal(unpinned.source_pin_verified, false);
  assert.equal(unpinned.declaration_sha256, info.declaration_sha256);
});

test('admission states the pin\'s refusals instead of implying clearance', async () => {
  const pinFile = JSON.parse(readFileSync(new URL('../docs/oaif-6.0.0-release-pin.json', import.meta.url), 'utf8'));
  const info = await accepted('the refusal set');
  /* The carrier's words are the governance record's words, field for field, and the pin is the
     revision the carrier was built from. A regex over the JSON would read NOT_AUTHORIZED as a claim. */
  assert.equal(pinFile.commit, OAIF_AUTHORITY.commit);
  assert.deepEqual(info.refusals, CARRIER_REFUSALS);
  assert.equal(info.refusals.consumer_cutover, pinFile.consumer_cutover);
  assert.equal(info.refusals.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(info.refusals.normative_admission, false);
  assert.equal(info.refusals.release_authorization, 'NOT_GRANTED');
  assert.equal(info.refusals.rights_clearance, 'NOT_RECORDED');
  assert.equal(info.refusals.independent_review, 'NOT_RUN');
  assert.equal(info.refusals.qualification, 'NOT_RUN');
  assert.equal(info.consumer_cutover, CARRIER_REFUSALS.consumer_cutover);
  assert.equal(info.qualification, CARRIER_REFUSALS.qualification);
  /* Reviewer and review date stay unrecorded: carrying released bytes is not a human review. */
  assert.equal(pinFile.reviewer, 'NOT_RECORDED');
  assert.equal(pinFile.review_date, 'NOT_RECORDED');
  assert.ok(!Object.hasOwn(info.refusals, 'reviewer') || info.refusals.reviewer === 'NOT_RECORDED');
});

test('the module restates no revision, format or ceiling of its own', () => {
  const text = readFileSync(new URL('../studio/oaif5-contract.mjs', import.meta.url), 'utf8');
  /* The value grammar's own dialect token, the declaration dialect, the release version, the pinned
     commit and the read ceiling all arrive through OAIF_AUTHORITY. Any one of them written here would
     be a second authority that can drift from the carrier in silence. */
  for (const forbidden of [OAIF_AUTHORITY.commit, OAIF_AUTHORITY.interface_format,
    JSON.parse(payload('schema:value.schema.json')).properties.format.const,
    OAIF_AUTHORITY.release, String(OAIF_AUTHORITY.limits.maxSourceBytes)]) {
    assert.ok(!text.includes(forbidden), 'the admission module hard-codes ' + forbidden);
  }
  assert.ok(!text.includes('oaif/4.0.0') && !text.includes('oaif/2.0.0'),
    'the admission module names a historical dialect it is supposed to refuse from the pin');
  /* The rule is stated once and read from the carrier at the positions that need it. */
  for (const of of ['OAIF_AUTHORITY.limits', 'OAIF_AUTHORITY.member_kinds', 'OAIF_AUTHORITY.member_access',
    'OAIF_AUTHORITY.member_availability', 'OAIF_AUTHORITY.profiles', 'OAIF_AUTHORITY.interface_format']) {
    assert.ok(text.includes(of), 'the admission module never reads ' + of);
  }
});

test('every other document the release ships is refused by name, never read as an interface', async () => {
  /* Measured against the carrier at OAIF_AUTHORITY.commit: `git ls-tree -r --name-only <carrier> --
     examples/` yields 20 paths, one of which is examples/README.md, so 19 payloads are scannable and the
     pin block carries every one of them (`source:` pins = 19). The previous floor of 20 counted the
     README, which is prose and never presented to the parser, so no carrier can satisfy it. */
  const carried = Object.keys(OAIF_CARRIER_PINS).filter((name) => name.startsWith('source:examples/'));
  assert.equal(carried.length, 19, 'the carrier ships ' + carried.length + ' example payloads to scan');
  const admitted = [], refused = [];
  for (const name of carried) {
    try {
      await openOaifContract(new TextEncoder().encode(payload(name)));
      admitted.push(name);
    } catch (error) {
      refused.push(name + '=' + error.type);
    }
  }
  assert.deepEqual(admitted, ['source:examples/temperature.json'],
    'the set of carried interface declarations the release admits is: ' + admitted.join(', '));
  assert.ok(new Set(refused.map((row) => row.split('=')[1])).size >= 2,
    'every non-declaration refused for one reason, so the sweep proves nothing: ' + refused.join(' '));
  /* The release's own binding and composition documents are other dialects of the same revision. The
     module reports the format it found instead of downgrading, converting or skipping them. */
  for (const [name, format] of [['source:examples/temperature.binding.json', 'oaif.binding/4.0.0'],
    ['source:examples/compositions/mixed_system.json', 'oaif.composition/4.0.0']]) {
    await refuses(new TextEncoder().encode(payload(name)),
      {type: 'UNSUPPORTED_FORMAT', field: 'format', includes: format, pin: undefined}, name);
  }
  await accepted('the shipped-example sweep');
});

test('historical dialects are refused, never converted or downgraded', async () => {
  for (const format of ['oaif/1.0.0', 'oaif/2.0.0', 'oaif/3.0.0-compat', 'oaif/4.0.0', 'oaif/6.0.0', '2.0.0', '5.0.0']) {
    await refuses(mutate((doc) => { doc.format = format; }),
      {type: 'UNSUPPORTED_FORMAT', field: 'format', includes: format, pin: undefined}, 'format ' + format);
  }
  await refuses(mutate((doc) => { delete doc.format; }),
    {type: 'MISSING_REQUIRED_FIELD', field: 'format', includes: OAIF_FORMAT, pin: undefined}, 'format absent');
  await accepted('the historical-dialect table');
});

test('the carried grammar decides structure, and each failure earns its own class', async () => {
  /* Measured against the carried grammar bytes. A class names the rule that bound the position, so the
     engineer is told which field to fix; none of these shapes is hand-written in Studio. */
  const cases = [
    ['an undeclared field', (doc) => { doc.not_in_grammar = 1; }, 'UNKNOWN_FIELD', 'not_in_grammar'],
    ['a missing required field', (doc) => { delete doc.id; }, 'MISSING_REQUIRED_FIELD', 'id'],
    ['a kind the release does not declare', (doc) => { doc.members.temperature.kind = 'signal'; },
      'UNKNOWN_MEMBER_KIND', 'members.temperature.kind'],
    ['an access the release does not declare', (doc) => { doc.members.temperature.access = 'writeonly'; },
      'UNKNOWN_MEMBER_ACCESS', 'members.temperature.access'],
    ['an availability the release does not declare', (doc) => { doc.members.temperature.availability = 'sometimes'; },
      'UNKNOWN_MEMBER_AVAILABILITY', 'members.temperature.availability'],
    ['a unit that is not a unit code', (doc) => { doc.members.temperature.unit = 'degrees celsius'; },
      'INVALID_MEMBER_SHAPE', 'members.temperature'],
    ['a range with three endpoints', (doc) => { doc.members.temperature.range = ['-40', '85', '99']; },
      'INVALID_MEMBER_SHAPE', 'members.temperature'],
    ['a member name outside the identifier syntax', (doc) => {
      doc.members['Temp-1'] = doc.members.temperature; delete doc.members.temperature;
    }, 'INVALID_IDENTIFIER', 'members.Temp-1'],
    ['no members at all', (doc) => { doc.members = {}; }, 'OUT_OF_DECLARED_BOUNDS', 'members'],
    ['members of the wrong JSON type', (doc) => { doc.members = []; }, 'WRONG_JSON_TYPE', 'members'],
    ['a profile outside the released vocabulary', (doc) => { doc.profiles = ['not-a-profile']; },
      'UNKNOWN_PROFILE', 'profiles[0]'],
  ];
  const classes = [];
  for (const [label, change, type, field] of cases) {
    await refuses(mutate(change), {type, field, pin: undefined}, label);
    await accepted(label);
    classes.push(type);
  }
  assert.ok(new Set(classes).size >= 8,
    'the table exercises ' + new Set(classes).size + ' distinct classes, so it is not discriminating');
  /* A known kind with an unknown shape is not an unknown kind: the vocabulary gate refused that case
     under its own token, and the two positions ask the engineer for different fixes. */
  assert.ok(classes.includes('UNKNOWN_MEMBER_KIND') && classes.includes('INVALID_MEMBER_SHAPE'),
    'the kind refusal and the shape refusal must stay separable: ' + classes.join(' '));
});

test('every source-level refusal fires on bytes before any declaration is read', async () => {
  const source = sourceOf(declaration());
  const json = '{"format":"oaif/3.0.0","format":"oaif/3.0.0"}';
  await refuses(new TextEncoder().encode('{'), {type: 'SOURCE_NOT_JSON', field: 'source', pin: undefined}, 'not JSON');
  await refuses(new Uint8Array(0), {type: 'SOURCE_EMPTY', field: 'source', pin: undefined}, 'an empty selection');
  await refuses(new Uint8Array([0xef, 0xbb, 0xbf, ...source]),
    {type: 'SOURCE_BOM', field: 'source', pin: undefined}, 'a BOM-prefixed selection');
  await refuses(new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]),
    {type: 'SOURCE_NOT_UTF8', field: 'source', pin: undefined}, 'bytes that are not UTF-8');
  await refuses(new TextEncoder().encode(json), {type: 'DUPLICATE_MEMBER', field: 'source', pin: undefined}, 'a duplicate key');
  await refuses(new Uint8Array(OAIF_AUTHORITY.limits.maxSourceBytes + 1),
    {type: 'SOURCE_OVERSIZE', field: 'source', includes: String(OAIF_AUTHORITY.limits.maxSourceBytes), pin: undefined},
    'one byte past the declared read ceiling');
  await assert.rejects(openOaifContract('a string, not bytes'),
    (error) => error instanceof Oaif5Refusal && error.type === 'SOURCE_NOT_BYTES' && error.field === 'source',
    'a selection that is not bytes');
  await refuses(source, {type: 'SOURCE_DIGEST_MISMATCH', field: 'source_sha256', includes: 'digest mismatch',
    pin: 'f'.repeat(64)}, 'a pin that describes other bytes');
  await refuses(source, {type: 'SOURCE_PIN_UNUSABLE', field: 'source_sha256', pin: '0x' + 'a'.repeat(62) + 'Z'},
    'a pin that is not lowercase hex');
  await accepted('the source-level table');
  assert.equal((await openOaifContract(source, {sourceSha256: digest(source)})).inspect().source_pin_verified, true);
});

test('a member is admitted as a declaration and its value envelope is reported, not resolved', async () => {
  const contract = await openOaifContract(sourceOf(declaration()));
  const row = contract.admit('temperature');
  assert.equal(row.status, 'ADMITTED_DECLARATION_MEMBER');
  assert.equal(row.member, 'temperature');
  assert.equal(row.kind, 'property');
  /* This declaration states no availability, so the module reports the absence instead of inventing a
     default that would read like the release had made one. */
  assert.equal(row.availability, 'UNDECLARED');
  assert.deepEqual(row.roles, {type: 'float32'});
  assert.deepEqual(row.declared, declaration().members.temperature);
  /* The envelope dialect is the carried value grammar's own const, and it is deliberately not the
     declaration dialect: two record families, one module, no conflation. */
  const valueGrammar = JSON.parse(payload('schema:value.schema.json'));
  assert.equal(row.value_envelope.format, valueGrammar.properties.format.const);
  assert.notEqual(row.value_envelope.format, OAIF_FORMAT);
  assert.equal(row.value_envelope.grammar_sha256, OAIF_CARRIER_PINS['schema:value.schema.json'].sha256);
  assert.equal(row.value_envelope.type_resolution, 'NOT_PERFORMED_IN_STUDIO');
  /* `admit` is a synchronous read, so the refusal surfaces as a throw rather than a rejection;
     `assert.rejects` hands a synchronous throw back to the caller instead of grading it, which made
     this assertion never run its predicate at all. Same type, same field, same refusal. */
  assert.throws(() => contract.admit('no-such-member'),
    (error) => error instanceof Oaif5Refusal && error.type === 'UNKNOWN_MEMBER'
      && error.field === 'members.no-such-member', 'a member the declaration does not state');
  /* Admission reads; it never mutates what the next call sees. */
  assert.deepEqual(contract.admit('temperature').declared, row.declared);
});

test('the panel routes a declaration to the release pin and never to the review path', async () => {
  const source = sourceOf(declaration());
  const model = await inspectPinnedInput(source, digest(source));
  assert.equal(model.kind, 'NORMATIVE_CONTRACT');
  assert.equal(model.identity, 'org.example.cabin_temperature');
  assert.equal(model.source_pin_verified, true);
  assert.deepEqual(model.refusals, CARRIER_REFUSALS);
  const view = contractView(model);
  assert.deepEqual(view.headers, ['Interaction', 'Kind', 'Availability', 'Typed roles']);
  assert.deepEqual(view.rows, [['temperature', 'property', 'UNDECLARED', 'type: float32']]);
  assert.equal(contractView(model, 'zzz').count, 0);
  assert.equal(contractView(model, 'float').count, 1);
  /* A historical dialect reaching the panel is refused by name. Falling through to the review-record
     path is the silent-misroute failure the era purge exists to close, so the message must not be the
     review parser's. */
  const legacy = mutate((doc) => { doc.format = 'oaif/2.0.0'; });
  await assert.rejects(inspectPinnedInput(legacy, digest(legacy)),
    (error) => error instanceof TypeError && error.message.includes('oaif/2.0.0')
      && !error.message.includes('Invalid local JSON record'), 'a legacy declaration in the panel');
  /* The other record family stays on its own path, unchanged by the cutover. */
  const target = {repository: 'zarc-labs/OAIF', commit: '0741c52b534628dc2db5bd291031c0db177e5a1f',
    profile_blob: '31c43f17740bd1fe5c2b1bedcf580ba5083a9de5',
    validator_blob: 'bd4e41633d0ebbc69a82f61557f7cbc68bb2d7eb',
    contract: 'draft.oaif.resource-measurement/1', revision: '1.0.0'};
  const record = {schema: 'zarc.oaif-observation-review/1', scope: 'READ_ONLY_REVIEW',
    authority: 'zarc-labs/ZARC', normative_admission: false, acceptance: 'NOT RUN', target, provenance: {},
    records: [{contract: target.contract, revision: target.revision, measurement: 'stack',
      scope: 'supplied-samples', origin: 'supplied', quantity: 'memory-peak', unit: 'B',
      clock_domain: 'local', epoch: 'boot', interval_start: 0, interval_end: 10, status: 'available', value: 0}],
    source_summary: {}};
  const review = await inspectPinnedInput(sourceOf(record), digest(sourceOf(record)));
  assert.notEqual(review.kind, 'NORMATIVE_CONTRACT');
  assert.equal(review.rows.length, 1);
});

test('the local command admits, prints canonical bytes and refuses without inventing a provider', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'oaif5-consume-'));
  const file = join(dir, 'temperature.json');
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(declaration(), null, 1));
    writeFileSync(file, JSON.stringify(declaration(), null, 1));
    const out = [], err = [];
    const sink = {out: (line) => out.push(line), err: (line) => err.push(line)};
    assert.equal(await runOaif5Command(['inspect', file, '--source-sha256', digest(bytes)], sink), 0);
    const inspected = JSON.parse(out.at(-1));
    assert.equal(inspected.status, 'ACCEPTED');
    assert.equal(inspected.source_pin_verified, true);
    assert.deepEqual(inspected.refusals, CARRIER_REFUSALS);
    assert.equal(await runOaif5Command(['canonical', file], sink), 0);
    /* The command prints the canonical form: the same declaration, keys by code point, and none of the
       space the file was written with. */
    const printed = out.at(-1);
    assert.deepEqual(JSON.parse(printed), declaration(), 'canonical changed the declaration it read');
    assert.deepEqual(Object.keys(JSON.parse(printed)), ['description', 'format', 'id', 'members', 'version'],
      'the canonical top-level keys are not ordered by code point');
    assert.equal(printed, JSON.stringify(JSON.parse(printed)),
      'the canonical form carries space a re-serialize would drop');
    assert.ok(!printed.endsWith('\n'), 'the canonical form ends with a newline');
    assert.equal(await runOaif5Command(['admit', file, 'temperature'], sink), 0);
    assert.equal(JSON.parse(out.at(-1)).status, 'ADMITTED_DECLARATION_MEMBER');
    /* Each refusal exits nonzero and names the position, with no stack and no silent fallback. */
    assert.equal(await runOaif5Command(['inspect', file, '--source-sha256', '0'.repeat(64)], sink), 2);
    assert.equal(JSON.parse(err.at(-1)).status, 'REFUSED');
    assert.equal(JSON.parse(err.at(-1)).type, 'SOURCE_DIGEST_MISMATCH');
    assert.equal(await runOaif5Command(['admit', file, 'nope'], sink), 2);
    assert.equal(JSON.parse(err.at(-1)).type, 'UNKNOWN_MEMBER');
    assert.equal(await runOaif5Command(['select', file], sink), 2);
    assert.ok(err.at(-1).includes('usage:'), 'an unknown mode must print the usage line');
    assert.ok(err.at(-1).includes(usage.slice(7)), 'the usage line printed is not the exported one');
    assert.equal(await runOaif5Command(['inspect', join(dir, 'absent.json')], sink), 2);
    assert.equal(JSON.parse(err.at(-1)).status, 'REFUSED');
    assert.equal(await runOaif5Command(['inspect'], sink), 2);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
