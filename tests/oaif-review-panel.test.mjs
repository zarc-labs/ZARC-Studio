/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {EDITION6_ARTIFACTS} from '../studio/edition6-candidate-authority.mjs';
import {PINNED_OAIF_REVISION,PINNED_OAIF_TREE} from '../core/oaif-revision.mjs';
import {inspectPinnedReview} from '../lab/oaif-review-inspection.mjs';
import {reviewView,createReviewSession,MAX_REVIEW_BYTES,inspectPinnedInput,edition6CandidateView,analyseEdition6Draft,edition6ResultView,createEdition6DraftHistory,editEdition6Draft,edition6CatalogueView,describeEdition6Topology,readEdition6DraftFile,editEdition6Section,EDITION6_EDITABLE_SECTIONS} from '../studio/oaif-review-panel.mjs';
import {EDITION6_SOURCE,BUNDLE_SCHEMA_TEXT,SPEED_EXAMPLE_TEXT,checkEdition6Structure,edition6CanonicalText,checkEdition6CoreRules,compareEdition6Bundles,RESULT_SCHEMA_TEXT,checkEdition6ResultStructure,migrateEdition6TemperatureSubset,restoreEdition6TemperatureSubset,edition6MappingCatalogue,GENESIS_EXAMPLE_TEXT} from '../studio/edition6-candidate-schema.mjs';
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

// Edition 6 source preview is distinct from legacy admission.
test('edition 6 preview preserves declared identity, semantics and explicit non-admission',async()=>{
 const b=bytes({format:'oaif/6.0.0',contract:{id:'org.example.vehicle',version:'1.0.0',
  members:[{name:'speed',kind:'property',type:'float32',unit:'km/h',meaning:'vehicle-ground-speed',access:'read'}]},
  twin:[{measured:[42.25]}]});
 const model=await inspectPinnedInput(b,pin(b));
 assert.equal(model.kind,'EDITION6_CANDIDATE_PREVIEW');
 assert.equal(model.admission,'NOT_RUN');
 assert.equal(model.source_sha256,pin(b));
 assert.deepEqual(edition6CandidateView(model,'speed').rows,[['speed','property','float32','km/h','vehicle-ground-speed','read']]);
 assert.equal(edition6CandidateView(model,'missing').count,0);
 assert.deepEqual(model.sections,[['twin','1']]);
});
test('edition 6 source preview rejects a mismatched pin and duplicate keys',async()=>{
 const b=bytes({format:'oaif/6.0.0',contract:{id:'org.example.vehicle',version:'1.0.0',members:[]}});
 await assert.rejects(inspectPinnedInput(b,'0'.repeat(64)),TypeError);
 const duplicate=new TextEncoder().encode('{"format":"oaif/6.0.0","contract":{"id":"a","id":"b","version":"1.0.0","members":[]}}');
 await assert.rejects(inspectPinnedInput(duplicate,pin(duplicate)),TypeError);
});

test('pinned Edition 6 source and example have their recorded exact byte identities',()=>{
 assert.equal(createHash('sha256').update(BUNDLE_SCHEMA_TEXT).digest('hex'),EDITION6_SOURCE.schema_sha256);
 assert.equal(createHash('sha256').update(SPEED_EXAMPLE_TEXT).digest('hex'),EDITION6_SOURCE.example_sha256);
 assert.equal(EDITION6_SOURCE.revision,'154a7585881b06a0e45547a9b7536eec277e62d3');
});
test('upstream speed example receives structural result but no semantic or qualification claim',async()=>{
 const b=new TextEncoder().encode(SPEED_EXAMPLE_TEXT);
 const model=await inspectPinnedInput(b,pin(b));
 assert.equal(model.structure.status,'STRUCTURE_ACCEPTED');
 assert.equal(model.structure.issues.length,0);
 assert.equal(model.source_pin_verified,true);
 assert.equal(model.admission,'NOT_RUN');
 assert.equal(model.qualification,'NOT_RUN');
 const draft=await analyseEdition6Draft(SPEED_EXAMPLE_TEXT);
 assert.equal(draft.source_pin_verified,false);
 assert.equal(draft.bundle_digest,model.bundle_digest);
 assert.equal(draft.contract_digest,model.contract_digest);
 assert.equal(draft.source_text,SPEED_EXAMPLE_TEXT);
});
test('closed fields and missing mandatory member properties appear in structural issue paths',()=>{
 const bundle=JSON.parse(SPEED_EXAMPLE_TEXT);
 bundle.contract.extra=true;
 delete bundle.contract.members[0].meaning;
 const outcome=checkEdition6Structure(bundle);
 assert.equal(outcome.status,'STRUCTURE_REFUSED');
 assert.ok(outcome.issues.some(x=>x.path==='/contract/extra'&&x.code==='ADDITIONAL_PROPERTY'));
 assert.ok(outcome.issues.some(x=>x.path==='/contract/members/0/meaning'&&x.code==='REQUIRED'));
 assert.equal(outcome.semantic_admission,'NOT_RUN');
});
test('canonical identities are independent of source key order but not array order',async()=>{
 const draft=JSON.parse(SPEED_EXAMPLE_TEXT);
 const m=await analyseEdition6Draft(SPEED_EXAMPLE_TEXT);
 const reordered=await analyseEdition6Draft(JSON.stringify({contract:draft.contract,format:draft.format}));
 assert.notEqual(m.source_sha256,reordered.source_sha256);
 assert.equal(m.bundle_digest,reordered.bundle_digest);
 assert.equal(m.contract_digest,reordered.contract_digest);
 assert.notEqual(edition6CanonicalText([1,2]),edition6CanonicalText([2,1]));
});
test('draft edits cannot imply approval or replace original source digest',async()=>{
 const one=await analyseEdition6Draft(SPEED_EXAMPLE_TEXT);
 const edited=JSON.parse(SPEED_EXAMPLE_TEXT);
 edited.contract.members[0].name='editedSpeed';
 const two=await analyseEdition6Draft(JSON.stringify(edited));
 assert.notEqual(one.contract_digest,two.contract_digest);
 assert.notEqual(one.source_sha256,two.source_sha256);
 assert.equal(two.admission,'NOT_RUN');
 assert.equal(two.source_pin_verified,false);
});

test('candidate core checks preserve explicit non-admission',()=>{
 const bundle=JSON.parse(SPEED_EXAMPLE_TEXT);
 const outcome=checkEdition6CoreRules(bundle);
 assert.equal(outcome.status,'CORE_RULES_CHECKED');
 assert.equal(outcome.semantic_admission,'NOT_RUN');
 assert.equal(outcome.issues.length,0);
 bundle.contract.members.push(structuredClone(bundle.contract.members[0]));
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='DUPLICATE'));
 bundle.contract.members.pop();
 bundle.contract.members[0].type='@Missing';
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='UNKNOWN_TYPE'));
});
test('candidate type graphs distinguish a cycle and a chain over 64 levels',()=>{
 const bundle=JSON.parse(SPEED_EXAMPLE_TEXT);
 bundle.contract.types=[{name:'Loop',kind:'optional',element:'@Loop'}];
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='TYPE_CYCLE_OR_DEPENDENCY'));
 bundle.contract.types=Array.from({length:64},(_,i)=>({name:'T'+i,kind:'optional',element:i===63?'uint8':'@T'+(i+1)}));
 assert.equal(checkEdition6CoreRules(bundle).status,'CORE_RULES_CHECKED');
 bundle.contract.types.unshift({name:'Longer',kind:'optional',element:'@T0'});
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='TYPE_DEPTH'));
});
test('candidate exact decimal range order and flag width do not round integer strings',()=>{
 const bundle=JSON.parse(SPEED_EXAMPLE_TEXT);
 bundle.contract.members[0].range=['9007199254740993','9007199254740992'];
 bundle.contract.types=[{name:'Bits',kind:'flags',bits:8,symbols:[{name:'Invalid',value:3},{name:'TooWide',value:256}]}];
 const issues=checkEdition6CoreRules(bundle).issues;
 assert.ok(issues.some(issue=>issue.code==='RANGE_ORDER'));
 assert.ok(issues.some(issue=>issue.code==='FLAG_SINGLE_BIT'));
 assert.ok(issues.some(issue=>issue.code==='ENUM_WIDTH'));
});
test('selected profile requires the declared sections; invalid structure is not a core pass',()=>{
 const bundle=JSON.parse(SPEED_EXAMPLE_TEXT);
 bundle.profiles=['automotive'];
 const structural=checkEdition6Structure(bundle);
 assert.ok(structural.issues.some(issue=>issue.code==='REQUIRED'&&issue.path==='/mapping'));
 assert.equal(checkEdition6CoreRules(bundle).status,'CORE_RULES_NOT_RUN');
 bundle.profiles=['embedded'];
 const result=checkEdition6CoreRules(bundle);
 assert.ok(result.issues.some(issue=>issue.code==='EMBEDDED_WIRE_REQUIRED'));
 delete bundle.contract.members[0].meaning;
 assert.equal(checkEdition6CoreRules(bundle).status,'CORE_RULES_NOT_RUN');
});
test('comparison reports member additions, breaking edits and side-section changes separately',()=>{
 const before=JSON.parse(SPEED_EXAMPLE_TEXT),after=structuredClone(before);
 after.contract.members.push({...after.contract.members[0],name:'anotherSpeed'});
 assert.equal(compareEdition6Bundles(before,after).status,'MEMBER_ADDITIONS');
 after.profiles=['core'];
 const sides=compareEdition6Bundles(before,after);
 assert.equal(sides.status,'REASSESS_SIDE_SECTIONS');
 assert.equal(sides.member_result,'COMPATIBLE_MEMBER_SCOPE');
 assert.deepEqual(sides.side_sections,['profiles']);
 after.contract.members[0].meaning='newMeaning';
 const changed=compareEdition6Bundles(before,after);
 assert.equal(changed.status,'BREAKING');
 assert.ok(changed.rows.some(row=>row.kind==='CHANGED'&&row.fields.includes('meaning')));
 assert.equal(changed.admission,'NOT_RUN');
 after.contract.id='other.contract';
 assert.equal(compareEdition6Bundles(before,after).status,'DIFFERENT_CONTRACT');
 delete after.contract.members;
 assert.equal(compareEdition6Bundles(before,after).status,'COMPARISON_REFUSED');
});

const resultFixture=()=>({format:'oaif.result/1',edition:'oaif/6.0.0',level:'L1',
 specification:EDITION6_SOURCE.revision,verifier:EDITION6_SOURCE.verifier_revision,
 contract:'sha256:'+'1'.repeat(64),bundle:'sha256:'+'2'.repeat(64),profiles:['core'],
 run:'synthetic-fixture',attempt:1,outcome:'pass',
 checks:[{id:'example',expected:'PASS',observed:'PASS'}],
 limitations:['Synthetic fixture; no execution evidence.'],
 evidence:[{kind:'contract',path:'fixture.json',digest:'sha256:'+'3'.repeat(64)}]});
test('result schema bytes are pinned and levels require distinct evidence fields',()=>{
 assert.equal(createHash('sha256').update(RESULT_SCHEMA_TEXT).digest('hex'),EDITION6_SOURCE.result_schema_sha256);
 const record=resultFixture();
 assert.equal(checkEdition6ResultStructure(record).status,'RESULT_STRUCTURE_ACCEPTED');
 for(const level of ['L2','L3','L4']){
  record.level=level;
  assert.equal(checkEdition6ResultStructure(record).status,'RESULT_STRUCTURE_REFUSED');
 }
 record.level='L1';record.evidence[0].kind='wire';
 assert.equal(checkEdition6ResultStructure(record).status,'RESULT_STRUCTURE_REFUSED');
});
test('result import displays recorded assertions and does not imply evidence verification',async()=>{
 const b=bytes(resultFixture()),model=await inspectPinnedInput(b,pin(b));
 assert.equal(model.kind,'EDITION6_RESULT_PREVIEW');
 assert.equal(model.outcome,'pass');
 assert.equal(model.level,'L1');
 assert.equal(model.evidence_verification,'NOT_RUN');
 assert.equal(model.qualification,'NOT_RUN');
 assert.equal(model.admission,'NOT_RUN');
 assert.deepEqual(edition6ResultView(model,'fixture.json').rows,[['Evidence','contract','fixture.json','sha256:'+'3'.repeat(64)]]);
 assert.equal(edition6ResultView(model,'missing').count,0);
 await assert.rejects(inspectPinnedInput(b,'0'.repeat(64)),TypeError);
});
test('structurally invalid result does not present an asserted level or outcome',async()=>{
 const result=resultFixture();result.level='L4';
 const b=bytes(result),model=await inspectPinnedInput(b,pin(b));
 assert.equal(model.structure.status,'RESULT_STRUCTURE_REFUSED');
 assert.equal(model.level,null);assert.equal(model.outcome,null);
 assert.deepEqual(model.rows,[]);
});

// Exact semantic objects from the pinned OAIF temperature example trio.
const legacyTemperature={"format":"oaif/3.0.0","id":"org.example.cabin_temperature","version":"1.0.0","description":"Reports the current cabin temperature.","members":{"temperature":{"kind":"property","type":"float32","access":"read","unit":"Cel","range":["-40","85"]}}};
const explicitMeanings={"temperature":"cabin-air-temperature"};
const migratedTemperature={"format":"oaif/6.0.0","contract":{"id":"org.example.cabin_temperature","version":"1.0.0","description":"Reports the current cabin temperature.","members":[{"kind":"property","type":"float32","access":"read","unit":"Cel","range":["-40","85"],"name":"temperature","meaning":"cabin-air-temperature"}]}};

test('legacy migration and restoration match the pinned semantic subset',()=>{
 const candidate=migrateEdition6TemperatureSubset(legacyTemperature,explicitMeanings);
 assert.deepEqual(candidate,migratedTemperature);
 assert.deepEqual(restoreEdition6TemperatureSubset(candidate,explicitMeanings),legacyTemperature);
 assert.equal(legacyTemperature.members.temperature.range[0],'-40');
});
test('migration refuses missing meanings, changed access, metadata or meaning mismatch',()=>{
 assert.throws(()=>migrateEdition6TemperatureSubset(legacyTemperature,{}),/MEANINGS_REQUIRED/);
 assert.throws(()=>migrateEdition6TemperatureSubset({...legacyTemperature,extra:true},explicitMeanings),/UNSUPPORTED_LEGACY/);
 const changed=structuredClone(legacyTemperature);changed.members.temperature.access='write';
 assert.throws(()=>migrateEdition6TemperatureSubset(changed,explicitMeanings),/UNSUPPORTED_MEMBER/);
 assert.throws(()=>restoreEdition6TemperatureSubset(migratedTemperature,{temperature:'other'}),/MEANING_MISMATCH/);
 assert.throws(()=>restoreEdition6TemperatureSubset({...migratedTemperature,profiles:['core']},explicitMeanings),/UNSUPPORTED_METADATA/);
});
test('draft history reproduces original text including invalid intermediate edits',()=>{
 const history=createEdition6DraftHistory('original',2,100);
 history.set('{');history.set('{}');
 assert.equal(history.undo(),'{');assert.equal(history.undo(),'original');assert.equal(history.canUndo,false);
 assert.equal(history.redo(),'{');history.set('changed');assert.equal(history.canRedo,false);
 history.set('x');history.set('y');assert.equal(history.undo(),'x');assert.equal(history.undo(),'changed');
 assert.equal(history.canUndo,false);
});
test('visual draft edits preserve non-edited data and reject implicit renaming',()=>{
 const original=JSON.parse(SPEED_EXAMPLE_TEXT);
 original.contract.members[0].range=['0','100'];
 original.profiles=['core'];
 const source=JSON.stringify(original),identity={id:'org.example.vehicle',version:'1.1.0'};
 const fields={name:'speed',kind:'property',type:'float32',unit:'km/h',meaning:'vehicle-ground-speed',access:'read'};
 const edited=JSON.parse(editEdition6Draft(source,0,{...fields,unit:'m/s'},identity));
 assert.deepEqual(edited.contract.members[0].range,['0','100']);
 assert.deepEqual(edited.profiles,['core']);
 assert.equal(edited.contract.version,'1.1.0');assert.equal(original.contract.version,'1.0.0');
 assert.throws(()=>editEdition6Draft(source,0,{...fields,name:'changed'},identity),/RENAME_REQUIRES_SOURCE_EDIT/);
 const added=editEdition6Draft(source,-1,{...fields,name:'otherSpeed'},identity);
 assert.equal(JSON.parse(added).contract.members.length,2);
 assert.equal(JSON.parse(editEdition6Draft(added,1,null,identity)).contract.members.length,1);
});
test('catalogue is a searchable independent copy of the exact pinned declarations',()=>{
 const authoritative=JSON.parse(BUNDLE_SCHEMA_TEXT)['x-oaif-mappings'];
 assert.deepEqual(edition6MappingCatalogue(),authoritative);
 const rows=edition6CatalogueView('Vehicle.Speed');
 assert.ok(rows.some(row=>row[1]==='VSS'));
 assert.equal(edition6CatalogueView('not-a-catalogue-entry').length,0);
 const copy=edition6MappingCatalogue();copy[0].target='incorrect';
 assert.equal(edition6MappingCatalogue()[0].target,authoritative[0].target);
});

test('candidate corpus carries every declared artifact with exact object identities',()=>{
 const corpus=JSON.parse(readFileSync(new URL('../docs/oaif-edition6-candidate-corpus.json',import.meta.url),'utf8'));
 const actual=corpus.artifacts.map(({text,...row})=>{
  const data=Buffer.from(text,'utf8');
  assert.equal(data.length,row.bytes,row.path);
  assert.equal(createHash('sha256').update(data).digest('hex'),row.sha256,row.path);
  assert.equal(createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex'),row.blob,row.path);
  return row;
 });
 assert.deepEqual(actual,EDITION6_ARTIFACTS);
 assert.equal(corpus.revision,PINNED_OAIF_REVISION);
 assert.equal(corpus.tree,PINNED_OAIF_TREE);
 assert.equal(EDITION6_SOURCE.revision,PINNED_OAIF_REVISION);
 assert.equal(EDITION6_SOURCE.tree,PINNED_OAIF_TREE);
 const release=JSON.parse(corpus.artifacts.find(row=>row.path==='edition6/release.json').text);
 assert.deepEqual(Object.fromEntries(actual.map(row=>[row.path,row.classification])),release.artifacts);
 assert.equal(EDITION6_SOURCE.artifact_count,actual.length);
 assert.equal(release.publication,'blocked');
});

const candidateCorpus=JSON.parse(readFileSync(new URL('../docs/oaif-edition6-candidate-corpus.json',import.meta.url),'utf8'));
const candidateFixture=name=>JSON.parse(candidateCorpus.artifacts.find(row=>row.path==='edition6/'+name).text);
test('typed example and selected pinned negative cases exercise offline declaration rules',()=>{
 const typed=candidateFixture('typed.json');
 assert.equal(checkEdition6CoreRules(typed).status,'CORE_RULES_CHECKED');
 const expectations={
  'TYPE-FIXED':'FIXED_STORAGE_TYPE','TYPE-MAP_KEY':'MAP_KEY_TYPE',
  'TYPE-TENSOR':'TENSOR_ELEMENT_TYPE','TYPE-WIRE_SIZE':'WIRE_SIZE',
  'TYPE-TWIN':'TWIN_TOLERANCE','TYPE-UNREACHABLE':'STATE_UNREACHABLE',
  'TYPE-EXTENSION':'EXTENSION_REQUIRED_UNKNOWN'
 };
 const cases=candidateFixture('cases.json');
 for(const [id,code] of Object.entries(expectations)){
  const fixture=structuredClone(typed),entry=cases.find(row=>row.id===id);
  for(const [path,value] of Object.entries(entry.set)){
   const keys=path.split('/'),parent=keys.slice(0,-1).reduce((item,key)=>item[key],fixture);
   parent[keys.at(-1)]=structuredClone(value);
  }
  const outcome=checkEdition6CoreRules(fixture);
  assert.equal(outcome.status,'CORE_RULES_REFUSED',id);
  assert.ok(outcome.issues.some(issue=>issue.code===code),id);
  assert.equal(outcome.semantic_admission,'NOT_RUN');
 }
});
test('integer and floating declaration bounds retain exact decimal limits',()=>{
 const bundle=JSON.parse(SPEED_EXAMPLE_TEXT),member=bundle.contract.members[0];
 member.type='uint64';member.range=['0','18446744073709551615'];
 assert.equal(checkEdition6CoreRules(bundle).status,'CORE_RULES_CHECKED');
 member.range[1]='18446744073709551616';
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='RANGE_TYPE_OR_BOUNDS'));
 member.type='int8';member.range=['-128','127.0'];
 assert.equal(checkEdition6CoreRules(bundle).status,'CORE_RULES_CHECKED');
 member.range[0]='-128.1';
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='RANGE_TYPE_OR_BOUNDS'));
 member.type='float16';member.range=['-65504','65504'];
 assert.equal(checkEdition6CoreRules(bundle).status,'CORE_RULES_CHECKED');
 member.range[1]='65504.1';
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='RANGE_TYPE_OR_BOUNDS'));
});
test('packed width uses exact bounded storage calculations for named definitions',()=>{
 const bundle=candidateFixture('typed.json');
 const tensor=bundle.contract.types.find(type=>type.kind==='tensor');
 tensor.shape=[Number.MAX_SAFE_INTEGER,2];
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='TYPE_STORAGE_SIZE'));
});
test('offline twin sample tolerance compares decimal spellings inclusively',()=>{
 const bundle=JSON.parse(SPEED_EXAMPLE_TEXT);
 bundle.twin=[{member:'speed',unit:'km/h',measured:[0.3],simulated:[0.1],tolerance:0.2}];
 assert.equal(checkEdition6CoreRules(bundle).status,'CORE_RULES_CHECKED');
 bundle.twin[0].tolerance=0.199;
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='TWIN_TOLERANCE'));
 bundle.twin[0].unit='m/s';
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='TWIN_UNIT_MISMATCH'));
});
test('declared energy budget comparison avoids unsafe multiplication rounding',()=>{
 const bundle=JSON.parse(SPEED_EXAMPLE_TEXT);
 bundle.node=[candidateFixture('vehicle.json').node[0]];
 bundle.power=[{node:bundle.node[0].id,powerMw:500,limitMw:500,durationMs:1000,budgetMj:500,temperatureMc:60000,ceilingMc:60000}];
 assert.equal(checkEdition6CoreRules(bundle).status,'CORE_RULES_CHECKED');
 bundle.power[0].budgetMj=499;
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='POWER_ENERGY_BUDGET'));
});
test('local link example rejects mismatch and duplicate or cyclic relationships',()=>{
 const bundle=candidateFixture('links.json');
 assert.equal(checkEdition6CoreRules(bundle).status,'CORE_RULES_CHECKED');
 bundle.link[0].scaleNumerator=6;
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='LINK_CONVERSION'));
 bundle.link[0].scaleNumerator=5;
 bundle.link.push({producer:'converted',consumer:'speed',scaleNumerator:18,scaleDenominator:5,mandatory:[],loss:[]});
 assert.ok(checkEdition6CoreRules(bundle).issues.some(issue=>issue.code==='LINK_CYCLE'));
});

test('pinned Genesis example presents exactly six declared nodes without implying a run',async()=>{
 assert.equal(createHash('sha256').update(GENESIS_EXAMPLE_TEXT).digest('hex'),EDITION6_SOURCE.genesis_sha256);
 const bundle=JSON.parse(GENESIS_EXAMPLE_TEXT);
 assert.deepEqual(bundle,candidateFixture('genesis-zonal.json'));
 const model=await analyseEdition6Draft(GENESIS_EXAMPLE_TEXT);
 assert.equal(model.structure.status,'STRUCTURE_ACCEPTED');
 assert.equal(model.topology.status,'DECLARATION_ONLY');
 assert.equal(model.topology.runtime,'NOT_RUN');
 assert.equal(model.topology.nodeRows.length,6);
 assert.equal(model.topology.deploymentRows.length,bundle.deployment.length);
 assert.equal(model.topology.serviceRows.length,bundle.service.length);
 assert.ok(model.topology.nodeRows.some(row=>row[0]==='central'));
 assert.ok(model.topology.deploymentRows.every(row=>row[3]==='MATCH'));
 assert.equal(model.admission,'NOT_RUN');
 assert.equal(describeEdition6Topology(JSON.parse(SPEED_EXAMPLE_TEXT),'sha256:unused'),null);
});

test('reopen local draft text without requiring valid JSON or a source pin',async()=>{
 const source='{broken\r\n';
 const input=new TextEncoder().encode(source);
 assert.deepEqual(await readEdition6DraftFile(file(input)),{text:'{broken\n',line_endings_normalized:true});
 await assert.rejects(readEdition6DraftFile({size:1,arrayBuffer:async()=>new ArrayBuffer(2)}),/DRAFT_FILE_SIZE_CHANGED/);
 await assert.rejects(readEdition6DraftFile({size:MAX_REVIEW_BYTES+1}),/DRAFT_FILE_SIZE/);
 await assert.rejects(readEdition6DraftFile(file(new Uint8Array([0xff]))),TypeError);
});
test('editing one optional Edition 6 array preserves unrelated declaration data',()=>{
 const source=GENESIS_EXAMPLE_TEXT,original=JSON.parse(source);
 assert.ok(EDITION6_EDITABLE_SECTIONS.includes('contract.types'));
 assert.ok(EDITION6_EDITABLE_SECTIONS.includes('node'));
 const changed=JSON.parse(editEdition6Section(source,'node','[]'));
 assert.deepEqual(changed,{...original,node:[]});
 const removed=JSON.parse(editEdition6Section(source,'node',null));
 const {node,...remainder}=original;
 assert.deepEqual(removed,remainder);
 const types=JSON.parse(editEdition6Section(source,'contract.types','[]'));
 assert.deepEqual(types,{...original,contract:{...original.contract,types:[]}});
 assert.throws(()=>editEdition6Section(source,'contract','[]'),/DRAFT_SECTION_UNKNOWN/);
 assert.throws(()=>editEdition6Section(source,'node','{}'),/DRAFT_SECTION_ARRAY_REQUIRED/);
});
