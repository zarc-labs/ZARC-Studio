import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,readdir,rm,mkdir,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createProject,serializeProject,MAX_PROJECT_BYTES} from '../lab/project.mjs';
import {openProjectStore,readPortableProjectFile,PROJECT_STORE_FILES as F} from '../services/storage.mjs';
const project=name=>serializeProject(createProject({name,kind:'EV',architecture:'zonal'}));
const hash=value=>createHash('sha256').update(value).digest('hex');
async function directory(run){
 const root=await mkdtemp(join(tmpdir(),'studio-store-'));
 try{await run(root)}finally{await rm(root,{recursive:true,force:true})}
}
async function stored(root,run){
 const store=await openProjectStore(root);
 try{await run(store)}finally{await store.close()}
}

test('ARC-007 local project store writes validated bytes, detects stale revisions and retains previous bytes',()=>directory(root=>stored(root,async store=>{
 assert.deepEqual(await store.read(),{state:'MISSING',sha256:null,project:null});
 const a=await store.save(project('Alpha'),null);
 assert.equal(a.sha256,hash(project('Alpha')));assert.equal(a.project.name,'Alpha');
 assert.equal(a.changed,true);assert.match(a.durability,/^FILE_/);
 assert.equal(await readFile(join(root,F.project),'utf8'),project('Alpha'));
 assert.equal((await store.save(project('Alpha'),a.sha256)).changed,false);
 await assert.rejects(store.save(project('Stale'),null),/Stale project revision/);
 const b=await store.save(project('Beta'),a.sha256);
 assert.equal((await store.read()).project.name,'Beta');
 assert.equal(await readFile(join(root,F.previous),'utf8'),project('Alpha'));
 await assert.rejects(store.save(project('Stale'),a.sha256),/Stale project revision/);
 assert.equal((await store.read()).sha256,b.sha256);
 assert.equal((await readdir(root)).some(x=>x.endsWith('.tmp')),false);
})));

test('project store lock rejects a second owner and drains admitted operations before close',()=>directory(async root=>{
 const first=await openProjectStore(root);
 await assert.rejects(openProjectStore(root),/directory is locked/);
 const saving=first.save(project('One'),null),closing=first.close();
 await assert.rejects(first.read(),/closed/);
 const result=await saving;await closing;
 await stored(root,async next=>assert.equal((await next.read()).sha256,result.sha256));
 assert.equal((await readdir(root)).includes(F.lock),false);
}));

test('concurrent saves with the same digest cannot both commit',()=>directory(root=>stored(root,async store=>{
 const base=await store.save(project('Base'),null);
 const results=await Promise.allSettled([store.save(project('First'),base.sha256),store.save(project('Second'),base.sha256)]);
 assert.equal(results[0].status,'fulfilled');assert.equal(results[1].status,'rejected');
 assert.match(results[1].reason.message,/Stale project revision/);
 assert.equal((await store.read()).project.name,'First');
})));

test('corrupt current project is preserved during explicit recovery from validated previous bytes',()=>directory(root=>stored(root,async store=>{
 const a=await store.save(project('Alpha'),null);
 const b=await store.save(project('Beta'),a.sha256);
 const corrupt=Buffer.from([0xff,0x7b,0x01]);await writeFile(join(root,F.project),corrupt);
 const state=await store.read();assert.equal(state.state,'CORRUPT');assert.equal(state.sha256,hash(corrupt));
 await assert.rejects(store.save(project('Replacement'),state.sha256),/Current project is corrupt/);
 await assert.rejects(store.restorePrevious(b.sha256),/Stale project revision/);
 const recovered=await store.restorePrevious(state.sha256);
 assert.equal(recovered.project.name,'Alpha');assert.equal(recovered.sha256,a.sha256);
 assert.deepEqual(await readFile(join(root,F.recovery)),corrupt);
 assert.equal(await readFile(join(root,F.previous),'utf8'),project('Alpha'));
 await writeFile(join(root,F.project),'{broken');
 const again=await store.read();await assert.rejects(store.restorePrevious(again.sha256),/Recovery copy already exists/);
 assert.equal(await readFile(join(root,F.project),'utf8'),'{broken');
})));

test('missing previous, invalid input, unsupported versions and an obstructed backup do not change current bytes',()=>directory(root=>stored(root,async store=>{
 await assert.rejects(store.restorePrevious(null),/No valid previous/);
 await assert.rejects(store.save('{broken',null),/Malformed project/);
 await assert.rejects(store.save(JSON.stringify({...JSON.parse(project('Bad')),version:2}),null),/Unsupported project version/);
 await assert.rejects(store.save('x'.repeat(MAX_PROJECT_BYTES+1),null),/2,000,000-byte/);
 await assert.rejects(store.save(project('Bad'),'not-a-digest'),/Expected SHA-256/);
 assert.equal((await store.read()).state,'MISSING');
 const a=await store.save(project('Alpha'),null);
 await mkdir(join(root,F.previous));
 await assert.rejects(store.save(project('Beta'),a.sha256),/regular, non-linked file/);
 assert.equal(await readFile(join(root,F.project),'utf8'),project('Alpha'));
 assert.equal((await readdir(root)).some(x=>x.endsWith('.tmp')),false);
})));

test('store detects observed external changes and refuses oversized and linked entries',()=>directory(root=>stored(root,async store=>{
 const a=await store.save(project('Alpha'),null);
 await writeFile(join(root,F.project),project('External'));
 await assert.rejects(store.save(project('Beta'),a.sha256),/Stale project revision/);
 assert.equal((await store.read()).project.name,'External');
 await writeFile(join(root,F.project),Buffer.alloc(MAX_PROJECT_BYTES+1));
 await assert.rejects(store.read(),/exceeds the 2000000-byte limit/);
 await rm(join(root,F.project));await writeFile(join(root,'other.json'),project('Other'));
 if(process.platform!=='win32'){
  await symlink(join(root,'other.json'),join(root,F.project));
  await assert.rejects(store.read(),/regular, non-linked file/);
  assert.equal(await readFile(join(root,'other.json'),'utf8'),project('Other'));
 }
})));

test('foreign lock ownership is not released by a stale instance',()=>directory(async root=>{
 const store=await openProjectStore(root);
 await writeFile(join(root,F.lock),'foreign owner');
 await assert.rejects(store.read(),/lock ownership changed/);
 await assert.rejects(store.close(),/lock ownership changed/);
 assert.equal(await readFile(join(root,F.lock),'utf8'),'foreign owner');
}));

test('trusted operator CLI supports read, save, stale refusal and explicit restore',()=>directory(async root=>{
 const cli=fileURLToPath(new URL('../cli/workspace.mjs',import.meta.url));
 const call=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:15000});
 const input=join(root,'input.json');await writeFile(input,project('Alpha'));
 assert.equal(await readPortableProjectFile(input),project('Alpha'));
 assert.equal(JSON.parse(call('read',root).stdout).state,'MISSING');
 const first=call('save',root,input,'none');assert.equal(first.status,0,first.stderr);
 const a=JSON.parse(first.stdout);await writeFile(input,project('Beta'));
 const stale=call('save',root,input,'none');assert.equal(stale.status,1);assert.equal(stale.stdout,'');assert.match(stale.stderr,/Stale/);
 const second=call('save',root,input,a.sha256);assert.equal(second.status,0,second.stderr);
 const b=JSON.parse(second.stdout);
 const restore=call('restore',root,b.sha256);assert.equal(restore.status,0,restore.stderr);
 assert.equal(JSON.parse(restore.stdout).project.name,'Alpha');
 assert.equal(await readFile(join(root,F.recovery),'utf8'),project('Beta'));
 assert.equal((await readdir(root)).includes(F.lock),false);
}));
