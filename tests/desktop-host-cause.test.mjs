// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STUDIO-REV-000006: host refusals carry a machine-readable cause category in
   the response and a cause-bearing line in the operator log. Explicit fixtures;
   no native execution is claimed. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceServer} from '../desktop/main.mjs';
import {createRuntimeRouter,HOST_CAUSES,classifyHostCause} from '../desktop/ipc.mjs';
import {createRequest,IPC} from '../core/contracts.mjs';
import {StudioError} from '../core/errors.mjs';

const commit='a'.repeat(40),token='a'.repeat(64);
const scope={workspaceId:'workspace-1',projectId:'project-1',sessionGeneration:1};
const invocation=(method,payload)=>({method,request:createRequest(method,{requestId:'request-1',...scope,payload})});
const descriptor={id:'native-service',version:'1.0.0',health:'unknown',authorization:{state:'not-requested',grantId:null},capabilities:['run-batch','observe'],unsupported:[]};
const enoent=message=>Object.assign(new Error(message),{code:'ENOENT'});

test('host cause classification derives from the underlying error, not the call site',()=>{
 assert.equal(classifyHostCause(enoent('spawn python3 ENOENT')),HOST_CAUSES.TOOLCHAIN_ABSENT);
 assert.equal(classifyHostCause(new Error('Runtime discovery produced no source revision: spawn python3 ENOENT')),HOST_CAUSES.TOOLCHAIN_ABSENT);
 assert.equal(classifyHostCause({error:'spawn python3 ENOENT'}),HOST_CAUSES.TOOLCHAIN_ABSENT);
 assert.equal(classifyHostCause('spawn python3 ENOENT'),HOST_CAUSES.TOOLCHAIN_ABSENT);
 assert.equal(classifyHostCause(new Error('Supervisor deadline exceeded')),HOST_CAUSES.RUNTIME_CRASHED);
 assert.equal(classifyHostCause(new Error('Supervisor result refused (exit 1/null, result: zarc-studio.runtime-session/1/FAILED/NOT RUN)')),HOST_CAUSES.RUNTIME_CRASHED);
 assert.equal(classifyHostCause(new Error('Supervisor produced invalid JSON output')),HOST_CAUSES.RUNTIME_CRASHED);
 assert.equal(classifyHostCause(new Error('spawn python3 EACCES')),HOST_CAUSES.RUNTIME_CRASHED);
 assert.equal(classifyHostCause(new Error('worker terminated by SIGKILL')),HOST_CAUSES.RUNTIME_CRASHED);
 assert.equal(classifyHostCause(new StudioError('conflict','Project revision differs from pinned ZARC source')),HOST_CAUSES.SOURCE_MIS_PINNED);
 assert.equal(classifyHostCause(new Error('source revision mismatch')),HOST_CAUSES.SOURCE_MIS_PINNED);
 assert.equal(classifyHostCause(new Error('Runtime result provenance mismatch')),HOST_CAUSES.SOURCE_MIS_PINNED);
 assert.equal(classifyHostCause(new Error('discovery schema is not supported')),HOST_CAUSES.SOURCE_MIS_PINNED);
 // An unclassifiable error stays explicit unknown and is never collapsed into absent.
 assert.equal(classifyHostCause(new Error('a fault nobody has ever described')),HOST_CAUSES.UNKNOWN);
 assert.equal(classifyHostCause(undefined),HOST_CAUSES.UNKNOWN);
 assert.notEqual(classifyHostCause(new Error('a fault nobody has ever described')),HOST_CAUSES.TOOLCHAIN_ABSENT);
});

async function routed(discover){
 const lines=[];
 const router=await createRuntimeRouter({configuration:{source:'/trusted/source',commit},profiles:[{id:'native-service'}],outputRoot:'/trusted/output',activeSession:()=>scope,authorize:()=>'host-grant-01'},{
  resolveOutputRoot:async path=>path,newId:()=>'1',log:line=>lines.push(line),makeSession:()=>{throw Error('no session may start')},discover});
 return {router,lines:()=>lines.join('\n')};
}
const refusalReasons=router=>router.invoke(invocation(IPC.PROVIDER_CAPABILITIES,{providerId:'native-service'})).data.provider.unsupported.map(x=>x.reason);

// Each named discovery failure mode: the provider response carries the stable
// cause token and the injected operator log received the same category.
for(const [name,discover,cause] of [
 ['thrown ENOENT',async()=>{throw enoent('spawn python3 ENOENT')},HOST_CAUSES.TOOLCHAIN_ABSENT],
 ['deadline-exceeded crash',async()=>{throw new Error('Supervisor deadline exceeded')},HOST_CAUSES.RUNTIME_CRASHED],
 ['bridge FAILED record (absent toolchain)',async()=>({schema:'zarc-studio.runtime-session/1',state:'FAILED',error:'spawn python3 ENOENT',acceptance:'NOT RUN'}),HOST_CAUSES.TOOLCHAIN_ABSENT],
 ['bridge FAILED record (refused supervisor)',async()=>({schema:'zarc-studio.runtime-session/1',state:'FAILED',error:'Supervisor result refused (exit 1/null, result: zarc-studio.runtime-session/1/FAILED/NOT RUN)',acceptance:'NOT RUN'}),HOST_CAUSES.RUNTIME_CRASHED],
 ['bridge FAILED record (mis-pinned checkout)',async()=>({schema:'zarc-studio.runtime-session/1',state:'FAILED',error:'source revision mismatch',acceptance:'NOT RUN'}),HOST_CAUSES.SOURCE_MIS_PINNED],
 ['discovery at another revision',async()=>({source_revision:'f'.repeat(40),descriptors:[descriptor]}),HOST_CAUSES.SOURCE_MIS_PINNED],
 ['discovery reports no such profile',async()=>({source_revision:commit,descriptors:[]}),HOST_CAUSES.TOOLCHAIN_ABSENT],
 ['unattributable throw',async()=>{throw new Error('a fault nobody has ever described')},HOST_CAUSES.UNKNOWN],
 ['null discovery',async()=>null,HOST_CAUSES.UNKNOWN]
]){
 test('runtime discovery failure reaches provider refusal and log: '+name,async()=>{
  const f=await routed(discover);
  assert.ok(refusalReasons(f.router).some(reason=>reason.includes('[cause='+cause+']')),refusalReasons(f.router).join('|'));
  assert.match(f.lines(),new RegExp('cause='+cause));
  const start=f.router.invoke(invocation(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'native-service'}}));
  assert.equal(start.ok,false);assert.match(start.error.message,new RegExp('\\[cause='+cause+'\\]'));
 });
}

test('present-but-incompatible provider keeps its discovery reason and is not synthesized',async()=>{
 const incompatible={...descriptor,health:'unavailable',capabilities:[],unsupported:[{capability:'run-batch',reason:'Missing local tools or source: zarc-native-core'}]};
 const f=await routed(async()=>({source_revision:commit,descriptors:[incompatible]}));
 const reasons=refusalReasons(f.router);
 assert.ok(reasons.includes('Missing local tools or source: zarc-native-core'));
 assert.ok(!reasons.some(reason=>reason.includes('Configured provider unavailable')),reasons.join('|'));
 assert.ok(!f.lines().includes('cause='),f.lines());
 const start=f.router.invoke(invocation(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'native-service'}}));
 assert.equal(start.ok,false);
 // The start refusal still classifies from the provider's own reason text.
 assert.match(start.error.message,new RegExp('\\[cause='+HOST_CAUSES.TOOLCHAIN_ABSENT+'\\]'));
});

const routerStub=extra=>({profileIds:['native-service'],close(){},hasPending:()=>false,invoke(){return{ok:true,data:{}}},observe(){return{}},...extra});
async function hosted(router){
 const lines=[];
 const host=await createWorkspaceServer({router,scope,token,log:line=>lines.push(line)});
 return {host,lines:()=>lines.join('\n'),post:async(path,body='{}')=>{
  const response=await fetch(host.origin+path,{method:'POST',headers:{Authorization:'Bearer '+token,Origin:host.origin,'Content-Type':'application/json'},body});
  return {status:response.status,value:await response.json()};
 }};
}

// HTTP refusals: stable cause category in the response body, detail in the log
// only, and unclassifiable errors stay explicit unknown.
for(const [name,path,stub,error,cause] of [
 ['invoke/observe absent toolchain','/api/v1/invoke',{invoke(){throw enoent('spawn /opt/operator/python3 ENOENT')}},null,HOST_CAUSES.TOOLCHAIN_ABSENT],
 ['observe crashed supervisor','/api/v1/observe',{observe(){throw new Error('Supervisor result refused (exit 1/null, result: zarc-studio.runtime-session/1/FAILED/NOT RUN)')}},null,HOST_CAUSES.RUNTIME_CRASHED],
 ['native project switch mis-pinned','/api/v1/native-project/select',{projectSwitch:true,selectNativeProject(){throw new StudioError('conflict','Project revision differs from pinned ZARC source')}},null,HOST_CAUSES.SOURCE_MIS_PINNED],
 ['unclassifiable invoke stays unknown','/api/v1/invoke',{invoke(){throw new Error('a fault nobody has ever described')}},null,HOST_CAUSES.UNKNOWN]
]){
 test('http host refusal carries cause category in response and log: '+name,async()=>{
  const f=await hosted(routerStub(stub));
  try{
   const {status,value}=await f.post(path);
   assert.deepEqual(Object.keys(value).sort(),['cause','error']);
   assert.equal(value.cause,cause);
   assert.notEqual(status,200);
   assert.match(f.lines(),new RegExp('cause='+cause));
  }finally{await f.host.close()}
 });
}

test('refusal response carries no underlying detail; the log keeps it',async()=>{
 const f=await hosted(routerStub({invoke(){throw enoent('spawn /home/operator/private-path/python3 ENOENT')}}));
 try{
  const {value}=await f.post('/api/v1/invoke');
  assert.equal(JSON.stringify(value).includes('private-path'),false);
  assert.equal(JSON.stringify(value).includes('ENOENT'),false);
  assert.match(f.lines(),/cause=toolchain-absent/);
  assert.match(f.lines(),/spawn \/home\/operator\/private-path\/python3 ENOENT/);
 }finally{await f.host.close()}
});

test('workspace storage refusal reports the store cause through http',async()=>{
 const lines=[];
 const workspaceStore={async read(){throw enoent('workspace file ENOENT')},async save(){throw enoent('workspace file ENOENT')},async close(){}};
 const host=await createWorkspaceServer({router:routerStub({}),scope,token,workspaceStore,log:line=>lines.push(line)});
 try{
  const response=await fetch(host.origin+'/api/v1/workspace',{headers:{Authorization:'Bearer '+token,Origin:host.origin}});
  const value=await response.json();
  assert.equal(response.status,409);
  assert.equal(value.cause,HOST_CAUSES.TOOLCHAIN_ABSENT);
  assert.match(lines.join('\n'),/cause=toolchain-absent/);
 }finally{await host.close()}
});

test('deterministic guard refusals keep their existing fixed bodies and statuses',async()=>{
 const f=await hosted(routerStub({}));
 try{
  const response=await fetch(f.host.origin+'/api/v1/session');
  assert.equal(response.status,401);
  assert.deepEqual(await response.json(),{error:'Local operator token required'});
 }finally{await f.host.close()}
});

test('a corrupt workspace store degrades the build binding loudly, not silently',async()=>{
 const lines=[];
 const job={version:1,id:'fixture-build',state:'COMPLETED',
  context:{version:1,workspaceSha256:'b'.repeat(64),projectSha256:'c'.repeat(64),projectIndex:0,name:'Alpha',architecture:'zonal',kind:'EV',sourceRevision:commit},
  topologySha256:'d'.repeat(64),acceptance:'NOT RUN'};
 const development={sourceRevision:commit,projectBuild:true,projectBuildMode:'HOST_COMPOSITION',hasPending:()=>false,close:async()=>{},observeProjectBuild:async()=>job};
 const workspaceStore={async read(){throw enoent('workspace store corrupt')},async save(){throw enoent('workspace store corrupt')},async close(){}};
 const host=await createWorkspaceServer({router:routerStub({}),scope,token,workspaceStore,development,log:line=>lines.push(line)});
 try{
  const response=await fetch(host.origin+'/api/v1/project-build',{headers:{Authorization:'Bearer '+token,Origin:host.origin}});
  const value=await response.json();
  assert.equal(response.status,200);
  // The binding honestly reports STORED_CONTEXT_UNAVAILABLE and the operator
  // log carries the degraded-state line; the read error is never swallowed.
  assert.equal(value.build.storedProjectBinding,'STORED_CONTEXT_UNAVAILABLE');
  assert.match(lines.join('\n'),/degraded: stored project context unreadable/);
  assert.match(lines.join('\n'),/workspace store corrupt/);
 }finally{await host.close()}
});

test('close refuses after a bounded drain deadline instead of hanging forever',async()=>{
 await assert.rejects(createWorkspaceServer({router:routerStub({}),scope,token,closeDrainTimeoutMs:-1}),/Invalid shutdown drain timeout/);
 const host=await createWorkspaceServer({router:routerStub({hasPending:()=>true}),scope,token,closeDrainTimeoutMs:150});
 let refused=null;
 try{await host.close();}catch(error){refused=error;}
 assert.ok(refused instanceof Error,'close rejects when the router never drains');
 assert.match(refused.message,/shutdown drain deadline/);
});
