// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Governed-consumption gate for the vendored ZARC interface package.

   The package is a published contract owned by the ZARC repository. Studio keeps a byte-identical
   vendor copy under `contracts/zarc-interfaces/` because the application has no build step and no
   dependency beyond the pinned viewport engine, and it cannot reach the ZARC checkout from continuous
   verification. That only holds if drift is impossible to hide, so this file refuses a vendored byte
   that differs from its pin, a package whose file set differs from the coverage manifest, a manifest
   whose arithmetic or vocabulary does not add up, and a record type that was quietly hand-written in
   Studio instead of consumed.
*/
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {mkdtemp, cp, rm, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {loadContractPackage, gitBlob, INTEGRITY_PATH, VENDOR_ROOT, COVERAGE_PATH} from '../contracts/contract-package.mjs';
import {checkSchemaKeywords, validate, SchemaDefinitionError, SUPPORTED_KEYWORDS, DECLARED_EXTENSION_KEYWORDS} from '../contracts/schema-subset.mjs';
import * as contracts from '../core/contracts.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

const load = (transform) => loadContractPackage({
  readFile: async (rel) => (transform && transform[rel]) || read(rel),
  crypto: globalThis.crypto,
});

const integrity = () => JSON.parse(read(INTEGRITY_PATH));

/* Re-pin a tampered vendored file so the load reaches the manifest-consistency checks instead of
   stopping at the digest check. Both are gates: the first catches silent byte drift, the second
   catches a refreshed package that contradicts itself. */
async function rePin(changed) {
  /* A tampered vendored file has to be re-recorded both in the coverage manifest row and in
     contracts/integrity.json, otherwise the load stops at the first pin and the deeper consistency
     checks are never reached. Both layers are gated in their own test below. */
  const digested = {};
  for (const [rel, text] of Object.entries(changed)) {
    const bytes = new TextEncoder().encode(text);
    digested[rel] = {bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
      git_blob: await gitBlob(bytes, globalThis.crypto)};
  }
  const out = {...changed};
  const document = JSON.parse(COVERAGE_PATH in out ? out[COVERAGE_PATH] : read(COVERAGE_PATH));
  const bySource = Object.fromEntries(Object.entries(integrity().files).map(([key, pin]) => [key, pin.vendored_path]));
  let manifestChanged = COVERAGE_PATH in out;
  for (const row of document.published_files) {
    const hit = digested[bySource[row.path]];
    if (!hit || row.git_blob === null) continue;
    Object.assign(row, hit);
    manifestChanged = true;
  }
  if (manifestChanged) {
    out[COVERAGE_PATH] = JSON.stringify(document);
    digested[COVERAGE_PATH] = null;
    const bytes = new TextEncoder().encode(out[COVERAGE_PATH]);
    digested[COVERAGE_PATH] = {bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
      git_blob: await gitBlob(bytes, globalThis.crypto)};
  }
  const pins = integrity();
  for (const [rel, digest] of Object.entries(digested)) {
    const source = Object.keys(pins.files).find((key) => pins.files[key].vendored_path === rel);
    assert.ok(source, rel + ' is not pinned');
    pins.files[source] = {...pins.files[source], ...digest};
  }
  out[INTEGRITY_PATH] = JSON.stringify(pins);
  return out;
}
const loadRePinned = async (changed) => load(await rePin(changed));
const manifestText = (mutate) => {
  const document = JSON.parse(read(COVERAGE_PATH));
  mutate(document);
  return {[COVERAGE_PATH]: JSON.stringify(document)};
};
const registryText = (mutate) => {
  const document = JSON.parse(read(VENDOR_ROOT + '/local-engineering/registry.json'));
  mutate(document);
  return {[VENDOR_ROOT + '/local-engineering/registry.json']: JSON.stringify(document)};
};

test('the vendored interface package loads with every integrity pin verified', async () => {
  const pkg = await load();
  const pins = Object.keys(pkg.integrity.files);
  assert.equal(pins.length, 16, 'the published package includes the provider protocol, registry and manifest');
  assert.deepEqual(Object.keys(pkg.digests).sort(), pins.sort());
  for (const [source, pin] of Object.entries(pkg.integrity.files)) {
    assert.match(pin.git_blob, /^[0-9a-f]{40}$/, source);
    assert.match(pin.sha256, /^[0-9a-f]{64}$/, source);
    assert.equal(pkg.digests[source].git_blob, pin.git_blob, source);
    assert.equal(pkg.digests[source].sha256, pin.sha256, source);
  }
  assert.equal(pkg.coverage.package_commit, pkg.integrity.schema_source_commit);
  assert.match(pkg.integrity.source_commit,/^[a-f0-9]{40}$/);
  assert.deepEqual(pkg.consumedRecordTypes, ['synthetic.one-to-many-delivery']);
});

test('the coverage manifest is complete: one entry per file, one defined status each', async () => {
  const pkg = await load();
  const listed = pkg.coverage.published_files.map((row) => row.path);
  assert.equal(new Set(listed).size, listed.length);
  assert.deepEqual([...listed].sort(), Object.keys(pkg.integrity.files).sort());
  const statuses = {};
  for (const row of pkg.coverage.published_files) statuses[row.status] = (statuses[row.status] || 0) + 1;
  assert.deepEqual(statuses, {'not-shared': 12, 'authoritative-schema-consumed': 3, 'ad-hoc-pending': 1},
    '12 published record types are not handled by Studio, 3 package files are consumed');
  assert.equal(pkg.coverage.shared_record_types.ad_hoc_pending, 22);
  assert.equal(pkg.coverage.shared_record_types.total_identified, 23);
});

test('a drifted vendored schema is refused by its integrity pin', async () => {
  for (const [target, mutate, reason] of [
    ['local-engineering/workspace.schema.json', (t) => t.replace('"minLength": 1', '"minLength": 2'), /pinned SHA-256/],
    ['engineering-exchange/delivery.json', (t) => t.replace('"const": "C0"', '"const": "C1"'), /pinned SHA-256/],
    ['local-engineering/registry.json', (t) => t.replace('"1.0.0"', '"1.1.0"'), /pinned git blob|pinned SHA-256/],
  ]) {
    const rel = VENDOR_ROOT + '/' + target;
    await assert.rejects(load({[rel]: mutate(read(rel))}), reason, target);
  }
});

/* The leg above samples three files. A pin that is never exercised is a pin that may be decorative,
   so this loop tampers every recorded file exactly once and requires a refusal each time: it proves
   `loadContractPackage` recomputes all sixteen digests from the vendored bytes, not a chosen subset.
   Every mutation flips the final byte, so it is a distinct value rather than an idempotent replace. */
test('every recorded digest is recomputed from its own bytes, so no pin is decorative', async () => {
  const pins = Object.entries(integrity().files);
  assert.equal(pins.length, 16, 'the pin inventory this loop must cover changed; re-read the count it asserts');
  let refused = 0;
  for (const [source, pin] of pins) {
    const bytes = readFileSync(path.join(ROOT, pin.vendored_path));
    assert.ok(bytes.length > 1, source + ': too small for the byte-flip control to be meaningful');
    const mutated = Uint8Array.from(bytes, (byte, index) => (index === bytes.length - 1 ? byte ^ 0x01 : byte));
    assert.notEqual(Buffer.compare(Buffer.from(mutated), bytes), 0, source + ': the tamper changed nothing');
    await assert.rejects(load({[pin.vendored_path]: mutated}), /pinned SHA-256|pinned git blob/, source);
    refused++;
  }
  assert.equal(refused, pins.length, 'only ' + refused + ' of ' + pins.length + ' pins were exercised');
});

test('a changed coverage manifest is refused by its own pin', async () => {
  const tampered = read(COVERAGE_PATH).replace('"ad-hoc-pending"', '"ad-hoc-done"');
  await assert.rejects(load({[COVERAGE_PATH]: tampered}), /pinned/);
});

test('a package file the manifest does not enumerate is refused', async () => {
  await assert.rejects(loadRePinned(manifestText((m) => {
    m.published_files = m.published_files.filter((row) => row.path !==
      'interfaces/schemas/local-engineering/case.schema.json');
  })), /different package files/);
  await assert.rejects(loadRePinned(manifestText((m) => {
    m.published_files.push({...m.published_files[0], path: 'interfaces/schemas/local-engineering/ghost.json'});
  })), /different package files|lists a package path twice/);
});

/* The pins enumerated above prove the RECORDED set is internally consistent with the coverage
   manifest. They cannot prove that the bytes on disk are that set: `loadContractPackage` only reads
   the files `contracts/integrity.json` names, so a vendored file added, renamed or deleted on disk
   without a matching pin change is invisible to it, and two pins can even claim one path. That is the
   direction this leg closes, and the tamper control after it proves the guard goes red rather than
   being decoration. It reads only in-tree bytes: no sibling repository is consulted, so a clean clone
   runs it identically. */
const walkTree = (absolute, relative, collected) => {
  for (const entry of readdirSync(absolute, {withFileTypes: true})) {
    const rel = relative + entry.name;
    if (entry.isDirectory()) walkTree(path.join(absolute, entry.name), rel + '/', collected);
    else if (entry.isFile()) collected.push(rel);
  }
  return collected.sort();
};
const diskAgainstPins = (root) => {
  const pins = JSON.parse(readFileSync(path.join(root, INTEGRITY_PATH), 'utf8'));
  const recorded = Object.values(pins.files).map((pin) => pin.vendored_path);
  const present = walkTree(path.join(root, VENDOR_ROOT), VENDOR_ROOT + '/', []);
  return {recorded: [...recorded].sort(), present,
    missing: recorded.filter((p) => !present.includes(p)),
    extra: present.filter((p) => !recorded.includes(p)),
    duplicate_vendored_path: recorded.length !== new Set(recorded).size};
};

test('the vendored bytes on disk are exactly the pinned file set, in both directions', () => {
  const observed = diskAgainstPins(ROOT);
  // Positive control: the walk really enumerated files, so an empty `extra` below is not the
  // artifact of a silent traversal failure.
  assert.ok(observed.present.length >= 16, 'the vendor walk found only ' + observed.present.length + ' files');
  assert.ok(observed.present.includes(COVERAGE_PATH), 'the walk did not find the coverage manifest');
  assert.equal(new Set(observed.recorded).size, observed.recorded.length,
    'two integrity pins claim the same vendored path, so one file silently carries two digests');
  assert.deepEqual(observed.missing, [], 'pinned by integrity.json but absent from the vendor tree');
  assert.deepEqual(observed.extra, [], 'present in the vendor tree but pinned by nothing: unpinned bytes');
  assert.equal(observed.present.length, observed.recorded.length, 'the vendor tree and the pins differ in size');
});

test('the on-disk enumeration guard goes red: tamper control on a copy, committed bytes untouched', async () => {
  const staging = await mkdtemp(path.join(os.tmpdir(), 'contract-vendor-'));
  const copy = path.join(staging, 'studio');
  await cp(path.join(ROOT, 'contracts'), path.join(copy, 'contracts'), {recursive: true});
  const vendor = path.join(copy, VENDOR_ROOT);
  try {
    // The copy is green before any tamper, so a red below is the tamper and not the fixture.
    const baseline = diskAgainstPins(copy);
    assert.deepEqual(baseline.missing, []);
    assert.deepEqual(baseline.extra, []);

    // An unpinned file dropped into the vendor tree.
    const stray = path.join(vendor, 'local-engineering', 'unpinned.schema.json');
    await writeFile(stray, '{"$id":"zarc.unpinned/1.0.0"}\n', 'utf8');
    assert.deepEqual(diskAgainstPins(copy).extra, [VENDOR_ROOT + '/local-engineering/unpinned.schema.json'],
      'an unpinned vendored file must be named, not ignored');

    // A pinned file removed from disk.
    await rm(stray);
    const gone = VENDOR_ROOT + '/local-engineering/workspace.schema.json';
    await rm(path.join(copy, gone));
    assert.deepEqual(diskAgainstPins(copy).missing, [gone], 'a pinned file missing from disk must be named');

    // A rename: the old path is missing and the new one is unpinned, simultaneously.
    await cp(path.join(ROOT, VENDOR_ROOT, 'local-engineering', 'workspace.schema.json'), path.join(copy, gone));
    await rm(path.join(vendor, 'local-engineering', 'needs.schema.json'));
    const renamed = diskAgainstPins(copy);
    assert.deepEqual(renamed.missing, [VENDOR_ROOT + '/local-engineering/needs.schema.json']);
    await writeFile(path.join(vendor, 'local-engineering', 'needs.schema.json'), '{}', 'utf8');

    // Two pins claiming one path: the collision is refused even though every digest still matches.
    const collide = path.join(copy, INTEGRITY_PATH);
    const document = JSON.parse(readFileSync(collide, 'utf8'));
    const keys = Object.keys(document.files);
    document.files[keys[1]].vendored_path = document.files[keys[0]].vendored_path;
    await writeFile(collide, JSON.stringify(document), 'utf8');
    assert.equal(diskAgainstPins(copy).duplicate_vendored_path, true,
      'two pins on one vendored path silently reassign which bytes each digest covers');
  } finally {
    await rm(staging, {recursive: true, force: true});
  }
  // The tamper was confined to the copy: the committed contract bytes are untouched, which is the
  // condition `contracts/` being an owner-authorized re-vendor area imposes on this test.
  const untouched = diskAgainstPins(ROOT);
  assert.deepEqual(untouched.missing, [], 'the real vendor tree was disturbed by the tamper control');
  assert.deepEqual(untouched.extra, [], 'the real vendor tree was disturbed by the tamper control');
  const status = spawnSync('git', ['-C', ROOT, 'status', '--porcelain', '--', 'contracts'],
    {encoding: 'utf8', timeout: 60000, windowsHide: true});
  assert.equal((status.stdout ?? '').trim(), '', 'contracts/ must not be modified by this test: ' + status.stdout);
});

test('an undocumented status, a consumer-less claim and bad manifest arithmetic are refused', async () => {
  const cases = [
    [(m) => { m.published_files[0].status = 'consumed-ish'; }, /status consumed-ish is not defined/],
    [(m) => { m.published_files.find((r) => r.status === 'authoritative-schema-consumed').studio_consumers = []; },
      /claimed as consumed with no consumer/],
    [(m) => { m.published_files.find((r) => r.status === 'authoritative-schema-consumed').studio_consumers = ['lab/project.mjs']; },
      /outside the governed trees/],
    [(m) => { const row = m.published_files.find((r) => r.record_type === 'synthetic.one-to-many-delivery');
      row.status = 'not-shared'; row.studio_handles_record = false; }, /but 0 are recorded/],
    [(m) => { m.shared_record_types.total_identified = 99; }, /totals do not add up/],
    [(m) => { m.shared_record_types.entries[0].published_definition = 'interfaces/schemas/x.json'; }, /claims a published definition/],
    [(m) => { m.shared_record_types.entries[0].defect = 'IFC-DEF-999'; }, /names no defect/],
    [(m) => { m.shared_record_types.entries[0].studio_files = []; }, /ad-hoc entry names no consumer/],
    [(m) => { m.defects = m.defects.filter((d) => d.id !== m.shared_record_types.entries[0].defect); }, /names no defect/],
    [(m) => { m.studio_only_record_types[0].status = 'ad-hoc-pending'; }, /studio-only record type is not marked/],
    [(m) => { m.declared_extensions = []; }, /extension must be declared/],
    [(m) => { m.published_files.find((r) => r.record_type === 'schema-registry').kind = 'record-schema'; },
      /only allowed on the manifest itself|no recorded defect|registry membership disagrees/],
  ];
  for (const [mutate, reason] of cases) {
    await assert.rejects(loadRePinned(manifestText(mutate)), reason, JSON.stringify(reason));
  }
});

test('a schema whose $id, registry entry or pins disagree with the manifest is refused', async () => {
  await assert.rejects(loadRePinned(manifestText((m) => {
    m.published_files.find((entry) => entry.record_type === 'case').schema_id = 'zarc.case/2.0.0';
  })), /\$id disagrees/);

  await assert.rejects(loadRePinned(registryText((r) => { delete r.schemas.case; })),
    /registry membership disagrees/);
  await assert.rejects(loadRePinned(registryText((r) => { r.schemas.phantom =
    {current: '1.0.0', supported_major: [1], file: 'phantom.schema.json'}; })),
    /phantom.schema.json/, 'a registry entry without a pinned file cannot be loaded');
  await assert.rejects(loadRePinned(registryText((r) => { r.schemas.case.current = '1.1.0'; })),
    /\$id disagrees with the registry name/);
});

test('a pin that points outside the vendor directory or at another package is refused', async () => {
  const tampered = integrity();
  tampered.files['interfaces/schemas/local-engineering/needs.schema.json'].vendored_path = 'core/contracts.mjs';
  await assert.rejects(load({[INTEGRITY_PATH]: JSON.stringify(tampered)}), /escapes/);
  const other = integrity();
  other.package = 'zarc.other';
  await assert.rejects(load({[INTEGRITY_PATH]: JSON.stringify(other)}), /not for the ZARC interface package/);
  const stale = integrity();
  stale.schema_source_commit = '0'.repeat(40);
  await assert.rejects(load({[INTEGRITY_PATH]: JSON.stringify(stale)}), /recorded against/);
});

test('the published schemas resolve through the vendored registry with the platform refusals', async () => {
  const pkg = await load();
  assert.equal(pkg.resolve('zarc.workspace/1.0.0').schema.$id, 'zarc.workspace/1.0.0');
  assert.equal(pkg.resolve('zarc.case/1.0.0').status, 'not-shared');
  for (const [id, reason] of [
    ['zarc.phantom/1.0.0', /unknown schema/],
    ['zarc.workspace/2.0.0', /unsupported major version 2/],
    ['zarc.workspace/1.1.0', /not the supported version/],
    ['zarc.workspace', /invalid schema identifier/],
  ]) assert.throws(() => pkg.resolve(id), reason, id);
});

test('the shared dialect is the platform keyword subset plus the one declared extension', async () => {
  const pkg = await load();
  assert.deepEqual(DECLARED_EXTENSION_KEYWORDS, ['exclusiveMinimum', 'exclusiveMaximum']);
  const declared = pkg.coverage.declared_extensions.flatMap((entry) => entry.keywords);
  assert.deepEqual(declared, [...DECLARED_EXTENSION_KEYWORDS], 'the extension must be declared in the manifest');
  const allowed = new Set([...SUPPORTED_KEYWORDS, ...DECLARED_EXTENSION_KEYWORDS]);
  for (const [source, row] of Object.entries(pkg.rows)) {
    if (row.kind !== 'record-schema') continue;
    assert.doesNotThrow(() => checkSchemaKeywords(pkg.published[source]), source);
    const keywords = new Set();
    const walk = (node) => {
      if (!node || typeof node !== 'object' || Array.isArray(node)) return;
      for (const [key, child] of Object.entries(node)) {
        if (!allowed.has(key) && key !== 'properties') throw Error(source + ': foreign keyword ' + key);
        keywords.add(key);
        if (key === 'additionalProperties' || key === 'items') walk(child);
        else if (key === 'properties' || key === '$defs' || key === 'definitions') Object.values(child).forEach(walk);
        else if (key === 'oneOf' || key === 'anyOf' || key === 'allOf') child.forEach(walk);
      }
    };
    walk(pkg.published[source]);
    assert.ok(keywords.has('type') || keywords.has('const'), source + ': no schema keywords were read');
  }
  assert.throws(() => checkSchemaKeywords({type: 'object', minProperties: 1}), SchemaDefinitionError,
    'an undeclared keyword must be refused, not ignored');
});

/* Vendor-carrier exemption (2026-12-26). A Studio module may inline an upstream OAIF document
   byte-for-byte so the browser lane can import it without a build step — the same reason the
   interface package above is vendored instead of fetched. That upstream text cites ZARC record
   identifiers inside its own provenance block, which the ban below would otherwise report as a
   hand-written shape. The exemption is conditional, never nominal: the gate recomputes each embedded
   document's byte length and SHA-256 against the authority pins the carrier itself ships, and only
   the pinned payload leaves scope — the carrier's own code stays banned from naming an identifier or
   restating a key pattern. A carrier that edits one byte, mis-exports its payload, or names an
   identifier outside the payload fails. Nothing here touches a non-carrier file. */
const VENDOR_CARRIERS = [
  {file: 'studio/oaif4-authority.mjs', documents: [
    {pin: 'collection/dialect4/schema.json', exportName: 'schemaText'},
    {pin: 'collection/dialect4/syntax-classes.json', exportName: 'syntaxText'},
  ]},
];

/* Throw if any embedded document no longer matches the authority pin it claims to carry. */
function checkPinnedPayloads(carrierFile, docs, pins) {
  for (const doc of docs) {
    const row = pins[doc.pin];
    assert.ok(row, carrierFile + ': the authority ships no pin row for ' + doc.pin);
    const bytes = Buffer.from(doc.text, 'utf8');
    assert.equal(bytes.length, row.bytes, carrierFile + ': ' + doc.pin + ' byte count drifted from its authority pin');
    assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256,
      carrierFile + ': ' + doc.pin + ' digest drifted from its authority pin');
  }
}

/* The carrier source with each pinned payload's escaped form deleted, so a hit that survives here is
   Studio's own text rather than upstream's. Returns null when a payload is not embedded verbatim. */
function carrierResidue(fileText, docs) {
  let residue = fileText;
  for (const doc of docs) {
    const escaped = JSON.stringify(doc.text).slice(1, -1);
    if (!residue.includes(escaped)) return null;
    residue = residue.split(escaped).join('');
  }
  return residue;
}

async function vendorCarriers() {
  const out = new Map();
  for (const carrier of VENDOR_CARRIERS) {
    const mod = await import(new URL('../' + carrier.file, import.meta.url).href);
    checkPinnedPayloads(carrier.file, carrier.documents.map((d) => ({pin: d.pin, text: mod[d.exportName]})),
      JSON.parse(mod.authorityText).files);
    const residue = carrierResidue(read(carrier.file), carrier.documents.map((d) => ({text: mod[d.exportName]})));
    assert.notEqual(residue, null, carrier.file + ': a pinned payload is not embedded verbatim, so the exemption cannot be proven');
    out.set(carrier.file, residue);
  }
  return out;
}

test('record types declared not-shared have no hand-written duplicate in Studio sources', async () => {
  /* The manifest claims Studio handles none of these 12 record types. The claim is checkable rather
     than asserted: no Studio source outside the governed trees names the published schema identifier,
     and no Studio source restates one of the identity patterns the schema binds its keys to. If a
     hand-written shape for one of these records appears, this gate fails and points at the package.
     A digest-proven vendor carrier is read in two parts: upstream payload excused, Studio code not. */
  const pkg = await load();
  const vendor = await vendorCarriers();
  const trees = ['core', 'lab', 'services', 'studio', 'runtime', 'desktop', 'cli', 'collaboration', 'ui',
    'requirements', 'tools'];
  const sources = [];
  for (const tree of trees) {
    for (const name of readdirSync(path.join(ROOT, tree)).filter((file) => file.endsWith('.mjs'))) {
      sources.push([tree + '/' + name, readFileSync(path.join(ROOT, tree, name), 'utf8')]);
    }
  }
  assert.ok(sources.length > 100, 'the scan has to cover the Studio source trees, found ' + sources.length);
  /* A bare content hash is a shared convention, not an identity marker of any one record type. */
  const generic = new Set(['^[0-9a-f]{64}$', '^[a-f0-9]{64}$', '^[0-9]{4}-[0-9]{2}-[0-9]{2}$']);
  for (const [source, row] of Object.entries(pkg.rows)) {
    if (row.status !== 'not-shared' || row.kind !== 'record-schema') continue;
    const schema = pkg.published[source];
    const patterns = new Set();
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach(walk);
      if (typeof node.pattern === 'string' && !generic.has(node.pattern)) patterns.add(node.pattern);
      for (const child of Object.values(node)) walk(child);
    };
    walk(schema);
    /* Every published record type is addressed by a `zarc.<record>` identifier. A Studio source that
       names it is claiming to handle that record, so it has to go through the package. */
    const identity = row.schema_id.slice(0, row.schema_id.lastIndexOf('/'));
    for (const [file, text] of sources) {
      const watched = vendor.has(file) ? vendor.get(file) : text;
      assert.ok(!watched.includes(identity), source + ' is declared not-shared but ' + file +
        (vendor.has(file) ? ' names ' + identity + ' in its own code, outside the payload its pins prove'
          : ' names ' + identity + ' without consuming the contract package'));
      const hit = [...patterns].filter((pattern) => watched.includes(pattern));
      assert.deepEqual(hit, [], source + ' is declared not-shared but ' + file + ' restates ' + hit.join(', '));
    }
  }
  /* The converse half of the same claim: the one record type declared consumed really is present as a
     record Studio can load, not merely as a manifest entry. */
  const delivery = pkg.published['interfaces/schemas/engineering-exchange/delivery.json'];
  assert.equal(delivery.properties.schema.const, 'synthetic.one-to-many-delivery/1');
  assert.ok(sources.length > 0);
});

/* The exemption above is only safe if it is narrow, proven and load-bearing, so this test attacks it
   from all three sides instead of trusting the enumeration. */
test('the vendor-carrier exemption is proven, narrow and still needed', async () => {
  const pkg = await load();
  const notShared = Object.entries(pkg.rows)
    .filter(([, row]) => row.status === 'not-shared' && row.kind === 'record-schema')
    .map(([source, row]) => [source, row.schema_id.slice(0, row.schema_id.lastIndexOf('/'))]);
  assert.ok(notShared.length > 0, 'the manifest has to declare not-shared record schemas for this to mean anything');
  const carriers = await vendorCarriers();
  assert.equal(carriers.size, VENDOR_CARRIERS.length, 'every enumerated carrier must be provable');
  for (const carrier of VENDOR_CARRIERS) {
    const mod = await import(new URL('../' + carrier.file, import.meta.url).href);
    const pins = JSON.parse(mod.authorityText).files;
    const docs = carrier.documents.map((d) => ({pin: d.pin, text: mod[d.exportName]}));
    /* Control 1: one byte inside a payload has to break the proof, so the exemption cannot hold an
       edited copy of upstream. The digest limb is what fires when a byte keeps the length. */
    const edited = {pin: docs[0].pin, text: docs[0].text.replace(/\d/, (c) => (Number(c) + 1) % 10)};
    assert.throws(() => checkPinnedPayloads(carrier.file, [edited], pins), /drifted from its authority pin/,
      carrier.file + ': an edited payload still satisfied its pin');
    /* Control 2: a payload that is no longer embedded verbatim must lose the scope reduction rather
       than silently widening it. */
    assert.equal(carrierResidue(read(carrier.file), [docs[0], {pin: docs[1].pin, text: docs[1].text + ' '}]), null,
      carrier.file + ': a non-verbatim payload still produced a carrier scope');
    /* The exemption has to be load-bearing: if the pinned payloads stopped citing a not-shared
       identifier, the entry would be exempting nothing and belongs deleted, not kept. */
    const identities = notShared.map(([, identity]) => identity);
    const cited = docs.some((d) => identities.some((identity) => d.text.includes(identity)));
    assert.ok(cited, carrier.file + ': no not-shared identifier appears in its pinned payloads, so remove the exemption');
    const residue = carriers.get(carrier.file);
    assert.ok(!identities.some((identity) => residue.includes(identity)),
      carrier.file + ': names a not-shared identifier in its own code');
  }
});

test('the existing hand-written Studio assertions are still in force', async () => {
  /* This remediation replaces nothing. The ad-hoc assertions the audit pointed at cover record types
     that have no published definition, so removing them would have weakened verification. */
  for (const name of ['validateDocument', 'validateCommand', 'validateResource', 'validateDiagnostic',
    'validateOperation', 'validateGrant', 'validateSustainedHostUsage', 'validateGrantHostTiming',
    'validateProjectBuildProgress', 'validateNativeBatchHostUsage', 'validateReferenceHostFrame',
    'projectReferenceHostFrames', 'validateBoundedJson', 'assertSaveable']) {
    assert.equal(typeof contracts[name], 'function', name + ' must still be exported');
  }
  assert.throws(() => contracts.validateCommand({id: 'x', label: 'l'}), /missing the field/,
    'the retained assertion still refuses an incomplete command');
});

test('exclusive numeric bounds reject malformed definitions and enforce strict boundaries', () => {
  for (const key of DECLARED_EXTENSION_KEYWORDS) {
    for (const bound of [true, false, null, '0', [], {}, Infinity, NaN]) {
      assert.throws(() => validate({}, {properties: {x: {[key]: bound}}}), SchemaDefinitionError);
    }
  }
  const schema = {type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 2};
  for (const value of [0.001, 1, 1.999]) assert.deepEqual(validate(value, schema), []);
  for (const value of [-1, 0, 2, 3]) assert.ok(validate(value, schema).length);
  assert.deepEqual(validate('unconstrained', {exclusiveMinimum: 0}), []);
});

/* The review pin predates the OAIF 2.0.0 freeze and is self-referential: its
   `manifest_git_blob` is the blob of Studio's OWN docs/oaif-review-manifest.json, not an object
   in zarc-labs/OAIF. The assertions below therefore pin both sides by digest — the Studio-local
   copy and the true OAIF-side blob for the pinned path at the pinned commit — so substituting a
   locally edited manifest, or quietly re-pointing the pin at it, fails. Upstream-authority
   assertions for the 2.0.0 candidate itself live in tests/zarc-oaif-200-reference.test.mjs.
   Nothing here is a support, adoption or conformance claim: the candidate is
   FROZEN_REVIEW_CANDIDATE and consumer use is NOT_AUTHORIZED. */
const OAIF_UPSTREAM_CANDIDATE = {
 commit:'9040bd3f0000dbefe908f42ac562205a54b2f9c0',
 path:'candidates/0.1.0-candidate.1/manifest.json',
 git_blob:'1d8ac911d37173dacdb1122472ed6b91315c8fb4',
 sha256:'d6ca189acdc8b28615e3dac731b5984c4adddc9fde8bc0093f8f10315a34b663',
 bytes:1018,
};

test('the legacy review pin is proven self-referential against the OAIF-side candidate blob', async () => {
 const pinBytes = readFileSync(path.join(ROOT,'docs/oaif-review-pin.json'));
 const pin=JSON.parse(pinBytes.toString('utf8'));
 const manifestBytes=readFileSync(path.join(ROOT,'docs/oaif-review-manifest.json'));
 const candidate=JSON.parse(manifestBytes);
 assert.equal(pin.schema,'oaif.consumer-review-pin/1');
 assert.equal(pin.candidate_repository,'zarc-labs/OAIF');
 assert.match(pin.candidate_commit,/^[0-9a-f]{40}$/);
 assert.equal(pin.status,'REVIEW_ONLY');
 assert.equal(pin.normative_admission,false);
 assert.equal(candidate.version,pin.candidate_version);
 assert.equal(candidate.authority,pin.authority);
 assert.equal(pin.authority,'zarc-labs/ZARC');
 assert.equal(candidate.normative_admission,false);
 assert.equal(candidate.contracts.length,1);

 // The pin document is byte-stable: it is a historical record, not a live authority.
 assert.equal(await gitBlob(pinBytes,globalThis.crypto),'a6991f70bdc95cb5fff2e1727f617a7f593c0b2d');
 assert.equal(createHash('sha256').update(pinBytes).digest('hex'),'02e6bb82d36618d94f8b161e03f3f377264ea65ced6e688ab5f476e72af7abe1');
 assert.equal(pinBytes.length,564);
 assert.equal(pin.manifest_path,OAIF_UPSTREAM_CANDIDATE.path);
 assert.equal(pin.candidate_commit,OAIF_UPSTREAM_CANDIDATE.commit);
 assert.equal(pin.manifest_git_blob,'d55400c13be632b4713f985f02fae5a9f3c9a4c2');

 // Studio-side copy, pinned by its own digest so a locally edited substitute fails.
 assert.equal(await gitBlob(manifestBytes,globalThis.crypto),pin.manifest_git_blob);
 assert.equal(createHash('sha256').update(manifestBytes).digest('hex'),'e0079c15390e7eeebb066a574a6d3231976bac9f259ab0ce402c23645da24534');
 assert.equal(manifestBytes.length,1019);

 // The recorded value is Studio's own blob, NOT the OAIF-side object for that path/commit.
 assert.notEqual(pin.manifest_git_blob,OAIF_UPSTREAM_CANDIDATE.git_blob);
 assert.notEqual(createHash('sha256').update(manifestBytes).digest('hex'),OAIF_UPSTREAM_CANDIDATE.sha256);
 assert.notEqual(manifestBytes.length,OAIF_UPSTREAM_CANDIDATE.bytes);

 // The locally edited copy's contract row is a later ZARC delivery revision than upstream recorded.
 const contract=candidate.contracts[0];
 assert.equal(contract.id,'synthetic.one-to-many-delivery/1');
 assert.equal(contract.license,'MIT');
 assert.equal(contract.bytes,11498);
 assert.equal(contract.git_blob,'e6876a652e92ff645422fe2dd63818316463c881');
 assert.equal(contract.sha256,'90aa73d5ae06be718745ca746b3a97a5f8d4b1c7eeb4eb450090cea9494a7ccc');
 assert.equal(contract.source.commit,'0818501a8aa2f6d12a183753824b22545d8ae3c3');
 assert.equal(contract.consumer_reference.commit,'23a8cea1388480547703a6175e5f9b99bf705e89');
 // Upstream at the pinned commit recorded a different delivery revision entirely.
 assert.notEqual(contract.sha256,'0f47cbf0ce13b20e0a9a6721f38746ce540e613699d5f473776b01f33e4594fa');
 assert.notEqual(contract.git_blob,'d7fc54c0f0013a63def86912b30d84865991aadb');
 assert.notEqual(contract.source.commit,'2b24eb595767c30564c66170c4a2079c87a6d35b');

 // The vendored delivery schema is unchanged and remains the operative package authority.
 const local=(await load()).digests['interfaces/schemas/engineering-exchange/delivery.json'];
 assert.equal(contract.sha256,local.sha256);
 assert.equal(contract.git_blob,local.git_blob);
 assert.equal(contract.bytes,local.bytes);
});

test('published delivery product coverage is explicitly scoped and recorded evidence is not acceptance', async () => {
  const pkg = await load();
  const row = pkg.rows['interfaces/schemas/engineering-exchange/delivery.json'];
  assert.equal(row.studio_execution_scope, 'product');
  assert.equal(row.studio_product_entrypoint.scope, 'SYNTHETIC STRUCTURAL PREVIEW ONLY');
  assert.equal(row.studio_product_evidence.acceptance, 'NOT RUN');
  assert.equal(pkg.coverage.coverage_claim.published_schemas_confirmed_in_studio_product, 1);
  assert.equal(pkg.rows['interfaces/schemas/studio-bridge/provider-protocol.json'].status, 'ad-hoc-pending');
  assert.ok(pkg.published['interfaces/schemas/studio-bridge/provider-protocol.json']);
  for (const mutate of [
    m => {m.coverage_claim.published_schemas_confirmed_in_studio_product = 2},
    m => {m.published_files.find(r => r.record_type === 'synthetic.one-to-many-delivery').studio_product_evidence.acceptance = 'PASS'}
  ]) await assert.rejects(loadRePinned(manifestText(mutate)), /coverage counts|scoped product evidence/);
});
