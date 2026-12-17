/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectLifecycle,compareLifecycle} from '../diagnostics/lifecycle.mjs';
// Synthetic parser vectors only; no native execution or acceptance is claimed.
function report(profile='native-service'){
 const native=profile==='native-service';
 return {version:1,profile,mode:'native-host',origin:native?'fresh-native-core-scenario':'fresh-native-host-guest-scenario',sourceRevision:'a'.repeat(40),studioRevision:'b'.repeat(40),providerSha256:'c'.repeat(64),acceptance:'NOT RUN',omissionReason:null,frames:Array.from({length:3},(_,i)=>native?{sequence:i,controller_epoch:1,guest_epoch:i?2:1,session:i!==1,snapshot:i!==1,availability_mask:3,service_available:i!==1,restarts:i?1:0,service_expiries:i?1:0}:{sequence:i,a_epoch:1,b_epoch:i?2:1,a_available:i!==2,b_available:true,b_observed_value:10752})};
}
test('native-service changes retain source identity and do not infer physical health',()=>{
 const input=report(),r=inspectLifecycle(input);
 assert.deepEqual(r.events.filter(e=>e.field==='service_available').map(e=>[e.sequence,e.before,e.after]),[[1,true,false],[2,false,true]]);
 assert.equal(r.latest.guest_epoch,2);assert.equal(r.physicalHealth,'UNKNOWN');assert.equal(r.writeAuthority,false);assert.equal(r.acceptance,'NOT RUN');assert.equal(r.providerSha256,input.providerSha256);assert.deepEqual(r,inspectLifecycle(input));
 r.frames[0].session=false;assert.equal(input.frames[0].session,true);assert.equal(r.latest.session,true);
});
test('host pair preserves the observed value and refuses unavailable interpretations',()=>{
 const r=inspectLifecycle(report('host-guest-pair'));
 assert.equal(r.latest.b_observed_value,10752);assert.equal(r.latest.a_available,false);assert.ok(r.unavailable.includes('service-session'));assert.equal(r.dtcStatus,'UNAVAILABLE');
});
test('invalid provenance, shape, ordering, types and bounds are rejected',()=>{
 for(const mutate of [r=>r.acceptance='PASS',r=>r.origin='recorded-replay',r=>r.providerSha256='bad',r=>r.mode='emulated',r=>r.extra=true,r=>r.frames.push(r.frames[0]),r=>delete r.frames[1],r=>r.frames[1].sequence=0,r=>r.frames[1].guest_epoch=-1,r=>r.frames[2].guest_epoch=1,r=>r.frames[1].service_available=1,r=>r.frames[1].availability_mask=2**32,r=>r.frames[1].extra=true]){
  const r=report();mutate(r);assert.throws(()=>inspectLifecycle(r),TypeError);
 }
});
test('comparison is deterministic and does not imply equivalent configurations',()=>{
 const a=report(),b=report();b.providerSha256='d'.repeat(64);b.frames[2].service_available=false;
 const r=compareLifecycle(a,b);assert.equal(r.result,'DIFFERENT_OBSERVATIONS');assert.deepEqual(r.changes,[{sequence:2,field:'service_available',before:true,after:false}]);assert.equal(r.right.providerSha256,b.providerSha256);assert.equal(r.acceptance,'NOT RUN');assert.equal(compareLifecycle(a,a).result,'MATCHING_OBSERVATIONS');assert.throws(()=>compareLifecycle(a,report('host-guest-pair')),TypeError);
});
