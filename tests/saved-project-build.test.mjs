/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {saveAndStartProjectBuild} from '../core/saved-project-build.mjs';
const hash=text=>createHash('sha256').update(text).digest('hex');
function fixture(){
 const submitted=JSON.stringify({name:'Edited',kind:'EV',architecture:'zonal'}),calls=[];
 const before={workspaceSha256:'a'.repeat(64),projectSha256:'b'.repeat(64),projectIndex:0,name:'Stored',architecture:'zonal',kind:'EV',sourceRevision:'c'.repeat(40),projectBuild:true,projectBuildMode:'HOST_COMPOSITION'};
 const after={...before,workspaceSha256:'d'.repeat(64),projectSha256:hash(submitted),name:'Edited'};
 let bound={sha256:before.workspaceSha256,index:0,name:before.name},current=before,editor=submitted;
 const args={submitted,binding:()=>bound,snapshot:()=>editor,context:async()=>{calls.push('context');return current},status:async()=>{calls.push('status');return null},digest:async text=>hash(text),
  save:async value=>{calls.push('save');assert.deepEqual(value,JSON.parse(submitted));current=after;bound={sha256:after.workspaceSha256,index:0,name:after.name}},
  start:async expected=>{calls.push('start');assert.deepEqual(expected,{workspaceSha256:after.workspaceSha256,projectSha256:after.projectSha256,projectIndex:0});return {state:'PREPARING',context:after,acceptance:'NOT RUN'}}};
 return {args,calls,before,after,edit(){editor='{}'},invalidate(){bound=null},mutateBinding(v){Object.assign(bound,v)},setContext(v){current=v}};
}
test('one action saves the edited configuration and starts exactly its verified revision',async()=>{
 const {args,calls,after}=fixture(),job=await saveAndStartProjectBuild(args);
 assert.deepEqual(calls,['context','status','save','context','start']);assert.equal(job.context.projectSha256,after.projectSha256);assert.equal(job.acceptance,'NOT RUN');
});
test('no save when the stored selection, mode or active build is incompatible',async()=>{
 for(const change of [f=>f.setContext({...f.before,workspaceSha256:'e'.repeat(64)}),f=>f.setContext({...f.before,projectBuild:false}),f=>{f.args.status=async()=>({state:'RUNNING'})},f=>f.invalidate()]){
  const f=fixture();change(f);await assert.rejects(saveAndStartProjectBuild(f.args),/No save or build requested/);assert.ok(!f.calls.includes('save')&&!f.calls.includes('start'));
 }
});
test('editor changes during preflight refuse the save',async()=>{
 const f=fixture();f.args.digest=async text=>{f.edit();return hash(text)};
 await assert.rejects(saveAndStartProjectBuild(f.args),/No save or build requested/);assert.ok(!f.calls.includes('save'));
});
test('failed save does not attempt build or assume rollback',async()=>{
 const f=fixture();f.args.save=async()=>{throw Error('response lost')};
 await assert.rejects(saveAndStartProjectBuild(f.args),/Save outcome unconfirmed; no build requested/);assert.ok(!f.calls.includes('start'));
});
test('changed editor, binding, source revision or stored bytes after save refuse start',async()=>{
 for(const change of [f=>f.edit(),f=>f.invalidate(),f=>f.setContext({...f.after,sourceRevision:'e'.repeat(40)}),f=>f.setContext({...f.after,projectSha256:'e'.repeat(64)}),f=>f.setContext({...f.after,projectBuildMode:'PER_ECU_RENODE'})]){
  const f=fixture(),save=f.args.save;f.args.save=async value=>{await save(value);change(f)};
  await assert.rejects(saveAndStartProjectBuild(f.args),/Project saved; no build requested/);assert.ok(!f.calls.includes('start'));
 }
});
test('failed or mismatched start response is uncertain and never retried',async()=>{
 for(const response of [()=>{throw Error('timeout')},f=>({context:f.before})]){
  const f=fixture();let count=0;f.args.start=async()=>{count++;return response(f)};
  await assert.rejects(saveAndStartProjectBuild(f.args),/build outcome unconfirmed; inspect status before retrying/);assert.equal(count,1);
 }
});

test('in-place binding mutation during asynchronous preflight refuses save',async()=>{
 const f=fixture();
 f.args.digest=async text=>{f.mutateBinding({sha256:'e'.repeat(64)});return hash(text)};
 await assert.rejects(saveAndStartProjectBuild(f.args),/No save or build requested.*Workspace binding or editor changed/);
 assert.ok(!f.calls.includes('save')&&!f.calls.includes('start'));
});
test('in-place saved binding mutation during host context refresh refuses build',async()=>{
 const f=fixture(),context=f.args.context;let calls=0;
 f.args.context=async()=>{
  if(++calls===2){f.mutateBinding({sha256:'e'.repeat(64)});f.setContext({...f.after,workspaceSha256:'e'.repeat(64)});}
  return context();
 };
 await assert.rejects(saveAndStartProjectBuild(f.args),/Project saved; no build requested/);
 assert.ok(f.calls.includes('save')&&!f.calls.includes('start'));
});

test('in-place preflight host mode mutation after save refuses build',async()=>{
 const f=fixture(),save=f.args.save;
 f.args.save=async value=>{
  await save(value);
  f.before.projectBuildMode='PER_ECU_RENODE';
  f.after.projectBuildMode='PER_ECU_RENODE';
 };
 await assert.rejects(saveAndStartProjectBuild(f.args),/Project saved; no build requested.*Build host configuration changed after save/);
 assert.ok(f.calls.includes('save')&&!f.calls.includes('start'));
});

test('malformed or non-object project JSON is refused before requesting save or build',async()=>{
 for(const submitted of ['{','null','[]','42','"project"']){
  const f=fixture();f.args.submitted=submitted;f.args.snapshot=()=>submitted;
  await assert.rejects(saveAndStartProjectBuild(f.args),/No save or build requested/);
  assert.deepEqual(f.calls,[]);
 }
});
