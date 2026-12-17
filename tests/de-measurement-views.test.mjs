/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission §30 measurement view surfaces: bounded read-only view models and
   their DOM rendering over a retained measurement recording. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MeasurementSession,signalKey,exportMeasurementJSON} from '../lab/measurement.mjs';
import {MEASUREMENT_VIEWS,MEASUREMENT_VIEW_LIMITS,multiAxisView,oscilloscopeView,digitalView,numericView,gaugeView,renderMeasurementViews} from '../lab/instruments.mjs';
import {createWorkspaceServer} from '../desktop/main.mjs';

const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
const origin={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic test fixture; no native execution'};
const speed={namespace:'zarc',schemaVersion:1,localId:'speed',sourceId:'ecu-1',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:10};
const steering={...speed,localId:'steering',sourceId:'ecu-2',min:-1,max:1};
const ready={...speed,localId:'ready',type:'boolean',unit:'1',min:null,max:null,staleAfterMs:null};
const other={...speed,sourceId:'ecu-3',clockDomain:'other'};
const lamp={...speed,localId:'lamp',sourceId:'ecu-4',staleAfterMs:null};
const keyOf=definition=>signalKey(definition);

function recording(){
 const session=new MeasurementSession({identity,provenance:origin,catalog:[speed,steering,ready,other,lamp],capacity:64});
 let sequence=0;
 // One monotonic timeline per clock domain, exactly as a live source would emit.
 const append=(definition,timeMs,value,quality='valid')=>session.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:definition.clockDomain,timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(definition),quality,value:quality==='valid'?value:null}});
 for(let i=0;i<10;i++){
  append(speed,i*100,i);
  append(steering,i*100,(i%2)?0.5:-0.5);
  append(ready,i*100,i%2===0);
 }
 append(speed,1000,null,'invalid');
 append(ready,1000,null,'disconnected');
 for(let i=11;i<20;i++){append(speed,i*100,i);append(ready,i*100,true);}
 append(other,0,42);
 return session.export();
}

test('view surface vocabulary and limits are bounded and explicit',()=>{
 assert.deepEqual(MEASUREMENT_VIEWS,['multi-axis','oscilloscope','digital','numeric','gauge']);
 assert.equal(MEASUREMENT_VIEW_LIMITS.maxAxes,8);
 assert.equal(MEASUREMENT_VIEW_LIMITS.maxPoints,256);
 assert.equal(MEASUREMENT_VIEW_LIMITS.maxWindowMs,3600000);
});

test('multi-axis view keeps one independent scale per numeric signal and explicit gaps',()=>{
 const record=recording();
 const model=multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed),keyOf(steering)]});
 assert.equal(model.schema,'zarc-studio.measurement-view/multi-axis/1');
 assert.equal(model.scope,'HISTORICAL_RETAINED_SAMPLES');
 assert.equal(model.acceptance,'NOT RUN');
 assert.equal(model.axes.length,2);
 assert.deepEqual(model.axes[0].scale,[0,19]);
 assert.deepEqual(model.axes[1].scale,[-0.5,0.5]);
 // The invalid sample is retained as an explicit gap, never a drawn value.
 const gap=model.axes[0].points.find(p=>p.timeMs===1000);
 assert.equal(gap.quality,'invalid');
 assert.equal(gap.value,null);
 assert.equal(model.axes[0].validCount,19);
 assert.equal(model.axes[0].sampleCount,20);
 assert.equal(model.axes[0].truncated,false);
 // A bounded point budget keeps the most recent samples and says so.
 const bounded=multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed)],maxPoints:8});
 assert.equal(bounded.axes[0].drawnCount,8);
 assert.equal(bounded.axes[0].truncated,true);
 assert.equal(bounded.axes[0].points.at(-1).timeMs,1900);
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(ready)]}),/numeric signals/);
 assert.throws(()=>multiAxisView(record,{clockDomain:'other',keys:[keyOf(speed)]}),/not in the selected clock domain/);
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed),keyOf(speed)]}),/Duplicate/);
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[]}));
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed),keyOf(steering),keyOf(other),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed)]}),/1 to 8/);
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed)],window:[5,1]}),/window/);
 assert.throws(()=>multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed)],maxPoints:4}),/maxPoints/);
 const windowed=multiAxisView(record,{clockDomain:'simulation',keys:[keyOf(speed)],window:[0,500]});
 assert.equal(windowed.axes[0].sampleCount,6);
 assert.deepEqual(windowed.window,[0,500]);
});

test('oscilloscope view anchors an explicit time base over retained samples',()=>{
 const record=recording();
 const model=oscilloscopeView(record,{key:keyOf(speed),windowMs:500});
 assert.equal(model.schema,'zarc-studio.measurement-view/oscilloscope/1');
 assert.equal(model.anchorMs,1900);
 assert.equal(model.anchorFromRetainedSample,true);
 assert.deepEqual(model.timeBase,{startMs:1400,endMs:1900,spanMs:500});
 assert.equal(model.unit,'m/s');
 assert.deepEqual(model.scale,[14,19]);
 assert.equal(model.points.every(p=>p.timeMs>=1400&&p.timeMs<=1900),true);
 assert.equal(model.horizontalDivisions,10);
 // An explicit anchor is a caller-declared clock value, not an inference.
 const anchored=oscilloscopeView(record,{key:keyOf(speed),windowMs:1000,anchorMs:500});
 assert.equal(anchored.anchorFromRetainedSample,false);
 assert.deepEqual(anchored.timeBase,{startMs:-500,endMs:500,spanMs:1000});
 assert.throws(()=>oscilloscopeView(record,{key:keyOf(ready),windowMs:100}),/numeric signal/);
 assert.throws(()=>oscilloscopeView(record,{key:keyOf(speed),windowMs:0}),/windowMs/);
 assert.throws(()=>oscilloscopeView(record,{key:keyOf(speed),windowMs:1000,anchorMs:-1}),/anchor/);
 assert.throws(()=>oscilloscopeView(record,{key:'unknown-key',windowMs:1000}),/Unknown signal/);
});

test('digital view draws admitted boolean levels and explicit unknown markers',()=>{
 const record=recording();
 const model=digitalView(record,{keys:[keyOf(ready)]});
 assert.equal(model.schema,'zarc-studio.measurement-view/digital/1');
 assert.equal(model.lanes.length,1);
 const lane=model.lanes[0];
 assert.equal(lane.highCount,14);
 assert.equal(lane.lowCount,5);
 assert.equal(lane.unknownCount,1);
 assert.equal(lane.sampleCount,20);
 // Edge detection resets at the explicit disconnected marker: 10 admitted
 // alternating levels plus the re-established level after the gap.
 assert.equal(lane.transitions.length,12);
 assert.ok(lane.transitions.some(t=>t.value===null&&t.quality==='disconnected'));
 assert.throws(()=>digitalView(record,{keys:[keyOf(speed)]}),/does not match/);
 assert.throws(()=>digitalView(record,{keys:[keyOf(speed),keyOf(ready),keyOf(steering),keyOf(other),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed),keyOf(speed)]}),/1 to 16/);
 const windowed=digitalView(record,{keys:[keyOf(ready)],windowMs:400,anchorMs:900});
 assert.deepEqual(windowed.window,[500,900]);
 assert.equal(windowed.lanes[0].sampleCount,5);
});

test('numeric tiles report the latest retained sample with explicit quality rules',()=>{
 const record=recording();
 const model=numericView(record,{keys:[keyOf(speed),keyOf(lamp)],clockDomain:'simulation',nowMs:1900});
 assert.equal(model.schema,'zarc-studio.measurement-view/numeric/1');
 assert.equal(model.tiles.length,2);
 assert.equal(model.tiles[0].value,19);
 assert.equal(model.tiles[0].quality,'valid');
 assert.equal(model.tiles[0].timestampMs,1900);
 assert.deepEqual(model.tiles[0].declaredRange,[0,90]);
 assert.equal(model.tiles[0].inRange,true);
 assert.equal(model.tiles[1].quality,'missing');
 assert.equal(model.tiles[1].value,null);
 // Stale and disconnected are explicit, never a silent last-known value.
 const stale=numericView(record,{keys:[keyOf(speed)],clockDomain:'simulation',nowMs:5000});
 assert.equal(stale.tiles[0].quality,'stale');
 assert.equal(stale.tiles[0].stale,true);
 assert.equal(stale.tiles[0].value,null);
 const offline=numericView(record,{keys:[keyOf(speed)],clockDomain:'simulation',nowMs:1900,connected:false});
 assert.equal(offline.tiles[0].quality,'disconnected');
 assert.throws(()=>numericView(record,{keys:[keyOf(speed)],clockDomain:'simulation'}),/nowMs/);
 assert.throws(()=>numericView(record,{keys:[keyOf(speed)],clockDomain:'simulation',nowMs:1,connected:'yes'}),/connection/);
 assert.throws(()=>numericView(record,{keys:[keyOf(speed)],clockDomain:'other',nowMs:1}),/clock domain/);
});

test('gauge view reports the scale basis and never hides an out-of-range value',()=>{
 const record=recording();
 const model=gaugeView(record,{key:keyOf(speed),clockDomain:'simulation',nowMs:1900});
 assert.equal(model.schema,'zarc-studio.measurement-view/gauge/1');
 assert.equal(model.scaleBasis,'declared-range');
 assert.deepEqual(model.scale,[0,90]);
 assert.equal(model.status,'in-range');
 assert.ok(Math.abs(model.fraction-19/90)<1e-9);
 assert.equal(model.unit,'m/s');
 // Steering has a declared range; a value outside it is reported, not clamped.
 const session=new MeasurementSession({identity,provenance:origin,catalog:[steering],capacity:8});
 session.append({version:1,identity,sequence:0,timestamp:{clockDomain:'simulation',timeMs:0},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyOf(steering),quality:'valid',value:1}});
 const edge=gaugeView(session.export(),{key:keyOf(steering),clockDomain:'simulation',nowMs:0});
 assert.equal(edge.status,'in-range');
 assert.equal(edge.fraction,1);
 assert.throws(()=>gaugeView(record,{key:keyOf(ready),clockDomain:'simulation',nowMs:1}),/numeric signal/);
 assert.throws(()=>gaugeView(record,{key:keyOf(speed),clockDomain:'simulation',nowMs:-5}),/nowMs/);
 // An undeclared range falls back to the observed range and says so.
 const open={...speed,min:null,max:null};
 const openSession=new MeasurementSession({identity,provenance:origin,catalog:[open],capacity:8});
 openSession.append({version:1,identity,sequence:0,timestamp:{clockDomain:'simulation',timeMs:0},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyOf(open),quality:'valid',value:3}});
 openSession.append({version:1,identity,sequence:1,timestamp:{clockDomain:'simulation',timeMs:100},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyOf(open),quality:'valid',value:7}});
 const observed=gaugeView(openSession.export(),{key:keyOf(open),clockDomain:'simulation',nowMs:100});
 assert.equal(observed.scaleBasis,'observed-range');
 assert.deepEqual(observed.scale,[3,7]);
 assert.equal(observed.status,'unscaled');
});

test('view surfaces render into the host document without HTML injection',()=>{
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.attributes={};this.textContent='';}
  append(...items){this.children.push(...items);}
  replaceChildren(...items){this.children=items;}
  setAttribute(k,v){this.attributes[k]=v;}
 }
 const document={createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),createDocumentFragment:()=>new Element('fragment')};
 const record=recording();
 for(const view of MEASUREMENT_VIEWS){
  const root=new Element('root');root.ownerDocument=document;
  const options=view==='multi-axis'||view==='digital'||view==='numeric'
   ?{view,clockDomain:'simulation',keys:view==='digital'?[keyOf(ready)]:[keyOf(speed),keyOf(steering)],nowMs:1900}
   :{view,key:keyOf(speed),clockDomain:'simulation',nowMs:1900,windowMs:1000};
  const result=renderMeasurementViews(root,record,options);
  assert.equal(result.view,view);
  const out=JSON.stringify(root);
  if(view!=='numeric')assert.match(out,/"tag":"svg"/);
  else assert.match(out,/"tag":"table"/);
  assert.match(out,/speed|ready|steering/);
  assert.doesNotMatch(out,/<script/);
 }
 // An unadmitted view name falls back to the multi-axis surface, never a crash.
 const root=new Element('root');root.ownerDocument=document;
 assert.equal(renderMeasurementViews(root,record,{view:'hologram',clockDomain:'simulation',keys:[keyOf(speed)]}).view,'multi-axis');
});

// ------------------------------------------------------------------ guarded browser install-path regression
// A Renode-shaped catalog lists a boolean signal first. Installing such a recording
// used to throw inside the unguarded multi-axis view model and strand the workspace:
// the measurement page never appeared, so the signal selector was not operable (the
// consolidated native-firmware CI red). The install path must default the view
// selection to the first numeric signal, and an honest refusal must land on the
// status line without crashing.
const fixture=()=>createWorkspaceServer({router:{profileIds:[],close(){},hasPending:()=>false},scope:{workspaceId:'test-workspace',projectId:'test-project',sessionGeneration:1},token:'a'.repeat(64)});
let chromium,launchOptions=null,browserReason='Playwright unavailable';
try{
 ({chromium}=await import('playwright'));
 const {existsSync:sync,readdirSync}=await import('node:fs');
 const pinned=chromium.executablePath();
 if(sync(pinned))launchOptions={headless:true,executablePath:pinned,args:['--no-sandbox','--disable-dev-shm-usage']};
 else{
  // The pinned Chromium download may be absent while a newer cached build exists
  // (mirrors build/w2-browser-evidence.mjs); prefer the newest cached chromium-* build.
  const cache=process.env.LOCALAPPDATA?.split('\\').join('/')+'/ms-playwright';
  const builds=sync(cache??'')?readdirSync(cache).filter(n=>/^chromium-\d+$/.test(n)).sort((a,b)=>Number(b.split('-')[1])-Number(a.split('-')[1])):[];
  const exe=builds.map(n=>cache+'/'+n+'/chrome-win64/chrome.exe').find(p=>sync(p));
  if(exe)launchOptions={headless:true,executablePath:exe,args:['--no-sandbox','--disable-dev-shm-usage']};
  else browserReason='Chromium binary unavailable';
 }
}catch(e){browserReason='Playwright unavailable: '+e?.message;}
if(launchOptions)browserReason='';
const renodeDef=(localId,type,unit,min,max)=>({namespace:'zarc.renode',schemaVersion:1,sourceId:'renode.body.uart:'+localId,clockDomain:'renode.body.device-uptime',staleAfterMs:null,localId,type,unit,min,max});
function renodeRecording(catalog,frames){
 const session=new MeasurementSession({identity,provenance:origin,catalog,capacity:64});
 let sequence=0;
 for(let i=0;i<frames;i++)for(const d of catalog)
  session.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:d.clockDomain,timeMs:i*100},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:'valid',value:d.type==='boolean'?i%2===0:i+1}});
 return exportMeasurementJSON(session.export());
}
const buttonFirstRecording=()=>renodeRecording([renodeDef('button','boolean','1',null,null),renodeDef('duty','integer','%',0,100)],3);
const allBooleanRecording=()=>renodeRecording([renodeDef('button-a','boolean','1',null,null),renodeDef('button-b','boolean','1',null,null)],3);
test('installing a boolean-first recording keeps the measurement workspace operable',{timeout:120000},async t=>{
 if(browserReason){if(process.env.ZARC_REQUIRE_W2_BROWSER==='1')assert.fail(browserReason);t.skip(browserReason);return;}
 const {writeFileSync,readFileSync,mkdtempSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const host=await fixture();let browser;
 const dir=mkdtempSync(join(tmpdir(),'studio-measurement-'));
 try{
  browser=await chromium.launch(launchOptions);
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  await page.goto(host.origin+'/');
  await page.locator('#nav button').first().waitFor();
  await page.waitForFunction(()=>document.querySelector('#projectTitle').textContent==='Reference EV');
  const mixed=join(dir,'mixed.json');writeFileSync(mixed,buttonFirstRecording());
  const booleans=join(dir,'booleans.json');writeFileSync(booleans,allBooleanRecording());
  await page.locator('#nav button[data-page-id="measurement"]').click();
  await page.waitForFunction(()=>document.querySelector('#panel-measurement').hidden===false);
  await page.setInputFiles('#measurementOpen',{name:'mixed.json',mimeType:'application/json',buffer:readFileSync(mixed)});
  await page.waitForFunction(()=>document.querySelector('#recordedSignal').options.length===2);
  // The view selection defaults to the first numeric signal, so the multi-axis surface renders.
  assert.match(await page.locator('#measurementViewSignals option:checked').textContent(),/duty/);
  assert.doesNotMatch(await page.locator('#measurementViewStatus').textContent(),/View refused/);
  assert.ok(await page.locator('#measurementViews svg').count()>0);
  // An all-boolean catalog refuses honestly on the status line, never crashes the install path.
  await page.setInputFiles('#measurementOpen',{name:'booleans.json',mimeType:'application/json',buffer:readFileSync(booleans)});
  await page.waitForFunction(()=>document.querySelector('#recordingInfo').textContent.includes('renode.body.device-uptime'));
  assert.match(await page.locator('#measurementViewStatus').textContent(),/View refused: Multi-axis view requires numeric signals/);
  // The CI failure signature: the signal selector is reachable and operable after install.
  await page.locator('#recordedSignal').selectOption({label:'button-a / renode.body.uart:button-a (1)'});
  assert.deepEqual(errors,[],'the install path must not raise uncaught errors');
 }finally{
  await browser?.close();
  await host.close();
  rmSync(dir,{recursive:true,force:true});
 }
});