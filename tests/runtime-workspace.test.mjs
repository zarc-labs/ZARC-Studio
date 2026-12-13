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
  assert.equal((await get('/lab/workspace.html')).status,200);
  assert.match(await (await get('/lab/workspace.html')).text(),/Local runtime and retained evidence/);
  assert.equal((await get('/lab/index.html')).status,200);
  assert.equal((await get('/lab/si-motion.mjs')).status,200);
  assert.equal((await get('/lab/si-motion.mjs',{method:'POST',body:'{}'})).status,404);
  // Additional independently opened offline workbenches retain existing host policy.
  for(const path of ["/lab/architecture-studio.html","/lab/architecture-studio.css","/lab/architecture-studio.mjs","/lab/architecture-model.mjs","/lab/architecture-viewport.mjs","/lab/replay.html","/lab/replay.css","/lab/replay.mjs"]){
   const response=await get(path);assert.equal(response.status,200,path);
   assert.match(response.headers.get('content-security-policy'),/script-src 'self'/);
   assert.doesNotMatch(response.headers.get('content-security-policy'),/unsafe-inline|unsafe-eval/);
  }
  for(const path of ['/lab/architecture-studio.html','/lab/replay.html'])assert.equal((await get(path,{method:'POST',body:'{}'})).status,404,path);
  const offlineShell=await (await get('/lab/workspace.html')).text();
  for(const page of ['architecture-studio.html','replay.html'])assert.ok(offlineShell.includes('href="'+page+'" target="_blank" rel="noopener noreferrer"'));
  // Offline topology, measurement and source views remain GET-only.
  for(const path of ["/lab/topology-studio.html","/lab/topology-studio.mjs","/lab/topology-studio.css","/lab/topology-workspace.mjs","/lab/architecture-topology.mjs","/lab/measurement.html","/lab/measurement.css","/lab/measurement-entry.mjs","/lab/measurement-studio.mjs","/lab/measurement-analysis.mjs","/lab/source-studio.html","/lab/source-studio.css","/lab/source-studio.mjs","/core/source-workbench.mjs","/core/semantic-rename.mjs","/core/project-context.mjs","/core/saved-project-build.mjs"])assert.equal((await get(path)).status,200,path);
  for(const path of ['/tools/source_build.py','/tools/measurement-archive.mjs','/runtime/bridge.py'])assert.equal((await get(path)).status,404,path);
  for(const path of ['/lab/topology-studio.html','/lab/measurement.html','/lab/source-studio.html'])assert.equal((await get(path,{method:'POST',body:'{}'})).status,404,path);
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
let chromium,browserGate='Playwright is not available on this host';
try{({chromium}=await import('playwright'))}catch{/* optional existing browser gate */}
// The module is only half the precondition: a checkout that has Playwright but
// no downloaded browser must report the same explicit skip as one without
// Playwright, instead of failing part-way through the scenario in launch().
if(chromium){try{browserGate=existsSync(chromium.executablePath())?false:'The Playwright chromium binary is not installed'}catch{browserGate='The Playwright chromium executable is not resolvable'}}
test('workspace browser controls expose fixed provider limits and observed summary (fixture)',{skip:browserGate,timeout:120000},async()=>{
 const host=await fixture();let browser;
 try{
  browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage();
  await page.goto(host.origin+'/lab/workspace.html');
  await page.locator('#welcomeTab').click();
  assert.equal(await page.locator('#welcomePane').isVisible(),true);
  await page.locator('#welcomeSplit').click();
  assert.equal(await page.locator('#architecturePane').isVisible(),true);
  assert.equal(await page.locator('#runtimePane').isVisible(),true);
  await page.getByRole('button',{name:'Pin Split workspace',exact:true}).click();
  assert.equal(await page.locator('#favoriteLinks').getByRole('button',{name:'Split workspace'}).count(),1);
  await page.locator('#openSettings').click();
  await page.locator('#activitySetting').selectOption('right');
  await page.locator('#startupSetting').selectOption('split');
  await page.locator('#splitOrderSetting').selectOption('runtime');
  await page.locator('#closeSettings').click();
  assert.equal(await page.locator('#workspaceLayout').getAttribute('data-activity'),'right');
  await page.reload();await page.waitForFunction(()=>document.querySelector('#workspaceMain').dataset.view==='split');
  assert.equal(await page.locator('#workspaceMain').getAttribute('data-split-order'),'runtime');
  assert.equal(await page.locator('#favoriteLinks').getByRole('button',{name:'Split workspace'}).count(),1);
  assert.equal(await page.locator('#run').isDisabled(),true);
  await page.locator('#activityToggle').click();
  assert.equal(await page.locator('#activityPanel').isVisible(),false);
  await page.locator('#activityToggle').click();
  assert.equal(await page.locator('#activityPanel').isVisible(),true);
  await page.locator('#projectTab').click();
  const project={version:1,name:'Explorer test',kind:'EV',architecture:'zonal',parameters:{mass:1850,drag:.29,traction:4.1},
   ecus:Array.from({length:35},(_,i)=>({id:'ecu-'+i,name:'Controller '+i,xyz:[0,.6,0],cpu:20,cost:120,enabled:true,capabilities:['simulation']})),services:[],links:[],packages:[]};
  await page.locator('#explorerImport').setInputFiles({name:'project.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
  await page.waitForFunction(()=>document.querySelector('#explorerStatus').textContent.includes('Validated imported configuration'));
  assert.equal(await page.locator('#explorerRows tr').count(),32);
  await page.locator('#explorerNext').click();assert.equal(await page.locator('#explorerRows tr').count(),3);
  await page.locator('#explorerFilter').fill('Controller 34');assert.equal(await page.locator('#explorerRows tr').count(),1);
  await page.locator('#explorerRows button').click();assert.match(await page.locator('#explorerDetail').textContent(),/ecu-34/);
  await page.locator('#explorerImport').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await page.waitForFunction(()=>document.querySelector('#explorerStatus').textContent.includes('Import refused'));
  assert.equal(await page.locator('#explorerRows tr').count(),1);
  // Multi-project admission, selection and conflict handling use actual workspace controls.
  const second={...project,name:'Second explorer project',ecus:project.ecus.slice(0,2)};
  await page.locator('#explorerImport').setInputFiles({name:'second.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(second))});
  await page.waitForFunction(()=>document.querySelector('#explorerCount').textContent.includes('2 of 8'));
  assert.equal(await page.locator('#explorerRows tr').count(),2);
  await page.locator('#explorerProjects').selectOption('0');
  assert.equal(await page.locator('#explorerRows tr').count(),32);
  await page.locator('#explorerImport').setInputFiles({name:'duplicate.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...project,name:'EXPLORER TEST'}))});
  await page.waitForFunction(()=>document.querySelector('#explorerStatus').textContent.includes('name conflicts'));
  assert.equal(await page.locator('#explorerRows tr').count(),32);
  // Actual authoring controls must preserve the other open project on refusal and success.
  await page.locator('#explorerEdit').click();
  const original=JSON.parse(await page.locator('#explorerEditText').inputValue());
  await page.locator('#explorerEditText').fill(JSON.stringify({...original,name:second.name}));
  await page.locator('#explorerEditApply').click();
  assert.match(await page.locator('#explorerEditStatus').textContent(),/name conflicts/);
  assert.equal(await page.locator('#explorerEditDialog').isVisible(),true);
  await page.locator('#explorerEditText').fill(JSON.stringify({...original,name:'Edited explorer project',ecus:original.ecus.slice(0,4)}));
  await page.locator('#explorerEditApply').click();
  assert.equal(await page.locator('#explorerEditDialog').isVisible(),false);
  assert.equal(await page.locator('#explorerRows tr').count(),4);
  await page.locator('#explorerProjects').selectOption('1');assert.equal(await page.locator('#explorerRows tr').count(),2);
  await page.locator('#explorerProjects').selectOption('0');
  await page.locator('#explorerEdit').click();await page.locator('#explorerEditText').fill('{}');
  await page.locator('#explorerEditApply').click();assert.match(await page.locator('#explorerEditStatus').textContent(),/Edit refused/);
  await page.locator('#explorerEditCancel').click();assert.equal(await page.locator('#explorerRows tr').count(),4);
  await page.locator('#explorerNewName').fill('New template project');await page.locator('#explorerNewKind').selectOption('Hybrid');
  await page.locator('#explorerNewArchitecture').selectOption('centralized');await page.locator('#explorerCreate').click();
  assert.match(await page.locator('#explorerCount').textContent(),/3 of 8/);
  assert.equal(await page.locator('#explorerRows tr').count(),1);
  await page.locator('#explorerClear').click();await page.locator('#explorerProjects').selectOption('0');
  const portable={schema:'zarc-studio.workspace/1',active:1,projects:[project,second]};
  const payload={name:'workspace.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(portable))};
  page.once('dialog',dialog=>dialog.dismiss());
  await page.locator('#explorerWorkspaceImport').setInputFiles(payload);
  await page.waitForFunction(()=>document.querySelector('#explorerStatus').textContent.includes('restore cancelled'));
  assert.equal(await page.locator('#explorerProjects').inputValue(),'0');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#explorerWorkspaceImport').setInputFiles(payload);
  await page.waitForFunction(()=>document.querySelector('#explorerStatus').textContent.includes('Validated workspace restored'));
  assert.equal(await page.locator('#explorerProjects').inputValue(),'1');
  assert.equal(await page.locator('#explorerRows tr').count(),2);
  // Opt-in configuration recovery, no persistence before explicit consent.
  const recoveryKey='zarc-studio.workspace-recovery.v1';
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),recoveryKey),null);
  await page.locator('#projectPane .recovery-panel summary').click();
  page.once('dialog',dialog=>dialog.dismiss());await page.locator('#explorerRecoveryEnable').click();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),recoveryKey),null);
  page.once('dialog',dialog=>dialog.accept());await page.locator('#explorerRecoveryEnable').click();
  assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).active,recoveryKey),1);
  await page.locator('#explorerProjects').selectOption('0');
  assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).active,recoveryKey),0);
  await page.locator('#explorerRecoveryStop').click();
  await page.locator('#explorerProjects').selectOption('1');
  page.once('dialog',dialog=>dialog.accept());await page.locator('#explorerRecoveryRestore').click();
  assert.equal(await page.locator('#explorerProjects').inputValue(),'0');
  assert.equal(await page.locator('#explorerRecoveryEnable').isDisabled(),true);
  page.once('dialog',dialog=>dialog.accept());await page.locator('#explorerRecoveryDiscard').click();
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),recoveryKey),null);
  await page.locator('#explorerProjects').selectOption('1');
  const download=page.waitForEvent('download');
  await page.locator('#explorerWorkspaceExport').click();
  assert.equal((await download).suggestedFilename(),'zarc-inspection-workspace.json');
  await page.locator('#explorerClear').click();assert.equal(await page.locator('#explorerRows tr').count(),32);
  await page.locator('#explorerClear').click();assert.equal(await page.locator('#explorerRows tr').count(),0);
  await page.locator('#splitTab').click();
  await page.locator('#dockFirst').selectOption('project');await page.locator('#dockSecond').selectOption('notes');
  assert.equal(await page.locator('#projectPane').isVisible(),true);assert.equal(await page.locator('#notesPane').isVisible(),true);
  assert.equal(await page.locator('#runtimePane').isVisible(),false);assert.equal(await page.locator('#architecturePane').isVisible(),false);
  await page.locator('#dockSwap').click();assert.equal(await page.locator('#workspaceMain').getAttribute('data-dock-first'),'notes');
  await page.locator('#dockArrangement').selectOption('rows');assert.equal(await page.locator('#dockWidth').isDisabled(),true);
  await page.locator('#dashboardTab').click();assert.equal(await page.locator('#dashboardRuntimeCard').isVisible(),true);
  await page.locator('#dashboardRuntimeToggle').uncheck();assert.equal(await page.locator('#dashboardRuntimeCard').isVisible(),false);
  await page.locator('#dashboardRuntimeToggle').check();
  await page.locator('#openSettings').click();await page.locator('#themeSetting').selectOption('dark');await page.locator('#closeSettings').click();
  const firstVisual=await page.locator('#dashboardPane').screenshot({animations:'disabled'});
  await page.locator('#openSettings').click();await page.locator('#themeSetting').selectOption('light');await page.locator('#closeSettings').click();
  const lightVisual=await page.locator('#dashboardPane').screenshot({animations:'disabled'});
  assert.notDeepEqual(firstVisual,lightVisual,'different themes must visibly differ');
  await page.locator('#openSettings').click();await page.locator('#themeSetting').selectOption('dark');await page.locator('#closeSettings').click();
  const repeatedVisual=await page.locator('#dashboardPane').screenshot({animations:'disabled'});
  assert.deepEqual(firstVisual,repeatedVisual,'unchanged dashboard and restored theme must render identically');
  await page.locator('#notesTab').click();
  await page.locator('#noteName').fill('Review notes');await page.locator('#noteNew').click();
  await page.locator('#primaryNote').fill('first');await page.locator('#primaryNote').fill('second');
  assert.equal(await page.evaluate(()=>localStorage.getItem('zarc-studio.scratch-recovery.v1')),null);
  await page.locator('#notesPane .recovery-panel summary').click();page.once('dialog',dialog=>dialog.accept());await page.locator('#recoveryEnable').click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('zarc-studio.scratch-recovery.v1')).documents[0].text),'second');
  page.once('dialog',dialog=>dialog.accept());await page.locator('#recoveryDiscard').click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('zarc-studio.scratch-recovery.v1')),null);
  await page.locator('#noteUndo').click();assert.equal(await page.locator('#primaryNote').inputValue(),'first');
  await page.locator('#noteRedo').click();assert.equal(await page.locator('#primaryNote').inputValue(),'second');
  await page.locator('#noteName').fill('Other note');await page.locator('#noteNew').click();
  await page.locator('#primaryNote').fill('other');await page.locator('#noteCompare').selectOption({label:'Review notes'});
  assert.equal(await page.locator('#secondaryNote').inputValue(),'second');
  await page.locator('#secondaryNote').fill('updated second');
  await page.locator('#noteTabs').getByRole('button',{name:'Review notes · unsaved',exact:true}).click();
  await page.locator('#noteActions').click();await page.locator('#noteRename').fill('Review renamed');await page.locator('#noteRenameApply').click();
  await page.locator('#noteLater').click();assert.match(await page.locator('#noteActionStatus').textContent(),/position 2 of 2/);await page.locator('#noteActionsClose').click();
  assert.equal(await page.locator('#primaryNote').inputValue(),'updated second');
  assert.equal(await page.locator('#secondaryNote').inputValue(),'other');
  const noteDownload=page.waitForEvent('download');await page.locator('#noteExport').click();
  assert.equal(await readFile(await (await noteDownload).path(),'utf8'),'updated second');
  assert.equal(await page.locator('#noteAcknowledge').isEnabled(),true);
  page.once('dialog',dialog=>dialog.accept());await page.locator('#noteAcknowledge').click();
  assert.match(await page.locator('#noteTabs').textContent(),/retained export confirmed/);
  const sessionDownload=page.waitForEvent('download');await page.locator('#noteSessionExport').click();
  const savedSession=await readFile(await (await sessionDownload).path(),'utf8');
  assert.equal(JSON.parse(savedSession).documents.length,2);
  assert.equal(JSON.parse(savedSession).documents[1].name,'Review renamed');
  await page.locator('#noteSessionImport').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await page.waitForFunction(()=>document.querySelector('#noteStatus').textContent.includes('Session refused'));
  assert.equal(await page.locator('#primaryNote').inputValue(),'updated second');
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#noteSessionImport').setInputFiles({name:'notes.json',mimeType:'application/json',buffer:Buffer.from(savedSession)});
  await page.waitForFunction(()=>document.querySelector('#noteStatus').textContent.includes('restored locally'));
  assert.equal(await page.locator('#primaryNote').inputValue(),'updated second');
  assert.equal(await page.locator('#secondaryNote').inputValue(),'other');
  for(let i=0;i<2;i++){page.once('dialog',dialog=>dialog.accept());await page.locator('#noteClose').click()}
  assert.equal(await page.locator('#noteTabs button').count(),0);
  await page.locator('#openCommands').focus();await page.keyboard.press('Control+k');
  assert.equal(await page.locator('#commandsDialog').isVisible(),true);
  await page.locator('#commandSearch').fill('no matching command');
  assert.match(await page.locator('#commandCount').textContent(),/No matching/);
  await page.locator('#commandSearch').fill('Local runtime');
  await page.locator('#commandSearch').press('ArrowDown');await page.keyboard.press('Enter');
  assert.equal(await page.locator('#runtimePane').isVisible(),true);
  assert.equal(await page.locator('#architecturePane').isVisible(),false);
  assert.equal(await page.locator('#runtimeTab').getAttribute('aria-pressed'),'true');
  await page.locator('#openSettings').click();
  await page.locator('#languageSetting').selectOption('de');
  assert.equal(await page.locator('#settingsHeading').textContent(),'Anzeigeeinstellungen des Arbeitsbereichs');
  await page.locator('#languageSetting').selectOption('en');
  await page.locator('#themeSetting').selectOption('contrast');
  await page.locator('#textSetting').selectOption('large');
  await page.locator('#motionSetting').check();
  await page.locator('#densitySetting').selectOption('compact');
  await page.locator('#closeSettings').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'contrast');
  await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.theme==='contrast');
  assert.equal(await page.locator('html').getAttribute('data-text'),'large');
  assert.equal(await page.locator('html').getAttribute('data-motion'),'reduced');
  assert.equal(await page.locator('html').getAttribute('data-density'),'compact');
  await page.locator('#openSettings').click();await page.locator('#resetSettings').click();await page.locator('#closeSettings').click();
  assert.equal(await page.locator('html').getAttribute('data-theme'),'system');
  await page.locator('#architectureTab').focus();await page.keyboard.press('Alt+2');
  assert.equal(await page.locator('#runtimePane').isVisible(),true);
  assert.equal(await page.locator('#run').isDisabled(),true);
  await page.locator('#token').fill(token);await page.locator('#connect').click();
  await page.waitForFunction(()=>!document.querySelector('#run').disabled);
  for(const id of ['pause','reset','step'])assert.equal(await page.locator('#'+id).isDisabled(),true);
  await page.locator('#run').click();
  await page.waitForFunction(()=>document.querySelector('#operation').textContent.includes('succeeded'));
  assert.match(await page.locator('#report').textContent(),/fresh-native-core-scenario/);
  await page.waitForFunction(()=>document.querySelector('#activityRuntime').textContent.includes('succeeded'));
  assert.ok(await page.locator('#sessionNotices li').count()>0);
  await page.locator('#splitTab').click();
  assert.match(await page.locator('#report').textContent(),/fresh-native-core-scenario/);
  await page.locator('#runtimeTab').click();
  await page.locator('#clearNotices').click();
  assert.equal(await page.locator('#sessionNotices li').count(),0);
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
  await page.goto(host.origin+'/lab/workspace.html');await page.locator('#runtimeTab').click();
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
  await page.goto(host.origin+'/lab/workspace.html');await page.locator('#runtimeTab').click();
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
   await page.goto(host.origin+'/lab/workspace.html');await page.locator('#runtimeTab').click();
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
   if(profile==='renode-native'){
    await page.waitForFunction(()=>!document.querySelector('#exportMeasurementJSON').disabled);
    assert.deepEqual(await page.locator('#measurementRun option').allTextContents(),['Run A','Run B']);
    await page.locator('#measurementRun').selectOption('b');
    await page.locator('#measurementClock').selectOption('renode.body.device-uptime');
    assert.match(await page.locator('#measurementStatus').textContent(),/run B · independent ECU uptime/);
    const capture=page.waitForEvent('download');await page.locator('#exportMeasurementJSON').click();
    const recorded=JSON.parse(await readFile(await (await capture).path(),'utf8'));
    assert.equal(recorded.events.length,48);assert.match(recorded.identity.sessionId,/:b$/);
    assert.equal(recorded.provenance.artifactSha256,report.providerSha256);
    assert.equal(new Set(recorded.events.map(e=>e.timestamp.clockDomain)).size,4);
    assert.match(await page.locator('#measurementPanel').textContent(),/renode.body.device-uptime/);
   }else assert.equal(await page.locator('#exportMeasurementJSON').isDisabled(),true);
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

test('requirements studio browser: explicit local save, reload, stale save refusal and ReqIF roundtrip',{skip:browserGate,timeout:60000},async()=>{
 const host=await fixture();let browser;
 try{
  browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});const context=await browser.newContext();
  const page=await context.newPage();await page.goto(host.origin+'/lab/workspace.html');await page.getByRole('link',{name:'Requirements Studio'}).click();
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


// Browser-independent lifecycle checks against the actual composition-root
// handler definitions, with controlled timers and a deferred host response.
test('native workspace autosave serializes revisions, coalesces changes and stops on refusal',async()=>{
 const source=await readFile(new URL('../lab/workspace.mjs',import.meta.url),'utf8');
 const start=source.indexOf('let nativeRevision=null'),end=source.indexOf('renderExplorer();recoveryExplorerControls();nativeWorkspaceControls();',start);
 assert.ok(start>=0&&end>start);
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{disabled:true,textContent:''});return nodes.get(id)};
 let timerId=0;const timers=new Map();
 const schedule=fn=>{timers.set(++timerId,fn);return timerId};
 const cancel=id=>timers.delete(id);
 const flush=()=>{const jobs=[...timers.values()];timers.clear();for(const job of jobs)job()};
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const doc=name=>{const w=createProjectWorkspace();w.add(serializeProject(createProject({name,kind:'EV',architecture:'zonal'})));return JSON.parse(w.exportText())};
 const pin=n=>String(n).repeat(64),result=(name,n)=>({state:'VALID',sha256:pin(n),workspace:doc(name),durability:'FILE_AND_DIRECTORY_SYNCED'});
 let handler=async()=>result('Alpha',1);const calls=[];
 const client={session:{scope:{}},workspace:async(...args)=>{calls.push(args);return handler(...args)}};
 const api=new Function('$','client','createProjectWorkspace','window','setTimeout','clearTimeout','doc',`
 let explorerWorkspace=createProjectWorkspace(),explorerRequest=0;
 function showWorkspaceProject(){scheduleNativeAutosave()}
 ${source.slice(start,end)}
 return {act:nativeWorkspaceAction,reset:resetNativeWorkspace,change(name){explorerWorkspace.restore(JSON.stringify(doc(name)));++explorerRequest;scheduleNativeAutosave()},state(){return {nativeAutosave,nativeRevision,nativeBusy,nativeKnown}}};
 `)($,client,createProjectWorkspace,{confirm:()=>true},schedule,cancel,doc);
 api.reset();api.change('Alpha');assert.equal($('explorerNativeAutoEnable').disabled,true);
 await api.act('read');assert.equal($('explorerNativeAutoEnable').disabled,false);
 $('explorerNativeAutoEnable').onclick();assert.equal(api.state().nativeAutosave,true);
 api.change('Beta');api.change('Gamma');assert.equal(timers.size,1);
 let complete;handler=()=>new Promise(resolve=>{complete=resolve});
 flush();assert.equal(calls.at(-1)[1],pin(1));assert.equal(calls.at(-1)[2].projects[0].name,'Gamma');
 api.change('Delta');assert.equal(timers.size,0);
 complete(result('Gamma',2));await settle();assert.equal(timers.size,1);
 handler=async()=>result('Delta',3);flush();await settle();
 assert.equal(calls.at(-1)[1],pin(2));assert.equal(api.state().nativeRevision,pin(3));
 api.change('Epsilon');$('explorerNativeAutoStop').onclick();assert.equal(timers.size,0);assert.equal(api.state().nativeAutosave,false);
 api.change('Delta');$('explorerNativeAutoEnable').onclick();
 handler=async()=>{throw Error('Stale revision')};api.change('Zeta');flush();await settle();
 assert.equal(api.state().nativeAutosave,false);assert.equal(api.state().nativeKnown,false);assert.equal(timers.size,0);
 assert.equal($('explorerNativeSave').disabled,true);
 handler=async()=>result('Delta',3);await api.act('read');$('explorerNativeAutoEnable').onclick();
 handler=()=>new Promise(resolve=>{complete=resolve});api.change('Eta');flush();
 api.reset();complete(result('Eta',4));await settle();
 assert.equal(api.state().nativeAutosave,false);assert.equal(api.state().nativeRevision,null);assert.equal(timers.size,0);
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
  await page.goto(host.origin+'/lab/workspace.html');await page.locator('#runtimeTab').click();
  await page.locator('#token').fill(token);await page.locator('#connect').click();
  await page.waitForFunction(()=>!document.querySelector('#run').disabled,{},{timeout:30000});
  await page.locator('#run').click();
  await page.waitForFunction(()=>document.querySelector('#nativeTwinStatus').textContent.startsWith('Provisional native capture'),{},{timeout:1200000});
  assert.match(await page.locator('#operation').textContent(),/^running/);
  const first=Number(await page.locator('#nativeTwinGrant').getAttribute('max'));
  assert.ok(first>0&&first<32,'Live renderer must observe before final grant');
  await page.locator('#nativeTwinOpen').click();
  await page.waitForFunction(()=>document.querySelector('#nativeTwinStatus').textContent.includes('WebGL')||
   document.querySelector('#nativeTwinStatus').textContent.includes('WebGPU'),{},{timeout:30000});
  assert.equal(await page.locator('#nativeTwinCanvas').isVisible(),true);
  await page.waitForFunction(first=>document.querySelector('#nativeTwinStatus').textContent.startsWith('Provisional native capture')&&
   Number(document.querySelector('#nativeTwinGrant').max)>first,first,{timeout:120000});
  await page.screenshot({path:join(root,'provisional-native-3d.png')});
  await page.waitForFunction(()=>{try{const stats=JSON.parse(document.querySelector('#nativeTwinPerformance').textContent);return stats.backend==='WebGL2'&&stats.renderedFrames>0&&stats.fps>0}catch{return false}},{},{timeout:30000});
  const graphics=JSON.parse(await page.locator('#nativeTwinPerformance').textContent());
  assert.equal(graphics.backend,'WebGL2');assert.ok(graphics.renderedFrames>0&&graphics.meanFrameIntervalMs>0);
  assert.equal(graphics.hardwareGpuQualification,'NOT ASSERTED');
  // Record the actual viewport's renderer identity and sampled intervals, not a second unrelated context.
  await writeFile(join(root,'graphics.json'),JSON.stringify(graphics,null,2));
  await page.waitForFunction(()=>/succeeded · settled|failed · settled|cancelled · settled/.test(document.querySelector('#operation').textContent),{},{timeout:1200000});
  assert.match(await page.locator('#operation').textContent(),/^succeeded · settled/);
  const report=JSON.parse(await page.locator('#report').textContent());
  assert.equal(report.profile,'p01-native');assert.equal(report.frames.length,32);assert.equal(report.acceptance,'NOT RUN');
  assert.equal(report.sourceRevision,process.env.ZARC_COMMIT);
  assert.match(await page.locator('#nativeTwinStatus').textContent(),/^Completed native batch/);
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
