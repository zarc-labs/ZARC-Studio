/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openProjectStore,PROJECT_STORE_FILES as F} from '../services/storage.mjs';
import {createProject,serializeProject} from '../lab/project.mjs';
import {autosaveRevisions,runProjectAutosave} from '../cli/project-autosave.mjs';
const project=name=>serializeProject(createProject({name}));
async function collect(iterator){const result=[];for await(const event of iterator)result.push(event);return result}
test('PRJ-011 explicit autosave preserves last valid revision and skips identical writes',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-autosave-'));const store=await openProjectStore(root);
 try{
  const documents=[project('One'),project('One'),project('Two')];
  const events=await collect(autosaveRevisions(store,async()=>documents.shift(),{expectedSha256:null,samples:3,intervalMs:100,wait:async()=>{}}));
  assert.deepEqual(events.map(x=>x.changed),[true,false,true]);
  assert.equal(await readFile(join(root,F.project),'utf8'),project('Two'));
  assert.equal(await readFile(join(root,F.previous),'utf8'),project('One'));
  await assert.rejects(collect(autosaveRevisions(store,async()=>'{broken',{expectedSha256:events[2].sha256})),/Malformed project/);
  assert.equal(await readFile(join(root,F.project),'utf8'),project('Two'));
 }finally{await store.close();await rm(root,{recursive:true,force:true})}
});
test('PRJ-011 refuses stale destination and never overwrites an external change',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-autosave-'));const store=await openProjectStore(root);
 try{
  const iterator=autosaveRevisions(store,async()=>project('Local'),{expectedSha256:null,samples:2,intervalMs:100,wait:async()=>writeFile(join(root,F.project),project('External'))});
  assert.equal((await iterator.next()).value.changed,true);
  await assert.rejects(iterator.next(),/Stale project revision/);
  assert.equal(await readFile(join(root,F.project),'utf8'),project('External'));
  await assert.rejects(collect(autosaveRevisions(store,async()=>project('Other'))),/Explicit expected/);
 }finally{await store.close();await rm(root,{recursive:true,force:true})}
});
test('PRJ-011 CLI requires explicit pin and input and releases lock',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-autosave-cli-'));const input=join(root,'input.json');let output='',errors='';
 try{
  await writeFile(input,project('One'));
  const streams={out:{write:s=>output+=s},err:{write:s=>errors+=s}};
  assert.equal(await runProjectAutosave(['project',root,input,'none','1','100'],streams),0);
  assert.equal(JSON.parse(output).changed,true);assert.equal(errors,'');
  await assert.rejects(readFile(join(root,F.lock)),{code:'ENOENT'});
  output='';assert.equal(await runProjectAutosave(['project',root,input,'none','1','100'],streams),1);
  assert.equal(output,'');assert.match(errors,/Stale/);
 }finally{await rm(root,{recursive:true,force:true})}
});
