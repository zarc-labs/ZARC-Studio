/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Headless runner tests (mission §41, W3-TESTING). These assert that the runner
   derives its campaign from the published contract table (so it cannot drift),
   executes each generated case for real (basis 'measured'), accounts the result
   honestly, and reports requirement coverage as not assessed rather than
   implying a percentage it never measured. Output writing uses a temp dir and is
   cleaned up. No tolerance is widened to hide behaviour. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PAYLOAD_SCHEMAS,IPC_METHODS} from '../core/contracts.mjs';
import {CAMPAIGN_ID,CAMPAIGN_SCHEMA,buildContractDescriptor,runCase,runCampaign} from '../tools/w3-test-run.mjs';

test('the contract descriptor is derived from the published payload tables', () => {
 const descriptor = buildContractDescriptor();
 assert.equal(descriptor.id, CAMPAIGN_ID);
 assert.equal(descriptor.schema, CAMPAIGN_SCHEMA);
 // One unit per admitted native method, read straight from the contract module.
 assert.equal(descriptor.units.length, IPC_METHODS.length);
 for (const method of IPC_METHODS) {
  const unit = descriptor.units.find(u => u.id === method);
  assert.ok(unit, 'descriptor carries a unit for '+method);
  assert.deepEqual(unit.required, [...PAYLOAD_SCHEMAS[method].required]);
  assert.deepEqual(unit.optional, [...PAYLOAD_SCHEMAS[method].optional]);
 }
});

test('runCase executes a real validator call and marks it measured', () => {
 // A reject-unknown case for a method that refuses unknown fields passes when the
 // validator throws.
 const reject = runCase({assertion: {type: 'payload-rejects-unknown', detail: {unit: 'saveProject'}}});
 assert.equal(reject.state, 'passed');
 assert.match(reject.detail, /refused the payload/);
 // An accept-empty case for a method with no required fields passes when the
 // validator admits an empty payload.
 const accept = runCase({assertion: {type: 'payload-accepts-empty', detail: {unit: 'chooseProject'}}});
 assert.equal(accept.state, 'passed');
 assert.match(accept.detail, /accepted the empty payload/);
 // An accept-empty case for a method that requires a field fails honestly.
 const wrongAccept = runCase({assertion: {type: 'payload-accepts-empty', detail: {unit: 'saveProject'}}});
 assert.equal(wrongAccept.state, 'failed');
 // An unknown assertion type errors rather than passing.
 const unknown = runCase({assertion: {type: 'not-a-type', detail: {unit: 'saveProject'}}});
 assert.equal(unknown.state, 'errored');
});

test('runCampaign executes every case for real and accounts it honestly', () => {
 const result = runCampaign();
 assert.equal(result.campaignId, CAMPAIGN_ID);
 // 12 methods -> 12 reject-unknown cases plus one case per method (accept-empty
 // or reject-missing-required) -> 24 total, all scheduled and complete.
 assert.equal(result.generated, 24);
 assert.equal(result.scheduled, 24);
 assert.equal(result.deferred, 0);
 assert.equal(result.complete, true);
 assert.equal(result.execution.total, 24);
 assert.equal(result.execution.totals.failed, 0);
 assert.equal(result.execution.totals.errored, 0);
 assert.equal(result.execution.totals.passed, 24);
 // Every outcome is measured: it came from a real validator call.
 assert.deepEqual(result.execution.byBasis, {measured: 24});
 // Coverage is honest: no requirement linkage -> not assessed, never a number.
 assert.equal(result.coverage.total, 0);
 assert.equal(result.coverage.verifiedRatio, null);
 assert.match(result.coverage.ratioNote, /coverage is not assessed/);
 // Evidence does not assert source digests.
 assert.equal(result.evidence.provenance.sourceDigestsAsserted, false);
});

test('the rendered reports are deterministic across runs', () => {
 const a = runCampaign();
 const b = runCampaign();
 assert.equal(a.markdown, b.markdown);
 assert.equal(a.json, b.json);
});

test('runCampaign writes report, JSON and evidence to an output directory', () => {
 const dir = mkdtempSync(join(tmpdir(), 'w3-test-run-'));
 try {
  const result = runCampaign({out: dir});
  assert.equal(result.writtenTo, dir);
  assert.ok(existsSync(join(dir, 'report.md')));
  assert.ok(existsSync(join(dir, 'report.json')));
  assert.ok(existsSync(join(dir, 'evidence.json')));
  const md = readFileSync(join(dir, 'report.md'), 'utf8');
  assert.equal(md, result.markdown);
  const doc = JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8'));
  assert.equal(doc.campaignId, CAMPAIGN_ID);
  const evidence = JSON.parse(readFileSync(join(dir, 'evidence.json'), 'utf8'));
  assert.equal(evidence.provenance.sourceDigestsAsserted, false);
 } finally {
  rmSync(dir, {recursive: true, force: true});
 }
});

test('a budget that truncates the campaign is reported as deferred', () => {
 const result = runCampaign({maxCases: 5});
 assert.equal(result.scheduled, 5);
 assert.equal(result.deferred, 24 - 5);
 assert.equal(result.complete, false);
 assert.equal(result.execution.total, 5);
});