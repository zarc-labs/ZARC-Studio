/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inspectPinnedReview,inspectReviewRecord,ENFORCED_TARGET,TARGET_IDENTITY_EPOCH,OAIF_2_0_0_DISPOSITION} from '../lab/oaif-review-inspection.mjs';
function runShapeCases(inspect) {
 const target={repository:"zarc-labs/OAIF",commit:"0741c52b534628dc2db5bd291031c0db177e5a1f",profile_blob:"31c43f17740bd1fe5c2b1bedcf580ba5083a9de5",validator_blob:"bd4e41633d0ebbc69a82f61557f7cbc68bb2d7eb",contract:"draft.oaif.resource-measurement/1",revision:"1.0.0"};
 const report={schema:"zarc.oaif-observation-review/1",scope:"READ_ONLY_REVIEW",authority:"zarc-labs/ZARC",normative_admission:false,acceptance:"NOT RUN",target,provenance:{},records:[],source_summary:{private:"not projected",distributed_time_order_verified:true}};
 const measurement={contract:target.contract,revision:target.revision,measurement:"stack",scope:"supplied-samples",origin:"supplied",quantity:"memory-peak",unit:"B",clock_domain:"local",epoch:"boot",interval_start:0,interval_end:10,status:"available",value:0};
 const clone=x=>JSON.parse(JSON.stringify(x));
 const check=(ok,id)=>{if(!ok)throw Error(id);};
 const unavailable={...measurement,status:"unavailable",reason:"not-observed"};delete unavailable.value;
 report.records=[measurement,unavailable];
 const a=inspect(report);check(a.rows[0].value===0&&!Object.hasOwn(a.rows[1],"value")&&a.rows[1].reason==="not-observed","absence");check(!Object.hasOwn(a,"source_summary")&&a.portable_clock_order==="NOT ESTABLISHED","no promotion");
 const diag=clone(report);diag.target.contract="draft.oaif.diagnostic-correlation/1";
 diag.records=[{contract:diag.target.contract,revision:"1.0.0",correlation:"corr",producer:"sensor",epoch:"boot",clock_domain:"local",timestamp_ms:10,quality:"valid",build_sha256:"a".repeat(64),configuration_sha256:"b".repeat(64)}];
 const d=inspect(diag);check(d.row_count===1&&!Object.hasOwn(d.rows[0],"build_sha256"),"diagnostic");
 const invalid=[
 r=>r.normative_admission=true,r=>r.acceptance="PASS",r=>r.target.commit="unknown",r=>r.target.profile_blob="bad",
 r=>r.records[0].scope="target",r=>r.records[0].origin="observed",r=>r.records[0].value=2**53,r=>r.records[0].value=true,
 r=>r.records[0].unit="ns",r=>r.records[0].interval_end=-1,r=>r.records[0].payload="x",r=>r.records[1].value=0,r=>r.records[1].reason="unknown",
 r=>r.records[0].clock_domain="9clock",r=>r.records[0].interval_start=11,r=>r.records[0].status="unknown",r=>r.extra=true
 ];
 for(const [i,fn] of invalid.entries()){const r=clone(report);fn(r);let refused=false;try{inspect(r);}catch(e){if(!(e instanceof TypeError))throw e;refused=true;}check(refused,"invalid "+i);}
 const dupe=clone(diag);dupe.records.push(dupe.records[0]);let refused=false;try{inspect(dupe);}catch(e){if(!(e instanceof TypeError))throw e;refused=true;}check(refused,"duplicate");
 return {cases:21,report,diag};
}
const pin=bytes=>createHash("sha256").update(bytes).digest("hex");
const bytes=record=>Buffer.from(JSON.stringify(record),"utf8");
const inspect=inspectReviewRecord;
test("read-only shape and refusal campaign",()=>assert.equal(runShapeCases(inspect).cases,21));
test("exact byte digest and size gates",async()=>{
 const {report}=runShapeCases(inspect), b=bytes(report);
 assert.equal((await inspectPinnedReview(b,pin(b))).source_record_sha256,pin(b));
 await assert.rejects(()=>inspectPinnedReview(b,"0".repeat(64)),TypeError);
 await assert.rejects(()=>inspectPinnedReview(Buffer.concat([b,Buffer.from(" ")]),pin(b)),TypeError);
 const invalid=Buffer.from([0xff]);await assert.rejects(()=>inspectPinnedReview(invalid,pin(invalid)),TypeError);
 const big=Buffer.alloc(2*1024*1024+1);await assert.rejects(()=>inspectPinnedReview(big,pin(big)),TypeError);
});

// --- Recorded sibling dependency and enforced identity epoch (2026-12-19) ----
// This validator resolves no repository path: bytes and a pin arrive from its
// caller. That is a property, and a property that can silently rot into a lie, so
// it is asserted rather than commented.

test("the module records that it reads no sibling checkout and no 2.0.0 contract bytes",()=>{
 assert.equal(OAIF_2_0_0_DISPOSITION.sibling_checkout_dependent,false);
 assert.equal(OAIF_2_0_0_DISPOSITION.reads_2_0_0_contract_bytes,false);
 // The recorded dispositions are the recorded upstream ones, never a permission.
 assert.equal(OAIF_2_0_0_DISPOSITION.consumer_cutover,"NOT_AUTHORIZED");
 assert.equal(OAIF_2_0_0_DISPOSITION.normative_admission,"NOT_APPROVED");
 assert.equal(OAIF_2_0_0_DISPOSITION.release_authorization,"NOT_GRANTED");
 assert.equal(OAIF_2_0_0_DISPOSITION.independent_review,"NOT_RUN");
 assert.match(OAIF_2_0_0_DISPOSITION.candidate_pin_document,/oaif-2\.0\.0-candidate-pin\.json$/);
 assert.match(OAIF_2_0_0_DISPOSITION.candidate_pin_producer,/PR #813/);
 assert.equal(Object.isFrozen(OAIF_2_0_0_DISPOSITION),true);
});

test("the exported enforced identity is the identity the validator actually enforces",()=>{
 const build=contract=>({schema:"zarc.oaif-observation-review/1",scope:"READ_ONLY_REVIEW",authority:"zarc-labs/ZARC",
  normative_admission:false,acceptance:"NOT RUN",target:{...ENFORCED_TARGET,contract},provenance:{},records:[],source_summary:{}});
 // Positive control first: a record built from the exported constant is ACCEPTED,
 // so the refusals below cannot pass by rejecting everything.
 const accepted=inspectReviewRecord(build("draft.oaif.resource-measurement/1"));
 assert.equal(accepted.target.commit,ENFORCED_TARGET.commit);
 assert.equal(accepted.target_identity_epoch,TARGET_IDENTITY_EPOCH);
 assert.equal(accepted.sibling_checkout_dependent,false);
 assert.equal(accepted.oaif_2_0_0_authority.consumer_cutover,"NOT_AUTHORIZED");
 // Every exported field is really enforced: perturbing any one of them refuses.
 for(const field of ["repository","commit","profile_blob","validator_blob","revision"]){
  const perturbed=build("draft.oaif.resource-measurement/1");
  perturbed.target[field]=field==="revision"?"2.0.0":"0".repeat(field==="commit"||field==="profile_blob"||field==="validator_blob"?40:1);
  assert.throws(()=>inspectReviewRecord(perturbed),TypeError,"exported field "+field+" is not enforced");
 }
 assert.equal(Object.isFrozen(ENFORCED_TARGET),true);
});
