/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Studio UI-feature end-to-end suite. Every shipped UI surface is exercised
// end to end through its admitted contract — mounted panels over the stand-in
// DOM where the surface is a mount, pure journeys where the surface is logic:
//
//  A  the scenario editor: model mutations, panel buttons, timeline, executor injection
//  B  the bounded virtual window: table and listbox kinds, keyboard navigation,
//     ARIA semantics, scroll repaints and source validation
//  C  the W2 UX completion surfaces: declared topology, deterministic scrubbing,
//     property search, selection, asset library, units, external stimulus feed and
//     the mixed virtual/external integration session
//  D  the W3 cockpit contracts: console log, notification center, terminal, menu
//     bar, problem derivation, test explorer, manifest corpus admission and search
//  E  workspace perspectives and presentation presets
//  F  the i18n UI journey across all 13 locales, preference persistence and binding
//  G  the declared planners: ECU replacement and service allocation
//  H  application wiring: app.mjs mounts, index.html hosts and the workspace-server
//     allowlist covering the full UI module chain
//
// HONESTY: DOM stand-ins, injected clocks and fake transports only. Passing this
// suite is a synthetic end-to-end check of composition and behaviour in Node; it
// is not browser verification, physical qualification or acceptance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createRandom,createMemoryStorage,installStandInDom,byAttribute,byText,walk} from './e2e-dom.mjs';
import {ScenarioEditorModel,createScenarioEditorPanel,computeTimeline,inspectScenarioDocument,TIMELINE_SCHEMA} from '../../studio/scenario-editor.mjs';
import {runScenario} from '../../lab/scenario-simulation.mjs';
import {REFERENCE_SCENARIO_FIXTURE} from '../../studio/virtual-simulation.mjs';
import {mountVirtualWindow,virtualRange} from '../../studio/virtual-window.mjs';
import {networkTopologyFromProject,topologyValidationIssues,topologyViewLayout,
 timelineScrubPlan,deterministicScrub,TIMELINE_MAX_TICKS,TIMELINE_NOTE,
 searchProjectProperties,createSelectionModel,
 createAssetLibrary,ASSET_KINDS,ASSET_LIBRARY_KEY,ASSET_LIBRARY_NOTE,
 convertDistance,convertTemperature,DISTANCE_UNITS,TEMPERATURE_UNITS,readUnitPreferences,writeUnitPreferences,UNIT_PREFERENCE_KEY,
 deriveTooltip,normalizeExternalMessage,createExternalStimulusFeed,createMixedIntegrationSession,W2_MIXED_DEMO_CONFIG,W2_EXTERNAL_PORT} from '../../studio/w2-ux-completion.mjs';
import {createConsoleLog,createNotificationCenter,parseTerminalLine,createTerminal,createMenuBarModel,
 deriveProjectProblems,summarizeProblems,createTestExplorer,admitTestManifest,searchCorpus,CORPUS_SCHEMA} from '../../lab/w3-ux-cockpit.mjs';
import {perspectiveIds,perspectiveDescriptor,perspectiveLayout} from '../../lab/w3-ux-perspectives.mjs';
import {workspacePresetIds,workspacePreset} from '../../studio/workspace-presets.mjs';
import {languages,preferenceKey,resolveLocale,catalogIssues,createI18n,bindLocale} from '../../studio/i18n.mjs';
import {catalogs} from '../../studio/i18n-catalogs.mjs';
import {replacementTypes,planEcuReplacement} from '../../studio/ecu-replacement.mjs';
import {planServiceAllocation} from '../../studio/service-allocation.mjs';
import {Project,template,validate} from '../../lab/domain.mjs';
import {createReferenceSimulation} from '../../lab/simulation-reference.mjs';

const ROOT=fileURLToPath(new URL('../../',import.meta.url));
const read=path=>readFileSync(resolve(ROOT,path),'utf8');
const clone=x=>JSON.parse(JSON.stringify(x));
const FIXTURE=JSON.parse(REFERENCE_SCENARIO_FIXTURE);

// --- A: scenario editor journeys ---------------------------------------------------------

test('A1 the editor model mutates immutably and keeps a rejected mutation off the document',()=>{
 const model=new ScenarioEditorModel(FIXTURE);
 const before=model.document;
 assert.equal(before.id,'w2-urban-intersection');
 model.setName('Seeded editor journey');
 assert.equal(model.document.name,'Seeded editor journey');
 assert.notEqual(model.document,before,'a mutation produces a new normalized document');
 assert.equal(before.name,'W2 reference: urban intersection crossing with signal compliance','the previous document is untouched');
 model.setSeed(12345);
 assert.equal(model.document.seed,12345);
 model.setParameter('crossingDone',1);
 assert.equal(model.document.parameters.crossingDone.default,1);
 assert.throws(()=>model.setParameter('crossingDone',7),/within \[0, 1\]/);
 assert.equal(model.document.parameters.crossingDone.default,1,'the refused parameter edit did not land');
 assert.throws(()=>model.setParameter('ghost',1),/unknown parameter/);
 model.moveWaypoint('ego',1,31,1);
 assert.equal(model.document.actors.find(a=>a.id==='ego').controller.waypoints[1].x,31);
 assert.throws(()=>model.moveWaypoint('ped',0,0,0),/no trajectory waypoints/);
 assert.throws(()=>model.moveWaypoint('ego',99,0,0),/index out of range/);
 model.setSpawn('ped',29,-3.5,1.2);
 const pedSpawn=model.document.actors.find(a=>a.id==='ped').spawn;
 assert.equal(pedSpawn.x,29);
 assert.equal(pedSpawn.y,-3.5);
 assert.equal(pedSpawn.heading,1.2);
 model.setTermination({atMs:12000,allActorsStopped:true});
 assert.equal(model.document.termination.allActorsStopped,true);
 assert.throws(()=>model.setTermination({}),/at least one/);
 assert.equal(model.document.termination.allActorsStopped,true,'the refused termination edit did not land');
 const seedBefore=model.document.seed;
 assert.throws(()=>model.setSeed(-4),/uint32|must be/);
 assert.equal(model.document.seed,seedBefore);
});

test('A2 trigger, event and criterion edits cascade consistently through the model',()=>{
 const model=new ScenarioEditorModel(FIXTURE);
 const triggersBefore=model.document.triggers.length;
 model.addTrigger({id:'t-model',kind:'time',atMs:4000,once:true});
 assert.equal(model.document.triggers.length,triggersBefore+1);
 model.addEvent({id:'e-model',triggerId:'t-model',actions:[{kind:'set-parameter',name:'crossingDone',value:1}]});
 assert.ok(model.document.events.some(e=>e.id==='e-model'));
 assert.throws(()=>model.addEvent({id:'e-ghost',triggerId:'t-missing',actions:[]}),/unknown trigger/);
 model.removeTrigger('t-model');
 assert.ok(!model.document.triggers.some(t=>t.id==='t-model'));
 assert.ok(!model.document.events.some(e=>e.id==='e-model'),'removing a trigger removes the events it fired');
 const criteriaBefore=model.document.passFailCriteria.length;
 model.addCriterion({id:'c-model',metric:'final-x',actorId:'ego',operator:'<=',value:100,unit:'m'});
 assert.equal(model.document.passFailCriteria.length,criteriaBefore+1);
 model.removeCriterion('c-model');
 assert.equal(model.document.passFailCriteria.length,criteriaBefore);
 assert.throws(()=>new ScenarioEditorModel().setName('empty'),/No scenario document loaded/);
});

test('A3 the editor panel runs through an injected executor and reports honest status lines',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const changes=[];
  const calls=[];
  const panel=createScenarioEditorPanel(doc,{
   executor:document=>{calls.push(document.id);return {verdict:{status:'PASS'},terminationReason:'time-limit',events:[],violations:[],series:[]};},
   onDocumentChange:document=>changes.push(document.id),
  });
  panel.refresh(panel.model.load(FIXTURE));
  const editor=byAttribute(panel.element,'data-scenario-editor','json')[0];
  assert.ok(editor);
  const validateButton=byText(panel.element,'Validate')[0];
  const runButton=byText(panel.element,'Run (simulated)')[0];
  const status=panel.element.children.find(node=>node.tagName==='PRE');
  const timeline=panel.element.children.find(node=>node.tagName==='UL');
  assert.equal(timeline.children.length,FIXTURE.actors.length);
  validateButton.click();
  assert.equal(status.textContent,'Valid scenario w2-urban-intersection');
  runButton.click();
  assert.equal(status.textContent,'Run PASS — time-limit');
  assert.deepEqual(calls,['w2-urban-intersection'],'the injected executor received the validated document');
  assert.ok(changes.length>=2,'every refresh reports the document to the host');
  editor.value=JSON.stringify({...FIXTURE,id:'edited-by-ui',durationMs:12000});
  validateButton.click();
  assert.equal(status.textContent,'Valid scenario edited-by-ui');
  editor.value='{"schema":"zarc-studio.scenario/1","version":2}';
  validateButton.click();
  assert.match(status.textContent,/^Invalid: /);
  assert.equal(panel.model.document.id,'edited-by-ui','the refused edit left the loaded document in place');
 } finally {restore();}
});

test('A3 the panel timeline switches to executed samples when a run supplies them',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const panel=createScenarioEditorPanel(doc,{executor:document=>runScenario(document)});
  panel.refresh(panel.model.load(FIXTURE));
  const timeline=panel.element.children.find(node=>node.tagName==='UL');
  const rows=()=>[...timeline.children].map(li=>String(li.textContent));
  const authored=rows();
  assert.equal(authored.length,FIXTURE.actors.length,'one timeline row per actor before the run');
  assert.ok(authored.every(text=>/segments$/.test(text)),'before a run the rows report authored geometry');
  panel.element.children.find(node=>node.tagName==='BUTTON'&&node.textContent==='Run (simulated)').click();
  const executed=rows();
  assert.equal(executed.length,FIXTURE.actors.length,'the run keeps one row per actor');
  const ego=executed.find(text=>text.startsWith('ego '));
  assert.ok(ego,'the ego actor still has a row after the run');
  const points=/— ([0-9]+) executed points/.exec(ego);
  assert.ok(points,'the row says the samples came from the completed run, not from authored waypoints');
  assert.ok(Number(points[1])>0,'a real run of the reference scenario yields ego samples');
  assert.notDeepEqual(executed,authored,'the run result reaches the rendered timeline');
 } finally {restore();}
});

test('A4 inspectScenarioDocument and computeTimeline classify authored versus executed views',()=>{
 const inspected=inspectScenarioDocument(JSON.stringify(FIXTURE));
 assert.equal(inspected.valid,true);
 assert.equal(inspected.value.id,'w2-urban-intersection');
 assert.equal(inspectScenarioDocument('').valid,false);
 assert.match(inspectScenarioDocument('{').message,/Enter valid JSON/);
 const authored=computeTimeline(FIXTURE);
 assert.equal(authored.schema,TIMELINE_SCHEMA);
 assert.equal(authored.source,'authored');
 assert.equal(authored.classification,'AUTHORED_TIMELINE_OF_THE_SCENARIO_MODEL');
 assert.equal(authored.tracks.length,FIXTURE.actors.length);
 assert.equal(authored.verdict,null);
 assert.ok(authored.terminationMarker);
 const signalBand=authored.signalBands.find(band=>band.signalRef==='main:light1');
 assert.ok(signalBand&&signalBand.bands.length===2,'the signal schedule becomes timeline bands');
 const report=runScenario(FIXTURE);
 const executed=computeTimeline(FIXTURE,report);
 assert.equal(executed.source,'executed');
 assert.equal(executed.classification,'TIMELINE_OF_A_SIMULATED_FIXTURE_RUN');
 assert.equal(executed.verdict.status,report.verdict.status);
 for(const track of executed.tracks){
  assert.ok(Array.isArray(track.markers));
  assert.ok(track.points===null||Array.isArray(track.points));
 }
});

// --- B: bounded virtual window -----------------------------------------------------------

const ROW_HEIGHT=45; // max(44, ceil(14 * 3.2)) for the harness's 14px font

function seededRows(seed,count){
 const rnd=createRandom(seed);
 return Array.from({length:count},(_,i)=>['component-'+i,'value-'+rnd.int(0,999),(i%2===0?'enabled':'disabled')]);
}

test('B1 the table window paints bounded rows with list semantics and honest status text',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const count=120;
  const rows=seededRows(4242,count);
  const chosen=[];
  const handle=mountVirtualWindow({count,read:(start,n)=>rows.slice(start,start+n),
   renderRow:row=>{const div=doc.createElement('div');div.textContent=row.join(' | ');return div;},
   label:'Seeded component table',columns:['Component','Value','State'],onChoose:(row,index)=>chosen.push([row[0],index])});
  assert.equal(handle.root.className,'wp09-virtual-root');
  const viewport=handle.viewport;
  assert.equal(viewport.getAttribute('role'),'region');
  assert.equal(viewport.getAttribute('aria-label'),'Seeded component table');
  const header=byText(handle.root,'Component')[0];
  assert.ok(header.closest('.wp09-virtual-header'),'the column header is rendered once');
  handle.refresh(0);
  const findWindow=()=>walk(handle.root).find(node=>node.className==='wp09-virtual-window');
  assert.equal(findWindow().getAttribute('role'),'list');
  const painted=findWindow().children;
  assert.ok(painted.length>0&&painted.length<count,'only a bounded window is painted');
  for(const row of painted){
   assert.equal(row.getAttribute('role'),'listitem');
   assert.match(row.getAttribute('aria-label'),/Component: component-\d+; Value: value-\d+; State: (enabled|disabled)/);
   assert.ok(row.classList.contains('wp09-virtual-row'));
  }
 assert.ok(viewport.getAttribute('aria-describedby'),'the viewport describes itself through the help text');
 // Scrolling repaints a different bounded window.
 const firstLabelBefore=findWindow().children[0].getAttribute('aria-label');
 viewport.scrollTop=2000;
 viewport.dispatch('scroll');
 const first=handle.firstIndex;
 assert.ok(first>0,'scrolling advances the visible window');
 assert.notEqual(findWindow().children[0].getAttribute('aria-label'),firstLabelBefore,'the painted rows follow the scroll position');
 assert.ok(findWindow().children.length>=1&&findWindow().children.length<count,'the repaint stays bounded');
 // The table kind does not take listbox keyboard focus semantics.
 viewport.dispatch('keydown',{key:'ArrowDown'});
 assert.equal(handle.activeIndex,0,'a table window has no listbox cursor');
 assert.equal(chosen.length,0);
 } finally {restore();}
});

test('B2 the listbox window navigates by keyboard with full ARIA option semantics',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const count=60;
  const rows=seededRows(909,count);
  const chosen=[];
  const handle=mountVirtualWindow({count,read:(start,n)=>rows.slice(start,start+n),
   renderRow:row=>{const div=doc.createElement('div');div.textContent=row[0];return div;},
   label:'Seeded component listbox',kind:'listbox',initialIndex:3,onChoose:(row,index)=>chosen.push([row[0],index])});
  const viewport=handle.viewport;
  assert.equal(viewport.getAttribute('role'),'listbox');
  handle.refresh(3*ROW_HEIGHT);
  assert.equal(handle.activeIndex,3);
  assert.match(viewport.getAttribute('aria-activedescendant'),/wp09-window-\d+-3$/);
  const options=viewport.querySelectorAll('[role=option]');
  assert.ok(options.length>0);
  for(const option of options){
   const posinset=Number(option.getAttribute('aria-posinset'));
   assert.ok(posinset>=1&&posinset<=count);
   assert.equal(option.getAttribute('aria-setsize'),String(count));
   assert.ok(['true','false'].includes(option.getAttribute('aria-selected')));
  }
  viewport.dispatch('keydown',{key:'ArrowDown'});
  assert.equal(handle.activeIndex,4);
  viewport.dispatch('keydown',{key:'ArrowUp'});
  viewport.dispatch('keydown',{key:'ArrowUp'});
  assert.equal(handle.activeIndex,2);
  viewport.dispatch('keydown',{key:'End'});
  assert.equal(handle.activeIndex,count-1);
  viewport.dispatch('keydown',{key:'Home'});
  assert.equal(handle.activeIndex,0);
  viewport.dispatch('keydown',{key:'PageDown'});
  assert.ok(handle.activeIndex>0,'PageDown jumps a page');
  viewport.dispatch('keydown',{key:'Enter'});
  assert.equal(chosen.length,1);
  assert.equal(chosen[0][1],handle.activeIndex);
  const selected=viewport.querySelectorAll('[role=option]').filter(option=>option.getAttribute('aria-selected')==='true');
  assert.equal(selected.length,1,'exactly one option is selected after Enter');
  viewport.dispatch('keydown',{key:' '});
  assert.equal(chosen.length,2,'Space also activates the focused option');
  // Clicking an option chooses it directly.
  const firstOption=viewport.querySelectorAll('[role=option]')[0];
  firstOption.click();
  assert.equal(chosen.length,3);
 } finally {restore();}
});

test('B3 the virtual window refuses invalid sources and the range maths is bounded',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const rows=seededRows(1,10);
  const base={count:10,read:(start,n)=>rows.slice(start,start+n),renderRow:row=>doc.createElement('div'),label:'x'};
  assert.throws(()=>mountVirtualWindow({...base,count:0}),/Invalid virtual window source/);
  assert.throws(()=>mountVirtualWindow({...base,read:null}),/Invalid virtual window source/);
  assert.throws(()=>mountVirtualWindow({...base,kind:'grid'}),/Invalid virtual window source/);
  const badSource=mountVirtualWindow({...base,read:()=>rows.concat(['extra-row'])});
  assert.throws(()=>badSource.refresh(0),/returned invalid window/,'a source that does not return exactly the requested window is refused at paint');
  assert.throws(()=>virtualRange(-1,0,100,ROW_HEIGHT),/Invalid virtual window/);
  assert.throws(()=>virtualRange(10,0,100,0),/Invalid virtual window/);
  assert.throws(()=>virtualRange(10,0,100,ROW_HEIGHT,101),/Invalid virtual window/);
  assert.equal(virtualRange(10,-5,100,ROW_HEIGHT).start,0,'a negative scroll position clamps to zero instead of painting above the first row');
  const range=virtualRange(100,100000,320,ROW_HEIGHT);
  assert.ok(range.start<=range.first&&range.first<=range.last&&range.last<=range.end);
  assert.equal(range.totalHeight,4500);
  assert.ok(range.last<=100,'scrolling past the end clamps to the last row');
  const empty=virtualRange(0,0,320,ROW_HEIGHT);
  assert.deepEqual({start:empty.start,end:empty.end,totalHeight:empty.totalHeight},{start:0,end:0,totalHeight:0});
 } finally {restore();}
});

// --- C: W2 UX completion surfaces -------------------------------------------------------------------

test('C1 the declared topology journeys from project data through validation to deterministic layout',()=>{
 const snapshot=new Project(template('EV','zonal')).snapshot();
 const topology=networkTopologyFromProject(snapshot);
 assert.equal(topology.schema,'zarc-studio.network-topology/1');
 assert.equal(topology.interpretation,'virtual network topology');
 assert.equal(topology.nodes.length,snapshot.ecus.length,'every declared ECU is a topology node');
 assert.equal(topology.channels.length,snapshot.links.length,'every declared link is a channel');
 assert.equal(topology.name,snapshot.name+' declared network');
 for(const node of topology.nodes)assert.equal(node.type,'declared-enabled');
 assert.deepEqual(topologyValidationIssues(topology),[],'the star template connects every ECU through declared links');
 const layout=topologyViewLayout(topology);
 assert.equal(layout.width,760);
 assert.deepEqual(layout.rows.map(row=>row.count),[2,2],'one row per declared channel');
 assert.deepEqual(layout.nodes.map(node=>node.id),['ecu-0','ecu-1','ecu-2']);
 assert.ok(layout.nodes.every(node=>node.x>=36&&node.x<=760-36&&node.y>=36),'nodes stay inside the padded canvas');
 assert.equal(layout.links.length,2);
 assert.deepEqual(layout.orphans,[]);
 assert.deepEqual(layout.issues,[]);
 assert.equal(JSON.stringify(topologyViewLayout(topology)),JSON.stringify(layout),'the layout regenerates identically');
 // A disabled ECU stays declared, honestly labelled.
 const disabled=clone(snapshot);
 disabled.ecus[1].enabled=false;
 const disabledTopology=networkTopologyFromProject(disabled);
 assert.equal(disabledTopology.nodes.find(node=>node.id==='ecu-1').type,'declared-disabled');
 // An unconnected node surfaces as a validation issue and lands on the trailing orphan row.
 const orphan=networkTopologyFromProject({name:'orphan',ecus:[{id:'lonely',name:'Lonely',enabled:true}],links:[]});
 assert.deepEqual(topologyValidationIssues(orphan),['Node lonely is not connected to any channel']);
 const orphanLayout=topologyViewLayout(orphan);
 assert.deepEqual(orphanLayout.orphans,['lonely']);
 assert.equal(orphanLayout.rows.length,0);
 assert.equal(orphanLayout.height,72,'the orphan-only row still carries its padding');
 // Refusals.
 assert.throws(()=>networkTopologyFromProject({}),/Invalid project snapshot/,'a snapshot without ecus and links is refused');
 assert.throws(()=>topologyValidationIssues({schema:'other'}),/Invalid network topology/);
 assert.throws(()=>topologyViewLayout(topology,{width:10}),/Invalid topology width/);
 assert.throws(()=>topologyViewLayout(topology,{width:5000}),/Invalid topology width/);
});

test('C2 timeline scrub plans are bounded and deterministic scrubbing replays from logical zero',()=>{
 assert.deepEqual({...timelineScrubPlan()},{currentTicks:0,targetTicks:0,steps:0});
 assert.deepEqual({...timelineScrubPlan({currentTicks:0,targetTicks:10})},{currentTicks:0,targetTicks:10,steps:10});
 assert.throws(()=>timelineScrubPlan({targetTicks:-1}),/non-negative integers/);
 assert.throws(()=>timelineScrubPlan({currentTicks:1.5}),/non-negative integers/);
 assert.throws(()=>timelineScrubPlan({targetTicks:TIMELINE_MAX_TICKS+1}),/bounded deterministic replay window/);
 const project=new Project(template('EV','zonal'));
 const engine=createReferenceSimulation(project,{seed:7});
 assert.equal(engine.status,'ready');
 const input=()=>({});
 const scrubbed=deterministicScrub(engine,input,5);
 assert.equal(scrubbed.ticks,5);
 assert.equal(scrubbed.snapshot.clock.ticks,5);
 assert.equal(scrubbed.plan.steps,5);
 assert.equal(scrubbed.note,TIMELINE_NOTE.note,'the honesty note is the engine-owned one');
 // A scrub leaves the engine paused between steps; resuming makes it a running session.
 assert.equal(engine.status,'paused','singleStep settles the engine as paused');
 engine.resume();
 assert.throws(()=>deterministicScrub(engine,input,10),/settled \(not running\) session/);
 engine.stop();
 const scrubbedAgain=deterministicScrub(engine,input,10);
 assert.equal(scrubbedAgain.snapshot.clock.ticks,10);
 // The same seed and inputs replay identically on a fresh engine.
 const replay=createReferenceSimulation(project,{seed:7});
 const replayed=deterministicScrub(replay,input,10);
 assert.equal(JSON.stringify(replayed.snapshot),JSON.stringify(scrubbedAgain.snapshot),'deterministic replay is reproducible');
 replay.close();
 engine.close();
 assert.throws(()=>deterministicScrub(engine,input,1),/closed/);
});

test('C3 property search and the bounded selection model behave as documented',()=>{
 const snapshot=new Project(template('EV','zonal')).snapshot();
 assert.deepEqual(searchProjectProperties(snapshot,''),[]);
 const byIdentifier=searchProjectProperties(snapshot,'ecu-1');
 assert.ok(byIdentifier.length>0);
 assert.ok(byIdentifier.every(hit=>hit.ecuId==='ecu-1'&&hit.property==='Identifier'));
 const byState=searchProjectProperties(snapshot,'enabled');
 assert.equal(byState.length,snapshot.ecus.length,'every enabled ECU matches its declared state');
 const byProperty=searchProjectProperties(snapshot,'declared cpu');
 assert.ok(byProperty.length>0&&byProperty.every(hit=>hit.property==='Declared CPU budget'));
 const caseFolded=searchProjectProperties(snapshot,'ZONAL');
 assert.ok(caseFolded.length>=snapshot.ecus.length,'search is case-insensitive over declared names');
 assert.throws(()=>searchProjectProperties({},'x'),/Invalid project snapshot/);
 const selection=createSelectionModel({capacity:2});
 assert.deepEqual(selection.toggle('a'),['a']);
 assert.deepEqual(selection.toggle('b'),['a','b']);
 assert.throws(()=>selection.toggle('c'),/capacity exceeded/);
 assert.deepEqual(selection.toggle('a'),['b'],'toggling a selected identifier removes it');
 selection.only('z');
 assert.deepEqual(selection.list(),['z']);
 selection.retain(new Set(['z','y']));
 assert.deepEqual(selection.list(),['z']);
 selection.retain(['q']);
 assert.deepEqual(selection.list(),[]);
 assert.throws(()=>selection.toggle(''),/Invalid selection identifier/);
 assert.throws(()=>createSelectionModel({capacity:0}),/Invalid selection capacity/);
 selection.toggle('a');
 selection.toggle('b');
 assert.equal(selection.count(),2);
 assert.ok(selection.contains('a'));
 assert.ok(!selection.contains('c'));
 assert.deepEqual(selection.clear(),[]);
 assert.equal(selection.count(),0);
});

test('C4 the asset library persists honestly across reloads and never verifies licences',()=>{
 const storage=createMemoryStorage();
 const library=createAssetLibrary({storage});
 const chassis=library.add({kind:'reference-geometry',name:'Reference chassis',provenance:{source:'seeded',license:'CC0',sha256:'a'.repeat(64)}});
 assert.equal(chassis.id,'asset-1');
 assert.equal(chassis.licenseVerified,false,'licence verification is never asserted by the library');
 assert.equal(chassis.physicalAccuracy,'NOT ASSERTED');
 assert.equal(chassis.provenance.sha256,'a'.repeat(64));
 const track=library.add({kind:'environment',name:'Track day'});
 assert.equal(track.id,'asset-2');
 assert.equal(library.size,2);
 assert.equal(library.list({query:'cc0'}).length,1,'declared provenance is searchable');
 assert.equal(library.list({query:'track'}).length,1);
 const replaced=library.add({kind:'reference-geometry',name:'Reference chassis'});
 assert.equal(replaced.id,'asset-3','a replacement takes a fresh identity');
 assert.equal(library.size,2,'re-adding the same name and kind replaces the entry');
 assert.equal(library.entry(chassis.id),null);
 assert.deepEqual(library.list({kind:'environment'}).map(entry=>entry.name),['Track day']);
 assert.throws(()=>library.add({kind:'holon',name:'x'}),/Unknown asset kind/);
 assert.throws(()=>library.add({kind:'environment',name:''}),/Asset name must be/);
 assert.throws(()=>library.list({kind:'bogus'}),/Unknown asset kind filter/);
 assert.ok(library.remove(track.id));
 assert.equal(library.remove(track.id),false);
 assert.equal(library.size,1);
 assert.equal(JSON.parse(storage.getItem(ASSET_LIBRARY_KEY)).version,1,'the library persists under its declared key');
 const reloaded=createAssetLibrary({storage});
 assert.equal(reloaded.size,1,'the surviving entry is restored from storage');
 const fresh=reloaded.add({kind:'imported-asset',name:'Post-removal asset'});
 assert.equal(fresh.id,'asset-4','sequence restoration prevents id reuse after removals');
 assert.ok(ASSET_KINDS.includes(fresh.kind));
 const exported=JSON.parse(reloaded.exportJSON());
 assert.equal(exported.version,1);
 assert.equal(exported.note.physicalAccuracy,'NOT ASSERTED');
 assert.equal(exported.note.qualification,'no licence, safety or physical-accuracy claim');
 library.clear();
 assert.equal(library.size,0);
 assert.equal(ASSET_LIBRARY_KEY,'zarc.studio.w2-asset-library.v1');
 assert.equal(ASSET_LIBRARY_NOTE.schema,'zarc.studio.w2-asset-library/1');
 assert.deepEqual([...ASSET_KINDS],['reference-geometry','imported-asset','inspected-geometry','environment']);
 assert.throws(()=>createAssetLibrary({capacity:0}),/Invalid asset library capacity/);
});

test('C5 unit conversions are exact and preferences persist with honest fallbacks',()=>{
 assert.equal(convertDistance(1609.344,'mi'),1);
 assert.equal(convertDistance(1000,'km'),1);
 assert.equal(convertDistance(2,'m'),2);
 assert.equal(DISTANCE_UNITS.mi.metersPerUnit,1609.344);
 assert.equal(DISTANCE_UNITS.mi.symbol,'mi');
 assert.equal(convertTemperature(0,'fahrenheit'),32);
 assert.equal(convertTemperature(100,'celsius'),100);
 assert.equal(convertTemperature(0,'kelvin'),273.15);
 assert.equal(TEMPERATURE_UNITS.kelvin.symbol,'K');
 assert.throws(()=>convertDistance(1,'furlong'),/Unknown distance unit/);
 assert.throws(()=>convertDistance(NaN,'m'),/finite/);
 assert.throws(()=>convertTemperature(NaN,'m'),/finite/);
 assert.throws(()=>convertTemperature(20,'rankine'),/Unknown temperature unit/);
 const storage=createMemoryStorage();
 assert.deepEqual({...readUnitPreferences(storage)},{distance:'m',temperature:'celsius'},'the fallback is metric and honest');
 assert.equal(writeUnitPreferences(storage,{distance:'mi',temperature:'fahrenheit'}),true);
 assert.deepEqual({...readUnitPreferences(storage)},{distance:'mi',temperature:'fahrenheit'});
 storage.setItem(UNIT_PREFERENCE_KEY,'{"version":2,"distance":"mi","temperature":"fahrenheit"}');
 assert.deepEqual({...readUnitPreferences(storage)},{distance:'m',temperature:'celsius'},'an unknown version falls back');
 assert.throws(()=>writeUnitPreferences(storage,{distance:'pc',temperature:'celsius'}),/Invalid unit preferences/);
 assert.throws(()=>writeUnitPreferences(storage,{distance:'m',temperature:'rankine'}),/Invalid unit preferences/);
 assert.equal(deriveTooltip({title:'Has a title'}),null,'a title suppresses the derived tooltip');
 assert.equal(deriveTooltip({text:'Plain text'}),'Plain text');
 assert.equal(deriveTooltip({placeholder:'Type here'}),'Type here');
 assert.equal(deriveTooltip({}),null);
 const long=deriveTooltip({text:'x'.repeat(2000)});
 assert.ok(long.length<200&&long.endsWith('…'),'over-long tooltips are truncated with an ellipsis');
});

test('C6 the external stimulus feed validates strictly, bounds its queue and closes cleanly',()=>{
 let handler=null,unsubscribed=false,transportClosed=false;
 const transport={subscribe(fn){handler=fn;return ()=>{unsubscribed=true;};},close(){transportClosed=true;}};
 const knownPorts=new Set([W2_EXTERNAL_PORT,'w2-forward.cond-in']);
 const ingested=[];
 const feed=createExternalStimulusFeed({transport,knownPorts,capacity:3,onIngest:entry=>ingested.push(entry.sequence)});
 const deliver=stimuli=>handler({data:{version:1,kind:'external-stimulus',stimuli}});
 deliver({[W2_EXTERNAL_PORT]:0.5});
 handler({data:{version:2,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:0.5}}});
 deliver({'unknown.port':1});
 deliver({[W2_EXTERNAL_PORT]:1e12});
 const counts=feed.counts();
 assert.equal(counts.received,1,'only a fully admitted envelope counts as received');
 assert.equal(counts.rejected,3,'wrong version, unknown port and out-of-range values are refused');
 assert.equal(counts.pending,1);
 assert.equal(counts.closed,false);
 assert.deepEqual({...feed.takeStimuli()},{[W2_EXTERNAL_PORT]:0.5});
 assert.equal(feed.counts().pending,0);
 for(let i=0;i<6;i++)deliver({[W2_EXTERNAL_PORT]:i});
 assert.equal(feed.counts().pending,3,'the queue is bounded by its capacity');
 assert.deepEqual(ingested,[0,1,2,3,4,5,6],'every admitted message is reported in sequence');
 const drained=feed.take();
 assert.equal(drained.length,3);
 assert.equal(drained[drained.length-1].message.stimuli[W2_EXTERNAL_PORT],5,'the most recent admitted message survives');
 feed.close();
 assert.ok(unsubscribed&&transportClosed,'closing unsubscribes and closes the transport');
 deliver({[W2_EXTERNAL_PORT]:9});
 assert.equal(feed.counts().received,7,'a closed feed ignores late transport events');
 assert.equal(feed.counts().closed,true);
 assert.throws(()=>createExternalStimulusFeed({}),/supported-interface transport/);
 assert.throws(()=>normalizeExternalMessage(null),/Invalid external message/);
 assert.throws(()=>normalizeExternalMessage([1]),/Invalid external message/);
 assert.throws(()=>normalizeExternalMessage({version:1,kind:'other',stimuli:{a:1}},{knownPorts:new Set(['a'])}),/Unsupported external message envelope/);
 assert.throws(()=>normalizeExternalMessage({version:1,kind:'external-stimulus',stimuli:[]},{knownPorts:new Set(['a'])}),/stimuli must be an object/);
 assert.throws(()=>normalizeExternalMessage({version:1,kind:'external-stimulus',stimuli:{}},{knownPorts:new Set(['a'])}),/port count out of bounds/);
 assert.throws(()=>normalizeExternalMessage({version:1,kind:'external-stimulus',stimuli:{b:1}},{knownPorts:new Set(['a'])}),/Unknown external stimulus port b/);
 assert.throws(()=>normalizeExternalMessage({version:1,kind:'external-stimulus',stimuli:{a:'x'}},{knownPorts:new Set(['a'])}),/out of bounds: a/);
 const admitted=normalizeExternalMessage({version:1,kind:'external-stimulus',stimuli:{a:1,b:-2}},{knownPorts:new Set(['a','b'])});
 assert.deepEqual({...admitted.stimuli},{a:1,b:-2});
 assert.equal(admitted.version,1);
 assert.equal(admitted.kind,'external-stimulus');
});

test('C7 the mixed integration session deploys, starts, ticks and merges external quality',()=>{
 let handler=null;
 const transport={subscribe(fn){handler=fn;return ()=>{};}};
 const session=createMixedIntegrationSession({transport});
 assert.ok(session.ports().includes(W2_EXTERNAL_PORT),'the demo input port is an admitted stimulus port');
 assert.ok(session.ports().includes('w2-forward.cond-in'));
 assert.equal(W2_MIXED_DEMO_CONFIG.ecus.length,2);
 assert.equal(session.snapshot().pending,0);
 session.deploy();
 session.start();
 handler({data:{version:1,kind:'external-stimulus',stimuli:{[W2_EXTERNAL_PORT]:0.25}}});
 assert.equal(session.snapshot().pending,1,'the queued external stimulus waits for the next tick');
 session.tick({sensor:{}});
 const snap=session.snapshot();
 assert.equal(snap.pending,0,'the tick merges the queued external stimuli');
 assert.equal(snap.tick,1);
 assert.equal(snap.ecus.length,2);
 assert.equal(snap.ecus.find(ecu=>ecu.ecuId==='w2-condition').outputQuality,'external','the gained input is tagged external quality');
 assert.ok(Array.isArray(snap.measurements));
 for(const ecu of snap.ecus){assert.equal(typeof ecu.ecuId,'string');assert.ok('outputQuality' in ecu);}
 assert.throws(()=>createMixedIntegrationSession({transport:null}),/supported-interface transport/);
});

// --- D: W3 cockpit contracts -------------------------------------------------------------------------

test('D1 the console log and notification center are bounded and honest',()=>{
 const log=createConsoleLog({capacity:3});
 const first=log.append({timestampMs:0,source:'Sim.Engine',level:'info',message:'First'});
 assert.equal(first.seq,1);
 assert.equal(first.source,'sim.engine','the source is normalized to a simple identifier');
 log.append({timestampMs:1,source:'lab',level:'warn',message:'Second'});
 log.append({timestampMs:2,source:'lab',level:'error',message:'Third'});
 log.append({timestampMs:3,source:'lab',message:'Fourth'});
 assert.equal(log.length,3,'the oldest entry is evicted at capacity');
 assert.equal(log.list()[0].message,'Second');
 assert.equal(log.list({level:'warn'})[0].message,'Second');
 assert.equal(log.list({query:'fourth'})[0].message,'Fourth');
 assert.equal(log.list({query:'nope'}).length,0);
 assert.throws(()=>log.append({timestampMs:4,source:'lab',level:'trace',message:'x'}),/Unknown console level/);
 assert.throws(()=>log.append({timestampMs:4,source:'Bad Source',message:'x'}),/simple identifier/);
 assert.throws(()=>log.append({timestampMs:-1,source:'lab',message:'x'}),/timestampMs/);
 assert.throws(()=>log.append({timestampMs:0,source:'lab',message:''}),/non-empty/);
 assert.throws(()=>createConsoleLog({capacity:0}),/capacity/);
 const exported=JSON.parse(log.exportJSON());
 assert.equal(exported.version,1);
 assert.equal(exported.entries.length,3);
 assert.equal(log.clear(),3);
 assert.equal(log.length,0);
 const notes=createNotificationCenter({capacity:2});
 const alpha=notes.push({timestampMs:0,message:'Alpha'});
 const beta=notes.push({timestampMs:1,level:'warn',message:'Beta'});
 assert.equal(notes.unreadCount(),2);
 assert.equal(notes.markRead(alpha.id),true);
 assert.equal(notes.markRead(999),false);
 assert.equal(notes.unreadCount(),1);
 assert.equal(notes.list()[0].message,'Beta','the newest notification lists first');
 const gamma=notes.push({timestampMs:2,message:'Gamma'});
 assert.equal(notes.length,2,'the oldest notification is evicted at capacity');
 assert.equal(notes.markAllRead(),2,'Beta and Gamma are still unread; Alpha was evicted after being read');
 assert.equal(notes.clearRead(),2);
 assert.equal(notes.length,0);
 const delta=notes.push({timestampMs:3,message:'Delta'});
 assert.equal(notes.dismiss(delta.id),true);
 assert.equal(notes.dismiss(delta.id),false);
 assert.equal(notes.length,0);
 assert.throws(()=>notes.push({timestampMs:0,level:'critical',message:'x'}),/Unknown notification level/);
 assert.throws(()=>createNotificationCenter({capacity:0}),/capacity/);
});

test('D2 the terminal dispatches registered commands with bounded history',()=>{
 assert.deepEqual(parseTerminalLine('  Help   Me   Now   '),{command:'help',args:['Me','Now']},'the command is lowercased; arguments keep their case');
 assert.throws(()=>parseTerminalLine('   '),/Empty command/);
 assert.throws(()=>parseTerminalLine('x'.repeat(201)),/too long/);
 assert.throws(()=>parseTerminalLine(42),/must be a string/);
 const terminal=createTerminal({commands:[
  {name:'Help',help:'Show this help',run:args=>'help for '+(args[0]??'nothing')},
  {name:'Echo',run:args=>args.join(' ')},
  {name:'Fail',run:()=>{throw new Error('boom');}},
 ]});
 assert.deepEqual(terminal.commandNames(),['echo','fail','help'],'command names are lowercased and sorted');
 assert.equal(terminal.commandHelp('HELP'),'Show this help');
 const result=terminal.execute('echo hello world');
 assert.deepEqual(result,{command:'echo',args:['hello','world'],output:'hello world'});
 assert.equal(terminal.execute('help').output,'help for nothing');
 assert.throws(()=>terminal.execute('bogus'),/unknown-command:bogus/);
 assert.throws(()=>terminal.execute('fail'),/boom/);
 assert.throws(()=>terminal.execute(''),/Empty command/);
 for(let i=0;i<60;i++)terminal.execute('echo '+i);
 assert.equal(terminal.history().length,50,'history is bounded');
 assert.equal(terminal.history()[49],'echo 59');
 terminal.clearHistory();
 assert.deepEqual(terminal.history(),[]);
 assert.throws(()=>createTerminal({commands:[{name:'dup',run:()=>''},{name:'dup',run:()=>''}]}),/Duplicate terminal command/);
 assert.throws(()=>createTerminal({commands:[{name:'x'}]}),/name and run function/);
 assert.throws(()=>createTerminal({commands:'nope'}),/must be an array/);
});

test('D3 the menu bar model navigates by keyboard semantics and refuses disabled activation',()=>{
 let activated=0;
 const bar=createMenuBarModel({menus:[
  {id:'file',label:'File',items:[{id:'open',label:'Open',run:()=>{activated++;}},{id:'close',label:'Close',enabled:false}]},
  {id:'help',label:'Help',items:[{id:'about',label:'About'}]},
 ]});
 assert.deepEqual(bar.menus(),[{id:'file',label:'File',itemCount:2},{id:'help',label:'Help',itemCount:1}]);
 assert.throws(()=>bar.moveItem(1),/No open menu/);
 assert.throws(()=>bar.activate(),/No open menu/);
 bar.open(0);
 assert.equal(bar.openMenu,0);
 assert.equal(bar.openItem,0);
 bar.moveItem(1);
 assert.equal(bar.itemAt(0,1).enabled,false);
 assert.equal(bar.activate(),false,'a disabled item does not activate');
 assert.equal(bar.openMenu,0,'a refused activation leaves the menu open');
 bar.moveItem(-1);
 assert.equal(bar.activate(),true);
 assert.equal(activated,1);
 assert.equal(bar.openMenu,-1,'activation closes the menu');
 bar.nextMenu();
 assert.equal(bar.openMenu,0);
 bar.nextMenu();
 assert.equal(bar.openMenu,1);
 bar.nextMenu();
 assert.equal(bar.openMenu,0,'menu navigation wraps');
 bar.prevMenu();
 assert.equal(bar.openMenu,1);
 bar.close();
 assert.equal(bar.openMenu,-1);
 assert.equal(bar.itemAt(5,0),null);
 assert.throws(()=>bar.open(9),/menu index/);
 assert.throws(()=>createMenuBarModel({menus:[]}),/at least one menu/);
 assert.throws(()=>createMenuBarModel({menus:[{id:'x',items:[]}]}),/must not be empty/);
});

test('D4 project problems derive only from declared data',()=>{
 const snapshot=new Project(template('EV','zonal')).snapshot();
 assert.deepEqual(deriveProjectProblems(snapshot),[],'a clean star template derives no problems');
 const duplicate=clone(snapshot);
 duplicate.ecus.push({id:duplicate.ecus[0].id,name:'Duplicate',xyz:[0,0.6,0],cpu:20,cost:120,enabled:true,capabilities:['simulation']});
 assert.ok(deriveProjectProblems(duplicate).some(problem=>problem.messageKey==='problemDuplicateId'));
 const renamed=clone(snapshot);
 renamed.ecus[1].name=renamed.ecus[0].name;
 assert.ok(deriveProjectProblems(renamed).some(problem=>problem.messageKey==='problemDuplicateName'));
 const ghostLink=clone(snapshot);
 ghostLink.links=[{from:'ecu-0',to:'ghost',kind:'network'}];
 const ghostProblems=deriveProjectProblems(ghostLink);
 assert.ok(ghostProblems.some(problem=>problem.messageKey==='problemUnknownEndpoint'),'an endpoint outside the declared ECU set is an error');
 assert.ok(ghostProblems.some(problem=>problem.messageKey==='problemUnlinkedEcu'),'ECUs no link touches are warned about');
 const disabled=clone(snapshot);
 disabled.ecus[1].enabled=false;
 assert.ok(deriveProjectProblems(disabled).some(problem=>problem.messageKey==='problemDisabledLinked'));
 const services=clone(snapshot);
 services.services=[{...services.services[0],ecu:'ghost-ecu'}];
 assert.ok(deriveProjectProblems(services).some(problem=>problem.messageKey==='problemUnknownServiceEcu'));
 const unlabelled=deriveProjectProblems({ecus:[{id:'',name:'',enabled:true}],links:[]});
 assert.ok(unlabelled.some(problem=>problem.messageKey==='problemEmptyName'));
 const sorted=deriveProjectProblems(ghostLink);
 assert.equal(sorted[0].severity,'error','errors sort before warnings');
 const counts=summarizeProblems(sorted);
 assert.ok(counts.error>=1&&counts.warning>=1,'the ghost-link fixture derives at least one error and one warning');
 assert.equal(counts.error+counts.warning+counts.info,sorted.length);
 assert.throws(()=>summarizeProblems([{severity:'critical'}]),/Unknown problem severity/);
 assert.throws(()=>deriveProjectProblems({}),/Snapshot must declare ecus and links/);
});

test('D5 the test explorer records bounded runs with admitted statuses',()=>{
 const explorer=createTestExplorer({capacity:2});
 const run=explorer.recordRun({timestampMs:0,source:'node --test',scenario:'seeded-journey',status:'pass',details:[{testId:'t1',status:'pass'},{testId:'t2',status:'skipped'}]});
 assert.equal(run.seq,1);
 assert.equal(run.passed,1);
 assert.equal(run.failed,0);
 explorer.recordRun({timestampMs:1,source:'node --test',scenario:'other',status:'fail',details:[{testId:'t3',status:'fail'}]});
 explorer.recordRun({timestampMs:2,source:'node --test',scenario:'third',status:'pass',details:[]});
 assert.equal(explorer.length,2,'the oldest run is evicted at capacity');
 assert.equal(explorer.list()[0].scenario,'third','the newest run lists first');
 const exported=JSON.parse(explorer.exportJSON());
 assert.equal(exported.version,1);
 assert.equal(exported.runs.length,2);
 const summary=explorer.summary();
 assert.equal(summary.runs,2);
 assert.deepEqual({passed:summary.passed,failed:summary.failed,skipped:summary.skipped},{passed:0,failed:1,skipped:0});
 assert.throws(()=>explorer.recordRun({timestampMs:0,source:'x',scenario:'y',status:'maybe'}),/Unknown test status/);
 assert.throws(()=>explorer.recordRun({timestampMs:0,source:'x',status:'pass'}),/Scenario identity/);
 assert.throws(()=>explorer.recordRun({timestampMs:0,source:'x',scenario:'y',status:'pass',details:[{testId:'t',status:'done'}]}),/admitted status/);
 assert.equal(explorer.clear(),2);
 assert.equal(explorer.length,0);
 assert.throws(()=>createTestExplorer({capacity:0}),/capacity/);
});

test('D6 the real evidence manifest is admitted as a declared corpus and stays searchable',()=>{
 const manifest=JSON.parse(read('evidence/test-manifest.json'));
 const corpus=admitTestManifest(manifest);
 assert.equal(corpus.schema,CORPUS_SCHEMA);
 assert.equal(corpus.acceptance,'NOT RUN','a corpus is declared evidence, never a run result');
 assert.equal(corpus.suiteCount,manifest.suiteCount);
 assert.equal(corpus.testCount,manifest.testCount);
 assert.ok(corpus.suiteCount>100,'the shipped corpus is substantial');
 const files=corpus.suites.map(suite=>suite.file);
 assert.deepEqual(files,[...files].sort(),'suites are sorted by path');
 assert.ok(files.includes('tests/virtual-simulation.test.mjs'),'the shipped suites are represented');
 assert.ok(files.includes('tests/e2e/ui-features-e2e.test.mjs'),'the new E2E suite is represented after regeneration');
 assert.ok(corpus.suites.every(suite=>/^[a-f0-9]{64}$/.test(suite.sha256)&&Number.isInteger(suite.bytes)&&suite.bytes>=0));
 assert.ok(corpus.suites.some(suite=>suite.titles.length>0),'suites declare their titles');
 const all=searchCorpus(corpus,{query:''});
 assert.equal(all.matched,Math.min(50,corpus.suiteCount),'an empty query lists up to the default limit');
 assert.equal(all.acceptance,'NOT RUN');
 const scenarioHits=searchCorpus(corpus,{query:'scenario',limit:500});
 assert.ok(scenarioHits.matched>0);
 const e2eHits=searchCorpus(corpus,{query:'tests/e2e'});
 assert.ok(e2eHits.matched>0,'the e2e suites are reachable through corpus search');
 assert.ok(e2eHits.suites.every(suite=>suite.file.startsWith('tests/e2e')));
 assert.throws(()=>admitTestManifest({...manifest,schema:'other'}),/Unsupported test manifest schema/);
 assert.throws(()=>admitTestManifest({...manifest,acceptance:'PASS'}),/never a run result/);
 assert.throws(()=>admitTestManifest({...manifest,suiteCount:manifest.suiteCount+1}),/counts disagree/);
 assert.throws(()=>admitTestManifest({...manifest,suites:[manifest.suites[0],manifest.suites[0]]}),/Duplicate test manifest suite/);
 assert.throws(()=>admitTestManifest({...manifest,suites:manifest.suites.map(suite=>({...suite,sha256:'zz'}))}),/checksum/);
 assert.throws(()=>admitTestManifest({...manifest,suites:manifest.suites.map(suite=>({...suite,file:suite.file.replace('.test.mjs','.spec.mjs')}))}),/\.test\.mjs path/);
 assert.throws(()=>admitTestManifest(manifest,{maxSuites:1}),/suites must be an array/);
 assert.throws(()=>searchCorpus({},{}),/admitted manifest/);
 assert.throws(()=>searchCorpus(corpus,{limit:0}),/limit/);
});

// --- E: workspace perspectives and presentation presets ------------------------------------------------

test('E1 every workspace perspective maps onto admitted pages with honest coverage notes',()=>{
 assert.equal(perspectiveIds.length,20);
 assert.equal(new Set(perspectiveIds).size,perspectiveIds.length);
 const admittedPages=new Set(['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project','assistant']);
 for(const id of perspectiveIds){
  const descriptor=perspectiveDescriptor(id);
  assert.equal(descriptor.id,id);
  assert.ok(admittedPages.has(descriptor.page),'the page is an admitted workspace page');
  assert.ok(descriptor.tabs.length>0&&descriptor.tabs.every(tab=>admittedPages.has(tab)));
  assert.ok(descriptor.tabs.includes(descriptor.page),'the page is always one of the tabs');
  assert.ok(descriptor.secondary===null||admittedPages.has(descriptor.secondary));
  for(const key of ['explorer','inspector','monitor'])assert.equal(typeof descriptor.panels[key],'boolean');
  assert.ok(descriptor.coverage.length>20,'the coverage note is substantive');
  const layout=perspectiveLayout(id);
  assert.equal(layout.version,1);
  assert.equal(layout.page,descriptor.page);
  assert.deepEqual(layout.tabs,descriptor.tabs);
  assert.equal(layout.secondary,descriptor.secondary);
  assert.equal(layout.splitDirection,'horizontal');
  assert.equal(layout.splitRatio,50);
  assert.equal(layout.arrangement,'standard');
  assert.deepEqual({...layout.panels},{...descriptor.panels});
  assert.notEqual(layout,descriptor,'the layout is a separate frozen record');
 }
 assert.throws(()=>perspectiveDescriptor('nope'),/Unknown workspace perspective/);
 assert.throws(()=>perspectiveLayout('nope'),/Unknown workspace perspective/);
});

test('E2 workspace presets are presentation-only and refuse unknown ids',()=>{
 assert.deepEqual([...workspacePresetIds],['explorer','student','engineer','developer','oem','executive']);
 for(const id of workspacePresetIds){
  const preset=workspacePreset(id);
  assert.equal(preset.version,1);
  assert.ok(typeof preset.page==='string'&&preset.page.length>0);
  assert.ok(Array.isArray(preset.tabs)&&preset.tabs.length>0);
  assert.equal(preset.splitDirection,'horizontal');
  assert.equal(preset.splitRatio,50);
  for(const key of ['explorer','inspector','monitor'])assert.equal(typeof preset.panels[key],'boolean');
  const again=workspacePreset(id);
  assert.notEqual(preset,again,'each call returns a fresh record');
  assert.deepEqual({...preset},{...again});
 }
 assert.throws(()=>workspacePreset('nope'),/Unknown workspace preset/);
});

// --- F: the i18n UI journey -----------------------------------------------------------------------------

test('F1 the catalog is complete and consistent across all 13 locales',()=>{
 assert.equal(Object.keys(languages).length,13);
 for(const [code,label] of Object.entries(languages)){
  assert.match(code,/^[a-z]{2}(-[A-Za-z0-9]+)*$/);
  assert.ok(label.length>0);
 }
 assert.deepEqual(catalogIssues(),[],'every locale carries every key with matching placeholders');
 const englishKeys=Object.keys(catalogs.en);
 for(const code of Object.keys(languages))assert.equal(Object.keys(catalogs[code]).length,englishKeys.length,code+' carries the full key set');
 assert.ok(englishKeys.length>1000,'the catalog is substantial');
 assert.ok(catalogs.en.perspectiveApplied.includes('{name}'));
 assert.notEqual(catalogs.de.menubarLabel,catalogs.en.menubarLabel,'the catalog is genuinely translated');
});

test('F2 resolveLocale picks the first admitted locale with zh script handling',()=>{
 assert.equal(resolveLocale([]),'en');
 assert.equal(resolveLocale(['de','fr']),'de');
 assert.equal(resolveLocale(['zz-ZZ','fr']),'fr');
 assert.equal(resolveLocale(['zh']),'zh-Hans','the CLDR default script is applied');
 assert.equal(resolveLocale(['zh-Hans-CN']),'zh-Hans');
 assert.equal(resolveLocale(['zh-Hant-TW']),'zh-Hant');
 assert.equal(resolveLocale(['zh-Hant']),'zh-Hant');
 assert.equal(resolveLocale(['ko-KR']),'ko');
 assert.equal(resolveLocale(['en-US','de']),'en');
});

test('F3 i18n translates, formats, persists preferences and notifies subscribers',()=>{
 const storage=createMemoryStorage();
 storage.setItem(preferenceKey,'de');
 const i18n=createI18n({storage});
 assert.equal(i18n.preference,'de');
 assert.equal(i18n.locale,'de');
 assert.equal(i18n.direction,'ltr');
 assert.equal(i18n.t('menubarLabel'),catalogs.de.menubarLabel);
 assert.notEqual(i18n.t('menubarLabel'),catalogs.en.menubarLabel);
 assert.equal(i18n.t('no-such-key'),'[no-such-key]');
 const applied=i18n.t('perspectiveApplied',{name:'simulation'});
 assert.ok(!applied.includes('{name}')&&applied.includes('simulation'),'a supplied parameter replaces its token');
 assert.ok(i18n.t('perspectiveApplied').includes('{name}'),'a missing parameter keeps the token');
 assert.equal(typeof i18n.number(1234.5),'string');
 assert.ok(i18n.number(1234.5).includes('1'));
 assert.equal(typeof i18n.date(0),'string');
 assert.ok(i18n.unit(5,'meter').length>0);
 assert.equal(typeof i18n.plural('menubarLabel',2),'string');
 let notifications=0;
 const unsubscribe=i18n.subscribe(()=>{notifications++;});
 assert.equal(i18n.setPreference('ar'),true);
 assert.equal(i18n.locale,'ar');
 assert.equal(i18n.direction,'rtl');
 assert.equal(notifications,1);
 assert.equal(storage.getItem(preferenceKey),'ar');
 unsubscribe();
 assert.equal(i18n.setPreference('en'),true);
 assert.equal(notifications,1,'unsubscribed listeners stop receiving');
 assert.throws(()=>i18n.setPreference('klingon'),/Unsupported interface language/);
 assert.equal(storage.getItem(preferenceKey),'en','a refused preference does not persist');
 const auto=createI18n({storage});
 assert.equal(auto.preference,'en','a persisted preference is restored');
 auto.setPreference('auto');
 assert.equal(auto.preference,'auto');
 assert.equal(storage.getItem(preferenceKey),null,'auto clears the persisted preference');
 const fresh=createI18n({preferredLanguages:['ja-JP']});
 assert.equal(fresh.locale,'ja');
 const stateless=createI18n();
 assert.equal(stateless.setPreference('fr'),false,'without storage the preference is not persisted');
 assert.equal(stateless.locale,'fr');
});

test('F4 bindLocale translates, labels and directions the mounted shell',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const title=doc.createElement('h1');
  title.setAttribute('data-i18n','menubarLabel');
  const search=doc.createElement('input');
  search.setAttribute('data-i18n-placeholder','menubarLabel');
  const icon=doc.createElement('button');
  icon.setAttribute('data-i18n-aria','menubarLabel');
  doc.body.append(title,search,icon);
  const shellRoot={documentElement:doc.documentElement,querySelectorAll:selector=>doc.body.querySelectorAll(selector)};
  const i18n=createI18n({preferredLanguages:['de']});
  bindLocale(shellRoot,i18n);
  assert.equal(doc.documentElement.lang,'de');
  assert.equal(doc.documentElement.dir,'ltr');
  assert.equal(title.textContent,catalogs.de.menubarLabel);
  assert.equal(search.getAttribute('placeholder'),catalogs.de.menubarLabel);
  assert.equal(icon.getAttribute('aria-label'),catalogs.de.menubarLabel);
  i18n.setPreference('ar');
  bindLocale(shellRoot,i18n);
  assert.equal(doc.documentElement.lang,'ar');
  assert.equal(doc.documentElement.dir,'rtl','the Arabic shell is right-to-left');
  assert.equal(title.textContent,catalogs.ar.menubarLabel);
 } finally {restore();}
});

// --- G: the declared planners ---------------------------------------------------------------------------------

test('G1 declared ECU replacement validates the candidate and preserves topology',()=>{
 const configuration=new Project(template('EV','zonal')).snapshot();
 const types=replacementTypes(configuration);
 const reference=types.find(type=>type.id==='reference');
 assert.ok(reference,'the built-in reference controller is always offered');
 assert.equal(reference.name,'Reference virtual controller');
 assert.equal(reference.cpu,20);
 assert.equal(reference.cost,120);
 assert.equal(reference.source,'built-in reference');
 const plan=planEcuReplacement(configuration,'ecu-1','reference');
 validate(plan.candidate);
 assert.notEqual(JSON.stringify(plan.candidate),JSON.stringify(configuration),'the candidate differs from the configuration');
 const replaced=plan.candidate.ecus.find(ecu=>ecu.id==='ecu-1');
 assert.equal(replaced.name,'Reference virtual controller');
 assert.equal(replaced.cpu,20);
 assert.deepEqual(plan.candidate.links,configuration.links,'replacement preserves the logical topology');
 assert.deepEqual(plan.candidate.services,configuration.services,'replacement preserves the declared service allocation');
 assert.equal(plan.summary.ecu,'ecu-1');
 assert.equal(plan.summary.oldName,'zonal controller 2');
 assert.equal(plan.summary.newName,'Reference virtual controller');
 assert.equal(plan.summary.newCpu,20);
 assert.equal(plan.summary.source,'built-in reference');
 assert.deepEqual(plan.summary.services,['drive'],'the summary lists the services the ECU carries');
 assert.deepEqual(plan.summary.signals,['acceleration']);
 assert.equal(plan.summary.enabled,true,'the enabled state is never inferred or changed');
 assert.throws(()=>planEcuReplacement(configuration,'ecu-1','no-such-type'),/Unknown or no longer installed declared ECU type/);
 assert.throws(()=>planEcuReplacement(configuration,'ghost-ecu','reference'),/Unknown logical ECU/);
 assert.throws(()=>replacementTypes({}));
 assert.throws(()=>planEcuReplacement({},'ecu-1','reference'));
});

test('G2 declared service allocation moves one service with full dependency review',()=>{
 const configuration=new Project(template('EV','zonal')).snapshot();
 assert.equal(configuration.services.find(service=>service.id==='drive').ecu,'ecu-1');
 const plan=planServiceAllocation(configuration,'drive','ecu-0');
 validate(plan.candidate);
 assert.equal(plan.candidate.services.find(service=>service.id==='drive').ecu,'ecu-0');
 assert.deepEqual(plan.candidate.links,configuration.links,'allocation preserves the logical topology');
 assert.equal(plan.summary.service,'drive');
 assert.equal(plan.summary.from,'ecu-1');
 assert.equal(plan.summary.to,'ecu-0');
 assert.deepEqual(plan.summary.dependencies,[{from:'motion',to:'drive',path:'same-host'}]);
 assert.ok(Array.isArray(plan.summary.newlyAvailable));
 assert.match(plan.summary.classification,/NOT RUN/,'allocation is a declared virtual topology, never qualification');
 // Moving motion leaves its dependents on a declared path, which the review admits.
 const moved=planServiceAllocation(configuration,'motion','ecu-1');
 validate(moved.candidate);
 assert.ok(moved.summary.dependencies.some(dependency=>dependency.path==='declared-path'),'cross-ECU prerequisites are declared paths');
 // Refusals.
 assert.throws(()=>planServiceAllocation(configuration,'motion','ecu-0'),/already allocated/);
 assert.throws(()=>planServiceAllocation(configuration,'ghost','ecu-0'),/Unknown service or target ECU/);
 assert.throws(()=>planServiceAllocation(configuration,'drive','ghost-ecu'),/Unknown service or target ECU/);
 assert.throws(()=>planServiceAllocation(configuration,'drive','ecu-0',{safetyReview:{goals:[{architectureRefs:['ref-1']}]}}),/separate allocation review/);
 const disabledHost=clone(configuration);
 disabledHost.ecus[0].enabled=false;
 assert.throws(()=>planServiceAllocation(disabledHost,'energy','ecu-1'),/Service prerequisites are unavailable/);
 const unlinked=clone(configuration);
 unlinked.links=[];
 assert.throws(()=>planServiceAllocation(unlinked,'motion','ecu-1'),/Unavailable declared dependency path/);
 assert.throws(()=>planServiceAllocation({},'drive','ecu-0'));
});

// --- H: application wiring ------------------------------------------------------------------------------------

test('H1 the shipped application graph mounts and serves every UI surface under test',()=>{
 const app=read('studio/app.mjs');
 for(const needle of ["'./virtual-simulation.mjs'","'./w2-ux-completion.mjs'","'./w3-ux-cockpit.mjs'","'./virtual-window.mjs'","'./workspace-presets.mjs'","'./ecu-replacement.mjs'","'./service-allocation.mjs'","'./i18n.mjs'","'../lab/w3-ux-perspectives.mjs'"])
  assert.ok(app.includes(needle),'app.mjs wires '+needle);
 assert.match(app,/mountVirtualSimulation\(/,'app.mjs mounts the virtual simulation composition');
 const editorChain=read('studio/virtual-simulation.mjs');
 assert.ok(editorChain.includes("'./scenario-editor.mjs'"),'the composition surface carries the editor panel into the graph');
 const html=read('index.html');
 assert.ok(html.includes('id="virtualSimulationMount"'),'the page hosts the virtual simulation mount');
 const routes=read('desktop/main.mjs');
 for(const name of ['virtual-simulation','scenario-editor','scenario-document','scenario-simulation','simulation-fidelity','virtual-hardware','simulation-engine','simulation-reference','w2-ux-completion','w3-ux-cockpit','w3-ux-perspectives','virtual-window','workspace-presets','ecu-replacement','service-allocation','i18n'])
  assert.ok(routes.includes("'"+name+"'"),name+' is on the workspace-server allowlist');
});

// PRD-357. The search control used to carry its chord inside the button: the accessible name was
// the visible label followed by the hint, so a screen reader announced the shortcut as a word, the
// name changed wording per locale, and nothing told an AT which chord actually opens the dialog.
// The fix is semantics, not deletion: aria-keyshortcuts declares the chord, the <kbd> hint stays on
// screen but leaves the accessibility tree, and the shipped keydown handler is what acts on it.
test('H2 the top-bar search control exposes its shortcut as semantics, not as label text',()=>{
 const html=read('index.html');
 const open=/<button id="commands"([^>]*)>([\s\S]*?)<\/button>/.exec(html);
 assert.ok(open,'the top bar must host the #commands search control');
 const [,attrs,inner]=open;
 assert.match(attrs,/aria-keyshortcuts="Control\+K Meta\+K"/,'#commands must declare the chord through aria-keyshortcuts');
 assert.doesNotMatch(attrs,/\baria-label=/,'a static aria-label would freeze one locale wording into the page');
 assert.match(inner,/<kbd aria-hidden="true">Ctrl K<\/kbd>/,'the visual hint must survive for sighted operators');
 assert.match(inner,/<span data-i18n="search">/,'the visible label stays bound to the catalog');

 // Rebuild the declared markup and drive it through the shipped locale binding, so the computed
 // name below comes from studio/i18n.mjs rather than from a hand-written expectation.
 const {doc,restore}=installStandInDom();
 try{
  const button=doc.createElement('button');
  for(const [,name,value] of attrs.matchAll(/([a-z-]+)="([^"]*)"/g))button.setAttribute(name,value);
  const label=doc.createElement('span');
  label.setAttribute('data-i18n','search');
  label.textContent='Search actions';
  const hint=doc.createElement('kbd');
  hint.setAttribute('aria-hidden','true');
  hint.textContent='Ctrl K';
  button.append(label,hint);
  doc.body.append(button);
  const shellRoot={documentElement:doc.documentElement,querySelectorAll:selector=>doc.body.querySelectorAll(selector)};
  const i18n=createI18n({preferredLanguages:['en']});
  // Name from content, honouring the hidden-node exclusion the accessibility API applies.
  const accname=()=>button.children
   .filter(child=>child.getAttribute('aria-hidden')!=='true')
   .map(child=>child.textContent).join(' ').trim();
  bindLocale(shellRoot,i18n);
  assert.equal(label.textContent,catalogs.en.search,'the visible label is the catalog word');
  assert.equal(accname(),'Search','the accessible name is the label alone');
  assert.doesNotMatch(accname(),/Ctrl/i,'the hint must not leak into the accessible name');
  assert.equal(button.getAttribute('aria-keyshortcuts'),'Control+K Meta+K');
  // The name must not drift with locale wording, which the label-embedded chord used to guarantee.
  for(const locale of ['de','ja','ar']){
   i18n.setPreference(locale);bindLocale(shellRoot,i18n);
   assert.equal(accname(),catalogs[locale].search,locale+': the name is the catalog word, never the hint');
   assert.doesNotMatch(accname(),/Ctrl/i,locale+': the hint stayed out of the name');
  }
 } finally {restore();}

 // The declared chord is not decorative: the shipped handler intercepts the same combination and
 // routes it through the button, so aria-keyshortcuts does not advertise an inert shortcut.
 const app=read('studio/app.mjs');
 assert.ok(app.includes("(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'"),'the keydown handler acts on Control/Meta + K');
 assert.ok(app.includes("$('commands').click()"),'and opens the command dialog through the declared control');
});
