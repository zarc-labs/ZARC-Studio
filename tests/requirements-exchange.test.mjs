// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {newDraft,changeDraft,exportDraftCSV,importDraftCSV} from '../requirements/draft-model.mjs';
import {exportReqIF,importReqIF} from '../requirements/reqif.mjs';
import {verifyArtifactSignature} from '../requirements/artifact-signature.mjs';
test('empty record CSV and scoped ReqIF serialization',()=>{
 assert.deepEqual(importDraftCSV(exportDraftCSV(newDraft())).records,[]);
 const d=changeDraft(newDraft(),{type:'add',record:{id:'PRQ-A',kind:'need',statement:'A & B < C',acceptance:'"quoted"',parent:null,links:[]}});
 const xml=exportReqIF(d);assert.match(xml,/http:\/\/www.omg.org\/spec\/ReqIF\/20110401\/reqif.xsd/);assert.match(xml,/A &amp; B &lt; C/);assert.match(xml,/SPEC-OBJECT-REF>OBJ-PRQ-A/);
 assert.throws(()=>importReqIF('<!DOCTYPE REQ-IF>'),/unsupported XML/);
});
test('exact-byte RSA-PSS verifies and tampering is refused without claiming trust',async()=>{
 const pair=await webcrypto.subtle.generateKey({name:'RSA-PSS',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
 const data=new TextEncoder().encode('draft only');
 const spki=new Uint8Array(await webcrypto.subtle.exportKey('spki',pair.publicKey));
 const sig=new Uint8Array(await webcrypto.subtle.sign({name:'RSA-PSS',saltLength:32},pair.privateKey,data));
 const result=await verifyArtifactSignature(data,spki,sig,webcrypto);
 assert.equal(result.valid,true);assert.equal(result.trust,'KEY TRUST NOT ESTABLISHED');assert.equal(result.acceptance,'NOT ASSESSED');
 assert.equal((await verifyArtifactSignature(new TextEncoder().encode('changed'),spki,sig,webcrypto)).valid,false);
});

test('ReqIF keeps object order independent of hierarchy order',()=>{
 let d=newDraft();
 const rec=(id,parent=null)=>({id,kind:'system',statement:'Statement',acceptance:'Check',parent,links:[]});
 for(const r of [rec('PRQ-A'),rec('PRQ-B'),rec('PRQ-C','PRQ-A')])d=changeDraft(d,{type:'add',record:r});
 const xml=exportReqIF(d);
 assert.ok(xml.indexOf('IDENTIFIER="OBJ-PRQ-B"')<xml.indexOf('IDENTIFIER="OBJ-PRQ-C"'));
 assert.ok(xml.indexOf('IDENTIFIER="H-PRQ-C"')<xml.indexOf('IDENTIFIER="H-PRQ-B"'));
 // importReqIF carries its own DOM-free canonical reader, so the round-trip
 // assertion must run under plain Node. The previous `if(globalThis.DOMParser)`
 // gate silently compiled it out in CI; see tests/reqif-interchange.test.mjs.
 assert.deepEqual(importReqIF(xml).records,d.records);
});
