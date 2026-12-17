// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {newDraft,changeDraft,validateDraft,historicalDraft,importDraftJSON,exportDraftCSV,importDraftCSV,draftReport,compareDraft} from '../requirements/draft-model.mjs';
import {exportReqIF,importReqIF} from '../requirements/reqif.mjs';
import {verifyArtifactSignature} from '../requirements/artifact-signature.mjs';

const rec=(id,parent=null,links=[])=>({id,kind:'system',statement:'Statement for '+id,acceptance:'Check '+id,parent,links});
const add=(d,r)=>changeDraft(d,{type:'add',record:r});

test('draft withdrawal removes an unreferenced local requirement and keeps history coherent',()=>{
 let d=add(add(newDraft(),rec('PRQ-A')),rec('PRQ-B'));
 d=add(d,rec('PRQ-C',null,[{kind:'test',target:'fixture::case'}]));
 const removed=changeDraft(d,{type:'remove',id:'PRQ-B'});
 assert.deepEqual(removed.records.map(r=>r.id),['PRQ-A','PRQ-C']);
 assert.equal(removed.revision,d.revision+1);
 assert.equal(removed.history.at(-1).records.length,3);
 assert.deepEqual(historicalDraft(removed,d.revision).records.map(r=>r.id),['PRQ-A','PRQ-B','PRQ-C']);
 assert.deepEqual(importDraftJSON(JSON.stringify(removed)).records,removed.records);
 assert.deepEqual(importDraftCSV(exportDraftCSV(removed)).records,removed.records);
 assert.deepEqual(compareDraft(d,removed).removed,['PRQ-B']);
 assert.equal(draftReport(removed).records,2);
 assert.throws(()=>changeDraft(removed,{type:'remove',id:'PRQ-MISSING'}),/Unknown requirement/);
});

test('draft withdrawal refuses referenced records, non-draft states and self-harm shortcuts',()=>{
 let d=add(add(newDraft(),rec('PRQ-A')),rec('PRQ-B','PRQ-A'));
 assert.throws(()=>changeDraft(d,{type:'remove',id:'PRQ-A'}),/Referenced requirement/);
 const dep=add(newDraft(),rec('PRQ-Z'));
 const withDep=add(dep,rec('PRQ-A',null,[{kind:'depends',target:'PRQ-Z'}]));
 assert.throws(()=>changeDraft(withDep,{type:'remove',id:'PRQ-Z'}),/Referenced requirement/);
 d=add(d,rec('PRQ-C'));
 const inReview=changeDraft(d,{type:'submit'});
 assert.throws(()=>changeDraft(inReview,{type:'remove',id:'PRQ-C'}),/Editing requires draft/);
 const frozen=changeDraft(inReview,{type:'freeze',reviewer:'R',reason:'local check'});
 assert.throws(()=>changeDraft(frozen,{type:'remove',id:'PRQ-C'}),/Frozen local revision/);
 const reopened=changeDraft(frozen,{type:'reopen'});
 assert.doesNotThrow(()=>changeDraft(reopened,{type:'remove',id:'PRQ-C'}));
});

test('ReqIF round-trips through the DOM-free canonical reader without a browser DOM',()=>{
 let d=newDraft();
 d=add(d,{id:'PRQ-A',kind:'need',statement:'A & B < C "quoted"',acceptance:'Check, "quotes" and tab\tnewline\n',parent:null,links:[{kind:'baseline-reference',target:'ZARC-TEST-001'}]});
 d=add(d,rec('PRQ-B','PRQ-A',[{kind:'test',target:'fixture::case'},{kind:'evidence',target:'local-file:abc:10:f.txt'}]));
 d=add(d,rec('PRQ-C'));
 const xml=exportReqIF(d);
 const back=importReqIF(xml);
 assert.deepEqual(back.records,d.records);
 assert.deepEqual(back.comments,[]);
 assert.equal(back.state,'DRAFT');
 assert.deepEqual(importReqIF(exportReqIF(newDraft())).records,[]);
});

test('DOM-free ReqIF reader refuses malformed, foreign and extended profiles',()=>{
 let d=add(newDraft(),rec('PRQ-A'));
 const xml=exportReqIF(d);
 assert.throws(()=>importReqIF('<!DOCTYPE REQ-IF>'),/Invalid or unsupported XML/);
 assert.throws(()=>importReqIF(''),/Invalid or unsupported XML|Malformed XML/);
 assert.throws(()=>importReqIF(xml.replace('<REQ-IF ','<!-- c --><REQ-IF ')),/Comments, processing instructions and DTDs unsupported/);
 assert.throws(()=>importReqIF(xml.replace('</REQ-IF>','</REQUIREMENTS>')),/Mismatched closing tag/);
 assert.throws(()=>importReqIF(xml.replace('ZARC-STUDIO-PROJECT-REQUIREMENTS-1','VENDOR-TOOL')),/Non-canonical or extended ReqIF profile/);
 assert.throws(()=>importReqIF(xml+'<extra/>'),/Malformed XML/);
 assert.throws(()=>importReqIF(xml.replace('THE-VALUE="PRQ-A"','THE-VALUE="PRQ-B"')),/Duplicate or mismatched object identifier|Non-canonical/);
 // The DOMParser branch keeps its own parsererror contract when a parser is supplied.
 class FakeParser{parseFromString(){return {documentElement:{},getElementsByTagName:()=>[{}]}}}
 assert.throws(()=>importReqIF(xml,FakeParser),/Malformed XML/);
});

test('DOM-free ReqIF validates numeric character references and a broad hierarchy',()=>{
 const records=Array.from({length:300},(_,i)=>rec('PRQ-'+String(i).padStart(3,'0')));
 const d={...newDraft(),records};
 const xml=exportReqIF(d);
 assert.deepEqual(importReqIF(xml).records,records);
 for(const invalid of ['&#1;','&#xD800;','&#x110000;','&#xFFFE;','&#X41;']){
  assert.throws(()=>importReqIF(xml.replace('Statement for PRQ-000',invalid)),/Invalid numeric character reference|Invalid entity reference/);
 }
});

test('ReqIF hierarchy depth limit is enforced on export beyond the profile',()=>{
 // A 102-deep chain pushes the exporter recursion past its depth-100 guard.
 const records=[];
 for(let n=0;n<102;n++)records.push(rec('PRQ-'+String(n).padStart(3,'0'),n===0?null:'PRQ-'+String(n-1).padStart(3,'0')));
 const d={...newDraft(),records};
 validateDraft(d);
 assert.throws(()=>exportReqIF(d),/ReqIF hierarchy depth limit/);
 // One record short of the guard exports cleanly through the DOM-free reader.
 const ok={...newDraft(),records:records.slice(0,101)};
 validateDraft(ok);
 assert.deepEqual(importReqIF(exportReqIF(ok)).records,ok.records);
});

test('artifact signature guards refuse malformed inputs and out-of-profile keys without trusting them',async()=>{
 const data=new TextEncoder().encode('draft only');
 const spki=new Uint8Array(await webcrypto.subtle.exportKey('spki',(await webcrypto.subtle.generateKey({name:'RSA-PSS',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify'])).publicKey));
 const sig=new Uint8Array(256).fill(7);
 await assert.rejects(verifyArtifactSignature(new Uint8Array(0),spki,sig,webcrypto),/Invalid data size/);
 await assert.rejects(verifyArtifactSignature('raw string',spki,sig,webcrypto),/Invalid data size/);
 await assert.rejects(verifyArtifactSignature(new Uint8Array(5000001),spki,sig,webcrypto),/Invalid data size/);
 await assert.rejects(verifyArtifactSignature(data,new Uint8Array(0),sig,webcrypto),/Invalid public key size/);
 await assert.rejects(verifyArtifactSignature(data,spki,new Uint8Array(0),webcrypto),/Invalid signature size/);
 await assert.rejects(verifyArtifactSignature(data,spki,sig,{}),/Web Crypto unavailable/);
 const stub=bits=>({subtle:{importKey:async()=>({algorithm:{modulusLength:bits}}),digest:async()=>new Uint8Array(32),verify:async()=>true}});
 await assert.rejects(verifyArtifactSignature(data,spki,sig,stub(1024)),/outside supported 2048–4096 bit profile/);
 await assert.rejects(verifyArtifactSignature(data,spki,sig,stub(8192)),/outside supported 2048–4096 bit profile/);
 const result=await verifyArtifactSignature(data,spki,sig,webcrypto);
 assert.equal(result.valid,false);
 assert.equal(result.trust,'KEY TRUST NOT ESTABLISHED');
});

test('withdrawal keeps the draft schema valid and re-validated end to end',()=>{
 let d=add(add(add(newDraft(),rec('PRQ-A')),rec('PRQ-B','PRQ-A')),rec('PRQ-C'));
 d=changeDraft(d,{type:'comment',comment:{id:'PRQ-A',author:'Reviewer',text:'withdraw B'}});
 d=changeDraft(d,{type:'remove',id:'PRQ-B'});
 validateDraft(d);
 assert.equal(d.comments.length,1);
 assert.deepEqual(d.history.map(h=>h.records.length),[0,1,2,3,3]);
});