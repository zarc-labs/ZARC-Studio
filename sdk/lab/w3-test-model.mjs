// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Bounded deterministic test-engineering model (mission §41, W3-TESTING).

   This module owns the shapes a test campaign is built from: test cases, test
   suites, test configurations and the deterministic scheduler that orders a
   campaign under a budget. It also owns deterministic test-case generation from
   a contract descriptor, so a campaign can be derived from a published contract
   instead of hand-authored and can never drift from it silently.

   Rules that keep the model honest:

   * Every shape is closed. An unknown field is refused instead of carried.
   * A value is bounded before it is trusted: finite integers only, bounded
     identifiers, bounded strings, bounded arrays and object key counts.
   * Generation is deterministic: identical descriptor input yields an identical
     ordered case list with identical identifiers. There is no randomness, no
     clock and no iteration over unordered structures, so a campaign replays.
   * A case declares the basis of its claim ('declared' before it runs). The
     execution layer records the basis of each measured outcome; this module
     never states a result.
   * The scheduler states what it deferred and why. A budget that truncates a
     campaign reports the truncation instead of pretending the whole plan ran.

   The module is pure: no Node built-in, no file system, no network, no clock.
   It imports only the shared error taxonomy from core. */
import {CODES,expect} from '../core/errors.mjs';

export const TEST_ENGINE='zarc-test-engine/1';

/* Budgets are generous enough for a real campaign and small enough that a
   malformed or hostile descriptor is refused before it is walked. */
export const LIMITS=Object.freeze({
 ID:96,LABEL:200,TEXT:4096,KEY:64,
 CASES:512,SUITES:64,UNITS:128,KINDS:32,
 PARALLELISM:16,BUDGET:512,REQUIREMENTS:256,
});

/* The test kinds the campaign can classify. They mirror the mission §41 test
   vocabulary; a kind is a classification, never a verdict about quality. The
   'graphical' kind classifies cases whose outcome was produced by a real
   browser execution against the served workspace; it classifies how a case ran,
   never what it proves. */
export const TEST_KINDS=Object.freeze([
 'unit','integration','system','regression','virtual-fault','model',
 'communication','performance','rendering','data-format','compatibility','scenario',
 'graphical',
]);

// The plain-object rule is the shared contract rule, not a local restatement: it is
// imported here and re-exported below so existing consumers keep the same name and the
// same semantics while one implementation stays in core/contracts.mjs.
import {isPlainObject} from '../core/contracts.mjs';

/* The basis of a claim a case or outcome carries. 'declared' is a plan that has
   not run; 'measured' is a result that was actually produced; 'simulated' is a
   modelled result that is not a physical measurement. Nothing here is a
   physical-qualification claim. */
export const BASES=Object.freeze(['declared','measured','simulated']);

const ID_PATTERN=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const FORBIDDEN_KEYS=new Set(['__proto__','constructor','prototype']);

export {isPlainObject};

const has=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);

function text(value,path,limit){
 expect(typeof value==='string'&&value.trim().length>0,CODES.INVALID_INPUT,path+' must be a non-blank string');
 expect(value.length<=limit,CODES.LIMIT_EXCEEDED,path+' exceeds the '+limit+'-character limit');
 return value;
}

function identifier(value,path){
 expect(typeof value==='string'&&ID_PATTERN.test(value),
  CODES.INVALID_INPUT,path+' must be an identifier of letters, digits, dot, colon, underscore or hyphen');
 return value;
}

function integer(value,path,minimum,maximum){
 expect(Number.isSafeInteger(value),CODES.INVALID_INPUT,path+' must be a safe integer');
 expect(value>=minimum,CODES.INVALID_INPUT,path+' must be at least '+minimum);
 if(maximum!==undefined)expect(value<=maximum,CODES.LIMIT_EXCEEDED,path+' exceeds the '+maximum+' limit');
 return value;
}

function choice(value,allowed,path){
 expect(allowed.includes(value),CODES.INVALID_INPUT,path+' must be one of '+allowed.join(', '));
 return value;
}

function stringList(value,path,limit,allowEmpty){
 expect(Array.isArray(value),CODES.INVALID_INPUT,path+' must be a list');
 expect(value.length<=limit,CODES.LIMIT_EXCEEDED,path+' exceeds the '+limit+'-item limit');
 expect(allowEmpty||value.length>0,CODES.INVALID_INPUT,path+' must not be empty');
 for(let index=0;index<value.length;index+=1)identifier(value[index],path+'['+index+']');
 expect(new Set(value).size===value.length,CODES.CONFLICT,path+' contains duplicates');
 return Object.freeze([...value]);
}

function closedShape(value,path,required,optional){
 expect(isPlainObject(value),CODES.INVALID_INPUT,path+' must be a plain object');
 const admitted=new Set(required.concat(optional||[]));
 for(const key of Object.keys(value)){
  expect(!FORBIDDEN_KEYS.has(key),CODES.INVALID_INPUT,path+' must not carry the key '+key);
  expect(admitted.has(key),CODES.INVALID_INPUT,path+' carries an unknown field '+key);
  expect(key.length<=LIMITS.KEY,CODES.LIMIT_EXCEEDED,path+' has a key longer than '+LIMITS.KEY+' characters');
 }
 for(const key of required)expect(has(value,key),CODES.INVALID_INPUT,path+' is missing the field '+key);
 return value;
}

/* A bounded assertion descriptor: a closed, serialisable statement of what a
   case checks. The runner interprets the type; the model only bounds it. */
function assertion(value,path){
 closedShape(value,path,['type'],['detail']);
 text(value.type,path+'.type',LIMITS.KEY);
 if(has(value,'detail')){
  expect(isPlainObject(value.detail),CODES.INVALID_INPUT,path+'.detail must be a plain object');
  expect(Object.keys(value.detail).length<=LIMITS.KEY,
   CODES.LIMIT_EXCEEDED,path+'.detail carries too many keys');
 }
 return Object.freeze({type:value.type,...(has(value,'detail')?{detail:Object.freeze({...value.detail})}:{})});
}

function deepFreeze(value){
 if(value!==null&&typeof value==='object'){
  for(const key of Object.keys(value))deepFreeze(value[key]);
  Object.freeze(value);
 }
 return value;
}

const frozen=value=>deepFreeze(JSON.parse(JSON.stringify(value)));

/* One test case. A case declares what it checks and on what basis; it never
   carries a result. */
export function createTestCase(value){
 closedShape(value,'case',['id','title','kind','target','basis','requirementIds','assertion'],['seed']);
 identifier(value.id,'case.id');
 text(value.title,'case.title',LIMITS.LABEL);
 choice(value.kind,TEST_KINDS,'case.kind');
 text(value.target,'case.target',LIMITS.TEXT);
 choice(value.basis,BASES,'case.basis');
 stringList(value.requirementIds,'case.requirementIds',LIMITS.REQUIREMENTS,true);
 assertion(value.assertion,'case.assertion');
 if(has(value,'seed'))integer(value.seed,'case.seed',0,Number.MAX_SAFE_INTEGER);
 return Object.freeze(frozen(value));
}

/* A test suite groups cases under a bounded, declared order. */
export function createTestSuite(value){
 closedShape(value,'suite',['id','name','caseIds','ordering']);
 identifier(value.id,'suite.id');
 text(value.name,'suite.name',LIMITS.LABEL);
 stringList(value.caseIds,'suite.caseIds',LIMITS.CASES,false);
 choice(value.ordering,['declaration','alphabetical'],'suite.ordering');
 return Object.freeze(frozen(value));
}

/* A test configuration states how a campaign is selected and bounded. */
export function createTestConfiguration(value){
 closedShape(value,'configuration',['id','name','kinds','maxCases','parallelism','environment']);
 identifier(value.id,'configuration.id');
 text(value.name,'configuration.name',LIMITS.LABEL);
 expect(Array.isArray(value.kinds),CODES.INVALID_INPUT,'configuration.kinds must be a list');
 expect(value.kinds.length<=LIMITS.KINDS,CODES.LIMIT_EXCEEDED,'configuration.kinds exceeds the '+LIMITS.KINDS+' limit');
 for(const kind of value.kinds)choice(kind,TEST_KINDS,'configuration.kinds entry');
 expect(new Set(value.kinds).size===value.kinds.length,CODES.CONFLICT,'configuration.kinds contains duplicates');
 integer(value.maxCases,'configuration.maxCases',1,LIMITS.BUDGET);
 integer(value.parallelism,'configuration.parallelism',1,LIMITS.PARALLELISM);
 text(value.environment,'configuration.environment',LIMITS.LABEL);
 return Object.freeze(frozen(value));
}

/* Deterministic test-case generation from a contract descriptor.

   A descriptor names a contract surface and its units (for example one entry per
   published payload method) with the required and optional fields each unit
   admits. For every unit the generator derives a fixed set of contract
   conformance cases, in a fixed order, with identifiers derived only from the
   descriptor and unit identity. Identical descriptors therefore produce an
   identical ordered case list, and the campaign can be replayed and diffed. */
export function generateCases(descriptor){
 closedShape(descriptor,'descriptor',['schema','id','units']);
 text(descriptor.schema,'descriptor.schema',LIMITS.LABEL);
 identifier(descriptor.id,'descriptor.id');
 expect(Array.isArray(descriptor.units),CODES.INVALID_INPUT,'descriptor.units must be a list');
 expect(descriptor.units.length>0,CODES.INVALID_INPUT,'descriptor.units must not be empty');
 expect(descriptor.units.length<=LIMITS.UNITS,CODES.LIMIT_EXCEEDED,'descriptor.units exceeds the '+LIMITS.UNITS+' limit');
 const kind=has(descriptor,'kind')?choice(descriptor.kind,TEST_KINDS,'descriptor.kind'):'unit';
 /* Sort by unit identity so generation never depends on the input order of the
    descriptor; the emitted order is therefore a function of the contract alone. */
 const units=[...descriptor.units].sort((left,right)=>{
  expect(isPlainObject(left)&&isPlainObject(right),CODES.INVALID_INPUT,'descriptor.units entries must be plain objects');
  return left.id<right.id?-1:left.id>right.id?1:0;
 });
 const cases=[];
 const unitIds=new Set();
 for(const unit of units){
  closedShape(unit,'descriptor.units entry',['id','required','optional'],['kind']);
  identifier(unit.id,'descriptor.units entry.id');
  expect(!unitIds.has(unit.id),CODES.CONFLICT,'descriptor.units repeats unit '+unit.id);
  unitIds.add(unit.id);
  stringList(unit.required,'descriptor.units entry.required',LIMITS.KEY,true);
  stringList(unit.optional,'descriptor.units entry.optional',LIMITS.KEY,true);
  expect(unit.required.every(name=>!unit.optional.includes(name)),
   CODES.CONFLICT,'descriptor.units entry '+unit.id+' lists a field in both required and optional');
  const unitKind=has(unit,'kind')?choice(unit.kind,TEST_KINDS,'descriptor.units entry.kind'):kind;
  const prefix=descriptor.id+':'+unit.id;
  /* Every unit is probed for closedness: an unknown field must be refused. */
  cases.push(createTestCase({
   id:prefix+':reject-unknown',title:'Unit '+unit.id+' refuses an unknown payload field',
   kind:unitKind,target:descriptor.id+'.'+unit.id,basis:'declared',requirementIds:[],
   assertion:{type:'payload-rejects-unknown',detail:{unit:unit.id}},
  }));
  if(unit.required.length>0){
   cases.push(createTestCase({
    id:prefix+':reject-missing-required',title:'Unit '+unit.id+' refuses a payload missing a required field',
    kind:unitKind,target:descriptor.id+'.'+unit.id,basis:'declared',requirementIds:[],
    assertion:{type:'payload-rejects-missing-required',detail:{unit:unit.id,missing:unit.required.length}},
   }));
  }else{
   cases.push(createTestCase({
    id:prefix+':accept-empty',title:'Unit '+unit.id+' accepts an empty payload',
    kind:unitKind,target:descriptor.id+'.'+unit.id,basis:'declared',requirementIds:[],
    assertion:{type:'payload-accepts-empty',detail:{unit:unit.id}},
   }));
  }
 }
 expect(cases.length<=LIMITS.CASES,CODES.LIMIT_EXCEEDED,'generated campaign exceeds the '+LIMITS.CASES+'-case limit');
 return Object.freeze(cases);
}

/* Deterministic scheduling. The scheduler filters the plan by the configured
   kinds, orders it stably and caps it at the configured budget. What it leaves
   out is reported as deferred with a reason, never silently dropped. */
export function scheduleTestExecution(suites,configuration,cases){
 expect(Array.isArray(suites),CODES.INVALID_INPUT,'suites must be a list');
 expect(suites.length<=LIMITS.SUITES,CODES.LIMIT_EXCEEDED,'suites exceeds the '+LIMITS.SUITES+' limit');
 createTestConfiguration(configuration);
 expect(Array.isArray(cases),CODES.INVALID_INPUT,'cases must be a list');
 const byId=new Map();
 for(const value of cases){const item=createTestCase(value);byId.set(item.id,item)}
 const ordered=[];
 const seen=new Set();
 for(const value of suites){
  const suite=createTestSuite(value);
  const names=suite.ordering==='alphabetical'?[...suite.caseIds].sort():[...suite.caseIds];
  for(const id of names){
   const item=byId.get(id);
   expect(item!==undefined,CODES.UNKNOWN_IDENTIFIER,'suite '+suite.id+' names unknown case '+id);
   if(!seen.has(id)){seen.add(id);ordered.push(item)}
  }
 }
 const selectedKinds=configuration.kinds.length>0?new Set(configuration.kinds):null;
 const selected=[];const deferred=[];
 for(const item of ordered){
  if(selectedKinds&&!selectedKinds.has(item.kind)){
   deferred.push({id:item.id,reason:'kind '+item.kind+' is not selected'});continue;
  }
  if(selected.length>=configuration.maxCases){
   deferred.push({id:item.id,reason:'configuration budget of '+configuration.maxCases+' cases is exhausted'});continue;
  }
  selected.push(item);
 }
 return Object.freeze({
  engine:TEST_ENGINE,
  configurationId:configuration.id,
  selected:Object.freeze(selected.map(item=>item.id)),
  deferred:Object.freeze(deferred.map(entry=>({...entry}))),
  selectedCount:selected.length,
  deferredCount:deferred.length,
  complete:deferred.length===0,
 });
}

/* Deterministic summary of a case list: counts by kind and by basis. These are
   counts of declared cases, never a claim about executed results. */
export function summarisePlan(cases){
 expect(Array.isArray(cases),CODES.INVALID_INPUT,'cases must be a list');
 const byKind={};const byBasis={};
 for(const value of cases){
  const item=createTestCase(value);
  byKind[item.kind]=(byKind[item.kind]||0)+1;
  byBasis[item.basis]=(byBasis[item.basis]||0)+1;
 }
 return Object.freeze({
  engine:TEST_ENGINE,total:cases.length,
  byKind:Object.freeze(byKind),byBasis:Object.freeze(byBasis),
 });
}