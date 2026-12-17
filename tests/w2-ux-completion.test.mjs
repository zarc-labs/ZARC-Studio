/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W2-CLOSURE interaction-quality completion: headless proof of the pure engineering
 * surfaces plus a guarded browser journey over the real shell. Every claim here is
 * simulated/software evidence only; acceptance remains NOT RUN. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createWorkspaceServer} from '../desktop/main.mjs';
import {Project} from '../lab/domain.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {
 networkTopologyFromProject,topologyValidationIssues,topologyViewLayout,
 timelineScrubPlan,deterministicScrub,TIMELINE_MAX_TICKS,TIMELINE_NOTE,
 searchProjectProperties,PROPERTY_SEARCH_FIELDS,
 createSelectionModel,
 createAssetLibrary,ASSET_KINDS,ASSET_LIBRARY_KEY,ASSET_LIBRARY_NOTE,
 DISTANCE_UNITS,TEMPERATURE_UNITS,convertDistance,convertTemperature,UNIT_PREFERENCE_KEY,readUnitPreferences,writeUnitPreferences,
 deriveTooltip,
 normalizeExternalMessage,createExternalStimulusFeed,createMixedIntegrationSession,W2_MIXED_DEMO_CONFIG,W2_EXTERNAL_PORT,EXTERNAL_INTEGRATION_NOTE,
} from '../studio/w2-ux-completion.mjs';

const fakeStorage=()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
const fakeTransport=()=>{const handlers=new Set();return {handlers,subscribe(h){handlers.add(h);return ()=>handlers.delete(h);},close(){handlers.clear();},post(data){for(const h of [...handlers])h({data});}};};
const input=()=>({throttle:0.4});

// ------------------------------------------------------------------ S28-01 topology
test('S28-01: the declared project becomes a valid admitted network topology',()=>{
 const p=new Project().snapshot();
 const topology=networkTopologyFromProject(p);
 assert.equal(topology.schema,'zarc-studio.network-topology/1');
 assert.equal(topology.nodes.length,p.ecus.length);
 assert.equal(topology.channels.length,p.links.length);
 assert.equal(topology.channels.every(c=>['declared-network-link','declared-power-link'].includes(c.protocol)),true);
 assert.deepEqual(topologyValidationIssues(topology),[]);
 const layout=topologyViewLayout(topology);
 assert.deepEqual(layout,topologyViewLayout(topology),'layout must be deterministic');
 assert.ok(layout.nodes.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)));
 assert.ok(layout.links.every(l=>Number.isFinite(l.x1)&&Number.isFinite(l.x2)));
 assert.equal(layout.issues.length,0);
});
test('S28-01: an unconnected node is reported, not silently drawn as linked',()=>{
 const topology=networkTopologyFromProject({name:'orphan-check',ecus:[{id:'e1',name:'One'},{id:'e2',name:'Two'}],links:[{from:'e1',to:'e2',kind:'network'}]});
 const withOrphan=networkTopologyFromProject({name:'orphan-check',ecus:[{id:'e1',name:'One'},{id:'e2',name:'Two'},{id:'e3',name:'Three'}],links:[{from:'e1',to:'e2',kind:'network'}]});
 assert.deepEqual(topologyValidationIssues(topology),[]);
 const issues=topologyValidationIssues(withOrphan);
 assert.equal(issues.length,1);
 assert.match(issues[0],/e3/);
 const layout=topologyViewLayout(withOrphan);
 assert.deepEqual(layout.orphans,['e3']);
 assert.deepEqual(topologyViewLayout(topology),topologyViewLayout(topology));
 assert.throws(()=>networkTopologyFromProject({}),RangeError);
 assert.throws(()=>topologyViewLayout(topology,{width:10}),RangeError);
});

// ------------------------------------------------------------------ S36-09 timeline
test('S36-09: the scrub plan is bounded and rejects non-integer or far targets',()=>{
 const plan=timelineScrubPlan({currentTicks:3,targetTicks:7});
 assert.equal(plan.steps,7);
 assert.equal(timelineScrubPlan({currentTicks:0,targetTicks:TIMELINE_MAX_TICKS}).steps,TIMELINE_MAX_TICKS);
 assert.throws(()=>timelineScrubPlan({currentTicks:0,targetTicks:-1}),RangeError);
 assert.throws(()=>timelineScrubPlan({currentTicks:0,targetTicks:1.5}),RangeError);
 assert.throws(()=>timelineScrubPlan({currentTicks:0,targetTicks:TIMELINE_MAX_TICKS+1}),RangeError);
 assert.equal(TIMELINE_NOTE.mode,'deterministic-re-execution');
});
test('S36-09: deterministic scrub reproduces direct fixed-step execution exactly',()=>{
 const make=()=>createReferenceSimulation(new Project(),{vehicleModel:'si-motion/1'});
 const direct=make();
 for(let i=0;i<5;i++)direct.singleStep(input());
 const scrubbed=make();
 const result=deterministicScrub(scrubbed,input,5);
 assert.equal(result.ticks,5);
 assert.equal(result.snapshot.clock.ticks,5);
 assert.equal(JSON.stringify(result.snapshot),JSON.stringify(direct.snapshot()),'scrubbed snapshot must equal direct execution');
 assert.equal(scrubbed.status,'paused');
 assert.match(result.note,/deterministic re-execution|not a rewind/i);
 // scrubbing back to zero resets cleanly
 const back=deterministicScrub(scrubbed,input,0);
 assert.equal(back.snapshot.clock.ticks,0);
 // a running session refuses to scrub
 const running=make();running.start();
 assert.throws(()=>deterministicScrub(running,input,3),RangeError);
 running.close();
 assert.throws(()=>deterministicScrub(running,input,3),RangeError);
});

// ------------------------------------------------------------------ S38-05 property search
test('S38-05: property search matches inspector values across every ECU',()=>{
 const p=new Project().snapshot();
 assert.deepEqual(searchProjectProperties(p,''),[]);
 assert.deepEqual(searchProjectProperties(p,'   '),[]);
 const matches=searchProjectProperties(p,'ECU');
 assert.ok(matches.length>0,'identifier/name matches expected');
 assert.ok(matches.every(m=>m.ecuId&&m.property&&m.value!==undefined));
 const cost=searchProjectProperties(p,String(p.ecus[0].cost));
 assert.ok(cost.length>0,'cost value must be searchable');
 assert.ok(cost.every(m=>PROPERTY_SEARCH_FIELDS.includes(m.property)));
 assert.deepEqual(searchProjectProperties(p,'zzz-no-such-value'),[]);
 // field names are searchable too
 assert.ok(searchProjectProperties(p,'position').every(m=>m.property.startsWith('Position')));
 assert.throws(()=>searchProjectProperties(null,'x'),RangeError);
});

// ------------------------------------------------------------------ S38-07 multi-selection
test('S38-07: the selection model is bounded, idempotent and retain-safe',()=>{
 const model=createSelectionModel({capacity:2});
 assert.equal(model.count(),0);
 assert.deepEqual(model.toggle('a'),['a']);
 assert.deepEqual(model.toggle('a'),[],'toggle removes');
 assert.deepEqual(model.toggle('b'),['b']);
 assert.deepEqual(model.toggle('c'),['b','c']);
 assert.throws(()=>model.toggle('d'),RangeError,'capacity enforced');
 assert.deepEqual(model.only('c'),['c']);
 assert.equal(model.contains('c'),true);
 assert.deepEqual(model.retain(new Set(['c','x'])),['c']);
 assert.deepEqual(model.retain(['q']),[],'retain drops unknown ids');
 assert.throws(()=>model.toggle(''),RangeError,'empty identifier refused');
 assert.throws(()=>model.toggle(5),RangeError);
 model.clear();
 assert.equal(model.count(),0);
});

// ------------------------------------------------------------------ S36-04 asset library
test('S36-04: the asset library persists, dedupes, filters and exports honestly',()=>{
 const storage=fakeStorage();
 const lib=createAssetLibrary({storage});
 const entry=lib.add({kind:'imported-asset',name:'model.glb',provenance:{file:'model.glb',sha256:'ab'.repeat(32),license:'CC0',licenseVerified:false}});
 assert.equal(entry.licenseVerified,false);
 assert.equal(entry.physicalAccuracy,'NOT ASSERTED');
 assert.equal(lib.list({query:'CC0'}).length,1,'provenance fields are searchable');
 assert.equal(lib.list({query:'abab'}).length,1,'provenance digests are searchable');
 // dedupe by name+kind
 assert.equal(lib.add({kind:'imported-asset',name:'model.glb'}).id!==entry.id,true);
 assert.equal(lib.size,1);
 lib.add({kind:'reference-geometry',name:'Reference body'});
 assert.equal(lib.size,2);
 assert.equal(lib.list({query:'model.glb'}).length,1);
 assert.equal(lib.list({kind:'reference-geometry'}).length,1);
 assert.equal(lib.list({kind:'imported-asset'}).length,1);
 // persistence across instances
 const again=createAssetLibrary({storage});
 assert.equal(again.size,2);
 assert.equal(again.list({query:'reference body'}).length,1);
 // removal and export
 assert.equal(lib.remove(lib.list({kind:'imported-asset'})[0].id),true);
 assert.equal(lib.size,1);
 const doc=JSON.parse(lib.exportJSON());
 assert.equal(doc.version,1);
 assert.equal(doc.entries.length,1);
 assert.match(doc.note.schema,/w2-asset-library/);
 lib.clear();
 assert.equal(lib.size,0);
 assert.throws(()=>lib.add({kind:'nope',name:'x'}),RangeError);
 assert.throws(()=>lib.add({kind:'imported-asset',name:''}),RangeError);
 assert.throws(()=>lib.list({kind:'bogus'}),RangeError);
 assert.ok(ASSET_KINDS.includes('environment'));
 assert.equal(ASSET_LIBRARY_NOTE.provenance.includes('unverified'),true);
});
test('S36-04: the library is bounded by capacity',()=>{
 const lib=createAssetLibrary({capacity:3});
 for(let i=0;i<10;i++)lib.add({kind:'imported-asset',name:'asset-'+i});
 assert.equal(lib.size,3);
});
test('S36-04: a reload after removal never reuses a retained asset id',()=>{
 const storage=fakeStorage();
 const lib=createAssetLibrary({storage});
 const first=lib.add({kind:'imported-asset',name:'a.glb'});
 lib.add({kind:'imported-asset',name:'b.glb'});
 lib.add({kind:'reference-geometry',name:'c'});
 assert.equal(lib.remove(first.id),true);
 // Reload from the same storage: the restored sequence must exceed the
 // greatest retained numeric suffix (entries.length would reuse freed id
 // space and collide across kinds), so ids stay unique and remove() and
 // entry() keep addressing exactly one entry.
 const reloaded=createAssetLibrary({storage});
 const added=reloaded.add({kind:'imported-asset',name:'d.glb'});
 assert.notEqual(added.id,first.id);
 const ids=reloaded.list().map(e=>e.id);
 assert.equal(new Set(ids).size,ids.length,'ids stay unique across categories after reload');
 assert.equal(reloaded.remove(added.id),true,'remove targets exactly one entry');
 assert.equal(reloaded.size,2);
 assert.equal(reloaded.entry(added.id),null);
});

// ------------------------------------------------------------------ S38-17 units
test('S38-17: distance and temperature conversions use exact declared factors',()=>{
 assert.equal(convertDistance(0,'m'),0);
 assert.equal(convertDistance(1000,'km'),1);
 assert.equal(convertDistance(1609.344,'mi'),1);
 assert.equal(convertDistance(1,'mi'),1/DISTANCE_UNITS.mi.metersPerUnit);
 assert.equal(convertDistance(2500,'m'),2500);
 assert.equal(convertTemperature(0,'fahrenheit'),32);
 assert.equal(convertTemperature(100,'fahrenheit'),212);
 assert.equal(convertTemperature(0,'kelvin'),273.15);
 assert.equal(convertTemperature(20,'celsius'),20);
 assert.throws(()=>convertDistance(1,'furlong'),RangeError);
 assert.throws(()=>convertDistance(NaN),RangeError);
 assert.throws(()=>convertTemperature(1,'rankine'),RangeError);
 assert.equal(DISTANCE_UNITS.mi.metersPerUnit,1609.344);
 assert.equal(Object.keys(TEMPERATURE_UNITS).length,3);
});
test('S38-17: unit preferences persist and fall back honestly',()=>{
 const storage=fakeStorage();
 assert.deepEqual(readUnitPreferences(storage),{distance:'m',temperature:'celsius'});
 assert.equal(writeUnitPreferences(storage,{distance:'mi',temperature:'fahrenheit'}),true);
 assert.deepEqual(readUnitPreferences(storage),{distance:'mi',temperature:'fahrenheit'});
 storage.setItem(UNIT_PREFERENCE_KEY,'not json');
 assert.deepEqual(readUnitPreferences(storage),{distance:'m',temperature:'celsius'});
 storage.setItem(UNIT_PREFERENCE_KEY,JSON.stringify({version:2,distance:'km'}));
 assert.deepEqual(readUnitPreferences(storage),{distance:'m',temperature:'celsius'});
 assert.throws(()=>writeUnitPreferences(storage,{distance:'parsecs',temperature:'celsius'}),RangeError);
});

// ------------------------------------------------------------------ S38-13 tooltips
test('S38-13: tooltip derivation respects existing titles and stays bounded',()=>{
 assert.equal(deriveTooltip({title:'real title',text:'x'}),null,'an explicit title wins');
 assert.equal(deriveTooltip({title:'  ',text:'fallback'}),'fallback');
 assert.equal(deriveTooltip({placeholder:'Placeholder text'}),'Placeholder text');
 assert.equal(deriveTooltip({ariaLabel:'Labelled control'}),'Labelled control');
 assert.equal(deriveTooltip({}),null);
 const long=deriveTooltip({text:'x'.repeat(200)});
 assert.ok(long.length<=90&&long.endsWith('…'));
});

// ------------------------------------------------------------------ S35-15 mixed integration
test('S35-15: the external message envelope is strictly validated',()=>{
 const ports=new Set([W2_EXTERNAL_PORT]);
 const ok=normalizeExternalMessage({version:1,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:2.5}},{knownPorts:ports});
 assert.equal(ok.stimuli[W2_EXTERNAL_PORT],2.5);
 assert.throws(()=>normalizeExternalMessage({version:2,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:1}},{knownPorts:ports}),RangeError);
 assert.throws(()=>normalizeExternalMessage({version:1,kind:'other',stimuli:{[W2_EXTERNAL_PORT]:1}},{knownPorts:ports}),RangeError);
 assert.throws(()=>normalizeExternalMessage({version:1,kind:'external-stimulus',stimuli:{}},{knownPorts:ports}),RangeError);
 assert.throws(()=>normalizeExternalMessage({version:1,kind:'external-stimulus',stimuli:{'unknown.port':1}},{knownPorts:ports}),RangeError);
 assert.throws(()=>normalizeExternalMessage({version:1,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:1e9}},{knownPorts:ports}),RangeError);
 assert.throws(()=>normalizeExternalMessage({version:1,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:'2.5'}},{knownPorts:ports}),RangeError);
 assert.throws(()=>normalizeExternalMessage(null,{knownPorts:ports}),RangeError);
});
test('S35-15: the feed queues validated messages and counts rejections',()=>{
 const transport=fakeTransport();
 const feed=createExternalStimulusFeed({transport,knownPorts:new Set([W2_EXTERNAL_PORT]),capacity:2});
 transport.post({version:1,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:1}});
 transport.post({version:9,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:1}});
 const counts=feed.counts();
 assert.equal(counts.received,1);
 assert.equal(counts.rejected,1);
 transport.post({version:1,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:2}});
 transport.post({version:1,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:3}});
 transport.post({version:1,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:4}});
 assert.equal(feed.counts().pending,2,'capacity bounds the queue');
 const merged=feed.takeStimuli();
 assert.equal(merged[W2_EXTERNAL_PORT],4,'latest queued value wins in the merge');
 feed.close();
 transport.post({version:1,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:5}});
 assert.equal(feed.counts().pending,0);
 assert.throws(()=>createExternalStimulusFeed({}),RangeError);
});
test('S35-15: an external stimulus reaches the virtual ECU tagged quality external',()=>{
 const transport=fakeTransport();
 const session=createMixedIntegrationSession({config:W2_MIXED_DEMO_CONFIG,transport});
 session.deploy().start();
 let snap=session.snapshot();
 assert.equal(snap.ecus.every(e=>e.deployed),true);
 assert.equal(snap.ecus.every(e=>e.lifecycle==='RUNNING'),true);
 transport.post({version:1,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:2.5}});
 assert.equal(session.feed.counts().pending,1);
 session.tick({sensor:{}});
 snap=session.snapshot();
 const condition=snap.ecus.find(e=>e.ecuId==='w2-condition');
 assert.equal(condition.outputQuality,'external');
 assert.equal(condition.output,5,'gain 2 applied to the external value');
 const forward=snap.ecus.find(e=>e.ecuId==='w2-forward');
 // the connection delivers with one tick of latency: nothing on the first tick
 assert.equal(forward.outputQuality,'unavailable');
 session.tick({sensor:{}});
 snap=session.snapshot();
 const forward2=snap.ecus.find(e=>e.ecuId==='w2-forward');
 assert.equal(forward2.outputQuality,'external','queued quality propagates honestly');
 assert.equal(forward2.output,5);
 const measurements=snap.measurements;
 assert.ok(measurements.length>0);
 assert.ok(measurements.every(m=>m.sourceKind==='simulated'),'measurement accounting stays simulated');
 assert.equal(snap.execution,'NOT RUN');
 assert.equal(snap.acceptance,'NOT RUN');
 session.feed.close();
 assert.equal(EXTERNAL_INTEGRATION_NOTE.qualification.includes('never physical or HIL qualification'),true);
});
test('S35-15: sensor stimuli stay valid-tagged and separate from external ones',()=>{
 const transport=fakeTransport();
 const session=createMixedIntegrationSession({config:W2_MIXED_DEMO_CONFIG,transport});
 session.deploy().start();
 session.tick({sensor:{[W2_EXTERNAL_PORT]:1}});
 const snap=session.snapshot();
 assert.equal(snap.ecus.find(e=>e.ecuId==='w2-condition').outputQuality,'valid');
 assert.equal(snap.ecus.find(e=>e.ecuId==='w2-condition').output,2);
 session.feed.close();
});

// ------------------------------------------------------------------ page wiring (static)
test('the shell page declares every W2 control the module binds',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length,'ids must stay unique');
 const module=readFileSync(new URL('../studio/w2-ux-completion.mjs',import.meta.url),'utf8');
 for(const m of module.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'missing element: '+m[1]);
 const desktop=readFileSync(new URL('../desktop/main.mjs',import.meta.url),'utf8');
 assert.ok(desktop.includes("'w2-ux-completion'"),'the studio module must be served by the trusted host');
 assert.ok(desktop.includes("'comm-network'")&&desktop.includes("'w3-devws-virtual-ecu'"),'lab dependencies must be served');
});

// ------------------------------------------------------------------ guarded browser journey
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
test('W2 completion surfaces work in the real shell',{timeout:120000},async t=>{
 if(browserReason){if(process.env.ZARC_REQUIRE_W2_BROWSER==='1')assert.fail(browserReason);t.skip(browserReason);return;}
 const host=await fixture();let browser;
 try{
  browser=await chromium.launch(launchOptions);
  const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  await page.goto(host.origin+'/');
  await page.locator('#nav button').first().waitFor();
  await page.waitForFunction(()=>document.querySelector('#projectTitle').textContent==='Reference EV');

  // The W2 panels are collapsed <details> like the rest of the shell; open each one
  // through its summary (the real user flow) before driving its controls. Panels that
  // live on a perspective page are reached by navigating to that page first.
  const goToPage=async id=>{
   await page.locator('#nav button[data-page-id="'+id+'"]').click();
   await page.waitForFunction(sel=>document.querySelector(sel)?.hidden===false,'#panel-'+id);
  };
  const openPanel=async id=>{
   await page.locator('#'+id+' summary').click();
   await page.waitForFunction(sel=>document.querySelector(sel)?.open===true,'#'+id);
  };

  // S38-07 multi-selection: checkboxes mirror the declared inventory; apply reaches the twin overlay.
  const ecuCount=await page.evaluate(()=>document.querySelectorAll('#w2MultiSelectList input[type=checkbox]').length);
  assert.ok(ecuCount>0,'multi-selection list populated');
  await openPanel('w2MultiSelectPanel');
  const boxes=page.locator('#w2MultiSelectList input[type=checkbox]');
  await boxes.nth(1).check();
  await page.locator('#w2MultiApply').click();
  const overlaySelected=await page.evaluate(()=>document.querySelectorAll('#multiEcu option:checked').length);
  assert.equal(overlaySelected,1,'apply must push the selection into the twin overlay');
  await page.locator('#w2MultiClear').click();
  assert.match(await page.locator('#w2MultiSelectStatus').textContent(),/No ECU selected/);

  // S38-05 property search: values are searchable and selectable.
  await openPanel('w2PropertySearchPanel');
  await page.locator('#w2PropertySearch').fill('ECU');
  const status=await page.locator('#w2PropertySearchStatus').textContent();
  assert.match(status,/match/);
  const rows=await page.locator('#w2PropertySearchRows table tbody tr').count();
  assert.ok(rows>0,'property matches rendered');

  // S28-01 topology visualization: real SVG over the declared network.
  await goToPage('architecture');
  await openPanel('w2NetworkTopologyPanel');
  await page.locator('#w2NetworkTopologyRender').click();
  const circles=await page.locator('#w2NetworkTopologyView svg circle').count();
  assert.equal(circles,ecuCount,'one node per declared ECU');
  assert.match(await page.locator('#w2NetworkTopologyStatus').textContent(),/not measured traffic/);

  // S36-09 timeline scrub: deterministic re-execution to the target logical step.
  await goToPage('simulation');
  await openPanel('w2TimelinePanel');
  await page.evaluate(()=>{const s=document.querySelector('#w2TimelineScrub');s.value='5';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.waitForFunction(()=>document.querySelector('#w2TimelineStatus').textContent.includes('logical step 5'));
  assert.match(await page.locator('#simClock').textContent(),/0\.5/);
  assert.match(await page.locator('#w2TimelineStatus').textContent(),/deterministic re-execution/);

  // S38-17 configurable units: the ambient readout converts with the selected unit.
  // The display-unit controls live in the settings dialog; open it through its button.
  await page.locator('#settings').click();
  await page.waitForFunction(()=>document.querySelector('#settingsDialog')?.open===true);
  await page.locator('#w2TemperatureUnit').selectOption('fahrenheit');
  assert.match(await page.locator('#w2AmbientReadout').textContent(),/°F/);
  assert.match(await page.locator('#w2AmbientReadout').textContent(),/68\.0/);
  await page.locator('#w2TemperatureUnit').selectOption('celsius');
  await page.locator('#settingsClose').click();
  await page.waitForFunction(()=>document.querySelector('#settingsDialog')?.open===false);

  // S38-13 tooltips: controls without an explicit title receive an honest one.
  const tooltip=await page.evaluate(()=>document.querySelector('#w2MultiApply').title);
  assert.ok(tooltip&&tooltip.length>0,'tooltip layer covers the new controls');

  // S36-04 asset library: seeded reference geometry is browsable and filterable.
  await openPanel('w2AssetLibraryPanel');
  assert.match(await page.locator('#w2AssetRows').textContent(),/Reference geometry/);
  await page.locator('#w2AssetSearch').fill('zzz-no-match');
  assert.equal(await page.locator('#w2AssetRows table tbody tr').count(),0,'filter excludes non-matching entries');
  await page.locator('#w2AssetSearch').fill('');

  // S35-15 mixed integration: a second same-origin window posts an external stimulus.
  await openPanel('w2MixedIntegrationPanel');
  await page.locator('#w2MixedConnect').click();
  assert.match(await page.locator('#w2MixedStatus').textContent(),/same-origin/);
  await page.evaluate(channel=>{
   const other=new BroadcastChannel('zarc.studio.external/'+channel);
   other.postMessage({version:1,kind:'external-stimulus',stimuli:{'w2-condition.ext-in':2.5}});
   other.close();
  },await page.locator('#w2MixedChannel').inputValue());
  await page.waitForTimeout(150);
  await page.locator('#w2MixedTick').click();
  await page.locator('#w2MixedTick').click();
  const mixedRows=await page.locator('#w2MixedRows').textContent();
  assert.match(mixedRows,/external/,'the external stimulus is tagged external');
  assert.match(mixedRows,/5/,'gain applied to the external value');
  await page.locator('#w2MixedDisconnect').click();
  assert.match(await page.locator('#w2MixedStatus').textContent(),/disconnected/);

  assert.deepEqual(errors,[],'no page errors during the W2 journey');
 }finally{
  await browser?.close();
  await host.close();
 }
});