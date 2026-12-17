/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-029 Post-mortem debugging: an admitted debug-checkpoint contract for
   VIRTUAL targets only. A checkpoint pins the post-mortem state identity and
   SHA-256 digests of its artifacts, and requires an explicit cleanup
   validation before the state may be admitted by the lifecycle debug view.
   Physical targets are refused here with a stated reason: no physical
   checkpoint contract exists until real hardware does. Digest re-hashing uses
   the environment WebCrypto (globalThis.crypto.subtle); no new dependency. */

export const CHECKPOINT_LIMITS=Object.freeze({maxArtifacts:16,maxArtifactBytes:1048576,maxIdLength:96,maxReasonLength:200});
export const CHECKPOINT_SCHEMA='zarc-studio.debug-checkpoint/1';
export const CHECKPOINT_STATES=Object.freeze(['stopped-at-breakpoint','terminated','watchdog','manual-halt']);
export const CHECKPOINT_CLEANUP=Object.freeze(['PENDING','VERIFIED']);
const CLEANUP_REPORT_KEYS=Object.freeze(['cleanupPerformed','residualState','verification']);

const fail=message=>{throw new Error('Debug checkpoint: '+message);};
const check=(ok,message)=>{if(!ok)fail(message);};
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const ident=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(value);
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const reasonText=value=>typeof value==='string'&&value.length>0&&value.length<=CHECKPOINT_LIMITS.maxReasonLength&&!/[\x00-\u001f\x7f]/.test(value);
async function subtleOf(subtle){
 const api=subtle??globalThis.crypto?.subtle;
 check(api&&typeof api.digest==='function','SHA-256 unavailable in this context');
 return api;
}
async function sha256Hex(bytes,subtle){
 const api=await subtleOf(subtle);
 const hash=new Uint8Array(await api.digest('SHA-256',bytes));
 return Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('');
}

/* Refuse any non-virtual target class with the stated reason. */
export function refuseNonVirtualTarget(targetClass){
 if(targetClass!=='virtual')return Object.freeze({admitted:false,targetClass:safeClass(targetClass),reason:'CHECKPOINT_CONTRACT_ADMITTED_FOR_VIRTUAL_TARGETS_ONLY'});
 return null;
}
function safeClass(value){return typeof value==='string'&&value.length<=32?value:'UNKNOWN';}

/* Capture a virtual post-mortem checkpoint. Artifacts are bytes; each is
   SHA-256 pinned here so later verification re-hashes exactly these bytes.
   Cleanup starts PENDING and only an explicit validated cleanup report can
   move it to VERIFIED. */
export async function captureVirtualDebugCheckpoint({profile,checkpointId,targetClass='virtual',state,stopReason,artifacts,subtle=null}={}){
 const refused=refuseNonVirtualTarget(targetClass);
 if(refused)throw new Error('Debug checkpoint: physical or unknown target class is refused: '+refused.reason);
 check(typeof profile==='string'&&profile.length>0&&profile.length<=CHECKPOINT_LIMITS.maxIdLength,'Invalid checkpoint profile');
 check(ident(checkpointId),'Invalid checkpoint id');
 check(CHECKPOINT_STATES.includes(state),'Invalid checkpoint state');
 check(reasonText(stopReason),'Invalid stop reason');
 check(Array.isArray(artifacts)&&artifacts.length>=1&&artifacts.length<=CHECKPOINT_LIMITS.maxArtifacts,'Invalid artifact population (1 to '+CHECKPOINT_LIMITS.maxArtifacts+')');
 const pinned=[];
 let totalBytes=0;
 for(const artifact of artifacts){
  check(exact(artifact,['name','bytes']),'Invalid artifact; expected closed name/bytes fields');
  check(ident(artifact.name),'Invalid artifact name');
  check(artifact.bytes instanceof Uint8Array,'Artifact bytes must be a Uint8Array');
  check(artifact.bytes.byteLength>0&&artifact.bytes.byteLength<=CHECKPOINT_LIMITS.maxArtifactBytes,'Artifact '+artifact.name+' exceeds the admitted byte bound');
  totalBytes+=artifact.bytes.byteLength;
  check(totalBytes<=CHECKPOINT_LIMITS.maxArtifactBytes*CHECKPOINT_LIMITS.maxArtifacts,'Artifact inventory exceeds the admitted total byte budget');
  pinned.push(Object.freeze({name:artifact.name,sizeBytes:artifact.bytes.byteLength,sha256:await sha256Hex(artifact.bytes,subtle)}));
 }
 check(new Set(pinned.map(a=>a.name)).size===pinned.length,'Duplicate artifact name');
 return Object.freeze({
  schema:CHECKPOINT_SCHEMA,checkpointId,profile,targetClass:'virtual',state,stopReason,
  artifacts:Object.freeze(pinned),cleanupVerification:'PENDING',cleanupReport:null,
  acceptance:'NOT RUN'
 });
}

/* Cleanup validation: the caller reports what cleanup did; only a performed
   cleanup with no residual state and an explicit verification moves the
   checkpoint to VERIFIED. Anything else is refused with a stated reason. */
export function validateCheckpointCleanup(checkpoint,cleanupReport){
 check(plain(checkpoint)&&checkpoint.schema===CHECKPOINT_SCHEMA,'Invalid checkpoint');
 check(exact(cleanupReport,CLEANUP_REPORT_KEYS),'Invalid cleanup report; expected closed cleanupPerformed/residualState/verification fields');
 if(cleanupReport.cleanupPerformed!==true)return Object.freeze({cleanupVerification:'PENDING',reason:'CLEANUP_NOT_PERFORMED'});
 if(cleanupReport.residualState!=='NONE')return Object.freeze({cleanupVerification:'PENDING',reason:'RESIDUAL_STATE_REMAINS'});
 if(cleanupReport.verification!=='CONFIRMED')return Object.freeze({cleanupVerification:'PENDING',reason:'CLEANUP_VERIFICATION_NOT_CONFIRMED'});
 return Object.freeze({...Object.fromEntries(Object.entries(checkpoint)),cleanupVerification:'VERIFIED',cleanupReport:Object.freeze({...cleanupReport})});
}

/* Re-hash verification: recompute SHA-256 over the supplied artifact bytes
   and compare against the pinned digests. A missing, extra or altered
   artifact is refused; the checkpoint is never silently re-pinned. */
export async function verifyCheckpointArtifacts(checkpoint,artifactBytes,{subtle=null}={}){
 check(plain(checkpoint)&&checkpoint.schema===CHECKPOINT_SCHEMA,'Invalid checkpoint');
 check(plain(artifactBytes),'Invalid artifact byte inventory');
 const names=new Set(checkpoint.artifacts.map(a=>a.name));
 check(Object.keys(artifactBytes).length===names.size&&[...names].every(name=>Object.hasOwn(artifactBytes,name)),'Artifact inventory does not match the pinned artifact set');
 const results=[];
 for(const pinned of checkpoint.artifacts){
  const bytes=artifactBytes[pinned.name];
  check(bytes instanceof Uint8Array,'Artifact '+pinned.name+' bytes must be a Uint8Array');
  check(bytes.byteLength===pinned.sizeBytes,'Artifact '+pinned.name+' size does not match the pinned size');
  const sha=await sha256Hex(bytes,subtle);
  check(sha===pinned.sha256,'Artifact '+pinned.name+' digest mismatch against the pinned SHA-256');
  results.push(Object.freeze({name:pinned.name,sha256:sha,verified:true}));
 }
 return Object.freeze({schema:'zarc-studio.checkpoint-verification/1',checkpointId:checkpoint.checkpointId,verified:true,artifacts:Object.freeze(results),acceptance:'NOT RUN'});
}