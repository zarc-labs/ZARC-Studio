// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequest,IPC} from '../core/contracts.mjs';
import {createRuntimeRouter} from '../desktop/ipc.mjs';

const commit='a'.repeat(40),scope={workspaceId:'workspace-1',projectId:'project-1',sessionGeneration:1};
const invocation=(method,payload,session=scope)=>({method,request:createRequest(method,{requestId:'request-1',...session,payload})});
const descriptor={id:'native-service',version:'1.0.0',health:'unknown',authorization:{state:'not-requested',grantId:null},capabilities:['run-batch','observe'],unsupported:[]};
const frames=[0,1,2].map(sequence=>({sequence,controller_epoch:1,guest_epoch:sequence===0?1:2,session:sequence!==1,snapshot:sequence!==1,availability_mask:3,service_available:sequence!==1,restarts:sequence===0?0:1,service_expiries:sequence===0?0:1}));
const completed=()=>({schema:'zarc-studio.runtime-session/1',state:'COMPLETED',profile:'native-service',origin:'fresh-native-core-scenario',source_revision:commit,studio_revision:'b'.repeat(40),provider_sha256:'c'.repeat(64),observations:{frames},acceptance:'NOT RUN'});
// Explicit test fixture: no native execution or evidence claim.
async function fixture(){
 let session=scope,allowed=true,finish,cancelCalls=0,created=[],counter=0;
 const router=await createRuntimeRouter({configuration:{source:'/trusted/source',commit},profiles:[{id:'native-service'}],outputRoot:'/trusted/output',activeSession:()=>session,authorize:()=>allowed?'host-grant-01':null},{
  resolveOutputRoot:async path=>path,discover:async()=>({source_revision:commit,descriptors:[descriptor]}),newId:()=>String(++counter),
  makeSession:config=>{created.push(config);return {start:()=>new Promise(resolve=>{finish=resolve}),cancel:()=>{cancelCalls++;return true}}}
 });
 return {router,created,finish:result=>finish(result),cancelCalls:()=>cancelCalls,replace:next=>{session=next;router.reconcile()},allow:value=>{allowed=value}};
}
const run=router=>router.invoke(invocation(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'native-service'}}));
const subscribe=(router,id)=>router.invoke(invocation(IPC.SUBSCRIBE_OPERATION,{operationId:id})).data.subscription;
const observe=(router,subscription,session=scope)=>router.observe({...session,subscription});
const flush=async()=>{await Promise.resolve();await Promise.resolve();await Promise.resolve()};

test('trusted runtime routing admits only configured and authorized profiles',async()=>{
 const f=await fixture(),r=f.router;
 const cap=r.invoke(invocation(IPC.PROVIDER_CAPABILITIES,{providerId:'native-service'}));
 assert.equal(cap.data.provider.authorization.state,'granted');
 assert.ok(cap.data.provider.capabilities.includes('cancel'));
 assert.ok(cap.data.provider.unsupported.some(x=>x.capability==='pause'));
 assert.equal(r.invoke(invocation(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'other'}})).ok,false);
 assert.equal(r.invoke(invocation(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'native-service',path:'/evil'}})).ok,false);
 assert.equal(r.invoke(invocation(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'native-service',value:1}})).ok,false);
 f.allow(false);assert.equal(run(r).ok,false);assert.equal(f.created.length,0);
 f.allow(true);const started=run(r);assert.equal(started.ok,true);
 // The host builds the run directory with the platform separator, so the
 // expectation is derived the same way rather than hard-coding one spelling.
 assert.equal(f.created[0].source,'/trusted/source');assert.equal(f.created[0].output,join('/trusted/output','run-1'));
 assert.equal(run(r).ok,false);f.finish(completed());await flush();r.close();
});

test('runtime routing exposes bounded provenance and admitted frames only after completion',async()=>{
 const f=await fixture(),r=f.router,start=run(r),id=start.data.operation.id,sub=subscribe(r,id);
 assert.equal(observe(r,sub).report,null);f.finish(completed());await flush();
 const final=observe(r,sub);assert.equal(final.operation.status,'succeeded');
 assert.equal(final.report.origin,'fresh-native-core-scenario');assert.equal(final.report.acceptance,'NOT RUN');
 assert.deepEqual(final.report.frames.map(x=>x.guest_epoch),[1,2,2]);assert.equal(final.report.sourceRevision,commit);
 const resources=r.invoke(invocation(IPC.LIST_RESOURCES,{type:'evidence'})).data.resources;
 assert.equal(resources.length,1);assert.equal(r.invoke(invocation(IPC.READ_RESOURCE,{resourceId:resources[0].id})).data.resource.id,resources[0].id);
 f.allow(false);assert.throws(()=>observe(r,sub),/authorization required/);
 f.allow(true);assert.equal(r.invoke(invocation(IPC.UNSUBSCRIBE_OPERATION,{subscription:sub})).data.removed,true);
 assert.throws(()=>observe(r,sub),/Unknown runtime subscription/);r.close();
});

test('runtime cancellation and session replacement do not publish stale evidence',async()=>{
 const f=await fixture(),r=f.router,id=run(r).data.operation.id,sub=subscribe(r,id);
 const cancel=r.invoke(invocation(IPC.CANCEL_OPERATION,{operationId:id}));
 assert.equal(cancel.data.outcome.cancelled,false);assert.equal(f.cancelCalls(),1);assert.equal(observe(r,sub).operation.status,'running');
 const next={...scope,sessionGeneration:2};f.replace(next);
 assert.throws(()=>observe(r,sub),/Stale or foreign/);
 assert.equal(r.invoke(invocation(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'native-service'}},next)).ok,false);
 f.finish(completed());await flush();
 assert.deepEqual(r.invoke(invocation(IPC.LIST_RESOURCES,{},next)).data.resources,[]);
 assert.equal(r.invoke(invocation(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'native-service'}},next)).ok,true);
 f.finish({state:'CANCELLED',acceptance:'NOT RUN'});await flush();r.close();
});

test('runtime routing refuses mismatched provenance and unadmitted observation fields',async()=>{
 for(const bad of [{...completed(),origin:'recorded-replay'},{...completed(),observations:{frames:frames.map(x=>({...x,path:'/secret'}))}}]){
  const f=await fixture(),r=f.router,id=run(r).data.operation.id,sub=subscribe(r,id);
  f.finish(bad);await flush();assert.equal(observe(r,sub).operation.status,'failed');assert.equal(observe(r,sub).report,null);
  assert.deepEqual(r.invoke(invocation(IPC.LIST_RESOURCES,{})).data.resources,[]);r.close();
 }
});

// Real integration runs only with a provisioned, revision-pinned ZARC checkout.
// No fixture is substituted when prerequisites are absent.
test('actual native-service via authorized host router',{skip:!process.env.ZARC_SOURCE||!process.env.ZARC_COMMIT||process.platform!=='linux',timeout:300000},async()=>{
 const root=await mkdtemp(join(process.env.ZARC_RUNTIME_EVIDENCE??tmpdir(),'zarc-host-router-'));
 try{
  const router=await createRuntimeRouter({configuration:{source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT},profiles:[{id:'native-service'}],outputRoot:root,activeSession:()=>scope,authorize:()=>'host-grant-01'});
  const start=run(router);assert.equal(start.ok,true,JSON.stringify(start));const sub=subscribe(router,start.data.operation.id);
  let snapshot=observe(router,sub);
  while(snapshot.cleanupPending){await new Promise(resolve=>setTimeout(resolve,100));snapshot=observe(router,sub)}
  assert.equal(snapshot.operation.status,'succeeded',JSON.stringify(snapshot.operation));
  assert.deepEqual(snapshot.report.frames.map(x=>x.service_available),[true,false,true]);
  assert.equal(snapshot.report.sourceRevision,process.env.ZARC_COMMIT);router.close();
 }finally{if(!process.env.ZARC_RUNTIME_EVIDENCE)await rm(root,{recursive:true,force:true})}
});


// Actual firmware host routing is enabled only in the provisioned firmware job.
const nativeFirmware=process.env.ZARC_NATIVE_FIRMWARE==='1'&&!!process.env.ZARC_SOURCE&&!!process.env.ZARC_COMMIT&&process.platform==='linux';
for(const profile of ['renode-native','qemu-zephyr-native']){
 test('actual authorized firmware routing '+profile,{skip:!nativeFirmware,timeout:1860000},async()=>{
  const root=await mkdtemp(join(tmpdir(),'zarc-host-firmware-'));
  try{
   const options={workspace:process.env.ZARC_FIRMWARE_WORKSPACE,sdk:process.env.ZARC_FIRMWARE_SDK,
     binarySha256:profile==='renode-native'?process.env.ZARC_RENODE_SHA256:process.env.ZARC_NATIVE_QEMU_SHA256,
     ...(profile==='qemu-zephyr-native'?{binary:process.env.ZARC_QEMU_BINARY}:{})};
   const router=await createRuntimeRouter({configuration:{source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT,timeout:1790},
    profiles:[{id:profile,options}],outputRoot:root,activeSession:()=>scope,authorize:()=>'host-grant-01'});
   try{
    const cap=router.invoke(invocation(IPC.PROVIDER_CAPABILITIES,{providerId:profile}));
    assert.equal(cap.ok,true,JSON.stringify(cap));
    assert.ok(cap.data.provider.capabilities.includes('run-batch'));
    const start=router.invoke(invocation(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:profile}}));
    assert.equal(start.ok,true,JSON.stringify(start));
    const sub=subscribe(router,start.data.operation.id);
    let snapshot=observe(router,sub);
    while(snapshot.cleanupPending){await new Promise(resolve=>setTimeout(resolve,100));snapshot=observe(router,sub)}
    assert.equal(snapshot.operation.status,'succeeded',JSON.stringify(snapshot.operation));
    assert.equal(snapshot.report.origin,'fresh-native-firmware-fixture');
    assert.equal(snapshot.report.mode,'emulated');
    assert.equal(snapshot.report.sourceRevision,process.env.ZARC_COMMIT);
    assert.equal(snapshot.report.frames.length,profile==='renode-native'?24:6);
    if(profile==='renode-native')assert.equal(snapshot.report.frames.find(f=>f.run==='a'&&f.role==='body'&&f.sequence===1).duty,50);
    else assert.equal(snapshot.report.frames.find(f=>f.variant==='baseline'&&f.sequence===1).duty,50);
    assert.ok(snapshot.report.frames.every(f=>!Object.hasOwn(f,'path')));
    if(process.env.ZARC_RUNTIME_EVIDENCE){
     const dir=join(process.env.ZARC_RUNTIME_EVIDENCE,'authorized-'+profile);
     await mkdir(dir,{recursive:true});
     await writeFile(join(dir,'projection.json'),JSON.stringify(snapshot.report,null,2));
     const runRoot=join(root,start.data.operation.id);
     for(const name of ['session.json','provider.json'])await copyFile(join(runRoot,name),join(dir,name));
    }
   }finally{router.close();}
  }finally{await rm(root,{recursive:true,force:true})}
 });
}
