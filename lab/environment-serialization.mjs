/* SPDX-License-Identifier: Apache-2.0 */
/* W2-ENVIRONMENT: versioned scene serialization. An environment scene packs
   a generated environment document, its initial condition state and the
   weather scheduler into one bounded, validated JSON document following the
   lab/project.mjs storage conventions (single schema id, strict field set,
   UTF-8 byte cap, parse-serialise round-trip stability).

   Save / reopen / re-verify: serializeEnvironmentScene produces canonical
   text; parseEnvironmentScene re-admits it; verifyEnvironmentScene re-runs
   validation and reports whether a canonical re-serialisation is byte-equal
   to the stored text. No timestamps or session state travel with a scene. */
import {validateEnvironmentDocument} from './environment-generator.mjs';
import {validateConditionState} from './environment-conditions.mjs';

export const ENVIRONMENT_SCENE_SCHEMA='zarc-studio.environment-scene/1';
export const MAX_SCENE_BYTES=4000000;
export const SCENE_DOCUMENT_FIELDS=Object.freeze(['schema','environment','conditions','scheduler']);

const encoder=new TextEncoder();
const size=text=>encoder.encode(text).length;
const fail=message=>{throw new Error(message)};

function sceneText(scene){
 const text=JSON.stringify(scene);
 if(size(text)>MAX_SCENE_BYTES)fail(`Environment scene exceeds the ${MAX_SCENE_BYTES}-byte UTF-8 limit`);
 return text;
}

export function serializeEnvironmentScene({environment,conditions,scheduler}){
 if(!environment||typeof environment!=='object')fail('Scene requires an environment document');
 if(!conditions||typeof conditions!=='object')fail('Scene requires an initial condition state');
 const scene={
  schema:ENVIRONMENT_SCENE_SCHEMA,
  environment:validateEnvironmentDocument(environment),
  conditions:validateConditionState(conditions),
  scheduler:scheduler??null
 };
 if(scene.scheduler!==null){
  if(scene.scheduler.schema!=='zarc-studio.conditions-scheduler/1')fail('Scene scheduler must be a conditions scheduler');
  if(!Array.isArray(scene.scheduler.keyframes)||!scene.scheduler.keyframes.length)fail('Scene scheduler requires keyframes');
 }
 return sceneText(scene);
}

export function parseEnvironmentScene(text){
 if(typeof text!=='string')fail('Environment scene must be JSON text');
 if(size(text)>MAX_SCENE_BYTES)fail('Environment scene exceeds the byte limit');
 let source;
 try{source=JSON.parse(text)}catch{fail('Malformed environment scene JSON')}
 if(!source||typeof source!=='object'||Array.isArray(source))fail('Environment scene must be a JSON object');
 const keys=Object.keys(source);
 if(keys.length!==SCENE_DOCUMENT_FIELDS.length||!SCENE_DOCUMENT_FIELDS.every(k=>Object.hasOwn(source,k)))fail('Unsupported environment scene schema');
 if(source.schema!==ENVIRONMENT_SCENE_SCHEMA)fail('Unsupported environment scene schema: expected '+ENVIRONMENT_SCENE_SCHEMA);
 const environment=validateEnvironmentDocument(source.environment);
 const conditions=validateConditionState(source.conditions);
 let scheduler=source.scheduler;
 if(scheduler!==null){
  if(!scheduler||typeof scheduler!=='object')fail('Scene scheduler must be null or an object');
  if(scheduler.schema!=='zarc-studio.conditions-scheduler/1')fail('Unsupported scene scheduler schema');
  if(!Array.isArray(scheduler.keyframes)||!scheduler.keyframes.length)fail('Scene scheduler requires keyframes');
 }
 return {schema:ENVIRONMENT_SCENE_SCHEMA,environment,conditions,scheduler:scheduler?JSON.parse(JSON.stringify(scheduler)):null};
}

/* Re-verify: re-admit the stored text and confirm a canonical re-serialisation
   is byte-identical, so a scene that was tampered with or drifted fails. */
export function verifyEnvironmentScene(text){
 const parsed=parseEnvironmentScene(text);
 const canonical=serializeEnvironmentScene(parsed);
 const identical=canonical===text;
 return Object.freeze({
  schema:'zarc-studio.environment-scene-verification/1',
  valid:identical,
  byteLength:size(text),
  canonicalByteLength:size(canonical),
  environmentKind:parsed.environment.kind,
  conditionWeather:parsed.conditions.weather,
  schedulerPresent:parsed.scheduler!==null,
  interpretation:'Structural verification only; a valid scene is not environment or simulation qualification'
 });
}