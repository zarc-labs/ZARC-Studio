/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// One OAIF authority, pinned on the surviving surfaces.
//
// This control was carried out of tests/e03-oaif-consumer.test.mjs (lines 566-660), which was
// retired together with the OAIF 2.0.0-era consumption island it was bolted onto. Deleting that
// suite must not have deleted the claim, so the equality is re-asserted here over the surfaces that
// remain: the single home core/oaif-revision.mjs, the live pin set (docs/oaif-6.0.0-release-pin.json
// plus the vendored examples/oaif-6.0.0/index.json it describes), the generated carrier
// studio/oaif5-authority.mjs, the SDK mirror of the home (sdk/core/oaif-revision.mjs and the digest
// sdk/sdk-manifest.json pins for it), the Edition 6 payloads embedded inline in the candidate workbench,
// and the era records that are deliberately NOT the live pin.
//
// Widened 2026-12-28 for the Edition 6 re-key, in the same commit that moved the pin: `sdk` joined the
// no-literal sweep and the mirror's verbatim-identity plus manifest-digest checks moved here, so this one
// gate owns the "one authority" claim end to end instead of leaving the mirror outside the sweep it is
// exempted for. The embedded-payload leg was added because the re-key proved the estate could hold a
// second copy of a contract byte that no pin listed, and no existing gate could see it.
//
// What was dropped in the carry, measured: the four assertions that imported core/oaif2-pin.mjs,
// studio/oaif-consumer.mjs and services/oaif-deep-consumer.mjs to pin their aliases of the live
// constant. Those modules are gone; nothing else stated them. Every other assertion in the source
// test is carried unchanged, including the two directions that make the check worth having — an
// extra live-pin document drifting, or an era record being re-pointed at the live revision, both fail here.
//
// Honesty boundary: this is a consistency check over identifiers Studio already publishes. It
// authorizes nothing, admits no normative status for any revision, and records no reviewer,
// approver, acceptance or conformance result.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

const readJson = relative => JSON.parse(readFileSync(new URL('../' + relative, import.meta.url), 'utf8'));

test('the OAIF revision has one home and it matches the pin records', async () => {
 const {PINNED_OAIF_REVISION, PINNED_OAIF_TREE, OAIF_UPSTREAM_REPOSITORY, OAIF_RELEASE} = await import('../core/oaif-revision.mjs');
 assert.match(PINNED_OAIF_REVISION, /^[0-9a-f]{40}$/, 'the pinned revision must be a full commit object id');
 assert.match(PINNED_OAIF_TREE, /^[0-9a-f]{40}$/, 'the pinned revision must name its own tree object id');
 assert.equal(OAIF_UPSTREAM_REPOSITORY, 'zarc-labs/OAIF');
 assert.equal(OAIF_RELEASE, '6.0.0');
 // The live pin set, measured on the tracked tree: the release pin and the vendored release index
 // are the only two records that state the live revision, and they must agree with the home and
 // with each other on commit, tree, release and the file set they cover.
 const releasePin = readJson('docs/oaif-6.0.0-release-pin.json');
 const vendoredIndex = readJson('examples/oaif-6.0.0/index.json');
 assert.equal(releasePin.schema, 'zarc-studio.oaif600-release-pin/1');
 assert.equal(releasePin.origin_repository, OAIF_UPSTREAM_REPOSITORY);
 assert.equal(releasePin.commit, PINNED_OAIF_REVISION, 'the release pin restates a different revision than the single home');
 assert.equal(releasePin.tree, PINNED_OAIF_TREE, 'the release pin restates a different tree than the single home');
 assert.equal(releasePin.release_version, OAIF_RELEASE, 'the release pin names a different release than the single home');
 assert.equal(vendoredIndex.revision, releasePin.commit, 'the vendored release index and the release pin disagree about the revision');
 assert.equal(vendoredIndex.tree, releasePin.tree, 'the vendored release index and the release pin disagree about the tree');
 assert.equal(vendoredIndex.file_count, releasePin.file_count, 'the vendored release index and the release pin cover different file counts');
 assert.deepEqual(vendoredIndex.files.map(row => row.path).sort(), releasePin.files.map(row => row.path).sort(),
  'the vendored release index and the release pin name different files');
 // The generated authority payload states the same identity as embedded data. It is exempted from
 // the no-literal sweep below — its header forbids hand-editing and tests/oaif5-conformance.test.mjs
 // recomputes every byte of it — and it is checked for agreement here rather than waved through.
 const authoritySource = readFileSync(new URL('../studio/oaif5-authority.mjs', import.meta.url), 'utf8');
 assert.ok(authoritySource.includes('// Generated from the vendored OAIF release bytes by tools/oaif5-authority.mjs.'),
  'the exemption only holds while studio/oaif5-authority.mjs stays a generated mirror');
 assert.ok(authoritySource.includes('"commit": "' + PINNED_OAIF_REVISION + '"'), 'the generated authority payload embeds a different commit than the single home');
 assert.ok(authoritySource.includes('"tree": "' + PINNED_OAIF_TREE + '"'), 'the generated authority payload embeds a different tree than the single home');
 // The era records, measured: four tracked documents still describe retired editions and each is
 // pinned to the identity its own bytes were vendored from. They are deliberately NOT the live
 // pin; asserting both halves keeps a silent re-point (which would give the 43 vendored 2.0.0
 // files a false provenance) from reading as a passing single-home check.
 // The retired candidate identity is READ from its tracked authority record rather than restated
 // here as a hand-copied literal: a second copy of a revision in a live path is exactly what the
 // single-home rule below refuses, and it is what the stale-reference register would have to
 // adjudicate. The shape and the cross-record equalities are still pinned.
 const candidatePin = readJson('docs/oaif-2.0.0-candidate-pin.json');
 assert.match(candidatePin.commit, /^[0-9a-f]{40}$/, 'the Studio candidate pin does not state a full commit object id');
 const CANDIDATE_200_COMMIT = candidatePin.commit;
 const consumerPin = readJson('docs/oaif-2-0-0-consumer-pin.json');
 assert.equal(consumerPin.referenced_revision, CANDIDATE_200_COMMIT, 'the derived consumer pin no longer names the 2.0.0 candidate it derives from');
 assert.equal(consumerPin.upstream_repository, OAIF_UPSTREAM_REPOSITORY);
 assert.equal(candidatePin.candidate_version, '2.0.0', 'the Studio candidate pin no longer describes the 2.0.0 candidate the era records derive from');
 const candidateReference = readJson('docs/oaif-2.0.0-candidate-reference.json');
 assert.equal(candidateReference.candidate_commit, CANDIDATE_200_COMMIT,
  'the candidate reference no longer names the frozen candidate the era pin records gate');
 assert.equal(readJson('examples/oaif-2.0.0/index.json').revision, CANDIDATE_200_COMMIT,
  'the vendored 2.0.0 index and the 2.0.0 candidate pin disagree about their own provenance');
 // The historical 0.1.0 review pin is retained byte-identically as a record; its identity is
 // re-derived from the candidate reference rather than restated here, so this suite does not add
 // a new retired-revision literal for the stale-reference register to have to swallow.
 const reviewPin = readJson('docs/oaif-review-pin.json');
 const retiredPin = candidateReference.retired_candidate_layout.retired_pin;
 assert.equal(reviewPin.candidate_commit, retiredPin.candidate_commit,
  'docs/oaif-review-pin.json no longer names the retired 0.1.0 candidate the candidate reference records');
 assert.equal(reviewPin.candidate_version, retiredPin.candidate_version);
 assert.equal(reviewPin.status, 'REVIEW_ONLY');
 assert.notEqual(reviewPin.candidate_commit, CANDIDATE_200_COMMIT, 'the 0.1.0 review pin and the 2.0.0 candidate pin converged');
 assert.notEqual(candidatePin.commit, PINNED_OAIF_REVISION, 'an era pin record now restates the live revision: the 2.0.0 vendored bytes would be misattributed to the live release');
 assert.notEqual(consumerPin.referenced_revision, PINNED_OAIF_REVISION, 'the era consumer pin now restates the live revision');
 assert.notEqual(reviewPin.candidate_commit, PINNED_OAIF_REVISION, 'the historical review pin now restates the live revision');
 // The SDK mirror holds a SECOND COPY of the home file. It is swept below like every other live path, and
 // it is exempt only while the copy is provably verbatim — which is what this block measures. A mirrored
 // revision is otherwise indistinguishable from a stale second authority, and the manifest that pins its
 // digest is otherwise indistinguishable from a pin describing bytes that no longer exist. Both halves are
 // checked: mirror bytes against home bytes, and the manifest's recorded SHA-256 against the digest of the
 // file on disk. Deleting the mirror or turning it into a re-export is not available here: tools/de-sdk-
 // package.mjs mirrors tracked paths into sdk/ verbatim so every import resolves inside the published
 // package, and checkSdk reports a missing mirror row as "missing from the rebuild". The legal way to move
 // this copy is to regenerate it — `node tools/de-sdk-package.mjs` — which is what `node
 // tools/de-generate-all.mjs` runs, and which stamps `generated_by_commit` with the parent HEAD.
 const homeSource = readFileSync(new URL('../core/oaif-revision.mjs', import.meta.url), 'utf8');
 assert.ok(homeSource.includes(PINNED_OAIF_REVISION), 'the single home no longer states the pinned revision, so the sweep below has nothing to exempt and the claim itself moved');
 assert.ok(homeSource.includes(PINNED_OAIF_TREE), 'the single home no longer states the pinned tree');
 const mirrorSource = readFileSync(new URL('../sdk/core/oaif-revision.mjs', import.meta.url), 'utf8');
 assert.equal(mirrorSource, homeSource, 'sdk/core/oaif-revision.mjs is not a verbatim mirror of core/oaif-revision.mjs: regenerate the mirror with node tools/de-sdk-package.mjs instead of editing either copy');
 assert.ok(mirrorSource.includes(PINNED_OAIF_REVISION), 'the SDK mirror does not state the pinned revision it is exempted for');
 const sdkManifest = readJson('sdk/sdk-manifest.json');
 const manifestRow = (sdkManifest.fileDigests ?? []).find(row => row.path === 'core/oaif-revision.mjs');
 assert.ok(manifestRow, 'sdk/sdk-manifest.json records no fileDigests row for core/oaif-revision.mjs');
 assert.equal(manifestRow.sha256, createHash('sha256').update(mirrorSource, 'utf8').digest('hex'),
  'the SDK manifest digest for core/oaif-revision.mjs does not match the mirrored bytes on disk');
 const roots = ['core', 'services', 'studio', 'lab', 'tools', 'runtime', 'cli', 'desktop', 'diagnostics', 'contracts', 'ui', 'requirements', 'sdk'];
 const literal = new RegExp(`[=:,(\\[]\\s*['"\`]${PINNED_OAIF_REVISION}['"\`]`);
 const offenders = [];
 for (const root of roots) {
  for (const entry of readdirSync(new URL(`../${root}/`, import.meta.url), {recursive:true})) {
   const rel = `${root}/${String(entry)}`.split('\\').join('/');
   if (!rel.endsWith('.mjs') || rel === 'core/oaif-revision.mjs') continue;
   // The only other tracked module stating the literal is the generated authority payload, whose
   // embedded commit and tree were asserted equal to the home above; naming it here keeps the
   // exemption a single exact path instead of a pattern.
   if (rel === 'studio/oaif5-authority.mjs') continue;
   // The SDK copy of the home is exempted by exact path too, and only because the block above proved it is
   // byte-identical to the home and that the manifest digest still describes it. An exemption that has to be
   // earned by a measurement is the difference between one authority with a mirror and two authorities.
   if (rel === 'sdk/core/oaif-revision.mjs') continue;
   if (literal.test(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'))) offenders.push(rel);
  }
 }
 assert.deepEqual(offenders, [], 'OAIF revision written out in a code position instead of imported: ' + offenders.join(', '));
});

/* The retired surfaces are named here as measured absence, not as a comment. The island this lane
   removed was reachable only from its own suites plus two tooling legs; if any of it comes back as
   a tracked module, or a surviving module starts importing it, the reachability probe and this
   assertion both say so. */
test('the retired 2.0.0 consumption island stays off the tracked tree', () => {
 const retired = [
  'core/oaif2-canonical.mjs', 'core/oaif2-pin.mjs', 'core/oaif2-validate.mjs', 'core/oaif2-yaml-subset.mjs',
  'core/oaif200-canonical.mjs', 'core/oaif200-model.mjs', 'core/oaif200-pins.mjs', 'core/oaif200-validate.mjs',
  'services/oaif-deep-consumer.mjs', 'studio/oaif-consumer.mjs',
  'tools/oaif-200-rule.mjs', 'tools/oaif-200-format-tokens.mjs', 'tools/oaif-consume.mjs',
  'tools/oaif-consumer-source.mjs', 'tools/oaif-model-map.mjs', 'tools/oaif200-pin.mjs', 'tools/xrepo-sdk-bindings.mjs',
 ];
 const tracked = new Set(execFileSync('git', ['ls-files'], {encoding:'utf8'}).split('\n').filter(Boolean));
 for (const path of retired) assert.equal(tracked.has(path), false, path + ' is tracked again: the retired consumption island was deleted for its owner-directed reasons, and re-adding it without re-adjudicating the pin identity recreates the second authority the single-home control above exists to refuse');
 // A retired surface may still be NAMED by a dated record, but no live module may import one. The
 // census is over the covered roots, and it is the positive control for the probe: a pattern that
 // could not match would report zero forever.
 const live = ['core', 'services', 'studio', 'lab', 'tools'];
 const importers = [];
 for (const root of live) {
  for (const entry of readdirSync(new URL(`../${root}/`, import.meta.url), {recursive:true})) {
   const rel = `${root}/${String(entry)}`.split('\\').join('/');
   if (!rel.endsWith('.mjs')) continue;
   const source = readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
   if (retired.some(path => new RegExp(`from\\s*['"][^'"]*${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).test(source))) importers.push(rel);
  }
 }
 assert.deepEqual(importers, [], 'a live module imports a retired 2.0.0 surface: ' + importers.join(', '));
 // The two tooling legs that were the island's only non-test reach kept their OAIF leg and moved it
 // onto the vendored carrier; neither may resolve a sibling checkout at run time.
 for (const path of ['tools/demo-c-live.mjs', 'tools/demo-environment.mjs']) {
  const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  assert.ok(!/from\s*['"][^'"]*oaif-consumer-source\.mjs['"]/.test(source), path + ' imports the retired sibling reader again');
  assert.ok(!/\.\.\/\.\.\/OAIF/.test(source), path + ' names a sibling OAIF checkout: a moving dependency must not be resolved at runtime');
 }
});

/* The completeness leg the estate did not have when the re-key landed, and the reason it could land
   half-done. The workbench embeds Edition 6 contract bytes inline (`OAIF6_INPUTS`), and the vendored pin
   record (`docs/oaif-6.0.0-release-pin.json`, generated by tools/oaif5-pin.mjs from git plumbing) listed 78
   files with `edition6/bundle.schema.json` and `edition6/LANGUAGE.md` absent from it entirely. Nothing
   compared the two surfaces, so both embedded copies kept naming the SUPERSEDED blobs (`ef62403bd…`,
   `dbec9c917…`) after the pin moved, and the workbench's own blob check passed because it was verifying an
   embed against a literal copied from the same stale place. This leg closes that loop over four surfaces at
   once — the embedded bytes, the blob id the workbench declares, the pin row, and the vendored file the pin
   describes — and it fails if any one of them is no longer the same file. Expected values come from the pin
   record, never from the surface under test, so re-deriving the assertion from a drifted embed cannot make
   it pass. */
test('every Edition 6 payload the workbench ships is pinned and every copy of it agrees', () => {
 const labSource = readFileSync(new URL('../studio/oaif5-zonal-lab.mjs', import.meta.url), 'utf8');
 const tableStart = labSource.indexOf('const OAIF6_INPUTS = {');
 assert.ok(tableStart >= 0, 'the workbench embedded-payload table is gone; this leg would then certify an empty set');
 const table = labSource.slice(tableStart, labSource.indexOf('\n};', tableStart));
 const releasePin = readJson('docs/oaif-6.0.0-release-pin.json');
 const rows = new Map(releasePin.files.map(row => [row.originPath, row]));
 const embedded = [...table.matchAll(/^\s*"([^"]+)": \{blob: "([0-9a-f]{40})", source: \[/gm)]
  .map(([, originPath, blob]) => ({originPath, blob}));
 assert.ok(embedded.length >= 5, 'the parse found ' + embedded.length + ' embedded payloads; a table this small cannot be right');
 const blobId = bytes => createHash('sha1')
  .update(Buffer.concat([Buffer.from('blob ' + bytes.length + String.fromCharCode(0), 'utf8'), bytes])).digest('hex');
 for (const entry of embedded) {
  const head = table.indexOf('"' + entry.originPath + '": {blob:');
  const body = table.slice(table.indexOf('source: [', head) + 'source: ['.length, table.indexOf('].join(', head));
  let bytes;
  try { bytes = Buffer.from(JSON.parse('[' + body + ']').join(''), 'utf8'); }
  catch { throw Error('cannot read the embedded payload for ' + entry.originPath + ': the embed is not a JSON-string line array'); }
  assert.equal(blobId(bytes), entry.blob, entry.originPath
   + ': the bytes the workbench embeds do not hash to the blob id the workbench declares — a stale or edited inline copy');
  const row = rows.get(entry.originPath);
  assert.ok(row, entry.originPath + ' is shipped inside studio/oaif5-zonal-lab.mjs but is not a row in '
   + 'docs/oaif-6.0.0-release-pin.json: the pin set is incomplete, which is exactly how an embedded copy went stale unnoticed');
  assert.equal(row.gitBlob, entry.blob, entry.originPath + ': the release pin and the workbench name different blobs for one shipped file');
  assert.equal(row.bytes, bytes.length, entry.originPath + ': the release pin byte count is not the length of the embedded bytes');
  const onDisk = Buffer.from(readFileSync(new URL('../examples/oaif-6.0.0/' + entry.originPath, import.meta.url)));
  assert.equal(Buffer.compare(onDisk, bytes), 0, entry.originPath + ': the vendored file and the embedded copy are different bytes');
  assert.equal(blobId(onDisk), row.gitBlob, entry.originPath + ': the vendored bytes on disk are not the pinned blob');
 }
 // The pin holds one more Edition 6 path than the workbench embeds: `edition6/provenance.json`, carried to the
 // browser by studio/oaif5-authority.mjs rather than by this table. Naming that difference keeps a future
 // "incomplete pin" from hiding behind a set that merely differs.
 const pinEdition = [...rows.keys()].filter(path => path.startsWith('edition6/')).sort();
 assert.deepEqual(pinEdition, [...embedded.map(row => row.originPath), 'edition6/provenance.json'].sort(),
  'the edition6 paths the workbench ships plus the control records are no longer the edition6 paths the pin lists');
});
