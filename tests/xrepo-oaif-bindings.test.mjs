/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// S59-07 cross-repository SDK binding verification (mission section 59).
// Spec: closures/u2/findings.md "IMPLEMENTATION-REQUIRED spec — S59-07".
//
// These tests gate the sibling OAIF checkout through the same identity and
// clean-revision gates as the E03 consumer tests, pin the OAIF commit, and
// verify the OAIF JavaScript/Python bindings against the Studio consumer
// projections over the DRAFT surface that exists today. Everything here is
// draft-contract verification: contract approval stays PENDING, normative
// admission is false, and equivalence is bounded to the admitted subset. An
// unresolved sibling checkout is an explicit skip; a checkout at an unpinned
// revision fails closed (bindings are never evaluated at an unpinned
// revision). No test claims conformance, certification or product acceptance.
//
// SIBLING-CHECKOUT DEPENDENCY, RECORDED (2026-12-19): this suite IS dependent on
// sibling-checkout discovery, through tools/xrepo-sdk-bindings.mjs and
// tools/oaif-consumer-source.mjs. Two consequences are measured rather than
// assumed, and the last test below checks them from an in-repo document so the
// fact does not depend on the sibling being present:
//   - the retired candidates/0.1.0-candidate.1/ tree is absent from OAIF main
//     (ad1c341323eaf854df4a1cf79b1de8c37c2505f1) and absent from the frozen
//     candidate 932cdee7d47ff94adbf844ca27daca90bb932a30, so the
//     delivery-experimental-pin leg can only ever run at the legacy pinned
//     revision d5e841f82bcedac9b63a7b71b7390f444e53927f, which does publish it;
//   - upstream governance/release-gates.json is byte-identical between the freeze
//     and main and still records normative_admission NOT_APPROVED and
//     consumer_cutover NOT_AUTHORIZED. Nothing in this file may imply otherwise.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createOaifConsumer } from '../studio/oaif-consumer.mjs';
import {
 BINDING_ARTIFACTS,
 CONTRACT_OPERATION_MAP,
 OBSERVATION_OPERATION_NOTE,
 PINNED_OAIF_REVISION,
 REPORT_SCHEMA,
 STUDIO_ADMITTED_CONTRACTS,
 verifySdkBindings,
} from '../tools/xrepo-sdk-bindings.mjs';
import { ROOT_ENVIRONMENT_VARIABLE } from '../tools/oaif-consumer-source.mjs';

const REPOSITORY_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const EVIDENCE_PATH = join(REPOSITORY_ROOT, 'evidence', 'xrepo-sdk-bindings-20261217.json');
const temporary = [];
const scratch = () => {
 const directory = mkdtempSync(join(tmpdir(), 'xrepo-oaif-'));
 temporary.push(directory);
 return directory;
};
after(() => { for (const directory of temporary) rmSync(directory, { recursive: true, force: true }); });

// One shared verification run over the real sibling checkout, resolved through
// the same gated path as the E03 consumer tests. Every gated test below reads
// this report; the module-level await keeps test options computable.
const verified = await verifySdkBindings();
const checkoutAvailable = verified.checkout.available;
const checkoutGate = checkoutAvailable
 ? {}
 : { skip: 'sibling OAIF checkout unresolved: ' + verified.checkout.reason };
const checkById = id => verified.checks.find(entry => entry.id === id);

// Probe a Python 3 interpreter once; JS/Python binding parity runs only when
// one exists, and is skipped (not passed) otherwise.
const pythonProbe = (() => {
 for (const candidate of ['python', 'python3', 'py']) {
  const probe = spawnSync(candidate, ['-c', 'import sys; print(sys.version_info[0])'],
   { encoding: 'utf8', timeout: 20000, windowsHide: true });
  if (!probe.error && probe.status === 0 && probe.stdout.trim() === '3') return candidate;
 }
 return null;
})();
const pythonGate = checkoutAvailable
 ? (pythonProbe ? {} : { skip: 'no Python 3 interpreter on PATH; JS/Python binding parity is unrun, not passed' })
 : checkoutGate;

test('the binding verification report is bounded, read-only and draft-level', () => {
 assert.equal(verified.schema, REPORT_SCHEMA);
 assert.match(verified.scope, /READ_ONLY/);
 assert.equal(verified.source_authority, 'zarc-labs/OAIF');
 assert.equal(verified.contract_approval, 'PENDING');
 assert.equal(verified.normative_admission, false);
 assert.equal(verified.semantic_equivalence, 'NOT ESTABLISHED OUTSIDE THE ADMITTED SUBSET');
 assert.equal(verified.acceptance, 'NOT RUN');
 assert.equal(verified.physical_qualification, 'NOT RUN');
 assert.equal(verified.pinned_revision, PINNED_OAIF_REVISION);
 assert.equal(verified.totals.checks, verified.checks.length);
 assert.equal(verified.totals.passed + verified.totals.failed + verified.totals.skipped, verified.checks.length);
 assert.equal(verified.checks.length, 10);
 for (const entry of verified.checks) {
  assert.equal(typeof entry.id, 'string');
  assert.ok(['pass', 'fail', 'skipped'].includes(entry.status));
  assert.equal(typeof entry.detail, 'string');
  assert.ok(entry.detail.length > 0);
 }
 assert.equal(verified.report_lines.length, 1);
 assert.equal(typeof verified.report_lines[0], 'string');
 // The declared binding surface and admitted contract set are stable inputs.
 assert.ok(BINDING_ARTIFACTS.includes('bindings/js/d07_model_metadata.mjs'));
 assert.ok(BINDING_ARTIFACTS.includes('bindings/generated/envelope_metadata.mjs'));
 assert.ok(BINDING_ARTIFACTS.includes('bindings/python/oaif_d07.py'));
 assert.ok(STUDIO_ADMITTED_CONTRACTS.includes('draft.oaif.observation-envelope/1'));
 for (const contract of Object.keys(CONTRACT_OPERATION_MAP)) assert.ok(STUDIO_ADMITTED_CONTRACTS.includes(contract));
 assert.equal(typeof OBSERVATION_OPERATION_NOTE, 'string');
});

test('the 2.0.0 candidate authority leg is never gated on a sibling checkout and reports the retired layout', () => {
 // Unlike every legacy leg below, this one runs with or without an OAIF checkout: it
 // compares the pinned reference document against upstream-authority digests recorded in
 // the tool. It is therefore not a silent skip and cannot be satisfied by an absent tree.
 const authority = checkById('candidate-200-authority');
 assert.ok(authority, 'the candidate-200-authority leg must always be evaluated');
 assert.equal(authority.status, 'pass');
 assert.match(authority.detail, /NOT_AUTHORIZED/);
 assert.match(authority.detail, /BLOCKED_PENDING_APPROVAL/);
 assert.equal(verified.candidate_reference.document, 'docs/oaif-2.0.0-candidate-reference.json');
 assert.equal(verified.candidate_reference.candidate_commit, '932cdee7d47ff94adbf844ca27daca90bb932a30');
 assert.equal(verified.candidate_reference.candidate_tree, '69285762bd0720a38ba51d8f2b89a501153d3cf2');
 assert.equal(verified.candidate_reference.candidate_status, 'FROZEN_REVIEW_CANDIDATE');
 assert.equal(verified.candidate_reference.consumer_cutover, 'NOT_AUTHORIZED');
 assert.equal(verified.candidate_reference.normative_admission, 'NOT_APPROVED');
 assert.equal(verified.candidate_reference.layout_disposition, 'BLOCKED_PENDING_APPROVAL');
 // The legacy pin this tool still honors is explicitly superseded, not presented as current authority.
 assert.equal(verified.candidate_reference.legacy_pin_superseded_by, 'docs/oaif-2.0.0-candidate-reference.json');
 assert.notEqual(verified.pinned_revision, verified.candidate_reference.candidate_commit);
 assert.ok(verified.candidate_reference.retired_roots_read_by_this_tool.includes('test-vectors'));
 assert.ok(verified.candidate_reference.retired_roots_read_by_this_tool.includes('candidates'));
 assert.ok(verified.candidate_reference.retired_roots_read_by_this_tool.includes('registry'));
 // Because the pinned legacy revision is not the candidate, upstream re-measure is NOT_RUN
 // unless the checkout actually sits at the candidate commit.
 assert.equal(verified.candidate_reference.upstream_remeasure,
  verified.resolved_revision === '932cdee7d47ff94adbf844ca27daca90bb932a30' ? 'RUN' : 'NOT_RUN');
});

test('the sibling checkout is gated to the pinned OAIF revision or skipped with a reason', () => {
 const checkout = verified.checkout;
 assert.equal(typeof checkout.root, 'string');
 assert.ok(['default', 'environment', 'sibling'].includes(checkout.source));
 if (!checkout.available) {
  // An unresolved sibling is a declared skip for the legacy binding legs, never an
  // empty success: the 2.0.0 candidate authority leg runs regardless and must pass on
  // the pinned upstream digests, so a missing checkout can never make the whole report
  // vacuously green.
  assert.ok(checkout.reason.length > 0);
  assert.equal(verified.totals.passed, 1);
  assert.equal(verified.totals.skipped, verified.checks.length - 1);
  assert.equal(checkById('candidate-200-authority').status, 'pass');
  assert.match(checkById('candidate-200-authority').detail, /932cdee7d47ff94adbf844ca27daca90bb932a30/);
  for (const entry of verified.checks.filter(item => item.id !== 'candidate-200-authority')) {
   assert.equal(entry.status, 'skipped');
   assert.match(entry.detail, /^BLOCKED_PENDING_APPROVAL/);
  }
  assert.match(verified.report_lines[0], /^sdk-bindings: skipped /);
  return;
 }
 assert.equal(checkout.reason, null);
 // Fail-closed pin gate: an unpinned revision must never pass.
 assert.equal(verified.resolved_revision, PINNED_OAIF_REVISION,
  'sibling OAIF checkout is at an unpinned revision; update the checkout to ' + PINNED_OAIF_REVISION + ' or re-pin after review');
 assert.equal(checkById('checkout-identity-and-pin').status, 'pass');
 assert.equal(verified.totals.failed, 0);
 assert.equal(verified.report_lines[0],
  'sdk-bindings: consumed/verified at revision ' + PINNED_OAIF_REVISION + ', draft-level, equivalence bounded to admitted subset');
});

test('the OAIF binding surface is present and the same draft vectors the Studio consumer admits are consumed', checkoutGate, () => {
 const surface = checkById('binding-surface-present');
 const vectors = checkById('draft-vector-consumption');
 const registry = checkById('registry-agreement');
 if (!checkoutAvailable) {
  assert.equal(surface.status, 'skipped');
  assert.equal(vectors.status, 'skipped');
  assert.equal(registry.status, 'skipped');
  return;
 }
 assert.equal(surface.status, 'pass');
 assert.equal(vectors.status, 'pass');
 for (const path of ['test-vectors/draft-observation-v1.json', 'test-vectors/draft-observation-envelope-v1.json', 'test-vectors/draft-resource-measurement-v1.json']) {
  assert.ok(vectors.detail.includes(path), 'vector consumption detail must name ' + path);
 }
 assert.equal(registry.status, 'pass');
 assert.ok(registry.detail.includes(String(STUDIO_ADMITTED_CONTRACTS.length)));
});

test('the envelope binding and the Studio projection agree field-for-field on the admitted subset', checkoutGate, () => {
 const agreement = checkById('envelope-field-agreement');
 if (!checkoutAvailable) {
  assert.equal(agreement.status, 'skipped');
  return;
 }
 assert.equal(agreement.status, 'pass', agreement.detail);
 // The detail must record the behavioral probe counts, not just a bare pass.
 assert.match(agreement.detail, /required-field drops refused by Studio/);
 assert.match(agreement.detail, /bound-edge probes matched integer_max=/);
 assert.match(agreement.detail, /identity-field refusals matched/);
 assert.match(agreement.detail, /draft-level, no conformance claim/);
});

test('the d07 operation catalog covers the mapped Studio-admitted contract surface', checkoutGate, async () => {
 const coverage = checkById('d07-operation-coverage');
 if (!checkoutAvailable) {
  assert.equal(coverage.status, 'skipped');
  return;
 }
 assert.equal(coverage.status, 'pass', coverage.detail);
 assert.ok(coverage.detail.includes(OBSERVATION_OPERATION_NOTE));
 // Independent assertion: import the committed binding at the pinned revision
 // and verify every mapped operation row exists.
 const d07 = await import(pathToFileURL(join(verified.checkout.root, 'bindings/js/d07_model_metadata.mjs')).href);
 const operationIds = new Set(d07.operationIds());
 assert.ok(operationIds.size > 0);
 for (const [contract, operations] of Object.entries(CONTRACT_OPERATION_MAP)) {
  for (const operation of operations) {
   assert.ok(operationIds.has(operation), 'd07 binding must expose ' + operation + ' for ' + contract);
  }
 }
});

test('the ratio-unit scales agree arithmetically with the Studio-admitted ppm bound', checkoutGate, async () => {
 const units = checkById('unit-scale-agreement');
 if (!checkoutAvailable) {
  assert.equal(units.status, 'skipped');
  return;
 }
 assert.equal(units.status, 'pass', units.detail);
 const d07 = await import(pathToFileURL(join(verified.checkout.root, 'bindings/js/d07_model_metadata.mjs')).href);
 assert.deepEqual(d07.unitScale('one'), [1n, 1n]);
 assert.deepEqual(d07.unitScale('ppm'), [1n, 1000000n]);
 // Honest bounding: measurement units absent from the d07 catalog are named,
 // never claimed.
 assert.ok(units.detail.includes('B, uJ absent') || units.detail.includes('ns present'));
 assert.match(units.detail, /no equivalence claimed for absent units/);
});

test('the experimental one-to-many-delivery contract byte-pins to the manifest the Studio consumer projects', checkoutGate, () => {
 const delivery = checkById('delivery-experimental-pin');
 if (!checkoutAvailable) {
  assert.equal(delivery.status, 'skipped');
  return;
 }
 assert.equal(delivery.status, 'pass', delivery.detail);
 assert.match(delivery.detail, /sha256/);
 // Independent spot check: recompute the digest from the checkout bytes and
 // compare against the manifest row the Studio consumer projects.
 const manifestPath = join(verified.checkout.root, 'candidates', '0.1.0-candidate.1', 'manifest.json');
 const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
 assert.equal(manifest.schema, 'oaif.review-candidate/1');
 assert.equal(manifest.normative_admission, false);
 const row = manifest.contracts.find(contract => contract.id === 'synthetic.one-to-many-delivery/1');
 assert.ok(row && row.path === 'delivery.json');
 const bytes = readFileSync(join(verified.checkout.root, 'candidates', '0.1.0-candidate.1', 'delivery.json'));
 assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256);
 assert.equal(JSON.parse(bytes.toString('utf8')).properties.schema.const, 'synthetic.one-to-many-delivery/1');
});

test('malformed vectors and unknown binding lookups fail closed at both layers', checkoutGate, async () => {
 const refusals = checkById('fail-closed-refusals');
 if (!checkoutAvailable) {
  assert.equal(refusals.status, 'skipped');
  return;
 }
 assert.equal(refusals.status, 'pass', refusals.detail);
 // Independent fail-closed probes through the real Studio consumer.
 const envelopePath = 'test-vectors/draft-observation-envelope-v1.json';
 const malformed = { contract: 'draft.oaif.observation-envelope/1', revision: '1.0.0', status: 'REVIEW_ONLY', vectors: [{ id: 'probe', expected: true, record: { contract: 'draft.oaif.observation-envelope/1' } }] };
 const consumer = createOaifConsumer({ read: async path => path === envelopePath ? { status: 'available', text: JSON.stringify(malformed) } : { status: 'unavailable', reason: 'probe' } });
 const report = await consumer.consume();
 const artifact = report.areas.flatMap(area => area.artifacts).find(item => item.path === envelopePath);
 assert.equal(artifact.status, 'refused');
 // Unknown d07 lookups refuse rather than invent data.
 const d07 = await import(pathToFileURL(join(verified.checkout.root, 'bindings/js/d07_model_metadata.mjs')).href);
 assert.equal(d07.unitScale('missing-unit'), null);
 assert.equal(d07.recordFields('portable-types-1', 'missing-type'), null);
 assert.equal(d07.typeKind('portable-types-1', 'missing-type'), null);
 assert.throws(() => d07.modelFormat('missing-model'));
});

test('the Python binding agrees with the JavaScript binding at the pinned revision', pythonGate, () => {
 // The interpreter is probed once at module load; an absent interpreter is an
 // explicit skip (parity unrun), never a pass.
 const script = [
  'import json, sys',
  'sys.path.insert(0, ' + JSON.stringify(join(verified.checkout.root, 'bindings/python').split('\\').join('/')) + ')',
  'import oaif_d07',
  'print(json.dumps({',
  ' "generator": oaif_d07.METADATA["generator"],',
  ' "model_keys": list(oaif_d07.MODEL_KEYS),',
  ' "operation_ids": oaif_d07.operation_ids(),',
  ' "contract_ids": oaif_d07.contract_ids(),',
  ' "unit_count": len(oaif_d07.units()),',
  ' "one_scale": list(oaif_d07.unit_scale("one")),',
  ' "ppm_scale": list(oaif_d07.unit_scale("ppm")),',
  ' "format": oaif_d07.model_format("portable-types-1"),',
  ' "quality_members": oaif_d07.enum_members("portable-types-1", "quality"),',
  '}))',
 ].join('\n');
 const run = spawnSync(pythonProbe, ['-I', '-B', '-c', script],
  { encoding: 'utf8', timeout: 60000, maxBuffer: 1024 * 1024, windowsHide: true });
 assert.equal(run.status, 0, run.stderr);
 assert.ok(run.stdout.length < 65536, 'parity output stayed within the bound');
 const fromPython = JSON.parse(run.stdout);

 const d07Promise = import(pathToFileURL(join(verified.checkout.root, 'bindings/js/d07_model_metadata.mjs')).href);
 // The runner is synchronous here, so resolve the JS side with the same values
 // the tool already verified; use a bounded spawn-free comparison instead.
 return d07Promise.then(d07 => {
  assert.deepEqual(fromPython, {
   generator: d07.metadata().generator,
   model_keys: d07.modelKeys,
   operation_ids: d07.operationIds(),
   contract_ids: d07.contractIds(),
   unit_count: d07.units().length,
   one_scale: [...d07.unitScale('one')].map(Number),
   ppm_scale: [...d07.unitScale('ppm')].map(Number),
   format: d07.modelFormat('portable-types-1'),
   quality_members: d07.enumMembers('portable-types-1', 'quality'),
  });
  // The Python binding is review-only too: no admission or acceptance claim.
  assert.equal(fromPython.generator, 'model-metadata/1');
 });
});

test('an absent checkout skips every legacy check with a blocked reason instead of failing', async () => {
 const absent = await verifySdkBindings({ env: { [ROOT_ENVIRONMENT_VARIABLE]: join(scratch(), 'absent') } });
 assert.equal(absent.checkout.available, false);
 // Nine legacy legs are skipped; the 2.0.0 candidate authority leg always runs and must pass
 // on the pinned upstream digests, so an absent checkout is never a wholly vacuous report.
 assert.equal(absent.totals.skipped, 9);
 assert.equal(absent.totals.failed, 0);
 assert.equal(absent.totals.passed, 1);
 assert.equal(absent.checks.find(e => e.id === 'candidate-200-authority').status, 'pass');
 for (const entry of absent.checks.filter(e => e.id !== 'candidate-200-authority')) {
  assert.match(entry.detail, /^BLOCKED_PENDING_APPROVAL/);
 }
 assert.match(absent.report_lines[0], /^sdk-bindings: skipped /);
 assert.match(absent.report_lines[0], new RegExp(ROOT_ENVIRONMENT_VARIABLE));
 assert.equal(absent.normative_admission, false);
 assert.equal(absent.contract_approval, 'PENDING');
 assert.equal(absent.candidate_reference.layout_disposition, 'BLOCKED_PENDING_APPROVAL');
 assert.equal(absent.candidate_reference.upstream_remeasure, 'NOT_RUN');
});

test('a checkout at an unpinned revision fails closed and never evaluates bindings', async () => {
 const root = scratch();
 mkdirSync(root, { recursive: true });
 const git = args => spawnSync('git', ['-C', root, ...args], { stdio: 'ignore' });
 git(['init']);
 git(['-c', 'user.name=OAIF Test', '-c', 'user.email=oaif-test@example.invalid', 'commit', '--allow-empty', '-m', 'fixture']);
 git(['remote', 'add', 'origin', 'https://github.com/zarc-labs/OAIF.git']);
 const mismatched = await verifySdkBindings({ env: { [ROOT_ENVIRONMENT_VARIABLE]: root } });
 assert.equal(mismatched.checkout.available, true);
 assert.notEqual(mismatched.resolved_revision, PINNED_OAIF_REVISION);
 assert.equal(mismatched.totals.failed, 1);
 assert.equal(mismatched.totals.passed, 1);
 assert.equal(mismatched.totals.skipped, 8);
 assert.equal(mismatched.checks.find(e => e.id === 'candidate-200-authority').status, 'pass');
 const pin = mismatched.checks.find(entry => entry.id === 'checkout-identity-and-pin');
 assert.equal(pin.status, 'fail');
 assert.match(pin.detail, /fail-closed/);
 assert.match(mismatched.report_lines[0], /^sdk-bindings: refused at revision /);
});

test('the command line report skips cleanly on an unresolved checkout', () => {
 const run = spawnSync(process.execPath, ['tools/xrepo-sdk-bindings.mjs'],
  { cwd: REPOSITORY_ROOT, encoding: 'utf8', timeout: 120000, env: { ...process.env, [ROOT_ENVIRONMENT_VARIABLE]: join(scratch(), 'absent') } });
 assert.equal(run.status, 0, run.stderr);
 const report = JSON.parse(run.stdout);
 assert.equal(report.totals.skipped, 9);
 assert.equal(report.totals.passed, 1, 'the 2.0.0 candidate authority leg must run without a checkout');
 assert.match(report.report_lines[0], /^sdk-bindings: skipped /);
});

test('the committed evidence artifact records the acceptance report line at the pinned revision', () => {
 const evidence = JSON.parse(readFileSync(EVIDENCE_PATH, 'utf8'));
 assert.equal(evidence.schema, REPORT_SCHEMA);
 assert.match(evidence.scope, /READ_ONLY/);
 assert.equal(evidence.normative_admission, false);
 assert.equal(evidence.contract_approval, 'PENDING');
 assert.equal(evidence.acceptance, 'NOT RUN');
 assert.equal(evidence.pinned_revision, PINNED_OAIF_REVISION);
 assert.equal(evidence.resolved_revision, PINNED_OAIF_REVISION);
 assert.equal(evidence.totals.failed, 0);
 assert.ok(evidence.report_lines.includes(
  'sdk-bindings: consumed/verified at revision ' + PINNED_OAIF_REVISION + ', draft-level, equivalence bounded to admitted subset'));
});

// --- The retired layout, measured from an in-repo document (2026-12-19) ------
// The delivery-experimental-pin leg above reads candidates/0.1.0-candidate.1/
// out of a SIBLING checkout, so it can only run at the legacy pinned revision.
// That is a real dependency and it is recorded here rather than left implicit:
// the retired tree is absent from OAIF main and absent from the frozen candidate,
// so no sibling checkout can supply it at either revision. The fact below is
// checked against docs/oaif-2.0.0-candidate-reference.json, which is committed in
// this repository, so the check never depends on a sibling and never vacuously
// passes on a machine that happens to lack one.

test('the retired 0.1.0 candidate layout is recorded absent without consulting a sibling checkout', t => {
 const document = join(REPOSITORY_ROOT, 'docs', 'oaif-2.0.0-candidate-reference.json');
 if (!existsSync(document)) {
  // An explicit skip with a stated reason, never a bare early return that reads
  // as a pass: the retired-layout fact is unrun here, not satisfied.
  t.skip('docs/oaif-2.0.0-candidate-reference.json is absent in this checkout; the retired-layout fact is UNRUN, not passed');
 }
 const reference = JSON.parse(readFileSync(document, 'utf8'));
 const retired = reference.retired_candidate_layout;
 assert.ok(retired, 'the reference document must record the retired candidate layout');
 // Positive control: the document really parsed and really lists a populated tree,
 // so the absent list below is not an artefact of reading an empty object.
 assert.ok(Array.isArray(retired.present_top_level_paths) && retired.present_top_level_paths.length > 0);
 assert.ok(retired.present_top_level_paths.includes('governance'));
 assert.equal(retired.retired_pin.candidate_version, '0.1.0-candidate.1');
 assert.equal(retired.retired_pin.manifest_path, 'candidates/0.1.0-candidate.1/manifest.json');
 assert.equal(retired.retired_pin.status, 'RETIRED_ABSENT_FROM_CANDIDATE_TREE');
 assert.equal(retired.retired_pin.ancestor_of_candidate_commit, true);
 for (const path of ['candidates', 'conformance', 'test-vectors', 'registry']) {
  assert.ok(retired.absent_top_level_paths.includes(path), path + ' must be recorded absent from the candidate tree');
  assert.ok(!retired.present_top_level_paths.includes(path), path + ' must not also be recorded present');
 }
 // The recorded dispositions are the recorded upstream ones. Nothing here implies
 // approval: upstream still says NOT_APPROVED / NOT_AUTHORIZED, byte-identically
 // at the freeze and at main (measured 2026-12-19).
 assert.equal(reference.candidate_commit, '932cdee7d47ff94adbf844ca27daca90bb932a30');
 assert.equal(reference.consumer_disposition.consumer_cutover, 'NOT_AUTHORIZED');
 assert.equal(reference.consumer_disposition.normative_admission, 'NOT_APPROVED');
 assert.equal(reference.consumer_disposition.independent_review, 'NOT_RUN');
 assert.equal(reference.release_gates_record.gates.consumer_cutover, 'NOT_AUTHORIZED');
 assert.equal(reference.release_gates_record.gates.normative_admission, 'NOT_APPROVED');
 assert.equal(reference.release_gates_record.gates.release_authorization, 'NOT_GRANTED');
 // The retired pin this suite still honors is a different revision from the candidate.
 assert.notEqual(retired.retired_pin.candidate_commit, reference.candidate_commit);
 assert.notEqual(PINNED_OAIF_REVISION, reference.candidate_commit);
});