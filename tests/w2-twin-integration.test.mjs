// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-TWIN §9–11 integration — the three contracts compose into one portable
// dataset: parameters → components → function runtime → twin dataset →
// parse → re-verification by exact re-serialization. Synthetic baselines only;
// no physical, acceptance or certification claims.
import test from 'node:test';
import assert from 'node:assert/strict';
import {classBaseline,VEHICLE_CLASSES} from '../lab/twin-vehicle-classes.mjs';
import {instantiateComponents} from '../lab/twin-components.mjs';
import {createFunctionRuntime} from '../lab/twin-functions.mjs';
import {TWIN_DATASET_SCHEMA,MAX_TWIN_DATASET_BYTES,createTwinDataset,serializeTwinDataset,parseTwinDataset} from '../lab/twin-persistence.mjs';

const build=vehicleClass=>{
 const parameters=classBaseline(vehicleClass);
 const components=instantiateComponents(parameters);
 const runtime=createFunctionRuntime(parameters,components);
 runtime.actuate('instrument-cluster','on');
 runtime.actuate('instrument-cluster','refresh',{snapshot:{speedMps:0,gear:'P'}});
 return {parameters,components,runtime};
};

test('a full twin dataset round-trips byte-exactly for every vehicle class',()=>{
 assert.ok(VEHICLE_CLASSES.length>=10);
 for(const vehicleClass of VEHICLE_CLASSES){
  const {parameters,components,runtime}=build(vehicleClass);
  const snapshot=runtime.snapshot();
  const dataset=createTwinDataset({datasetId:parameters.document().datasetId,revision:parameters.document().revision,origin:'authored',parametersModel:parameters,componentModel:components,functionSnapshot:snapshot});
  const text=serializeTwinDataset(dataset);
  const reloaded=parseTwinDataset(text);
  assert.equal(reloaded.datasetId,parameters.document().datasetId,vehicleClass);
  assert.equal(reloaded.origin,'authored',vehicleClass);
  assert.equal(JSON.stringify(reloaded.parameters.document()),JSON.stringify(parameters.document()),vehicleClass);
  assert.equal(JSON.stringify(reloaded.components.document()),JSON.stringify(components.document()),vehicleClass);
  assert.equal(JSON.stringify(reloaded.runtime.snapshot()),JSON.stringify(snapshot),vehicleClass);
  assert.deepEqual(reloaded.runtime.function('instrument-cluster').values.displayed,{speedMps:0,gear:'P'},vehicleClass);
 }
});

test('actuated function state survives the dataset round trip',()=>{
 const {parameters,components}=build('electric-vehicle');
 const runtime=createFunctionRuntime(parameters,components);
 const gears=runtime.function('gear-selection').states;
 const driveGear=gears.find(g=>!['P','N','R'].includes(g))??gears[0];
 runtime.actuate('doors','open');
 runtime.actuate('gear-selection','select',{gear:driveGear});
 runtime.actuate('battery-state','set-soc',{socPct:48});
 runtime.actuate('charging','plug-in');
 runtime.actuate('charging','start-charging');
 const snapshot=runtime.snapshot();
 const dataset=createTwinDataset({datasetId:parameters.document().datasetId,revision:parameters.document().revision,origin:'derived',parametersModel:parameters,componentModel:components,functionSnapshot:snapshot});
 const reloaded=parseTwinDataset(serializeTwinDataset(dataset));
 assert.equal(reloaded.runtime.function('doors').state,'open');
 assert.equal(reloaded.runtime.function('gear-selection').state,driveGear);
 assert.equal(reloaded.runtime.function('battery-state').values.socPct,48);
 assert.equal(reloaded.runtime.function('charging').state,'charging');
 assert.equal(JSON.stringify(reloaded.runtime.snapshot()),JSON.stringify(snapshot));
});

test('dataset identity, origin and schema are enforced fail-closed',()=>{
 const {parameters,components,runtime}=build('electric-vehicle');
 const identity={datasetId:parameters.document().datasetId,revision:parameters.document().revision,origin:'authored',parametersModel:parameters,componentModel:components,functionSnapshot:runtime.snapshot()};
 assert.throws(()=>createTwinDataset({...identity,datasetId:'bad id!'}));
 assert.throws(()=>createTwinDataset({...identity,origin:'guessed'}));
 assert.throws(()=>createTwinDataset({...identity,datasetId:'zarc:baseline:motorcycle',revision:'synthetic-baseline-1'}));
 const text=serializeTwinDataset(createTwinDataset(identity));
 assert.throws(()=>parseTwinDataset('not json'));
 assert.throws(()=>parseTwinDataset(JSON.stringify({...JSON.parse(text),schema:'studio.other/1'})));
 assert.throws(()=>parseTwinDataset('x'.repeat(MAX_TWIN_DATASET_BYTES+1)));
 assert.equal(TWIN_DATASET_SCHEMA,'studio.twin-dataset/1');
});

test('a parameters-only dataset reopens without components or functions',()=>{
 const {parameters}=build('truck');
 const dataset=createTwinDataset({datasetId:parameters.document().datasetId,revision:parameters.document().revision,origin:'imported',parametersModel:parameters,componentModel:null,functionSnapshot:null});
 const reloaded=parseTwinDataset(serializeTwinDataset(dataset));
 assert.equal(reloaded.components,null);
 assert.equal(reloaded.functions,null);
 assert.equal(reloaded.runtime,null);
 assert.equal(JSON.stringify(reloaded.parameters.document()),JSON.stringify(parameters.document()));
});