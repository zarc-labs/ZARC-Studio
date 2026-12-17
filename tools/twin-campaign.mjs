// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* W2-TWIN — deterministic headless validation campaign.
   Exercises parameter validation, component instantiation, function-state
   transitions and serialization round-trips across all ten vehicle classes,
   the committed examples, the portable-twin projections and the asset
   registry. Writes honest artifacts to --out DIR. No clock, no randomness:
   two runs over the same inputs produce byte-identical reports.
   Simulated data only; no physical, acceptance or certification claims. */
import {mkdirSync,writeFileSync,readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {classBaseline,VEHICLE_CLASSES} from '../lab/twin-vehicle-classes.mjs';
import {createVehicleParameters,serializeVehicleParameters,parseVehicleParameters,PARAMETER_SCHEMA,parameter,COORDINATE_CONVENTION} from '../lab/twin-vehicle-parameters.mjs';
import {instantiateComponents,serializeComponentModel,parseComponentModel} from '../lab/twin-components.mjs';
import {createFunctionRuntime,parseFunctionSnapshot,functionCatalog} from '../lab/twin-functions.mjs';
import {createTwinDataset,serializeTwinDataset,parseTwinDataset} from '../lab/twin-persistence.mjs';
import {fromVehicleParameters,fromTwinComponents} from '../lab/twin-imports.mjs';
import {createAssetRegistry,parseAssetRegistry,mergeAssetRegistries} from '../lab/twin-registry.mjs';

const sha256=text=>createHash('sha256').update(text).digest('hex');
const root=new URL('../',import.meta.url);
const checks=[];
const check=(name,fn)=>{
 try{const detail=fn();checks.push({name,status:'passed',detail:detail??null});}
 catch(error){checks.push({name,status:'failed',detail:error.message});throw error;}
};

function negativeProbe(name,mutate,expectErrorFragment){
 check('negative-probe: '+name,()=>{
  const baseline=classBaseline('electric-vehicle');
  const doc=baseline.document();
  mutate(doc);
  let message=null;
  try{createVehicleParameters(doc);}catch(error){message=error.message;}
  if(message===null)throw Error('expected a validation error, got acceptance');
  if(!message.includes(expectErrorFragment))throw Error('unexpected error: '+message);
  return expectErrorFragment;
 });
}

function functionScenario(parameters,components){
 const runtime=createFunctionRuntime(parameters,components);
 const states=runtime.function('gear-selection').states;
 const driveGear=states.find(g=>!['P','N','R'].includes(g))??states[0];
 const applied=[],refused=[];
 const step=(id,event,payload,context)=>{try{runtime.actuate(id,event,payload,context);applied.push(id+':'+event);}catch(error){refused.push({id,event,reason:error.message});}};
 step('doors','open');step('doors','close');step('doors','lock');step('doors','unlock');
 step('headlights','on');step('headlights','off');
 step('hazard-lights','on');step('hazard-lights','off');
 step('indicators','set',{side:'left'});step('indicators','set',{side:'off'});
 step('interior-lighting','on');step('interior-lighting','off');
 step('gear-selection','select',{gear:driveGear});
 step('vehicle-state','ignition-accessory');step('vehicle-state','prepare-drive');step('vehicle-state','engage-drive');
 step('wheel-rotation','advance',{distanceM:5});step('wheel-rotation','advance',{distanceM:5});
 step('brakes','set-pedal',{fraction:0.4});step('brake-lights','on');step('brakes','set-pedal',{fraction:0});step('brake-lights','off');
 step('accelerator','set-pedal',{fraction:0.3});
 step('steering','set-angle',{angleDeg:12});step('steering','center');
 step('instrument-cluster','on');step('instrument-cluster','refresh',{snapshot:{speedMps:0,gear:driveGear}});
 step('infotainment','on');step('infotainment','set-volume',{volumePct:35});step('infotainment','off');
 step('charging','plug-in');step('charging','start-charging');step('charging','charging-complete');step('charging','unplug');
 step('battery-state','set-soc',{socPct:58});
 step('drive-modes','select',{mode:'sport'});
 step('vehicle-state','come-to-rest');
 // Connected chassis/cabin functions actuate against their owning models
 // (S11-10 suspension-quarter-car/1, S11-18 cabin-hvac/1).
 step('suspension','set-mode',{mode:'sport'});
 step('suspension','set-ride-height',{offsetM:0.02});
 step('climate','enable');
 step('climate','set-setpoint',{setpointC:22});
 step('climate','set-blower',{blowerPct:55});
 step('climate','disable');
 // Expected refusals, recorded honestly (unknown events stay refused by the
 // connected handlers; the UNCONNECTED refusal path remains for any future
 // unconnected declaration).
 step('suspension','set-height');
 step('climate','set-temperature',{celsius:21});
 step('gear-selection','select',{gear:states.find(g=>['R'].includes(g))??'R'},{speedMps:5});
 step('doors','open',{},{speedMps:10});
 step('steering','set-angle',{angleDeg:9999});
 step('battery-state','set-soc',{socPct:150});
 // Interlock refusals (doors locked while stationary is a legal refusal too).
 const snapshot=runtime.snapshot();
 return {runtime,applied,refused,snapshot};
}

export function runCampaign({examplesDir=new URL('examples/reference-vehicles/parametric/',root)}={}){
 check('catalog completeness: 22 mission functions',()=>{
  const catalog=functionCatalog();
  if(catalog.length!==22)throw Error('expected 22 functions, got '+catalog.length);
  const refs=catalog.map(f=>f.missionRef);
  for(let i=1;i<=22;i++){const ref='S11-'+String(i).padStart(2,'0');if(!refs.includes(ref))throw Error('missing mission ref '+ref);}
  return 'S11-01..S11-22 all declared';
 });
 check('connection honesty: every function declares an owner or is UNCONNECTED',()=>{
  const unconnected=functionCatalog().filter(f=>f.connection==='UNCONNECTED');
  for(const f of unconnected)if(f.owningModel!==null)throw Error(f.id+' claims UNCONNECTED but declares an owner');
  for(const f of functionCatalog())if(f.connection!=='UNCONNECTED'&&(f.owningModel===null||typeof f.owningModel!=='string'))throw Error(f.id+' lacks an owning model');
  return 'UNCONNECTED: '+unconnected.map(f=>f.id).join(', ');
 });
 check('suspension and climate actuate against their owning models with published-limit validation',()=>{
  const parameters=classBaseline('electric-vehicle');
  const components=instantiateComponents(parameters);
  const runtime=createFunctionRuntime(parameters,components);
  // S11-10/S11-18 are connected (CONTRACT): actuation is validated against the
  // owning models' published limits instead of being refused as UNCONNECTED.
  runtime.actuate('suspension','set-mode',{mode:'sport'});
  runtime.actuate('suspension','set-ride-height',{offsetM:0.02});
  let suspensionMessage=null;
  try{runtime.actuate('suspension','set-ride-height',{offsetM:9});}catch(error){suspensionMessage=error.message;}
  if(suspensionMessage===null||!suspensionMessage.includes('ride-height command'))throw Error('suspension envelope refusal missing or dishonest: '+suspensionMessage);
  runtime.actuate('climate','enable');
  runtime.actuate('climate','set-setpoint',{setpointC:22.5});
  runtime.actuate('climate','set-blower',{blowerPct:60});
  let climateMessage=null;
  try{runtime.actuate('climate','set-blower',{blowerPct:140});}catch(error){climateMessage=error.message;}
  if(climateMessage===null||!climateMessage.includes('blowerPct'))throw Error('climate envelope refusal missing or dishonest: '+climateMessage);
  runtime.actuate('climate','disable');
  let interlockMessage=null;
  try{runtime.actuate('climate','set-setpoint',{setpointC:22});}catch(error){interlockMessage=error.message;}
  if(interlockMessage===null||!interlockMessage.includes('enabled'))throw Error('climate interlock refusal missing or dishonest: '+interlockMessage);
  return 'suspension/climate validate published envelopes; unknown events and interlocks refuse honestly';
 });

 negativeProbe('unit mismatch is an error',doc=>{doc.parameters.dimensions.lengthM.unit='cm';},'unit mismatch');
 negativeProbe('hard-envelope violation is an error',doc=>{doc.parameters.dimensions.lengthM.value=100;},'hard envelope');
 negativeProbe('invalid provenance is an error',doc=>{doc.parameters.dimensions.lengthM.provenance='guessed';},'invalid provenance');
 negativeProbe('imported provenance requires a source',doc=>{doc.parameters.mass.curbMassKg.provenance='imported';doc.parameters.mass.curbMassKg.source=null;},'requires an explicit source');
 negativeProbe('derived cdA cross-check',doc=>{doc.parameters.aerodynamics.cdA.value=9.9;},'derived cdA');
 negativeProbe('software must target a declared ECU',doc=>{doc.parameters.software.value[0].targetEcu='no-such-ecu';},'does not reference a declared ECU');
 negativeProbe('electric drive without a battery is rejected',doc=>{delete doc.parameters.battery;},'requires a declared battery');
 check('plausibility warnings are reported, not silently accepted',()=>{
  const baseline=classBaseline('electric-vehicle');
  const doc=baseline.document();
  doc.parameters.aerodynamics.dragCoefficientCd.value=1.4;
  // keep the derived cdA cross-check consistent so the ONLY finding is the
  // plausibility warning under test
  const area=doc.parameters.aerodynamics.frontalAreaM2.value;
  doc.parameters.aerodynamics.cdA.value=Math.round(1.4*area*1e6)/1e6;
  const model=createVehicleParameters(doc);
  const report=model.report();
  if(!report.warnings.some(w=>w.path.includes('dragCoefficientCd')))throw Error('plausibility warning missing for an implausible drag coefficient');
  return 'implausible Cd accepted with an honest warning';
 });

 const classResults=[];
 for(const vehicleClass of VEHICLE_CLASSES){
  check('class '+vehicleClass+': parameter validation',()=>{
   const parameters=classBaseline(vehicleClass);
   const report=parameters.report();
   if(report.errors.length)throw Error(report.errors.map(e=>e.path+': '+e.message).join('; '));
   return {warnings:report.warnings.length};
  });
  check('class '+vehicleClass+': component instantiation is deterministic',()=>{
   const parameters=classBaseline(vehicleClass);
   const first=instantiateComponents(parameters).document();
   const second=instantiateComponents(parameters).document();
   if(JSON.stringify(first)!==JSON.stringify(second))throw Error('non-deterministic component instantiation');
   if(!first.components.length)throw Error('empty component inventory');
   return {components:first.components.length};
  });
  check('class '+vehicleClass+': serialization round-trips',()=>{
   const parameters=classBaseline(vehicleClass);
   const components=instantiateComponents(parameters);
   const {runtime,snapshot}=functionScenario(parameters,components);
   const paramText=serializeVehicleParameters(parameters);
   if(JSON.stringify(parseVehicleParameters(paramText).document())!==JSON.stringify(parameters.document()))throw Error('parameter round-trip mismatch');
   const compText=serializeComponentModel(components);
   if(JSON.stringify(parseComponentModel(compText).document())!==JSON.stringify(components.document()))throw Error('component round-trip mismatch');
   const fnText=JSON.stringify(snapshot);
   const restored=parseFunctionSnapshot(fnText,parameters,components);
   if(JSON.stringify(restored.snapshot)!==JSON.stringify(snapshot))throw Error('function snapshot round-trip mismatch');
   const dataset=createTwinDataset({datasetId:parameters.document().datasetId,revision:parameters.document().revision,origin:'authored',parametersModel:parameters,componentModel:components,functionSnapshot:snapshot});
   const datasetText=serializeTwinDataset(dataset);
   const reloaded=parseTwinDataset(datasetText);
   if(JSON.stringify(reloaded.parameters.document())!==JSON.stringify(parameters.document()))throw Error('dataset parameter re-verification failed');
   if(JSON.stringify(reloaded.components.document())!==JSON.stringify(components.document()))throw Error('dataset component re-verification failed');
   if(JSON.stringify(reloaded.runtime.snapshot())!==JSON.stringify(snapshot))throw Error('dataset function re-verification failed');
   return {applied:functionScenario(parameters,components).applied.length,refused:functionScenario(parameters,components).refused.length};
  });
  const parameters=classBaseline(vehicleClass);
  const components=instantiateComponents(parameters);
  const {runtime,applied,refused}=functionScenario(parameters,components);
  classResults.push({
   vehicleClass,
   parameterWarnings:parameters.report().warnings.length,
   components:components.count(),
   functionsApplied:applied.length,
   functionsRefused:refused.length,
   refusalReasons:[...new Set(refused.map(r=>r.reason.split(':')[0]+': '+(r.reason.match(/UNCONNECTED|not applicable|requires|must be|is not allowed/)?.[0]??'state-machine refusal')))],
   finalStates:Object.fromEntries(Object.entries(runtime.snapshot().functions).map(([id,f])=>[id,f.state]))
  });
 }

 check('projection: parameters and components enter the portable twin hierarchy',()=>{
  const parameters=classBaseline('electric-vehicle');
  const components=instantiateComponents(parameters);
  const scope={datasetId:'campaign:projection',revision:'r1',source:'W2-TWIN campaign synthetic scope',sha256:sha256('campaign')};
  const paramTwin=fromVehicleParameters(serializeVehicleParameters(parameters),scope);
  const compTwin=fromTwinComponents(serializeComponentModel(components),scope);
  const scope2={...scope,datasetId:'campaign:projection-2'};
  const registry=createAssetRegistry();
  const bound=registry.bind(paramTwin,'vehicle',{assetId:'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d',basis:'campaign projection binding; identity association only, no physical equivalence asserted'});
  const bound2=bound.bind(compTwin,'domain/components/battery-pack/main',{assetId:'f1e2d3c4-b5a6-4c7d-8e9f-0a1b2c3d4e5f',basis:'campaign projection binding; identity association only'});
  const lookup=bound2.lookup(compTwin,'domain/components/battery-pack/main');
  if(!lookup)throw Error('registry lookup failed');
  const merged=mergeAssetRegistries(bound2.document(),bound2.document());
  if(merged.added!==0||merged.repeated!==2)throw Error('registry merge semantics changed');
  void scope2;
  return {paramNodes:paramTwin.document().nodes.length,componentNodes:compTwin.document().nodes.length,bindings:bound2.count()};
 });

 check('committed examples parse, re-verify and match their manifest',()=>{
  const manifestPath=join(fileURLToPath(examplesDir),'manifest.json');
  const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
  if(manifest.assets.length<3)throw Error('expected at least three committed examples');
  const results=[];
  for(const asset of manifest.assets){
   const text=readFileSync(join(fileURLToPath(root),asset.path),'utf8');
   if(sha256(text)!==asset.sha256)throw Error(asset.name+' manifest sha256 mismatch');
   if(new TextEncoder().encode(text).length!==asset.bytes)throw Error(asset.name+' manifest byte count mismatch');
   const reloaded=parseTwinDataset(text);
   if(JSON.stringify(parseTwinDataset(serializeTwinDataset(JSON.parse(text))).parameters.document())!==JSON.stringify(reloaded.parameters.document()))throw Error(asset.name+' re-verification failed');
   results.push({name:asset.name,components:reloaded.components?reloaded.components.count():0});
  }
  return results;
 });

 check('campaign determinism: a second full run reproduces identical class results',()=>{
  const again=VEHICLE_CLASSES.map(vehicleClass=>{
   const parameters=classBaseline(vehicleClass);
   const components=instantiateComponents(parameters);
   return {warnings:parameters.report().warnings.length,components:components.count()};
  });
  const first=classResults.map(r=>({warnings:r.parameterWarnings,components:r.components}));
  if(JSON.stringify(again)!==JSON.stringify(first))throw Error('non-deterministic campaign results');
  return 'stable';
 });

 return {
  schema:'zarc-studio.twin-campaign/1',
  scope:'W2-TWIN headless validation campaign — simulated only; no physical, acceptance or certification claims. Values are repository-authored synthetic references.',
  parameterSchema:PARAMETER_SCHEMA,
  checks,
  classes:classResults,
  totals:{
   classes:VEHICLE_CLASSES.length,
   checksPassed:checks.filter(c=>c.status==='passed').length,
   checksFailed:checks.filter(c=>c.status==='failed').length,
   parameterWarnings:checks.reduce((sum,c)=>sum+(c.detail&&typeof c.detail==='object'&&'warnings' in c.detail?c.detail.warnings:0),0)
  }
 };
}

function parseArgs(argv){
 const out={};
 for(let i=0;i<argv.length;i++){
  if(argv[i]==='--out'&&argv[i+1]){out.out=argv[++i];continue;}
  throw Error('unknown argument: '+argv[i]);
 }
 return out;
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=parseArgs(process.argv.slice(2));
 if(!args.out)throw Error('--out DIR is required');
 const report=runCampaign();
 const outDir=resolve(args.out);
 mkdirSync(outDir,{recursive:true});
 const text=JSON.stringify(report,null,1);
 writeFileSync(join(outDir,'campaign-report.json'),text,'utf8');
 const datasets=[];
 const examplesDir=new URL('examples/reference-vehicles/parametric/',root);
 for(const entry of readdirSync(fileURLToPath(examplesDir)))datasets.push(entry);
 for(const name of datasets){
  const source=join(fileURLToPath(examplesDir),name,'twin-dataset.json');
  try{writeFileSync(join(outDir,name+'-twin-dataset.json'),readFileSync(source,'utf8'),'utf8');}catch{continue;}
 }
 console.log('W2-TWIN campaign complete:',report.totals.checksPassed,'passed /',report.totals.checksFailed,'failed →',outDir);
}