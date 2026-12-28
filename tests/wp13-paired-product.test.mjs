/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs */
// WP13 paired matrix, product legs: scenario (b) a Studio-authored edit, (h) binding fidelity,
// (i) composition pins and declared dependencies, (j) synthetic session replay, (k) interrupted
// migration / repeat import, (l) disconnected operation.
//
// WHERE THE EXPECTATIONS COME FROM. Three kinds, and no fourth:
//   * pinned upstream bytes — the conformance vectors (OAIF-CAN-018/-019/-020 carry the release's own
//     canonical text and SHA-256 for the shipped value, binding and composition documents) and the
//     contract pins the release writes inside examples/compositions/mixed_system.json;
//   * fixed-point properties, which need no expected value at all;
//   * Studio's own recorded statuses, imported from the carrier so a pass cannot silently upgrade.
// Nothing here asks Studio what it produced and records that as the target.
//
// SYNTHETIC CONTENT IS LABELLED. The review-record replay built below is authored for this suite; the
// label rides in the record's own `provenance` field. It is not measured data and proves no product
// behaviour — only that Studio's replay of a valid record preserves the declared sequence and time basis.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, rmSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {resolve, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonicalBytes, digestCanonicalHex, encodeCanonical, readOaifSource, sha256Hex} from '../core/oaif-canonical.mjs';
import {OAIF_AUTHORITY, corpus, payloadBytes} from '../studio/oaif5-authority.mjs';
import {scoreCorpus} from '../studio/oaif5-conformance.mjs';
import {inspectPinnedInput, reviewView, contractView} from '../studio/oaif-review-panel.mjs';
import {openOaifContract, Oaif5Refusal} from '../studio/oaif5-contract.mjs';
import {classifyEvolution} from '../studio/oaif5-zonal.mjs';
import {previewProjectMigration, applyProjectMigration} from '../tools/project-migration.mjs';
import {createProject, serializeProject} from '../lab/project.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = join(ROOT, 'examples/oaif-5.0.0');
const readVendor = (relative) => readFileSync(join(VENDOR, relative));
const readVendorText = (relative) => readFileSync(join(VENDOR, relative), 'utf8');
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const textOf = (bytes) => new TextDecoder().decode(bytes);
const vectors = corpus().vectors;
const vectorById = (id) => {
  const row = vectors.find((entry) => entry.vector === id);
  assert.ok(row, 'the pinned corpus no longer carries ' + id);
  return row;
};

/* ------------------------------------------------------------------ (b) authored edit */

test('wp13-b a studio-authored edit changes only the intended semantics and keeps the rest stable', async () => {
  const doc = JSON.parse(readVendorText('examples/temperature.json'));
  const edited = structuredClone(doc);
  edited.members.humidity = {kind: 'property', type: 'float32', access: 'read'};
  const before = await openOaifContract(new TextEncoder().encode(JSON.stringify(doc)));
  const after = await openOaifContract(new TextEncoder().encode(JSON.stringify(edited)));
  const infoBefore = before.inspect();
  const infoAfter = after.inspect();
  /* Intended change: the digest moved, and it moved because the member set moved. */
  assert.notEqual(infoAfter.declaration_sha256, infoBefore.declaration_sha256, 'an added member changed no digest');
  assert.deepEqual(sorted(Object.keys(after.inspect().interactions)), ['humidity', 'temperature']);
  /* Stable unrelated content: every pre-existing member's canonical form is byte-identical. */
  const memberText = (contract, name) => encodeCanonical({[name]: JSON.parse(contract.canonical()).members[name]});
  assert.equal(memberText(after, 'temperature'), memberText(before, 'temperature'),
    'an unrelated member changed its canonical form');
  assert.deepEqual(infoAfter.interactions.temperature, infoBefore.interactions.temperature,
    'the projection of an untouched member changed');
  /* Provenance the engineer is owed: identity, revision, grammar and release ride along, unchanged. */
  for (const field of ['identity', 'revision', 'format', 'release', 'oaif_commit', 'grammar_origin_path',
    'grammar_sha256', 'scope', 'consumer_cutover', 'qualification']) {
    assert.equal(infoAfter[field], infoBefore[field], field + ' changed under a local edit');
  }
  assert.equal(infoAfter.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(infoAfter.qualification, 'NOT_RUN');
  assert.notEqual(infoAfter.source_sha256, infoBefore.source_sha256);
  /* A changed identity is not an evolution of the same declaration. */
  const movedIdentity = structuredClone(doc);
  movedIdentity.id = 'org.example.other_cabin_temperature';
  const evolution = classifyEvolution(
    {id: infoBefore.identity, profiles: []}, {id: (await openOaifContract(
      new TextEncoder().encode(JSON.stringify(movedIdentity)))).inspect().identity, profiles: []});
  assert.equal(evolution.result, 'REFUSED', 'a different identity was classified as an evolution');
});

function sorted(list) {
  return [...list].sort();
}

test('wp13-b a refused edit names the rule that bound it, taken from the carried grammar', async () => {
  const doc = JSON.parse(readVendorText('examples/temperature.json'));
  doc.members['Temp-1'] = {kind: 'property', type: 'float32', access: 'read'};
  const pattern = JSON.parse(readVendorText('schemas/interface.schema.json')).$defs.name.pattern;
  await assert.rejects(openOaifContract(new TextEncoder().encode(JSON.stringify(doc))), (error) => {
    assert.ok(error instanceof Oaif5Refusal, 'expected an Oaif5Refusal');
    assert.equal(error.type, 'INVALID_IDENTIFIER', 'refusal class');
    assert.equal(error.field, 'members.Temp-1', 'refusal position');
    assert.equal(error.stage, 'declaration-admission', 'refusal stage');
    assert.ok(error.message.includes(pattern), 'the diagnostic omits the syntax the grammar declares: ' + error.message);
    return true;
  }, 'an illegal member name was admitted');
  /* No partial state survives a refusal: the document is not mutated and the next import is clean. */
  assert.equal(doc.members['Temp-1'].type, 'float32', 'the caller document was rewritten by a refusal');
  const clean = await openOaifContract(new TextEncoder().encode(readVendorText('examples/temperature.json')));
  assert.equal(clean.inspect().status, 'ACCEPTED');
});

/* ------------------------------------------------------------------ (h) binding fidelity */

test('wp13-h the released binding document canonicalises to the pinned bytes and re-exports unchanged', async () => {
  const vector = vectorById('OAIF-CAN-019');
  assert.equal(vector.input.path, 'examples/temperature.binding.json');
  const bytes = payloadBytes('source:' + vector.input.path);
  assert.equal(sha(bytes), vector.input.source_sha256, 'the binding source drifted from its pinned digest');
  const value = readOaifSource(new Uint8Array(bytes), vector.reader);
  const text = textOf(canonicalBytes(value));
  assert.equal(text, vector.expected.canonical_text, 'the binding canonical text differs from the pinned vector');
  assert.equal(await digestCanonicalHex(value), vector.expected.sha256, 'the binding digest differs from the pinned vector');
  /* Unchanged re-export of a record family Studio does not interpret. */
  assert.equal(textOf(canonicalBytes(readOaifTextSafely(text))), text, 'a binding re-export changed bytes');
  assert.equal(await digestCanonicalHex(readOaifTextSafely(text)), vector.expected.sha256);
});

function readOaifTextSafely(text) {
  return readOaifSource(new TextEncoder().encode(text), 'strict-json');
}

test('wp13-h Studio refuses the binding dialect by name and states its own limitation', async () => {
  const binding = JSON.parse(readVendorText('examples/temperature.binding.json'));
  const formatToken = binding.format;
  assert.match(formatToken, /^oaif\.binding\//, 'the released binding carries an unexpected dialect token');
  await assert.rejects(openOaifContract(new TextEncoder().encode(JSON.stringify(binding))), (error) => {
    assert.equal(error.type, 'UNSUPPORTED_FORMAT', 'refusal class');
    assert.equal(error.field, 'format', 'refusal position');
    assert.ok(error.message.includes(formatToken), 'the refusal does not name the dialect it found');
    return true;
  }, 'a binding document was admitted as a declaration');
  /* The limitation is machine-readable, not prose the reader has to trust. */
  const row = (await openOaifContract(new TextEncoder().encode(readVendorText('examples/temperature.json'))))
    .admit('temperature');
  assert.equal(row.value_envelope.type_resolution, 'NOT_PERFORMED_IN_STUDIO');
  assert.match(row.value_envelope.note, /no range or size rule/);
  assert.ok(!Object.hasOwn(row, 'binding') && !Object.hasOwn(row, 'resolved_binding'),
    'the member projection started reporting a binding it never resolved');
});

test('wp13-h contradictory derived facts refuse the same way from either direction', async () => {
  const bindingBytes = new TextEncoder().encode(readVendorText('examples/temperature.binding.json'));
  const declarationBytes = new TextEncoder().encode(readVendorText('examples/temperature.json'));
  const bindingDigest = sha(bindingBytes);
  const declarationDigest = sha(declarationBytes);
  /* Each document admitted against the other document's pin is a contradiction, and both refuse. */
  for (const [bytes, wrongPin, label] of [[bindingBytes, declarationDigest, 'binding under a declaration pin'],
    [declarationBytes, bindingDigest, 'declaration under a binding pin']]) {
    await assert.rejects(openOaifContract(bytes, {sourceSha256: wrongPin}), (error) => {
      assert.equal(error.type, 'SOURCE_DIGEST_MISMATCH', label + ': refusal class');
      assert.equal(error.field, 'source_sha256', label + ': refusal position');
      assert.ok(error.message.includes('digest mismatch'), label + ': refusal reason');
      return true;
    }, label + ': the contradiction was accepted');
  }
  /* Consistent refusal: the same pair with its true pin admits/refuses on dialect, not on digest. */
  await assert.rejects(openOaifContract(bindingBytes, {sourceSha256: bindingDigest}),
    (error) => error.type === 'UNSUPPORTED_FORMAT', 'the correctly pinned binding refused with another class');
});

/* ------------------------------------------------------------------ (i) composition */

test('wp13-i the released composition pins every member contract digest the engine reproduces', async () => {
  const composition = JSON.parse(readVendorText('examples/compositions/mixed_system.json'));
  const vector = vectorById('OAIF-CAN-020');
  const bytes = payloadBytes('source:' + vector.input.path);
  assert.equal(vector.input.path, 'examples/compositions/mixed_system.json');
  assert.equal(sha(bytes), vector.input.source_sha256, 'the composition source drifted from its pinned digest');
  const doc = readOaifSource(new Uint8Array(bytes), 'strict-json');
  assert.equal(textOf(canonicalBytes(doc)), vector.expected.canonical_text, 'the composition canonical form drifted');
  assert.equal(await digestCanonicalHex(doc), vector.expected.sha256, 'the composition digest drifted');
  /* The upstream-published pins are the expectation; each named contract is read from its released file. */
  const sources = {'Speed': 'examples/embedded_speed.yaml', 'Perception': 'examples/ai_perception.yaml',
    'Fleet': 'examples/fleet_events.yaml', 'External': 'examples/external_observation.yaml'};
  const checked = [];
  for (const [slot, relative] of Object.entries(sources)) {
    const pin = composition.contracts[slot];
    assert.ok(pin, 'the composition declares no contract for slot ' + slot);
    const source = readVendor(relative);
    const value = readOaifSource(new Uint8Array(source), relative.endsWith('.yaml') ? 'restricted-yaml' : 'strict-json');
    assert.equal(value.id, pin.id, slot + ': the released example is not the contract the composition pins');
    assert.equal(await digestCanonicalHex(value), pin.sha256,
      slot + ': Studio canonicalises ' + relative + ' to a digest other than the pin the release publishes');
    checked.push(slot);
  }
  assert.equal(checked.length, 4, 'only ' + checked.length + ' composition pins were checked');
  /* Load-bearing control: one hex digit off a published pin must stop matching. */
  const tampered = composition.contracts.Speed.sha256.slice(0, -1)
    + (composition.contracts.Speed.sha256.endsWith('0') ? '1' : '0');
  assert.notEqual(tampered, composition.contracts.Speed.sha256);
  assert.notEqual(await digestCanonicalHex(readOaifSource(readVendor(sources.Speed), 'restricted-yaml')), tampered,
    'the pin check would have passed a poisoned pin, so it proves nothing');
});

test('wp13-i declared dependencies resolve inside the composition and an unresolved obligation is visible', async () => {
  const composition = JSON.parse(readVendorText('examples/compositions/mixed_system.json'));
  /* Observation over the pinned document, not a Studio resolver: Studio ships no composition admission,
     and this suite records that rather than implying one exists. */
  await assert.rejects(openOaifContract(new TextEncoder().encode(JSON.stringify(composition))),
    (error) => error.type === 'UNSUPPORTED_FORMAT' && error.message.includes(composition.format),
    'Studio claims a composition surface it does not have');
  const providedBy = (document) => new Set(Object.values(document.components)
    .flatMap((row) => row.provides ?? []));
  const unresolvedAgainst = (document, slots) => Object.entries(document.components).flatMap(([name, row]) =>
    (row.requires ?? []).filter((slot) => !slots.has(slot)).map((slot) => name + '→' + slot));
  const slots = new Map(Object.entries(composition.components)
    .flatMap(([name, row]) => (row.provides ?? []).map((slot) => [slot, name])));
  assert.deepEqual(unresolvedAgainst(composition, providedBy(composition)), [],
    'the released composition has an obligation nothing provides');
  const broken = structuredClone(composition);
  broken.components.Sensor.provides = [];
  const newlyUnresolved = unresolvedAgainst(broken, providedBy(broken));
  assert.deepEqual(newlyUnresolved, ['Compute→Speed'],
    'removing a provider made no obligation visible, so the check is vacuous: ' + newlyUnresolved.join(','));
  assert.ok(slots.get('Speed') === 'Sensor', 'the released provider for Speed is not Sensor');
  /* And the representation leg keeps every pin exactly: no obligation is quietly dropped on re-export. */
  const roundTrip = JSON.parse(textOf(canonicalBytes(readOaifSource(
    new TextEncoder().encode(textOf(canonicalBytes(composition))), 'strict-json'))));
  assert.deepEqual(roundTrip.contracts, composition.contracts, 'a contract pin changed on re-export');
  assert.deepEqual(roundTrip.components, composition.components, 'a declared dependency changed on re-export');
});

/* ------------------------------------------------------------------ (j) synthetic replay */

const SYNTHETIC_TARGET = {repository: 'zarc-labs/OAIF', commit: '0741c52b534628dc2db5bd291031c0db177e5a1f',
  profile_blob: '31c43f17740bd1fe5c2b1bedcf580ba5083a9de5',
  validator_blob: 'bd4e41633d0ebbc69a82f61557f7cbc68bb2d7eb',
  contract: 'draft.oaif.resource-measurement/1', revision: '1.0.0'};

function syntheticReplayRecord() {
  /* SYNTHETIC: three authored rows, no measurement was taken and no product ran. The labelled note
     lives in `provenance`; the record's own vocabulary (scope, origin, quantity, unit) is the one the
     review schema declares, so the fixture exercises the real admission path. */
  const rows = [0, 1, 2].map((index) => ({contract: SYNTHETIC_TARGET.contract, revision: SYNTHETIC_TARGET.revision,
    measurement: 'stack', scope: 'supplied-samples', origin: 'supplied', quantity: 'memory-peak',
    unit: 'B', clock_domain: index === 2 ? 'other' : 'local', epoch: 'boot',
    interval_start: index * 10, interval_end: index * 10 + 10, status: 'available', value: index + 1}));
  return {schema: 'zarc.oaif-observation-review/1', scope: 'READ_ONLY_REVIEW', authority: 'zarc-labs/ZARC',
    normative_admission: false, acceptance: 'NOT RUN', target: SYNTHETIC_TARGET,
    provenance: {note: 'SYNTHETIC wp13-j replay fixture; authored for this suite, nothing was measured'},
    records: rows, source_summary: {}};
}

test('wp13-j a synthetic session replay keeps its declared sequence and time basis', async () => {
  const record = syntheticReplayRecord();
  const bytes = new TextEncoder().encode(JSON.stringify(record));
  const once = await inspectPinnedInput(bytes, sha(bytes));
  const twice = await inspectPinnedInput(bytes, sha(bytes));
  assert.equal(once.kind, twice.kind, 'replaying the same record routed it differently');
  assert.equal(once.rows.length, 3, 'the replay lost rows: ' + once.rows.length);
  assert.deepEqual(once.rows.map((row) => row.interval_start), [0, 10, 20],
    'the declared sequence was reordered on replay');
  assert.deepEqual(twice.rows, once.rows, 'a replay of one record produced a different projection');
  /* The time basis is carried per row and never merged: two clock domains stay two groups. */
  assert.deepEqual([...new Set(once.rows.map((row) => row.clock_domain))].sort(), ['local', 'other']);
  assert.deepEqual(once.rows.map((row) => row.epoch), ['boot', 'boot', 'boot']);
  const view = reviewView(once);
  assert.equal(view.groups.length, 2, 'the view merged rows that declare different clock domains');
  assert.deepEqual(view.groups.map((group) => group.count).sort(), [1, 2]);
  assert.equal(once.acceptance, 'NOT RUN', 'a replay reported an acceptance');
  assert.equal(once.target_identity_epoch, 'OAIF_1_0_0_LEGACY_REVIEW_IDENTITY',
    'the replay stopped stating which review epoch the enforced identity belongs to');
  assert.equal(once.portable_clock_order, 'NOT ESTABLISHED', 'a replay claimed a portable clock order');
  assert.equal(once.oaif_2_0_0_authority.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(once.source_record_sha256, sha(bytes), 'the record digest the inspection reports is not the bytes it read');
  /* The representation leg over the same bytes is a fixed point on the pinned rules, and a canonical
     re-encode replays the SAME declared sequence even though it is different bytes under a different pin. */
  const canonical = textOf(canonicalBytes(JSON.parse(textOf(bytes))));
  assert.equal(canonical, textOf(canonicalBytes(JSON.parse(canonical))), 'the replay record is not a canonical fixed point');
  const reissued = new TextEncoder().encode(canonical);
  const again = await inspectPinnedInput(reissued, sha(reissued));
  assert.deepEqual(again.rows, once.rows, 'a canonical re-encode of one record replayed a different sequence');
  assert.notEqual(again.source_record_sha256, once.source_record_sha256,
    'the two byte forms hashed alike, so the pin proves nothing here');
});

test('wp13-j the pinned review-value document replays to the published canonical bytes', async () => {
  const vector = vectorById('OAIF-CAN-018');
  const bytes = payloadBytes('source:' + vector.input.path);
  assert.equal(sha(bytes), vector.input.source_sha256, vector.input.path + ' drifted from its pin');
  const value = readOaifSource(new Uint8Array(bytes), vector.reader);
  assert.equal(textOf(canonicalBytes(value)), vector.expected.canonical_text, 'the value document drifted');
  assert.equal(await digestCanonicalHex(value), vector.expected.sha256, 'the value document digest drifted');
});

/* ------------------------------------------------------------------ (k) migration and rollback */

test('wp13-k a refused repeat import restores nothing and changes nothing byte-for-byte', async () => {
  const original = new Uint8Array(readVendor('examples/temperature.json'));
  const kept = new Uint8Array(original);
  const first = await openOaifContract(original, {sourceSha256: sha(original)});
  const digestBefore = first.inspect().declaration_sha256;
  /* A refusal in the middle of the same buffer list leaves the buffer exactly as it was found. */
  await assert.rejects(openOaifContract(original, {sourceSha256: 'f'.repeat(64)}),
    (error) => error.type === 'SOURCE_DIGEST_MISMATCH');
  assert.deepEqual(original, kept, 'a refused import mutated the caller bytes');
  const again = await openOaifContract(original, {sourceSha256: sha(original)});
  assert.equal(again.inspect().declaration_sha256, digestBefore, 'a repeat import of the same bytes changed state');
  assert.equal(again.canonical(), first.canonical(), 'a repeat import produced different canonical bytes');
});

test('wp13-k an interrupted migration writes nothing, and a reopen rolls back byte-for-byte', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wp13-migration-'));
  try {
    const project = createProject({name: 'WP13 paired fixture', kind: 'EV', architecture: 'zonal'});
    const source = JSON.stringify(project);
    const out = join(dir, 'migrated.json');
    /* An unmigratable document refuses before any output exists. */
    assert.throws(() => applyProjectMigration('{', out, 1));
    assert.equal(existsSync(out), false, 'a refused migration left an output file behind');
    const result = applyProjectMigration(source, out, 1);
    assert.equal(result.verified, true);
    const written = readFileSync(out, 'utf8');
    assert.equal(sha(Buffer.from(written, 'utf8')), result.candidateSha256, 'the written file is not the previewed candidate');
    /* Re-running over an existing output refuses and leaves the original byte-for-byte intact. */
    assert.throws(() => applyProjectMigration(JSON.stringify({...project, name: 'second'}), out, 1),
      /refuse to overwrite/);
    assert.equal(readFileSync(out, 'utf8'), written, 'a refused re-apply changed the retained file');
    /* Reopening the retained artefact is a fixed point: it migrates to its own bytes. */
    const reopened = previewProjectMigration(written, 1);
    assert.equal(reopened.candidateSha256, sha(Buffer.from(written, 'utf8')),
      're-migrating the retained artefact changed it');
    assert.equal(serializeProject(reopened.configuration), written, 'a reopen lost or gained bytes');
    assert.equal(reopened.acceptance, 'NOT RUN');
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

/* ------------------------------------------------------------------ (l) disconnected */

const PAIRED_MODULES = ['core/oaif-canonical.mjs', 'core/oaif-yaml.mjs', 'core/canonical-order.mjs',
  'studio/oaif5-authority.mjs', 'studio/oaif5-contract.mjs', 'studio/oaif5-conformance.mjs',
  'studio/oaif5-zonal.mjs'];

/* Comments only: prose that merely MENTIONS a capability is not a reach, but string bodies stay intact so
   a reach hidden in a literal is still seen and an import specifier stays readable. Non-vacuous by the
   control asserted below. */
function stripComments(source) {
  let out = '', i = 0, quote = '';
  while (i < source.length) {
    const ch = source[i];
    if (quote) {
      if (ch === '\\') { out += ch + (source[i + 1] ?? ''); i += 2; continue; }
      if (ch === quote) { quote = ''; }
      out += ch; i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; out += ch; i += 1; continue; }
    if (ch === '/' && source[i + 1] === '/') { while (i < source.length && source[i] !== '\n') i += 1; continue; }
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) { out += source[i] === '\n' ? '\n' : ' '; i += 1; }
      i += 2;
      continue;
    }
    out += ch; i += 1;
  }
  return out;
}

test('wp13-l the paired modules reach no filesystem, network or node built-in', () => {
  const forbidden = ['node:', 'require(', 'fetch(', 'XMLHttpRequest', 'child_process', 'process.env', 'WebSocket', 'import('];
  /* Control: real code and a string literal must both still be read, and a comment must be ignored. */
  const probe = stripComments("// fetch(url)\nconst note = 'node:fs';\nimport('x');\n");
  assert.ok(probe.includes('fetch(') === false && probe.includes('node:fs') && probe.includes("import('x')"),
    'the comment-stripped scan no longer separates code from prose');
  const offenders = [];
  for (const relative of PAIRED_MODULES) {
    const code = stripComments(readFileSync(join(ROOT, relative), 'utf8'));
    assert.ok(code.includes('export'), relative + ' stripped to nothing, so the scan proved nothing');
    for (const token of forbidden) {
      if (code.includes(token)) offenders.push(relative + ' → ' + token);
    }
    for (const line of code.split('\n')) {
      const match = /^\s*import[^'"]*from\s+['"]([^'"]+)['"]/.exec(line);
      if (match && !match[1].startsWith('.') && !match[1].startsWith('node:')) {
        offenders.push(relative + ' → bare specifier ' + match[1]);
      }
    }
  }
  assert.deepEqual(offenders, [], 'a paired module can leave the disconnected path: ' + offenders.join(', '));
});

test('wp13-l the whole pinned corpus scores from carried bytes with no filesystem read', async () => {
  /* The carrier is the only source: the runner is handed a WebCrypto digest and nothing else. */
  const score = await scoreCorpus();
  assert.equal(score.failed, 0, 'failing vectors: ' + score.failing.join(', '));
  assert.equal(score.passed, score.counts.total);
  assert.equal(score.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(score.qualification, 'NOT_RUN');
  assert.equal(score.corpus_status, JSON.parse(readVendorText('conformance/manifest.json')).status);
});

test('wp13-l a missing digest provider refuses instead of inventing a pass', async () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    delete globalThis.crypto;
    await assert.rejects(() => sha256Hex(canonicalBytes({a: 1})), /no SHA-256 provider is available/);
  } finally {
    if (saved) Object.defineProperty(globalThis, 'crypto', saved);
  }
  /* With a provider present the same bytes hash, and twice in a row identically. */
  const bytes = canonicalBytes({a: 1});
  assert.equal(await sha256Hex(bytes), sha(bytes), 'WebCrypto and node:crypto disagree on the same bytes');
  assert.equal(await sha256Hex(bytes), await sha256Hex(bytes));
});

test('wp13-l the declaration projection the panel shows is the admitted one', async () => {
  const bytes = new TextEncoder().encode(readVendorText('examples/temperature.json'));
  const model = await inspectPinnedInput(bytes, sha(bytes));
  assert.equal(model.kind, 'NORMATIVE_CONTRACT');
  const view = contractView(model);
  assert.deepEqual(view.headers, ['Interaction', 'Kind', 'Availability', 'Typed roles']);
  assert.equal(view.rows.length, Object.keys(model.interactions).length);
  assert.equal(model.refusals.normative_admission, false, 'the panel started claiming normative admission');
});
