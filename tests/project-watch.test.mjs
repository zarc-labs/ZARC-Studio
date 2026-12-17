/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openProjectStore,PROJECT_STORE_FILES as F} from '../services/storage.mjs';
import {createProject,serializeProject} from '../lab/project.mjs';
import {observeRevisions,runProjectWatch} from '../cli/project-watch.mjs';
const project=name=>serializeProject(createProject({name}));
async function collect(iterator){const result=[];for await(const event of iterator)result.push(event);return result}
test('PRJ-010 observes missing, changed, corrupt and removed revisions without emitting content',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-watch-'));const store=await openProjectStore(root);
 try{
  let step=0;
  const wait=async()=>{
   ++step;
   if(step===1)await writeFile(join(root,F.project),project('One'));
   if(step===3)await writeFile(join(root,F.project),'{broken');
   if(step===4)await rm(join(root,F.project));
  };
  const events=await collect(observeRevisions(store,{samples:5,intervalMs:100,wait}));
  assert.deepEqual(events.map(x=>[x.sample,x.state]),[[1,'MISSING'],[2,'VALID'],[4,'CORRUPT'],[5,'MISSING']]);
  assert.ok(events.every(e=>Object.keys(e).join(',')==='sample,state,sha256'));
 }finally{await store.close();await rm(root,{recursive:true,force:true})}
});
test('PRJ-010 bounds and read failure refuse without hidden retry',async()=>{
 let reads=0;
 const store={read:async()=>{reads++;throw Error('read refused')}};
 for(const options of [{samples:0},{samples:601},{intervalMs:99},{samples:600,intervalMs:60000}]){
  await assert.rejects(collect(observeRevisions(store,options)),/Samples|Interval|window/);
 }
 assert.equal(reads,0);
 await assert.rejects(collect(observeRevisions(store)),/read refused/);assert.equal(reads,1);
});
test('PRJ-010 CLI releases cooperative lock after bounded observation',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-watch-cli-'));let output='',errors='';
 try{
  assert.equal(await runProjectWatch(['project',root,'1','100'],{out:{write:s=>output+=s},err:{write:s=>errors+=s}}),0);
  assert.deepEqual(JSON.parse(output),{sample:1,state:'MISSING',sha256:null});
  await assert.rejects(readFile(join(root,F.lock)),{code:'ENOENT'});assert.equal(errors,'');
 }finally{await rm(root,{recursive:true,force:true})}
});
