/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// UX stability and modernity suite for the virtual simulation lab surfaces.
// Three stability guarantees are pinned here:
//
//  1. Deterministic mounting. Two mounts of the same module over the same
//     stand-in document serialize byte-identically (the virtual window differs
//     only by its session serial, which this suite normalizes before comparing).
//     A UI that rebuilds differently between runs is a UX defect even when no
//     test notices.
//  2. Accessibility semantics. Every mounted surface carries the roles, labels,
//     landmarks and focus affordances its module promises — buttons typed,
//     statuses announced, listbox options positioned, help text linked.
//  3. Refusal hygiene. A refused action marks the surface REJECTED and clears
//     any stale result, so the operator is never shown an old verdict as new.
//
// Modernity is pinned against the shipped CSS: token-driven styling, focus
// visibility, reduced-motion and forced-colors media support, theme variants,
// responsive breakpoints and styled virtual-window classes. These are source
// assertions over the committed stylesheets, not rendered-page verification.
//
// The loading-state module is exercised with an injected clock so the busy
// announcement threshold is exact and deterministic.
//
// HONESTY: everything mounted here is a DOM stand-in. Passing these suites is
// a synthetic end-to-end check in Node; it is not browser verification,
// accessibility audit, physical qualification or acceptance. Product
// acceptance: NOT RUN.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {installStandInDom,createRandom,walk,byAttribute,byText,byTag,serializeTree} from './e2e-dom.mjs';
import {mountVirtualSimulation} from '../../studio/virtual-simulation.mjs';
import {mountVirtualWindow,virtualRange} from '../../studio/virtual-window.mjs';
import {classifyEmptyState,emptyStateContract,createBusyMonitor,buildEmptyState,renderEmptyState,clearEmptyState,createBusyIndicator,EMPTY_KINDS,EMPTY_PHASES,DEFAULT_ANNOUNCE_AFTER_MS} from '../../studio/w4-loading-states.mjs';
import {FAULT_CONTEXTS,dynamicsCatalog} from '../../lab/simulation-fidelity.mjs';

const ROOT=fileURLToPath(new URL('../../',import.meta.url));
const read=path=>readFileSync(resolve(ROOT,path),'utf8');

// The virtual window stamps a process-wide session serial into help ids and
// row ids. Two mounts therefore differ only by that serial; normalize it so
// the comparison pins structural stability, not the counter.
const normalizeSerial=text=>String(text).replace(/wp09-window-\d+/g,'wp09-window-N');

const COPY=Object.freeze({ready:'Rows are shown.',loading:'Loading rows…',failed:'Rows failed to load.',filtered:'All rows are filtered out.','no-data':'No rows exist yet.'});

function rowsOf(count){return Array.from({length:count},(_,index)=>['Component '+index,'value '+index]);}
function renderRow(row){const span=document.createElement('span');span.textContent=row[0];return span;}

// --- deterministic mounting ---------------------------------------------------

test('a double mount of the virtual simulation panel is byte-stable',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const a=mountVirtualSimulation(doc.createElement('div'),{ownerDocument:doc});
  const b=mountVirtualSimulation(doc.createElement('div'),{ownerDocument:doc});
  assert.equal(serializeTree(a.element),serializeTree(b.element),'two mounts of the same module serialize identically');
  assert.equal(a.surface.schema,b.surface.schema);
 }finally{restore();}
});

test('a double mount of a virtual window differs only by its session serial',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const source=rowsOf(12);
  const mk=()=>mountVirtualWindow({count:source.length,read:(start,len)=>source.slice(start,start+len),renderRow,label:'Components',kind:'table',columns:['Component','Value']});
  const table=mk();
  const tableAgain=mk();
  // Mount does not paint; refresh drives the first paint so the comparison covers rows.
  table.refresh(0);
  tableAgain.refresh(0);
  assert.equal(normalizeSerial(serializeTree(table.root)),normalizeSerial(serializeTree(tableAgain.root)),'table mounts are structurally identical');
  assert.notEqual(serializeTree(table.root),serializeTree(tableAgain.root),'the session serial is the only difference');
  const mkList=()=>mountVirtualWindow({count:source.length,read:(start,len)=>source.slice(start,start+len),renderRow,label:'Components',kind:'listbox'});
  const list=mkList();
  const listAgain=mkList();
  list.refresh(0);
  listAgain.refresh(0);
  assert.equal(normalizeSerial(serializeTree(list.root)),normalizeSerial(serializeTree(listAgain.root)),'listbox mounts are structurally identical');
  assert.ok(doc,'the stand-in document was installed');
 }finally{restore();}
});

// --- accessibility semantics ----------------------------------------------------

test('the virtual simulation surface is an accessible control shell',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const handle=mountVirtualSimulation(doc.createElement('div'),{ownerDocument:doc});
  const root=handle.element;
  // Every button is typed or provably cannot submit: the scenario editor panel
  // ships untyped buttons, which are inert because no <form> ancestor exists.
  // A future form wrapper would make this assertion fail, which is the point.
  const buttons=byTag(root,'BUTTON');
  assert.ok(buttons.length>=3,'the surface exposes its action buttons');
  for(const button of buttons){
   const typed=button.getAttribute('type')==='button'||button.type==='button';
   assert.ok(typed||button.closest('form')===null,'every button is typed=button or has no form ancestor to submit into');
  }
  // The virtual-simulation-owned action buttons are explicitly typed.
  for(const name of ['evaluate','validate-fault'])
   assert.equal(byAttribute(root,'data-vsim',name)[0].getAttribute('type'),'button',name+' button carries type=button');
  // Three polite status regions, one per section.
  const statuses=byAttribute(root,'role','status');
  assert.equal(statuses.length,3,'scenario, fidelity and fault each announce through role=status');
  for(const status of statuses)assert.match(status.getAttribute('data-vsim'),/-(status)$/);
  // Result panes are keyboard-focusable and language-tagged for screen readers.
  for(const name of ['scenario-report','fidelity-result','fault-result']){
   const pane=byAttribute(root,'data-vsim',name)[0];
   assert.ok(pane,name+' pane exists');
   assert.equal(pane.getAttribute('tabindex'),'0',name+' pane is keyboard focusable');
   assert.equal(pane.getAttribute('lang'),'en',name+' pane is language-tagged');
  }
  // The fault declaration is a raw JSON surface: no accidental spellcheck squiggles.
  const editor=byAttribute(root,'data-vsim','fault-json')[0];
  assert.equal(editor.getAttribute('spellcheck'),'false','the fault JSON editor disables spellcheck');
  // Every select and input is wrapped in a label, so assistive tech can name it.
  for(const control of [...byTag(root,'SELECT'),...byTag(root,'INPUT')])
   assert.ok(control.closest('label'),control.getAttribute('data-vsim')+' is wrapped in a label');
  // Fail-safe defaults: the confined fault context and the first published model.
  assert.equal(byAttribute(root,'data-vsim','fault-context')[0].value,FAULT_CONTEXTS[0],'the fault picker defaults to the confined context');
  assert.equal(byAttribute(root,'data-vsim','dynamics-model')[0].value,dynamicsCatalog().models[0].id,'the model picker is set explicitly, not left implicit');
  // Section headings give the three journeys navigable structure.
  const headings=byTag(root,'H3').map(node=>node.textContent);
  assert.deepEqual(headings,['SCENARIO RUN','DYNAMICS','FAULT DECLARATION']);
 }finally{restore();}
});

test('the virtual window exposes list and landmark semantics',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const source=rowsOf(30);
  const table=mountVirtualWindow({count:source.length,read:(start,len)=>source.slice(start,start+len),renderRow,label:'Components',kind:'table',columns:['Component','Value']});
  const listView=mountVirtualWindow({count:source.length,read:(start,len)=>source.slice(start,start+len),renderRow,label:'Components',kind:'listbox'});
  table.refresh(0);
  listView.refresh(0);
  // Both viewports are focusable landmarks described by the help paragraph.
  for(const handle of [table,listView]){
   assert.equal(handle.viewport.tabIndex,0,'the viewport is keyboard focusable');
   const help=byText(handle.root,handle===table?'Continuous visual preview. Scroll to browse; use the paginated native table for full headers and wrapping text.':'Use arrow keys, Home or End to browse; Enter or Space opens the focused component. Use the paginated view for full wrapping text.')[0];
   assert.ok(help,'the help paragraph renders');
   assert.equal(handle.viewport.getAttribute('aria-describedby'),help.id,'the viewport is described by the help paragraph');
   assert.ok(handle.viewport.getAttribute('aria-label'),'the viewport carries an accessible name');
  }
  assert.equal(table.viewport.getAttribute('role'),'region','a table viewport is a region');
  assert.equal(listView.viewport.getAttribute('role'),'listbox','a list viewport is a listbox');
  // The decorative header is hidden from assistive tech; data rows carry labels.
  const header=byAttribute(table.root,'aria-hidden','true')[0];
  assert.ok(header&&header.className==='wp09-virtual-header','the table header is aria-hidden');
  for(const row of byAttribute(table.root,'role','listitem'))
   assert.match(row.getAttribute('aria-label'),/^Component: Component \d+; Value: value \d+$/,'every table row carries a column-labelled aria-label');
  // Listbox rows are positioned options with exactly one selection state.
  const options=byAttribute(listView.root,'role','option');
  assert.ok(options.length>0,'listbox rows render as options');
  for(const option of options){
   assert.ok(option.id,'every option has an id');
   assert.ok(Number.isInteger(Number.parseInt(option.getAttribute('aria-posinset'),10)),'posinset is an integer');
   assert.equal(option.getAttribute('aria-setsize'),'30','setsize reflects the full source');
  }
  assert.equal(listView.viewport.getAttribute('aria-activedescendant'),options[0].id,'the initial active descendant is the first option');
 }finally{restore();}
});

// --- vocabulary discipline ------------------------------------------------------

test('a fully exercised run never reuses the estate formal vocabulary on screen',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const handle=mountVirtualSimulation(doc.createElement('div'),{ownerDocument:doc});
  // Drive all three sections through their real buttons, the way an operator would.
  byText(handle.element,'Run (simulated)')[0].click();
  byAttribute(handle.element,'data-vsim','evaluate')[0].click();
  byAttribute(handle.element,'data-vsim','validate-fault')[0].click();
  const rendered=serializeTree(handle.element);
  for(const claim of [/ACCEPTED/,/QUALIFIED/,/CERTIFIED/,/CONFORMANCE/])
   assert.doesNotMatch(rendered,claim,'the UI must not assert '+claim);
  // The honest statuses are the ones the engines own.
  assert.equal(byAttribute(handle.element,'data-vsim','scenario-status')[0].textContent,'RUN COMPLETE');
  assert.equal(byAttribute(handle.element,'data-vsim','fidelity-status')[0].textContent,'ADMITTED');
  assert.equal(byAttribute(handle.element,'data-vsim','fault-status')[0].textContent,'ADMITTED');
  const report=byAttribute(handle.element,'data-vsim','scenario-report')[0].textContent;
  assert.match(report,/NOT PHYSICAL SIMULATION/,'the run renders the engine classification verbatim');
  assert.match(report,/VERDICT: (PASS|FAIL|NOT RUN)/);
  assert.equal(handle.labels.acceptance,'NOT RUN','the surface labels itself NOT RUN');
 }finally{restore();}
});

test('a refused action marks the surface REJECTED, clears the stale result, then recovers',()=>{
 const {doc,restore}=installStandInDom();
 try{
  const handle=mountVirtualSimulation(doc.createElement('div'),{ownerDocument:doc});
  // Admit a good evaluation first so a later refusal must CLEAR it, not leave it.
  byAttribute(handle.element,'data-vsim','evaluate')[0].click();
  assert.equal(byAttribute(handle.element,'data-vsim','fidelity-status')[0].textContent,'ADMITTED');
  // Push slipAngle out of the published range and press the real button.
  const slip=byAttribute(handle.element,'data-vsim-input','slipAngle')[0];
  slip.value='0.5';
  byAttribute(handle.element,'data-vsim','evaluate')[0].click();
  assert.match(byAttribute(handle.element,'data-vsim','fidelity-status')[0].textContent,/^REJECTED: .*slipAngle/,'the refusal names the offending input');
  assert.equal(byAttribute(handle.element,'data-vsim','fidelity-result')[0].textContent,'NOT RUN','the stale admitted result is cleared');
  // Recovery: valid input re-admits through the same button.
  slip.value='0.1';
  byAttribute(handle.element,'data-vsim','evaluate')[0].click();
  assert.equal(byAttribute(handle.element,'data-vsim','fidelity-status')[0].textContent,'ADMITTED');
  const result=JSON.parse(byAttribute(handle.element,'data-vsim','fidelity-result')[0].textContent);
  assert.equal(result.fidelity,'declarative-educational','the recovered result is the honest declarative one');
  // Same journey for the fault declaration: an out-of-inventory target is refused.
  byAttribute(handle.element,'data-vsim','validate-fault')[0].click();
  const faultEditor=byAttribute(handle.element,'data-vsim','fault-json')[0];
  faultEditor.value='{"schema":"zarc-studio.fault-injection/1","target":"host-bridge","kind":"stale","durationTicks":10}';
  byAttribute(handle.element,'data-vsim','validate-fault')[0].click();
  assert.match(byAttribute(handle.element,'data-vsim','fault-status')[0].textContent,/^REJECTED: /,'the refused declaration is marked REJECTED');
  assert.equal(byAttribute(handle.element,'data-vsim','fault-result')[0].textContent,'NOT RUN','the stale admitted decision is cleared');
  faultEditor.value='{"schema":"zarc-studio.fault-injection/1","target":"speed-sensor","kind":"stale","durationTicks":10}';
  byAttribute(handle.element,'data-vsim','validate-fault')[0].click();
  assert.equal(byAttribute(handle.element,'data-vsim','fault-status')[0].textContent,'ADMITTED','a valid declaration re-admits');
 }finally{restore();}
});

// --- loading states ---------------------------------------------------------------

test('empty-state classification is exhaustive and refuses invalid input',()=>{
 // Content on screen outranks every phase: never blank a populated region.
 assert.equal(classifyEmptyState({visible:3,phase:'failed'}),'ready');
 assert.equal(classifyEmptyState({visible:3,phase:'loading'}),'ready');
 assert.equal(classifyEmptyState({visible:1,phase:'ready',total:9}),'ready');
 // Empty regions follow the phase, then the filter, then the plain absence.
 assert.equal(classifyEmptyState({visible:0,phase:'loading'}),'loading');
 assert.equal(classifyEmptyState({visible:0,phase:'failed'}),'failed');
 assert.equal(classifyEmptyState({visible:0,total:9,phase:'ready'}),'filtered');
 assert.equal(classifyEmptyState({visible:0,total:null}),'no-data');
 assert.equal(classifyEmptyState({visible:0,total:0}),'no-data');
 assert.equal(classifyEmptyState(),'no-data','the default call classifies an empty ready region');
 assert.deepEqual([...EMPTY_PHASES],['ready','loading','failed']);
 assert.deepEqual([...EMPTY_KINDS],['ready','loading','failed','filtered','no-data']);
 assert.throws(()=>classifyEmptyState({phase:'sleeping'}),/EMPTY_PHASE:sleeping/);
 assert.throws(()=>classifyEmptyState({visible:-1}),/VISIBLE_NOT_INTEGER/);
 assert.throws(()=>classifyEmptyState({visible:1.5}),/VISIBLE_NOT_INTEGER/);
 assert.throws(()=>classifyEmptyState({visible:0,total:'9'}),/TOTAL_NOT_INTEGER/);
 assert.throws(()=>classifyEmptyState({visible:5,total:2}),/TOTAL_BELOW_VISIBLE/);
});

test('only a load failure is an error among the empty-state contracts',()=>{
 assert.equal(DEFAULT_ANNOUNCE_AFTER_MS,150,'the announcement threshold is the documented constant');
 for(const kind of EMPTY_KINDS){
  const contract=emptyStateContract(kind);
  assert.equal(contract.kind,kind);
  assert.equal(contract.isError,kind==='failed');
  assert.equal(contract.role,kind==='failed'?'alert':'status');
  assert.equal(contract.announce,kind!=='ready','a populated region is never announced');
  assert.equal(contract.retryable,kind==='failed');
 }
 assert.throws(()=>emptyStateContract('mystery'),/EMPTY_KIND:mystery/);
});

test('the busy monitor announces only past the threshold, on an injected clock',async()=>{
 let now=0;
 const monitor=createBusyMonitor({announceAfterMs:150,now:()=>now});
 assert.equal(monitor.depth,0);
 assert.deepEqual(monitor.snapshot(),{depth:0,elapsedMs:0,announced:false,labels:[]});
 const seen=[];
 const unsubscribe=monitor.subscribe(state=>seen.push(state));
 assert.throws(()=>monitor.subscribe('not-a-function'),/LISTENER_REQUIRED/);
 const endLoad=monitor.begin('Load');
 const endSave=monitor.begin();
 assert.equal(monitor.depth,2,'two outstanding operations');
 assert.equal(now,0,'the clock has not moved since construction');
 assert.deepEqual(monitor.snapshot().labels,['Load'],'an unlabelled operation is omitted, not null-filled');
 assert.equal(monitor.snapshot().announced,false);
 now=149;
 assert.equal(monitor.snapshot().announced,false,'149 ms is still instantaneous');
 now=150;
 const state=monitor.snapshot();
 assert.equal(state.announced,true,'the threshold crossing announces');
 assert.equal(state.elapsedMs,150,'elapsed is measured from the oldest outstanding start');
 endLoad();
 endLoad();
 assert.equal(monitor.depth,1,'ending twice is idempotent');
 endSave();
 assert.equal(monitor.depth,0);
 assert.equal(monitor.snapshot().announced,false,'an idle monitor never announces');
 unsubscribe();
 const before=seen.length;
 monitor.begin('Ignored');
 assert.equal(seen.length,before,'an unsubscribed listener hears nothing');
 assert.equal(monitor.depth,1,'the ignored operation is still tracked');
 const value=await monitor.run('Async task',async()=>{
  assert.equal(monitor.depth,2,'the run is outstanding while its task works');
  return 42;
 });
 assert.equal(value,42,'run resolves with the task result');
 assert.equal(monitor.depth,1,'the run ended itself even through its finally path');
 assert.throws(()=>createBusyMonitor({}),/CLOCK_INJECTION_REQUIRED/);
 assert.throws(()=>createBusyMonitor({now:()=>0,announceAfterMs:-1}),/ANNOUNCE_AFTER_MS_INVALID/);
 assert.throws(()=>createBusyMonitor({now:()=>0,announceAfterMs:NaN}),/ANNOUNCE_AFTER_MS_INVALID/);
});

test('empty states render with their contract roles and dismiss cleanly',()=>{
 const {doc,restore}=installStandInDom();
 try{
  assert.throws(()=>buildEmptyState({doc:null,kind:'no-data',copy:COPY}),/DOCUMENT_REQUIRED/);
  assert.throws(()=>buildEmptyState({doc,kind:'ready',copy:COPY}),/EMPTY_STATE_READY:ready/,'a populated region never builds an empty-state block');
  let retries=0;
  const action={label:'Retry',run:()=>{retries+=1;}};
  const failed=buildEmptyState({doc,kind:'failed',copy:COPY,action});
  assert.equal(failed.contract.role,'alert');
  assert.equal(failed.block.getAttribute('role'),'alert');
  assert.equal(failed.block.getAttribute('aria-live'),'polite');
  assert.equal(failed.block.dataset.emptyState,'failed');
  const retryButton=byTag(failed.block,'BUTTON')[0];
  assert.ok(retryButton,'the failed state offers its retry action');
  assert.equal(retryButton.type,'button','the retry action is explicitly typed (property assignment, as the module writes it)');
  // The module wires the action through the onclick property; the stand-in's
  // dispatch does not emulate property handlers, so invoke the property directly.
  assert.equal(typeof retryButton.onclick,'function','the retry action is wired through onclick');
  retryButton.onclick();
  assert.equal(retries,1,'the retry action runs through the DOM click');
  const noData=buildEmptyState({doc,kind:'no-data',copy:COPY,action});
  assert.equal(noData.block.getAttribute('role'),'status','an empty result set is polite status, not an error');
  assert.equal(byTag(noData.block,'BUTTON').length,0,'a non-retryable kind never renders the action');
  assert.equal(byText(noData.block,COPY['no-data']).length,1,'the translated copy renders verbatim');
  const region=doc.createElement('div');
  assert.throws(()=>renderEmptyState({doc,root:{},kind:'no-data',copy:COPY}),/REGION_REQUIRED/);
  assert.throws(()=>clearEmptyState({root:{}}),/REGION_REQUIRED/);
  renderEmptyState({doc,root:region,kind:'loading',copy:COPY});
  assert.equal(region.children.length,1,'rendering replaces the region content');
  renderEmptyState({doc,root:region,kind:'no-data',copy:COPY});
  assert.equal(region.children.length,1,'a second render still leaves exactly one block');
  clearEmptyState({root:region});
  assert.equal(region.children.length,0,'clearing empties the region');
 }finally{restore();}
});

test('the busy indicator paints only once the announcement threshold crosses',()=>{
 const {doc,restore}=installStandInDom();
 try{
  let now=0;
  const monitor=createBusyMonitor({announceAfterMs:150,now:()=>now});
  assert.throws(()=>createBusyIndicator({doc,monitor}),/LABEL_REQUIRED/);
  assert.throws(()=>createBusyIndicator({doc:{},monitor,label:'Working'}),/DOCUMENT_REQUIRED/);
  const indicator=createBusyIndicator({doc,monitor,label:'Working…'});
  assert.equal(indicator.node.hidden,true,'an idle indicator is hidden');
  assert.equal(indicator.node.getAttribute('role'),'status');
  assert.equal(indicator.node.getAttribute('aria-live'),'polite');
  const end=monitor.begin('Compute');
  now=100;
  indicator.paint();
  assert.equal(indicator.node.hidden,true,'100 ms is still silent');
  now=150;
  indicator.paint();
  assert.equal(indicator.node.hidden,false,'the crossing reveals the indicator');
  assert.equal(indicator.node.textContent,'Working…');
  indicator.paint();
  assert.equal(indicator.node.textContent,'Working…','repainting an unchanged state is idempotent');
  end();
  indicator.paint();
  assert.equal(indicator.node.hidden,true,'the end hides it again');
  indicator.dispose();
 }finally{restore();}
});

// --- virtual window range fuzz ------------------------------------------------------

test('virtual window ranges stay bounded and deterministic under seeded randomness',()=>{
 const random=createRandom(0x51d9);
 for(let trial=0;trial<60;trial++){
  const count=random.int(0,250);
  const rowHeight=random.int(44,80);
  const viewportHeight=random.int(0,900);
  const scrollTop=random.float(-200,count*rowHeight+200);
  const overscan=random.int(0,100);
  const range=virtualRange(count,scrollTop,viewportHeight,rowHeight,overscan);
  assert.equal(range.totalHeight,count*rowHeight);
  assert.equal(range.offset,range.start*rowHeight,'the offset is the overscan-inclusive start');
  assert.ok(range.start>=0&&range.start<=range.first,'start never precedes first and is never negative');
  assert.ok(range.first<=range.last,'first never passes last');
  assert.ok(range.last<=range.end,'last never passes end');
  assert.ok(range.end<=count,'end never exceeds the source');
  assert.ok(range.end-range.start<=count,'the window never exceeds the source');
  if(count===0)assert.equal(range.end,0,'an empty source renders an empty window');
  // Scrolling far past the bottom clamps to the full tail.
  const clamped=virtualRange(count,count*rowHeight+1000,viewportHeight,rowHeight,overscan);
  assert.ok(clamped.last<=count&&clamped.first<=clamped.last);
  // A tiny viewport with a huge overscan still stays inside the source.
  const tight=virtualRange(count,0,0,rowHeight,100);
  assert.ok(tight.end<=count&&tight.start>=0);
  // Determinism: the same inputs always produce the same range.
  const again=virtualRange(count,scrollTop,viewportHeight,rowHeight,overscan);
  assert.deepEqual(again,range,'the range is a pure function of its inputs');
 }
 // The fuzz bounds are enforced at the boundary too.
 assert.throws(()=>virtualRange(-1,0,320,45),/Invalid virtual window/);
 assert.throws(()=>virtualRange(1.5,0,320,45),/Invalid virtual window/);
 assert.throws(()=>virtualRange(10,NaN,320,45),/Invalid virtual window/);
 assert.throws(()=>virtualRange(10,0,-1,45),/Invalid virtual window/);
 assert.throws(()=>virtualRange(10,0,320,0),/Invalid virtual window/);
 assert.throws(()=>virtualRange(10,0,320,45,101),/Invalid virtual window/);
 assert.throws(()=>virtualRange(10,0,320,45,-1),/Invalid virtual window/);
 // Known-answer control: the documented example from the shipped suite.
 assert.equal(virtualRange(10,-5,100,45).start,0,'a negative scroll clamps to zero');
 const middle=virtualRange(100,450,100,45,5);
 assert.equal(middle.first,10,'450/45 floors to the tenth row');
 assert.equal(middle.last,13,'the viewport spans rows 10 through 12 inclusive');
 assert.equal(middle.start,5,'overscan extends the rendered window both ways');
 assert.equal(middle.end,18);
});

// --- shipped CSS modernity -----------------------------------------------------------

test('the stylesheet cascade is token-driven and correctly ordered',()=>{
 const html=read('index.html');
 const tokens=html.indexOf('lab/design-tokens.css');
 const style=html.indexOf('studio/style.css');
 const docking=html.indexOf('studio/nested-docking.css');
 assert.ok(tokens>0&&style>0&&docking>0,'all three stylesheets are linked by the page');
 assert.ok(tokens<style,'the design tokens load before the consuming stylesheet');
 assert.ok(!/link[^>]*href="https?:/i.test(html),'no stylesheet is fetched from a remote origin');
 assert.match(html,/<meta[^>]+http-equiv="Content-Security-Policy"[^>]+content="/,'the page ships a CSP');
 assert.match(html,/<meta[^>]+name="viewport"/,'the page declares its viewport');
 const master=read('lab/design-tokens.css');
 for(const token of ['--bg','--surface','--raised','--line','--text','--muted','--accent','--select','--danger','--focus'])
  assert.match(master,new RegExp('\\'+token+':#[0-9a-fA-F]{3,8}'),'the master token surface defines '+token);
 const css=read('studio/style.css');
 const usages=(css.match(/var\(--/g)??[]).length;
 assert.ok(usages>=40,'the stylesheet consumes the token surface ('+usages+' var() usages), not hard-coded colour literals');
});

test('the CSS surface carries modern adaptivity and accessibility features',()=>{
 const css=read('studio/style.css');
 assert.match(css,/:focus-visible/,'keyboard focus is visually distinct');
 assert.match(css,/forced-colors/,'forced-colors (Windows high contrast) is supported');
 assert.match(css,/Highlight|CanvasText/,'forced-colors uses system colour roles');
 assert.match(css,/prefers-reduced-motion/,'reduced motion is honoured');
 assert.match(css,/data-motion=reduced/,'reduced motion can also be set by the application');
 assert.match(css,/color-scheme/,'the colour scheme is declared for the UA');
 for(const theme of ['data-theme=light','data-theme=contrast','data-theme=system'])
  assert.ok(css.includes(theme),'the '+theme+' variant is styled');
 assert.match(css,/prefers-color-scheme/,'the light preference is followed for the system theme');
 assert.ok(css.includes('max-width:1100px')&&css.includes('max-width:740px'),'responsive breakpoints are present');
 assert.match(css,/wp09-virtual-window/,'the virtual window classes are styled, not unstyled markup');
 assert.match(css,/min-height:24px/,'touch targets keep a minimum hit size');
 assert.match(css,/\bskip\b/,'a skip-link escape hatch exists');
 const tokens=read('lab/design-tokens.css');
 assert.match(tokens,/:root\{/,'the token master declares its :root surface');
});

// WP06 run 52288880555 (2026-12-28, lane Studio-lab). The accessibility leg failed axe WCAG 2.2 on
// <button data-twin-focus="node:service:energy"> and <button data-twin-focus="node:ecu:ecu-0"> inside
// .twin-relationship-row:nth-child(7) of the split-architecture-vehicle scan, for two independent reasons:
// target-size / partiallyObscured with a visible box of 129.3 x 10.1 against minSize 24 (the stuck
// .page-index band painting over the rows -- the violation's own relatedNodes were that index's
// li:nth-child(24) > a and li:nth-child(25) > a), and target-offset with closestOffset 19 against
// minOffset 24. studio/style.css now carries one rule per limb. These assertions recompute the geometry
// from the shipped declarations rather than grepping for a literal, because the required outcome IS a
// number: >=24 CSS px of unused separation around every relationship-row control, in both compositions,
// and an index that cannot overlay a control in the composition that was caught.
test('the split index cannot overlay a target and relationship rows clear 24px of separation',()=>{
 const css=read('studio/style.css');
 const master=read('lab/design-tokens.css');
 const tokenValue=name=>{
  const m=new RegExp('\\'+name+':\\s*([^;}]+)').exec(master);
  assert.ok(m,'lab/design-tokens.css must declare '+name);
  return m[1];
 };
 const blocksFor=selector=>{
  const esc=selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return [...css.matchAll(new RegExp('(?:^|(?<=[{};>]))\\s*'+esc+'\\{([^}]*)\\}','gm'))].map(m=>m[1]);
 };
 const lengths=value=>value.trim().split(/\s+/).map(part=>{
  const resolved=part.replace(/var\((--[a-z0-9-]+)\)/g,(_,name)=>tokenValue(name));
  assert.match(resolved,/^\d+(?:\.\d+)?px$/,'a row metric must resolve to a plain px length, got '+part);
  return Number.parseFloat(resolved);
 });
 const row=blocksFor('.twin-relationship-row').find(b=>b.includes('grid-template-columns:minmax'));
 assert.ok(row,'the desktop relationship-row rule must exist');
 const graph=blocksFor('.twin-relationship-graph')[0];
 assert.ok(graph,'the relationship-graph rule must exist');
 const [graphRowGap]=lengths(/(?:^|;)\s*gap:([^;]+)/.exec(graph)[1]);
 const [rowGap,rowColumnGap=rowGap]=lengths(/(?:^|;)\s*gap:([^;]+)/.exec(row)[1]);
 const [padBlock,padInline=padBlock]=lengths(/(?:^|;)\s*padding:([^;]+)/.exec(row)[1]);
 const borderWidth=Number.parseFloat(/border:\s*(\d+(?:\.\d+)?)px/.exec(row)[1]);
 /* button box of a row to the button box of the next row: its own padding-block + border, the graph's
    row-gap, then the neighbour's border + padding-block. */
 const stackedSeparation=2*(padBlock+borderWidth)+graphRowGap;
 assert.ok(stackedSeparation>=24,'a stacked relationship row is '+stackedSeparation+'px from its neighbour; axe measured 19 and WCAG 2.2 needs 24');
 /* the max-width:600px form stacks button / relation label / button inside one row, so the label's line
    box is the whole separation and the row's own row-gap is counted twice. */
 const fontRatio=Number.parseFloat(/font:([\d.]+)%\/([\d.]+)/.exec(css)[1])/100;
 const leading=Number.parseFloat(/font:([\d.]+)%\/([\d.]+)/.exec(css)[2]);
 const labelLineBoxPx=16*fontRatio*leading;
 assert.ok(2*rowGap+labelLineBoxPx>=24,
  'stacked single-column rows separate adjacent controls by '+(2*rowGap+labelLineBoxPx)+'px at '+labelLineBoxPx+'px of label line box');
 /* the horizontal metrics are deliberately untouched: a wider row would put intrinsic width back in front
    of the reflow legs at 320px and at 200% text, which assert scrollWidth <= innerWidth+1. */
 assert.equal(padInline,6,'padding-inline must stay at the 6px the reflow legs were measured green with');
 assert.equal(rowColumnGap,6,'column-gap must stay at the 6px the reflow legs were measured green with');
 const base=blocksFor('.page-index').find(b=>b.includes('position:sticky'));
 assert.ok(base,'the base index rule keeps position:sticky for the ordinary workspace (pinned by tests/next-studio.test.mjs)');
 assert.match(base,/inset-block-start:0/,'and its logical offset, so RTL locales mirror it');
 const overrides=blocksFor('.page-deck.split .page-index');
 assert.equal(overrides.length,1,'exactly one split override may exist');
 assert.match(overrides[0],/^position:static$/,'the split override must change nothing but the overlay mechanism');
 const at=css.indexOf('.page-deck.split .page-index{position:static}');
 assert.ok(at>0,'the split override must be present');
 let depth=0;for(let i=0;i<at;i+=1){if(css[i]==='{')depth+=1;if(css[i]==='}')depth-=1;}
 assert.equal(depth,0,'the override must be a top-level rule, not a width-gated one: the split panes are narrow because of --split-primary, not because of the viewport');
 assert.equal(/\bposition\s*:\s*(?:sticky|relative)/.test(overrides[0]),false,'a re-positioned override would restore the overlay');
});

// PRD-358. `button[aria-pressed=true],button[aria-current=page]{background:var(--select);
// border-color:var(--accent)}` gave a switched-on panel toggle and the current workspace marker the
// identical fill, and because the selector beat `nav button{background:transparent}` on specificity the
// nav item was painted with the toggle's fill too. An operator could not tell "this panel is open"
// from "this page is selected", and the toggles sat undifferentiated among the action buttons.
test('a pressed toggle and the current-page marker are distinct visual states',()=>{
 const css=read('studio/style.css');
 assert.ok(!/button\[aria-pressed=true\]\s*,\s*button\[aria-current=page\]/.test(css),
  'pressed and current-page must not share one declaration block');
 assert.match(css,/button\[aria-pressed=true\]\{background:var\(--select\);border-color:var\(--accent\)\}/,
  'a pressed toggle keeps the filled treatment');
 assert.match(css,/button\[aria-current=page\]\{border-color:var\(--accent\);border-inline-start-width:3px;font-weight:650\}/,
  'the current page is an inline-start indicator plus weight, with no fill of its own');
 assert.ok(!/button\[aria-current=page\]\{[^}]*background:/.test(css),
  'the current-page rule must not reintroduce the toggle fill');
 // Forced colours suppress author backgrounds, so the fill cannot carry the distinction there.
 assert.match(css,/button\[aria-current=page\]\{border:1px solid CanvasText;border-inline-start:4px solid Highlight\}/,
  'forced colours keep a current-page edge that a pressed toggle does not get');
 assert.match(css,/button\[aria-pressed=true\],button\[aria-selected=true\]\{border:2px solid Highlight\}/,
  'the pressed toggle keeps its own forced-colour border');
 // Grouping: the view toggles are fenced away from the two action clusters by the shipped separator.
 const html=read('index.html');
 const topbar=html.slice(html.indexOf('class="top-actions"'),html.indexOf('</header>'));
 const order=[...topbar.matchAll(/<button id="([A-Za-z]+)"|<span class="separator"><\/span>/g)]
  .map(match=>match[1]??'|');
 assert.deepEqual(order,['quickStart','commands','|','toggleExplorer','toggleInspector','focus','presentation','|','settings'],
  'the panel/view toggles sit between separators, away from Quick start / Search and Settings');
});

// PRD-360. studio/style.css carried the reduced-motion contract three times with two contradictory
// mechanisms: `animation:none` in the base rules, `animation-duration:.01ms` in the WP06 continuation,
// and a cockpit-scoped restatement — each duplicated for :root[data-motion=reduced]. A 0.01ms transition
// still fires transitionend and `none` does not, so the behaviour an operator got depended on cascade
// order rather than on intent. There is now one media block and one app-set counterpart.
test('reduced motion is decided once and both mechanisms declare the same values',()=>{
 const css=read('studio/style.css');
 assert.equal((css.match(/prefers-reduced-motion:reduce\)/g)??[]).length,1,
  'exactly one reduced-motion media query may decide the behaviour');
 assert.equal((css.match(/0\.01ms/g)??[]).length,0,
  'a 0.01ms duration is not "no motion"; it still fires transitionend/animationend');
 const media=/@media\(prefers-reduced-motion:reduce\)\{([^{}]+\{[^{}]+\})\}/.exec(css);
 assert.ok(media,'the single media block must pair a selector list with one declaration block');
 const mediaSelector=/^([^{}]+)\{/.exec(media[1])[1];
 const mediaDecls=/\{([^{}]+)\}$/.exec(media[1])[1];
 assert.equal(mediaSelector,'*,*::before,*::after',
  'the block must cover elements and their pseudo-elements, not a hand-picked subset');
 for(const decl of ['scroll-behavior:auto!important','animation:none!important','transition:none!important'])
  assert.ok(mediaDecls.includes(decl),'the single block must carry '+decl);
 const appSet=/:root\[data-motion=reduced\] \*,:root\[data-motion=reduced\] \*::before,:root\[data-motion=reduced\] \*::after\{([^{}]*)\}/.exec(css);
 assert.ok(appSet,'the app-set rule must cover the same elements and pseudo-elements');
 assert.equal(appSet[1],mediaDecls,'the app-set mechanism must declare identical values, not a competing duration');
 assert.ok(!/\.menubar \*,\.cockpit-dropdown \*/.test(css),
  'the cockpit-scoped restatement is subsumed by the single global block and must not return');
 // Why two mechanisms remain: the media query follows the operating-system preference, while
 // :root[data-motion=reduced] is this application's own Reduce motion checkbox, which the media query
 // cannot observe. The split is deliberate; the contradiction was the differing declarations.
 const app=read('studio/app.mjs');
 assert.ok(app.includes("document.documentElement.dataset.motion=$('motion').checked?'reduced':'system'"),
  'the in-app preference still drives the attribute mechanism');
 assert.match(css,/:root\[data-motion=reduced\] \.busy-indicator::before\{animation:none\}/,
  'the spinner rule pinned by tests/w4-loading-states.test.mjs stays a strict subset of the unified block');
 // No downstream stylesheet may reintroduce a competing duration over the unified block.
 assert.doesNotMatch(read('studio/nested-docking.css'),/prefers-reduced-motion/,
  'nested-docking.css must not restate the reduced-motion contract');
});

// PRD-362. Progress feedback existed but was unstyled: the only `progress` declarations were scoped to a
// container (`.resource-row progress`) or to a single id (`#scenarioProgress`), so a bar rendered
// anywhere else kept UA chrome — no track colour, no explicit height (measured 0 rendered height while
// idle) and no on-palette value. This pins one shared element rule that both shipped bars inherit.
test('every progress bar renders on the token surface, determinate or not',()=>{
 const css=read('studio/style.css');
 const shared=/^progress\{([^}]*)\}/m.exec(css);
 assert.ok(shared,'a bare `progress` rule must style the element itself, not only its containers');
 const decls=shared[1];
 assert.match(decls,/appearance:none/,'the UA chrome is replaced deliberately, so the token colours must be explicit');
 assert.match(decls,/block-size:[1-9][0-9]*px/,'the bar needs an explicit height; an idle bar measured 0px rendered');
 for(const token of ['var(--line)','var(--bg)','var(--accent)'])
  assert.ok(decls.includes(token),'the shared rule must consume '+token);
 assert.match(decls,/inline-size:100%/,'a progress bar spans its row instead of sitting inline at UA width');
 // Both engine families, because appearance:none stops the UA from drawing either part.
 assert.match(css,/progress::-webkit-progress-bar\{background:var\(--bg\)/,'Blink/WebKit track colour');
 assert.match(css,/progress::-webkit-progress-value\{background:var\(--accent\)/,'Blink/WebKit value colour');
 assert.match(css,/progress::-moz-progress-bar\{background:var\(--accent\)/,'Gecko value colour');
 // The indeterminate asset stage is a real state and must not fall back to an unstyled UA drawing.
 assert.match(css,/progress:indeterminate\{/,'the no-completion-estimate state is styled too');
 assert.match(css,/progress:indeterminate::-moz-progress-bar\{background:var\(--accent\)\}/,
  'Gecko keeps a visible indeterminate bar under the token surface');
 assert.match(css,/forced-colors:active\)\{progress\{border-color:CanvasText/,
  'forced colours hands the track and value back to the system roles');
 // The bars this rule exists for, and the honest states they report.
 const html=read('index.html');
 for(const id of ['assetProgress','scenarioProgress'])
  assert.ok(html.includes('id="'+id+'"'),'the shell must still host #'+id);
 assert.match(html,/id="scenarioProgress"[^>]*aria-label="Synthetic scenario progress"/,
  'the scenario bar keeps its accessible name');
 const app=read('studio/app.mjs');
 assert.ok(app.includes("$('scenarioProgress').max=total"),'the scenario bar is determinate against the expanded step count');
 assert.ok(app.includes("$('scenarioProgress').value=m.completed"),'and reports the worker\'s actual completed steps');
 assert.ok(app.includes("if(fraction===null)$('assetProgress').removeAttribute('value');else $('assetProgress').value=fraction;"),
  'the import bar drops to indeterminate only when the stage really has no fraction');
 assert.ok(app.includes("$('assetInfo').textContent='Local asset import: '+stage"),
  'and names that stage in text, so an estimate is never implied by the bar');
});
