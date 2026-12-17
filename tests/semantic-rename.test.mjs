// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {applySemanticRename} from '../core/semantic-rename.mjs';
const digest = async text => createHash('sha256').update(text).digest('hex');
const docs = [{name:'a.c',text:'int old;\r\nold = old;'},{name:'a.h',text:'extern int old;'}];
async function fixture(){
  const edit = async (i,line,character) => ({document:'src/'+docs[i].name,sourceSha256:await digest(docs[i].text),line,character,endLine:line,endCharacter:character+3,newText:'long_name'});
  const renamePreview = await Promise.all([edit(0,0,4),edit(0,1,0),edit(0,1,6),edit(1,0,11)]);
  return {action:'rename-preview',state:'COMPLETED',acceptance:'NOT RUN',applied:false,totalEdits:4,renamePreview};
}
test('multi-document rename preserves CRLF and original copies',async()=>{
  const result=await applySemanticRename(docs,await fixture(),'long_name',digest);
  assert.deepEqual(result,[{name:'a.c',text:'int long_name;\r\nlong_name = long_name;'},{name:'a.h',text:'extern int long_name;'}]);
  assert.equal(docs[0].text,'int old;\r\nold = old;');
});
test('missing or stale imported source refuses the whole operation',async()=>{
  const report=await fixture();
  await assert.rejects(applySemanticRename(docs.slice(0,1),report,'long_name',digest));
  await assert.rejects(applySemanticRename([docs[0],{...docs[1],text:'extern int new;'}],report,'long_name',digest));
  assert.equal(docs[0].text,'int old;\r\nold = old;');
});
test('overlap, wrong identifier, incomplete and ambiguous edits refuse',async()=>{
  const report=await fixture();
  await assert.rejects(applySemanticRename(docs,report,'different',digest));
  await assert.rejects(applySemanticRename(docs,{...report,totalEdits:5},'long_name',digest));
  const overlap=structuredClone(report);overlap.renamePreview[1]={...overlap.renamePreview[0]};
  await assert.rejects(applySemanticRename(docs,overlap,'long_name',digest));
  const ambiguous=structuredClone(report);ambiguous.renamePreview[1].document='other/a.c';
  await assert.rejects(applySemanticRename(docs,ambiguous,'long_name',digest));
});
test('out of range and non-identifier replacements refuse',async()=>{
  const report=await fixture();report.renamePreview[0].character=999;
  await assert.rejects(applySemanticRename(docs,report,'long_name',digest));
  const invalid=await fixture();invalid.renamePreview[0].character=0;invalid.renamePreview[0].endCharacter=4;
  await assert.rejects(applySemanticRename(docs,invalid,'long_name',digest));
});
test('partial identifier spans refuse without changing imported source',async()=>{
  const original=[{name:'a.c',text:'int older; int behold; int old;'}];
  const report=await fixture();
  const edit={document:'src/a.c',sourceSha256:await digest(original[0].text),line:0,newText:'long_name',endLine:0};
  for(const [character,endCharacter] of [[4,7],[18,21]]){
    const partial={...report,totalEdits:1,renamePreview:[{...edit,character,endCharacter}]};
    await assert.rejects(applySemanticRename(original,partial,'long_name',digest),/semantic rename/);
    assert.equal(original[0].text,'int older; int behold; int old;');
  }
  const valid={...report,totalEdits:1,renamePreview:[{...edit,character:27,endCharacter:30}]};
  assert.deepEqual(await applySemanticRename(original,valid,'long_name',digest),[{name:'a.c',text:'int older; int behold; int long_name;'}]);
});
