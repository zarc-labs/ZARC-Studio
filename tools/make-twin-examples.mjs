// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* W2-TWIN — deterministic generation of the committed parametric reference
   vehicle examples. Author-original synthetic data only; no proprietary
   assets; physical accuracy NOT ASSERTED. Run: node tools/make-twin-examples.mjs */
import {mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {classBaseline} from '../lab/twin-vehicle-classes.mjs';
import {createVehicleParameters} from '../lab/twin-vehicle-parameters.mjs';
import {instantiateComponents} from '../lab/twin-components.mjs';
import {createFunctionRuntime} from '../lab/twin-functions.mjs';
import {createTwinDataset,serializeTwinDataset} from '../lab/twin-persistence.mjs';

const root=new URL('../',import.meta.url);
const dir=new URL('examples/reference-vehicles/parametric/',root);

export const EXAMPLES=Object.freeze([
 {name:'zarc-ev-sedan',vehicleClass:'electric-vehicle',datasetId:'zarc:example:ev-sedan',revision:'example-1',description:'Battery-electric passenger car (synthetic authored baseline)'},
 {name:'zarc-heavy-truck',vehicleClass:'truck',datasetId:'zarc:example:heavy-truck',revision:'example-1',description:'Rigid distribution truck (synthetic authored baseline)'},
 {name:'zarc-electric-motorcycle',vehicleClass:'motorcycle',datasetId:'zarc:example:electric-motorcycle',revision:'example-1',description:'Electric motorcycle, two wheels (synthetic authored baseline)'}
]);

export function buildExampleDataset(example){
 const baseline=classBaseline(example.vehicleClass);
 const doc=baseline.document();
 doc.datasetId=example.datasetId;doc.revision=example.revision;
 const parameters=createVehicleParameters(doc);
 const components=instantiateComponents(parameters,{datasetId:example.datasetId,revision:example.revision});
 const runtime=createFunctionRuntime(parameters,components,{datasetId:example.datasetId,revision:example.revision});
 // Deterministic demonstration scenario; every step is availability-checked
 // and refusals are recorded honestly rather than hidden.
 const states=runtime.function('gear-selection').states;
 const driveGear=states.find(g=>!['P','N','R'].includes(g))??states[0];
 const steps=[];
 const tryStep=(id,event,payload,context)=>{try{runtime.actuate(id,event,payload,context);steps.push({id,event,status:'applied'});}catch(error){steps.push({id,event,status:'refused',reason:error.message});}};
 tryStep('doors','open');tryStep('doors','close');
 tryStep('headlights','on');
 tryStep('gear-selection','select',{gear:driveGear});
 tryStep('vehicle-state','ignition-accessory');
 tryStep('vehicle-state','prepare-drive');
 tryStep('vehicle-state','engage-drive');
 tryStep('wheel-rotation','advance',{distanceM:25});
 tryStep('charging','plug-in');tryStep('charging','start-charging');
 tryStep('battery-state','set-soc',{socPct:72});
 tryStep('drive-modes','select',{mode:'eco'});
 // S11-10/S11-18 are connected functions: they actuate against their owning
 // models (lab/physics-suspension.mjs, lab/physics-climate.mjs).
 tryStep('suspension','set-mode',{mode:'sport'});
 tryStep('suspension','set-ride-height',{offsetM:0.02});
 tryStep('climate','enable');
 tryStep('climate','set-setpoint',{setpointC:22});
 tryStep('climate','set-blower',{blowerPct:55});
 tryStep('suspension','set-height'); // refused: unknown event — honest refusal, recorded
 const dataset=createTwinDataset({datasetId:example.datasetId,revision:example.revision,origin:'authored',parametersModel:parameters,componentModel:components,functionSnapshot:runtime.snapshot()});
 dataset.description=example.description;
 dataset.classification='REPOSITORY_AUTHORED_SYNTHETIC';
 dataset.physicalAccuracy='NOT ASSERTED';
 dataset.manifestNote='Deterministic generated artifact; regenerate with tools/make-twin-examples.mjs. Simulated data only; no acceptance or certification claims.';
 dataset.demonstrationScenario=steps;
 return dataset;
}

const sha256=text=>createHash('sha256').update(text).digest('hex');

export function writeExamples(){
 const assets=[];
 for(const example of EXAMPLES){
  const target=new URL(example.name+'/',dir);
  mkdirSync(target,{recursive:true});
  const dataset=buildExampleDataset(example);
  const text=serializeTwinDataset(dataset);
  writeFileSync(new URL('twin-dataset.json',target),text,'utf8');
  assets.push({name:example.name,vehicleClass:example.vehicleClass,path:'examples/reference-vehicles/parametric/'+example.name+'/twin-dataset.json',bytes:new TextEncoder().encode(text).length,sha256:sha256(text),description:example.description});
 }
 const manifest={schema:'zarc-studio.parametric-reference-vehicles/1',classification:'REPOSITORY_AUTHORED_SYNTHETIC',source:'lab/twin/vehicle-classes.mjs + lab/twin/{components,functions,persistence}.mjs',license:'Apache-2.0',manufacturerAssets:false,physicalAccuracy:'NOT ASSERTED',generatedBy:'tools/make-twin-examples.mjs (deterministic)',assets};
 writeFileSync(new URL('manifest.json',dir),JSON.stringify(manifest,null,1)+'\n','utf8');
 return manifest;
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const manifest=writeExamples();
 console.log('W2-TWIN parametric examples written:',manifest.assets.map(a=>a.name+' ('+a.bytes+' bytes, sha256 '+a.sha256.slice(0,12)+'…)').join('; '));
}