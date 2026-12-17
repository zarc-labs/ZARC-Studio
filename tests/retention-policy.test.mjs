// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DAY_MS,assessExpiry} from '../lab/retention-policy.mjs';
const record={data_class:'runtime-observations',retention_start_ms:0,active:false,
 required_evidence:false,legal_hold:false};
const rule={data_class:'runtime-observations',minimum_days:1,maximum_days:7,
 retention_days:3,approval_ref:'fixture-only'};
test('CR-006 expiry boundary is a candidate only',()=>{
 assert.equal(assessExpiry(rule,record,3*DAY_MS-1).reason,'NOT_EXPIRED');
 assert.deepEqual(assessExpiry(rule,record,3*DAY_MS),{decision:'DISPOSAL_CANDIDATE',
  reason:'EXPIRED',deletion_authority:false,external_transfer_authority:false});
});
test('CR-006 preserves holds, active records and required evidence',()=>{
 assert.equal(assessExpiry(null,record,9*DAY_MS).reason,'POLICY_UNAVAILABLE');
 for(const flag of ['legal_hold','required_evidence','active']){
  const r=assessExpiry(rule,{...record,[flag]:true},9*DAY_MS);
  assert.equal(r.decision,'RETAIN');assert.equal(r.reason,flag.toUpperCase());
 }
});
test('CR-006 rejects invalid classes, times and policy bounds',()=>{
 for(const invalid of [{...rule,retention_days:8},{...rule,approval_ref:''},
  {...rule,minimum_days:true},{...rule,data_class:'evidence-records'}]){
  assert.throws(()=>assessExpiry(invalid,record,DAY_MS),/invalid retention rule/);
 }
 assert.throws(()=>assessExpiry(rule,{...record,data_class:'unknown'},DAY_MS),/invalid or unclassified/);
 assert.throws(()=>assessExpiry(rule,{...record,retention_start_ms:2*DAY_MS},DAY_MS),/invalid or unclassified/);
});
