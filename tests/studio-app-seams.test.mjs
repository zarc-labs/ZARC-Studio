// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Non-browser coverage for the studio composition-root seams [PRD-087].
// studio/app.mjs has no exports and runs DOM and storage side effects at module scope, so
// none of its logic is reachable from a Node test. Five DOM-free, argument-only helpers now
// live in studio/analysis.mjs and are imported back by the composition root; this file is the
// proof that they are importable without a document, and that the move kept the behaviour the
// shell renders. No rendered DOM, no screenshot and no browser journey is asserted here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hasScratch,describeEcuImpact,componentMatches,describeAllocation,sameDock} from '../studio/analysis.mjs';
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
