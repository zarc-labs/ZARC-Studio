import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newDraft,changeDraft,compareDraft,impactDraft,draftReport,importDraftJSON,exportDraftCSV,importDraftCSV,historicalDraft} from '../requirements/draft-model.mjs';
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
