// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-TWIN — Twin dataset persistence following the lab/project.mjs conventions:
// configuration-only, explicit versioned schema, bounded UTF-8 size,
// deterministic serialization, full re-validation on reopen. No session state,
// no runtime state, no capture travels with a twin dataset.
//
// A twin dataset bundles the three W2-TWIN contracts:
//  - parameters: studio.vehicle-parameters/1  (§9, the W1-PHYSICS contract)
//  - components: studio.twin-components/1     (§10)
//  - functions:  studio.twin-functions/1      (§11 function-state snapshot)

import {parseVehicleParameters,serializeVehicleParameters,PARAMETER_SCHEMA,MAX_PARAMETER_BYTES} from './twin-vehicle-parameters.mjs';
import {parseComponentModel,serializeComponentModel,COMPONENT_SCHEMA,MAX_COMPONENT_BYTES} from './twin-components.mjs';
import {parseFunctionSnapshot,FUNCTION_SCHEMA,MAX_FUNCTION_BYTES} from './twin-functions.mjs';

export const TWIN_DATASET_SCHEMA='studio.twin-dataset/1';
export const MAX_TWIN_DATASET_BYTES=8388608;
const encoder=new TextEncoder();
const need=(ok,msg)=>{if(!ok)throw Error(msg);};
const clone=v=>JSON.parse(JSON.stringify(v));

export function createTwinDataset({datasetId,revision,origin,parametersModel,componentModel,functionSnapshot=null}){
 need(typeof datasetId==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:%/-]*$/.test(datasetId)&&datasetId.length<=200,'invalid twin dataset identity');
 need(typeof revision==='string'&&revision.length>0&&revision.length<=200,'invalid twin dataset revision');
 need(['authored','imported','derived'].includes(origin),'twin dataset origin must be authored, imported or derived');
 const parameters=parametersModel.document();
 need(parameters.datasetId===datasetId&&parameters.revision===revision,'parameter document identity must match the dataset identity');
 const document={
  schema:TWIN_DATASET_SCHEMA,datasetId,revision,origin,
  parameters:clone(parameters),
  components:componentModel?clone(componentModel.document()):null,
  functions:functionSnapshot?clone(functionSnapshot):null
 };
 return document;
}

export function serializeTwinDataset(document){
 need(document&&document.schema===TWIN_DATASET_SCHEMA,'expected '+TWIN_DATASET_SCHEMA);
 const text=JSON.stringify(document,null,1);
 need(encoder.encode(text).length<=MAX_TWIN_DATASET_BYTES,'twin dataset exceeds the portable byte limit');
 return text;
}

// Save → reopen → re-verify: parsing re-validates every bundled contract and
// returns live models; the caller may compare documents for byte equality.
export function parseTwinDataset(text){
 need(typeof text==='string'&&text.length<=MAX_TWIN_DATASET_BYTES&&encoder.encode(text).length<=MAX_TWIN_DATASET_BYTES,'twin dataset exceeds the portable byte limit');
 let parsed;
 try{parsed=JSON.parse(text);}catch{throw Error('Malformed twin dataset JSON');}
 need(parsed&&parsed.schema===TWIN_DATASET_SCHEMA,'expected '+TWIN_DATASET_SCHEMA);
 const parameters=parseVehicleParameters(JSON.stringify(parsed.parameters));
 need(parsed.parameters.schema===PARAMETER_SCHEMA,'parameter schema mismatch');
 const components=parsed.components?parseComponentModel(JSON.stringify(parsed.components)):null;
 let functions=null,runtime=null;
 if(parsed.functions){
  need(parsed.functions.schema===FUNCTION_SCHEMA,'function schema mismatch');
  const restored=parseFunctionSnapshot(JSON.stringify(parsed.functions),parameters,components);
  runtime=restored.runtime;functions=restored.snapshot;
 }
 // Re-verify: re-serializing the reloaded documents must reproduce the input.
 need(JSON.stringify(parameters.document())===JSON.stringify(parsed.parameters),'parameter re-verification failed');
 if(components)need(JSON.stringify(components.document())===JSON.stringify(parsed.components),'component re-verification failed');
 return {datasetId:parsed.datasetId,revision:parsed.revision,origin:parsed.origin,parameters,components,functions,runtime};
}

export {serializeVehicleParameters,serializeComponentModel,MAX_PARAMETER_BYTES,MAX_COMPONENT_BYTES,MAX_FUNCTION_BYTES};