// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateEnvironment} from '../lab/environment-generator.mjs';
import {createConditionsScheduler} from '../lab/environment-conditions.mjs';
import {serializeEnvironmentScene,parseEnvironmentScene,verifyEnvironmentScene,ENVIRONMENT_SCENE_SCHEMA,MAX_SCENE_BYTES,SCENE_DOCUMENT_FIELDS} from '../lab/environment-serialization.mjs';

const reference=()=>{
 const environment=generateEnvironment({kind:'urban',seed:20261216,name:'Serialization reference'});
 const scheduler=createConditionsScheduler({seed:20261216,season:'autumn',latDeg:52.52,dayOfYear:320,script:[
  {tH:0,weather:'clear',temperatureC:12},
  {tH:8,weather:'rain',temperatureC:9,precipitationMmPerH:20},
  {tH:18,weather:'fog',temperatureC:6,visibilityM:300}
 ]});
 return {environment,scheduler,conditions:scheduler.conditionsAt(5)};
};

test('scene save, reopen and re-verify are byte-stable',()=>{
 const {environment,scheduler,conditions}=reference();
 const text=serializeEnvironmentScene({environment,conditions,scheduler});
 const reopened=parseEnvironmentScene(text);
 const reserialized=serializeEnvironmentScene(reopened);
 assert.equal(reserialized,text,'canonical re-serialisation is byte-identical');
 const verification=verifyEnvironmentScene(text);
 assert.equal(verification.valid,true);
 assert.equal(verification.environmentKind,'urban');
 assert.equal(verification.conditionWeather,'clear');
 assert.equal(verification.schedulerPresent,true);
 assert.equal(verification.byteLength,verification.canonicalByteLength);
});

test('scene round-trips without a scheduler and keeps the initial condition',()=>{
 const {environment,conditions}=reference();
 const text=serializeEnvironmentScene({environment,conditions,scheduler:null});
 const reopened=parseEnvironmentScene(text);
 assert.equal(reopened.scheduler,null);
 assert.equal(reopened.conditions.weather,'clear');
 assert.equal(verifyEnvironmentScene(text).valid,true);
 assert.equal(SCENE_DOCUMENT_FIELDS.join(','),'schema,environment,conditions,scheduler');
});

test('scene parsing rejects malformed, unknown and tampered documents',()=>{
 const {environment,scheduler,conditions}=reference();
 const text=serializeEnvironmentScene({environment,conditions,scheduler});
 assert.throws(()=>parseEnvironmentScene('not json'),/Malformed/);
 assert.throws(()=>parseEnvironmentScene('[]'),/JSON object/);
 assert.throws(()=>parseEnvironmentScene(JSON.stringify({schema:ENVIRONMENT_SCENE_SCHEMA})),/schema/);
 assert.throws(()=>parseEnvironmentScene(JSON.stringify({schema:'zarc-studio.other/1',environment,conditions,scheduler:null})),/schema/);
 const tampered=JSON.parse(text);
 tampered.environment.roads[0].speedLimitKph=999;
 assert.throws(()=>parseEnvironmentScene(JSON.stringify(tampered)),/Speed limit/);
 const extraKey=JSON.parse(text);
 extraKey.sessionNotes='should not travel';
 assert.throws(()=>parseEnvironmentScene(JSON.stringify(extraKey)),/schema/);
 assert.throws(()=>verifyEnvironmentScene(text.replace('"clear"','"hail"')),/Weather/);
 assert.throws(()=>serializeEnvironmentScene({environment,conditions,scheduler:{schema:'wrong',keyframes:[{tH:0}]}}),/scheduler/);
 assert.throws(()=>serializeEnvironmentScene({conditions,scheduler:null}),/environment/);
 assert.throws(()=>serializeEnvironmentScene({environment,scheduler:null}),/condition/);
 assert.throws(()=>parseEnvironmentScene(JSON.stringify({schema:ENVIRONMENT_SCENE_SCHEMA,environment,conditions,scheduler:null}).padEnd(MAX_SCENE_BYTES+10,' ')),/byte limit/);
});