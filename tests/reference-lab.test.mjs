// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContractSession,readLocalDocument} from '../studio/contract-session.mjs';
import {runTemperature,referenceReport} from '../studio/reference-temperature.mjs';
import {admitBrowserBytes,digestBytes} from '../core/oaif-browser-admission.mjs';
import {admitBytes} from '../tools/oaif-admission.mjs';

const encode=new TextEncoder();
const documentBytes=kind=>encode.encode(JSON.stringify(runTemperature(kind).document,null,2)+'\r\n');
test('real frozen admission agrees in browser and CLI and preserves exact export bytes',async()=>{
 const session=createContractSession(),original=documentBytes('nominal'),input=original.slice();
 session.stage(input);input.fill(0);
 assert.equal((await session.validate()).status,'ADMIT');
 assert.equal(admitBytes(original),'ADMIT');
 assert.equal(session.apply().sha256,await digestBytes(original));
 const committed=session.committed;assert.deepEqual(committed.bytes,original);
 committed.bytes.fill(0);assert.deepEqual(session.committed.bytes,original);
 for(const invalid of ['{"format":"old"}','{"format":"old","format":"duplicate"}']){
  session.stage(encode.encode(invalid));
  assert.notEqual((await session.validate()).status,'ADMIT');
  assert.throws(()=>session.apply());session.cancel();
  assert.deepEqual(session.committed.bytes,original);
 }
});
test('editing or canceling while validation is pending invalidates the completion',async()=>{
 let resolve;
 const session=createContractSession({admit:()=>new Promise(r=>{resolve=r;})});
 session.stage(documentBytes('nominal'));
 const pending=session.validate();session.stage(documentBytes('discrepancy'));resolve('ADMIT');
 assert.equal((await pending).status,'SUPERSEDED');assert.throws(()=>session.apply());
 const canceled=session.validate();session.cancel();resolve('ADMIT');
 assert.equal((await canceled).status,'SUPERSEDED');assert.equal(session.committed,null);
});
test('file read refuses a size change and context snapshot cannot be mutated',async()=>{
 await assert.rejects(readLocalDocument({size:2,arrayBuffer:async()=>new Uint8Array([0]).buffer}),/DOCUMENT_SIZE_CHANGED/);
 const context=encode.encode('context');const original=context.slice();
 const session=createContractSession({admit:async(_bytes,c)=>{assert.deepEqual(c.libraryBytes,original);return 'ADMIT';}});
 session.stage(documentBytes('nominal'),{libraryBytes:context});context.fill(0);
 assert.equal((await session.validate()).status,'ADMIT');const value=session.apply();
 assert.deepEqual(value.context.libraryBytes,original);
});
test('synthetic reference produces valid documents, distinct outcomes, exact missingness and no fake observations',async()=>{
 for(const [kind,outcome,totals] of [
  ['nominal','passed',[0,0,0,6]],['discrepancy','failed',[0,1,1,4]],['different-clock','blocked',[6,0,0,0]]
 ]){
  const result=runTemperature(kind);
  assert.deepEqual(result,runTemperature(kind));
  assert.equal(result.verification,outcome);
  assert.deepEqual(Object.values(result.totals),totals);
  const bytes=documentBytes(kind);
  assert.equal(await admitBrowserBytes(bytes),'ADMIT');
  assert.equal(admitBytes(bytes),'ADMIT');
  const digest=await digestBytes(bytes),report=referenceReport(result,'Central',digest);
  assert.equal(report.measurement.sha256,digest);
  assert.equal(report.platforms.length,4);
  assert.ok(report.platforms.every(p=>p.verification==='not run'));
  if(kind==='discrepancy'){
   assert.equal(result.document.measurements[2].quality,'unavailable');
   assert.equal(Object.hasOwn(result.document.measurements[2],'value'),false);
   assert.equal(result.rows[4].delta,8);
  }
  if(kind==='different-clock')assert.ok(result.rows.every(r=>r.delta===null));
 }
});

test('candidate text lookup resolves every literal and scenario outcome in its explicit English resource',()=>{
 const source=readFileSync(new URL('../studio/reference-lab.mjs',import.meta.url),'utf8');
 const catalog=JSON.parse(readFileSync(new URL('../studio/reference-lab.en.json',import.meta.url),'utf8'));
 for(const match of source.matchAll(/referenceText\(['"]([^'"]+)['"]/g))assert.ok(Object.hasOwn(catalog,match[1]),match[1]);
 for(const kind of ['nominal','discrepancy','different-clock']){
  for(const key of Object.keys(runTemperature(kind).totals))assert.ok(Object.hasOwn(catalog,key),key);
 }
 for(const key of ['DOCUMENT_SIZE','DOCUMENT_SIZE_CHANGED','NO_DRAFT','DRAFT_NOT_VALIDATED','changed','identical','draftCanceled','noDocument'])
  assert.ok(Object.hasOwn(catalog,key),key);
});
