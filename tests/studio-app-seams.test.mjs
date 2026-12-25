// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Non-browser coverage for the studio composition-root seams [PRD-087].
// studio/app.mjs has no exports and runs DOM and storage side effects at module scope, so
// none of its logic is reachable from a Node test. Seven DOM-free, argument-only helpers now (five from the earlier pass, two added by PRD-090 seam slice 1)
// live in studio/analysis.mjs and are imported back by the composition root; this file is the
// proof that they are importable without a document, and that the move kept the behaviour the
// shell renders. No rendered DOM, no screenshot and no browser journey is asserted here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hasScratch,describeEcuImpact,componentMatches,describeAllocation,sameDock,comparisonSummaryFor,lineSpans} from '../studio/analysis.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('the composition-root seams import in bare Node with no document present',()=>{
 assert.equal(typeof document,'undefined','this module must never need a DOM');
 for(const [name,fn] of [['hasScratch',hasScratch],['describeEcuImpact',describeEcuImpact],['componentMatches',componentMatches],['describeAllocation',describeAllocation],['sameDock',sameDock]])
  assert.equal(typeof fn,'function',name+' is an exported function');
});

test('studio/app.mjs keeps one home for each seam and imports it from the seam module',()=>{
 const app=read('studio/app.mjs');
 for(const name of ['hasScratch','describeEcuImpact','componentMatches','describeAllocation','sameDock']){
  assert.equal(new RegExp('^(?:export\\s+)?(?:async\\s+)?(?:function|const|let|var)\\s+'+name+'\\b','m').test(app),false,name+' must not stay declared in studio/app.mjs');
  assert.match(app,new RegExp('\\b'+name+'\\b'),'still used by studio/app.mjs');
 }
 const imported=app.match(/import \{([^}]*)\} from '\.\/analysis\.mjs';/);
 assert.ok(imported,'studio/app.mjs imports from ./analysis.mjs');
 const names=imported[1].split(',');
 for(const name of ['hasScratch','describeEcuImpact','componentMatches','describeAllocation','sameDock'])
  assert.ok(names.includes(name),'the ./analysis.mjs import must list '+name);
 assert.equal(new Set(names).size,names.length,'the ./analysis.mjs import has no duplicate binding');
});

test('hasScratch is true only for a flag the running application actually observes',()=>{
 for(const absent of [null,undefined,{},[],{twin:{},engineering:{},draft:{},sourceDocs:[],measurementTools:{}}])
  assert.equal(hasScratch(absent),false,JSON.stringify(absent)+' is not scratch');
 const flags=[['twin.dirty',{twin:{dirty:true}}],['measurementTools.dirty',{measurementTools:{dirty:true}}],
  ['engineering.safetyDirty',{engineering:{safetyDirty:true}}],['engineering.editDirty',{engineering:{editDirty:true}}],
  ['sourceDirty',{sourceDirty:true}],['sourceDocs[].dirty',{sourceDocs:[{dirty:false},{dirty:true}]}],
  ['notesDirty',{notesDirty:true}],['triggerDirty',{triggerDirty:true}],['scenarioDirty',{scenarioDirty:true}],
  ['scenarioAssertionsDirty',{scenarioAssertionsDirty:true}],['scenarioProfilesDirty',{scenarioProfilesDirty:true}],
  ['evidenceReferencesDirty',{evidenceReferencesDirty:true}],['captureDirty',{captureDirty:true}],
  ['calibrationDirty',{calibrationDirty:true}],['draft.dirty',{draft:{dirty:true}}],['draft.formDirty',{draft:{formDirty:true}}]];
 assert.equal(flags.length,16,'every scratch flag the shell tracks is covered');
 for(const [label,value] of flags) assert.equal(hasScratch(value),true,label+' must count as scratch');
 // A nested object present but clean is not scratch, and a non-boolean truthy dirty still is.
 assert.equal(hasScratch({twin:{dirty:false},sourceDocs:[{dirty:false}]}),false);
 assert.equal(hasScratch({notesDirty:'yes'}),true);
});

test('componentMatches filters the explorer inventory over the selected ECU services only',()=>{
 const ecu={name:'Rear Inverter',id:'ecu-rear',cpu:12.5,xyz:[0,1,2],enabled:true};
 const other={name:'Front Inverter',id:'ecu-front',cpu:4,xyz:[9],enabled:false};
 const p={services:[{ecu:'ecu-front',name:'Precharge',version:'3.1',signal:'pre',unit:'V'},
  {ecu:'ecu-rear',name:'Torque',version:'2.0',signal:'trq',unit:'Nm'}]};
 for(const blank of ['',null,undefined,false]) assert.equal(componentMatches(p,ecu,blank),true,'an empty query keeps the inventory');
 for(const q of ['rear','inverter','ecu-rear','12.5','0 1 2','enabled','torque','2.0','trq','nm'])
  assert.equal(componentMatches(p,ecu,q),true,q+' must match the rear ECU');
 assert.equal(componentMatches(p,ecu,'precharge'),false,'a service bound to another ECU must not match');
 assert.equal(componentMatches(p,other,'precharge'),true);
 assert.equal(componentMatches(p,other,'torque'),false);
 assert.equal(componentMatches(p,other,'enabled'),false,'a disabled ECU does not match the enabled label');
 assert.equal(componentMatches(p,other,'disabled'),true,'disabled is searchable, not the boolean');
 assert.equal(componentMatches(p,ecu,'missing'),false);
 // The query is compared lowercased without being normalised here; the caller owns the
 // normalisation ($('componentSearch').value.toLowerCase()), so case is a real boundary.
 assert.equal(componentMatches(p,ecu,'REAR'),false,'the caller must lower-case the query');
 // A project without a services array throws rather than silently matching nothing.
 assert.throws(()=>componentMatches({},{name:'x',id:'y',cpu:0,xyz:[],enabled:true},'q'),TypeError);
});

test('describeEcuImpact states declared availability loss and nothing more',()=>{
 assert.equal(describeEcuImpact({services:[],signals:[]}),
  'Newly unavailable services: none; newly unavailable signals: none. Declared virtual dependencies only.');
 assert.equal(describeEcuImpact({services:['Torque','Precharge'],signals:['trq']}),
  'Newly unavailable services: Torque, Precharge; newly unavailable signals: trq. Declared virtual dependencies only.');
 assert.equal(describeEcuImpact({services:['S'],signals:[]}).includes('signals: none'),true);
 // The sentence is the honesty boundary: no measured or physical claim is added.
 for(const forbidden of ['measured','verified','physically','safely'])
  assert.equal(describeEcuImpact({services:['a'],signals:['b']}).toLowerCase().includes(forbidden),false);
 assert.throws(()=>describeEcuImpact({}),TypeError,'missing populations throw instead of asserting none');
});

test('describeAllocation renders the declared CPU plan without asserting enforcement',()=>{
 const plan={summary:{service:'Torque',from:'ecu-front',to:'ecu-rear',allocatedCpu:12,declaredCpu:20,remainingCpu:8,
  dependencies:[{from:'ecu-rear',to:'ecu-front',path:'can'},{from:'ecu-rear',to:'sensor',path:'lin'}],
  newlyAvailable:['Precharge'],classification:'DECLARED_CONFIGURATION_ONLY'}};
 assert.equal(describeAllocation(plan),
  'Torque : ecu-front → ecu-rear. Declared CPU allocation 12 / 20; remaining 8. Dependencies: ecu-rear → ecu-front (can), ecu-rear → sensor (lin). Newly available: Precharge. DECLARED_CONFIGURATION_ONLY.');
 const empty={summary:{service:'S',from:'a',to:'b',allocatedCpu:0,declaredCpu:0,remainingCpu:0,dependencies:[],newlyAvailable:[],classification:'DECLARED'}};
 assert.match(describeAllocation(empty),/Dependencies: none\. Newly available: none\./);
 assert.equal(describeAllocation(empty).includes('enforced'),false,'allocation is declared, never asserted as enforced');
});

test('sameDock compares the retained binding identity and keeps its falsy operand',()=>{
 const a={sha256:'f'.repeat(64),index:3};
 assert.equal(sameDock(a,{sha256:'f'.repeat(64),index:3}),true);
 assert.equal(sameDock(a,{sha256:'f'.repeat(64),index:4}),false,'a different document index is a different dock');
 assert.equal(sameDock(a,{sha256:'0'.repeat(64),index:3}),false,'a different digest is a different scratch binding');
 // The guard reads `a&&b&&…`, so an absent binding yields the absent operand, not false.
 assert.equal(sameDock(null,a),null);assert.equal(sameDock(undefined,a),undefined);assert.equal(sameDock(a,null),null);
 assert.equal(Boolean(sameDock(null,a)),false,'the call sites use it as a guard, where falsiness is what matters');
});

/* PRD-090 seam slice 1 (2026-12-25): two further composition-root calculations — the run-comparison
   summary and the source line index — moved verbatim from studio/app.mjs to studio/analysis.mjs. The
   assertions below are new coverage for the moved text, not a restatement of an existing DOM
   assertion; they pin the behaviour the shell renders so a later edit of the seam cannot silently
   change it. No existing assertion was widened, moved to another file or removed. */
test('the two slice-1 seams import in bare Node and are no longer declared in the composition root',()=>{
 assert.equal(typeof document,'undefined','this module must never need a DOM');
 for(const [name,fn] of [['comparisonSummaryFor',comparisonSummaryFor],['lineSpans',lineSpans]])
  assert.equal(typeof fn,'function',name+' is an exported function');
 const app=read('studio/app.mjs');
 for(const name of ['comparisonSummaryFor','lineSpans']){
  assert.equal(new RegExp('^(?:export\\s+)?(?:async\\s+)?(?:function|const|let|var)\\s+'+name+'\\b','m').test(app),false,name+' must not stay declared in studio/app.mjs');
  assert.match(app,new RegExp('\\b'+name+'\\b'),'still used by studio/app.mjs');
 }
 const imported=app.match(/import \{([^}]*)\} from '\.\/analysis\.mjs';/);
 assert.ok(imported,'studio/app.mjs imports from ./analysis.mjs');
 const names=imported[1].split(',');
 for(const name of ['comparisonSummaryFor','lineSpans'])
  assert.ok(names.includes(name),'the ./analysis.mjs import must list '+name);
 assert.equal(new Set(names).size,names.length,'the ./analysis.mjs import has no duplicate binding');
});

test('comparisonSummaryFor counts the comparison populations it is shown and claims no acceptance',()=>{
 const rows=[{left:1,right:2,delta:1},{left:null,right:2,delta:null},{left:3,right:null,delta:null},
  {left:4,right:4,delta:0},{left:'a',right:'b',delta:NaN},{left:Infinity,right:1,delta:null}];
 const result={rows,definition:{unit:'km/h',clockDomain:'MONOTONIC_MS'},alignment:'EXACT_TIMESTAMP'};
 const s=comparisonSummaryFor(result);
 assert.equal(s.timestamps,6);
 assert.equal(s.finitePairedDifferences,2,'only finite deltas count as paired');
 assert.equal(s.missingLeft,1);assert.equal(s.missingRight,1);
 assert.equal(s.nonComparablePairs,2,'both sides present without a finite delta is non-comparable');
 assert.equal(s.minDifference,0);assert.equal(s.maxDifference,1);
 assert.equal(s.unit,'km/h','the unit is carried from the definition, never invented');
 assert.equal(s.clockDomain,'MONOTONIC_MS');assert.equal(s.alignment,'EXACT_TIMESTAMP');
 assert.equal(s.acceptance,'NOT RUN','the summary states no acceptance verdict');
 const empty=comparisonSummaryFor({rows:[],definition:{unit:null,clockDomain:null},alignment:null});
 assert.deepEqual({t:empty.timestamps,min:empty.minDifference,max:empty.maxDifference},{t:0,min:null,max:null});
 assert.equal(empty.finitePairedDifferences+empty.missingLeft+empty.missingRight+empty.nonComparablePairs,0);
 // Populations are a partition of the rows the caller supplied: nothing is counted twice in a way
 // that loses a row, and a null delta with one side missing is not also a non-comparable pair.
 assert.equal(s.finitePairedDifferences+s.nonComparablePairs,4);
 assert.equal(s.missingLeft+s.missingRight,2);
});

test('lineSpans indexes every line of a document without inventing or dropping a character',()=>{
 assert.deepEqual(lineSpans(''),[{start:0,end:0}],'an empty document is one empty line');
 assert.deepEqual(lineSpans('a'),[{start:0,end:1}]);
 assert.deepEqual(lineSpans('a\nb'),[{start:0,end:1},{start:2,end:3}]);
 assert.deepEqual(lineSpans('a\n'),[{start:0,end:1},{start:2,end:2}],'a trailing newline opens an empty last line');
 assert.deepEqual(lineSpans('a\r\nb'),[{start:0,end:1},{start:3,end:4}],'the CR of a CRLF pair is outside the span');
 assert.deepEqual(lineSpans('\n'),[{start:0,end:0},{start:1,end:1}]);
 // Independent derivation: split on LF, drop a trailing CR except on the final piece, walk offsets.
 for(const doc of ['','\r','\r\n','a\r\nb\r\n','x\n\n\ny','one\ntwo\nthree\n','last-no-newline','\n\n']){
  const pieces=doc.split('\n'),expected=[];let pos=0;
  pieces.forEach((piece,index)=>{
   const trimmed=piece.endsWith('\r')&&index<pieces.length-1?piece.length-1:piece.length;
   expected.push({start:pos,end:pos+trimmed});pos+=piece.length+1;
  });
  assert.deepEqual(lineSpans(doc),expected,JSON.stringify(doc));
 }
 // Bounds: every span stays inside the document and never inverts, on CRLF and LF mixes alike.
 for(const doc of ['a','a\n','a\r\n','\n','\n\n\n','ab\ncd\nef','a\r\nb\nc']){
  const spans=lineSpans(doc);
  assert.equal(spans.at(-1).end,doc.length,'the last span reaches the document end');
  for(const s of spans){assert.ok(s.end>=s.start,'a span never ends before it starts');assert.ok(s.end<=doc.length,'a span stays inside the document');}
 }
});

/* PRD-090 impact / PRD-253 coupling census (slice 2, 2026-12-25, tests only — no product file is
   touched here). The row's stated impact is that "repeated id lookups mean a renamed element fails at
   interaction time rather than at load". That is only true if the ids currently resolve at all, so this
   is the measurement that answers it: studio/app.mjs reads 565 distinct literal element ids, every one
   of them is declared in the single shipped index.html document, and that document carries 1,002 id
   attributes with zero duplicates. The gate below turns that measured fact into a load-time tripwire
   without a browser: renaming or deleting an element the composition root looks up now fails a Node
   test instead of a click. The PRD-253 part is the coupling this documents — the per-page census at
   this base is vehicle 179, measurement 139, software 84, project 67, requirements 75, verification 65,
   simulation 70, architecture 55, diagnostics 34, hardware 7, assistant 1, with 226 ids outside every
   data-page section, so roughly a fifth of the element surface is shared shell that no per-page split
   of the document can move. The exact counts are recorded in comments rather than asserted because
   asserting them would invent a bound nobody owns; the assertions below are invariants. */
test('every element id the composition root looks up statically is declared in the shipped document',()=>{
 const app=read('studio/app.mjs'),html=read('index.html');
 const looked=new Set();
 for(const m of app.matchAll(/\$\(\s*'([^']+)'\s*\)/g))looked.add(m[1]);
 for(const m of app.matchAll(/getElementById\(\s*'([^']+)'\s*\)/g))looked.add(m[1]);
 assert.ok(looked.size>=500,'the extractor must reach the lookup sites; measured '+looked.size);
 const htmlIds=new Set([...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]));
 assert.ok(htmlIds.size>=900,'the document must be read whole; measured '+htmlIds.size);
 assert.deepEqual([...looked].filter(id=>!htmlIds.has(id)),[],
  'studio/app.mjs looks up an element id that index.html does not declare');
 // A template-literal prefix is not a lookup: the composition root mints ids at runtime from these.
 const minted=new Set([...app.matchAll(/\.id\s*=\s*'([^']+)'/g)].map(m=>m[1]));
 assert.deepEqual([...minted].sort(),['panel-','requires-','tab-','traceDialogTitle'],
  'only these id literals are assigned inside studio/app.mjs');
});

test('the single shipped document has no duplicate element ids at this base [PRD-253]',()=>{
 const html=read('index.html');
 const seen=new Set(),duplicates=new Set();
 for(const m of html.matchAll(/\sid="([^"]+)"/g)){if(seen.has(m[1]))duplicates.add(m[1]);seen.add(m[1])}
 assert.deepEqual([...duplicates],[],'a duplicated id makes one of the two lookups ambiguous');
 assert.equal(new Set([...html.matchAll(/data-page="([a-z]+)"/g)].map(m=>m[1])).size,11,
  'the document ships eleven page surfaces behind one router');
});
