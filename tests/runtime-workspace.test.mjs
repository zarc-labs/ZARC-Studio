import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {createWorkspaceServer,configuredProfiles} from '../desktop/main.mjs';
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
  for(const path of ['/requirements/studio/','/requirements/studio/index.html','/requirements/studio/explorer.css','/requirements/explorer.mjs','/requirements/draft-store.mjs','/requirements/trace-model.mjs','/requirements/draft-model.mjs','/requirements/reqif.mjs','/requirements/artifact-signature.mjs','/docs/requirements.md'])assert.equal((await get(path)).status,200,path);
  for(const name of ['register','trace','evidence','features','upstream-baseline']){
   const response=await get('/requirements/'+name+'.json');assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/^application\/json/);assert.ok(await response.json());
  }
  assert.equal((await get('/requirements/authority.json')).status,404);
  assert.equal((await get('/requirements/tasks.json')).status,404);
  assert.equal((await get('/requirements/register.json',{method:'POST',body:'{}'})).status,404);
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
  assert.match(await page.locator('#measurementStatus').textContent(),/no admitted timestamped native measurement projection/);
  assert.equal(await page.locator('#exportMeasurementJSON').isDisabled(),true);
 }finally{await browser?.close();await host.close()}
});

/* Actual end-to-end execution. No injected discovery, session or report.
   Ordinary unit/browser gates may skip this when the pinned source is absent;
   the dedicated workflow requires this named test to execute without skips. */
test('actual native-service through workspace browser with retained evidence',{
 skip:!process.env.ZARC_SOURCE||!process.env.ZARC_COMMIT||process.platform!=='linux',timeout:300000
},async()=>{
 assert.ok(chromium,'Playwright is required for actual workspace verification');
 const root=await mkdtemp(join(process.env.ZARC_RUNTIME_EVIDENCE??tmpdir(),'zarc-workspace-native-'));
 let host,browser;
 try{
  const router=await createRuntimeRouter({configuration:{source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT,timeout:120},profiles:[{id:'native-service'}],outputRoot:root,activeSession:()=>scope,authorize:()=>'host-grant-01'});
  host=await createWorkspaceServer({router,scope,token});
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
  const page=await browser.newPage({acceptDownloads:true});
  await page.goto(host.url);await page.locator('#runtimeTab').click();
  assert.equal(await page.locator('#run').isDisabled(),true);
  await page.locator('#token').fill(token);await page.locator('#connect').click();
  await page.waitForFunction(()=>!document.querySelector('#run').disabled);
  assert.match(await page.locator('#capability').textContent(),/native-host/);
  for(const id of ['pause','reset','step'])assert.equal(await page.locator('#'+id).isDisabled(),true);
  await page.locator('#run').click();
  await page.waitForFunction(()=>/succeeded · settled|failed · settled|cancelled · settled/.test(document.querySelector('#operation').textContent),{},{timeout:180000});
  assert.match(await page.locator('#operation').textContent(),/^succeeded · settled$/);
  const report=JSON.parse(await page.locator('#report').textContent());
  assert.equal(report.profile,'native-service');assert.equal(report.mode,'native-host');
  assert.equal(report.origin,'fresh-native-core-scenario');assert.equal(report.acceptance,'NOT RUN');
  assert.equal(report.sourceRevision,process.env.ZARC_COMMIT);
  assert.deepEqual(report.frames.map(x=>x.guest_epoch),[1,2,2]);
  assert.deepEqual(report.frames.map(x=>x.service_available),[true,false,true]);
  const download=page.waitForEvent('download');await page.locator('#exportSummary').click();
  const file=await download;assert.equal(file.suggestedFilename(),'zarc-runtime-observed-summary.json');
  assert.deepEqual(JSON.parse(await readFile(await file.path(),'utf8')),report);
  const entries=await readdir(root,{withFileTypes:true});
  assert.equal(entries.length,1);assert.ok(entries[0].isDirectory());
  const run=join(root,entries[0].name);
  const raw=await readFile(join(run,'provider.json'));
  const session=JSON.parse(await readFile(join(run,'session.json'),'utf8'));
  assert.equal(createHash('sha256').update(raw).digest('hex'),report.providerSha256);
  assert.equal(session.provider_sha256,report.providerSha256);
  assert.equal(session.source_revision,report.sourceRevision);
  assert.equal(session.studio_revision,report.studioRevision);
  assert.deepEqual(session.observations.frames,report.frames);
 }finally{
  await browser?.close();
  await host?.close();
  if(!process.env.ZARC_RUNTIME_EVIDENCE)await rm(root,{recursive:true,force:true});
 }
});

test('actual native-core timestamped measurement through workspace browser',{
 skip:!process.env.ZARC_SOURCE||!process.env.ZARC_COMMIT||process.platform!=='linux',timeout:300000
},async()=>{
 assert.ok(chromium,'Playwright is required for actual workspace verification');
 const root=await mkdtemp(join(process.env.ZARC_RUNTIME_EVIDENCE??tmpdir(),'zarc-workspace-measurement-'));
 let host,browser;
 try{
  const router=await createRuntimeRouter({configuration:{source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT,timeout:120},profiles:[{id:'native-core-scenario'},{id:'native-service'}],outputRoot:root,activeSession:()=>scope,authorize:()=>'host-grant-01'});
  host=await createWorkspaceServer({router,scope,token});
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
  const page=await browser.newPage({acceptDownloads:true});
  await page.goto(host.url);await page.locator('#runtimeTab').click();
  await page.locator('#token').fill(token);await page.locator('#connect').click();
  await page.waitForFunction(()=>!document.querySelector('#run').disabled);
  await page.locator('#profile').selectOption('native-core-scenario');
  await page.waitForFunction(()=>!document.querySelector('#run').disabled);
  await page.locator('#run').click();
  await page.waitForFunction(()=>/succeeded · settled|failed · settled|cancelled · settled/.test(document.querySelector('#operation').textContent),{},{timeout:180000});
  assert.match(await page.locator('#operation').textContent(),/^succeeded · settled$/);
  const report=JSON.parse(await page.locator('#report').textContent());
  assert.equal(report.profile,'native-core-scenario');assert.equal(report.sourceRevision,process.env.ZARC_COMMIT);
  const observed=report.frames.find(frame=>frame.event==='queue-delivery');
  assert.ok(Number.isSafeInteger(observed.timestamp_ms));
  assert.match(await page.locator('#measurementStatus').textContent(),/Native queue observation · logical event time only/);
  assert.match(await page.locator('#measurementPanel').textContent(),/native-core.logical-event/);
  const download=page.waitForEvent('download');await page.locator('#exportMeasurementJSON').click();
  const file=await download;const measurement=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.equal(measurement.identity.mode,'native-host');assert.equal(measurement.identity.providerId,'native-core-scenario');
  assert.equal(measurement.provenance.sourceRevision,report.sourceRevision);assert.equal(measurement.provenance.artifactSha256,report.providerSha256);
  assert.equal(measurement.events.length,4);assert.ok(measurement.events.every(event=>event.timestamp.timeMs===observed.timestamp_ms));
  assert.deepEqual(measurement.events.filter(event=>event.type==='signal').map(event=>event.payload.value),[observed.code,observed.sequence,observed.epoch]);
  await page.waitForFunction(()=>!document.querySelector('#profile').disabled);
  await page.locator('#profile').selectOption('native-service');await page.waitForFunction(()=>!document.querySelector('#run').disabled);
  assert.equal(await page.locator('#measurementPanel').textContent(),'');assert.equal(await page.locator('#exportMeasurementJSON').isDisabled(),true);
 }finally{await browser?.close();await host?.close();if(!process.env.ZARC_RUNTIME_EVIDENCE)await rm(root,{recursive:true,force:true})}
});

test('workspace launcher maps only trusted operator firmware configuration',()=>{
 const values={profile:['native-service','renode-native','qemu-zephyr-native'],'firmware-workspace':'/local/zephyr','firmware-sdk':'/local/sdk','renode-sha256':'a'.repeat(64),'qemu-sha256':'b'.repeat(64),'qemu-binary':'/local/qemu','qemu-board':'qemu_riscv32',variant:'revised'};
 assert.deepEqual(configuredProfiles(values),[
  {id:'native-service',options:{}},
  {id:'renode-native',options:{workspace:'/local/zephyr',sdk:'/local/sdk',binarySha256:'a'.repeat(64),variant:'revised'}},
  {id:'qemu-zephyr-native',options:{workspace:'/local/zephyr',sdk:'/local/sdk',binarySha256:'b'.repeat(64),binary:'/local/qemu',board:'qemu_riscv32'}}
 ]);
 assert.throws(()=>configuredProfiles({profile:['unknown']}),/Unknown runtime profile/);
});

const actualFirmware=process.env.ZARC_NATIVE_FIRMWARE==='1'&&!!process.env.ZARC_SOURCE&&!!process.env.ZARC_COMMIT&&process.platform==='linux';
for(const profile of ['renode-native','qemu-zephyr-native']){
 test('actual firmware through workspace browser '+profile,{skip:!actualFirmware,timeout:1860000},async()=>{
  assert.ok(chromium,'Playwright required');
  const root=await mkdtemp(join(process.env.ZARC_RUNTIME_EVIDENCE??tmpdir(),'zarc-workspace-firmware-'));
  let host,browser;
  try{
   const profiles=configuredProfiles({profile:[profile],'firmware-workspace':process.env.ZARC_FIRMWARE_WORKSPACE,
    'firmware-sdk':process.env.ZARC_FIRMWARE_SDK,'renode-sha256':process.env.ZARC_RENODE_SHA256,
    'qemu-binary':process.env.ZARC_QEMU_BINARY,'qemu-sha256':process.env.ZARC_NATIVE_QEMU_SHA256});
   const router=await createRuntimeRouter({configuration:{source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT,timeout:1790},
    profiles,outputRoot:root,activeSession:()=>scope,authorize:()=>'host-grant-01'});
   host=await createWorkspaceServer({router,scope,token});
   browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});
   const page=await browser.newPage({acceptDownloads:true});
   await page.goto(host.url);await page.locator('#runtimeTab').click();
   await page.locator('#token').fill(token);await page.locator('#connect').click();
   await page.waitForFunction(()=>!document.querySelector('#run').disabled);
   assert.match(await page.locator('#capability').textContent(),/emulated/);
   for(const id of ['pause','reset','step'])assert.equal(await page.locator('#'+id).isDisabled(),true);
   await page.locator('#run').click();
   await page.waitForFunction(()=>/succeeded · settled|failed · settled|cancelled · settled/.test(document.querySelector('#operation').textContent),{},{timeout:1810000});
   assert.match(await page.locator('#operation').textContent(),/^succeeded · settled$/);
   const report=JSON.parse(await page.locator('#report').textContent());
   assert.equal(report.profile,profile);assert.equal(report.mode,'emulated');
   assert.equal(report.origin,'fresh-native-firmware-fixture');
   assert.equal(report.sourceRevision,process.env.ZARC_COMMIT);assert.equal(report.acceptance,'NOT RUN');
   assert.equal(report.frames.length,profile==='renode-native'?24:6);
   const light=profile==='renode-native'?report.frames.find(f=>f.run==='a'&&f.role==='body'&&f.sequence===1):report.frames.find(f=>f.variant==='baseline'&&f.sequence===1);
   assert.equal(light.duty,50);
   assert.ok(report.frames.every(f=>!Object.hasOwn(f,'path')));
   const download=page.waitForEvent('download');await page.locator('#exportSummary').click();
   assert.deepEqual(JSON.parse(await readFile(await (await download).path(),'utf8')),report);
   const entries=await readdir(root,{withFileTypes:true});assert.equal(entries.length,1);
   const run=join(root,entries[0].name);
   assert.equal(createHash('sha256').update(await readFile(join(run,'provider.json'))).digest('hex'),report.providerSha256);
   const retained=JSON.parse(await readFile(join(run,'session.json'),'utf8'));
   assert.equal(retained.provider_sha256,report.providerSha256);
  }finally{await browser?.close();await host?.close();if(!process.env.ZARC_RUNTIME_EVIDENCE)await rm(root,{recursive:true,force:true});}
 });
}

test('requirements studio browser: explicit local save, reload, stale save refusal and ReqIF roundtrip',{skip:!chromium,timeout:60000},async()=>{
 const host=await fixture();let browser;
 try{
  browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});const context=await browser.newContext();
  const page=await context.newPage();await page.goto(host.url);await page.getByRole('link',{name:'Requirements Studio'}).click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Studio requirements'));
  const r={id:'PRQ-LOCAL',kind:'need',statement:'A & B < C',acceptance:'Check',parent:null,links:[]};
  await page.locator('#record').fill(JSON.stringify(r));await page.locator('#addRecord').click();
  await page.locator('#saveLocal').click();await page.waitForFunction(()=>document.querySelector('#storageStatus').textContent.includes('Saved local revision 1'));
  const second=await context.newPage();await second.goto(host.origin+'/requirements/studio/');await second.waitForFunction(()=>document.querySelector('#draftState').textContent.includes('revision 0'));
  await second.locator('#saveLocal').click();await second.waitForFunction(()=>document.querySelector('#storageStatus').textContent.includes('Stored draft changed'));
  await page.reload();await page.waitForFunction(()=>document.querySelector('#draftState').textContent.includes('revision 0'));
  page.once('dialog',dialog=>dialog.accept());await page.locator('#loadLocal').click();await page.waitForFunction(()=>document.querySelector('#storageStatus').textContent.includes('Loaded local revision 1'));
  assert.match(await page.locator('#draftRecords').textContent(),/PRQ-LOCAL/);
  const downloaded=page.waitForEvent('download');await page.locator('#exportReqIF').click();const xml=await downloaded;
  const bytes=await readFile(await xml.path());assert.match(bytes.toString('utf8'),/A &amp; B &lt; C/);
  page.once('dialog',dialog=>dialog.accept());await page.locator('#importDraft').setInputFiles({name:'roundtrip.reqif',mimeType:'application/xml',buffer:bytes});
  await page.waitForFunction(()=>document.querySelector('#draftState').textContent.includes('revision 0')&&document.querySelector('#draftRecords').textContent.includes('PRQ-LOCAL'));
  page.once('dialog',dialog=>dialog.accept());await page.locator('#removeLocal').click();await page.waitForFunction(()=>document.querySelector('#storageStatus').textContent.includes('copy removed'));
  await context.close();
 }finally{await browser?.close();await host.close()}
});
