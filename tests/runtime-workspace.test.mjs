// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {createWorkspaceServer,configuredProfiles,configuredRuntimeScope} from '../desktop/main.mjs';
import {createRuntimeRouter} from '../desktop/ipc.mjs';
import {createRuntimeClient,runtimeControls,createProjectEvidenceBinding,requestNativeDevelopment} from '../ui/runtime-client.mjs';
import {IPC} from '../core/contracts.mjs';
import {openWorkspaceStore,WORKSPACE_STORE_FILES} from '../services/storage.mjs';
import {createProjectWorkspace,createProject,serializeProject,createWorkspaceProjectBinding} from '../lab/project.mjs';
import {saveAndStartProjectBuild} from '../core/saved-project-build.mjs';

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
  const root=await get('/');assert.equal(root.status,200);assert.match(await root.text(),/Visual vehicle engineering/);
  const admitted=['/index.html','/studio/app.mjs','/studio/scenario-regression.mjs','/studio/style.css','/studio/runtime.mjs','/studio/runtime-observation.mjs','/studio/requirements.mjs','/studio/project-services.mjs','/studio/development.mjs','/lab/si-motion.mjs','/lab/architecture-model.mjs','/lab/architecture-viewport.mjs','/lab/topology-workspace.mjs','/lab/measurement-analysis.mjs','/core/source-workbench.mjs','/core/semantic-rename.mjs','/core/project-context.mjs','/core/saved-project-build.mjs','/requirements/draft-store.mjs','/requirements/trace-model.mjs','/requirements/draft-model.mjs','/requirements/reqif.mjs','/requirements/artifact-signature.mjs','/docs/requirements.md'];
  for(const path of admitted){const response=await get(path);assert.equal(response.status,200,path);assert.match(response.headers.get('content-security-policy'),/script-src 'self'/);assert.doesNotMatch(response.headers.get('content-security-policy'),/unsafe-inline|unsafe-eval/);assert.equal((await get(path,{method:'POST',body:'{}'})).status,404,path);}
  for(const path of ['/lab/workspace.html','/lab/index.html','/lab/architecture-studio.html','/lab/topology-studio.html','/lab/replay.html','/lab/measurement.html','/lab/source-studio.html','/requirements/studio/','/diagnostics/','/legacy/portal/website/studio.js','/tools/source_build.py','/tools/measurement-archive.mjs','/runtime/bridge.py'])assert.equal((await get(path)).status,404,path);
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
let chromium,browserGate='Playwright is not available on this host';
try{({chromium}=await import('playwright'))}catch{/* optional existing browser gate */}
// The module is only half the precondition: a checkout that has Playwright but
// no downloaded browser must report the same explicit skip as one without
// Playwright, instead of failing part-way through the scenario in launch().
if(chromium){try{browserGate=existsSync(chromium.executablePath())?false:'The Playwright chromium binary is not installed'}catch{browserGate='The Playwright chromium executable is not resolvable'}}
test('workspace browser controls expose fixed provider limits and observed summary (fixture)',{skip:browserGate,timeout:120000},async()=>{
 const host=await fixture();let browser;
 try{browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage']});const page=await browser.newPage({acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(host.origin+'/');await page.locator('#nav button[data-page-id=simulation]').click();
  assert.equal(await page.locator('#nativeRun').isDisabled(),true);
  await page.locator('#nativeToken').fill(token);await page.locator('#nativeConnect').click();
  await page.waitForFunction(()=>!document.querySelector('#nativeRun').disabled);
  assert.match(await page.locator('#nativeCapability').textContent(),/native-host/);
  await page.locator('#nativeRun').click();await page.waitForFunction(()=>document.querySelector('#nativeStatus').textContent==='succeeded · settled');
  const report=JSON.parse(await page.locator('#nativeReport').textContent());assert.equal(report.profile,'native-service');assert.equal(report.acceptance,'NOT RUN');assert.deepEqual(report.frames.map(x=>x.service_available),[true,false,true]);
  assert.equal(await page.locator('#nativeMeasurementOpen').isDisabled(),true);
  const download=page.waitForEvent('download');await page.locator('#nativeExport').click();assert.deepEqual(JSON.parse(await readFile(await (await download).path(),'utf8')),report);
  assert.match(await page.locator('#nativeResourceSummary').textContent(),/Host CPU time \/ peak RSS \/ page faults: UNAVAILABLE/);
  await page.locator('#nativeDisconnect').click();
  assert.equal(await page.locator('#nativeRun').isDisabled(),true);
  assert.equal(await page.locator('#nativeExport').isDisabled(),true);
  assert.match(await page.locator('#nativeCapability').textContent(),/UNAVAILABLE/);
  assert.match(await page.locator('#nativeStatus').textContent(),/No cancellation requested/);
  await page.locator('#nativeToken').fill(token);await page.locator('#nativeConnect').click();
  await page.waitForFunction(()=>!document.querySelector('#nativeRecoverList').disabled);
  await page.locator('#nativeRecoverList').click();
  await page.waitForFunction(()=>!document.querySelector('#nativeReattach').disabled);
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#nativeReattach').click();
  await page.waitForFunction(()=>!document.querySelector('#nativeExport').disabled);
  assert.deepEqual(JSON.parse(await page.locator('#nativeReport').textContent()),report);
  await page.locator('#splitPage').selectOption('vehicle');assert.equal(await page.locator('[data-page=vehicle]').isVisible(),true);assert.equal(await page.locator('[data-page=simulation]').isVisible(),true);
  await page.locator('#splitPage').selectOption('');assert.deepEqual(errors,[]);
 }finally{await browser?.close();await host.close();}
});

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
  await page.goto(host.origin+'/');await page.locator('#nav button[data-page-id=simulation]').click();
  assert.equal(await page.locator('#nativeRun').isDisabled(),true);
  await page.locator('#nativeToken').fill(token);await page.locator('#nativeConnect').click();
  await page.waitForFunction(()=>!document.querySelector('#nativeRun').disabled);
  assert.match(await page.locator('#nativeCapability').textContent(),/native-host/);
  await page.locator('#nativeRun').click();
  await page.waitForFunction(()=>/succeeded · settled|failed · settled|cancelled · settled/.test(document.querySelector('#nativeStatus').textContent),{},{timeout:180000});
  assert.match(await page.locator('#nativeStatus').textContent(),/^succeeded · settled$/);
  const report=JSON.parse(await page.locator('#nativeReport').textContent());
  assert.equal(report.profile,'native-service');assert.equal(report.mode,'native-host');
  assert.equal(report.origin,'fresh-native-core-scenario');assert.equal(report.acceptance,'NOT RUN');
  assert.equal(report.sourceRevision,process.env.ZARC_COMMIT);
  assert.deepEqual(report.frames.map(x=>x.guest_epoch),[1,2,2]);
  assert.deepEqual(report.frames.map(x=>x.service_available),[true,false,true]);
  const download=page.waitForEvent('download');await page.locator('#nativeExport').click();
  const file=await download;assert.equal(file.suggestedFilename(),'zarc-native-observation.json');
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
  await page.goto(host.origin+'/');await page.locator('#nav button[data-page-id=simulation]').click();
  await page.locator('#nativeToken').fill(token);await page.locator('#nativeConnect').click();
  await page.waitForFunction(()=>!document.querySelector('#nativeRun').disabled);
  await page.locator('#nativeProfile').selectOption('native-core-scenario');
  await page.waitForFunction(()=>!document.querySelector('#nativeRun').disabled);
  await page.locator('#nativeRun').click();
  await page.waitForFunction(()=>/succeeded · settled|failed · settled|cancelled · settled/.test(document.querySelector('#nativeStatus').textContent),{},{timeout:180000});
  assert.match(await page.locator('#nativeStatus').textContent(),/^succeeded · settled$/);
  const report=JSON.parse(await page.locator('#nativeReport').textContent());
  assert.equal(report.profile,'native-core-scenario');assert.equal(report.sourceRevision,process.env.ZARC_COMMIT);
  const observed=report.frames.find(frame=>frame.event==='queue-delivery');
  assert.ok(Number.isSafeInteger(observed.timestamp_ms));
  await page.locator('#nativeMeasurementOpen').click();await page.waitForFunction(()=>document.querySelector('#recordingInfo').textContent.includes('native-core.logical-event'));
  const download=page.waitForEvent('download');await page.locator('#measurementJson').click();
  const file=await download;const measurement=JSON.parse(await readFile(await file.path(),'utf8'));
  assert.equal(measurement.identity.mode,'native-host');assert.equal(measurement.identity.providerId,'native-core-scenario');
  assert.equal(measurement.provenance.sourceRevision,report.sourceRevision);assert.equal(measurement.provenance.artifactSha256,report.providerSha256);
  assert.equal(measurement.events.length,4);assert.ok(measurement.events.every(event=>event.timestamp.timeMs===observed.timestamp_ms));
  assert.deepEqual(measurement.events.filter(event=>event.type==='signal').map(event=>event.payload.value),[observed.code,observed.sequence,observed.epoch]);
  await page.locator('#nav button[data-page-id=simulation]').click();await page.waitForFunction(()=>!document.querySelector('#nativeProfile').disabled);
  await page.locator('#nativeProfile').selectOption('native-service');await page.waitForFunction(()=>!document.querySelector('#nativeRun').disabled);
  assert.equal(await page.locator('#nativeMeasurementOpen').isDisabled(),true);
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
   await page.goto(host.origin+'/');await page.locator('#nav button[data-page-id=simulation]').click();
   await page.locator('#nativeToken').fill(token);await page.locator('#nativeConnect').click();
   await page.waitForFunction(()=>!document.querySelector('#nativeRun').disabled);
   assert.match(await page.locator('#nativeCapability').textContent(),/emulated/);
    await page.locator('#nativeRun').click();
   await page.waitForFunction(()=>/succeeded · settled|failed · settled|cancelled · settled/.test(document.querySelector('#nativeStatus').textContent),{},{timeout:1810000});
   assert.match(await page.locator('#nativeStatus').textContent(),/^succeeded · settled$/);
   const report=JSON.parse(await page.locator('#nativeReport').textContent());
   assert.equal(report.profile,profile);assert.equal(report.mode,'emulated');
   assert.equal(report.origin,'fresh-native-firmware-fixture');
   assert.equal(report.sourceRevision,process.env.ZARC_COMMIT);assert.equal(report.acceptance,'NOT RUN');
   assert.equal(report.frames.length,profile==='renode-native'?24:6);
   const light=profile==='renode-native'?report.frames.find(f=>f.run==='a'&&f.role==='body'&&f.sequence===1):report.frames.find(f=>f.variant==='baseline'&&f.sequence===1);
   assert.equal(light.duty,50);
   assert.ok(report.frames.every(f=>!Object.hasOwn(f,'path')));
   if(profile==='renode-native'){
    await page.waitForFunction(()=>!document.querySelector('#nativeMeasurementOpen').disabled);
    assert.deepEqual(await page.locator('#nativeMeasurement option').allTextContents(),['a','b']);
    await page.locator('#nativeMeasurement').selectOption('1');await page.locator('#nativeMeasurementOpen').click();
    await page.locator('#recordedSignal').selectOption({label:(await page.locator('#recordedSignal option').allTextContents()).find(t=>t.includes('body'))});
    assert.match(await page.locator('#recordingInfo').textContent(),/renode.body.device-uptime/);
    const capture=page.waitForEvent('download');await page.locator('#measurementJson').click();
    const recorded=JSON.parse(await readFile(await (await capture).path(),'utf8'));
    assert.equal(recorded.events.length,48);assert.match(recorded.identity.sessionId,/:b$/);
    assert.equal(recorded.provenance.artifactSha256,report.providerSha256);
    assert.equal(new Set(recorded.events.map(e=>e.timestamp.clockDomain)).size,4);
    await page.locator('#nav button[data-page-id=simulation]').click();
   }else assert.equal(await page.locator('#nativeMeasurementOpen').isDisabled(),true);
   const download=page.waitForEvent('download');await page.locator('#nativeExport').click();
   assert.deepEqual(JSON.parse(await readFile(await (await download).path(),'utf8')),report);
   const entries=await readdir(root,{withFileTypes:true});assert.equal(entries.length,1);
   const run=join(root,entries[0].name);
   assert.equal(createHash('sha256').update(await readFile(join(run,'provider.json'))).digest('hex'),report.providerSha256);
   const retained=JSON.parse(await readFile(join(run,'session.json'),'utf8'));
   assert.equal(retained.provider_sha256,report.providerSha256);
  }finally{await browser?.close();await host?.close();if(!process.env.ZARC_RUNTIME_EVIDENCE)await rm(root,{recursive:true,force:true});}
 });
}

// Timeout budget is calibrated for the batch context this gate runs in, not
// for an isolated run: measured 18.5-21.3s alone, but 55.3s inside a parallel
// full-suite batch (browser launch contends for CPU) and >60s on the loaded
// host that timed out at the old fixed 60000ms budget (audit 2026-12-17).
// 180000ms is 3x the worst observed wall time; assertions are unchanged.
test('requirements studio browser: explicit local save, reload, stale save refusal and ReqIF roundtrip',{skip:browserGate,timeout:180000},async()=>{
 const host=await fixture();let browser;
 try{browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});const context=await browser.newContext({acceptDownloads:true});
  const open=async()=>{const p=await context.newPage();p.on('dialog',d=>d.accept());await p.goto(host.origin+'/');await p.locator('#nav button[data-page-id=requirements]').click();await p.locator('details').filter({hasText:'Explicit local draft storage'}).locator('summary').click();await p.locator('#draftSlot').fill('browser-test');await p.locator('#draftLoad').click();await p.waitForFunction(()=>!document.querySelector('#draftSave').disabled);return p;};
  const page=await open(),second=await open();
  await page.locator('#draftId').fill('PRQ-LOCAL');await page.locator('#draftStatement').fill('A & B < C');await page.locator('#draftAcceptance').fill('Check');await page.locator('#draftApply').click();
  await page.locator('#draftSave').click();await page.waitForFunction(()=>document.querySelector('#draftStorageStatus').textContent.includes('Saved revision 1'));
  await second.locator('#draftSave').click();await second.waitForFunction(()=>document.querySelector('#draftStorageStatus').textContent.includes('Stored draft changed'));
  const restored=await open();assert.match(await restored.locator('#draftRows').textContent(),/PRQ-LOCAL/);
  const downloaded=restored.waitForEvent('download');await restored.locator('#draftReqif').click();const xml=await downloaded;
  const bytes=await readFile(await xml.path());assert.match(bytes.toString('utf8'),/A &amp; B &lt; C/);
  // 1a0f2e13 (PRD-095) added the in-page section index, which made this text a strict-mode
  // violation: the index link and the details>summary it points at carry the same label. The
  // summary is the thing that opens the exchange group, so target it by the id the indexer
  // assigns it and keep the index itself under test with the count assertions.
  assert.equal(await restored.locator('.page-index a[href="#sec-requirements-review-project-requirement-exchange"]').count(),1);
  assert.equal(await restored.locator('#sec-requirements-review-project-requirement-exchange').count(),1);
  await restored.locator('#sec-requirements-review-project-requirement-exchange').click();
  await restored.locator('#draftExchange').setInputFiles({name:'roundtrip.reqif',mimeType:'application/xml',buffer:bytes});
  await restored.waitForFunction(()=>document.querySelector('#draftExchangeStatus').textContent.includes('Preview ready'));
  assert.match(await restored.locator('#draftState').textContent(),/revision 1/);
  const preview=JSON.parse(await restored.locator('#draftExchangePreview').textContent());
  assert.equal(preview.format,'REQIF');assert.equal(preview.incomingRecords,1);
  await restored.locator('#draftExchangeApply').click();
  await restored.waitForFunction(()=>document.querySelector('#draftState').textContent.includes('revision 0')&&document.querySelector('#draftRows').textContent.includes('PRQ-LOCAL'));
  await restored.locator('#draftLoad').click();await restored.waitForFunction(()=>document.querySelector('#draftStorageStatus').textContent.includes('Loaded revision 1'));await restored.locator('#draftForget').click();await restored.waitForFunction(()=>document.querySelector('#draftStorageStatus').textContent.includes('Stored copy deleted'));await context.close();
 }finally{await browser?.close();await host.close()}
});

test('workspace exposes existing grant profiles through trusted configuration and bounded summaries (fixture)',async()=>{
 const profiles=configuredProfiles({profile:['runtime-qemu-grant','runtime-lockstep'],'qemu-grant-config':'/trusted/arm.json','lockstep-grant-config':'/trusted/lockstep.json'});
 assert.deepEqual(profiles,[{id:'runtime-qemu-grant',options:{grantConfig:'/trusted/arm.json'}},{id:'runtime-lockstep',options:{grantConfig:'/trusted/lockstep.json'}}]);
 let serial=0;const admitted=[];
 const armFrames=[0,1,2].map(sequence=>({sequence,a_epoch:sequence===0?1:2,b_epoch:1,a_available:sequence!==2,b_available:true,b_observed_value:10752}));
 const lockstep={clock:{grants:10,last_ns:500000000},combined:{captured_ns:0,request_ns:0,relay_ns:100000000,response_ns:200000000},native_app:{qemu_cortex_m3:'zarc.runtime.native_application',qemu_riscv32:'zarc.runtime.native_application'},qemu_time_domain:'logical guest, not emulator hardware clock',scope:'selected native runtime campaign'};
 const dependencies={resolveOutputRoot:async p=>p,discover:async()=>({source_revision:commit,descriptors:profiles.map(p=>({...descriptor,id:p.id}))}),newId:()=>String(++serial),makeSession:config=>{
  admitted.push(config);
  const arm=config.profile==='runtime-qemu-grant';
  return {cancel:()=>false,start:async()=>({...completed,profile:config.profile,origin:arm?'fresh-native-qemu-grant-campaign':'fresh-native-synchronized-campaign',observations:arm?{frames:armFrames,upstream_test:'PASS',scope:'two actual ARM QEMU guests; guest logical grants, not hardware clock'}:lockstep})};
 }};
 const config={configuration:{source:'/trusted/source',commit},profiles,outputRoot:'/trusted/output',activeSession:()=>scope,authorize:()=>'host-grant-01'};
 for(const grantConfig of [undefined,'relative.json'])await assert.rejects(createRuntimeRouter({...config,profiles:[{id:'runtime-lockstep',options:{grantConfig}}]},dependencies),/Trusted absolute grant configuration/);
 const router=await createRuntimeRouter(config,dependencies);const host=await createWorkspaceServer({router,scope,token});
 try{
  let id=0;const client=createRuntimeClient({requestId:()=>String(++id),fetchImpl:(path,options)=>fetch(host.origin+path,{...options,headers:{...options.headers,Origin:host.origin}})});
  const session=await client.connect(token);
  assert.deepEqual(session.profiles.map(p=>[p.id,p.mode]),profiles.map(p=>[p.id,'emulated']));
  for(const p of session.profiles){
   const {provider}=await client.invoke(IPC.PROVIDER_CAPABILITIES,{providerId:p.id});
   assert.equal(runtimeControls(provider,p,null,false).run.enabled,true);
   assert.equal(runtimeControls(provider,p,null,false).step.enabled,false);
   await assert.rejects(client.invoke(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:p.id,grantConfig:'/foreign.json'}}));
   const {operation}=await client.invoke(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:p.id}});
   const {subscription}=await client.invoke(IPC.SUBSCRIBE_OPERATION,{operationId:operation.id});
   let value;
   for(let i=0;i<30;i++){value=await client.observe(subscription,operation.id,p.id);if(!value.cleanupPending)break;await new Promise(r=>setTimeout(r,10))}
   assert.equal(value.operation.status,'succeeded');assert.equal(value.cleanupPending,false);assert.equal(value.report.acceptance,'NOT RUN');
   if(p.id==='runtime-qemu-grant')assert.deepEqual(value.report.frames,armFrames);
   else{
    assert.equal(value.report.frames.length,4);assert.deepEqual(value.report.frames[0],{kind:'clock-fixture-summary',clockBasis:'logical-grants',grants:10,last_ns:500000000});
    assert.equal(value.report.frames[1].clockBasis,'separate-logical-grants');assert.equal(value.report.frames[1].response_ns,200000000);
    assert.deepEqual(value.report.frames.slice(2).map(f=>f.board),['qemu_cortex_m3','qemu_riscv32']);
   }
   await client.invoke(IPC.UNSUBSCRIBE_OPERATION,{subscription});
  }
  assert.deepEqual(admitted.map(c=>c.grantConfig),['/trusted/arm.json','/trusted/lockstep.json']);
 }finally{await host.close()}
});


test('authorized local workspace transport reuses durable store and exact revisions',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-native-workspace-'));let host,store;
 const config={profileIds:['native-service'],close(){},hasPending:()=>false};
 const document=name=>{const w=createProjectWorkspace();w.add(serializeProject(createProject({name,kind:'EV',architecture:'zonal'})));return JSON.parse(w.exportText())};
 try{
  store=await openWorkspaceStore(root);host=await createWorkspaceServer({router:config,scope,token,workspaceStore:store});
  const get=(path,options)=>fetch(host.origin+path,options);
  assert.equal((await get('/api/v1/workspace')).status,401);
  assert.equal((await get('/api/v1/workspace',{headers:{Authorization:'Bearer '+token,Origin:'https://example.invalid'}})).status,403);
  const client=createRuntimeClient({fetchImpl:(path,options)=>get(path,{...options,headers:{...options.headers,Origin:host.origin}})});
  await client.connect(token);
  const missing=await client.workspace('read');assert.equal(missing.state,'MISSING');
  const first=await client.workspace('save',null,document('Alpha'));assert.equal(first.state,'VALID');
  await assert.rejects(client.workspace('save',null,document('Stale')),/409/);
  const rejected=await get('/api/v1/workspace/save',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:host.origin,'Content-Type':'application/json'},body:JSON.stringify({expectedSha256:first.sha256,workspace:document('Wrong'),path:'/other'})});assert.equal(rejected.status,400);
  const second=await client.workspace('save',first.sha256,document('Beta'));
  assert.equal((await client.workspace('read')).workspace.projects[0].name,'Beta');
  const restored=await client.workspace('restore',second.sha256);assert.equal(restored.sha256,first.sha256);
  assert.equal(restored.workspace.projects[0].name,'Alpha');
  assert.equal(JSON.parse(await readFile(join(root,WORKSPACE_STORE_FILES.recovery),'utf8')).projects[0].name,'Beta');
  await host.close();host=null;assert.equal((await readdir(root)).includes(WORKSPACE_STORE_FILES.lock),false);
 }finally{if(host)await host.close();else if(store)await store.close();await rm(root,{recursive:true,force:true})}
});



test('workspace launches only an operator-pinned P01 project and projects observed grants (fixture)',async()=>{
 const profiles=configuredProfiles({profile:['p01-native'],'p01-project':'/trusted/p01.json','p01-project-sha256':'d'.repeat(64)});
 assert.deepEqual(profiles,[{id:'p01-native',options:{p01Project:'/trusted/p01.json',p01ProjectSha256:'d'.repeat(64)}}]);
 let serial=0,admitted=[];
 const zone={adc:500,demand:1,output:1,seq:1},edge={demand:1,epoch:1,tx_seq:1,matched_zone_rx_seq:1};
 const nativeFrame={sequence:1,end_ms:1000,inputs:{front:{model_adc_input_uv:3000},rear:{model_adc_input_uv:4000}},outputs:{front:zone,rear:zone,body:edge,power:edge,hpc:{grant_observed:true,front_seq:1,rear_seq:1,bits:3}}};
 const observations={frames:[nativeFrame],project_sha256:'e'.repeat(64),campaign_sha256:'f'.repeat(64),scope:'selected five-node native P01 application grants; not shared emulator or physical time'};
 const config={configuration:{source:'/trusted/source',commit},profiles,outputRoot:'/trusted/output',activeSession:()=>scope,authorize:()=>'host-grant-01'};
 const deps={resolveOutputRoot:async p=>p,discover:async()=>({source_revision:commit,descriptors:[{...descriptor,id:'p01-native'}]}),newId:()=>String(++serial),makeSession:c=>{admitted.push(c);return {cancel:()=>false,start:async()=>({...completed,profile:'p01-native',origin:'fresh-native-p01-campaign',observations})}}};
 await assert.rejects(createRuntimeRouter({...config,profiles:[{id:'p01-native',options:{p01Project:'/trusted/p01.json'}}]},deps),/Trusted pinned P01 project/);
 const host=await createWorkspaceServer({router:await createRuntimeRouter(config,deps),scope,token});
 try{
  let id=0;const client=createRuntimeClient({requestId:()=>String(++id),fetchImpl:(path,options)=>fetch(host.origin+path,{...options,headers:{...options.headers,Origin:host.origin}})});
  const session=await client.connect(token);
  assert.deepEqual(session.profiles,[{id:'p01-native',mode:'emulated',origin:'fresh-native-p01-campaign'}]);
  await assert.rejects(client.invoke(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'p01-native',p01Project:'/foreign.json'}}));
  const {operation}=await client.invoke(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'p01-native'}});
  const {subscription}=await client.invoke(IPC.SUBSCRIBE_OPERATION,{operationId:operation.id});
  let value;for(let i=0;i<30;i++){value=await client.observe(subscription,operation.id,'p01-native');if(!value.cleanupPending)break;await new Promise(r=>setTimeout(r,10))}
  assert.equal(value.operation.status,'succeeded');assert.equal(value.report.acceptance,'NOT RUN');
  const f=value.report.frames[0];assert.equal(f.front_adc,500);assert.equal(f.front_model_input_uv,3000);assert.equal(f.hpc_bits,3);assert.equal(f.logical_ms,1000);assert.equal(f.projectSha256,'e'.repeat(64));assert.equal(f.campaignSha256,'f'.repeat(64));
  assert.equal(admitted[0].p01Project,'/trusted/p01.json');assert.equal(admitted[0].p01ProjectSha256,'d'.repeat(64));
  await client.invoke(IPC.UNSUBSCRIBE_OPERATION,{subscription});
 }finally{await host.close()}
});


test('dedicated P01 runtime session is bound to the exact pinned project input',()=>{
 let serial=0;const uuid=()=>String(++serial),pin='a'.repeat(64),profile={id:'p01-native',options:{p01Project:'/trusted/p01.json',p01ProjectSha256:pin}};
 const a=configuredRuntimeScope([profile],uuid),b=configuredRuntimeScope([profile],uuid);
 assert.equal(a.projectId,'p01-'+pin);assert.equal(a.projectId,b.projectId);assert.notEqual(a.workspaceId,b.workspaceId);assert.equal(a.sessionGeneration,1);
 assert.equal(configuredRuntimeScope([{...profile,options:{...profile.options,p01ProjectSha256:'b'.repeat(64)}}],uuid).projectId,'p01-'+'b'.repeat(64));
 assert.match(configuredRuntimeScope([profile,{id:'native-service'}],uuid).projectId,/^reference-/);
 assert.throws(()=>configuredRuntimeScope([{id:'p01-native',options:{}}],uuid),/Trusted pinned/);
});

/* Provisioned actual emulator -> observation -> Babylon viewport qualification.
   Explicit opt-in; fixture sessions and synthetic fallback are not admitted. */
test('actual P01 provisional grants through modern 3D viewport',{
 skip:process.env.ZARC_NATIVE_P01!=='1',timeout:1500000
},async()=>{
 assert.ok(chromium,'Playwright required');
 for(const key of ['ZARC_SOURCE','ZARC_COMMIT','ZARC_P01_PROJECT','ZARC_P01_PROJECT_SHA256','ZARC_RUNTIME_EVIDENCE'])
  assert.ok(process.env[key],key+' required for actual native evidence');
 const raw=await readFile(process.env.ZARC_P01_PROJECT);
 assert.equal(createHash('sha256').update(raw).digest('hex'),process.env.ZARC_P01_PROJECT_SHA256);
 const project=JSON.parse(raw);
 assert.equal(project.scenario?.schema,'zarc.p01-demand/1');
 assert.equal(project.scenario.demands.length,32,'Use a 32-grant project for the live qualification');
 const profiles=[{id:'p01-native',options:{p01Project:process.env.ZARC_P01_PROJECT,p01ProjectSha256:process.env.ZARC_P01_PROJECT_SHA256}}];
 const nativeScope=configuredRuntimeScope(profiles),root=await mkdtemp(join(process.env.ZARC_RUNTIME_EVIDENCE,'zarc-p01-browser-'));
 let host,browser;
 try{
  const router=await createRuntimeRouter({configuration:{source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT,timeout:1200},profiles,outputRoot:root,activeSession:()=>nativeScope,authorize:()=>'host-grant-01'});
  host=await createWorkspaceServer({router,scope:nativeScope,token});
  browser=await chromium.launch({headless:process.env.ZARC_GPU_HEADFUL!=='1',args:['--disable-dev-shm-usage']});
  const page=await browser.newPage({acceptDownloads:true});
  await page.goto(host.origin+'/');await page.locator('#nav button[data-page-id=simulation]').click();
  await page.locator('#nativeToken').fill(token);await page.locator('#nativeConnect').click();
  await page.waitForFunction(()=>!document.querySelector('#nativeRun').disabled,{},{timeout:30000});
  await page.locator('#nativeRun').click();
  await page.waitForFunction(()=>document.querySelector('#nativeTwinState').textContent.startsWith('Provisional native capture'),{},{timeout:1200000});
  assert.match(await page.locator('#nativeStatus').textContent(),/^running/);
  const first=Number(await page.locator('#nativeTwinFrame').getAttribute('max'));
  assert.ok(first>0&&first<32,'Live renderer must observe before final grant');
  await page.locator('#nativeTwinOpen').click();
  await page.waitForFunction(()=>{try{return ['WebGL2','WebGPU'].includes(JSON.parse(document.querySelector('#nativeTwinStats').textContent).backend)}catch{return false}},{},{timeout:30000});
  assert.equal(await page.locator('#nativeTwinCanvas').isVisible(),true);
  await page.waitForFunction(first=>document.querySelector('#nativeTwinState').textContent.startsWith('Provisional native capture')&&
   Number(document.querySelector('#nativeTwinFrame').max)>first,first,{timeout:120000});
  await page.screenshot({path:join(root,'provisional-native-3d.png')});
  await page.waitForFunction(()=>{try{const stats=JSON.parse(document.querySelector('#nativeTwinStats').textContent);return stats.backend==='WebGL2'&&stats.renderedFrames>0&&stats.fps>0}catch{return false}},{},{timeout:30000});
  const graphics=JSON.parse(await page.locator('#nativeTwinStats').textContent());
  assert.equal(graphics.backend,'WebGL2');assert.ok(graphics.renderedFrames>0&&graphics.meanFrameIntervalMs>0);
  assert.equal(graphics.hardwareGpuQualification,'NOT ASSERTED');
  // Record the actual viewport's renderer identity and sampled intervals, not a second unrelated context.
  await writeFile(join(root,'graphics.json'),JSON.stringify(graphics,null,2));
  await page.waitForFunction(()=>/succeeded · settled|failed · settled|cancelled · settled/.test(document.querySelector('#nativeStatus').textContent),{},{timeout:1200000});
  assert.match(await page.locator('#nativeStatus').textContent(),/^succeeded · settled/);
  const report=JSON.parse(await page.locator('#nativeReport').textContent());
  assert.equal(report.profile,'p01-native');assert.equal(report.frames.length,32);assert.equal(report.acceptance,'NOT RUN');
  assert.equal(report.sourceRevision,process.env.ZARC_COMMIT);
  assert.match(await page.locator('#nativeTwinState').textContent(),/^Completed admitted native batch/);
  await page.screenshot({path:join(root,'completed-native-3d.png')});
  await writeFile(join(root,'browser-summary.json'),JSON.stringify(report,null,2));
 }finally{await browser?.close();await host?.close()}
});

test('explicit operation recovery transfers only current scoped subscriptions without starting execution',async()=>{
 const host=await fixture();
 try{
  let seq=0;
  const makeClient=()=>createRuntimeClient({requestId:()=>String(++seq),fetchImpl:(path,options)=>fetch(host.origin+path,{...options,headers:{...options.headers,Origin:host.origin}})});
  const first=makeClient(),second=makeClient();await first.connect(token);await second.connect(token);
  const {operation}=await first.invoke(IPC.START_OPERATION,{kind:'runtime.run',input:{providerId:'native-service'}});
  const {subscription}=await first.invoke(IPC.SUBSCRIBE_OPERATION,{operationId:operation.id});
  const inventory=await second.recoverable();assert.equal(inventory.length,1);assert.equal(inventory[0].operationId,operation.id);
  const recovered=await second.recoverOperation(operation.id);assert.equal(recovered.profileId,'native-service');
  assert.notEqual(recovered.subscription,subscription);
  await assert.rejects(first.observe(subscription,operation.id,'native-service'));
  const result=await second.observe(recovered.subscription,operation.id,'native-service');
  assert.equal(result.operation.id,operation.id);
  assert.equal((await second.recoverable()).length,1);
  await assert.rejects(second.recoverOperation('run-unknown'));
 }finally{await host.close()}
});

test('operator evidence association retains exact saved context and payload digest; stale context refused',async()=>{
 const context={version:1,scope:'STORED_CONFIGURATION',acceptance:'NOT RUN',workspaceSha256:'a'.repeat(64),projectSha256:'b'.repeat(64),
  projectIndex:0,name:'Stored',architecture:'zonal',kind:'EV',sourceRevision:'c'.repeat(40),projectBuild:false};
 let current=context;
 const binding=createProjectEvidenceBinding({read:async()=>current,digest:async bytes=>createHash('sha256').update(bytes).digest('hex')});
 await assert.rejects(binding.seal('measurement-report',{value:1}));
 await binding.load();
 const envelope=await binding.seal('measurement-report',{sourceAuthentication:'NOT VERIFIED',value:1});
 assert.equal(envelope.project.projectSha256,context.projectSha256);
 assert.equal(envelope.payloadSha256,createHash('sha256').update(envelope.payloadText).digest('hex'));
 assert.equal(envelope.association,'OPERATOR_DECLARED');
 assert.equal(envelope.acceptance,'NOT RUN');
 current={...context,projectSha256:'d'.repeat(64)};
 await assert.rejects(binding.seal('measurement-report',{value:2}));
 assert.equal(binding.state(),null);
});

test('native development transport admits only the fixed local methods',async()=>{
 const token='a'.repeat(64),seen=[];
 const fetchImpl=async(path,options)=>{seen.push({path,options});return new Response(JSON.stringify({version:1}),{headers:{'content-type':'application/json'}})};
 await assert.rejects(requestNativeDevelopment(token,'https://example.invalid/',undefined,{fetchImpl}));
 await assert.rejects(requestNativeDevelopment(token,'/api/v1/development/run',undefined,{fetchImpl}));
 await assert.rejects(requestNativeDevelopment(token,'/api/v1/development',{}, {fetchImpl}));
 await assert.rejects(requestNativeDevelopment('invalid','/api/v1/development',undefined,{fetchImpl}));
 assert.deepEqual(await requestNativeDevelopment(token,'/api/v1/development',undefined,{fetchImpl}),{version:1});
 assert.deepEqual(await requestNativeDevelopment(token,'/api/v1/development/run',{action:'compile'},{fetchImpl}),{version:1});
 assert.equal(seen.length,2);
 for(const call of seen){
  assert.equal(call.options.mode,'same-origin');assert.equal(call.options.redirect,'error');
  assert.equal(call.options.credentials,'omit');assert.equal(call.options.headers.Authorization,'Bearer '+token);
 }
});

test('actual local HTTP build status separates historical and active saved project identities',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-build-identity-'));let host,store,job=null;
 const document=name=>{const w=createProjectWorkspace();w.add(serializeProject(createProject({name,kind:'EV',architecture:'zonal'})));return JSON.parse(w.exportText())};
 const development={sourceRevision:commit,projectBuild:true,projectBuildMode:'HOST_COMPOSITION',hasPending:()=>false,close:async()=>{},
  observeProjectBuild:async()=>job,
  startProjectBuild(record,expected){
   const {workspaceSha256,projectSha256,projectIndex}=expected;
   assert.equal(record.sha256,workspaceSha256);
   job={version:1,id:'fixture-build',state:'COMPLETED',context:{version:1,scope:'STORED_CONFIGURATION',acceptance:'NOT RUN',workspaceSha256,projectSha256,projectIndex,name:record.workspace.projects[projectIndex].name,architecture:'zonal',kind:'EV',sourceRevision:commit},topologySha256:'d'.repeat(64),acceptance:'NOT RUN'};
   return job;
  }};
 try{
  store=await openWorkspaceStore(root);
  host=await createWorkspaceServer({router:{profileIds:['native-service'],close(){},hasPending:()=>false},scope,token,workspaceStore:store,development});
  const client=createRuntimeClient({fetchImpl:(path,options)=>fetch(host.origin+path,{...options,headers:{...options.headers,Origin:host.origin}})});
  await client.connect(token);
  assert.equal(await client.projectBuild('status'),null);
  const alpha=await client.workspace('save',null,document('Alpha'));
  const {workspaceSha256,projectSha256,projectIndex}=await client.projectContext();
  const first=await client.projectBuild('start',{workspaceSha256,projectSha256,projectIndex});
  assert.equal(first.storedProjectBinding,'MATCHED_STORED_REVISION');
  const beta=await client.workspace('save',alpha.sha256,document('Beta'));
  const historical=await client.projectBuild('status');
  assert.equal(historical.storedProjectBinding,'STALE_STORED_REVISION');
  assert.equal(historical.context.name,'Alpha');
  assert.equal(job.storedProjectBinding,undefined);
  await client.workspace('restore',beta.sha256);
  assert.equal((await client.projectBuild('status')).storedProjectBinding,'MATCHED_STORED_REVISION');
  const binding=createWorkspaceProjectBinding({read:()=>client.workspace('read'),save:(sha,workspace)=>client.workspace('save',sha,workspace)});
  await binding.load();
  const submitted=serializeProject(createProject({name:'Gamma',kind:'EV',architecture:'zonal'}));
  const result=await saveAndStartProjectBuild({submitted,binding:()=>binding.state(),snapshot:()=>submitted,save:p=>binding.save(p),
   context:()=>client.projectContext(),status:()=>client.projectBuild('status'),start:expected=>client.projectBuild('start',expected),
   digest:async value=>createHash('sha256').update(value).digest('hex')});
  assert.equal(result.context.name,'Gamma');
  assert.equal(result.context.projectSha256,createHash('sha256').update(submitted).digest('hex'));
  assert.equal(result.storedProjectBinding,'MATCHED_STORED_REVISION');
  assert.equal((await client.workspace('read')).workspace.projects[0].name,'Gamma');
 }finally{if(host)await host.close();else if(store)await store.close();await rm(root,{recursive:true,force:true})}
});

// LEAD-028, the half that IS provable without a browser. The requirements leg above clicks
// '#sec-requirements-review-project-requirement-exchange' because PRD-095's page index renders the
// same label twice — once as an <a>, once as the details>summary it anchors — so a text locator
// resolves to two elements and dies in strict mode. On a host with no Playwright the leg skips and
// nothing at all checked the replacement selector, which is how the id could have rotted into a
// silent zero-element click. This pin recomputes the id from the indexer's own rule over the
// authored English markup in index.html and requires it to equal, exactly once, every '#sec-…'
// selector this file's browser legs use.
test('the section ids the browser legs select are the ones the indexer computes',async()=>{
 const [app,html,self]=await Promise.all([
  readFile(new URL('../studio/app.mjs',import.meta.url),'utf8'),
  readFile(new URL('../index.html',import.meta.url),'utf8'),
  readFile(new URL('./runtime-workspace.test.mjs',import.meta.url),'utf8')
 ]);
 assert.ok(app.includes("id='sec-'+page+'-'+(h.textContent||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48)"),
  'studio/app.mjs no longer derives indexed section ids the way this file selects them; move the selector and this pin together, never by dropping the selector');
 // The index anchors only what it indexes: headings and details>summary, excluding anything already
 // inside an index, so a summary can collide only with a sibling, not with its own link.
 assert.ok(app.includes("querySelectorAll('h2,h3,legend,details>summary')"),'the indexed element set changed; re-derive which ids exist before selecting one');
 const slug=(text)=>text.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48);
 const section=/<section data-page="requirements"[\s\S]*?<\/section>/.exec(html);
 assert.ok(section,'index.html carries no requirements page section to index');
 const ids=[...section[0].matchAll(/<summary[^>]*>([^<]+)<\/summary>/g)].map((m)=>'sec-requirements-'+slug(m[1]));
 assert.equal(new Set(ids).size,ids.length,'two requirements headings slug to the same section id, so the indexer suffixes one and a selected id would not resolve: '+JSON.stringify(ids));
 const selected=[...self.matchAll(/['"]#(sec-[a-z0-9-]+)['"]/g)].map((m)=>m[1]);
 assert.ok(selected.length>=1,'no browser leg selects an indexed section id any more');
 for(const id of new Set(selected))
  assert.equal(ids.filter((x)=>x===id).length,1,'the selector #'+id+' is not computed exactly once from the requirements markup; computed ids: '+JSON.stringify(ids));
 // The duplicated label that made the text locator ambiguous is still in the markup, which is what
 // keeps this pin load-bearing rather than decorative.
 const label='Review project requirement exchange';
 assert.equal((html.match(new RegExp('<summary[^>]*>'+label+'</summary>','g'))||[]).length,1,'the duplicated-label premise of the id-based selector no longer holds');
});
