import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorkspaceServer} from '../desktop/main.mjs';
import {createRuntimeRouter} from '../desktop/ipc.mjs';
import {createRuntimeClient,runtimeControls} from '../ui/runtime-client.mjs';
import {IPC} from '../core/contracts.mjs';

const scope={workspaceId:'workspace-1',projectId:'reference-1',sessionGeneration:1},token='a'.repeat(64),commit='b'.repeat(40);
const descriptor={id:'native-service',version:'1.0.0',health:'unknown',authorization:{state:'not-requested',grantId:null},capabilities:['run-batch','observe'],unsupported:[]};
const completed={schema:'zarc-studio.runtime-session/1',state:'COMPLETED',profile:'native-service',origin:'fresh-native-core-scenario',source_revision:commit,studio_revision:'c'.repeat(40),provider_sha256:'d'.repeat(64),observations:{frames:[0,1,2].map(sequence=>({sequence,controller_epoch:1,guest_epoch:sequence===0?1:2,session:sequence!==1,snapshot:sequence!==1,availability_mask:3,service_available:sequence!==1,restarts:sequence===0?0:1,service_expiries:sequence===0?0:1}))},acceptance:'NOT RUN'};
// Explicit test fixture: no actual native runtime is invoked.
async function fixture(){
 let counter=0;
 const router=await createRuntimeRouter({configuration:{source:'/trusted/source',commit},profiles:[{id:'native-service'}],outputRoot:'/trusted/output',activeSession:()=>scope,authorize:()=>'host-grant-01'},{
  resolveOutputRoot:async p=>p,discover:async()=>({source_revision:commit,descriptors:[descriptor]}),newId:()=>String(++counter),makeSession:()=>({start:async()=>completed,cancel:()=>false})
 });
 return createWorkspaceServer({router,scope,token});
}
test('loopback transport rejects missing token, foreign origin and non-admitted files',async()=>{
 const host=await fixture();
 try{
  const get=(path,options)=>fetch(host.origin+path,options);
  assert.equal((await get('/api/v1/session')).status,401);
  assert.equal((await get('/api/v1/session',{headers:{Authorization:'Bearer '+token,Origin:'https://example.invalid'}})).status,403);
  assert.equal((await get('/api/v1/invoke',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}'})).status,403);
  assert.equal((await get('/api/v1/invoke',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:host.origin,'Content-Type':'application/json'},body:'x'.repeat(66000)})).status,400);
  assert.equal((await get('/.git/config')).status,404);
  assert.equal((await get('/runtime/bridge.py')).status,404);
  assert.equal((await get('/lab/workspace.html')).status,200);
  assert.match(await (await get('/lab/workspace.html')).text(),/Local runtime and retained evidence/);
  assert.equal((await get('/lab/index.html')).status,200);
 }finally{await host.close()}
});
test('real local HTTP transport carries authorized operations and provenance through client contract',async()=>{
 const host=await fixture();
 try{
  let id=0;const client=createRuntimeClient({requestId:()=>String(++id),fetchImpl:(path,options)=>fetch(host.origin+path,{...options,headers:{...options.headers,Origin:host.origin}})});
  const session=await client.connect(token);assert.deepEqual(session.scope,scope);
  const profile=session.profiles[0],{provider}=await client.invoke(IPC.PROVIDER_CAPABILITIES,{providerId:profile.id});
  assert.equal(runtimeControls(provider,profile,null,false).run.enabled,true);
  assert.equal(runtimeControls(provider,profile,null,false).step.enabled,false);
  const {operation}=await client.invoke(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:profile.id}});
  const {subscription}=await client.invoke(IPC.SUBSCRIBE_OPERATION,{operationId:operation.id});
  const observation=await client.observe(subscription,operation.id,profile.id);
  assert.equal(observation.operation.status,'succeeded');assert.equal(observation.report.origin,'fresh-native-core-scenario');
  assert.deepEqual(observation.report.frames.map(x=>x.service_available),[true,false,true]);
  await assert.rejects(client.observe(subscription,'other-operation',profile.id),/Foreign operation/);
  assert.equal((await client.invoke(IPC.UNSUBSCRIBE_OPERATION,{subscription})).removed,true);
  client.disconnect();await assert.rejects(client.invoke(IPC.PROVIDER_CAPABILITIES,{providerId:profile.id}),/Connect/);
 }finally{await host.close()}
});
let chromium;try{({chromium}=await import('playwright'))}catch{/* optional existing browser gate */}
test('workspace browser controls expose fixed provider limits and observed summary (fixture)',{skip:!chromium,timeout:60000},async()=>{
 const host=await fixture();let browser;
 try{
  browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage();
  await page.goto(host.url);await page.locator('#runtimeTab').click();
  assert.equal(await page.locator('#run').isDisabled(),true);
  await page.locator('#token').fill(token);await page.locator('#connect').click();
  await page.waitForFunction(()=>!document.querySelector('#run').disabled);
  for(const id of ['pause','reset','step'])assert.equal(await page.locator('#'+id).isDisabled(),true);
  await page.locator('#run').click();
  await page.waitForFunction(()=>document.querySelector('#operation').textContent.includes('succeeded'));
  assert.match(await page.locator('#report').textContent(),/fresh-native-core-scenario/);
  assert.match(await page.locator('#report').textContent(),/NOT RUN/);
  assert.equal(await page.locator('#exportSummary').isDisabled(),false);
 }finally{await browser?.close();await host.close()}
});
