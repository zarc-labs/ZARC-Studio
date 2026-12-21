/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual simulation lab end-to-end suite. Walks the full use-case chain of the
// lab surface with seeded random test data (deterministic per fixed base seed,
// so every run re-exercises fresh structures while the suite stays byte-stable):
//
//  UC1  author -> validate -> run -> verdict on randomly mutated scenario
//       documents, with the engine's aggregation rules re-derived independently
//  UC1b composition journeys (an included child scenario merging under prefixes)
//  UC2  rejection discipline: every validator refusal path a seeded mutation can hit
//  UC3  the mounted editor/fidelity/fault panel UI journeys (validate, run,
//       model picker rebuild, admitted/rejected status transitions, stale-state reset)
//  UC4  fidelity journeys across all five dynamics models plus published-limit boundaries
//  UC5  fault-injection journeys over the closed inventory in both confinement contexts
//  UC6  co-simulation journeys: admitted ticks, drift accounting, budgets, timebase conversion
//  UC7  domain-layer journeys: template project -> scenario recording -> recorder round-trip
//
// HONESTY: every assertion below is about deterministic simulated engines in
// Node. None of it is browser verification, physical qualification, acceptance
// or conformance; the suites keep asserting the engines' own honesty labels
// rather than restating them.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRandom,installStandInDom,byAttribute,byText,walk} from './e2e-dom.mjs';
import {validateScenarioDocument,SCENARIO_SCHEMA,SCENARIO_LIMITS} from '../../lab/scenario-document.mjs';
import {runScenario,SCENARIO_RUN_SCHEMA} from '../../lab/scenario-simulation.mjs';
import {evaluateDynamics,dynamicsCatalog,createCoSimulation,convertTimebase,validateFaultInjection,FAULT_CONTEXTS,DYNAMICS_MODELS} from '../../lab/simulation-fidelity.mjs';
import {mountVirtualSimulation,VIRTUAL_SIMULATION_LABELS,REFERENCE_SCENARIO_FIXTURE,REFERENCE_FAULT_DECLARATION} from '../../studio/virtual-simulation.mjs';
import {COMPONENTS,CONNECTIONS,FAULT_LIMITS} from '../../lab/virtual-hardware.mjs';
import {Project,template,scenario,Recorder,availability,architectures} from '../../lab/domain.mjs';

const clone=x=>JSON.parse(JSON.stringify(x));
const BASE_SEED=20261221;
const seeds=Array.from({length:12},(_,i)=>(BASE_SEED+i*104729)>>>0);
const FIXTURE=JSON.parse(REFERENCE_SCENARIO_FIXTURE);
const catalog=dynamicsCatalog();

// --- UC1: seeded random scenario documents ------------------------------------

/** A style-free random scenario built by mutating the committed fixture strictly
 * inside the validator's published limits: every field below is chosen so the
 * document validates by construction, while the exercised structures differ per
 * seed (actors, controllers, triggers, actions, criteria, traffic rules). */
function randomScenario(seed){
 const rnd=createRandom(seed);
 const doc=clone(FIXTURE);
 doc.id='lab-'+rnd.int(10000,99999);
 doc.seed=rnd.int(0,0xffffffff);
 doc.durationMs=12000+rnd.int(0,48)*100;
 for(const wp of doc.actors[0].controller.waypoints)wp.x+=rnd.int(-3,3);
 doc.actors[1].spawn.x=Number((doc.actors[1].spawn.x+rnd.float(-1,1)).toFixed(2));
 doc.actors[1].spawn.y=Number((doc.actors[1].spawn.y+rnd.float(-1,1)).toFixed(2));
 doc.trafficRules={speedLimits:rnd.chance(0.8),signalCompliance:rnd.chance(0.8),minHeadwayM:Number(rnd.float(0.5,5).toFixed(2))};
 if(rnd.chance(0.5))doc.randomization={speedVarianceRatio:Number(rnd.float(0,0.5).toFixed(3))};
 const probeMax=rnd.int(1,10);
 doc.parameters.probePar={default:rnd.int(0,probeMax),min:0,max:probeMax};
 doc.triggers.push({id:'t-rnd-time',kind:'time',atMs:rnd.int(0,doc.durationMs),once:true});
 doc.events.push({id:'e-rnd-time',triggerId:'t-rnd-time',actions:[{kind:'set-parameter',name:'probePar',value:rnd.int(0,probeMax)}]});
 if(rnd.chance(0.7)){
  doc.triggers.push({id:'t-rnd-speed',kind:'actor-speed',actorId:'ego',operator:rnd.pick(['<=','>=','==']),value:rnd.int(0,10),once:true});
  doc.events.push({id:'e-rnd-speed',triggerId:'t-rnd-speed',actions:[{kind:'set-actor-speed',actorId:'ego',value:rnd.int(0,33)}]});
 }
 if(rnd.chance(0.6)){
  doc.triggers.push({id:'t-rnd-signal',kind:'signal-state',signalId:'main:light1',state:rnd.pick(['red','green','yellow']),once:false});
  doc.events.push({id:'e-rnd-signal',triggerId:'t-rnd-signal',if:{kind:'actor-speed',actorId:'ego',operator:'>=',value:0},
   actions:[{kind:'set-signal-state',signalId:'main:light1',state:'green'}],repeatEveryMs:2000});
 }
 if(rnd.chance(0.8))doc.actors.push({id:'follow',kind:'vehicle',
  controller:{type:'car-following',leadActorId:'ego',desiredSpeedMps:Number(rnd.float(0,33).toFixed(1)),minGapM:Number(rnd.float(0.5,10).toFixed(1)),
   maxAccelMps2:Number(rnd.float(0.1,8).toFixed(1)),maxDecelMps2:Number(rnd.float(0.5,10).toFixed(1))},
  spawn:{x:-8,y:0,heading:0,speed:0},roadId:'main',laneId:'lane-0'});
 if(rnd.chance(0.5))doc.actors.push({id:'cycler',kind:'cyclist',
  controller:{type:'pattern',from:[30,-2],to:[30,6],speedMps:Number(rnd.float(0.5,6).toFixed(1)),pauseMs:rnd.int(0,10000)},
  spawn:{x:30,y:-2,heading:0}});
 if(rnd.chance(0.4))doc.actors.push({id:'observer',kind:'pedestrian',controller:{type:'standstill'},spawn:{x:-5,y:-5,heading:0}});
 for(const criterion of doc.passFailCriteria){
  if(criterion.id==='c-ego')criterion.value=rnd.int(0,60);
  if(criterion.id==='c-arr')criterion.value=rnd.int(6000,20000);
 }
 if(doc.actors.some(a=>a.id==='follow'))doc.passFailCriteria.push({id:'c-follow',metric:'final-x',actorId:'follow',operator:'>=',value:-500,unit:'m'});
 if(doc.actors.some(a=>a.id==='cycler'))doc.passFailCriteria.push({id:'c-cyclist',metric:'max-speed',actorId:'cycler',operator:'<=',value:33,unit:'m/s'});
 doc.expectedOutcomes.push({id:'o-rnd',statement:'Randomized journey outcome: every actor keeps its declared bounds.',criterionId:null});
 doc.termination={atMs:12000};
 return doc;
}

/** Re-derive the engine's verdict aggregation from the results it reported, so
 * the journey asserts the rule rather than a memorised outcome. */
function assertAggregation(results){
 const expected=results.some(r=>r.status==='FAIL')?'FAIL':results.some(r=>r.status==='NOT RUN')?'NOT RUN':'PASS';
 return expected;
}

for(let i=0;i<seeds.length;i++){
 test(`UC1 seeded journey ${i}: author -> validate -> run -> verdict`,()=>{
  const doc=randomScenario(seeds[i]);
  const normalized=validateScenarioDocument(doc);
  assert.equal(normalized.id,doc.id);
  assert.equal(normalized.seed,doc.seed);
  assert.equal(normalized.durationMs,doc.durationMs);
  const report=runScenario(normalized);
  assert.equal(report.schema,SCENARIO_RUN_SCHEMA);
  assert.equal(report.sourceKind,'simulated');
  assert.match(report.classification,/NOT PHYSICAL SIMULATION/);
  assert.equal(report.scenarioId,doc.id);
  assert.equal(report.seed,doc.seed);
  assert.equal(report.plannedDurationMs,doc.durationMs);
  assert.ok(report.engineSteps>=1&&report.engineSteps<=Math.ceil(doc.durationMs/100)+2,'the run stays inside the step budget');
  assert.equal(report.terminated,true);
  assert.equal(report.terminationReason,'time-limit');
  assert.ok(report.actualTimeMs<=doc.durationMs);
  assert.equal(report.limitations.length,3);
  const again=runScenario(normalized);
  assert.deepEqual(again,report,'the same seeded document replays byte-identically');
  const verdict=report.verdict;
  assert.ok(verdict&&Array.isArray(verdict.results)&&verdict.results.length>=1);
  assert.equal(verdict.status,assertAggregation(verdict.results));
  for(const result of verdict.results){
   assert.ok(['<=','>=','=='].includes(result.operator));
   if(result.status==='NOT RUN')assert.equal(result.actual,null,'an unmeasured criterion reports a null actual');
   else{
    assert.equal(typeof result.actual,'number');
    const held=result.operator==='<='?result.actual<=result.value:result.operator==='>='?result.actual>=result.value:result.actual===result.value;
    assert.equal(result.status,held?'PASS':'FAIL','criterion '+result.id+' status follows its operator');
   }
  }
  assert.deepEqual(Object.keys(report.metrics.global).sort(),['collisions','headway','signal-violations','speed-limit-violations']);
  for(const actor of normalized.actors)assert.ok(report.metrics.actors[actor.id],'metrics cover actor '+actor.id);
  assert.ok(Array.isArray(report.events)&&Array.isArray(report.violations));
  assert.ok(Array.isArray(report.series)&&report.series.length>0);
  for(const violation of report.violations)assert.equal(typeof violation.timeMs,'number');
 });
}

test('UC1 a random document with randomization variance still replays identically',()=>{
 const rnd=createRandom(BASE_SEED);
 const doc=randomScenario(BASE_SEED);
 doc.randomization={speedVarianceRatio:0.5};
 const normalized=validateScenarioDocument(doc);
 const first=runScenario(normalized,{seed:rnd.int(0,0xffffffff)});
 const second=runScenario(normalized,{seed:first.seed});
 assert.equal(second.scenarioId,doc.id);
 assert.equal(JSON.stringify(second.verdict),JSON.stringify(first.verdict),'a fixed seed reproduces the verdict');
});

// --- UC1b: composition journeys ---------------------------------------------------

test('UC1b composition journey: an included child scenario merges under prefixed identifiers',()=>{
 const parent=clone(FIXTURE);
 const child={schema:SCENARIO_SCHEMA,version:1,id:'child-watch',name:'Seeded child watcher',seed:7,durationMs:12000,
  actors:[{id:'watcher',kind:'pedestrian',controller:{type:'standstill'},spawn:{x:4,y:4}}],
  termination:{atMs:12000},
  passFailCriteria:[{id:'c-child',metric:'final-x',actorId:'watcher',operator:'<=',value:10,unit:'m'}]};
 parent.composition={includes:[child]};
 const normalized=validateScenarioDocument(parent);
 assert.equal(normalized.composition.length,1);
 assert.equal(normalized.composition[0].sourceId,'child-watch');
 assert.equal(normalized.composition[0].actors,1);
 assert.ok(normalized.actors.some(a=>a.id==='inc0-watcher'));
 const merged=normalized.passFailCriteria.find(c=>c.id==='inc0-c-child');
 assert.ok(merged&&merged.actorId==='inc0-watcher','the child criterion is prefixed along with the child actor it points at');
 const report=runScenario(normalized);
 const result=report.verdict.results.find(r=>r.id==='inc0-c-child');
 assert.ok(result,'the merged criterion is assessed');
 assert.equal(result.status,'PASS','a standstill child actor never moves past its bound');
 assert.ok(report.verdict.results.some(r=>r.id==='c-sig'),'the parent criteria survive the merge');
});

test('UC1b composition refuses a child that merges signal references or collides identifiers',()=>{
 const withSignals=clone(FIXTURE);
 withSignals.composition={includes:[{schema:SCENARIO_SCHEMA,version:1,id:'child-sig',name:'Child with signals',seed:3,durationMs:12000,
  world:{roads:[{id:'childroad',lengthM:10,lanes:[{id:'c0',index:0,direction:'positive',speedLimitMps:5,widthM:3.5}],
   geometry:{points:[[0,0,0],[10,0,0]]},
   signals:[{id:'c-light',type:'traffic-light',s:5,schedule:[{fromMs:0,state:'red'}]}]}]},
  actors:[{id:'w',kind:'pedestrian',controller:{type:'crossing',target:[5,1],speedMps:1},spawn:{x:5,y:0}}],
  triggers:[{id:'t-sig',kind:'signal-state',signalId:'childroad:c-light',state:'red'}],
  termination:{atMs:12000},
  passFailCriteria:[{id:'c-w',metric:'final-x',actorId:'w',operator:'<=',value:10}]}]};
 assert.throws(()=>validateScenarioDocument(withSignals),/cannot merge signal references/);
 const colliding=clone(FIXTURE);
 colliding.actors.push({id:'inc0-watch',kind:'pedestrian',controller:{type:'standstill'},spawn:{x:0,y:0}});
 colliding.composition={includes:[{schema:SCENARIO_SCHEMA,version:1,id:'child-collide',name:'Colliding child',seed:3,durationMs:12000,
  actors:[{id:'watch',kind:'pedestrian',controller:{type:'standstill'},spawn:{x:0,y:0}}],
  termination:{atMs:12000},
  passFailCriteria:[{id:'c-ego',metric:'final-x',actorId:'watch',operator:'<=',value:1}]}]};
 assert.throws(()=>validateScenarioDocument(colliding),/merged identifier collides/);
});

// --- UC2: rejection discipline ---------------------------------------------------------

const REJECTIONS=[
 {name:'duration is not a multiple of the engine step',mut:d=>{d.durationMs=12050;},pattern:/durationMs/},
 {name:'seed beyond uint32',mut:d=>{d.seed=2**32;},pattern:/seed/},
 {name:'unknown top-level field',mut:d=>{d.bogus=1;},pattern:/unknown field/},
 {name:'duplicate actor id',mut:d=>{d.actors.push(clone(d.actors[0]));},pattern:/duplicate actor/},
 {name:'trigger for an unknown actor',mut:d=>{d.triggers.push({id:'t-ghost',kind:'actor-speed',actorId:'ghost',operator:'<=',value:1});},pattern:/unknown actor/},
 {name:'criterion with an unsupported metric',mut:d=>{d.passFailCriteria.push({id:'c-bad',metric:'teleportation',operator:'<=',value:1});},pattern:/unsupported metric/},
 {name:'actor metric without its actorId',mut:d=>{d.passFailCriteria.push({id:'c-noid',metric:'final-x',operator:'<=',value:1});},pattern:/is required/},
 {name:'signal schedule is not strictly increasing',mut:d=>{d.world.roads[0].signals[0].schedule=[{fromMs:5000,state:'green'},{fromMs:5000,state:'red'}];},pattern:/strictly increasing/},
 {name:'event referencing an unknown trigger',mut:d=>{d.events.push({id:'e-ghost',triggerId:'t-ghost',actions:[]});},pattern:/unknown trigger/},
 {name:'set-parameter for an unknown name',mut:d=>{d.events.push({id:'e-badp',atMs:1000,actions:[{kind:'set-parameter',name:'nope',value:1}]});},pattern:/known parameter/},
 {name:'set-signal-state for an unknown signal',mut:d=>{d.events.push({id:'e-bads',atMs:1000,actions:[{kind:'set-signal-state',signalId:'main:ghost',state:'green'}]});},pattern:/known signal/},
 {name:'termination with no condition',mut:d=>{d.termination={};},pattern:/at least one/},
 {name:'waypoint times that do not increase',mut:d=>{d.actors[0].controller.waypoints[1].tMs=0;},pattern:/strictly increase/},
 {name:'car-following with an unknown lead',mut:d=>{d.actors.push({id:'follower',kind:'vehicle',controller:{type:'car-following',leadActorId:'nobody',desiredSpeedMps:5,minGapM:2,maxAccelMps2:2,maxDecelMps2:4},spawn:{x:-5,y:0}});},pattern:/unknown actor/},
 {name:'trajectory speed beyond the published limit',mut:d=>{d.actors[0].controller.speedMps=40;},pattern:/speedMps/},
 {name:'more actors than the limit admits',mut:d=>{for(let i=0;i<SCENARIO_LIMITS.actors;i++)d.actors.push({id:'extra'+i,kind:'pedestrian',controller:{type:'standstill'},spawn:{x:i,y:0}});},pattern:/requires 1–32/},
 {name:'minHeadway below the published floor',mut:d=>{d.trafficRules.minHeadwayM=0.1;},pattern:/minHeadwayM/},
 {name:'actor-speed trigger value beyond its range',mut:d=>{d.triggers.push({id:'t-fast',kind:'actor-speed',actorId:'ego',operator:'<=',value:41});},pattern:/0–40/},
 {name:'actor-arrived radius beyond its range',mut:d=>{d.triggers.push({id:'t-wide',kind:'actor-arrived',actorId:'ego',x:0,y:0,radiusM:51});},pattern:/radiusM/},
 {name:'parameter default outside its own band',mut:d=>{d.parameters.crossingDone={default:5,min:0,max:1};},pattern:/min <= default <= max/},
 {name:'waypoint beyond the world extent',mut:d=>{d.actors[0].controller.waypoints[0].x=501;},pattern:/finite/},
 {name:'event with neither schedule, trigger nor condition',mut:d=>{d.events.push({id:'e-orphan',actions:[]});},pattern:/requires atMs/},
];
for(const rejection of REJECTIONS){
 test(`UC2 rejects: ${rejection.name}`,()=>{
  const doc=clone(FIXTURE);
  rejection.mut(doc);
  assert.throws(()=>validateScenarioDocument(doc),rejection.pattern);
 });
}

// --- UC3: mounted panel UI journeys ------------------------------------------------------

function mountPanel(){
 const {doc,restore}=installStandInDom();
 const handle=mountVirtualSimulation(doc.createElement('div'),{ownerDocument:doc});
 return {handle,doc,restore};
}
function panelStatus(handle){
 return walk(handle.element).find(node=>node.tagName==='PRE'&&!node.attributes['data-vsim']);
}

test('UC3 editor panel journey: run, edit, validate, re-run, and refuse invalid input',()=>{
 const {handle,restore}=mountPanel();
 try{
  const editor=byAttribute(handle.element,'data-scenario-editor','json')[0];
  assert.ok(editor,'the editor textarea is mounted');
  assert.equal(JSON.parse(editor.value).id,'w2-urban-intersection');
  const status=panelStatus(handle);
  const validateButton=byText(handle.element,'Validate')[0];
  const runButton=byText(handle.element,'Run (simulated)')[0];
  assert.ok(validateButton&&runButton);
  const timeline=handle.panel.element.children.find(node=>node.tagName==='UL');
  assert.equal(timeline.children.length,handle.panel.model.document.actors.length,'one timeline track per actor');
  for(const item of timeline.children)assert.match(item.textContent,/segments/);

  runButton.click();
  assert.match(status.textContent,/Run (PASS|FAIL|NOT RUN) — time-limit/);
  assert.equal(byAttribute(handle.element,'data-vsim','scenario-status')[0].textContent,'RUN COMPLETE');

  const mutated=randomScenario(BASE_SEED);
  editor.value=JSON.stringify(mutated,null,2);
  validateButton.click();
  assert.equal(status.textContent,'Valid scenario '+mutated.id);
  assert.equal(handle.panel.model.document.id,mutated.id);
  assert.equal(timeline.children.length,mutated.actors.length,'the timeline rebuilds for the edited actors');
  runButton.click();
  assert.match(status.textContent,/Run (PASS|FAIL|NOT RUN) — time-limit/);
  const rendered=byAttribute(handle.element,'data-vsim','scenario-report')[0].textContent;
  assert.ok(rendered.includes('SCENARIO ID: '+mutated.id),'the rendered report follows the edited document');
  assert.ok(rendered.includes('SEED: '+mutated.seed));

  editor.value='{"schema":"broken","durationMs":"twelve seconds"}';
  validateButton.click();
  assert.match(status.textContent,/^Invalid: /);
  runButton.click();
  assert.match(status.textContent,/^Invalid: /);
  assert.equal(handle.panel.model.document.id,mutated.id,'a rejected edit leaves the last valid document in place');

  editor.value='not json at all';
  validateButton.click();
  assert.match(status.textContent,/Enter valid JSON/);
 } finally {restore();}
});

test('UC3 fidelity panel journey: the model picker rebuilds controls and Evaluate admits or rejects',()=>{
 const {handle,restore}=mountPanel();
 try{
  const picker=byAttribute(handle.element,'data-vsim','dynamics-model')[0];
  assert.equal(picker.value,'tire','the picker opens on the first published model');
  const evaluateButton=byAttribute(handle.element,'data-vsim','evaluate')[0];
  const status=byAttribute(handle.element,'data-vsim','fidelity-status')[0];
  const result=byAttribute(handle.element,'data-vsim','fidelity-result')[0];
  assert.equal(status.textContent,'NOT RUN');
  for(const entry of catalog.models){
   picker.value=entry.id;
   picker.dispatch('change');
   const paramNodes=walk(handle.element).filter(node=>Object.hasOwn(node.attributes,'data-vsim-parameter'));
   assert.deepEqual(paramNodes.map(node=>node.attributes['data-vsim-parameter']),Object.keys(entry.parameters),entry.id+' exposes exactly its published parameters');
   const inputNodes=walk(handle.element).filter(node=>Object.hasOwn(node.attributes,'data-vsim-input'));
   assert.deepEqual(inputNodes.map(node=>node.attributes['data-vsim-input']),Object.keys(entry.inputs),entry.id+' exposes exactly its published inputs');
   assert.equal(status.textContent,'NOT RUN','rebuilding the model resets the status');
   assert.equal(result.textContent,'NOT RUN','rebuilding the model clears any stale result');
   const safe=safeSample(entry);
   for(const [key,value] of Object.entries(safe.parameters))byAttribute(handle.element,'data-vsim-parameter',key)[0].value=String(value);
   for(const [key,value] of Object.entries(safe.inputs))byAttribute(handle.element,'data-vsim-input',key)[0].value=String(value);
   evaluateButton.click();
   assert.equal(status.textContent,'ADMITTED',entry.id+' admits its safe sample through the UI');
   const parsed=JSON.parse(result.textContent);
   assert.equal(parsed.schema,'zarc-studio.dynamics-result/1');
   assert.equal(parsed.fidelity,'declarative-educational');
  }
  picker.value='tire';
  picker.dispatch('change');
  byAttribute(handle.element,'data-vsim-input','slipAngle')[0].value='0.5';
  evaluateButton.click();
  assert.match(status.textContent,/REJECTED: Input outside published limits: slipAngle/);
  assert.equal(result.textContent,'NOT RUN','a rejected evaluation leaves no stale result behind');
 } finally {restore();}
});

test('UC3 fault panel journey: validate, refuse a host target, and enforce isolated-fixture authorization',()=>{
 const {handle,restore}=mountPanel();
 try{
  const faultJson=byAttribute(handle.element,'data-vsim','fault-json')[0];
  assert.equal(faultJson.value,REFERENCE_FAULT_DECLARATION);
  const contextPicker=byAttribute(handle.element,'data-vsim','fault-context')[0];
  assert.equal(contextPicker.value,FAULT_CONTEXTS[0],'the default confinement is the fail-safe virtual-simulation context');
  const validateButton=byAttribute(handle.element,'data-vsim','validate-fault')[0];
  const status=byAttribute(handle.element,'data-vsim','fault-status')[0];
  const result=byAttribute(handle.element,'data-vsim','fault-result')[0];
  assert.equal(status.textContent,'NOT RUN');
  validateButton.click();
  assert.equal(status.textContent,'ADMITTED');
  assert.match(result.textContent,/"admitted": true/);
  assert.match(result.textContent,/"confinement": "virtual-simulation"/);

  faultJson.value=JSON.stringify({schema:'zarc-studio.fault-injection/1',target:'host-bridge',kind:'stale',durationTicks:10});
  validateButton.click();
  assert.match(status.textContent,/REJECTED: .*outside the synthetic inventory/);
  assert.equal(result.textContent,'NOT RUN','a refused declaration leaves no stale decision behind');

  contextPicker.value='isolated-fixture';
  faultJson.value=REFERENCE_FAULT_DECLARATION;
  validateButton.click();
  assert.match(status.textContent,/REJECTED: .*independent authorization/);
  assert.equal(result.textContent,'NOT RUN');
  faultJson.value=JSON.stringify({schema:'zarc-studio.fault-injection/1',target:'battery',kind:'shutdown',durationTicks:5,authorization:{state:'granted',grantId:'grant-ui-1'}});
  validateButton.click();
  assert.equal(status.textContent,'ADMITTED');
  assert.match(result.textContent,/"confinement": "isolated-fixture"/);
 } finally {restore();}
});

// --- UC4: fidelity engine journeys ---------------------------------------------------------

/** A per-model sample that is admitted by construction: parameters inside their
 * published bands and inputs that respect each model's domain checks. */
function safeSample(entry){
 const parameters={};
 for(const [key,limit] of Object.entries(entry.parameters)){
  if(key==='socFloor')parameters[key]=limit.min;
  else if(key==='peakEfficiency')parameters[key]=0.8;
  else parameters[key]=Number(((limit.min+limit.max)/2).toFixed(4));
 }
 const inputs={};
 switch(entry.id){
  case 'tire':
   inputs.slipAngle=0.1;
   inputs.verticalLoad=parameters.ratedLoad;
   break;
  case 'suspension':
   Object.assign(parameters,{springRate:5000,damping:100,sprungMass:2000,unsprungMass:400});
   Object.assign(inputs,{roadDisplacement:0.05,bodyVelocity:0.5,bodyDisplacement:0.05,dtMs:10});
   break;
  case 'powertrain':
   parameters.maxTorque=Math.max(20,parameters.maxTorque);
   parameters.maxSpeedRpm=Math.max(1000,parameters.maxSpeedRpm);
   inputs.requestedTorque=Math.min(500,parameters.maxTorque);
   inputs.speedRpm=Math.min(3000,parameters.maxSpeedRpm);
   break;
  case 'energy':
   inputs.demandedKwh=5;
   inputs.currentSoc=Number(((parameters.socFloor+0.6)/2).toFixed(4));
   break;
  case 'thermal':
   Object.assign(parameters,{capacityJPerK:100000,coolingWPerK:500});
   Object.assign(inputs,{ambientC:20,currentC:40,heatW:1000,dtMs:100});
   break;
  default:
   throw new Error('no safe sample for model '+entry.id);
 }
 return {parameters,inputs};
}

test('UC4 the catalog publishes five models with bounded limits and carried limitations',()=>{
 assert.equal(catalog.schema,'zarc-studio.dynamics-catalog/1');
 assert.equal(catalog.fidelity,'declarative-educational');
 assert.match(catalog.interpretation,/not physical qualification/);
 assert.equal(catalog.limitations.length,3);
 assert.deepEqual(catalog.models.map(entry=>entry.id),DYNAMICS_MODELS);
 for(const entry of catalog.models){
  assert.equal(entry.fidelity,'declarative-educational');
  assert.ok(entry.model.length>0);
  assert.ok(entry.unit.length>0);
  assert.ok(entry.published,'each model publishes its admission envelope');
  assert.equal(entry.limitations.length,3,'limitations are carried from the catalog, not restated');
  for(const spec of [...Object.values(entry.parameters),...Object.values(entry.inputs)]){
   assert.ok(Number.isFinite(spec.min)&&Number.isFinite(spec.max)&&spec.min<=spec.max);
   assert.ok(spec.unit.length>0);
  }
 }
});

for(const modelId of DYNAMICS_MODELS){
 test(`UC4 seeded fidelity journey: ${modelId}`,()=>{
  const entry=catalog.models.find(m=>m.id===modelId);
  let sample=null,result=null;
  for(let attempt=0;attempt<80&&!result;attempt++){
   const rnd=createRandom((BASE_SEED+attempt*7919)>>>0);
   const parameters={};
   for(const [key,limit] of Object.entries(entry.parameters))parameters[key]=Number(rnd.float(limit.min,limit.max).toFixed(4));
   const inputs={};
   for(const [key,limit] of Object.entries(entry.inputs))inputs[key]=Number(rnd.float(limit.min,limit.max).toFixed(4));
   if(modelId==='powertrain'){
    inputs.requestedTorque=Math.min(inputs.requestedTorque,parameters.maxTorque);
    inputs.speedRpm=Math.min(inputs.speedRpm,parameters.maxSpeedRpm);
   }
   if(modelId==='energy')inputs.currentSoc=Number((parameters.socFloor+(parameters.socCeiling-parameters.socFloor)*rnd.float(0.4,0.6)).toFixed(4));
   sample={parameters,inputs};
   try{result=evaluateDynamics(modelId,parameters,inputs);}catch(error){
    assert.match(String(error?.message??error),/published/,modelId+' only ever fails on its published boundary');
   }
  }
  assert.ok(result,`${modelId} found no admitted evaluation in 80 seeded samples`);
  assert.equal(result.schema,'zarc-studio.dynamics-result/1');
  assert.equal(result.fidelity,'declarative-educational');
  assert.match(result.interpretation,/not physical qualification/);
  assert.equal(result.unit,entry.unit);
  for(const [key,value] of Object.entries(result)){
   if(typeof value==='number')assert.ok(Number.isFinite(value),key+' stays finite');
  }
  const replay=evaluateDynamics(modelId,sample.parameters,sample.inputs);
  assert.deepEqual(replay,result,'the same admitted sample evaluates identically');
 });
}

test('UC4 published boundaries are admitted and anything beyond them is refused',()=>{
 const admitted=evaluateDynamics('tire',
  {corneringStiffness:200000,peakFriction:1.5,ratedLoad:20000},
  {slipAngle:0.35,verticalLoad:20000});
 assert.equal(admitted.forceCapN,30000);
 assert.equal(admitted.saturated,true);
 assert.equal(admitted.lateralForceN,30000,'beyond the friction circle the reported force stays on the cap');
 const minimum=evaluateDynamics('tire',
  {corneringStiffness:1000,peakFriction:0.1,ratedLoad:500},
  {slipAngle:-0.35,verticalLoad:0});
 assert.equal(minimum.forceCapN,0);
 assert.equal(minimum.saturated,true);
 assert.throws(()=>evaluateDynamics('tire',{corneringStiffness:999,peakFriction:1,ratedLoad:4000},{slipAngle:0,verticalLoad:4000}),/Parameter outside published limits: corneringStiffness/);
 assert.throws(()=>evaluateDynamics('tire',{corneringStiffness:1000,peakFriction:1,ratedLoad:4000},{slipAngle:0.36,verticalLoad:4000}),/Input outside published limits: slipAngle/);
 assert.throws(()=>evaluateDynamics('tire',{corneringStiffness:1000,peakFriction:1},{slipAngle:0,verticalLoad:4000}),/match the published set/);
 assert.throws(()=>evaluateDynamics('tire',{corneringStiffness:1000,peakFriction:1,ratedLoad:4000},{slipAngle:0}),/match the published set/);
 assert.throws(()=>evaluateDynamics('hovercraft',{corneringStiffness:1000,peakFriction:1,ratedLoad:4000},{slipAngle:0,verticalLoad:4000}),/Unknown dynamics model/);
 assert.throws(()=>evaluateDynamics('powertrain',{peakEfficiency:0.5,maxTorque:100,maxSpeedRpm:5000},{requestedTorque:200,speedRpm:1000}),/Powertrain request outside published limits/);
 assert.throws(()=>evaluateDynamics('energy',{capacityKwh:50,socFloor:0.2,socCeiling:0.9},{demandedKwh:5,currentSoc:0.1}),/State of charge outside the published band/);
});

// --- UC5: fault-injection journeys ---------------------------------------------------------

const INVENTORY=[
 ...['speed-sensor','temperature-sensor','voltage-sensor'].map(target=>({kind:'stale',target})),
 ...COMPONENTS.map(target=>({kind:'shutdown',target})),
 ...CONNECTIONS.map(c=>({kind:'interruption',target:c.id})),
];

test('UC5 every closed-inventory declaration is admitted in the virtual-simulation context',()=>{
 assert.ok(INVENTORY.length>=18,'the closed inventory covers sensors, components and connections');
 for(const {kind,target} of INVENTORY){
  const decision=validateFaultInjection({schema:'zarc-studio.fault-injection/1',target,kind,durationTicks:10},{context:'virtual-simulation'});
  assert.equal(decision.schema,'zarc-studio.fault-injection-decision/1');
  assert.equal(decision.admitted,true);
  assert.equal(decision.confinement,'virtual-simulation');
  assert.equal(decision.target,target);
  assert.equal(decision.kind,kind);
  assert.match(decision.interpretation,/no host, network or real device/);
 }
 const replay=validateFaultInjection({schema:'zarc-studio.fault-injection/1',target:'battery',kind:'shutdown',durationTicks:FAULT_LIMITS.durationTicks},{context:'virtual-simulation'});
 assert.equal(replay.durationTicks,FAULT_LIMITS.durationTicks,'the maximum published duration is admitted');
});

test('UC5 isolated-fixture requires independent authorization and stays confined',()=>{
 const declaration={schema:'zarc-studio.fault-injection/1',target:'battery',kind:'shutdown',durationTicks:5};
 assert.throws(()=>validateFaultInjection(declaration,{context:'isolated-fixture'}),/independent authorization/);
 assert.throws(()=>validateFaultInjection({...declaration,authorization:{state:'pending',grantId:'g1'}},{context:'isolated-fixture'}),/independent authorization/);
 assert.throws(()=>validateFaultInjection({...declaration,authorization:{state:'granted',grantId:''}},{context:'isolated-fixture'}),/independent authorization/);
 assert.throws(()=>validateFaultInjection({...declaration,authorization:{state:'granted'}},{context:'isolated-fixture'}),/independent authorization/);
 const admitted=validateFaultInjection({...declaration,authorization:{state:'granted',grantId:'grant-1'}},{context:'isolated-fixture'});
 assert.equal(admitted.confinement,'isolated-fixture');
 assert.equal(admitted.admitted,true);
 assert.throws(()=>validateFaultInjection({...declaration,authorization:{state:'granted',grantId:'g'}},{context:'virtual-simulation'}),/does not carry fixture authorization/);
});

test('UC5 declarations outside the closed inventory or the published shape are refused',()=>{
 const reference={schema:'zarc-studio.fault-injection/1',durationTicks:10};
 const refusals=[
  [{...reference,target:'host-bridge',kind:'stale'},/outside the synthetic inventory/],
  [{...reference,target:'real-vehicle-bus',kind:'shutdown'},/outside the synthetic inventory/],
  [{...reference,target:'network-gateway',kind:'interruption'},/outside the synthetic inventory/],
  [{...reference,target:'hardware-bridge-7',kind:'shutdown'},/outside the synthetic inventory/],
  [{...reference,target:'relay',kind:'stale'},/closed virtual fixture inventory/],
  [{...reference,target:'battery',kind:'stale'},/closed virtual fixture inventory/],
  [{...reference,target:'relay',kind:'interruption'},/closed virtual fixture inventory/],
  [{...reference,target:'speed-sensor',kind:'reboot'},/Unknown fault kind/],
  [{...reference,target:'speed-sensor',kind:'stale',durationTicks:0},/duration outside published limits/],
  [{...reference,target:'speed-sensor',kind:'stale',durationTicks:FAULT_LIMITS.durationTicks+1},/duration outside published limits/],
  [{...reference,target:'speed-sensor',kind:'stale',durationTicks:2.5},/duration outside published limits/],
  [{...reference,target:'speed-sensor',kind:'stale',schema:'zarc-studio.fault-injection/2'},/Invalid fault injection schema/],
  [{...reference,target:'speed-sensor',kind:'stale',note:'extra'},/Invalid fault injection declaration/],
  [{schema:'zarc-studio.fault-injection/1',target:'speed-sensor',kind:'stale'},/Invalid fault injection declaration/],
  [{...reference,target:'',kind:'stale'},/Invalid fault target|outside the synthetic inventory/],
 ];
 for(const [declaration,pattern] of refusals){
  assert.throws(()=>validateFaultInjection(declaration,{context:'virtual-simulation'}),pattern);
 }
 assert.throws(()=>validateFaultInjection({...reference,target:'speed-sensor',kind:'stale'},{context:'the-host'}),/confinement context/);
 assert.throws(()=>validateFaultInjection({...reference,target:'speed-sensor',kind:'stale'},{context:'production'}),/confinement context/);
});

// --- UC6: co-simulation journeys ------------------------------------------------------------

function makeProvider(label){
 const provider={ticks:0,closeCalls:0,
  reset(){provider.ticks=0;},
  step(){provider.ticks++;},
  snapshot(){return {label,ticks:provider.ticks};},
  close(){provider.closeCalls++;}};
 return provider;
}

test('UC6 seeded co-simulation journeys: admitted ticks, drift accounting and lifecycle',()=>{
 for(let i=0;i<6;i++){
  const rnd=createRandom((BASE_SEED+i*6151)>>>0);
  const timebaseMs=rnd.pick([25,50]);
  const masterStepMs=timebaseMs*rnd.int(1,4);
  const count=rnd.int(1,4);
  const providers=[],participants=[];
  for(let j=0;j<count;j++){
   const provider=makeProvider('node-'+j);
   providers.push(provider);
   participants.push({id:'node-'+j,clockDomain:'co-sim',timebaseMs,provider});
  }
  const co=createCoSimulation({participants,masterStepMs,maxDriftMs:0,syncPolicy:'strict',maxTicks:500});
  const ready=co.state();
  assert.equal(ready.status,'ready');
  assert.equal(ready.ticks,0);
  const ticks=rnd.int(1,50);
  let state=ready;
  for(let t=0;t<ticks;t++)state=co.tick({'node-0':{frame:t}});
  assert.equal(state.status,'running');
  assert.equal(state.ticks,ticks);
  assert.equal(state.observedDriftMs,0,'aligned timebases under a zero-offset ensemble never drift');
  for(const participant of state.participants){
   assert.equal(participant.localTimeMs,ticks*masterStepMs);
   assert.equal(participant.subSteps,ticks*masterStepMs/participant.timebaseMs);
   assert.equal(participant.driftMs,0);
  }
  const subSteps=ticks*masterStepMs/timebaseMs;
  for(const provider of providers)assert.equal(provider.ticks,subSteps,'every participant stepped exactly its sub-step budget');
  co.close();
  assert.equal(co.status,'closed');
  for(const provider of providers)assert.equal(provider.closeCalls,1,'close reaches every provider');
  const reset=co.reset();
  assert.equal(reset.status,'ready');
  assert.equal(reset.ticks,0);
  co.close();
 }
});

test('UC6 declared offsets surface as drift under strict policy and are reported under the reported policy',()=>{
 const fresh=()=>({reset(){},step(){},snapshot:()=>({})});
 const strict=createCoSimulation({participants:[{id:'a',clockDomain:'co',timebaseMs:50,offsetMs:10,provider:fresh()}],masterStepMs:100,syncPolicy:'strict',maxDriftMs:0});
 assert.throws(()=>strict.tick(),/drift exceeded for a/);
 assert.equal(strict.status,'failed');
 const reported=createCoSimulation({participants:[{id:'a',clockDomain:'co',timebaseMs:50,offsetMs:10,provider:fresh()}],masterStepMs:100,syncPolicy:'reported',maxDriftMs:0});
 const state=reported.tick();
 assert.equal(state.status,'running');
 assert.equal(state.observedDriftMs,10,'the reported policy records the declared offset instead of failing');
});

test('UC6 co-simulation refuses invalid declarations, budgets and post-close ticks',()=>{
 const fresh=()=>({reset(){},step(){},snapshot:()=>({})});
 const ok=[{id:'a',clockDomain:'co',timebaseMs:50,provider:fresh()}];
 assert.throws(()=>createCoSimulation({participants:[]}),/participant count/);
 assert.throws(()=>createCoSimulation({participants:Array.from({length:17},(_,i)=>({...ok[0],id:'p'+i}))}),/participant count/);
 assert.throws(()=>createCoSimulation({participants:ok,masterStepMs:0}),/master step/);
 assert.throws(()=>createCoSimulation({participants:ok,masterStepMs:251}),/master step/);
 assert.throws(()=>createCoSimulation({participants:[{id:'a',clockDomain:'co',timebaseMs:30,provider:fresh()}],masterStepMs:100}),/divide the master step/);
 assert.throws(()=>createCoSimulation({participants:[...ok,{...ok[0]}]}),/Duplicate participant id/);
 assert.throws(()=>createCoSimulation({participants:[{id:'a',clockDomain:'co',timebaseMs:50,provider:{reset(){},step(){}}}],masterStepMs:100}),/provider/);
 assert.throws(()=>createCoSimulation({participants:ok,masterStepMs:100,syncPolicy:'loose'}),/synchronization policy/);
 assert.throws(()=>createCoSimulation({participants:ok,masterStepMs:100,maxDriftMs:10001}),/drift budget/);
 assert.throws(()=>createCoSimulation({participants:ok,masterStepMs:100,maxTicks:0}),/tick budget/);
 const tight=createCoSimulation({participants:ok,masterStepMs:100,maxTicks:2});
 tight.tick();tight.tick();
 assert.throws(()=>tight.tick(),/tick budget exceeded/);
 assert.equal(tight.status,'running','the budget refusal is a precondition guard, so the ensemble itself is not failed');
 const closed=createCoSimulation({participants:ok,masterStepMs:100});
 closed.close();
 assert.throws(()=>closed.tick(),/not admitted in closed/);
});

test('UC6 convertTimebase applies declared integer-safe linear mappings only',()=>{
 const mapping={fromClockDomain:'engine',toClockDomain:'dashboard',offsetMs:100,scaleNumerator:1,scaleDenominator:2};
 const out=convertTimebase(mapping,310);
 assert.equal(out.timeMs,310);
 assert.equal(out.convertedMs,105);
 assert.equal(out.fromClockDomain,'engine');
 assert.equal(out.toClockDomain,'dashboard');
 assert.match(out.interpretation,/no inferred clock synchronization/);
 assert.throws(()=>convertTimebase({...mapping,offsetMs:-1},300),/offset/);
 assert.throws(()=>convertTimebase({...mapping,scaleDenominator:0},300),/scale/);
 assert.throws(()=>convertTimebase({...mapping,scaleNumerator:1.5},300),/scale/);
 assert.throws(()=>convertTimebase({...mapping,fromClockDomain:''},300),/clock domain/);
 assert.throws(()=>convertTimebase(mapping,50),/non-negative integer result/);
 assert.throws(()=>convertTimebase(mapping,-5),/source time/);
 assert.throws(()=>convertTimebase({...mapping,offsetMs:0,scaleDenominator:3},1),/non-negative integer result/);
 assert.throws(()=>convertTimebase({...mapping,scaleDenominator:3},302),/non-negative integer result/);
});

// --- UC7: domain-layer journeys ---------------------------------------------------------------

test('UC7 seeded domain journeys: template -> project -> scenario recording -> recorder round-trip',()=>{
 for(let i=0;i<4;i++){
  const rnd=createRandom((BASE_SEED+i*2749)>>>0);
  const kind=rnd.pick(['EV','ICE','Hybrid','Commercial']);
  const style=rnd.pick(architectures);
  const project=new Project(template(kind,style));
  const snapshot=project.snapshot();
  const inputs=Array.from({length:rnd.int(1,20)},()=>({
   throttle:rnd.chance(0.7)?Number(rnd.float(0,1).toFixed(2)):0,
   brake:Number(rnd.float(0,0.5).toFixed(2)),
   steering:Number(rnd.float(-1,1).toFixed(2)),
   friction:Number(rnd.float(0.1,1).toFixed(2)),
  }));
  const result=scenario(project,inputs);
  assert.equal(result.record.version,1);
  assert.ok(Array.isArray(result.record.frames));
  assert.equal(result.record.frames.length,inputs.length,'every input frame is recorded');
  const restored=Recorder.import(result.record);
  assert.deepEqual(restored.export(),result.record,'the recording round-trips through the recorder');
  const replay=scenario(project,inputs);
  assert.deepEqual(replay.record,result.record,'the reference provider replays identically for the same inputs');
  for(const frame of result.record.frames){
   for(const sample of frame){
    assert.equal(sample.sourceKind,'simulated','domain recordings never claim a recorded physical source');
    assert.equal(sample.clockDomain,'simulation');
    assert.ok(['valid','invalid','stale','unavailable'].includes(sample.quality));
    assert.ok(sample.value===null||Number.isFinite(sample.value));
   }
  }
  for(const [key,value] of Object.entries(result.final)){
   if(typeof value==='number')assert.ok(Number.isFinite(value),'final state '+key+' stays finite');
  }
  assert.match(result.provider,/educational/,'the provider fidelity label is carried, not restated');
  const available=availability(snapshot);
  for(const service of snapshot.services)assert.equal(typeof available[service.id],'boolean','availability covers every declared service');
  assert.throws(()=>scenario(project,[{throttle:2,brake:0,steering:0}]),/Invalid simulation input/);
  assert.throws(()=>scenario(project,'not-an-array'),/Invalid scenario/);
 }
});
