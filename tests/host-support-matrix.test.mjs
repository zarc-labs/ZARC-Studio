// SPDX-License-Identifier: Apache-2.0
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
