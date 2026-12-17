// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reportHostSupport,readHostSupport} from '../tools/host-support-matrix.mjs';

const read=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url),'utf8'));
const direction=()=>read('docs/governance/cr-011-host-support-direction.json');
const stack=()=>read('architecture/platform-stack.json');

test('CTL-012 publishes a deterministic inventory without claiming platform qualification',()=>{
 const first=readHostSupport();
 assert.deepEqual(first,readHostSupport());
 assert.equal(first.hosts.length,6);
 assert.equal(first.qualifiedHosts,0);
 assert.equal(first.selection,'browser-node-loopback');
 assert.ok(first.hosts.every(row=>row.missing.includes('evidence')&&row.qualification==='NOT ASSESSED'));
});
test('CTL-012 refuses incomplete, duplicate, or unreviewed host claims',()=>{
 for(const mutate of [
  x=>x.candidate_host_matrix.pop(),
  x=>x.candidate_host_matrix[1].architecture=x.candidate_host_matrix[0].architecture,
  x=>x.candidate_host_matrix[1].id=x.candidate_host_matrix[0].id,
  x=>x.candidate_host_matrix[0].qualification='QUALIFIED',
  x=>delete x.candidate_host_matrix[0].evidence
 ]){
  const x=direction();mutate(x);
  assert.throws(()=>reportHostSupport(x,stack()));
 }
 const changed=stack();changed.qualification.hostMatrix='QUALIFIED';
 assert.throws(()=>reportHostSupport(direction(),changed),/fresh qualification review/);
});

test('CTL-011/012 preserves actual allocations, source hashes and deterministic order',()=>{
 const d=direction(),s=stack(),before=JSON.stringify([d,s]);
 const report=reportHostSupport(d,s);
 assert.deepEqual(report,reportHostSupport({...d,candidate_host_matrix:d.candidate_host_matrix.slice().reverse()},s));
 assert.equal(report.unqualifiedHosts,6);
 assert.equal(JSON.stringify([d,s]),before);
 assert.ok(report.hosts.every(row=>row.support==='NOT QUALIFIED'&&row.allocations.minimum_ram_bytes===null&&row.missing.includes('minimum_ram_bytes')));
 assert.equal(report.hosts[0].osRelease,d.candidate_host_matrix[0].os_release);
 const hashes=readHostSupport().inputSha256;
 assert.deepEqual(Object.keys(hashes),['docs/governance/cr-011-host-support-direction.json','architecture/platform-stack.json']);
 for(const digest of Object.values(hashes))assert.match(digest,/^[a-f0-9]{64}$/);
});
test('CTL-011/012 refuses false qualification, invalid minima and malformed identity digests',()=>{
 for(const [mutate,pattern] of [
  [d=>d.candidate_host_matrix[0].minimum_ram_bytes=-1,/Invalid host resource/],
  [d=>d.candidate_host_matrix[0].configuration_sha256='bad',/Invalid host digest/],
  [d=>d.candidate_host_matrix[0].evidence='unreviewed',/Host verdict/],
  [d=>d.acceptance='PASS',/fresh qualification review/]
 ]){
  const d=direction();mutate(d);assert.throws(()=>reportHostSupport(d,stack()),pattern);
 }
});
