// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {projectTrace,compareInventories,validateInventory,verifyInventoryFile,newDraft,changeDraft,compareDraft,impactDraft,draftReport,importDraftJSON,exportDraftCSV,importDraftCSV,historicalDraft} from '../requirements/draft-model.mjs';
const rec=(id,parent=null,links=[])=>({id,kind:'system',statement:'A, "quoted" requirement',acceptance:'Test',parent,links});
const add=(d,r)=>changeDraft(d,{type:'add',record:r});
test('hierarchy, duplicate statements, reverse impact, and immutable IDs',()=>{
 const d=add(add(newDraft(),rec('PRQ-A')),rec('PRQ-B','PRQ-A',[{kind:'test',target:'fixture'}]));
 assert.deepEqual(impactDraft(d,'PRQ-A').affected,['PRQ-B']);assert.deepEqual(draftReport(d).duplicates,[['PRQ-A','PRQ-B']]);
 assert.throws(()=>changeDraft(d,{type:'edit',id:'PRQ-A',record:rec('PRQ-C')}),/Immutable/);
 assert.throws(()=>changeDraft(d,{type:'edit',id:'PRQ-A',record:rec('PRQ-A','PRQ-B')}),/cycle/);
 assert.throws(()=>add(d,rec('ZARC-VER-001')),/Invalid/);
 assert.throws(()=>add(d,rec('PRQ-A')),/duplicate/);
 assert.throws(()=>add(d,rec('PRQ-C','PRQ-MISSING')),/Missing parent/);
});
test('dependency cycle and dangling reference refused',()=>{
 const d=add(add(newDraft(),rec('PRQ-A')),rec('PRQ-B',null,[{kind:'depends',target:'PRQ-A'}]));
 assert.throws(()=>changeDraft(d,{type:'edit',id:'PRQ-A',record:rec('PRQ-A',null,[{kind:'depends',target:'PRQ-B'}])}),/Dependency cycle/);
 assert.throws(()=>add(d,rec('PRQ-C',null,[{kind:'depends',target:'PRQ-X'}])),/Invalid dependency/);
});
test('local review, freeze, comments, revision comparison, JSON and CSV roundtrip',()=>{
 let d=add(newDraft(),rec('PRQ-A'));d=add(d,rec('PRQ-B','PRQ-A'));
 assert.deepEqual(compareDraft(historicalDraft(d,1),d).added,['PRQ-B']);
 d=changeDraft(d,{type:'comment',comment:{id:'PRQ-A',author:'Reviewer',text:'Local comment'}});
 d=changeDraft(d,{type:'submit'});d=changeDraft(d,{type:'freeze',reviewer:'Reviewer',reason:'Local check'});
 assert.equal(d.review.scope,'LOCAL REVIEW ONLY');
 assert.throws(()=>add(d,rec('PRQ-C')),/Frozen/);
 assert.deepEqual(importDraftJSON(JSON.stringify(d)),d);
 assert.deepEqual(importDraftCSV(exportDraftCSV(d)).records,d.records);
 assert.equal(changeDraft(d,{type:'reopen'}).state,'DRAFT');
 assert.throws(()=>importDraftCSV('bad'),/Unsupported/);
});

test('project trace joins hierarchy, incoming dependencies, reverse links and pinned IDs',()=>{
 const inventory={schema:1,source:{commit:'a'.repeat(40),baseline:'draft'},ids:{requirements:['ZARC-TEST-001'],clauses:[],needs:[],conditions:[]},files:[]};
 const a={id:'PRQ-A',kind:'need',statement:'Need',acceptance:'Check',parent:null,links:[{kind:'baseline-reference',target:'ZARC-TEST-001'}]};
 const b={id:'PRQ-B',kind:'system',statement:'System',acceptance:'Check',parent:'PRQ-A',links:[{kind:'depends',target:'PRQ-A'},{kind:'baseline-reference',target:'ZARC-UNKNOWN'}]};
 let d=newDraft();d=changeDraft(d,{type:'add',record:a});d=changeDraft(d,{type:'add',record:b});
 const report=projectTrace(d,inventory);assert.deepEqual(report.rows.map(r=>r.depth),[0,1]);assert.deepEqual(report.rows[0].dependents,['PRQ-B']);assert.deepEqual(report.rows[1].unknownBaselineReferences,['ZARC-UNKNOWN']);
 assert.deepEqual(projectTrace(d,inventory,{gap:'UNKNOWN_BASELINE_REFERENCE'}).rows.map(r=>r.id),['PRQ-B']);
 assert.deepEqual(report.reverse.find(r=>r.target==='PRQ-A').requirementIds,['PRQ-B']);
 const next=JSON.parse(JSON.stringify(inventory));next.ids.requirements=['ZARC-TEST-002'];assert.deepEqual(compareInventories(inventory,next).ids.requirements,{added:['ZARC-TEST-002'],removed:['ZARC-TEST-001']});
 next.ids.requirements.push('ZARC-TEST-002');assert.throws(()=>validateInventory(next),/Invalid inventory IDs/);
});
test('baseline file integrity checks exact bytes without promoting approval',async()=>{
 const {webcrypto}=await import('node:crypto');
 const bytes=new TextEncoder().encode('baseline');
 const sha=Array.from(new Uint8Array(await webcrypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 const inventory={schema:1,source:{commit:'b'.repeat(40),baseline:'draft'},ids:{requirements:[],clauses:[],needs:[],conditions:[]},files:[{path:'requirements.csv',bytes:bytes.length,sha256:sha,git_blob:'c'.repeat(40)}]};
 assert.equal((await verifyInventoryFile(inventory,'requirements.csv',bytes,webcrypto)).matches,true);
 assert.equal((await verifyInventoryFile(inventory,'requirements.csv',new TextEncoder().encode('changed!'),webcrypto)).matches,false);
 await assert.rejects(verifyInventoryFile(inventory,'unlisted.csv',bytes,webcrypto),/not in pinned inventory/);
});
