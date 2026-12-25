/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// D-20 Studio loading and empty states (studio/w4-loading-states.mjs).
//
// Why this suite exists. Measured at base c251bd465ef03bdc7b69eae31f2cdfc2da3e5e18, the Studio
// shell had no genuine loading feedback and no genuine empty-state rendering:
//   - studio/app.mjs carried 2 case-insensitive occurrences of "loading" in 1784 lines, one of
//     them a comment and one an HDRI status string.
//   - table() ended its empty branch with a single bare <p class="hint"> that always said
//     "No matching records." whether or not anything had been filtered.
//   - the vehicle explorer called replaceChildren() with zero arguments when the component search
//     matched nothing, leaving #componentList completely blank with no explanation at all.
//
// These tests are DOM-free where the model is DOM-free: classifyEmptyState, emptyStateContract
// and createBusyMonitor are driven directly, and the browser binding is driven against a small
// stand-in document so the whole suite runs under `node --test` with no browser and no engine.
//
// Stated limits: this suite renders into a stand-in, not a browser. It asserts structure and
// classification, never computed style, layout, announcement timing or screen-reader behaviour.
// A PASS here is not a review, an approval or a product acceptance. Product acceptance: NOT RUN.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

import {
 EMPTY_PHASES,EMPTY_KINDS,DEFAULT_ANNOUNCE_AFTER_MS,
 classifyEmptyState,emptyStateContract,createBusyMonitor,
 buildEmptyState,renderEmptyState,clearEmptyState,createBusyIndicator,
} from '../studio/w4-loading-states.mjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

// --- a minimal stand-in document, just enough for the binding under test -------------------
function fakeDocument(){
 const make=tag=>{
  const node={
   tag,className:'',hidden:false,textContent:'',type:'',
   dataset:{},attributes:{},children:[],onclick:null,
   setAttribute(name,value){this.attributes[name]=String(value);},
   getAttribute(name){return this.attributes[name]??null;},
   append(...kids){for(const kid of kids)this.children.push(kid);},
   replaceChildren(...kids){this.children=kids;},
   querySelectorAll(){return [];},
  };
  return node;
 };
 return {createElement:make};
}

// --- classification ------------------------------------------------------------------------

test('a populated region is never an empty state, whatever phase the host reports',()=>{
 // Content on screen outranks the phase. A failed or still-running refresh must not blank a
 // list that already has records in it.
 for(const phase of EMPTY_PHASES)assert.equal(classifyEmptyState({visible:3,total:9,phase}),'ready',phase);
 assert.equal(classifyEmptyState({visible:1}),'ready');
});

test('an empty region reports the phase it is actually in',()=>{
 assert.equal(classifyEmptyState({visible:0,phase:'loading'}),'loading');
 assert.equal(classifyEmptyState({visible:0,phase:'failed'}),'failed');
 assert.equal(classifyEmptyState({visible:0,phase:'ready'}),'no-data');
 // A failed load with a total supplied is still a failure, not a filter verdict.
 assert.equal(classifyEmptyState({visible:0,total:12,phase:'failed'}),'failed');
 assert.equal(classifyEmptyState({visible:0,total:12,phase:'loading'}),'loading');
});

test('the filtered verdict requires a supplied pre-filter total that exceeds the visible count',()=>{
 // This is the honesty rule the whole decision rests on: no total, no blame on a filter.
 assert.equal(classifyEmptyState({visible:0}),'no-data');
 assert.equal(classifyEmptyState({visible:0,total:null}),'no-data');
 assert.equal(classifyEmptyState({visible:0,total:0}),'no-data','nothing existed to filter');
 assert.equal(classifyEmptyState({visible:0,total:7}),'filtered');
 assert.equal(classifyEmptyState({visible:2,total:7}),'ready','visible rows win over the total');
});

test('a contradictory total is refused rather than silently reconciled',()=>{
 assert.throws(()=>classifyEmptyState({visible:5,total:2}),RangeError);
 assert.throws(()=>classifyEmptyState({visible:-1}),RangeError);
 assert.throws(()=>classifyEmptyState({visible:1.5}),RangeError);
 assert.throws(()=>classifyEmptyState({visible:0,total:-1}),RangeError);
 assert.throws(()=>classifyEmptyState({phase:'busy'}),RangeError);
 // The default shape is still admissible: no arguments means an empty, ready, unfiltered region.
 assert.equal(classifyEmptyState(),'no-data');
 assert.ok(DEFAULT_ANNOUNCE_AFTER_MS>0,'the shipped threshold must actually suppress short work');
});

test('every declared phase and kind is reachable and nothing outside them is',()=>{
 assert.deepEqual([...EMPTY_PHASES],['ready','loading','failed']);
 assert.deepEqual([...EMPTY_KINDS],['ready','loading','failed','filtered','no-data']);
 for(const kind of EMPTY_KINDS)assert.ok(emptyStateContract(kind));
 assert.throws(()=>emptyStateContract('empty'),RangeError);
});

test('only a load failure is an error; the rest stay polite status',()=>{
 assert.equal(emptyStateContract('failed').role,'alert');
 assert.equal(emptyStateContract('failed').isError,true);
 assert.equal(emptyStateContract('failed').retryable,true);
 for(const kind of ['ready','loading','no-data','filtered']){
  assert.equal(emptyStateContract(kind).role,'status',kind);
  assert.equal(emptyStateContract(kind).isError,false,kind);
  assert.equal(emptyStateContract(kind).retryable,false,kind);
 }
 // A populated region announces nothing at all.
 assert.equal(emptyStateContract('ready').announce,false);
 for(const kind of ['loading','failed','filtered','no-data'])assert.equal(emptyStateContract(kind).announce,true,kind);
});

// --- busy monitor --------------------------------------------------------------------------

test('the monitor refuses to run without an injected clock',()=>{
 // The module never reads a wall clock itself, so a monitor with no clock, or with something
 // that is not callable, is a programming error.
 assert.throws(()=>createBusyMonitor(),TypeError);
 assert.throws(()=>createBusyMonitor({now:0}),TypeError,'a clock must be callable');
 assert.throws(()=>createBusyMonitor({announceAfterMs:-1,now:()=>0}),RangeError);
 assert.throws(()=>createBusyMonitor({announceAfterMs:Infinity,now:()=>0}),RangeError);
 // Supplying a real clock is the admitted shape; the host owns the wall clock, not this module.
 const monitor=createBusyMonitor({announceAfterMs:DEFAULT_ANNOUNCE_AFTER_MS,now:Date.now});
 assert.equal(monitor.depth,0);
 assert.ok(monitor.snapshot().elapsedMs>=0);
});

test('the monitor counts outstanding operations and reports the longest-running elapsed time',()=>{
 let clock=0;
 const monitor=createBusyMonitor({announceAfterMs:150,now:()=>clock});
 assert.equal(monitor.depth,0);
 assert.deepEqual(monitor.snapshot(),{depth:0,elapsedMs:0,announced:false,labels:[]});

 const first=monitor.begin('Local asset import');
 assert.equal(monitor.depth,1);
 clock=100;
 assert.equal(monitor.snapshot().elapsedMs,100);
 // A second operation starting later does not move the elapsed figure: the earliest start is
 // the longest-running operation, and that is the only elapsed figure the model supports.
 const second=monitor.begin('Scenario run');
 assert.equal(monitor.depth,2);
 clock=200;
 assert.equal(monitor.snapshot().elapsedMs,200,'elapsed is measured from the earliest outstanding start');
 assert.deepEqual([...monitor.snapshot().labels],['Local asset import','Scenario run']);

 first();
 assert.equal(monitor.depth,1);
 clock=400;
 assert.equal(monitor.snapshot().elapsedMs,300,'after the first ends, elapsed follows the survivor');
 second();
 assert.equal(monitor.depth,0);
 assert.equal(monitor.snapshot().announced,false);
});

test('the announcement threshold suppresses short operations and admits long ones',()=>{
 let clock=0;
 const monitor=createBusyMonitor({announceAfterMs:150,now:()=>clock});
 const end=monitor.begin();
 clock=149;
 assert.equal(monitor.snapshot().announced,false,'one millisecond short of the threshold');
 clock=150;
 assert.equal(monitor.snapshot().announced,true,'the threshold is inclusive');
 end();
 clock=5000;
 assert.equal(monitor.snapshot().announced,false,'nothing outstanding means nothing to announce');
 // A zero threshold announces immediately, which is the legitimate "no debounce" configuration.
 const instant=createBusyMonitor({announceAfterMs:0,now:()=>clock});
 const release=instant.begin();
 assert.equal(instant.snapshot().announced,true);
 release();
});

test('an unlabelled operation is counted without inventing a label',()=>{
 let clock=0;
 const monitor=createBusyMonitor({announceAfterMs:0,now:()=>clock});
 const end=monitor.begin();
 assert.deepEqual([...monitor.snapshot().labels],[]);
 assert.equal(monitor.snapshot().announced,true);
 end();
 // A non-string label is treated as absent rather than stringified into the record.
 const other=monitor.begin(42);
 assert.deepEqual([...monitor.snapshot().labels],[]);
 other();
});

test('a double release cannot drive the depth negative',()=>{
 let clock=0;
 const monitor=createBusyMonitor({announceAfterMs:150,now:()=>clock});
 const end=monitor.begin();
 end();
 end();
 assert.equal(monitor.depth,0);
 assert.equal(monitor.snapshot().depth,0);
});

test('run() releases its operation even when the task throws',async()=>{
 let clock=0;
 const monitor=createBusyMonitor({announceAfterMs:150,now:()=>clock});
 assert.equal(monitor.depth,0);
 await assert.rejects(()=>monitor.run('failing task',()=>{throw Error('boom');}));
 assert.equal(monitor.depth,0,'a rejected task must not leave a phantom operation outstanding');
 const value=await monitor.run('ok',async()=>{clock=50;return 7;});
 assert.equal(value,7);
 assert.equal(monitor.depth,0);
 assert.equal(monitor.snapshot().elapsedMs,0);
});

test('subscribers observe every transition and can detach',()=>{
 let clock=0;
 const monitor=createBusyMonitor({announceAfterMs:150,now:()=>clock});
 const seen=[];
 const unsubscribe=monitor.subscribe(state=>seen.push(state.depth));
 assert.throws(()=>monitor.subscribe('nope'),TypeError);
 const end=monitor.begin();
 end();
 end();
 unsubscribe();
 monitor.begin()();
 assert.deepEqual(seen,[1,0],'a released operation emits once, and detaching stops further events');
});

// --- browser binding -----------------------------------------------------------------------

test('buildEmptyState renders the kind, its copy and its role, and refuses a populated region',()=>{
 const doc=fakeDocument();
 const copy={loading:'L',  'no-data':'N',filtered:'F',failed:'E'};
 for(const kind of ['loading','no-data','filtered','failed']){
  const built=buildEmptyState({doc,kind,copy});
  assert.equal(built.block.className,'empty-state');
  assert.equal(built.block.dataset.emptyState,kind);
  assert.equal(built.block.attributes.role,emptyStateContract(kind).role);
  assert.equal(built.block.children[0].className,'empty-state-message');
  assert.equal(built.block.children[0].textContent,copy[kind]);
  assert.equal(built.block.children.length,1,'no action is offered unless the caller supplies one');
 }
 assert.throws(()=>buildEmptyState({doc,kind:'ready',copy}),RangeError);
});

test('an action is offered only for a retryable state and only with a label and a handler',()=>{
 const doc=fakeDocument();
 const copy={'no-data':'N',filtered:'F',failed:'E',loading:'L'};
 let ran=0;
 const action={label:'A',run:()=>{ran++;}};
 // filtered is not retryable: clearing a filter is the caller's choice, not a retry.
 const filtered=buildEmptyState({doc,kind:'filtered',copy,action});
 assert.equal(filtered.block.children.length,1);
 assert.equal(ran,0);
 const failed=buildEmptyState({doc,kind:'failed',copy,action});
 assert.equal(failed.block.children.length,2);
 assert.equal(failed.block.children[1].className,'empty-state-action');
 assert.equal(failed.block.children[1].type,'button');
 failed.block.children[1].onclick();
 assert.equal(ran,1);
 // Incomplete actions are ignored rather than rendered as a dead control.
 for(const bad of [null,{},  {label:'',run:()=>{}},{label:'A',run:null}])
  assert.equal(buildEmptyState({doc,kind:'failed',copy,action:bad}).block.children.length,1);
});

test('missing copy degrades to an empty message instead of a bracketed key placeholder',()=>{
 const doc=fakeDocument();
 const built=buildEmptyState({doc,kind:'no-data',copy:{}});
 assert.equal(built.block.children[0].textContent,'');
});

test('renderEmptyState replaces the region contents and clearEmptyState empties it',()=>{
 const doc=fakeDocument();
 const region=fakeDocument().createElement('div');
 region.append(fakeDocument().createElement('p'),fakeDocument().createElement('p'));
 assert.equal(region.children.length,2);
 renderEmptyState({doc,root:region,kind:'filtered',copy:{filtered:'F'}});
 assert.equal(region.children.length,1);
 assert.equal(region.children[0].dataset.emptyState,'filtered');
 clearEmptyState({root:region});
 assert.equal(region.children.length,0);
 assert.throws(()=>renderEmptyState({doc,root:null,kind:'no-data',copy:{}}),TypeError);
 assert.throws(()=>clearEmptyState({root:{}}),TypeError);
 assert.throws(()=>buildEmptyState({doc:null,kind:'no-data',copy:{}}),TypeError);
});

test('the busy indicator stays hidden until the threshold is crossed and hides again on release',()=>{
 const doc=fakeDocument();
 let clock=0;
 const monitor=createBusyMonitor({announceAfterMs:150,now:()=>clock});
 // recheckMs is irrelevant while nothing is outstanding, so no timer is ever armed here.
 const indicator=createBusyIndicator({doc,monitor,label:'WORKING',recheckMs:1});
 assert.equal(indicator.node.className,'busy-indicator');
 assert.equal(indicator.node.attributes.role,'status');
 assert.equal(indicator.node.attributes['aria-live'],'polite');
 assert.equal(indicator.node.hidden,true,'an idle shell announces nothing');

 const end=monitor.begin();
 clock=149;
 indicator.paint();
 assert.equal(indicator.node.hidden,true,'a sub-threshold operation never paints');
 clock=150;
 indicator.paint();
 assert.equal(indicator.node.hidden,false);
 assert.equal(indicator.node.textContent,'WORKING');

 end();
 indicator.paint();
 assert.equal(indicator.node.hidden,true);
 assert.equal(indicator.node.textContent,'','the label is cleared, not left behind');

 indicator.dispose();
 assert.throws(()=>createBusyIndicator({doc,monitor,label:''}),TypeError);
 assert.throws(()=>createBusyIndicator({doc:null,monitor,label:'W'}),TypeError);
});

// --- wiring: the surfaces this decision actually changed ------------------------------------

test('the shell routes every guarded action through the busy monitor',()=>{
 const app=read('studio/app.mjs');
 assert.match(app,/createBusyMonitor\(\{announceAfterMs:DEFAULT_ANNOUNCE_AFTER_MS,now:\(\)=>Date\.now\(\)\}\)/,
  'the monitor must be created with an injected clock');
 // The guard is the single choke point for guarded work; if it stops releasing the operation
 // the indicator would stay lit forever, so the release has to sit in a finally block.
 const guard=/const guard=async fn=>\{const release=busyMonitor\.begin\(\);try\{await fn\(\);\}catch\(e\)\{notify\(e\?\.message\?\?String\(e\),'error'\);\}finally\{release\(\);\}\};/;
 assert.match(app,guard,'the guard must begin and always release its outstanding operation');
 assert.match(app,/createBusyIndicator\(\{doc:document,monitor:busyMonitor,label:t\('busyWorking'\)\}\)/,
  'the live region must take its text from the catalog, never from a bare literal');
});

test('the explorer empty state distinguishes an unfiltered inventory from a filtered-out one',()=>{
 const app=read('studio/app.mjs');
 // The measured defect: replaceChildren() with zero arguments left the list blank.
 assert.doesNotMatch(app,/\$\('componentList'\)\.replaceChildren\(\.\.\.[^)]*\.map/,
  'the explorer must not render a bare spread with no empty-state branch');
 const block=/function renderComponentList\(\)\{[\s\S]*?\n\}/.exec(app);
 assert.ok(block,'renderComponentList must exist');
 assert.match(block[0],/classifyEmptyState\(\{visible:0,total:p\.ecus\.length\}\)/,
  'the pre-filter inventory size is what licenses the filtered verdict');
 assert.match(block[0],/list\.append\(emptyStateBlock\(kind,/,
  'the empty state must be appended, not silently skipped');
 assert.match(app,/\$\('componentSearch'\)\.oninput=\(\)=>renderComponentList\(\);/,'the search input must stay bound');
 // Clearing the filter is an offered action, and it has to re-run the same renderer.
 assert.match(app,/emptyStateClearFilter/);
 assert.match(block[0],/\$\('componentSearch'\)\.value='';renderComponentList\(\);/);
});

test('the table empty state names its cause instead of always blaming a filter',()=>{
 const app=read('studio/app.mjs');
 assert.doesNotMatch(app,/root\.append\(text\('p',i18n\.t\('noMatch'\),'hint'\)\)/,
  'the bare hint paragraph must be gone');
 const table=/function table\(root,headers,rows,emptyContext\)\{[\s\S]*?\n\}/.exec(app);
 assert.ok(table,'table must accept an optional empty-state context');
 assert.match(table[0],/classifyEmptyState\(\{visible:0,total:emptyContext\?\.total\?\?null,phase:emptyContext\?\.phase\?\?'ready'\}\)/,
  'a caller that supplies no total must not be allowed to claim a filter excluded records');
 // PRD-276: the table may also forward a caller-supplied recovery action (emptyContext.action) so the
 // empty region can offer the control that fills it; the cause classification rule is unchanged.
 assert.match(table[0],/root\.append\(emptyStateBlock\(kind,emptyContext\?\.action\?\?null\)\)/,'the table must append its empty state too');
});

test('the new states consume the shared token surface and declare no custom property',()=>{
 // D-11 made lab/design-tokens.css the single master home for base custom properties, and
 // tests/design-tokens.test.mjs fails the build on a declaration outside it. The D-20 rules
 // must respect that: they consume tokens, they never add one.
 const css=read('studio/style.css');
 const start=css.indexOf('/* D-20 loading and empty states.');
 assert.ok(start>=0,'the D-20 rules must be present in studio/style.css');
 // Region-accurate, not slice-to-end-of-file. Lanes that landed after D-20 append their own blocks
 // below this marker (PRD-362 progress surface, PRD-273 motion system, PRD-361 rail, PRD-274
 // breakpoints, PRD-366 palette, PRD-364 notice), so a slice to EOF reads their declarations as
 // D-20's own. The D-20 block ends at the next top-level comment; if that comment is ever removed the
 // leg below still inspects the whole tail, so the region cannot widen into silence.
 const next=css.indexOf('\n/* ',start+1);
 const added=css.slice(start,next<0?css.length:next);
 assert.doesNotMatch(added,/(^|[{;\s])--[A-Za-z0-9_-]+\s*:/,
  'the D-20 rules must not declare a custom property outside the master surface');
 for(const token of ['--accent','--line','--muted','--surface','--danger','--ux-radius'])
  assert.ok(added.includes('var('+token+')'),'the rules should consume '+token);
 assert.match(added,/:root\[data-motion=reduced\] \.busy-indicator::before\{animation:none\}/,
  'the spinner must stop under reduced motion');
 // Coverage over everything after the marker is kept, and with the master gate's own rule rather than
 // a coarser one: tests/design-tokens.test.mjs:123-136 permits a declaration only under an
 // attribute-qualified :root[…] selector, so this mirrors stripComments/ruleSelector from that file
 // (:25 and :66) instead of forbidding the whole tail. Nothing is weakened: a base token declared
 // below D-20 still fails, here and in the master gate.
 const stripComments=text=>text.replace(/\/\*[\s\S]*?\*\//g,'');
 const ruleSelector=(text,index)=>{
  const brace=text.lastIndexOf('{',index);
  if(brace<0)return null;
  const m=/([^{}]+)\{$/.exec(text.slice(0,brace+1));
  return m?m[1].trim():null;
 };
 const tail=stripComments(css.slice(start));
 const declared=[...tail.matchAll(/(--[A-Za-z0-9_-]+)\s*:\s*[^;}]+/g)];
 for(const m of declared){
  const selector=ruleSelector(tail,m.index);
  assert.ok(selector&&selector.startsWith(':root['),
   'studio/style.css declares '+m[1]+' outside the master surface below the D-20 marker (selector: '+
   String(selector)+'); base tokens belong in lab/design-tokens.css');
 }
 // Non-vacuity: the tail is expected to hold the attribute-qualified motion overrides, so a selector
 // that stops matching cannot turn this leg into an empty loop.
 assert.ok(declared.length>=5,'expected the PRD-273 motion overrides in the tail; measured '+declared.length);
});

test('the loading and empty-state strings exist in all thirteen catalogs',async()=>{
 // tests/i18n.test.mjs pins exact key parity per locale and requires every English key to have
 // a call site; these keys are added to every locale so neither gate can break here.
 const {catalogs}=await import('../studio/i18n-catalogs.mjs');
 const keys=['busyWorking','emptyStateLoading','emptyStateNoData','emptyStateFiltered','emptyStateFailed','emptyStateClearFilter'];
 for(const key of keys){
  for(const [locale,catalog] of Object.entries(catalogs)){
   assert.equal(typeof catalog[key],'string',locale+': '+key);
   assert.ok(catalog[key].trim().length,locale+': '+key+' is empty');
   // English is the reference; every other locale must carry its own wording.
   if(locale!=='en')assert.notEqual(catalog[key],catalogs.en[key],locale+': '+key+' must be translated, not copied from English');
  }
 }
});
