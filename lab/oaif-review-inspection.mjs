/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */

// Internal parsed-record validator. Call inspectPinnedReview for actual bytes.

// SIBLING-CHECKOUT DEPENDENCY: NONE (measured 2026-12-19). This module takes
// bytes and a pin from its caller; it resolves no repository path, walks no
// directory and consults no sibling checkout. That is a property worth recording
// because the surrounding OAIF tooling largely is sibling-dependent.

// The target identity this validator enforces is a 1.0.0-era review identity. It
// is NOT the 2.0.0 candidate authority, and the retired candidates/0.1.0-
// candidate.1 layout it was written against is absent from both OAIF main
// (ad1c341323eaf854df4a1cf79b1de8c37c2505f1) and the frozen candidate
// (932cdee7d47ff94adbf844ca27daca90bb932a30), measured 2026-12-19. Exported so a
// presentation layer can state the epoch instead of leaving a reader to infer it.
export const ENFORCED_TARGET=Object.freeze({
 repository:"zarc-labs/OAIF",
 commit:"0741c52b534628dc2db5bd291031c0db177e5a1f",
 profile_blob:"31c43f17740bd1fe5c2b1bedcf580ba5083a9de5",
 validator_blob:"bd4e41633d0ebbc69a82f61557f7cbc68bb2d7eb",
 revision:"1.0.0",
});
export const TARGET_IDENTITY_EPOCH="OAIF_1_0_0_LEGACY_REVIEW_IDENTITY";
// What this surface is NOT. Reported, never implied by a successful inspection.
export const OAIF_2_0_0_DISPOSITION=Object.freeze({
 sibling_checkout_dependent:false,
 reads_2_0_0_contract_bytes:false,
 candidate_pin_document:"docs/oaif-2.0.0-candidate-pin.json",
 candidate_reference_document:"docs/oaif-2.0.0-candidate-reference.json",
 candidate_pin_producer:"the unmerged PR #813; absent on pre-main",
 consumer_cutover:"NOT_AUTHORIZED",
 normative_admission:"NOT_APPROVED",
 release_authorization:"NOT_GRANTED",
 independent_review:"NOT_RUN",
 note:"A verified 1.0.0 review record establishes neither 2.0.0 consumption nor any admission, "+
  "release, approval, audit or qualification. Candidate dispositions are quoted from the recorded "+
  "upstream gates, which remain NOT_APPROVED / NOT_AUTHORIZED.",
});

export function inspectReviewRecord(report) {
 const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
 const keys=(x,fields)=>obj(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
 const require=ok=>{if(!ok)throw new TypeError("invalid OAIF review record");};
 const id=x=>typeof x==="string"&&x.length<=64&&/^[A-Za-z][A-Za-z0-9._-]*$/.test(x)&&!/\s/.test(x);
 const digest=x=>typeof x==="string"&&x.length===64&&/^[a-f0-9]{64}$/.test(x);
 const uint=x=>Number.isSafeInteger(x)&&x>=0;
 const diagnostic="draft.oaif.diagnostic-correlation/1",measurement="draft.oaif.resource-measurement/1";
 require(keys(report,["schema","scope","authority","normative_admission","acceptance","target","provenance","records","source_summary"])&&
 report.schema==="zarc.oaif-observation-review/1"&&report.scope==="READ_ONLY_REVIEW"&&report.authority==="zarc-labs/ZARC"&&report.normative_admission===false&&report.acceptance==="NOT RUN"&&obj(report.provenance)&&obj(report.source_summary)&&Array.isArray(report.records)&&report.records.length<=4096);
 const t=report.target;
 require(keys(t,["repository","commit","profile_blob","validator_blob","contract","revision"])&&t.repository==="zarc-labs/OAIF"&&
 t.commit==="0741c52b534628dc2db5bd291031c0db177e5a1f"&&t.profile_blob==="31c43f17740bd1fe5c2b1bedcf580ba5083a9de5"&&t.validator_blob==="bd4e41633d0ebbc69a82f61557f7cbc68bb2d7eb"&&t.revision==="1.0.0"&&[diagnostic,measurement].includes(t.contract));
 const rows=[],seen=new Set(),units={"memory-peak":"B","storage-read":"B","storage-write":"B","cpu-time":"ns","energy":"uJ","network-received":"B","network-sent":"B"};
 for(const r of report.records){
  require(obj(r)&&r.contract===t.contract&&r.revision===t.revision);
  if(t.contract===diagnostic){
   require(keys(r,["contract","revision","correlation","producer","epoch","clock_domain","timestamp_ms","quality","build_sha256","configuration_sha256"])&&
    [r.correlation,r.producer,r.epoch,r.clock_domain].every(id)&&uint(r.timestamp_ms)&&["valid","degraded","unknown","unavailable"].includes(r.quality)&&digest(r.build_sha256)&&digest(r.configuration_sha256));
   const key=r.correlation+"\0"+r.producer;require(!seen.has(key));seen.add(key);
   rows.push({correlation:r.correlation,producer:r.producer,epoch:r.epoch,clock_domain:r.clock_domain,timestamp_ms:r.timestamp_ms,quality:r.quality});
  }else{
   const available=r.status==="available";
   require(keys(r,["contract","revision","measurement","scope","origin","quantity","unit","clock_domain","epoch","interval_start","interval_end","status",available?"value":"reason"])&&
    [r.measurement,r.clock_domain,r.epoch].every(id)&&["host-process","host-domain","supplied-samples"].includes(r.scope)&&
    (r.scope==="supplied-samples"?r.origin==="supplied":r.origin==="observed")&&Object.hasOwn(units,r.quantity)&&r.unit===units[r.quantity]&&
    uint(r.interval_start)&&uint(r.interval_end)&&r.interval_start<=r.interval_end&&
    (available?uint(r.value):r.status==="unavailable"&&["unsupported","not-observed","invalid-source","out-of-range"].includes(r.reason)));
   rows.push({measurement:r.measurement,scope:r.scope,origin:r.origin,quantity:r.quantity,unit:r.unit,clock_domain:r.clock_domain,epoch:r.epoch,interval_start:r.interval_start,interval_end:r.interval_end,status:r.status,...(available?{value:r.value}:{reason:r.reason})});
  }
 }
 return {schema:"studio.oaif-offline-inspection/1",scope:"READ_ONLY_REVIEW",source_authority:"zarc-labs/ZARC",normative_admission:false,acceptance:"NOT RUN",target:{...t},target_identity_epoch:TARGET_IDENTITY_EPOCH,oaif_2_0_0_authority:{...OAIF_2_0_0_DISPOSITION},sibling_checkout_dependent:OAIF_2_0_0_DISPOSITION.sibling_checkout_dependent,row_count:rows.length,rows,portable_clock_order:"NOT ESTABLISHED",source_summary_inspected:false};
}

export async function inspectPinnedReview(bytes,expectedSha256){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength===0||bytes.byteLength>2*1024*1024||
    typeof expectedSha256!=="string"||expectedSha256.length!==64||!/^[a-f0-9]{64}$/.test(expectedSha256))
    throw new TypeError("invalid pinned review input");
 const snapshot=new Uint8Array(bytes);
 if(!globalThis.crypto?.subtle)throw new TypeError("local SHA-256 verification unavailable");
 const actual=Array.from(new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256",snapshot)),b=>b.toString(16).padStart(2,"0")).join("");
 if(actual!==expectedSha256)throw new TypeError("review digest mismatch");
 let report;
 try{report=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(snapshot));}
 catch{throw new TypeError("invalid review JSON");}
 return {...inspectReviewRecord(report),source_record_sha256:actual};
}
