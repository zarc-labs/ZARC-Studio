/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
 CANDIDATE_PIN_DOCUMENT,
 CANDIDATE_PIN_SCHEMA,
 CONSUMPTION_AREAS,
 PIN_RESOLUTION,
 PIN_STATE,
 UNRESOLVED_ARTIFACT_STATUS,
 createOaifConsumer,
 resolveArtifactPin,
 resolveCandidatePin,
} from '../studio/oaif-consumer.mjs';
import {
 DEFAULT_ROOT_SPECIFIER,
 ROOT_ENVIRONMENT_VARIABLE,
 consumeSiblingOaif,
 createSiblingReader,
 inspectOaifRoot,
 resolveOaifRoot,
} from '../tools/oaif-consumer-source.mjs';

const REPOSITORY_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const PLAN_ARTIFACTS = CONSUMPTION_AREAS.flatMap(area => area.artifacts).length;
const temporary = [];
const initOaif = root => {
 mkdirSync(root, { recursive: true });
 const git = args => execFileSync('git', ['-C', root, ...args], { stdio: 'ignore' });
 git(['init']);
 git(['-c', 'user.name=OAIF Test', '-c', 'user.email=oaif-test@example.invalid', 'commit', '--allow-empty', '-m', 'fixture']);
 git(['remote', 'add', 'origin', 'https://github.com/zarc-labs/OAIF.git']);
 return root;
};

const scratch = () => {
 // Sibling discovery scans ancestor directories for names containing OAIF.
 // Keep our empty Git fixtures out of that search when Studio is under /tmp.
 const directory = mkdtempSync(join(tmpdir(), 'studio-e03-'));
 temporary.push(directory);
 return directory;
};
after(() => { for (const directory of temporary) rmSync(directory, { recursive: true, force: true }); });

test('the checkout root comes from the environment or the documented default', () => {
 const fallback = resolveOaifRoot({ env: {}, repositoryRoot: REPOSITORY_ROOT });
 assert.equal(fallback.source, 'default');
 assert.equal(fallback.specifier, DEFAULT_ROOT_SPECIFIER);
 assert.equal(fallback.root, resolve(REPOSITORY_ROOT, '../../OAIF'));

 const relative = resolveOaifRoot({ env: { OAIF_STUDIO_ROOT: '../oaif-reference' }, repositoryRoot: REPOSITORY_ROOT });
 assert.equal(relative.source, 'environment');
 assert.equal(relative.root, resolve(REPOSITORY_ROOT, '../oaif-reference'));

 const absolute = resolveOaifRoot({ env: { OAIF_STUDIO_ROOT: 'C:/workspace/OAIF' }, repositoryRoot: REPOSITORY_ROOT });
 assert.equal(absolute.root, resolve('C:/workspace/OAIF'));

 // A blank value is not an override; the documented default still applies.
 assert.equal(resolveOaifRoot({ env: { OAIF_STUDIO_ROOT: '   ' }, repositoryRoot: REPOSITORY_ROOT }).source, 'default');
 assert.equal(ROOT_ENVIRONMENT_VARIABLE, 'OAIF_STUDIO_ROOT');
});

test('an absent or non-directory checkout is reported with an actionable reason', async () => {
 const absent = await inspectOaifRoot({ env: { OAIF_STUDIO_ROOT: join(scratch(), 'missing') }, repositoryRoot: REPOSITORY_ROOT });
 assert.equal(absent.available, false);
 assert.match(absent.reason, /OAIF checkout not found at/);
 assert.match(absent.reason, /OAIF_STUDIO_ROOT/);
 assert.equal(absent.source, 'environment');

 const filePath = join(scratch(), 'not-a-directory.json');
 writeFileSync(filePath, '{}', 'utf8');
 const notDirectory = await inspectOaifRoot({ env: { OAIF_STUDIO_ROOT: filePath }, repositoryRoot: REPOSITORY_ROOT });
 assert.equal(notDirectory.available, false);
 assert.match(notDirectory.reason, /is not a directory/);

 const directory = scratch();
 initOaif(directory);
 const present = await inspectOaifRoot({ env: { OAIF_STUDIO_ROOT: directory }, repositoryRoot: REPOSITORY_ROOT });
 assert.equal(present.available, true);
 assert.equal(present.reason, null);
});

test('the sibling reader is read-only, bounded and refuses paths that leave the checkout', async () => {
 const root = scratch();
 writeFileSync(join(root, 'artifact.json'), '{"a":1}', 'utf8');
 mkdirSync(join(root, 'nested'));
 const read = createSiblingReader(root);

 const available = await read('artifact.json');
 assert.equal(available.status, 'available');
 assert.equal(available.text, '{"a":1}');
 assert.equal(available.bytes, 7);

 for (const [specifier, pattern] of [
  ['../escape.json', /artifact specifier refused/],
  ['/etc/passwd', /artifact specifier refused/],
  ['nested\\artifact.json', /artifact specifier refused/],
  ['missing.json', /not present in the sibling checkout/],
  ['nested', /not a regular file/],
 ]) {
  const refused = await read(specifier);
  assert.equal(refused.status, 'unavailable');
  assert.match(refused.reason, pattern);
  assert.equal(refused.text, undefined);
 }
 assert.equal((await read('')).status, 'unavailable');
 assert.equal((await read(undefined)).status, 'unavailable');

 const bounded = createSiblingReader(root, { maxBytes: 4 });
 assert.equal((await bounded('artifact.json')).status, 'unavailable');
 const empty = scratch();
 writeFileSync(join(empty, 'empty.json'), '', 'utf8');
 assert.match((await createSiblingReader(empty)('empty.json')).reason, /outside the \d+ byte read bound/);
});

test('an absent checkout skips every area with the checkout reason instead of failing', async () => {
 const { source, report } = await consumeSiblingOaif({ env: { OAIF_STUDIO_ROOT: join(scratch(), 'absent') }, repositoryRoot: REPOSITORY_ROOT });
 assert.equal(source.available, false);
 assert.equal(report.totals.areas, 6);
 assert.equal(report.totals.areas_consumed, 0);
 assert.equal(report.totals.artifacts_skipped, PLAN_ARTIFACTS);
 for (const area of report.areas) {
  assert.equal(area.status, 'skipped');
  assert.equal(area.reason, source.reason);
 }
 assert.equal(report.normative_admission, false);
 assert.equal(report.contract_approval, 'PENDING');
 assert.equal(report.acceptance, 'NOT RUN');
});

test('the real sibling checkout is consumed or skipped with an explicit reason', async () => {
 const { source, report } = await consumeSiblingOaif();
 assert.equal(typeof source.root, 'string');
 assert.ok(['default', 'environment', 'sibling'].includes(source.source));
 assert.equal(report.totals.artifacts, PLAN_ARTIFACTS);
 assert.equal(report.totals.artifacts_consumed + report.totals.artifacts_skipped + report.totals.artifacts_refused, PLAN_ARTIFACTS);
 for (const area of report.areas) {
  for (const artifact of area.artifacts) {
   if (artifact.status === 'consumed') {
    assert.match(artifact.digest, /^[a-f0-9]{64}$/);
    assert.ok(Array.isArray(artifact.rows));
   } else {
    assert.equal(typeof artifact.reason, 'string');
    assert.ok(artifact.reason.length > 0);
   }
  }
 }
 assert.equal(report.normative_admission, false);
 assert.equal(report.acceptance, 'NOT RUN');
 // The six plan section 7.3 areas are written against the pre-freeze OAIF layout. At the
 // pinned 2.0.0 candidate every planned root is absent, so an available-but-ambient checkout
 // must never be reported as six-area coverage. Chosen remedy: LOUD STATUS against the pinned
 // digest, replacing the previous "assume the draft surface is present" conditional assertion
 // that failed on any machine holding an OAIF checkout at an unpinned revision.
 const reference = JSON.parse(readFileSync(join(REPOSITORY_ROOT, 'docs', 'oaif-2.0.0-candidate-reference.json'), 'utf8'));
 const absent = new Set(reference.retired_candidate_layout.absent_top_level_paths);
 assert.equal(report.candidate_reference.candidate_commit, '932cdee7d47ff94adbf844ca27daca90bb932a30');
 assert.equal(report.candidate_reference.consumer_cutover, 'NOT_AUTHORIZED');
 assert.equal(report.candidate_layout.disposition, 'BLOCKED_PENDING_APPROVAL');
 assert.ok(report.candidate_layout.retired_artifacts > 0);
 for (const artifact of report.areas.flatMap(area => area.artifacts)) {
  assert.equal(artifact.layout, absent.has(artifact.path.split('/')[0]) ? 'ABSENT_ROOT_AT_PINNED_CANDIDATE' : 'ROOT_PRESENT_AT_PINNED_CANDIDATE');
 }
 if (source.available && source.revision === reference.candidate_commit) {
  // Against the pinned candidate itself the retired paths must be gone: consuming any of
  // them would mean the tree is not the candidate its digest pins.
  assert.equal(report.totals.areas_consumed, 0, 'the pinned candidate tree must not contain the retired §7.3 paths');
  assert.equal(report.totals.artifacts_refused, 0);
 } else if (source.available && report.totals.areas_consumed === 6) {
  // Full consumption is only possible at a pre-freeze revision, never at the candidate.
  assert.notEqual(source.revision, reference.candidate_commit);
 }
});

test('the command line report is reproducible and never fails on a missing checkout', () => {
 const run = env => {
  const result = spawnSync(process.execPath, ['tools/oaif-consume.mjs'], { cwd: REPOSITORY_ROOT, encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
 };
 const absent = run({ OAIF_STUDIO_ROOT: join(scratch(), 'absent') });
 assert.equal(absent.source.available, false);
 assert.equal(absent.report.totals.areas_skipped, 6);
 assert.match(absent.report.scope, /READ_ONLY/);

 // A blank override selects the documented default, so the run does not depend
 // on whatever the ambient environment happens to declare.
 const present = run({ OAIF_STUDIO_ROOT: '' });
 assert.ok(['default', 'sibling'].includes(present.source.source));
 assert.equal(typeof present.report.totals.rows, 'number');
 assert.equal(present.report.contract_approval, 'PENDING');
 assert.deepEqual(run({ OAIF_STUDIO_ROOT: '' }).report, present.report);

 const rejected = spawnSync(process.execPath, ['tools/oaif-consume.mjs', 'unexpected'], { cwd: REPOSITORY_ROOT, encoding: 'utf8', env: { ...process.env } });
 assert.notEqual(rejected.status, 0);
 assert.match(rejected.stderr, /usage: node tools\/oaif-consume\.mjs/);
});

/* --- pinned-candidate consumption -------------------------------------------------
   The candidate pin document ships with the unmerged candidate engine work
   (zarc-labs/ZARC-Studio pull request 813, feat/oaif-200-candidate-consumer), so on
   pre-main it is absent. Both branches below assert something: the absent branch
   names the dependency, and the present branch measures the vendored set. Neither
   branch can read as a pass without running. */
test('the command line report names the candidate pin state and never degrades silently', () => {
 const result = spawnSync(process.execPath, ['tools/oaif-consume.mjs'], {
  cwd: REPOSITORY_ROOT, encoding: 'utf8', env: { ...process.env, OAIF_STUDIO_ROOT: join(scratch(), 'absent') },
 });
 assert.equal(result.status, 0, result.stderr);
 const out = JSON.parse(result.stdout);
 assert.equal(out.candidate_pin.document, CANDIDATE_PIN_DOCUMENT);
 assert.equal(out.candidate_pin.document, 'docs/oaif-2.0.0-candidate-pin.json');
 assert.equal(out.cache.role, 'CACHE_ONLY');
 assert.equal(out.cache.digest_gated, true);
 assert.equal(out.cache.available, false);
 assert.equal(out.report.scope, 'READ_ONLY_CONSUMPTION');
 assert.equal(out.report.normative_admission, false);
 assert.equal(out.report.acceptance, 'NOT RUN');
 assert.equal(out.report.contract_approval, 'PENDING');
 assert.equal(out.report.candidate_pin.pinned_resolution_required, true);
 // An absent sibling checkout is still an absent checkout: it is skipped with the
 // reason it was given, and nothing at all is certified by a pin.
 assert.equal(out.report.totals.artifacts_skipped, PLAN_ARTIFACTS);
 assert.equal(out.report.totals.artifacts_consumed, 0);
 assert.equal(out.report.totals.artifacts_pinned_verified, 0);
 if (out.candidate_pin.state === 'UNRESOLVED_PIN_ABSENT') {
  assert.match(out.candidate_pin.reason, /pull request 813/);
  assert.match(out.candidate_pin.reason, /docs\/oaif-2\.0\.0-candidate-pin\.json/);
  assert.equal(out.vendored_verification.state, 'NOT_VERIFIED_NO_PIN');
  assert.equal(out.vendored_verification.ok, false);
  assert.equal(out.report.candidate_pin.state, PIN_STATE.ABSENT);
  assert.equal(out.report.candidate_pin.available, false);
  assert.equal(out.report.candidate_pin.pin_row_count, 0);
 } else {
  // Positive control for the branch above: a landed pin loads, and its vendored set
  // is measured per file with every row accounted for. An empty or unaccounted set
  // is not ok, so this cannot pass by checking nothing.
  assert.equal(out.candidate_pin.state, 'LOADED');
  assert.equal(out.candidate_pin.reason, null);
  assert.ok(out.vendored_verification.file_count > 0);
  assert.equal(out.vendored_verification.accounted, true);
  assert.equal(Object.values(out.vendored_verification.counts).reduce((total, value) => total + value, 0), out.vendored_verification.file_count);
  assert.equal(out.report.candidate_pin.state, PIN_STATE.READY);
  assert.equal(out.report.candidate_pin.available, true);
  assert.match(out.report.candidate_pin.commit, /^[0-9a-f]{40}$/);
 }
});

test('the sibling checkout is a digest-gated cache and never an authority', async () => {
 const root = scratch();
 const certified = '{"a":1}';
 const drifted = '{"b":2}';
 mkdirSync(join(root, 'registry'), { recursive: true });
 mkdirSync(join(root, 'test-vectors'), { recursive: true });
 writeFileSync(join(root, 'registry', 'draft-interfaces.json'), certified, 'utf8');
 writeFileSync(join(root, 'test-vectors', 'draft-observation-v1.json'), drifted, 'utf8');
 const read = createSiblingReader(root);
 const digestOf = text => createHash('sha256').update(text, 'utf8').digest('hex');
 const REGISTRY = 'registry/draft-interfaces.json';
 const OBSERVATIONS = 'test-vectors/draft-observation-v1.json';
 const pin = {
  schema: CANDIDATE_PIN_SCHEMA, commit: '932cdee7d47ff94adbf844ca27daca90bb932a30',
  candidate_version: '2.0.0', file_count: 2,
  files: [{ path: REGISTRY, sha256: digestOf(certified), bytes: certified.length },
   { path: OBSERVATIONS, sha256: 'b'.repeat(64), bytes: drifted.length }],
 };

 // Positive controls: the first row certifies the bytes the cache actually holds and
 // the second names a digest it does not, so the gate is live in both directions
 // rather than a condition that happens to evaluate false.
 assert.equal(resolveArtifactPin(resolveCandidatePin(pin), REGISTRY, digestOf(certified)).status, PIN_RESOLUTION.VERIFIED);
 assert.equal(resolveArtifactPin(resolveCandidatePin(pin), OBSERVATIONS, digestOf(drifted)).status, PIN_RESOLUTION.CACHE_MISMATCH);

 const report = await createOaifConsumer({ read, pin, requirePinned: true }).consume();
 assert.equal(report.candidate_pin.available, true);
 // The certified row's bytes stay certified even though the projection then refuses
 // the content, and the drifted row is unresolved rather than consumed.
 assert.equal(report.totals.artifacts_pinned_verified, 1);
 assert.equal(report.totals.artifacts_consumed, 0);
 assert.equal(report.totals.artifacts_refused, 1);
 assert.equal(report.totals.artifacts_unresolved, 1);
 assert.equal(report.totals.artifacts_skipped, PLAN_ARTIFACTS - 2);
 const registry = report.areas.find(area => area.area === 'interface-inspection').artifacts[0];
 assert.equal(registry.resolution.status, PIN_RESOLUTION.VERIFIED);
 assert.equal(registry.resolution.verified, true);
 const observations = report.areas[0].artifacts[0];
 assert.equal(observations.status, UNRESOLVED_ARTIFACT_STATUS);
 assert.equal(observations.resolution.status, PIN_RESOLUTION.CACHE_MISMATCH);
 assert.equal(observations.resolution.expected_sha256, 'b'.repeat(64));
 assert.equal(observations.resolution.actual_sha256, digestOf(drifted));
 assert.equal(observations.rows, undefined);

 // Without a pin at all the same reader certifies nothing either.
 const unpinne = await createOaifConsumer({ read, requirePinned: true }).consume();
 assert.equal(unpinne.candidate_pin.state, PIN_STATE.ABSENT);
 assert.equal(unpinne.totals.artifacts_consumed, 0);
 assert.equal(unpinne.totals.artifacts_pinned_verified, 0);
 assert.equal(unpinne.totals.artifacts_unresolved, 2);
 assert.equal(unpinne.totals.artifacts_skipped, PLAN_ARTIFACTS - 2);
});