/* SPDX-License-Identifier: Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildHostSupportMatrix,readHostSupportMatrix,HOST_MATRIX_INPUTS} from '../tools/host-support-matrix.mjs';
const source=()=>HOST_MATRIX_INPUTS.map(path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url),'utf8')));
test('CTL-011/012 reports six candidate hosts without inventing support or hardware limits',()=>{
 const [direction,stack]=source(),before=JSON.stringify([direction,stack]);
 const first=buildHostSupportMatrix(direction,stack);
 assert.equal(first.profiles.length,6);
 assert.equal(first.qualifiedHosts,0);
 assert.equal(first.unqualifiedHosts,6);
 assert.deepEqual(first,buildHostSupportMatrix(direction,stack));
 assert.deepEqual(readHostSupportMatrix(),readHostSupportMatrix());
 assert.deepEqual(Object.keys(readHostSupportMatrix().inputSha256),HOST_MATRIX_INPUTS);
 for(const digest of Object.values(readHostSupportMatrix().inputSha256))assert.match(digest,/^[a-f0-9]{64}$/);
 for(const row of first.profiles){
  assert.equal(row.support,'NOT QUALIFIED');
  assert.equal(row.minimum_ram_bytes,null);
  assert.ok(row.unallocated.includes('minimum_ram_bytes'));
  assert.equal(row.evidence,null);
 }
 assert.equal(first.profiles[0].os_release,direction.candidate_host_matrix[0].os_release);
 assert.equal(JSON.stringify([direction,stack]),before);
});
test('candidate projection refuses missing, duplicated, misallocated and prematurely qualified hosts',()=>{
 const cases=[
  [d=>d.candidate_host_matrix.pop(),/Incomplete/],
  [d=>d.candidate_host_matrix[1].id='HOST-1',/Duplicate/],
  [d=>d.candidate_host_matrix[1].architecture='x86-64',/Unexpected/],
  [d=>d.candidate_host_matrix[0].qualification='QUALIFIED',/Changed host evidence/],
  [d=>d.candidate_host_matrix[0].evidence='unreviewed',/Changed host evidence/],
  [d=>d.candidate_host_matrix[0].minimum_ram_bytes=-1,/Invalid host resource/],
  [d=>delete d.candidate_host_matrix[0].network_cache_policy,/Invalid host row fields/],
  [(d,s)=>s.qualification.hostMatrix='QUALIFIED',/Platform stack has changed/]
 ];
 for(const [mutate,message] of cases){
  const values=source();mutate(...values);
  assert.throws(()=>buildHostSupportMatrix(...values),message);
 }
});
