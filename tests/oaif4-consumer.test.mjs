// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {openOaifContract,releaseAuthority,sha256,verifyOaifCorpus,Oaif4Refusal} from '../studio/oaif4-contract.mjs';
import {inspectPinnedInput,contractView} from '../studio/oaif-review-panel.mjs';
const read=name=>readFile(new URL('./fixtures/oaif4/'+name,import.meta.url));
const encode=doc=>new TextEncoder().encode(JSON.stringify(doc));
test('OAIF release-pinned fixtures cover every study and engineering role',async()=>{
 const pin=await releaseAuthority(),contracts=new Map(),fixtureBytes=[];
 for(const name of ['study-contract.json','engineering-contract.json']){
  const bytes=await read(name),row=pin.files['collection/dialect4/'+name];
  assert.equal(await sha256(bytes),row.sha256);
  const c=await openOaifContract(bytes,{sourceSha256:row.sha256});
  contracts.set(c.inspect().identity,c);
 }
 for(const name of ['conformance-corpus.jsonl','engineering-conformance-corpus.jsonl']){
  const bytes=await read(name);assert.equal(await sha256(bytes),pin.files['collection/dialect4/'+name].sha256);fixtureBytes.push(bytes);
 }
 const corpus=Buffer.concat(fixtureBytes),report=await verifyOaifCorpus(contracts,corpus);
 assert.equal(report.declarations,2);assert.equal(report.cases,98);assert.equal(report.consumer_cutover,'NOT_AUTHORIZED');
 await assert.rejects(verifyOaifCorpus(contracts,corpus.subarray(corpus.indexOf(10)+1)),Oaif4Refusal);
});
test('OAIF admission binds declaration digest, interaction role and exact numeric value',async()=>{
 const c=await openOaifContract(await read('study-contract.json'));
 const value={value:'3/2',source_unit:'m',target_unit:'mm'},options={declarationSha256:c.declarationSha256};
 const admitted=await c.admit('convert','request',encode(value),options);
 assert.equal(admitted.value.value,'3/2');assert.equal(admitted.qualification,'NOT_RUN');
 await assert.rejects(c.admit('convert','request',encode(value),{declarationSha256:'0'.repeat(64)}),Oaif4Refusal);
 await assert.rejects(c.admit('convert','feedback',encode(value),options),Oaif4Refusal);
 await assert.rejects(c.admit('missing','request',encode(value),options),Oaif4Refusal);
 await assert.rejects(c.admit('convert','request',encode({...value,value:'6/4'}),options),Oaif4Refusal);
});
test('OAIF declarations refuse legacy dialects, recursive types and semantic gaps',async()=>{
 const c=await openOaifContract(await read('study-contract.json'));
 for(const change of [
  d=>{d.format='oaif/2.0.0';},d=>{d.profiles=['safety'];},
  d=>{d.types.Loop={form:'nullable',element:'Loop'};},
  d=>{d.types.Quantity.bounds=['2','1'];},d=>{d.types.Unit.symbols.other=0;},
  d=>{d.types.Label.limit=1;d.types.Label.min_chars=2;},
  d=>{d.interactions.convert.result='Missing';}
 ]){const doc=c.declaration();change(doc);await assert.rejects(openOaifContract(encode(doc)),Oaif4Refusal);}
});
test('OAIF parser refuses duplicate keys, unsafe integer tokens, floats, Unicode and excess depth',async()=>{
 for(const bad of ['{"format":"x","format":"y"}','{"a":1.0}','{"a":9007199254740992}','{"x":"\\ud800"}','\ufeff{}','['.repeat(130)+']'.repeat(130)])
  await assert.rejects(openOaifContract(new TextEncoder().encode(bad)),Oaif4Refusal);
 await assert.rejects(openOaifContract(Uint8Array.of(255)),Oaif4Refusal);
 const bytes=await read('study-contract.json');await assert.rejects(openOaifContract(bytes,{sourceSha256:'0'.repeat(64)}),Oaif4Refusal);
 const c=await openOaifContract(bytes),other=await openOaifContract(encode(c.declaration()));
 assert.equal(c.declarationSha256,other.declarationSha256);
 assert.notEqual(c.inspect().source_sha256,other.inspect().source_sha256);
});
test('Studio pinned review panel consumes the normative declaration without reinterpreting legacy records',async()=>{
 const bytes=await read('study-contract.json'),model=await inspectPinnedInput(bytes,await sha256(bytes));
 assert.equal(model.kind,'NORMATIVE_CONTRACT');assert.equal(model.consumer_cutover,'NOT_AUTHORIZED');
 const view=contractView(model,'convert');assert.equal(view.count,1);assert.equal(view.rows[0][0],'convert');
 await assert.rejects(inspectPinnedInput(bytes,'0'.repeat(64)),TypeError);
 await assert.rejects(inspectPinnedInput(encode({format:'oaif/2.0.0'}),await sha256(encode({format:'oaif/2.0.0'}))),TypeError);
});
