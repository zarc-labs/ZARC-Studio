/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// SCENARIO-SCHEMA-PARITY: pins schemas/scenario.schema.json to the product.
//
// schemas/scenario.schema.json has no runtime consumer: nothing in the
// repository imports or reads it, and lab/scenario-document.mjs is the
// authoritative validator. That makes the schema exactly the kind of artefact
// that rots quietly — a published shape nobody checks, which can tell editors
// and partners that the product admits or refuses things it does not. This
// suite is the consumer: it evaluates the published schema over the same
// document corpus validateScenarioDocument judges, and requires the two verdicts
// to agree in BOTH directions. A schema tightened beyond the product fails here
// as loudly as one loosened behind it.
//
// The evaluator below covers the keyword subset this schema uses. It is
// deliberately local to the test: the repository admits no runtime dependency,
// so there is no JSON Schema library to pull in, and a subset evaluator whose
// coverage is asserted (see the evaluator self-check) is honest about what it
// does and does not check.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {
  validateScenarioDocument,SCENARIO_SCHEMA,SCENARIO_STEP_MS,SCENARIO_LIMITS,
} from '../lab/scenario-document.mjs';

const here=fileURLToPath(new URL('.',import.meta.url));
const schema=JSON.parse(readFileSync(here+'../schemas/scenario.schema.json','utf8'));
const examples=['w2-urban-intersection','w2-platoon-following','w2-vru-patterns']
 .map(name=>JSON.parse(readFileSync(here+`../examples/scenarios/${name}.json`,'utf8')));

/* ---------------- minimal JSON Schema subset evaluator ---------------- */
const KEYWORDS=new Set(['$schema','$id','title','description','$ref','type','const','enum','pattern',
 'minimum','maximum','multipleOf','minLength','maxLength','propertyNames','required','properties',
 'additionalProperties','items','minItems','maxItems','uniqueItems','maxProperties','anyOf','allOf',
 'if','then','else','$defs']);

function resolveRef(ref,root){
 if(ref==='#')return root;
 const match=/^#\/\$defs\/([A-Za-z0-9_]+)$/.exec(ref);
 if(!match)throw new Error('Unsupported $ref in the published schema: '+ref);
 const target=root.$defs?.[match[1]];
 if(!target)throw new Error('Dangling $ref: '+ref);
 return target;
}

const isNum=v=>typeof v==='number'&&Number.isFinite(v);

export function validateAgainstSchema(node,value,root=node,depth=0){
 if(node===true||node===undefined)return [];
 if(node===false)return ['false schema'];
 if(depth>32)throw new Error('Schema recursion exceeded the evaluator bound');
 for(const key of Object.keys(node)){
  if(key==='$ref'||key==='$defs'||key==='description'||key==='title'||key==='$id'||key==='$schema')continue;
  if(!KEYWORDS.has(key))throw new Error('Evaluator does not cover schema keyword: '+key);
 }
 let errors=[];
 if(node.$ref)errors=errors.concat(validateAgainstSchema(resolveRef(node.$ref,root),value,root,depth+1));
 if(node.type!==undefined){
  const kinds=Array.isArray(node.type)?node.type:[node.type];
  const actual=value===null?'null':Array.isArray(value)?'array':typeof value==='number'?Number.isInteger(value)?'integer':'number':typeof value;
  // JSON Schema treats every number as a candidate integer; "integer" only
  // admits a value with no fractional part.
  const ok=kinds.some(kind=>kind===actual||(kind==='number'&&actual==='integer'));
  if(!ok)errors.push(`type ${actual} not in ${kinds.join('|')}`);
 }
 if(Object.hasOwn(node,'const')&&!sameValue(value,node.const))errors.push('const mismatch');
 if(node.enum&&!node.enum.some(candidate=>sameValue(value,candidate)))errors.push('not in enum');
 if(typeof value==='string'){
  if(node.pattern!==undefined&&!new RegExp(node.pattern).test(value))errors.push('pattern mismatch');
  if(node.minLength!==undefined&&value.length<node.minLength)errors.push('minLength');
  if(node.maxLength!==undefined&&value.length>node.maxLength)errors.push('maxLength');
 }
 if(isNum(value)){
  if(node.minimum!==undefined&&value<node.minimum)errors.push('below minimum');
  if(node.maximum!==undefined&&value>node.maximum)errors.push('above maximum');
  if(node.multipleOf!==undefined&&Math.abs(value/node.multipleOf-Math.round(value/node.multipleOf))>1e-9)errors.push('multipleOf');
 }
 if(Array.isArray(value)){
  if(node.minItems!==undefined&&value.length<node.minItems)errors.push('minItems');
  if(node.maxItems!==undefined&&value.length>node.maxItems)errors.push('maxItems');
  if(node.uniqueItems&&new Set(value.map(entry=>JSON.stringify(entry))).size!==value.length)errors.push('uniqueItems');
  if(node.items!==undefined)
   value.forEach((entry,index)=>{errors=errors.concat(validateAgainstSchema(node.items,entry,root,depth+1).map(text=>`[${index}] ${text}`))});
 }
 if(value!==null&&typeof value==='object'&&!Array.isArray(value)){
  const names=Object.keys(value);
  if(node.maxProperties!==undefined&&names.length>node.maxProperties)errors.push('maxProperties');
  if(node.propertyNames!==undefined)
   for(const name of names)if(validateAgainstSchema(node.propertyNames,name,root,depth+1).length)errors.push('propertyNames: '+name);
  if(node.required)for(const name of node.required)if(!Object.hasOwn(value,name))errors.push('missing required '+name);
  if(node.properties)for(const name of names){
   const sub=node.properties[name];
   if(sub!==undefined)errors=errors.concat(validateAgainstSchema(sub,value[name],root,depth+1).map(text=>`${name}.${text}`));
  }
  if(node.additionalProperties===false)
   for(const name of names)if(!node.properties||!Object.hasOwn(node.properties,name))errors.push('unknown property '+name);
  if(node.additionalProperties!==undefined&&node.additionalProperties!==false&&node.additionalProperties!==true)
   for(const name of names){
    const declared=node.properties&&Object.hasOwn(node.properties,name);
    if(!declared)errors=errors.concat(validateAgainstSchema(node.additionalProperties,value[name],root,depth+1).map(text=>`${name}.${text}`));
   }
 }
 if(node.allOf)for(const sub of node.allOf)errors=errors.concat(validateAgainstSchema(sub,value,root,depth+1));
 if(node.anyOf&&!node.anyOf.some(sub=>validateAgainstSchema(sub,value,root,depth+1).length===0))errors.push('anyOf');
 if(node.if&&validateAgainstSchema(node.if,value,root,depth+1).length===0){
  if(node.then)errors=errors.concat(validateAgainstSchema(node.then,value,root,depth+1));
 }else if(node.else)errors=errors.concat(validateAgainstSchema(node.else,value,root,depth+1));
 return errors;
}

function sameValue(a,b){
 if(a===b)return true;
 if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every((entry,i)=>sameValue(entry,b[i]));
 if(a&&b&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)){
  const ka=Object.keys(a),kb=Object.keys(b);
  return ka.length===kb.length&&ka.every(key=>Object.hasOwn(b,key)&&sameValue(a[key],b[key]));
 }
 return false;
}

const schemaAdmits=document=>validateAgainstSchema(schema,document).length===0;
function validatorAdmits(document){
 try{validateScenarioDocument(document);return true}catch{return false}
}

/* ---------------- the published limits are the product's limits ---------------- */
test('the published scenario schema restates the validator limit constants',()=>{
 assert.equal(schema.properties.schema.const,SCENARIO_SCHEMA);
 assert.equal(schema.properties.stepMs.const,SCENARIO_STEP_MS);
 assert.equal(schema.properties.version.const,1);
 const limits=SCENARIO_LIMITS;
 assert.equal(schema.properties.actors.maxItems,limits.actors);
 assert.equal(schema.properties.triggers.maxItems,limits.triggers);
 assert.equal(schema.properties.events.maxItems,limits.events);
 assert.equal(schema.properties.passFailCriteria.maxItems,limits.criteria);
 assert.equal(schema.properties.parameters.maxProperties,limits.parameters);
 assert.equal(schema.properties.expectedOutcomes.maxItems,limits.outcomes);
 assert.equal(schema.properties.composition.anyOf[0].properties.includes.maxItems,limits.includes);
 assert.equal(schema.properties.world.properties.roads.maxItems,limits.roads);
 const road=schema.properties.world.properties.roads.items.properties;
 assert.equal(road.lanes.maxItems,limits.lanesPerRoad);
 assert.equal(road.signals.maxItems,limits.signalsPerRoad);
 assert.equal(road.geometry.properties.points.maxItems,limits.geometryPoints);
 assert.equal(road.signals.items.properties.schedule.maxItems,limits.signalSchedule);
 assert.equal(road.lanes.items.properties.index.maximum,limits.lanesPerRoad-1);
 assert.equal(schema.properties.actors.items.properties.controller.properties.waypoints.maxItems,limits.waypoints);
 assert.equal(schema.properties.durationMs.minimum,limits.durationMs[0]);
 assert.equal(schema.properties.durationMs.maximum,limits.durationMs[1]);
 assert.equal(schema.properties.durationMs.multipleOf,SCENARIO_STEP_MS);
 assert.equal(schema.properties.actors.items.properties.updateEveryMs.minimum,SCENARIO_STEP_MS);
 assert.equal(schema.properties.actors.items.properties.updateEveryMs.multipleOf,SCENARIO_STEP_MS);
 assert.equal(schema.properties.events.items.properties.repeatEveryMs.minimum,SCENARIO_STEP_MS);
 assert.equal(schema.properties.termination.properties.atMs.minimum,SCENARIO_STEP_MS);
 assert.equal(schema.additionalProperties,false,'the document root must stay closed: the validator refuses unknown top-level fields');
});

test('the published schema declares itself documentation and names the authoritative validator',()=>{
 // The honesty note is part of the contract: the schema must never be read as a
 // gate the product enforces, because no runtime loads this file.
 assert.match(schema.description,/validateScenarioDocument/,'schema must name the authoritative validator');
 assert.match(schema.description,/NO runtime in this repository loads this file/,'schema must state that nothing consumes it at runtime');
 assert.match(schema.description,/scenario-schema-parity/,'schema must point at the suite that pins it');
 // Where JSON Schema cannot reach, the schema must SAY so instead of being quiet.
 // These are the validator rules a shape cannot express; the parity corpus cannot
 // cover them, so the divergence itself is pinned here.
 assert.match(schema.description,/min <= default <= max/,'schema must disclose the parameter ordering rule it cannot state');
 assert.match(schema.description,/sweep value must lie inside/,'schema must disclose the sweep containment rule it cannot state');
 assert.match(schema.description,/reference-integrity|declared ids/,'schema must disclose that id reference checks are not expressed');
});

test('the known inexpressible divergences are exactly the disclosed ones',()=>{
 // A probe per disclosed gap: the validator refuses what the schema admits. If the
 // schema ever gains a way to state these, or the product stops enforcing them, this
 // test is where the claim has to be updated — never silently.
 const gaps=[
  ['sweep value outside its own [min, max]',{default:1,min:0,max:2,sweep:[9]}],
  ['default below min',{default:-1,min:0,max:2,sweep:[1]}],
  ['default above max',{default:3,min:0,max:2,sweep:[1]}],
 ];
 for(const [name,spec] of gaps){
  const document=minimal();
  document.parameters={boost:spec};
  assert.equal(validatorAdmits(document),false,'the validator was expected to refuse: '+name);
  assert.deepEqual(validateAgainstSchema(schema,document),[],
   'schema unexpectedly refuses '+name+'; the disclosed divergence list in the schema description is now wrong');
 }
});

/* ---------------- positive parity: the product admits, so must the schema ---------------- */
test('every committed reference scenario satisfies both the schema and the validator',()=>{
 for(const example of examples){
  assert.ok(validatorAdmits(example),'reference example rejected by the validator: '+example.id);
  assert.deepEqual(validateAgainstSchema(schema,example),[],'reference example rejected by the published schema: '+example.id);
 }
});

test('the normalized documents the validator returns still satisfy the published schema',()=>{
 // validateScenarioDocument is idempotent on its own output (asserted in
 // tests/w2-scenario-document.test.mjs), so the normalized shape is part of the
 // published contract too, except for composition which normalizes to an array.
 for(const example of examples){
  const normalized=validateScenarioDocument(example);
  assert.equal(normalized.composition,null,'reference examples declare no composition');
  assert.deepEqual(validateAgainstSchema(schema,normalized),[],'normalized document rejected: '+example.id);
 }
});

const minimal=()=>({schema:SCENARIO_SCHEMA,version:1,id:'parity-min',durationMs:2000,
 actors:[{id:'a1',kind:'vehicle',controller:{type:'standstill'},spawn:{x:0,y:0}}],
 termination:{atMs:2000},
 passFailCriteria:[{id:'c1',metric:'final-x',actorId:'a1',operator:'==',value:0}]});

const carFollowing=()=>({schema:SCENARIO_SCHEMA,version:1,id:'parity-platoon',durationMs:4000,
 world:{roads:[{id:'r1',lengthM:400,lanes:[{id:'l0',index:0,direction:'positive',speedLimitMps:null,widthM:3.5}],
  geometry:{points:[[0,0,0],[100,0,0],[400,0,0]]},
  signals:[{id:'sg1',type:'traffic-light',s:120,laneId:'l0',schedule:[{fromMs:200,state:'green'},{fromMs:1800,state:'red'}]}]}]},
 actors:[
  {id:'lead',kind:'vehicle',controller:{type:'trajectory',waypoints:[{tMs:0,x:0,y:0},{tMs:4000,x:300,y:0}],speedMps:12,loop:false},spawn:{x:0,y:0,heading:0,speed:12}},
  {id:'follow',kind:'vehicle',controller:{type:'car-following',leadActorId:'lead',desiredSpeedMps:11,minGapM:2,maxAccelMps2:3,maxDecelMps2:6},spawn:{x:-10,y:0,speed:11},dimensions:{lengthM:4.6,widthM:1.9},roadId:'r1',laneId:'l0',updateEveryMs:200}],
 parameters:{boost:{default:1,min:0,max:2,sweep:[0,1,2]}},
 randomization:{speedVarianceRatio:0.25},
 triggers:[{id:'t-time',kind:'time',atMs:1000,once:true}],
 events:[{id:'e-boost',triggerId:'t-time',actions:[{kind:'set-actor-speed',actorId:'follow',value:13}]},
  {id:'e-signal',atMs:2000,actions:[{kind:'set-signal-state',signalId:'r1:sg1',state:'red'}]},
  {id:'e-param',if:{kind:'parameter',name:'boost',operator:'>=',value:2},actions:[]}],
 trafficRules:{speedLimits:true,signalCompliance:true,minHeadwayM:1.5},
 expectedOutcomes:[{id:'o1',statement:'the follower keeps its gap',criterionId:'c-gap'}],
 termination:{atMs:4000,allActorsStopped:false},
 passFailCriteria:[{id:'c-gap',metric:'min-headway-m',actorId:'follow',operator:'>=',value:1.9,unit:'m',required:true}]});

const pedestrian=()=>({schema:SCENARIO_SCHEMA,version:1,id:'parity-vru',durationMs:3000,stepMs:100,seed:7,
 name:'Crossing and pattern probes',description:'One crossing actor and one pattern actor.',
 actors:[
  {id:'ped',kind:'pedestrian',controller:{type:'crossing',target:[20,4],speedMps:1.2,yieldToSignals:false},spawn:{x:0,y:0,heading:1.57}},
  {id:'cyclist',kind:'cyclist',controller:{type:'pattern',from:[0,0],to:[12,0],speedMps:4,pauseMs:500},spawn:{x:0,y:6}}],
 termination:{allActorsExited:true},
 passFailCriteria:[{id:'c-speed',metric:'max-speed',actorId:'ped',operator:'<=',value:2},{id:'c-x',metric:'final-x',actorId:'cyclist',operator:'>=',value:6}]});

// A one-road world with a legal lane and geometry, patched per case. Built
// through a helper so the corpus mutates one field at a time instead of
// re-spelling a five-level nested literal for every world probe.
const roadCase=mutate=>document=>{
 const road={id:'r',lengthM:100,
  lanes:[{id:'l',index:0,direction:'none',speedLimitMps:null,widthM:3}],
  geometry:{points:[[0,0,0],[10,0,0]]}};
 mutate(road);
 document.world={roads:[road]};
};

const POSITIVE=[

 ['minimal standstill document',minimal],
 ['all five controller types with world, signals, parameters and events',carFollowing],
 ['pedestrian crossing and pedestrian pattern actors',pedestrian],
 ['empty road network (the validator bounds roads above, never below)',()=>{const d=minimal();d.world={roads:[]};return d}],
 ['world carrying the compatibility record it only passes through',()=>{const d=minimal();d.world={roads:[],compatibility:{importer:'opendrive'}};return d}],
 ['road compatibility record of any shape',()=>{const d=minimal();d.world={roads:[{id:'r',lengthM:100,lanes:[{id:'l',index:0,direction:'none',speedLimitMps:null,widthM:3}],geometry:{points:[[0,0,0],[10,0,0]]},compatibility:{raw:'anything'}}]};d.actors[0].roadId='r';return d}],
 ['unknown key inside a trigger record (the validator ignores it)',()=>{const d=carFollowing();d.triggers[0].comment='annotated by hand';return d}],
 ['unknown key inside a signal schedule phase (the validator ignores it)',()=>{const d=carFollowing();d.world.roads[0].signals[0].schedule[0].note='green phase';return d}],
 ['trigger carrying a nested condition object',()=>{const d=minimal();d.triggers=[{id:'t',kind:'actor-speed',condition:{kind:'actor-speed',actorId:'a1',operator:'>=',value:5}}];d.events=[{id:'e',triggerId:'t',actions:[]}];return d}],
 ['explicit null signal schedule (no encoded phases)',()=>{const d=minimal();d.world={roads:[{id:'r',lengthM:100,lanes:[{id:'l',index:0,direction:'none',speedLimitMps:83.4,widthM:3}],geometry:{points:[[0,0,0],[10,0,0]]},signals:[{id:'s',type:'sign',s:5,schedule:null}]}]};return d}],
 ['event scheduled with an explicit null atMs alongside a trigger reference',()=>{const d=minimal();d.triggers=[{id:'t',kind:'time',atMs:100}];d.events=[{id:'e',atMs:null,triggerId:'t',actions:[]}];return d}],
 ['top-level compatibility record',()=>{const d=minimal();d.compatibility={notes:'carried through'};return d}],
 ['composition including a full child scenario',()=>{const d=minimal();d.id='parity-parent';d.composition={includes:[pedestrian()]};return d}],
 ['explicit null world and null composition (the forms the validator itself emits)',()=>{const d=minimal();d.world=null;d.composition=null;return d}],
];

test('documents the product admits satisfy the published schema',()=>{
 for(const [name,build] of POSITIVE){
  const document=build();
  assert.ok(validatorAdmits(document),'the validator refuses a corpus case the test claims it admits: '+name);
  assert.deepEqual(validateAgainstSchema(schema,document),[],'published schema rejects an admitted document: '+name);
 }
});

/* ---------------- negative parity: the product refuses, so must the schema ---------------- */
const NEGATIVE=[
 ['wrong schema identifier',d=>{d.schema='other/1'}],
 ['unsupported version',d=>{d.version=2}],
 ['identifier with uppercase and spaces',d=>{d.id='Bad Id'}],
 ['duration not a multiple of the engine step',d=>{d.durationMs=1150}],
 ['duration above the fixture bound',d=>{d.durationMs=60100}],
 ['duration below the fixture floor and off the step grid',d=>{d.durationMs=50}],
 ['stepMs other than the engine step',d=>{d.stepMs=200}],
 ['unknown top-level field',d=>{d.extra=1}],
 ['empty name',d=>{d.name=''}],
 ['empty description',d=>{d.description=''}],
 ['seed outside uint32',d=>{d.seed=-5}],
 ['randomization present but without the ratio it requires',d=>{d.randomization={}}],
 ['randomization ratio above the bound',d=>{d.randomization={speedVarianceRatio:0.9}}],
 ['world without roads',d=>{d.world={}}],
 ['world with roads not an array',d=>{d.world={roads:'none'}}],
 ['road without geometry',roadCase(road=>{delete road.geometry})],
 ['road identifier with a slash',roadCase(road=>{road.id='a/b'})],
 ['road length above the encoded maximum',roadCase(road=>{road.lengthM=5100})],
 ['lane index beyond the per-road lane bound',roadCase(road=>{road.lanes[0].index=8})],
 ['lane identifier with a slash',roadCase(road=>{road.lanes[0].id='a/b'})],
 ['speed limit above the encoded maximum',roadCase(road=>{road.lanes[0].speedLimitMps=90})],
 ['lane width below the encoded minimum',roadCase(road=>{road.lanes[0].widthM=1})],
 ['lane direction outside the enumeration',roadCase(road=>{road.lanes[0].direction='sideways'})],
 ['lane without an identifier',roadCase(road=>{delete road.lanes[0].id})],
 ['no lanes on a road',roadCase(road=>{road.lanes=[]})],
 ['single geometry point',roadCase(road=>{road.geometry.points=[[0,0,0]]})],
 ['geometry point with a coordinate outside the world extent',roadCase(road=>{road.geometry.points=[[0,600,0],[10,0,0]]})],
 ['geometry point with only two coordinates',roadCase(road=>{road.geometry.points=[[0,0],[10,0]]})],
 ['geometry point with a fourth coordinate',roadCase(road=>{road.geometry.points=[[0,0,0,0],[10,0,0,0]]})],
 ['signal s beyond the encoded road bound',roadCase(road=>{road.signals=[{id:'s',type:'sign',s:5100}]})],
 ['signal type outside the enumeration',roadCase(road=>{road.signals=[{id:'s',type:'beacon',s:5}]})],
 ['signal without a type',roadCase(road=>{road.signals=[{id:'s',s:5}]})],
 ['schedule phase with a non-integer fromMs',roadCase(road=>{road.signals=[{id:'s',type:'traffic-light',s:5,schedule:[{fromMs:1.5,state:'green'}]}]})],
 ['schedule phase state outside the enumeration',roadCase(road=>{road.signals=[{id:'s',type:'traffic-light',s:5,schedule:[{fromMs:100,state:'purple'}]}]})],
 ['empty schedule array (the validator requires at least one phase)',roadCase(road=>{road.signals=[{id:'s',type:'traffic-light',s:5,schedule:[]}]})],
 ['no actors at all',d=>{d.actors=[]}],
 ['actor kind outside the enumeration',d=>{d.actors[0].kind='drone'}],
 ['actor identifier with a space',d=>{d.actors[0].id='actor one'}],
 ['unknown actor field',d=>{d.actors[0].massKg=900}],
 ['controller without a type',d=>{delete d.actors[0].controller}],
 ['controller type outside the enumeration',d=>{d.actors[0].controller={type:'warp-drive'}}],
 ['trajectory without the speed it requires',d=>{d.actors[0].controller={type:'trajectory',waypoints:[{x:0,y:0}]}}],
 ['trajectory with a field it does not read',d=>{d.actors[0].controller={type:'trajectory',waypoints:[{x:0,y:0}],speedMps:5,bogus:1}}],
 ['trajectory waypoint with an out-of-range coordinate',d=>{d.actors[0].controller={type:'trajectory',waypoints:[{x:0,y:0},{x:600,y:0}],speedMps:5}}],
 ['trajectory waypoint time beyond the duration bound',d=>{d.actors[0].controller={type:'trajectory',waypoints:[{tMs:0,x:0,y:0},{tMs:60100,x:1,y:0}],speedMps:5}}],
 ['standstill carrying extra fields',d=>{d.actors[0].controller={type:'standstill',speedMps:1}}],
 ['car-following without the acceleration limit it requires',d=>{d.actors=[{id:'a1',kind:'vehicle',controller:{type:'car-following',leadActorId:'a1',desiredSpeedMps:10,minGapM:2,maxDecelMps2:6},spawn:{x:0,y:0}}]}],
 ['car-following with a gap outside the bound',d=>{d.actors=[{id:'a1',kind:'vehicle',controller:{type:'car-following',leadActorId:'a2',desiredSpeedMps:10,minGapM:0.1,maxAccelMps2:3,maxDecelMps2:6},spawn:{x:0,y:0}},{id:'a2',kind:'vehicle',controller:{type:'standstill'},spawn:{x:5,y:0}}]}],
 ['crossing speed below the pedestrian minimum',d=>{d.actors[0].controller={type:'crossing',target:[1,1],speedMps:0.2}}],
 ['pattern speed above the pedestrian maximum',d=>{d.actors[0].controller={type:'pattern',from:[0,0],to:[1,0],speedMps:20}}],
 ['pattern with a three-element origin',d=>{d.actors[0].controller={type:'pattern',from:[0,0,0],to:[1,0],speedMps:4}}],
 ['spawn coordinate outside the world extent',d=>{d.actors[0].spawn={x:600,y:0}}],
 ['spawn speed above the actor maximum',d=>{d.actors[0].spawn={x:0,y:0,speed:40}}],
 ['heading outside the four-turn bound',d=>{d.actors[0].spawn={x:0,y:0,heading:13}}],
 ['spawn without y',d=>{d.actors[0].spawn={x:0}}],
 ['dimensions with only a length',d=>{d.actors[0].dimensions={lengthM:4.5}}],
 ['dimensions outside the encoded size bounds',d=>{d.actors[0].dimensions={lengthM:40,widthM:2}}],
 ['update interval not a multiple of the step',d=>{d.actors[0].updateEveryMs=150}],
 ['traffic rule key the validator does not read',d=>{d.trafficRules={yieldToEmergency:true}}],
 ['minHeadwayM outside the bound',d=>{d.trafficRules={minHeadwayM:0.1}}],
 ['parameters above the declared count',d=>{for(let i=0;i<=SCENARIO_LIMITS.parameters;i+=1)d.parameters['p'+i]={default:1,min:0,max:2};}],
 ['parameter name with an uppercase first letter',d=>{d.parameters={Foo:{default:1,min:0,max:2}}}],
 ['parameter spec key the validator does not read',d=>{d.parameters={boost:{default:1,min:0,max:2,step:1}}}],
 ['parameter without a maximum',d=>{d.parameters={boost:{default:1,min:0}}}],
 ['parameter sweep with duplicate values',d=>{d.parameters={boost:{default:1,min:0,max:2,sweep:[1,1,2]}}}],
 ['parameter sweep above 32 values',d=>{d.parameters={boost:{default:1,min:0,max:2,sweep:Array.from({length:33},(_,i)=>i/16)}}}],
 ['trigger kind outside the enumeration',d=>{d.triggers=[{id:'t',kind:'vibes'}]}],
 ['trigger without an identifier',d=>{d.triggers=[{kind:'time',atMs:100}]}],
 ['time trigger with no time given inline or nested',d=>{d.triggers=[{id:'t',kind:'time'}]}],
 ['actor-speed trigger with an out-of-range speed threshold',d=>{d.triggers=[{id:'t',kind:'actor-speed',actorId:'a1',operator:'>=',value:60}]}],
 ['actor-arrived trigger with a radius outside the bound',d=>{d.triggers=[{id:'t',kind:'actor-arrived',actorId:'a1',x:0,y:0,radiusM:0.01}]}],
 ['signal-state trigger without a signal reference',d=>{d.triggers=[{id:'t',kind:'signal-state',state:'red'}]}],
 ['parameter trigger naming an undeclared parameter shape',d=>{d.triggers=[{id:'t',kind:'parameter',operator:'>=',value:1}]}],
 ['trigger identifier with a slash',d=>{d.triggers=[{id:'a/b',kind:'time',atMs:100}]}],
 ['event without the actions array it requires',d=>{d.events=[{id:'e',atMs:100}]}],
 ['event with no scheduling at all',d=>{d.events=[{id:'e',actions:[]}]}],
 ['event with only a null atMs and no trigger',d=>{d.events=[{id:'e',atMs:null,actions:[]}]}],
 ['event repeat interval not a multiple of the step',d=>{d.events=[{id:'e',atMs:100,actions:[],repeatEveryMs:150}]}],
 ['event with a field the validator does not read',d=>{d.events=[{id:'e',atMs:100,actions:[],priority:1}]}],
 ['action kind outside the enumeration',d=>{d.events=[{id:'e',atMs:100,actions:[{kind:'launch-rocket'}]}]}],
 ['set-actor-speed action without an actor',d=>{d.events=[{id:'e',atMs:100,actions:[{kind:'set-actor-speed',value:2}]}]}],
 ['set-actor-speed action above the actor speed bound',d=>{d.events=[{id:'e',atMs:100,actions:[{kind:'set-actor-speed',actorId:'a1',value:40}]}]}],
 ['set-signal-state action with a state outside the enumeration',d=>{d.events=[{id:'e',atMs:100,actions:[{kind:'set-signal-state',signalId:'r1:s1',state:'purple'}]}]}],
 ['set-parameter action without a value',d=>{d.events=[{id:'e',atMs:100,actions:[{kind:'set-parameter',name:'boost'}]}]}],
 ['action with a key the validator does not read',d=>{d.events=[{id:'e',atMs:100,actions:[{kind:'set-actor-speed',actorId:'a1',value:2,mode:'soft'}]}]}],
 ['more than eight actions in one event',d=>{d.events=[{id:'e',atMs:100,actions:Array.from({length:9},()=>({kind:'set-actor-speed',actorId:'a1',value:2}))}]}],
 ['termination with no effective rule',d=>{d.termination={}}],
 ['termination whose only key is explicitly null',d=>{d.termination={atMs:null}}],
 ['termination time beyond the duration bound',d=>{d.termination={atMs:60100}}],
 ['termination flag that is not a boolean',d=>{d.termination={allActorsStopped:'yes'}}],
 ['termination key the validator does not read',d=>{d.termination={atMs:1000,afterMs:500}}],
 ['expected outcome with an empty statement',d=>{d.expectedOutcomes=[{id:'o',statement:''}]}],
 ['expected outcome criterion identifier that is not an identifier',d=>{d.expectedOutcomes=[{id:'o',statement:'ok',criterionId:'-x'}]}],
 ['no pass/fail criteria at all',d=>{d.passFailCriteria=[]}],
 ['criterion metric outside the supported set',d=>{d.passFailCriteria[0].metric='mood'}],
 ['criterion operator outside the supported set',d=>{d.passFailCriteria[0].operator='<'}],
 ['criterion value outside the finite bound',d=>{d.passFailCriteria[0].value=2000000}],
 ['criterion unit longer than 24 characters',d=>{d.passFailCriteria[0].unit='m'.repeat(25)}],
 ['criterion required flag that is not a boolean',d=>{d.passFailCriteria[0].required='true'}],
 ['criterion actor reference that is not an identifier',d=>{d.passFailCriteria[0].actorId='actor one'}],
 ['composition with more includes than the bound',d=>{d.composition={includes:Array.from({length:SCENARIO_LIMITS.includes+1},()=>pedestrian())}}],
 ['composition without an includes array',d=>{d.composition={children:[]}}],
 ['composition include that is not a scenario document',d=>{d.composition={includes:['w2-vru-patterns.json']}}],
];

test('documents the product refuses are refused by the published schema too',()=>{
 for(const [name,mutate] of NEGATIVE){
  const document=minimal();
  document.parameters={boost:{default:1,min:0,max:2}};
  mutate(document);
  assert.equal(validatorAdmits(document),false,'corpus case is admitted by the validator; move it to the positive set: '+name);
  assert.equal(schemaAdmits(document),false,'published schema admits a document the validator refuses: '+name);
 }
});

/* ---------------- the evaluator itself is under test ---------------- */
// Structural positions in a JSON Schema object whose values are themselves
// schemas. Walking only these keeps document property names (an actor's "id",
// a criterion's "value") out of the collected keyword set.
const MAP_KEYWORDS=new Set(['properties','$defs']);
const SUBSCHEMA_KEYWORDS=new Set(['items','additionalProperties','propertyNames','if','then','else']);
const SUBSCHEMA_ARRAY_KEYWORDS=new Set(['anyOf','allOf','oneOf']);
function usedKeywords(node,into=new Set()){
 if(!node||typeof node!=='object'||Array.isArray(node))return into;
 for(const [key,value] of Object.entries(node)){
  into.add(key);
  if(MAP_KEYWORDS.has(key)&&value&&typeof value==='object')for(const child of Object.values(value))usedKeywords(child,into);
  else if(SUBSCHEMA_KEYWORDS.has(key))usedKeywords(value,into);
  else if(SUBSCHEMA_ARRAY_KEYWORDS.has(key)&&Array.isArray(value))for(const child of value)usedKeywords(child,into);
 }
 return into;
}

test('the schema evaluator covers every keyword the published schema uses',()=>{
 const used=usedKeywords(schema);
 const unsupported=[...used].filter(keyword=>!KEYWORDS.has(keyword));
 assert.deepEqual(unsupported,[],'the parity evaluator silently ignores a keyword the schema relies on');
 // The corpus is meant to exercise the conditional machinery, not just flat
 // bounds: if a rewrite drops the if/then blocks, this fails and the negative
 // controller and action probes would stop being checked.
 for(const keyword of ['anyOf','allOf','if','then','propertyNames','multipleOf','uniqueItems','$ref','maxProperties','pattern','additionalProperties'])
  assert.ok(used.has(keyword),`the published schema no longer uses ${keyword}; the parity corpus depends on it`);
});

test('the evaluator distinguishes admitted from refused on constructed probes',()=>{
 // A local check of the checker: if the evaluator silently accepted anything,
 // every negative case above would pass for the wrong reason.
 const numberNode={type:'number',minimum:1,maximum:3};
 assert.deepEqual(validateAgainstSchema(numberNode,2),[]);
 assert.ok(validateAgainstSchema(numberNode,0).length);
 assert.ok(validateAgainstSchema(numberNode,4).length);
 assert.deepEqual(validateAgainstSchema({type:'integer'},1.5).length>0,true);
 assert.ok(validateAgainstSchema({type:'integer',minimum:0},-1).length);
 assert.ok(validateAgainstSchema({pattern:'^a'},'ba').length);
 assert.deepEqual(validateAgainstSchema({type:['number','null']},null),[]);
 assert.ok(validateAgainstSchema({enum:['a','b']},'c').length);
 assert.ok(validateAgainstSchema({const:1},2).length);
 assert.ok(validateAgainstSchema({items:{type:'integer'},minItems:1},[]).length);
 assert.ok(validateAgainstSchema({items:{type:'integer'}},['x']).length);
 assert.ok(validateAgainstSchema({uniqueItems:true},[1,1]).length);
 assert.ok(validateAgainstSchema({maxProperties:1},{a:1,b:2}).length);
 assert.ok(validateAgainstSchema({additionalProperties:false,properties:{a:{}}},{b:1}).length);
 assert.ok(validateAgainstSchema({propertyNames:{enum:['a']}},{b:1}).length);
 assert.ok(validateAgainstSchema({multipleOf:100},150).length);
 assert.ok(validateAgainstSchema({anyOf:[{type:'string'},{type:'integer'}]},1.5).length);
 assert.ok(validateAgainstSchema({if:{type:'integer'},then:{minimum:10}},5).length);
 assert.deepEqual(validateAgainstSchema({if:{type:'integer'},then:{minimum:10}},'five'),[]);
 assert.ok(validateAgainstSchema({maxLength:2},'abc').length);
 assert.ok(validateAgainstSchema({minLength:1},'').length);
 // $ref resolution reaches $defs and the document root. Both probes resolve
 // against the published schema itself, which is what makes a renamed or
 // dropped $defs entry a test failure rather than a silent pass.
 assert.deepEqual(validateAgainstSchema({$ref:'#/$defs/identifier'},'ok-1',schema),[]);
 assert.ok(validateAgainstSchema({$ref:'#/$defs/identifier'},'not ok',schema).length);
 assert.ok(validateAgainstSchema({$ref:'#'},42,schema).length);
 assert.deepEqual(validateAgainstSchema({$ref:'#'},minimal(),schema),[]);
});
