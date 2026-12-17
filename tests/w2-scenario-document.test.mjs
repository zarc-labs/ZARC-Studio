/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W2-SCENARIO: authoritative scenario document model (mission §14 goal 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {validateScenarioDocument,SCENARIO_SCHEMA,SCENARIO_STEP_MS,SCENARIO_LIMITS} from '../lab/scenario-document.mjs';

const here=fileURLToPath(new URL('.',import.meta.url));
const urban=JSON.parse(readFileSync(here+'../examples/scenarios/w2-urban-intersection.json','utf8'));
const platoon=JSON.parse(readFileSync(here+'../examples/scenarios/w2-platoon-following.json','utf8'));
const vru=JSON.parse(readFileSync(here+'../examples/scenarios/w2-vru-patterns.json','utf8'));

test('the three reference examples validate to frozen normalized documents',()=>{
  for(const raw of [urban,platoon,vru]){
    const doc=validateScenarioDocument(raw);
    assert.equal(doc.schema,SCENARIO_SCHEMA);
    assert.equal(doc.stepMs,SCENARIO_STEP_MS);
    assert.equal(doc.durationMs%SCENARIO_STEP_MS,0);
    assert.ok(Object.isFrozen(doc));
    // Re-validating the normalized document is idempotent.
    assert.deepEqual(validateScenarioDocument(doc),doc);
  }
});

test('schema, version and id are pinned',()=>{
  for(const mutate of [
    d=>{d.schema='other/1';},
    d=>{d.version=2;},
    d=>{d.id='Bad Id';},
  ]){
    const raw=structuredClone(urban);mutate(raw);
    assert.throws(()=>validateScenarioDocument(raw),/scenario/);
  }
});

test('durationMs must be a bounded multiple of the fixed step',()=>{
  for(const durationMs of [99,150,99999]){
    const raw=structuredClone(urban);raw.durationMs=durationMs;
    assert.throws(()=>validateScenarioDocument(raw),/durationMs/);
  }
});

test('unknown top-level fields are rejected with a path-qualified message',()=>{
  const raw=structuredClone(urban);raw.extra=1;
  assert.throws(()=>validateScenarioDocument(raw),/unknown field "extra"/);
});

test('stepMs may only be stated as the engine step',()=>{
  const raw=structuredClone(urban);raw.stepMs=200;
  assert.throws(()=>validateScenarioDocument(raw),/stepMs/);
});

test('actors are bounded and controllers are strictly typed',()=>{
  const many=structuredClone(urban);
  while(many.actors.length<SCENARIO_LIMITS.actors+1){
    many.actors.push(structuredClone(urban.actors[0]));
    many.actors[many.actors.length-1].id='extra'+many.actors.length;
  }
  assert.throws(()=>validateScenarioDocument(many),/actors/);
  const raw=structuredClone(urban);raw.actors[0].controller.type='warp-drive';
  assert.throws(()=>validateScenarioDocument(raw),/controller/);
});

test('geometry points are [s, x, y] with non-decreasing s within the road length',()=>{
  const raw=structuredClone(urban);raw.world.roads[0].geometry.points=[[0,0,0],[20,10,0],[60,60,0],[70,70,0]];
  assert.throws(()=>validateScenarioDocument(raw),/geometry.points/);
  const decreasing=structuredClone(urban);decreasing.world.roads[0].geometry.points=[[0,0,0],[40,40,0],[20,20,0]];
  assert.throws(()=>validateScenarioDocument(decreasing),/geometry.points/);
});

test('trigger conditions reference known actors, signals and parameters',()=>{
  const raw=structuredClone(urban);
  raw.triggers.push({id:'t-ghost',kind:'actor-arrived',actorId:'nobody',x:0,y:0,radiusM:1});
  assert.throws(()=>validateScenarioDocument(raw),/triggers\[2\]/);
  const sig=structuredClone(urban);
  sig.triggers.push({id:'t-badsig',kind:'signal-state',signalId:'main:missing',state:'red'});
  assert.throws(()=>validateScenarioDocument(sig),/signalId/);
  const param=structuredClone(platoon);
  param.triggers.push({id:'t-badparam',kind:'parameter',name:'nope',operator:'>=',value:1});
  assert.throws(()=>validateScenarioDocument(param),/parameter/);
});

test('parameter triggers with a known parameter validate',()=>{
  assert.doesNotThrow(()=>validateScenarioDocument(platoon));
  const doc=validateScenarioDocument(platoon);
  assert.equal(doc.triggers[0].condition.kind,'parameter');
  assert.equal(doc.triggers[0].condition.name,'followSpeed');
});

test('event actions require known targets',()=>{
  const raw=structuredClone(urban);
  raw.events.push({id:'e-bad',atMs:1000,actions:[{kind:'set-actor-speed',actorId:'ghost',value:2}]});
  assert.throws(()=>validateScenarioDocument(raw),/actorId/);
  const sig=structuredClone(urban);
  sig.events.push({id:'e-sig',atMs:1000,actions:[{kind:'set-signal-state',signalId:'main:light1',state:'purple'}]});
  assert.throws(()=>validateScenarioDocument(sig),/state/);
});

test('events need scheduling or a trigger and reject unknown trigger references',()=>{
  const raw=structuredClone(urban);
  raw.events.push({id:'e-floating',actions:[]});
  assert.throws(()=>validateScenarioDocument(raw),/atMs scheduling, a triggerId or an if condition/);
  const bad=structuredClone(urban);
  bad.events.push({id:'e-unknown',triggerId:'t-missing',actions:[]});
  assert.throws(()=>validateScenarioDocument(bad),/unknown trigger/);
});

test('parameter specs reject unknown keys and inconsistent ranges',()=>{
  const raw=structuredClone(platoon);
  raw.parameters.followSpeed.step=1;
  assert.throws(()=>validateScenarioDocument(raw),/default, min, max and optional sweep/);
  const bad=structuredClone(platoon);
  bad.parameters.followSpeed.max=0.5;
  assert.throws(()=>validateScenarioDocument(bad),/min <= default <= max/);
});

test('multiple precise errors are joined into one message',()=>{
  const raw=structuredClone(urban);
  raw.seed=-5;raw.durationMs=12345;
  assert.throws(()=>validateScenarioDocument(raw),error=>{
    const message=String(error.message);
    assert.match(message,/seed/);assert.match(message,/durationMs/);
    assert.match(message,/ \| /);
    return true;
  });
});

test('composition merges child documents with prefixed ids and rejects signal conflicts',()=>{
  const child=structuredClone(vru);child.id='child-vru';
  const parent={schema:SCENARIO_SCHEMA,version:1,id:'parent-doc',seed:7,durationMs:8000,
    actors:[{id:'anchor',kind:'vehicle',controller:{type:'standstill'},spawn:{x:1,y:1,heading:0}}],
    triggers:[],events:[],
    passFailCriteria:[{id:'c-anchor',metric:'final-x',actorId:'anchor',operator:'==',value:1,unit:'m'}],
    expectedOutcomes:[],termination:{atMs:8000},
    composition:{includes:[child]}};
  const merged=validateScenarioDocument(parent);
  assert.equal(merged.actors.length,vru.actors.length+1);
  assert.ok(merged.actors.some(a=>a.id==='inc0-walker'));
  assert.equal(merged.composition.includes.length,1);
  // A child that declares signals cannot merge into a parent world without them.
  const sigChild=structuredClone(urban);sigChild.id='child-urban';sigChild.durationMs=8000;sigChild.termination={atMs:8000};
  const parent2={...parent,id:'parent2',composition:{includes:[sigChild]}};
  assert.throws(()=>validateScenarioDocument(parent2));
});

test('randomization ratio is bounded',()=>{
  const raw=structuredClone(vru);raw.randomization.speedVarianceRatio=0.9;
  assert.throws(()=>validateScenarioDocument(raw),/speedVarianceRatio/);
});