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

import {exactFields,replaceExactField,inspectEngineeringArtifact,inspectZarcPlan,architectureGeometry,projectedBox,exportReferenceSession,restoreReferenceSession,inspectOaifTemplate,compareReferenceMeasurement,inspectZarcRecording} from '../studio/reference-workspace.mjs';
import {variants,relationships} from '../studio/reference-temperature.mjs';
const fixture=name=>new Uint8Array(readFileSync(new URL('../examples/reference-lab/'+name,import.meta.url)));
test('structured field editor preserves every unrelated lexical token and refuses malformed replacements',()=>{
 const raw='{"a/b": [9223372036854775807, 1.00, {"~key": "before"}], "null": null}';
 assert.deepEqual(exactFields(raw).map(f=>[f.path,f.token]),[['/a~1b/0','9223372036854775807'],['/a~1b/1','1.00'],['/a~1b/2/~0key','"before"'],['/null','null']]);
 assert.equal(replaceExactField(raw,'/a~1b/2/~0key','"after"'),raw.replace('before','after'));
 assert.throws(()=>replaceExactField(raw,'/a~1b/1','1, 2'));
 assert.throws(()=>exactFields('{"x":1,"x":2}'));
 assert.throws(()=>exactFields(raw,{limit:1}));
});
test('three specialist fixtures reimport their tracked projections and preserve original source bytes',async()=>{
 for(const kind of ['dbc','ldf','arxml']){
  const bytes=fixture('ambient.'+kind),expected=bytes.slice(),result=await inspectEngineeringArtifact(kind,bytes);
  bytes.fill(0);assert.deepEqual(result.original,expected);assert.equal(result.sha256,await digestBytes(expected));
  assert.equal(result.projectionEquivalent,true,kind);assert.ok(result.reconstructed);assert.match(result.classification,/no OAIF mapping/);
  await assert.rejects(inspectEngineeringArtifact(kind,encode.encode('unsupported')));
 }
 await assert.rejects(inspectEngineeringArtifact('fmu',fixture('ambient.dbc')));
});
test('real pinned ZARC sealed plan is inspected as not run; altered record and old grammar refused',async()=>{
 const bytes=fixture('zarc-plan.json'),plan=await inspectZarcPlan(bytes);assert.equal(plan.record.native_execution,'NOT RUN');
 assert.deepEqual(plan.record.project.cases,['vehicle-baseline','vehicle-revised']);assert.equal(plan.sourceAuthentication,'NOT VERIFIED');
 const value=JSON.parse(new TextDecoder().decode(bytes));value.record.project.name='Changed';
 await assert.rejects(inspectZarcPlan(encode.encode(JSON.stringify(value))),/digest mismatch/);
 await assert.rejects(inspectZarcPlan(encode.encode('{"schema":"old"}')));
 await assert.rejects(inspectZarcPlan(encode.encode(new TextDecoder().decode(bytes).replace('"timeout":300','"timeout":300.0'))));
});
test('both architecture variants have selectable fictional spatial component instances with camera-dependent faces',()=>{
 for(const allocation of Object.values(variants)){
  const geometry=architectureGeometry(allocation);
  assert.deepEqual(geometry.map(g=>g.name),Object.keys(allocation));
  for(const item of geometry){const faces=projectedBox(item.position,item.size,35,35,65);assert.equal(faces.length,6);assert.ok(faces.flatMap(f=>f.points).every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Number.isFinite(p.depth)));assert.notDeepEqual(faces,projectedBox(item.position,item.size,75,35,65));}
 }
});

test('local project session restores committed exact artifacts atomically and refuses tampering or dirty drafts',async()=>{
 const s=createContractSession();s.stage(documentBytes('nominal'));await s.validate();s.apply();
 const other=createContractSession();other.stage(documentBytes('discrepancy'));await other.validate();other.apply();
 const bundle=exportReferenceSession([s,other],'Zonal','discrepancy','Front zone',1),restored=await restoreReferenceSession(bundle);
 assert.equal(restored.active,1);assert.equal(restored.component,'Front zone');assert.deepEqual(restored.sessions[0].committed.bytes,s.committed.bytes);assert.deepEqual(restored.sessions[1].committed.bytes,other.committed.bytes);
 const bad=JSON.parse(new TextDecoder().decode(bundle));bad.records[1].sha256='0'.repeat(64);await assert.rejects(restoreReferenceSession(encode.encode(JSON.stringify(bad))),/digest failed/);
 s.stage(encode.encode('{}'));assert.throws(()=>exportReferenceSession([s],'Central','nominal','Ambient sensor',0));
});

test('all 12 informative frozen templates and declared contexts round trip browser and CLI exact bytes',async()=>{
 const catalog=JSON.parse(new TextDecoder().decode(fixture('oaif-templates.json')));assert.equal(Object.keys(catalog.templates).length,12);
 for(const name of Object.keys(catalog.templates)){
  const template=await inspectOaifTemplate(catalog,name),session=createContractSession();session.stage(template.bytes,template.context,name);
  assert.equal((await session.validate()).status,'ADMIT',name);assert.equal(admitBytes(template.bytes,undefined,template.context),'ADMIT',name);assert.deepEqual(session.apply().bytes,template.bytes);
 }
 catalog.templates['timing.example.json'].text+=' ';await assert.rejects(inspectOaifTemplate(catalog,'timing.example.json'),/digest mismatch/);
});

test('imported OAIF measurement compares exact canonical differences only with matching context',async()=>{
 for(const [kind,status,outside] of [['nominal','passed',0],['discrepancy','failed',1],['different-clock','blocked',0]]){
  const result=await compareReferenceMeasurement(documentBytes(kind));assert.equal(result.verification,status);assert.equal(result.totals['outside tolerance'],outside);assert.match(result.origin,/NOT VERIFIED/);
  if(kind==='discrepancy'){assert.deepEqual(result.rows[4].delta,{numerator:'4',denominator:'5'});assert.equal(result.rows[2].outcome,'missing');}
  if(kind==='different-clock')assert.ok(result.rows.every(r=>r.delta===null));
 }
 await assert.rejects(compareReferenceMeasurement(encode.encode('{"format":"old"}')));
});


test('sealed upstream recording retains exact int64 tokens, separate clocks and original bytes',async()=>{
 const bytes=fixture('zarc-recording.jsonl'),result=await inspectZarcRecording(bytes);
 assert.deepEqual(result.original,bytes);assert.equal(result.observations.length,8);
 assert.equal(result.observations[3].tick,'9223372036854775807');assert.equal(result.observations[3].value,'9223372036854775807');
 assert.equal(result.observations[1].provider,'UART_REPLAY');assert.equal(result.alignment,'NOT ASSERTED');assert.equal(result.acceptance,'NOT RUN');assert.equal(result.sourceAuthentication,'NOT VERIFIED');
 assert.equal(result.sha256,await digestBytes(bytes));
});
test('recording refuses truncation, duplicate keys, noncanonical tokens and resealed invalid metadata',async()=>{
 const raw=new TextDecoder().decode(fixture('zarc-recording.jsonl'));
 async function reseal(change){const parts=change(raw).trimEnd().split('\n');parts.pop();const body=parts.join('\n')+'\n';return encode.encode(body+JSON.stringify({rows:parts.length-1,sha256:await digestBytes(encode.encode(body))})+'\n');}
 for(const source of [encode.encode(raw.slice(0,-1)),encode.encode(raw.replace('"value":200','"value":201')),
  await reseal(s=>s.replace('"value":200','"value":200,"value":200')),
  await reseal(s=>s.replace('"value":200','"value":200.0')),
  await reseal(s=>s.replace('"value":200','"value":9223372036854775808')),
  await reseal(s=>s.replace('"tick":1,','"tick":0,')),
  await reseal(s=>s.replace('"quality":"FUNCTIONAL_MODEL"','"quality":"NATIVE_CAPTURE_MATCHED"')),
  await reseal(s=>s.replace('"source_revision_state":"MEASURED"','"source_revision_state":"PLACEHOLDER"'))])await assert.rejects(inspectZarcRecording(source));
});


test('fictional topology includes only declared allocation endpoints and distinct variant relationships',()=>{
 for(const [variant,edges] of Object.entries(relationships)){
  const allocation=variants[variant];assert.ok(edges.every(([a,b,relation])=>a!==b&&Object.hasOwn(allocation,a)&&Object.hasOwn(allocation,b)&&relation.startsWith('declared ')));
  assert.ok(Object.keys(allocation).every(component=>edges.some(([a,b])=>a===component||b===component)));
  assert.deepEqual(referenceReport(runTemperature(),variant,'test').architecture.relationships,edges);
 }
 assert.notDeepEqual(relationships.Central,relationships.Zonal);
});
