/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectLifecycle,compareLifecycle,coordinateMultiEcuDebug,recoverDebugState} from '../diagnostics/lifecycle.mjs';

function report(profile='native-service'){
 const native=profile==='native-service';
 return {version:1,profile,mode:'native-host',origin:native?'fresh-native-core-scenario':'fresh-native-host-guest-scenario',sourceRevision:'a'.repeat(40),studioRevision:'b'.repeat(40),providerSha256:'c'.repeat(64),acceptance:'NOT RUN',omissionReason:null,frames:Array.from({length:3},(_,i)=>native?{sequence:i,controller_epoch:1,guest_epoch:i?2:1,session:i!==1,snapshot:i!==1,availability_mask:3,service_available:i!==1,restarts:i?1:0,service_expiries:i?1:0}:{sequence:i,a_epoch:1,b_epoch:i?2:1,a_available:i!==2,b_available:true,b_observed_value:10752})};
}

test('multi-ECU debug coordination validates session population and profile consistency',()=>{
 const session1=report('native-service'),session2=report('native-service');
 const coordination=coordinateMultiEcuDebug([session1,session2]);
 assert.equal(coordination.schema,'zarc-studio.multi-ecu-debug-coordination/1');
 assert.equal(coordination.profile,'native-service');
 assert.equal(coordination.sessionCount,2);
 assert.equal(coordination.sessions.length,2);
 assert.equal(coordination.classification,'HISTORICAL_OBSERVATION_AGGREGATION_ONLY');
 assert.equal(coordination.execution,'NOT RUN');
 assert.equal(coordination.writeAuthority,false);
 assert.equal(coordination.acceptance,'NOT RUN');
 assert.equal(coordination.sessions[0].sourceRevision,'a'.repeat(40));
 assert.equal(coordination.sessions[1].providerSha256,'c'.repeat(64));
});

test('multi-ECU coordination rejects empty, oversized, and inconsistent profiles',()=>{
 assert.throws(()=>coordinateMultiEcuDebug([]),/Invalid multi-ECU debug session population/);
 assert.throws(()=>coordinateMultiEcuDebug(Array(9).fill(report())),/Invalid multi-ECU debug session population/);
 assert.throws(()=>coordinateMultiEcuDebug([report('native-service'),report('host-guest-pair')]),/same profile/);
});

test('debug state recovery does not claim unverified native state restoration',()=>{
 const session=report('native-service');
 const snapshot={state:'STOPPED',breakpoints:[1,2,3],variables:{x:10,y:20}};
 const recovered=recoverDebugState(session,snapshot);
 assert.equal(recovered.schema,'zarc-studio.debug-state-recovery/1');
 assert.equal(recovered.profile,'native-service');
 assert.equal(recovered.sourceRevision,'a'.repeat(40));
 assert.equal(recovered.snapshotAccepted,false);
 assert.equal(recovered.recovery,'NOT RUN');
 assert.equal(recovered.reason,'NO_ADMITTED_DEBUG_CHECKPOINT_CONTRACT');
 assert.equal(recovered.writeAuthority,false);
 assert.equal(recovered.acceptance,'NOT RUN');
});

test('debug state recovery rejects invalid session and snapshot',()=>{
 const session=report('native-service');
 assert.throws(()=>recoverDebugState(null,{}),/Invalid debug session/);
 assert.throws(()=>recoverDebugState(session,null),/Invalid state snapshot/);
 assert.throws(()=>recoverDebugState('not-an-object',{}),/Invalid debug session/);
});