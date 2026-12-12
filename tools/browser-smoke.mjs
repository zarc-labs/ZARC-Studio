import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {get as httpGet} from 'node:http';
const evidence='build/browser';
mkdirSync(evidence,{recursive:true});
// Run-specific retention: build/ is gitignored, so each run also writes its own diagnostics, the
// actual exported bytes, its screenshots and a manifest under evidence/ with the run's UTC stamp.
const stamp=new Date().toISOString().replace(/\.\d+Z$/,'Z').replace(/[-:]/g,'');
const retained='evidence/browser-run-'+stamp;
mkdirSync(retained,{recursive:true});
const startedAt=new Date().toISOString(),started=Date.now();
const sha256=value=>createHash('sha256').update(value).digest('hex');
const hashFile=path=>sha256(readFileSync(path));
const SERVED=['lab/app.mjs','lab/index.html','lab/project.mjs','lab/renderer.mjs','lab/gltf.mjs','lab/simulation-engine.mjs','lab/simulation-reference.mjs','lab/virtual-hardware.mjs'];
/* The manifest is written three ways and only once with outcome success. Before launch it records
   incomplete; a thrown assertion rewrites it as error with the thrown details and the stage it
   reached; only a run that passed every assertion and its hash consistency checks upgrades it to
   success. A killed process leaves the incomplete record in place, so no failure can present a
   success manifest. */
const record={stamp,startedAt,outcome:'incomplete',stage:'launch',node:process.version,platform:process.platform,channel:process.env.PW_CHANNEL||'bundled chromium',terminatedBy:null};
const writeManifest=extra=>writeFileSync(retained+'/run.json',JSON.stringify({...record,...extra},null,2));
writeManifest({note:'Recorded before launch: this run has proved nothing yet. Only the final write upgrades this outcome, so a killed, crashed or failed run cannot present success.'});
// Stage markers keep that early record honest about how far an interrupted run got. They never touch
// the outcome, so a run stopped here is still incomplete and still proves nothing.
const mark=stage=>{record.stage=stage;try{writeManifest({stage,note:'Incomplete at stage '+stage+': this run has proved nothing yet.'})}catch(e){}};
const errors=[],external=[],screenshots={};
const finishIncomplete=signal=>{
 if(record.outcome==='success')process.exit(0);
 record.outcome='incomplete';record.terminatedBy=signal;
 try{writeManifest({finishedAt:new Date().toISOString(),durationMs:Date.now()-started,pageErrors:errors,externalRequests:external,note:'Terminated by '+signal+' before the run completed; no success claim.'})}catch(e){}
 process.exit(signal==='SIGINT'?130:143);
};
process.once('SIGINT',()=>finishIncomplete('SIGINT'));process.once('SIGTERM',()=>finishIncomplete('SIGTERM'));
let browser=null;
try{
 mark('launch');
 browser=await chromium.launch({headless:true,channel:process.env.PW_CHANNEL||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 const shot=async name=>{const png=await page.screenshot();for(const dir of [evidence,retained])writeFileSync(dir+'/'+name,png);screenshots[name]={bytes:png.length,sha256:sha256(png)};return screenshots[name]};
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin==='http://127.0.0.1:8760')return route.continue();external.push(u.origin);return route.abort()});
 mark('served-source-pins');
 const sourceStart={disk:Object.fromEntries(SERVED.map(file=>[file,hashFile(file)])),runner:hashFile('tools/browser-smoke.mjs')};
 mark('renderer');
 await page.goto('http://127.0.0.1:8760/lab/');await page.waitForFunction(()=>document.querySelector('#renderer').textContent!=='Starting renderer',{},{timeout:60000});
 const backend=await page.locator('#renderer').textContent();record.backend=backend;assert.match(backend,/WebGL|WebGPU/,'Real Babylon renderer must initialize');
 await page.waitForFunction(()=>/\d+ fps/.test(document.querySelector('#renderer').textContent),{},{timeout:60000});
 await page.locator('#view').selectOption('exploded');await page.locator('#camera').selectOption('chase');
 await page.locator('#view').selectOption('network');await page.locator('#view').selectOption('xray');
 for(const kind of ['EV','ICE','Hybrid','Commercial'])for(const architecture of ['distributed','domain','zonal','centralized','hybrid']){
  await page.locator('#kind').selectOption(kind);await page.locator('#architecture').selectOption(architecture);await page.locator('#template').click();
  assert.match(await page.locator('#inspector').textContent(),new RegExp(architecture+' controller 1'),`${kind}/${architecture} template must apply`);
 }
 await page.locator('#kind').selectOption('EV');await page.locator('#architecture').selectOption('zonal');await page.locator('#template').click();
 const identity=async()=>({inspector:await page.locator('#inspector').textContent(),samples:await page.locator('#samples').textContent(),asset:await page.locator('#assetStatus').textContent()});
 const baseline=await identity(),guides=new Set();
 for(const role of ['Explorer','Student','Engineer','Developer','OEM','Executive']){
  await page.locator('#mode').selectOption(role);guides.add(await page.locator('#guide').textContent());
  assert.deepEqual(await identity(),baseline,`${role} must preserve the project state`);
 }
 assert.equal(guides.size,6,'Each role must present its own guidance');
 const views=['solid','xray','exploded','isolated','network'],frames=new Set();
 for(const view of views){
  await page.locator('#view').selectOption(view);await page.waitForTimeout(300);
  frames.add(createHash('sha256').update(await page.locator('#scene').screenshot()).digest('hex'));
  assert.deepEqual(await identity(),baseline,`${view} view must preserve the engineering state`);
 }
 assert.ok(frames.size>=4,`View modes must render distinct frames (${frames.size}/5)`);
 await page.locator('#view').selectOption('xray');
 await page.locator('#asset').setInputFiles('examples/lab-asset.glb');
 await page.waitForFunction(()=>document.querySelector('#assetStatus').textContent.includes('Fictional OEM'),{},{timeout:30000});
 assert.match(await page.locator('#assetStatus').textContent(),/716 triangles · 6 materials · m/);
 const assetTag=await page.locator('#renderer').textContent();
 assert.match(assetTag,/Fictional OEM demonstrator shell/,'Imported asset must be reported by the renderer');
 assert.match(assetTag,/4 wheels/,'Imported wheel identity must reach the renderer');
 await page.locator('#applyAnchors').click();assert.match(await page.locator('#message').textContent(),/component anchors applied/);
 await page.locator('#view').selectOption('solid');await page.locator('#camera').selectOption('engineering');await page.locator('#quality').selectOption('high');
 await page.locator('#workspace').selectOption('presentation');
 await shot('premium-3d-presentation.png');
 await page.locator('#clearAsset').click();
 await page.waitForFunction(()=>document.querySelector('#assetStatus').textContent==='Procedural model',{},{timeout:15000});
 await shot('premium-3d-procedural.png');
 await page.locator('#workspace').selectOption('engineering');
 await page.locator('#quality').selectOption('auto');
 await page.locator('#view').selectOption('exploded');
 await page.locator('#preview').click();assert.match(await page.locator('#impact').textContent(),/Virtual impact/);
 await page.locator('#remove').click();assert.match(await page.locator('#inspector').textContent(),/removed/);await page.locator('#undo').click();assert.match(await page.locator('#inspector').textContent(),/available/);
 await page.locator('#vendor').setInputFiles('examples/lab-vendor.json');await page.locator('#vendors').getByText('fictional.supplier @ 1.0.0').waitFor();
 await page.locator('#vendorCapture').setInputFiles('examples/lab-vendor-recording.json');await page.waitForFunction(()=>document.querySelector('#source').textContent.includes('REPLAY'));assert.match(await page.locator('#samples').textContent(),/wheelSpeed/);
 await page.locator('#signal').selectOption('fictional.supplier/v1/wheelSpeed');await page.locator('#live').click();
 await page.locator('#reset').click();await page.locator('#hwSwitch').check();await page.locator('#simStep').click();
 assert.match(await page.locator('#simulationStatus').textContent(),/paused · 100 ms/);assert.match(await page.locator('#hardwareSamples').textContent(),/hw\.lamp/);
 const checkpointDownload=page.waitForEvent('download');await page.locator('#saveCheckpoint').click();const checkpointFile=await checkpointDownload;
 const checkpointBytes=readFileSync(await checkpointFile.path());assert.equal(JSON.parse(checkpointBytes).ticks,1);
 await page.locator('#simStep').click();await page.locator('#loadCheckpoint').setInputFiles({name:'checkpoint.json',mimeType:'application/json',buffer:checkpointBytes});
 await page.waitForFunction(()=>document.querySelector('#simulationStatus').textContent.includes('paused · 100 ms'));
 await page.locator('#hwSwitch').uncheck();await page.locator('#reset').click();
 await page.locator('#motionModel').selectOption('si-motion/1');
 assert.match(await page.locator('#simulationStatus').textContent(),/Uncalibrated SI/);
 await page.locator('#simStep').click();
 assert.match(await page.locator('#simulationStatus').textContent(),/paused · 100 ms/);
 assert.match(await page.locator('#metrics').textContent(),/Yaw rate/);
 await page.locator('#test').click();assert.match(await page.locator('#result').textContent(),/"yawRate":/);
 await page.locator('#motionModel').selectOption('legacy');
 assert.match(await page.locator('#simulationStatus').textContent(),/ready · 0 ms/);
 assert.ok(!(await page.locator('#metrics').textContent()).includes('Yaw rate'));
 assert.equal(await page.locator('#report').isDisabled(),true);
 await page.locator('#loadHardware').setInputFiles('examples/simulation-hardware.json');
 await page.waitForFunction(()=>document.querySelector('#customPorts [data-port="command"]'));
 await page.locator('#customPorts [data-port="command"]').fill('1234');
 await page.locator('#simStep').click();await page.locator('#simStep').click();
 const feedback=page.locator('#hardwareSamples .sample').filter({hasText:'peripheral.feedback'});
 assert.match(await feedback.textContent(),/1234\.00 count/);
 await page.locator('#faultTarget').selectOption('port:interruption:analog-link');await page.locator('#faultTicks').fill('1');await page.locator('#queueFault').click();await page.locator('#simStep').click();
 assert.match(await feedback.textContent(),/unavailable/);
 await page.locator('#simStep').click();assert.match(await feedback.textContent(),/1234\.00 count/);
 await page.locator('#reset').click();

 await page.locator('#record').click();await page.locator('#run').click();await page.waitForFunction(()=>document.querySelector('#captureStatus').textContent.includes('5 frames retained')||Number(document.querySelector('#captureStatus').textContent.match(/(\d+) frames retained/)?.[1])>=5);
 await page.locator('#run').click();await page.locator('#record').click();await page.locator('#test').click();assert.match(await page.locator('#result').textContent(),/"nonnegativeSpeed": true/);
 const reference=await page.locator('#result').textContent();
 await page.locator('#quality').selectOption('low');await page.locator('#test').click();
 assert.equal(await page.locator('#result').textContent(),reference,'Scenario output must not depend on render quality');
 await page.locator('#quality').selectOption('high');await page.locator('#test').click();
 assert.equal(await page.locator('#result').textContent(),reference,'Scenario output must not depend on render quality');
 await page.locator('#quality').selectOption('auto');
 const exported=page.waitForEvent('download');await page.locator('#save').click();assert.equal((await exported).suggestedFilename(),'zarc-project.json');
 let dialogAction='accept';const dialogs=[];
 page.on('dialog',dialog=>{dialogs.push(dialog.message());return dialogAction==='accept'?dialog.accept():dialog.dismiss()});
 const waitMessage=text=>page.waitForFunction(value=>document.querySelector('#message').textContent.includes(value),text);
 const exportBytes=async()=>{const pending=page.waitForEvent('download');await page.locator('#save').click();const download=await pending;assert.equal(download.suggestedFilename(),'zarc-project.json');return readFileSync(await download.path())};
 const exportProject=async()=>(await exportBytes()).toString('utf8');
 const openProject=async(text,expected)=>{await page.locator('#load').setInputFiles({name:'zarc-project.json',mimeType:'application/json',buffer:Buffer.from(text)});await waitMessage(expected)};
 await page.locator('#projectName').fill('Smoke alpha');await page.locator('#kind').selectOption('EV');await page.locator('#architecture').selectOption('zonal');
 await page.locator('#new').click();await waitMessage('created');
 assert.equal(await page.locator('#kind').inputValue(),'EV');assert.equal(await page.locator('#architecture').inputValue(),'zonal');
 await page.locator('#ecuName').fill('Lifecycle ECU');await page.locator('#add').click();assert.match(await page.locator('#ecus').textContent(),/Lifecycle ECU/);
 const first=await exportProject(),firstConfig=JSON.parse(first);
 assert.equal(firstConfig.name,'Smoke alpha');assert.ok(firstConfig.ecus.some(entry=>entry.id==='custom-1'));
 await page.locator('#projectName').fill('Smoke beta');await page.locator('#kind').selectOption('Commercial');await page.locator('#architecture').selectOption('centralized');
 await page.locator('#new').focus();await page.keyboard.press('Enter');await waitMessage('Smoke beta');
 assert.equal(await page.locator('#kind').inputValue(),'Commercial');assert.match(await page.locator('#inspector').textContent(),/centralized controller 1/);
 const chooserPromise=page.waitForEvent('filechooser');await page.locator('#load').focus();await page.keyboard.press('Enter');
 const chooser=await chooserPromise;await chooser.setFiles({name:'zarc-project.json',mimeType:'application/json',buffer:Buffer.from(first)});
 await waitMessage('opened');
 assert.equal(await page.locator('#kind').inputValue(),'EV');assert.equal(await page.locator('#architecture').inputValue(),'zonal');assert.match(await page.locator('#ecus').textContent(),/Lifecycle ECU/);
 const reopened=await exportProject();assert.equal(reopened,first,'Reopened configuration must export the same bytes');assert.deepEqual(JSON.parse(reopened),firstConfig);
 const keyed=page.waitForEvent('download');await page.locator('#save').focus();await page.keyboard.press('Enter');assert.equal(readFileSync(await (await keyed).path(),'utf8'),first,'Keyboard export must reproduce the same bytes');
 await page.locator('#run').click();await page.waitForFunction(()=>document.querySelector('#run').textContent==='Pause');
 const beforeCancel=await exportProject();
 dialogAction='dismiss';await page.locator('#projectName').fill('Cancelled project');await page.locator('#new').click();
 await waitMessage('cancelled');dialogAction='accept';assert.equal(await page.locator('#run').textContent(),'Pause','Cancelling must preserve the running simulation');assert.equal(await exportProject(),beforeCancel,'Cancelling must preserve the active project');
 const snapshot=JSON.parse(beforeCancel);
 await openProject('{not json','Malformed project JSON');
 await openProject(JSON.stringify({...snapshot,version:2}),'Unsupported project version');
 await openProject('x'.repeat(2000001),'2,000,000-byte UTF-8 limit');
 const badGraph=JSON.parse(JSON.stringify(snapshot));badGraph.links[0].to='missing';await openProject(JSON.stringify(badGraph),'Invalid link');
 const badPackage=JSON.parse(JSON.stringify(snapshot));badPackage.packages=[{apiVersion:1,id:'vendor.bad',version:'1.0.0',permissions:['network'],dependencies:[],capabilities:['signal-definitions'],signals:[]}];await openProject(JSON.stringify(badPackage),'Invalid declarative package');
 assert.equal(await page.locator('#run').textContent(),'Pause','Rejected imports must not stop the running simulation');assert.equal(await exportProject(),beforeCancel,'Rejected imports must not mutate the active project');
 await page.locator('#run').click();
 await page.locator('#asset').setInputFiles('examples/lab-asset.glb');await page.waitForFunction(()=>document.querySelector('#assetStatus').textContent.includes('Fictional OEM'));
 await page.locator('#test').click();assert.match(await page.locator('#result').textContent(),/"nonnegativeSpeed": true/);assert.equal(await page.locator('#report').isDisabled(),false);
 await page.locator('#vendor').setInputFiles('examples/lab-vendor.json');await page.locator('#vendors').getByText('fictional.supplier @ 1.0.0').waitFor();
 await page.locator('#vendorCapture').setInputFiles('examples/lab-vendor-recording.json');await page.waitForFunction(()=>document.querySelector('#source').textContent.includes('REPLAY'));
 await page.locator('#projectName').fill('Reset check');await page.locator('#kind').selectOption('Hybrid');await page.locator('#architecture').selectOption('domain');
 await page.locator('#new').click();await waitMessage('Reset check');
 assert.equal(await page.locator('#assetStatus').textContent(),'Procedural model');assert.equal(await page.locator('#source').textContent(),'SIMULATED');assert.match(await page.locator('#captureStatus').textContent(),/Capture: stopped · 0 frames/);
 assert.equal(await page.locator('#report').isDisabled(),true);assert.equal(await page.locator('#result').textContent(),'No scenario executed.');assert.equal(await page.locator('#replay').isDisabled(),true);assert.equal(await page.locator('#impact').textContent(),'');assert.equal(await page.locator('#record').textContent(),'Start capture');
 const reset=await exportProject();await page.locator('#undo').click();assert.equal(await exportProject(),reset,'Replacement must not retain undo history');
 await page.evaluate(()=>{const original=File.prototype.text;window.__projectText=original;window.__projectRead={started:0,settled:0};File.prototype.text=function(){const file=this;window.__projectRead.started+=1;return new Promise((resolve,reject)=>setTimeout(()=>original.call(file).then(value=>{window.__projectRead.settled+=1;resolve(value)},error=>{window.__projectRead.settled+=1;reject(error)}),1200))}});
 const stale=await exportProject();await page.locator('#load').setInputFiles({name:'stale.json',mimeType:'application/json',buffer:Buffer.from(stale)});
 await page.locator('#projectName').fill('Epoch guard');await page.locator('#kind').selectOption('EV');await page.locator('#architecture').selectOption('hybrid');
 await page.locator('#new').click();await waitMessage('Epoch guard');await page.waitForFunction(()=>{const state=window.__projectRead;return state.started>=1&&state.settled>=1},{},{timeout:20000});
 assert.doesNotMatch(await page.locator('#message').textContent(),/opened/,'A stale file read must not replace the newer project');
 assert.equal(JSON.parse(await exportProject()).name,'Epoch guard');
 await page.evaluate(()=>{File.prototype.text=window.__projectText});
 // Targeted lifecycle races: replacement ordering and session identity are distinct, so a
 // delayed read begun in an older session must be dropped, while a cancelled or rejected
 // replacement must leave current-session reads valid. Results are retained separately.
 // Delayed reads keep their delay, but every wrapper also counts its own start and completion in
 // the page, so a test waits for a read to have actually finished instead of guessing a duration.
 await page.evaluate(()=>{
  const text=File.prototype.text,buffer=File.prototype.arrayBuffer;
  window.__raceText=text;window.__raceBuffer=buffer;
  const stats=new Map();
  const slot=(kind,name)=>{const key=kind+':'+name;let entry=stats.get(key);if(!entry){entry={started:0,settled:0,rejected:0};stats.set(key,entry)}return entry};
  window.__readState=()=>Object.fromEntries([...stats].map(([key,entry])=>[key,{...entry}]));
  const wrap=(kind,original,ms,file)=>{
   const entry=slot(kind,file.name);entry.started+=1;
   const settle=value=>{entry.settled+=1;return value};
   if(!ms)return original.call(file).then(settle,error=>{entry.rejected+=1;entry.settled+=1;throw error});
   return new Promise((resolve,reject)=>setTimeout(()=>original.call(file).then(value=>{settle(value);resolve(value)},error=>{entry.rejected+=1;entry.settled+=1;reject(error)}),ms));
  };
  const textDelay=name=>({'slow-open.json':600,'slow-open-a.json':1800,'pending-open-template.json':1800,'during-open-vendor.json':1500,'stale-vendor.json':1200,'cancel-vendor.json':1200,'reject-vendor.json':1200,'stale-capture.json':1200}[name]??0);
  const bufferDelay=name=>name==='late-valid.glb'?1800:['stale-asset.glb','cancel-asset.glb'].includes(name)?1200:0;
  File.prototype.text=function(){return wrap('text',text,textDelay(this.name),this)};
  File.prototype.arrayBuffer=function(){return wrap('buffer',buffer,bufferDelay(this.name),this)};
 });
 const waitRead=async(kind,name,timeout=30000)=>{
  await page.waitForFunction(key=>{const state=window.__readState?.()[key];return !!state&&state.started>=1&&state.settled>=1},kind+':'+name,{timeout});
  const state=await page.evaluate(key=>window.__readState()[key],kind+':'+name);
  assert.equal(state.settled,state.started,`Every ${kind} read of ${name} must settle before its assertions`);
  return state;
 };
 const clearMessage=()=>page.evaluate(()=>{document.querySelector('#message').textContent=''});
 const newProject=async(name,kind,architecture)=>{await clearMessage();await page.locator('#projectName').fill(name);await page.locator('#kind').selectOption(kind);await page.locator('#architecture').selectOption(architecture);await page.locator('#new').click();await waitMessage('created')};
 const openNamed=async(name,text,expected)=>{await clearMessage();await page.locator('#load').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(text)});await waitMessage(expected)};
 const vendorBuffer=readFileSync('examples/lab-vendor.json'),assetBuffer=readFileSync('examples/lab-asset.glb'),recordingBuffer=readFileSync('examples/lab-vendor-recording.json');
 await newProject('Race plain','EV','zonal');
 const plainText=await exportProject();
 await newProject('Asset race base','EV','zonal');
 await page.locator('#asset').setInputFiles({name:'stale-asset.glb',mimeType:'model/gltf-binary',buffer:assetBuffer});
 await newProject('Asset race current','EV','hybrid');
 await page.locator('#asset').setInputFiles({name:'fresh-asset.glb',mimeType:'model/gltf-binary',buffer:assetBuffer});
 await page.waitForFunction(()=>document.querySelector('#assetStatus').textContent.includes('Fictional OEM'),{},{timeout:30000});
 const currentAsset=await page.locator('#assetStatus').textContent();
 await waitRead('buffer','stale-asset.glb');
 assert.equal(await page.locator('#assetStatus').textContent(),currentAsset,'A stale asset completion must not change the current asset status');
 const assetRenderer=await page.locator('#renderer').textContent();
 assert.match(assetRenderer,/Fictional OEM demonstrator shell/,'A stale asset completion must not dispose the newer geometry');
 assert.match(assetRenderer,/4 wheels/,'Imported wheel identity must survive the stale completion');
 assert.equal(await page.locator('#applyAnchors').isDisabled(),false,'The newer asset anchors must remain available');
 await newProject('Asset cancel base','EV','zonal');
 await page.locator('#asset').setInputFiles({name:'cancel-asset.glb',mimeType:'model/gltf-binary',buffer:assetBuffer});
 await clearMessage();dialogAction='dismiss';await page.locator('#projectName').fill('Asset cancel');await page.locator('#new').click();await waitMessage('cancelled');dialogAction='accept';
 await page.waitForFunction(()=>document.querySelector('#assetStatus').textContent.includes('Fictional OEM'),{},{timeout:30000});
 assert.match(await page.locator('#renderer').textContent(),/Fictional OEM demonstrator shell/,'Cancelling a replacement must not discard a current-session asset read');
 await newProject('Vendor race base','EV','zonal');
 await page.locator('#vendor').setInputFiles({name:'stale-vendor.json',mimeType:'application/json',buffer:vendorBuffer});
 await openNamed('race-open.json',plainText,'opened');
 await waitRead('text','stale-vendor.json');
 assert.doesNotMatch(await page.locator('#vendors').textContent(),/fictional\.supplier/,'A vendor read begun before a successful replacement must not install into the new session');
 await page.locator('#vendor').setInputFiles({name:'live-vendor.json',mimeType:'application/json',buffer:vendorBuffer});
 await page.locator('#vendors').getByText('fictional.supplier @ 1.0.0').waitFor();
 const vendorProject=await exportProject();
 await page.locator('#vendorCapture').setInputFiles({name:'stale-capture.json',mimeType:'application/json',buffer:recordingBuffer});
 await openNamed('race-open-2.json',vendorProject,'opened');
 await waitRead('text','stale-capture.json');
 assert.match(await page.locator('#source').textContent(),/SIMULATED/,'A recording read begun before a successful replacement must not install a replay');
 assert.doesNotMatch(await page.locator('#samples').textContent(),/fictional\.supplier/,'Old-session recording data must not reach the new session');
 await openNamed('race-open-3.json',plainText,'opened');
 await page.locator('#vendor').setInputFiles({name:'cancel-vendor.json',mimeType:'application/json',buffer:vendorBuffer});
 dialogAction='dismiss';
 await clearMessage();await page.locator('#projectName').fill('Cancelled during import');await page.locator('#new').click();await waitMessage('cancelled');
 dialogAction='accept';
 await waitRead('text','cancel-vendor.json');
 assert.match(await page.locator('#vendors').textContent(),/fictional\.supplier/,'Cancelling a replacement must not drop a current-session vendor read');
 await openNamed('race-open-4.json',plainText,'opened');
 await page.locator('#vendor').setInputFiles({name:'reject-vendor.json',mimeType:'application/json',buffer:vendorBuffer});
 await openNamed('race-bad.json','{not json','Project import rejected');
 await waitRead('text','reject-vendor.json');
 assert.match(await page.locator('#vendors').textContent(),/fictional\.supplier/,'A rejected project import must not drop a current-session vendor read');
 await openNamed('race-open-5.json',plainText,'opened');
 await clearMessage();await page.locator('#load').setInputFiles({name:'slow-open.json',mimeType:'application/json',buffer:Buffer.from(plainText)});
 await page.locator('#vendor').setInputFiles({name:'during-open-vendor.json',mimeType:'application/json',buffer:vendorBuffer});
 await waitMessage('opened');
 await waitRead('text','during-open-vendor.json');
 assert.doesNotMatch(await page.locator('#vendors').textContent(),/fictional\.supplier/,'An import begun during a pending Open must not install into the replaced session');
 await openNamed('race-capture.json',plainText,'opened');
 await page.locator('#live').click();
 await page.locator('#run').click();
 await page.waitForFunction(()=>document.querySelector('#run').textContent==='Pause');
 await page.locator('#record').click();
 await page.waitForFunction(()=>document.querySelector('#record').textContent==='Stop capture');
 await page.waitForFunction(()=>{const m=/Capture: active · (\d+) frames retained/.exec(document.querySelector('#captureStatus').textContent);return m&&Number(m[1])>=5},{},{timeout:15000});
 const capture=async()=>{const text=await page.locator('#captureStatus').textContent(),m=/Capture: (active|stopped) · (\d+) frames retained · (\d+) oldest frames dropped/.exec(text);return {active:m?.[1]==='active',retained:Number(m?.[2]??-1),dropped:Number(m?.[3]??-1),text}};
 const captureBefore=await capture();
 assert.equal(captureBefore.active,true,'Capture must be active before the negative imports');
 const raceSnapshot=JSON.parse(plainText),raceBadGraph=JSON.parse(plainText);raceBadGraph.links[0].to='missing';
 const raceBadPackage={apiVersion:1,id:'vendor.bad',version:'1.0.0',permissions:['network'],dependencies:[],capabilities:['signal-definitions'],signals:[]};
 await openNamed('neg-malformed.json','{not json','Project import rejected');
 await openNamed('neg-version.json',JSON.stringify({...raceSnapshot,version:2}),'Unsupported project version');
 await openNamed('neg-oversized.json','x'.repeat(2000001),'2,000,000-byte UTF-8 limit');
 await openNamed('neg-graph.json',JSON.stringify(raceBadGraph),'Invalid link');
 await openNamed('neg-package.json',JSON.stringify({...raceSnapshot,packages:[raceBadPackage]}),'Invalid declarative package');
 const captureAfterNegatives=await capture();
 assert.equal(captureAfterNegatives.active,true,'Negative imports must not stop capture');
 await page.waitForTimeout(400);
 const captureGrown=await capture();
 assert.ok(captureGrown.retained>captureAfterNegatives.retained,'Retained frames must keep increasing during negative imports');
 assert.equal(captureAfterNegatives.dropped,0,'No retained frame may be dropped by a negative import');
 assert.equal(captureGrown.dropped,0,'Retained old frames must remain during negative imports');
 const beforeCancelExport=await exportProject();
 dialogAction='dismiss';
 await clearMessage();await page.locator('#projectName').fill('Capture cancel');await page.locator('#new').click();await waitMessage('cancelled');
 dialogAction='accept';
 const captureCancelling=await capture();
 assert.equal(await page.locator('#run').textContent(),'Pause','Cancelling during capture must preserve the running simulation');
 assert.equal(captureCancelling.active,true,'Cancelling a replacement must keep capture active');
 await page.waitForTimeout(400);
 const captureAfterCancel=await capture();
 assert.ok(captureAfterCancel.retained>captureCancelling.retained,'Retained frames must keep increasing after a cancelled replacement');
 assert.equal(captureCancelling.dropped,0,'No retained frame may be dropped by a cancelled replacement');
 assert.equal(captureAfterCancel.dropped,0,'Retained old frames must survive a cancelled replacement');
 assert.equal(await exportProject(),beforeCancelExport,'Cancelling must preserve the active project');
 await page.locator('#record').click();
 await page.waitForFunction(()=>document.querySelector('#record').textContent==='Start capture');
 await page.locator('#run').click();
 await page.waitForFunction(()=>document.querySelector('#run').textContent==='Run');
 // Task 43 lifecycle coverage. Same File.text/arrayBuffer overrides as above; the application
 // carries no test hook. Each block starts from a fresh committed session so the assertions name
 // one ordering each.
 await newProject('Open cancel base','EV','zonal');
 await page.locator('#ecuName').fill('History ECU');await page.locator('#add').click();
 assert.match(await page.locator('#ecus').textContent(),/History ECU/);
 await page.locator('#asset').setInputFiles({name:'cancel-open-asset.glb',mimeType:'model/gltf-binary',buffer:assetBuffer});
 await page.waitForFunction(()=>document.querySelector('#assetStatus').textContent.includes('Fictional OEM'),{},{timeout:30000});
 const cancelledOpenAsset=await page.locator('#assetStatus').textContent(),cancelledOpenRenderer=await page.locator('#renderer').textContent();
 assert.match(cancelledOpenRenderer,/Fictional OEM demonstrator shell/);
 await page.locator('#run').click();await page.waitForFunction(()=>document.querySelector('#run').textContent==='Pause');
 await page.locator('#record').click();
 await page.waitForFunction(()=>{const m=/Capture: active · (\d+) frames retained/.exec(document.querySelector('#captureStatus').textContent);return m&&Number(m[1])>=5},{},{timeout:15000});
 const cancelledOpenBytes=await exportBytes(),cancelledOpenConfig=cancelledOpenBytes.toString('utf8'),beforeCancelCapture=await capture(),dialogsBeforeCancel=dialogs.length;
 await clearMessage();dialogAction='dismiss';
 await page.locator('#load').setInputFiles({name:'cancel-open.json',mimeType:'application/json',buffer:Buffer.from(plainText)});
 await waitMessage('cancelled');dialogAction='accept';
 assert.equal(dialogs.length,dialogsBeforeCancel+1,'A cancelled valid Open must ask once and replace nothing');
 const cancelDialogs=dialogs.length-dialogsBeforeCancel;
 assert.equal(await page.locator('#run').textContent(),'Pause','A cancelled valid Open must preserve the running simulation');
 await page.waitForTimeout(400);
 const afterCancelCapture=await capture();
 assert.equal(afterCancelCapture.active,true,'A cancelled valid Open must keep capture active');
 assert.ok(afterCancelCapture.retained>beforeCancelCapture.retained,'A cancelled valid Open must keep capture growing');
 assert.equal(afterCancelCapture.dropped,0,'A cancelled valid Open must drop no retained frame');
 assert.equal(await page.locator('#assetStatus').textContent(),cancelledOpenAsset,'A cancelled valid Open must preserve the installed asset label');
 assert.match(await page.locator('#renderer').textContent(),/Fictional OEM demonstrator shell/,'A cancelled valid Open must preserve imported geometry');
 assert.equal(await page.locator('#applyAnchors').isDisabled(),false,'A cancelled valid Open must preserve the installed anchors');
 assert.equal((await exportBytes()).toString('utf8'),cancelledOpenConfig,'A cancelled valid Open must preserve the exact configuration bytes');
 await page.locator('#undo').click();
 assert.doesNotMatch(await page.locator('#ecus').textContent(),/History ECU/,'A cancelled valid Open must preserve undo history');
 await page.locator('#redo').click();
 assert.equal((await exportBytes()).toString('utf8'),cancelledOpenConfig,'Undo and redo must return to the preserved configuration');
 await page.locator('#record').click();await page.waitForFunction(()=>document.querySelector('#record').textContent==='Start capture');
 await page.locator('#run').click();await page.waitForFunction(()=>document.querySelector('#run').textContent==='Run');
 await newProject('Open order A','EV','zonal');const openOrderA=await exportBytes();
 await newProject('Open order B','Hybrid','domain');const openOrderB=await exportBytes();
 await newProject('Open order base','EV','zonal');
 const dialogsBeforeOrder=dialogs.length;
 await clearMessage();
 await page.locator('#load').setInputFiles({name:'slow-open-a.json',mimeType:'application/json',buffer:openOrderA});
 await page.locator('#load').setInputFiles({name:'open-b.json',mimeType:'application/json',buffer:openOrderB});
 await waitMessage('"Open order B" opened');
 await waitRead('text','slow-open-a.json');
 assert.equal(JSON.parse((await exportBytes()).toString('utf8')).name,'Open order B','The later Open must remain installed');
 assert.equal(await page.locator('#kind').inputValue(),'Hybrid');assert.equal(await page.locator('#architecture').inputValue(),'domain');
 assert.doesNotMatch(await page.locator('#message').textContent(),/Open order A/,'The superseded Open must not report success');
 assert.equal(dialogs.length,dialogsBeforeOrder+1,'The superseded Open must not ask to replace the active project');
 const orderDialogs=dialogs.length-dialogsBeforeOrder;
 await newProject('Template pending base','EV','zonal');
 await page.locator('#asset').setInputFiles({name:'template-asset.glb',mimeType:'model/gltf-binary',buffer:assetBuffer});
 await page.waitForFunction(()=>document.querySelector('#assetStatus').textContent.includes('Fictional OEM'),{},{timeout:30000});
 const templateAssetLabel=await page.locator('#assetStatus').textContent(),beforeTemplate=await exportBytes(),dialogsBeforeTemplate=dialogs.length;
 await clearMessage();
 await page.locator('#load').setInputFiles({name:'pending-open-template.json',mimeType:'application/json',buffer:openOrderB});
 await page.locator('#kind').selectOption('ICE');await page.locator('#architecture').selectOption('domain');await page.locator('#template').click();
 assert.match(await page.locator('#inspector').textContent(),/domain controller 1/,'The template must apply while an Open is pending');
 const afterTemplate=await exportBytes();
 assert.notEqual(afterTemplate.toString('utf8'),beforeTemplate.toString('utf8'),'The template must be a real configuration edit');
 await waitRead('text','pending-open-template.json');
 assert.doesNotMatch(await page.locator('#message').textContent(),/opened/,'A pending Open superseded by a template edit must not replace the project');
 assert.equal(JSON.parse((await exportBytes()).toString('utf8')).name,'ICE virtual reference','The template edit must survive the dropped Open');
 assert.equal(await page.locator('#assetStatus').textContent(),templateAssetLabel,'A superseded pending Open must preserve the installed asset label');
 assert.match(await page.locator('#renderer').textContent(),/Fictional OEM demonstrator shell/,'A superseded pending Open must preserve imported geometry');
 assert.equal(dialogs.length,dialogsBeforeTemplate,'A superseded pending Open must not ask to replace the project');
 const templateDialogs=dialogs.length-dialogsBeforeTemplate;
 await page.locator('#undo').click();
 assert.equal((await exportBytes()).toString('utf8'),beforeTemplate.toString('utf8'),'The template must undo as its own edit');
 assert.equal(await page.locator('#assetStatus').textContent(),templateAssetLabel,'Undoing the template must keep the session asset');
 await page.locator('#redo').click();
 assert.equal((await exportBytes()).toString('utf8'),afterTemplate.toString('utf8'),'The template must redo as its own edit');
 await newProject('Asset supersede base','EV','zonal');
 await clearMessage();
 await page.locator('#asset').setInputFiles({name:'late-valid.glb',mimeType:'model/gltf-binary',buffer:assetBuffer});
 await page.locator('#asset').setInputFiles({name:'invalid.glb',mimeType:'model/gltf-binary',buffer:Buffer.from('not a glb asset')});
 await waitMessage('Asset rejected');
 await waitRead('buffer','late-valid.glb');
 const sameInputStatus=await page.locator('#assetStatus').textContent();
 assert.equal(sameInputStatus,'Procedural model','A superseded asset read of the same input must not publish its label');
 assert.doesNotMatch(await page.locator('#renderer').textContent(),/Fictional OEM demonstrator shell/,'A superseded asset read of the same input must not install geometry');
 assert.equal(await page.locator('#applyAnchors').isDisabled(),true,'A superseded asset read of the same input must not enable the anchors');
 await newProject('Asset parse failure base','EV','zonal');
 await page.locator('#asset').setInputFiles({name:'installed.glb',mimeType:'model/gltf-binary',buffer:assetBuffer});
 await page.waitForFunction(()=>document.querySelector('#assetStatus').textContent.includes('Fictional OEM'),{},{timeout:30000});
 const installedLabel=await page.locator('#assetStatus').textContent(),installedProject=await exportBytes();
 await clearMessage();
 await page.locator('#asset').setInputFiles({name:'broken.glb',mimeType:'model/gltf-binary',buffer:Buffer.from('glTF not actually a container')});
 await waitMessage('Asset rejected');
 assert.equal(await page.locator('#assetStatus').textContent(),installedLabel,'A failed parse must keep the installed asset label');
 assert.match(await page.locator('#renderer').textContent(),/Fictional OEM demonstrator shell/,'A failed parse must keep the installed geometry');
 assert.match(await page.locator('#renderer').textContent(),/4 wheels/,'A failed parse must keep the installed wheel identity');
 assert.equal(await page.locator('#applyAnchors').isDisabled(),false,'A failed parse must keep the installed anchors');
 assert.equal((await exportBytes()).toString('utf8'),installedProject.toString('utf8'),'A failed parse must not mutate the active project');
 await page.locator('#applyAnchors').click();
 assert.match(await page.locator('#message').textContent(),/component anchors applied/,'The retained anchors must still apply after a failed parse');
 await page.locator('#undo').click();
 assert.equal((await exportBytes()).toString('utf8'),installedProject.toString('utf8'),'Anchor application must remain one undoable edit');
 // Task 48: the end state of the new lifecycle coverage is captured like every earlier screenshot,
 // so it carries a hash, and every delayed read is snapshotted as finished before the run may make
 // any claim. The prototypes are restored only after that snapshot.
 await page.locator('#view').selectOption('solid');await page.locator('#camera').selectOption('engineering');await page.waitForTimeout(300);
 const readLatches=await page.evaluate(()=>window.__readState());
 const lifecycleScreenshot={...await shot('task43-lifecycle-asset.png'),view:'solid / engineering',asset:await page.locator('#assetStatus').textContent(),renderer:await page.locator('#renderer').textContent(),anchorsApplyEnabled:!(await page.locator('#applyAnchors').isDisabled())};
 await page.evaluate(()=>{File.prototype.text=window.__raceText;File.prototype.arrayBuffer=window.__raceBuffer});
 const targeted={asset:{status:currentAsset,renderer:assetRenderer,anchorsEnabled:true},assetCancel:'current-session asset read installed after cancelled New',vendorRead:'dropped by successful replacement',recordingRead:'dropped by successful replacement',cancelNew:'current-session vendor read retained',rejectedOpen:'current-session vendor read retained',pendingOpen:'import begun during pending Open dropped',capture:{before:captureBefore.text,afterNegatives:captureAfterNegatives.text,grown:captureGrown.text,cancelling:captureCancelling.text,afterCancel:captureAfterCancel.text},overrides:'restored'};
 writeFileSync(evidence+'/task15-races.json',JSON.stringify(targeted,null,2));
 const lifecycle={
  openCancel:{asset:cancelledOpenAsset,renderer:cancelledOpenRenderer,configBytes:cancelledOpenBytes.length,configSha256:sha256(cancelledOpenBytes),capture:{before:beforeCancelCapture.text,after:afterCancelCapture.text},simulation:'running',history:'undo and redo preserved',dialogs:cancelDialogs},
  openOrder:{installed:'Open order B',supersededRead:'Open order A dropped',dialogs:orderDialogs},
  templateSupersede:{asset:templateAssetLabel,edit:'ICE virtual reference',pendingOpen:'dropped',undoable:'undo and redo as its own edit',dialogs:templateDialogs},
  sameInputAsset:{status:sameInputStatus,olderRead:'dropped',newerRead:'rejected'},
  assetParseFailure:{label:installedLabel,anchors:'retained and applied',project:'unchanged',capture:lifecycleScreenshot}
 };
 console.log('Targeted lifecycle race assertions passed: asset status stable, stale vendor/recording/asset reads dropped, cancelled/rejected replacements kept current reads, capture active with '+captureAfterCancel.retained+' retained frames');
 const diagnostics=await page.locator('#renderer').textContent();
 const diagnosticsRecord={renderer:diagnostics,backend,asset:await page.locator('#assetStatus').textContent(),assetRenderer:assetTag,capture:await page.locator('#captureStatus').textContent(),pageErrors:errors,externalRequests:external};
 writeFileSync(evidence+'/diagnostics.json',JSON.stringify(diagnosticsRecord,null,2));
 // Actual bytes read back from browser downloads, not reconstructed text.
 const exportedAfterLifecycle=await exportBytes();
 writeFileSync(retained+'/exported-project.json',exportedAfterLifecycle);
 writeFileSync(retained+'/open-cancel-preserved.json',cancelledOpenBytes);
 writeFileSync(retained+'/diagnostics.json',JSON.stringify(diagnosticsRecord,null,2));
 writeFileSync(retained+'/lifecycle.json',JSON.stringify(lifecycle,null,2));
 writeFileSync(retained+'/targeted.json',JSON.stringify(targeted,null,2));
 /* Task 48 verification order. Nothing below upgrades the manifest: run.json stays incomplete until
    every assertion, every served/disk source digest and every retained screenshot and download
    digest has been read back from what this process actually wrote, fetched and downloaded. */
 mark('assertions');
 assert.match(diagnostics,/fps/,'Renderer diagnostics must report measured frame rate');
 assert.deepEqual(errors,[],'Browser page errors');
 assert.deepEqual(external,[],'Unexpected external runtime requests');
 mark('source-hashes');
 const sourceEnd={disk:{},served:{}};
 for(const file of SERVED){
  const served=await new Promise((resolve,reject)=>httpGet('http://127.0.0.1:8760/'+file,response=>{if(response.statusCode!==200){response.resume();return reject(Error('Served '+file+' returned '+response.statusCode))}const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>resolve(Buffer.concat(chunks)))}).on('error',reject));
  sourceEnd.served[file]=sha256(served);
  sourceEnd.disk[file]=hashFile(file);
  assert.equal(sourceEnd.served[file],sourceEnd.disk[file],'The served bytes of '+file+' must be byte-identical to the file under test');
  assert.equal(sourceEnd.disk[file],sourceStart.disk[file],file+' must not change while the run proves it');
 }
 sourceEnd.runner=hashFile('tools/browser-smoke.mjs');
 assert.equal(sourceEnd.runner,sourceStart.runner,'The runner under test must not change mid-run');
 mark('digest-checks');
 const retainedExport=readFileSync(retained+'/exported-project.json'),retainedLifecycle=JSON.parse(readFileSync(retained+'/lifecycle.json','utf8'));
 assert.equal(sha256(retainedExport),sha256(exportedAfterLifecycle),'The retained export must be exactly the downloaded bytes');
 assert.equal(JSON.parse(retainedExport.toString('utf8')).name,'Asset parse failure base','The retained export must be the active project, read back from the written file');
 assert.equal(retainedLifecycle.openCancel.configSha256,sha256(readFileSync(retained+'/open-cancel-preserved.json')),'The lifecycle record must pin the digest of the preserved configuration bytes');
 assert.deepEqual(Object.keys(screenshots).sort(),['premium-3d-presentation.png','premium-3d-procedural.png','task43-lifecycle-asset.png'],'Both earlier screenshots and the end-of-lifecycle capture must be retained');
 for(const name of Object.keys(screenshots))for(const dir of [evidence,retained]){
  const file=dir+'/'+name,bytes=readFileSync(file);
  assert.equal(sha256(bytes),screenshots[name].sha256,file+' must hold the hashed screenshot');
  assert.equal(bytes.length,screenshots[name].bytes,file+' must hold every hashed screenshot byte');
 }
 assert.equal(lifecycleScreenshot.asset,installedLabel,'The end-of-lifecycle capture must show the installed label kept after a failed parse');
 assert.match(lifecycleScreenshot.renderer,/Fictional OEM demonstrator shell/,'The end-of-lifecycle capture must show the imported geometry still installed');
 assert.equal(lifecycleScreenshot.anchorsApplyEnabled,true,'The end-of-lifecycle capture must show the retained anchors still applicable');
 for(const [key,state] of Object.entries(readLatches))assert.equal(state.settled,state.started,key+' must have settled before any success claim');
 for(const key of ['text:slow-open-a.json','text:pending-open-template.json','buffer:late-valid.glb','buffer:stale-asset.glb'])assert.ok(readLatches[key]?.settled>=1,key+' must have been read through the completion latch');
 record.outcome='success';record.stage='complete';record.terminatedBy=null;
 writeManifest({
  finishedAt:new Date().toISOString(),durationMs:Date.now()-started,backend,
  assertions:'Every runner assertion, every served/disk/start source digest and every retained screenshot and download digest passed in this process before this manifest was written.',
  sources:{start:sourceStart,end:sourceEnd},screenshots,readLatches,exports:{project:{file:'exported-project.json',bytes:retainedExport.length,sha256:sha256(retainedExport)},cancelledOpen:{file:'open-cancel-preserved.json',bytes:cancelledOpenBytes.length,sha256:sha256(cancelledOpenBytes)}},dialogs:dialogs.length,diagnostics:diagnosticsRecord,lifecycle,targeted
 });
 console.log('Run-specific retention: '+retained+'/run.json written with outcome success only after every assertion and digest check');
 console.log('Retained: premium-3d-presentation.png, premium-3d-procedural.png, task43-lifecycle-asset.png · '+lifecycleScreenshot.sha256+' · exported-project.json, open-cancel-preserved.json, diagnostics.json, lifecycle.json, targeted.json');
 console.log('Virtual Lab browser smoke passed: '+backend+' · '+diagnostics);
}catch(error){
 record.outcome='error';
 try{writeManifest({finishedAt:new Date().toISOString(),durationMs:Date.now()-started,backend:record.backend??null,error:{name:error?.name??'Error',message:error?.message??String(error),stack:error?.stack??null},pageErrors:errors,externalRequests:external,screenshots,note:'This run failed at stage '+record.stage+'; the outcome stays error so nothing can read it as a pass.'})}catch(e){}
 console.error('Virtual Lab browser smoke failed at stage '+record.stage+': '+(error?.name??'Error')+': '+(error?.message??error));
 throw error;
}finally{if(browser){try{await browser.close()}catch(e){}}}
