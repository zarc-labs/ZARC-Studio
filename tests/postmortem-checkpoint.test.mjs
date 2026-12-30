/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {captureVirtualDebugCheckpoint,validateCheckpointCleanup,verifyCheckpointArtifacts,refuseNonVirtualTarget,CHECKPOINT_SCHEMA} from '../lab/debug-checkpoints.mjs';
import {recoverDebugState} from '../diagnostics/lifecycle.mjs';

const session=()=>({version:1,profile:'native-service',mode:'native-host',origin:'fresh-native-core-scenario',sourceRevision:'a'.repeat(40),studioRevision:'b'.repeat(40),providerSha256:'c'.repeat(64),acceptance:'NOT RUN',omissionReason:null,frames:Array.from({length:3},(_,i)=>({sequence:i,controller_epoch:1,guest_epoch:i?2:1,session:i!==1,snapshot:i!==1,availability_mask:3,service_available:i!==1,restarts:i?1:0,service_expiries:i?1:0}))});
const artifacts=()=>({'state.json':new TextEncoder().encode('{"x":1}'),'mem.bin':new Uint8Array([1,2,3,255])});
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

const verifiedCheckpoint=async()=>{
 const checkpoint=await captureVirtualDebugCheckpoint({profile:'native-service',checkpointId:'cp-029',state:'stopped-at-breakpoint',stopReason:'breakpoint hit on virtual surface',artifacts:[{name:'state.json',bytes:artifacts()['state.json']},{name:'mem.bin',bytes:artifacts()['mem.bin']}]});
 assert.equal(checkpoint.schema,CHECKPOINT_SCHEMA);
 assert.equal(checkpoint.targetClass,'virtual');
 assert.equal(checkpoint.cleanupVerification,'PENDING');
 const pinned=checkpoint.artifacts.find(a=>a.name==='state.json');
 assert.equal(pinned.sha256,sha256(artifacts()['state.json']));
 return validateCheckpointCleanup(checkpoint,{cleanupPerformed:true,residualState:'NONE',verification:'CONFIRMED'});
};

test('DBG-029 a virtual checkpoint pins SHA-256 artifacts and admits cleanup validation',async()=>{
 const checkpoint=await captureVirtualDebugCheckpoint({profile:'native-service',checkpointId:'cp-1',state:'terminated',stopReason:'halt',artifacts:[{name:'a.bin',bytes:new Uint8Array([9])}]});
 assert.deepEqual(checkpoint.artifacts.map(a=>a.name),['a.bin']);
 assert.equal(checkpoint.artifacts[0].sha256,sha256(new Uint8Array([9])));
 assert.equal(checkpoint.artifacts[0].sizeBytes,1);
 const cleaned=validateCheckpointCleanup(checkpoint,{cleanupPerformed:true,residualState:'NONE',verification:'CONFIRMED'});
 assert.equal(cleaned.cleanupVerification,'VERIFIED');
 const verification=await verifyCheckpointArtifacts(cleaned,{'a.bin':new Uint8Array([9])});
 assert.equal(verification.verified,true);
 assert.equal(verification.schema,'zarc-studio.checkpoint-verification/1');
});

test('DBG-029 cleanup validation stays PENDING with a stated reason until cleanup is validated',async()=>{
 const checkpoint=await captureVirtualDebugCheckpoint({profile:'native-service',checkpointId:'cp-2',state:'manual-halt',stopReason:'operator halt',artifacts:[{name:'a.bin',bytes:new Uint8Array([1])}]});
 assert.deepEqual(validateCheckpointCleanup(checkpoint,{cleanupPerformed:false,residualState:'NONE',verification:'CONFIRMED'}),{cleanupVerification:'PENDING',reason:'CLEANUP_NOT_PERFORMED'});
 assert.deepEqual(validateCheckpointCleanup(checkpoint,{cleanupPerformed:true,residualState:'HEAP',verification:'CONFIRMED'}),{cleanupVerification:'PENDING',reason:'RESIDUAL_STATE_REMAINS'});
 assert.deepEqual(validateCheckpointCleanup(checkpoint,{cleanupPerformed:true,residualState:'NONE',verification:'ASSUMED'}),{cleanupVerification:'PENDING',reason:'CLEANUP_VERIFICATION_NOT_CONFIRMED'});
 assert.throws(()=>validateCheckpointCleanup(checkpoint,{cleanupPerformed:true}),/cleanupPerformed/);
});

test('DBG-029 artifact re-verification refuses altered, missing or extra artifacts',async()=>{
 const checkpoint=await captureVirtualDebugCheckpoint({profile:'native-service',checkpointId:'cp-3',state:'watchdog',stopReason:'watchdog',artifacts:[{name:'a.bin',bytes:new Uint8Array([1,2])}]});
 await assert.rejects(()=>verifyCheckpointArtifacts(checkpoint,{'a.bin':new Uint8Array([1,3])}),/digest mismatch/);
 await assert.rejects(()=>verifyCheckpointArtifacts(checkpoint,{}),/does not match the pinned artifact set/);
 await assert.rejects(()=>verifyCheckpointArtifacts(checkpoint,{'a.bin':new Uint8Array([1,2]),'extra.bin':new Uint8Array([0])}),/does not match the pinned artifact set/);
 await assert.rejects(()=>verifyCheckpointArtifacts(checkpoint,{'a.bin':new Uint8Array([1,2,3])}),/size does not match/);
});

test('DBG-029 physical targets are refused by the checkpoint contract with a stated reason',async()=>{
 assert.deepEqual(refuseNonVirtualTarget('physical'),{admitted:false,targetClass:'physical',reason:'CHECKPOINT_CONTRACT_ADMITTED_FOR_VIRTUAL_TARGETS_ONLY'});
 await assert.rejects(()=>captureVirtualDebugCheckpoint({profile:'p',checkpointId:'cp',targetClass:'physical',state:'terminated',stopReason:'x',artifacts:[{name:'a',bytes:new Uint8Array([1])}]}),/physical or unknown target class is refused/);
 await assert.rejects(()=>captureVirtualDebugCheckpoint({profile:'p',checkpointId:'cp',targetClass:'emulated',state:'terminated',stopReason:'x',artifacts:[{name:'a',bytes:new Uint8Array([1])}]}),/refused/);
});

test('DBG-029 recoverDebugState admits a compatible verified virtual post-mortem checkpoint',async()=>{
 const cleaned=await verifiedCheckpoint();
 const recovered=recoverDebugState(session(),{state:'STOPPED'},cleaned);
 assert.equal(recovered.schema,'zarc-studio.debug-state-recovery/1');
 assert.equal(recovered.snapshotAccepted,true);
 assert.equal(recovered.recovery,'VIRTUAL_POST_MORTEM_STATE_ADMITTED');
 assert.equal(recovered.reason,null);
 assert.equal(recovered.checkpointId,'cp-029');
 assert.equal(recovered.targetClass,'virtual');
 assert.equal(recovered.cleanupVerification,'VERIFIED');
 assert.equal(recovered.pinnedArtifacts.length,2);
 assert.equal(recovered.writeAuthority,false);
 assert.equal(recovered.acceptance,'NOT RUN');
 assert.match(recovered.artifactVerification,/REHASH_NOT_PERFORMED/);
});

test('DBG-029 without a checkpoint, for physical targets or on incompatible contracts recovery stays refused',async()=>{
 const s=session();
 const none=recoverDebugState(s,{state:'STOPPED'});
 assert.equal(none.snapshotAccepted,false);
 assert.equal(none.reason,'NO_ADMITTED_DEBUG_CHECKPOINT_CONTRACT');
 const cleaned=await verifiedCheckpoint();
 const physical=recoverDebugState(s,{state:'STOPPED'},{...cleaned,targetClass:'physical'});
 assert.equal(physical.snapshotAccepted,false);
 assert.equal(physical.reason,'PHYSICAL_TARGET_REQUIRES_HARDWARE_CHECKPOINT_CONTRACT');
 const wrongProfile=recoverDebugState(s,{state:'STOPPED'},{...cleaned,profile:'host-guest-pair'});
 assert.equal(wrongProfile.reason,'CHECKPOINT_PROFILE_MISMATCH');
 const pending=recoverDebugState(s,{state:'STOPPED'},{...cleaned,cleanupVerification:'PENDING',cleanupReport:null});
 assert.equal(pending.reason,'CHECKPOINT_CLEANUP_NOT_VERIFIED');
 const badDigest=recoverDebugState(s,{state:'STOPPED'},{...cleaned,artifacts:[{name:'a',sizeBytes:1,sha256:'not-a-digest'}]});
 assert.equal(badDigest.reason,'INVALID_CHECKPOINT_ARTIFACT_DIGEST');
 const garbage=recoverDebugState(s,{state:'STOPPED'},{schema:'whatever'});
 assert.equal(garbage.snapshotAccepted,false);
 assert.ok(typeof garbage.reason==='string'&&garbage.reason.length>0);
 assert.throws(()=>recoverDebugState(null,{}),/Invalid debug session/);
 assert.throws(()=>recoverDebugState(s,null),/Invalid state snapshot/);
});

/* The recovery verdict used to accept ANY object as the state snapshot: an array,
   a Map, or a snapshot taken at a different checkpoint all produced
   snapshotAccepted:true, while the returned document claimed a post-mortem state
   was admitted. The snapshot is caller-owned, so the only claims this function may
   make are (a) the value is a plain record and (b) if it names a checkpoint, that
   name matches the admitted checkpoint contract produced by
   captureVirtualDebugCheckpoint. */
test('DBG-029 a snapshot must be a plain record and may not name a different checkpoint',async()=>{
 const s=session();
 const cleaned=await verifiedCheckpoint();
 assert.throws(()=>recoverDebugState(s,[],cleaned),/Invalid state snapshot/);
 assert.throws(()=>recoverDebugState(s,new Map(),cleaned),/Invalid state snapshot/);
 const mismatch=recoverDebugState(s,{state:'STOPPED',checkpointId:'cp-other'},cleaned);
 assert.equal(mismatch.snapshotAccepted,false);
 assert.equal(mismatch.recovery,'NOT RUN');
 assert.equal(mismatch.reason,'SNAPSHOT_CHECKPOINT_MISMATCH');
 const matched=recoverDebugState(s,{state:'STOPPED',checkpointId:'cp-029'},cleaned);
 assert.equal(matched.snapshotAccepted,true);
 assert.equal(matched.snapshotCheckpointBinding,'MATCHED');
 // No checkpoint name in the caller's record stays an explicitly unbound pass-through.
 const unbound=recoverDebugState(s,{state:'STOPPED'},cleaned);
 assert.equal(unbound.snapshotAccepted,true);
 assert.equal(unbound.snapshotCheckpointBinding,'ABSENT_FROM_SNAPSHOT');
});