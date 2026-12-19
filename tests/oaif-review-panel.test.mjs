/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inspectPinnedReview} from '../lab/oaif-review-inspection.mjs';
import {reviewView,createReviewSession,MAX_REVIEW_BYTES} from '../studio/oaif-review-panel.mjs';
const target={repository:'zarc-labs/OAIF',commit:'0741c52b534628dc2db5bd291031c0db177e5a1f',profile_blob:'31c43f17740bd1fe5c2b1bedcf580ba5083a9de5',validator_blob:'bd4e41633d0ebbc69a82f61557f7cbc68bb2d7eb',contract:'draft.oaif.resource-measurement/1',revision:'1.0.0'};
const row={contract:target.contract,revision:target.revision,measurement:'stack',scope:'supplied-samples',origin:'supplied',quantity:'memory-peak',unit:'B',clock_domain:'local',epoch:'boot',interval_start:0,interval_end:10,status:'available',value:0};
const record=records=>({schema:'zarc.oaif-observation-review/1',scope:'READ_ONLY_REVIEW',authority:'zarc-labs/ZARC',normative_admission:false,acceptance:'NOT RUN',target,provenance:{},records,source_summary:{}});
const bytes=r=>new TextEncoder().encode(JSON.stringify(r));
const pin=b=>createHash('sha256').update(b).digest('hex');
const file=b=>({size:b.length,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)});
test('zero, missing, clock and epoch separation',async()=>{
 const absent={...row,status:'unavailable',reason:'not-observed'};delete absent.value;
 const b=bytes(record([row,absent,{...row,clock_domain:'other'},{...row,epoch:'next'}]));
 const v=reviewView(await inspectPinnedReview(b,pin(b)));
 assert.equal(v.rows[0].at(-1),'0');assert.equal(v.rows[1].at(-1),'not-observed');
 assert.equal(v.groups.length,3);assert.equal(v.totals.available,3);assert.equal(v.totals.unavailable,1);
});
test('bounded paging and filter',async()=>{
 const b=bytes(record(Array.from({length:103},(_,i)=>({...row,measurement:'stack-'+i}))));
 const model=await inspectPinnedReview(b,pin(b));
 assert.equal(reviewView(model,'',99).rows.length,3);
 assert.equal(reviewView(model,'',-1).rows.length,50);
 assert.equal(reviewView(model,'stack-102').count,1);
 assert.equal(reviewView(model,'missing').count,0);
});
test('selection, digest mismatch, clear, size refusal',async()=>{
 const b=bytes(record([row])), s=createReviewSession();
 assert.equal(await s.load(file(b),pin(b)),true);assert.equal(s.model.row_count,1);
 await assert.rejects(s.load(file(b),'0'.repeat(64)),TypeError);assert.equal(s.model,null);
 await assert.rejects(s.load({size:MAX_REVIEW_BYTES+1},pin(b)),TypeError);
 await s.load(file(b),pin(b));s.clear();assert.equal(s.model,null);
});
test('late completion cannot repopulate cleared or newer selection',async()=>{
 const b=bytes(record([row]));let resolve;
 const s=createReviewSession();
 const pending=s.load({size:b.length,arrayBuffer:()=>new Promise(r=>{resolve=r;})},pin(b));
 s.clear();resolve(b.buffer);assert.equal(await pending,false);assert.equal(s.model,null);
 let finish;const m=await inspectPinnedReview(b,pin(b));
 const t=createReviewSession(()=>new Promise(r=>{finish=r;}));
 const old=t.load(file(b),pin(b));await Promise.resolve();await Promise.resolve();
 t.clear();finish(m);assert.equal(await old,false);assert.equal(t.model,null);
});
test('diagnostic local timestamps and quality remain distinct',async()=>{
 const contract='draft.oaif.diagnostic-correlation/1';
 const diag={contract,revision:'1.0.0',correlation:'corr',producer:'sensor',epoch:'boot',clock_domain:'clock',timestamp_ms:0,quality:'degraded',build_sha256:'a'.repeat(64),configuration_sha256:'b'.repeat(64)};
 const b=bytes({...record([diag]),target:{...target,contract}});
 const v=reviewView(await inspectPinnedReview(b,pin(b)));
 assert.equal(v.rows[0].at(-1),'degraded');assert.equal(v.totals.degraded,1);assert.equal(v.groups.length,1);
});

// --- The panel states its enforced epoch (2026-12-19) ------------------------
// mountReviewPanel is a DOM path and is exercised by the browser smoke run, not
// here. What IS assertable without a document is that the model fields render()
// dereferences still exist on a real inspection: if the validator renames or
// drops one, the panel would silently print "NOT RECORDED" and this fails instead.

test('the model carries every field the panel renders as an honesty line',async()=>{
 const b=bytes(record([row]));
 const model=await inspectPinnedReview(b,pin(b));
 assert.equal(typeof model.target_identity_epoch,'string');
 assert.ok(model.target_identity_epoch.length>0);
 const disposition=model.oaif_2_0_0_authority;
 assert.ok(disposition&&typeof disposition==='object');
 for(const field of ['consumer_cutover','normative_admission','release_authorization','independent_review']){
  assert.equal(typeof disposition[field],'string',field+' must be rendered, not NOT RECORDED');
 }
 // The panel reads no sibling checkout; that claim is asserted, not commented.
 assert.equal(model.sibling_checkout_dependent,false);
 assert.equal(disposition.reads_2_0_0_contract_bytes,false);
 // Positive control: the paginated projection the panel also renders is unchanged.
 const v=reviewView(model);
 assert.equal(v.count,1);assert.equal(v.pages,1);assert.equal(v.diagnostic,false);
});
