/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2026 ZARC Labs Apache-2.0 */
/* Upstream-authority gate for the OAIF 2.0.0 candidate reference pin.

   The defect this suite closes: the historical consumer pin (`docs/oaif-review-pin.json`)
   recorded `manifest_git_blob` as the git blob id of Studio's OWN copy of the candidate
   manifest, and the only assertion over it compared Studio's file against Studio's pin and
   Studio's own vendored contract digests. No OAIF byte was ever read, so a locally edited
   substitute could never be detected.

   Everything OAIF-side below is a digest measured from the upstream repository at the frozen
   candidate revision and recorded here as the authority. The assertion direction is: the Studio
   document must agree with these values. Editing either side so they agree again is caught,
   because these literals are not derived from anything this repository can regenerate.
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REFERENCE_PATH = 'docs/oaif-2.0.0-candidate-reference.json';
const LEGACY_PIN_PATH = 'docs/oaif-review-pin.json';
const LEGACY_MANIFEST_PATH = 'docs/oaif-review-manifest.json';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const gitBlob = bytes => createHash('sha1')
  .update(Buffer.concat([Buffer.from('blob ' + bytes.length + '\0'), bytes])).digest('hex');
const read = rel => readFileSync(path.join(ROOT, rel));
const reference = () => JSON.parse(read(REFERENCE_PATH).toString('utf8'));

/* ------------------------------------------------------------------ *
 * The upstream authority. Measured from zarc-labs/OAIF at
 *   commit 932cdee7d47ff94adbf844ca27daca90bb932a30
 *   tree   69285762bd0720a38ba51d8f2b89a501153d3cf2
 * via `git rev-parse <commit>:<path>` and `git show <commit>:<path> | sha256sum`.
 * None of these values is derivable from any file in this repository, which is
 * precisely why substituting a local copy fails.
 * ------------------------------------------------------------------ */
export const OAIF_AUTHORITY = Object.freeze({
  repository: 'zarc-labs/OAIF',
  commit: '932cdee7d47ff94adbf844ca27daca90bb932a30',
  tree: '69285762bd0720a38ba51d8f2b89a501153d3cf2',
  version: '2.0.0',
  status: 'FROZEN_REVIEW_CANDIDATE',
  milestone: 'A',
  license: Object.freeze({
    path: 'LICENSE',
    spdx: 'Apache-2.0',
    blob: '349cd42133645709a52eade61afa34f82dbee9b8',
    sha256: '3ec5c4673d4e3d0589adce31b9c63c11b3eef435443956b49c8b3ffa3a860b2a',
    size: 11349,
  }),
  baseline: Object.freeze({
    path: 'governance/baseline-2.0.0.json',
    format: 'oaif.baseline/2.0.0',
    blob: 'ad65c4ef7df670c08f7ab5108cbb8a327aa10b77',
    sha256: 'b2ada6b42b9b5d77d7ca4e1b919dffaea48518635058063d446e2a7e8a9de051',
    size: 18756,
    pinned_files: 113,
    record_source_revision: '0ba23e3cd3ebc0c19d977a0f68136360b3fefd78',
    prior_ci_run: 50424937942,
    prior_ci_tests: 83,
  }),
  gates: Object.freeze({
    path: 'governance/release-gates.json',
    blob: 'e0e4919c5bcda977ced5cfa8e557b786a84294bf',
    sha256: 'b5a87fa3fc1c80c9a4412c52dffba7f6093b1389cad371038d3882900c1bcfda',
    size: 729,
  }),
  schemas: Object.freeze({
    'schemas/interface.schema.json': Object.freeze({
      blob: '53e52b7fd041218389be9629ee3d83718f5ec071',
      sha256: '7726c5039d35c3719054b2d72ae51bdb6ee7932cda558705fae5f7abdc61dd88',
      size: 38583,
    }),
    'schemas/profiles.json': Object.freeze({
      blob: 'b70c2d87cb657cdce6e312b40bf35338e75f15a7',
      sha256: '4ef1977d9e456655863d94625ed0f4411188cfe87e0352ef289a68a60301c984',
      size: 1886,
    }),
  }),
  schema_file_count: 13,
  /* The real OAIF-side object for the path the legacy pin names, at the legacy pinned commit. */
  retired_candidate: Object.freeze({
    commit: '9040bd3f0000dbefe908f42ac562205a54b2f9c0',
    manifest_path: 'candidates/0.1.0-candidate.1/manifest.json',
    manifest_blob: '1d8ac911d37173dacdb1122472ed6b91315c8fb4',
    manifest_sha256: 'd6ca189acdc8b28615e3dac731b5984c4adddc9fde8bc0093f8f10315a34b663',
    manifest_size: 1018,
  }),
});

/* The ZARC-side canonical register, measured from zarc-labs/ZARC on the authority branch.
   Studio references it; Studio must not mirror its bytes. */
const ZARC_REGISTER = Object.freeze({
  repository: 'zarc-labs/ZARC',
  branch: 'master/oaif-200-authority',
  commit: 'f28c7642fb545a9a9d8e6871e51cc45ccc592bfb',
  path: 'docs/upstream/oaif-2.0.0/VENDOR-MANIFEST.json',
  blob: 'b6a191e6a3808dc7b0537b17c31dbcb1c53e074a',
  sha256: '5fb52add52a12129a00b92b59935b0c3d2b101c99fddbe9e1104c9aa97e34730',
  size: 17173,
  file_count: 71,
  total_bytes: 301724,
  schema: 'zarc.oaif-vendor-subset/2.0.0',
});

/* Studio's own bytes for the two legacy documents. Pinned so that editing either one —
   the historical pin record or the locally edited manifest — fails this gate. */
const STUDIO_LOCAL = Object.freeze({
  manifest_blob: 'd55400c13be632b4713f985f02fae5a9f3c9a4c2',
  manifest_sha256: 'e0079c15390e7eeebb066a574a6d3231976bac9f259ab0ce402c23645da24534',
  manifest_size: 1019,
  pin_document_sha256: '02e6bb82d36618d94f8b161e03f3f377264ea65ced6e688ab5f476e72af7abe1',
  pin_document_blob: 'a6991f70bdc95cb5fff2e1727f617a7f593c0b2d',
  pin_document_size: 564,
});

const GATE_AUTHORITY = Object.freeze({
  owner_design_direction: 'RECORDED',
  normative_admission: 'NOT_APPROVED',
  rights_clearance: 'NOT_RECORDED',
  independent_review: 'NOT_RUN',
  independent_implementations: 'NOT_RUN',
  external_binding_qualification: 'NOT_RUN',
  hardware_and_runtime_qualification: 'NOT_RUN',
  production_qualification: 'NOT_RUN',
  release_authorization: 'NOT_GRANTED',
  consumer_cutover: 'NOT_AUTHORIZED',
  binding_reference_slice_campaign: 'LOCAL_PASS',
  global_binding_completion: 'BLOCKED',
  design_baseline_freeze: 'OWNER_DIRECTED_CANDIDATE_FREEZE',
});

const RETIRE_TOP_LEVELS = Object.freeze(['api', 'candidates', 'conformance', 'docs', 'generators', 'idl', 'metamodel', 'registry', 'specifications', 'test-vectors']);

test('the OAIF 2.0.0 candidate reference pin agrees with the upstream OAIF authority digests', () => {
  const doc = reference();
  assert.equal(doc.schema, 'oaif.consumer-candidate-reference/1');
  assert.equal(doc.document_role, 'REFERENCED_CONSUMER_PIN');
  assert.equal(doc.milestone, OAIF_AUTHORITY.milestone);
  assert.equal(doc.candidate_repository, OAIF_AUTHORITY.repository);
  assert.equal(doc.candidate_commit, OAIF_AUTHORITY.commit);
  assert.equal(doc.candidate_tree, OAIF_AUTHORITY.tree);
  assert.equal(doc.candidate_version, OAIF_AUTHORITY.version);
  assert.equal(doc.candidate_status, OAIF_AUTHORITY.status);

  assert.equal(doc.upstream_integrity_record.git_blob, OAIF_AUTHORITY.baseline.blob,
    'the integrity record must be pinned by its OAIF-side blob id, not by a Studio-local copy');
  assert.equal(doc.upstream_integrity_record.sha256, OAIF_AUTHORITY.baseline.sha256);
  assert.equal(doc.upstream_integrity_record.size, OAIF_AUTHORITY.baseline.size);
  assert.equal(doc.upstream_integrity_record.path, OAIF_AUTHORITY.baseline.path);
  assert.equal(doc.upstream_integrity_record.format, OAIF_AUTHORITY.baseline.format);
  assert.equal(doc.upstream_integrity_record.status, OAIF_AUTHORITY.status);
  assert.equal(doc.upstream_integrity_record.pinned_file_count, OAIF_AUTHORITY.baseline.pinned_files);
  assert.equal(doc.upstream_integrity_record.excludes_itself, true);
  assert.equal(doc.upstream_integrity_record.prior_ci_run, OAIF_AUTHORITY.baseline.prior_ci_run);
  assert.equal(doc.upstream_integrity_record.prior_ci_tests, OAIF_AUTHORITY.baseline.prior_ci_tests);

  assert.equal(doc.release_gates_record.git_blob, OAIF_AUTHORITY.gates.blob);
  assert.equal(doc.release_gates_record.sha256, OAIF_AUTHORITY.gates.sha256);
  assert.equal(doc.release_gates_record.size, OAIF_AUTHORITY.gates.size);
  assert.deepEqual(doc.release_gates_record.gates, GATE_AUTHORITY);

  for (const [upstreamPath, expected] of Object.entries(OAIF_AUTHORITY.schemas)) {
    const recorded = doc.authority_digest_anchors[upstreamPath];
    assert.ok(recorded, 'missing authority anchor for ' + upstreamPath);
    assert.equal(recorded.git_blob, expected.blob, upstreamPath + ' git blob disagrees with upstream');
    assert.equal(recorded.sha256, expected.sha256, upstreamPath + ' sha256 disagrees with upstream');
    assert.equal(recorded.size, expected.size, upstreamPath + ' size disagrees with upstream');
  }
  assert.equal(doc.authority_digest_anchors.file_count, OAIF_AUTHORITY.schema_file_count);

  assert.equal(doc.license.git_blob, OAIF_AUTHORITY.license.blob);
  assert.equal(doc.license.sha256, OAIF_AUTHORITY.license.sha256);
  assert.equal(doc.license.size, OAIF_AUTHORITY.license.size);
  assert.equal(doc.license.spdx, OAIF_AUTHORITY.license.spdx);
});

test('the reference pin records the candidate gates as unauthorised and carries no claim word', () => {
  const doc = reference();
  assert.equal(doc.consumer_disposition.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(doc.consumer_disposition.normative_admission, 'NOT_APPROVED');
  assert.equal(doc.consumer_disposition.rights_clearance, 'NOT_RECORDED');
  assert.equal(doc.consumer_disposition.independent_review, 'NOT_RUN');
  assert.equal(doc.consumer_disposition.release_authorization, 'NOT_GRANTED');
  assert.equal(doc.consumer_disposition.global_binding_completion, 'BLOCKED');
  assert.equal(doc.consumer_disposition.studio_adoption_claim, 'FORBIDDEN');
  assert.equal(doc.candidate_status, 'FROZEN_REVIEW_CANDIDATE');
  /* No forbidden capability word may appear as a status value anywhere in the document. */
  const forbidden = /\b(supported|compatible|adopted|certified|qualified|compliant|interoperable)\b/i;
  const offenders = [];
  const walk = (node, trail) => {
    if (typeof node === 'string') {
      const key = trail.split('.').pop();
      if (/status|disposition|cutover|admission|approval|authorization|claim|completion|review|clearance|qualification/i.test(key) && forbidden.test(node)) offenders.push(trail + ' = ' + node);
      return;
    }
    if (Array.isArray(node)) return node.forEach((entry, index) => walk(entry, trail + '[' + index + ']'));
    if (node && typeof node === 'object') return Object.entries(node).forEach(([key, value]) => walk(value, trail + '.' + key));
  };
  walk(doc, 'root');
  assert.deepEqual(offenders, []);
});

test('the reference pin records that the integrity record names a different source revision than the freeze commit', () => {
  const doc = reference();
  assert.equal(doc.upstream_integrity_record.recorded_source_revision, OAIF_AUTHORITY.baseline.record_source_revision);
  assert.notEqual(doc.upstream_integrity_record.recorded_source_revision, doc.candidate_commit);
  assert.equal(doc.upstream_integrity_record.source_revision_equals_candidate_commit, false);
  assert.match(doc.upstream_integrity_record.source_revision_anomaly, /0ba23e3cd3ebc0c19d977a0f68136360b3fefd78/);
  assert.match(doc.upstream_integrity_record.source_revision_anomaly, /932cdee7d47ff94adbf844ca27daca90bb932a30/);
});

test('Studio references the ZARC canonical register instead of mirroring vendored candidate bytes', () => {
  const doc = reference();
  assert.equal(doc.canonical_register.repository, ZARC_REGISTER.repository);
  assert.equal(doc.canonical_register.branch, ZARC_REGISTER.branch);
  assert.equal(doc.canonical_register.commit, ZARC_REGISTER.commit);
  assert.equal(doc.canonical_register.path, ZARC_REGISTER.path);
  assert.equal(doc.canonical_register.git_blob, ZARC_REGISTER.blob);
  assert.equal(doc.canonical_register.sha256, ZARC_REGISTER.sha256);
  assert.equal(doc.canonical_register.size, ZARC_REGISTER.size);
  assert.equal(doc.canonical_register.vendored_file_count, ZARC_REGISTER.file_count);
  assert.equal(doc.canonical_register.vendored_total_bytes, ZARC_REGISTER.total_bytes);
  assert.equal(doc.canonical_register.vendored_schema, ZARC_REGISTER.schema);
  assert.equal(doc.vendoring_policy.studio_vends_candidate_bytes, false);
  assert.match(doc.vendoring_policy.reason, /duplication-cross-repo-baseline\.json/);
  assert.match(doc.vendoring_policy.reason, /46 zarc_paths/);

  /* Two independent measurements of the same upstream path must agree: Studio's pinned
     digest and the digest the ZARC register records for it. */
  assert.equal(doc.canonical_register.candidate_commit, doc.candidate_commit);
  assert.equal(doc.canonical_register.candidate_tree, doc.candidate_tree);
  assert.equal(doc.canonical_register.shared_digest_witness['schemas/interface.schema.json'],
    doc.authority_digest_anchors['schemas/interface.schema.json'].sha256);

  /* Studio must not hold a copy of ZARC's vendored candidate tree: a second byte-identical
     tree opens an unaccounted cross-repository exact-blob group at the duplication gate. */
  assert.equal(existsSync(path.join(ROOT, 'docs', 'upstream')), false,
    'Studio must not create a docs/upstream vendored mirror');
  assert.equal(existsSync(path.join(ROOT, 'docs', 'oaif-2.0.0')), false,
    'Studio must not mirror the ZARC vendored candidate tree');
});

test('the reference pin records the retired candidate layout as absent from the pinned tree', () => {
  const doc = reference();
  const retired = doc.retired_candidate_layout;
  assert.deepEqual([...retired.absent_top_level_paths].sort(), [...RETIRE_TOP_LEVELS].sort());
  assert.equal(retired.absent_top_level_paths.length, new Set(retired.absent_top_level_paths).size,
    'absent_top_level_paths repeats an entry');
  assert.ok(retired.present_top_level_paths.includes('schemas'));
  assert.ok(retired.present_top_level_paths.includes('specification'));
  assert.ok(!retired.present_top_level_paths.some(entry => retired.absent_top_level_paths.includes(entry)),
    'a top-level path cannot be both present and absent');
  assert.equal(retired.retired_pin.candidate_commit, OAIF_AUTHORITY.retired_candidate.commit);
  assert.equal(retired.retired_pin.manifest_path, OAIF_AUTHORITY.retired_candidate.manifest_path);
  assert.equal(retired.retired_pin.upstream_manifest_git_blob, OAIF_AUTHORITY.retired_candidate.manifest_blob);
  assert.equal(retired.retired_pin.upstream_manifest_sha256, OAIF_AUTHORITY.retired_candidate.manifest_sha256);
  assert.equal(retired.retired_pin.upstream_manifest_size, OAIF_AUTHORITY.retired_candidate.manifest_size);
  assert.equal(retired.retired_pin.status, 'RETIRED_ABSENT_FROM_CANDIDATE_TREE');
});

test('the legacy pin is proven self-referential against the true OAIF-side blob', () => {
  const doc = reference();
  const legacy = JSON.parse(read(LEGACY_PIN_PATH).toString('utf8'));
  const manifestBytes = read(LEGACY_MANIFEST_PATH);

  assert.equal(doc.legacy_pin_defect.document, LEGACY_PIN_PATH);
  assert.equal(doc.legacy_pin_defect.disposition, 'RETAINED_BYTE_IDENTICAL_AS_HISTORICAL_RECORD');
  /* The value the legacy pin calls an OAIF blob is Studio's own file blob: the defect. */
  assert.equal(legacy.manifest_git_blob, STUDIO_LOCAL.manifest_blob);
  assert.equal(gitBlob(manifestBytes), STUDIO_LOCAL.manifest_blob);
  assert.equal(sha256(manifestBytes), STUDIO_LOCAL.manifest_sha256);
  assert.equal(manifestBytes.length, STUDIO_LOCAL.manifest_size);
  assert.equal(doc.legacy_pin_defect.studio_copy_identity.manifest_git_blob, STUDIO_LOCAL.manifest_blob);
  assert.equal(doc.legacy_pin_defect.studio_copy_identity.manifest_sha256, STUDIO_LOCAL.manifest_sha256);
  assert.equal(doc.legacy_pin_defect.pin_document_sha256, STUDIO_LOCAL.pin_document_sha256);
  assert.equal(doc.legacy_pin_defect.pin_document_git_blob, STUDIO_LOCAL.pin_document_blob);
  /* And it is NOT the OAIF-side object for the pinned path at the pinned commit. */
  assert.notEqual(legacy.manifest_git_blob, OAIF_AUTHORITY.retired_candidate.manifest_blob);
  assert.equal(doc.legacy_pin_defect.upstream_manifest_git_blob, OAIF_AUTHORITY.retired_candidate.manifest_blob);
  assert.equal(doc.legacy_pin_defect.measured_content_divergence.upstream_manifest_size,
    OAIF_AUTHORITY.retired_candidate.manifest_size);
  assert.notEqual(OAIF_AUTHORITY.retired_candidate.manifest_size, manifestBytes.length);
});

/* Studio's copy of the retired candidate manifest is a locally edited document: its bytes
   differ from upstream at the pinned commit in the contract row and in both recorded source
   commits. Pinning that exact divergence is what makes a silent substitution detectable. */
test('the Studio copy of the retired candidate manifest diverges from upstream by the recorded delta', () => {
  const doc = reference();
  const divergence = doc.legacy_pin_defect.measured_content_divergence;
  const studio = JSON.parse(read(LEGACY_MANIFEST_PATH).toString('utf8'));
  assert.equal(studio.version, '0.1.0-candidate.1');
  assert.equal(studio.schema, 'oaif.review-candidate/1');
  assert.equal(studio.normative_admission, false);
  assert.equal(studio.authority, 'zarc-labs/ZARC');
  assert.equal(studio.contracts.length, 1);

  const row = studio.contracts[0];
  assert.equal(row.id, 'synthetic.one-to-many-delivery/1');
  assert.equal(row.path, 'delivery.json');
  assert.equal(row.license, 'MIT');
  /* Studio's recorded row is the ZARC delivery at a LATER commit than upstream recorded. */
  assert.equal(row.bytes, divergence.contracts_0_bytes.studio_record);
  assert.equal(row.git_blob, divergence.contracts_0_git_blob.studio_record);
  assert.equal(row.sha256, divergence.contracts_0_sha256.studio_record);
  assert.equal(row.source.commit, divergence.contracts_0_source_commit.studio_record);
  assert.equal(row.consumer_reference.commit, divergence.contracts_0_consumer_reference_commit.studio_record);
  /* The upstream record disagrees with all five, so no upstream authority was ever read. */
  assert.equal(divergence.contracts_0_bytes.upstream_record, 6547);
  assert.equal(divergence.contracts_0_git_blob.upstream_record, 'd7fc54c0f0013a63def86912b30d84865991aadb');
  assert.equal(divergence.contracts_0_sha256.upstream_record, '0f47cbf0ce13b20e0a9a6721f38746ce540e613699d5f473776b01f33e4594fa');
  assert.equal(divergence.contracts_0_source_commit.upstream_record, '2b24eb595767c30564c66170c4a2079c87a6d35b');
  assert.equal(divergence.contracts_0_consumer_reference_commit.upstream_record, 'ef51dc4d5440927f44810d00b790e247c32b73bd');
  assert.notEqual(row.sha256, divergence.contracts_0_sha256.upstream_record);
  assert.notEqual(row.git_blob, divergence.contracts_0_git_blob.upstream_record);
});

test('every retired-layout artifact path Studio still plans is absent at the pinned candidate', () => {
  const doc = reference();
  const absent = new Set(doc.retired_candidate_layout.absent_top_level_paths);
  /* Per-site expectation, not an aggregate: retargeting one surface to vendored bytes must
     not be able to hide behind another surface's still-retired paths. The two surfaces whose
     plan was retargeted onto examples/oaif-2.0.0/ must name no retired path at all; the two
     that still describe the pre-2.0.0 surface must keep naming them. */
  const sites = {
    'services/oaif-deep-consumer.mjs': 0, 'tools/oaif-model-map.mjs': 0,
    'studio/oaif-consumer.mjs': 9, 'tools/xrepo-sdk-bindings.mjs': 7,
  };
  for (const [modulePath, expected] of Object.entries(sites)) {
    const source = read(modulePath).toString('utf8');
    const planned = new Set();
    for (const match of source.matchAll(/'((?:test-vectors|candidates|specifications|conformance|registry|idl|metamodel|api)\/[^']+)'/g)) planned.add(match[1]);
    const retired = [...planned].filter(entry => absent.has(entry.split('/')[0]));
    assert.equal(retired.length, expected, modulePath + ' plans ' + retired.length + ' retired paths, expected ' + expected
      + (retired.length ? ' (' + retired.join(', ') + ')' : ''));
    /* Any site that still plans retired paths must say so rather than imply coverage. */
    if (retired.length) assert.match(source, /BLOCKED_PENDING_APPROVAL/, modulePath + ' must report the retired layout explicitly');
  }
});

test('the retired-layout sites report a truthfully blocked disposition rather than a silent success', async () => {
  const { CONSUMPTION_AREAS } = await import('../studio/oaif-consumer.mjs');
  const { EXTENDED_CONSUMPTION_AREAS } = await import('../services/oaif-deep-consumer.mjs');
  const { OAIF_CANDIDATE_REFERENCE } = await import('../tools/oaif-model-map.mjs');
  const absent = new Set(reference().retired_candidate_layout.absent_top_level_paths);

  /* An absent checkout keeps the explicit skip the surfaces already report, but the report must
     also carry the pinned-candidate layout disposition so a skip is never mistaken for coverage. */
  const { createOaifConsumer } = await import('../studio/oaif-consumer.mjs');
  const report = await createOaifConsumer({ read: async () => ({ status: 'unavailable', reason: 'no checkout' }) }).consume();
  assert.equal(report.candidate_reference.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(report.candidate_reference.candidate_status, 'FROZEN_REVIEW_CANDIDATE');
  assert.equal(report.candidate_layout.disposition, 'BLOCKED_PENDING_APPROVAL');
  assert.ok(report.candidate_layout.retired_artifacts > 0);
  for (const area of CONSUMPTION_AREAS) for (const artifact of area.artifacts) {
    assert.equal(artifact.layout, absent.has(artifact.path.split('/')[0]) ? 'ABSENT_ROOT_AT_PINNED_CANDIDATE' : 'ROOT_PRESENT_AT_PINNED_CANDIDATE');
  }
  for (const area of EXTENDED_CONSUMPTION_AREAS) for (const artifact of area.artifacts) {
    assert.equal(artifact.layout, absent.has(artifact.path.split('/')[0]) ? 'ABSENT_ROOT_AT_PINNED_CANDIDATE' : 'ROOT_PRESENT_AT_PINNED_CANDIDATE');
  }
  assert.equal(OAIF_CANDIDATE_REFERENCE.candidate_reference.consumer_cutover, 'NOT_AUTHORIZED');
  assert.equal(OAIF_CANDIDATE_REFERENCE.layout_disposition, 'PINNED_CANDIDATE',
    'the mapping reference sits on vendored 2.0.0 bytes; a retired path reappearing in the plan must flip this to BLOCKED_PENDING_APPROVAL');
  assert.equal(OAIF_CANDIDATE_REFERENCE.upstream_remeasure, 'NOT_RUN');
  assert.equal(report.candidate_layout.retired_artifacts, report.candidate_layout.planned_artifacts - 2,
   'the two schemas/draft-* paths sit under a root the candidate does publish');
});

test('a sibling OAIF checkout is re-measured against the pinned revision or reported NOT_RUN', async t => {
  /* Deterministic authority comes from the literals above. This leg adds a real upstream byte
     read when a clean checkout resolves at the pinned revision, and states NOT_RUN when it does
     not. It never upgrades a not-run gate to a pass, and nothing here is skipped silently: the
     not-run case is emitted as a diagnostic and the authority legs above already ran. */
  const doc = reference();
  const { inspectOaifRoot } = await import('../tools/oaif-consumer-source.mjs');
  const source = await inspectOaifRoot({ repositoryRoot: ROOT });
  if (!source.available) {
    t.diagnostic('upstream_remeasure: NOT_RUN (no verified sibling OAIF checkout resolved: ' + source.reason.slice(0, 120) + ')');
    return;
  }
  if (source.revision !== doc.candidate_commit) {
    t.diagnostic('upstream_remeasure: NOT_RUN (sibling checkout is at ' + source.revision + ', not the pinned ' + doc.candidate_commit + ')');
    return;
  }
  const show = spec => execFileSync('git', ['-C', source.root, 'show', spec], { encoding: 'buffer', maxBuffer: 8 * 1024 * 1024 });
  for (const [upstreamPath, expected] of Object.entries(OAIF_AUTHORITY.schemas)) {
    const bytes = show(doc.candidate_commit + ':' + upstreamPath);
    assert.equal(sha256(bytes), expected.sha256, upstreamPath + ' disagrees with upstream at the pinned revision');
    assert.equal(bytes.length, expected.size, upstreamPath + ' size disagrees with upstream');
  }
  const baseline = show(doc.candidate_commit + ':' + doc.upstream_integrity_record.path);
  assert.equal(sha256(baseline), OAIF_AUTHORITY.baseline.sha256, 'integrity record disagrees with upstream');
  assert.equal(baseline.length, OAIF_AUTHORITY.baseline.size);
  const gates = show(doc.candidate_commit + ':' + doc.release_gates_record.path);
  assert.equal(gitBlob(gates), OAIF_AUTHORITY.gates.blob, 'gate record blob disagrees with upstream');
  assert.equal(JSON.parse(gates.toString('utf8')).gates.consumer_cutover, 'NOT_AUTHORIZED');
  const retired = show(doc.retired_candidate_layout.retired_pin.commit + ':' + doc.retired_candidate_layout.retired_pin.manifest_path);
  assert.equal(gitBlob(retired), OAIF_AUTHORITY.retired_candidate.manifest_blob,
    'the upstream candidate manifest blob disagrees with the recorded authority');
  assert.notEqual(gitBlob(retired), STUDIO_LOCAL.manifest_blob,
    'the upstream candidate manifest must not equal Studio\'s local copy');
  t.diagnostic('upstream_remeasure: PASS at ' + source.revision);
});
