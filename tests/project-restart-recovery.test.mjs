/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Programme C / C02 acceptance: a project must survive application restart
   and supported failure/recovery scenarios without losing data that the
   persistence contract promises to preserve (the current revision, the
   previous revision, the recovery copy, and the declared configuration-only
   workspace document). Every scenario below restarts the owning component:
   a fresh store instance, a separate spawned CLI process, or a fresh binding
   session over persisted bytes. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createProject,serializeProject,parseProject,createProjectWorkspace,exportArchitectureSnapshot,parseArchitectureSnapshot,createWorkspaceProjectBinding} from '../lab/project.mjs';
import {openProjectStore,openWorkspaceStore,PROJECT_STORE_FILES as P,WORKSPACE_STORE_FILES as W} from '../services/storage.mjs';
import {autosaveRevisions} from '../cli/project-autosave.mjs';
import {createPortableProjectPaths,parsePortableProjectPaths} from '../core/portable-project-paths.mjs';
import {createProjectSharingPackage,inspectProjectSharingPackage} from '../tools/project-sharing-package.mjs';
const project=name=>serializeProject(createProject({name,kind:'EV',architecture:'zonal'}));
const hash=value=>createHash('sha256').update(value).digest('hex');
const workspaceText=(...names)=>{const w=createProjectWorkspace();for(const name of names)w.add(project(name));return w.exportText()};
const cli=name=>fileURLToPath(new URL('../cli/'+name,import.meta.url));
async function directory(run){const root=await mkdtemp(join(tmpdir(),'studio-c02-'));try{await run(root)}finally{await rm(root,{recursive:true,force:true})}}

test('C02 a saved project survives application restart and reopen in a fresh store instance',()=>directory(async root=>{
 let store=await openProjectStore(root);
 const first=await store.save(project('Alpha'),null);
 const second=await store.save(project('Beta'),first.sha256);
 await store.close();
 // Application restart: a new owner opens the same directory again.
 store=await openProjectStore(root);
 const state=await store.read();
 assert.equal(state.state,'VALID');
 assert.equal(state.sha256,second.sha256);
 assert.equal(state.project.name,'Beta');
 assert.equal(await readFile(join(root,P.project),'utf8'),project('Beta'));
 assert.equal(await readFile(join(root,P.previous),'utf8'),project('Alpha'),'The retained previous revision survives the restart');
 await store.close();
 assert.equal((await readdir(root)).includes(P.lock),false);
}));

test('C02 autosave and watch CLIs persist through separate process runs with full version history',()=>directory(async root=>{
 const input=join(root,'input.json');
 const call=(script,...args)=>spawnSync(process.execPath,[cli(script),...args],{encoding:'utf8',timeout:30000});
 await writeFile(input,project('One'));
 const saved=call('project-autosave.mjs','project',root,input,'none','1','100');
 assert.equal(saved.status,0,saved.stderr);
 const first=JSON.parse(saved.stdout);
 assert.equal(first.changed,true);assert.match(first.sha256,/^[a-f0-9]{64}$/);
 await writeFile(input,project('Two'));
 const again=call('project-autosave.mjs','project',root,input,first.sha256,'1','100');
 assert.equal(again.status,0,again.stderr);
 const second=JSON.parse(again.stdout);
 assert.equal(second.sha256,hash(project('Two')));
 // A fresh process observes the persisted revision exactly.
 const watched=call('project-watch.mjs','project',root,'1','100');
 assert.equal(watched.status,0,watched.stderr);
 const observed=JSON.parse(watched.stdout);
 assert.deepEqual(observed,{sample:1,state:'VALID',sha256:second.sha256});
 assert.equal(await readFile(join(root,P.project),'utf8'),project('Two'));
 assert.equal(await readFile(join(root,P.previous),'utf8'),project('One'));
 assert.equal((await readdir(root)).includes(P.lock),false,'Each process released its cooperative lock');
}));

test('C02 crash corruption is recovered explicitly and the recovered revision survives a further restart',()=>directory(async root=>{
 let store=await openProjectStore(root);
 const first=await store.save(project('Alpha'),null);
 await store.save(project('Beta'),first.sha256);
 await store.close();
 // Failure injection outside the store: the current file is damaged.
 const corrupt=Buffer.from([0xff,0xfe,0x00]);
 await writeFile(join(root,P.project),corrupt);
 store=await openProjectStore(root);
 const observed=await store.read();
 assert.equal(observed.state,'CORRUPT');
 assert.equal(observed.sha256,hash(corrupt));
 await assert.rejects(store.save(project('Replacement'),observed.sha256),/corrupt/,'A corrupt current revision is never overwritten silently');
 const recovered=await store.restorePrevious(observed.sha256);
 assert.equal(recovered.project.name,'Alpha');
 assert.equal(recovered.sha256,first.sha256);
 await store.close();
 // A second restart proves the recovered bytes are the durable state.
 store=await openProjectStore(root);
 const again=await store.read();
 assert.equal(again.state,'VALID');
 assert.equal(again.project.name,'Alpha');
 assert.deepEqual(await readFile(join(root,P.recovery)),corrupt,'The damaged bytes are preserved as the recovery copy');
 await store.close();
}));

test('C02 multi-project workspace survives restart with its selection and recovers after corruption',()=>directory(async root=>{
 let store=await openWorkspaceStore(root);
 await store.save(workspaceText('Alpha'),null);
 await store.save(workspaceText('Alpha','Beta'),(await store.read()).sha256);
 await store.close();
 store=await openWorkspaceStore(root);
 const reopened=await store.read();
 assert.equal(reopened.state,'VALID');
 assert.deepEqual(reopened.workspace.projects.map(p=>p.name),['Alpha','Beta']);
 assert.equal(reopened.workspace.active,1,'The saved active selection survives the restart');
 await store.close();
 const corrupt=Buffer.from([0x7b]);
 await writeFile(join(root,W.project),corrupt);
 store=await openWorkspaceStore(root);
 const observed=await store.read();
 assert.equal(observed.state,'CORRUPT');
 const recovered=await store.restorePrevious(observed.sha256);
 assert.deepEqual(recovered.workspace.projects.map(p=>p.name),['Alpha']);
 assert.equal(recovered.workspace.active,0);
 await store.close();
 store=await openWorkspaceStore(root);
 const again=await store.read();
 assert.equal(again.state,'VALID');
 assert.deepEqual(again.workspace.projects.map(p=>p.name),['Alpha'],'The recovered workspace survives the restart');
 await store.close();
 assert.equal((await readdir(root)).includes(W.recovery),true);
}));

test('C02 an interrupted autosave run never loses the last committed revision across restart',()=>directory(async root=>{
 let store=await openProjectStore(root);
 const documents=[project('One'),project('Two'),project('Three')];
 let attempts=0;
 const failing={save:(text,expected)=>{attempts++;if(attempts===2)throw Error('Injected mid-run failure');return store.save(text,expected)}};
 const collect=async iterator=>{const result=[];for await(const event of iterator)result.push(event);return result};
 await assert.rejects(collect(autosaveRevisions(failing,async()=>documents.shift(),{expectedSha256:null,samples:3,intervalMs:100,wait:async()=>{}})),/Injected mid-run failure/);
 assert.equal(attempts,2);
 await store.close();
 store=await openProjectStore(root);
 const state=await store.read();
 assert.equal(state.state,'VALID');
 assert.equal(state.project.name,'One','The last committed revision survives the interrupted run');
 await store.close();
}));

test('C02 a fresh binding session re-binds the saved edit after restart and refuses the stale pre-restart revision',()=>directory(async root=>{
 const store=await openWorkspaceStore(root);
 try{
  const initial=createProjectWorkspace();initial.add(project('Alpha'));
  await store.save(initial.exportText(),null);
  const transport=()=>({read:()=>store.read(),save:(sha,document)=>store.save(JSON.stringify(document),sha)});
  const before=createWorkspaceProjectBinding(transport());
  const loaded=await before.load();
  assert.equal(loaded.name,'Alpha');
  const edited=await before.save({...loaded,name:'Edited before restart'});
  assert.equal(edited.name,'Edited before restart');
  // Application restart: the binding session is replaced over the same persisted bytes.
  const after=createWorkspaceProjectBinding(transport());
  const reopened=await after.load();
  assert.equal(reopened.name,'Edited before restart','The saved edit survives the restart');
  const current=await store.read();
  assert.equal(after.state().sha256,current.sha256);
  // Failure scenario: another writer replaces the stored revision.
  const other=createProjectWorkspace();other.add(project('External'));
  await store.save(other.exportText(),current.sha256);
  await assert.rejects(after.save(reopened),/Stale/,'The stale session may not overwrite the newer revision');
  const settled=await store.read();
  assert.deepEqual(settled.workspace.projects.map(p=>p.name),['External']);
 }finally{await store.close()}
}));

test('C02 portable paths, architecture snapshots and sharing packages round-trip through persisted files',()=>directory(async root=>{
 const paths=createPortableProjectPaths(['projects/Alpha','projects/Beta']);
 const pathsFile=join(root,'paths.json');
 await writeFile(pathsFile,JSON.stringify(paths));
 assert.deepEqual(parsePortableProjectPaths(await readFile(pathsFile,'utf8')),paths);
 const configuration=parseProject(project('Checkpoint'));
 const snapshotFile=join(root,'snapshot.json');
 await writeFile(snapshotFile,exportArchitectureSnapshot(configuration));
 assert.deepEqual(parseArchitectureSnapshot(await readFile(snapshotFile,'utf8')),configuration,'The checkpoint round-trips through a restart');
 const packageFile=join(root,'package.json');
 await writeFile(packageFile,createProjectSharingPackage(project('Shared')));
 const inspection=inspectProjectSharingPackage(await readFile(packageFile,'utf8'),hash(project('Shared')));
 assert.equal(inspection.integrity,'DIGEST_MATCH');
 assert.equal(inspection.configuration.name,'Shared');
 assert.deepEqual(parseProject(serializeProject(inspection.configuration)),inspection.configuration);
}));