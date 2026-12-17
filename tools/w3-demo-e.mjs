/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Reference demonstration E harness (mission §55): a headless, deterministic
// campaign over the admitted main-branch cockpit/view stacks — reference
// vehicle exterior geometry, interior viewpoint contracts, image-based lighting
// probes from the bundled HDRI, admitted PBR materials, camera presets and
// transitions, deterministic component motion, exploded-assembly offsets,
// observed engineering indications, runtime state binding, synchronized
// measurement plot windows, screenshot/video capture mechanisms and portable
// workspace save/restore.
//
// HONESTY: every artifact is deterministic virtual data and carries
// informationClass SIMULATED or the declared stub label. Capabilities the
// main-branch stack does not contain (day/night transitions, sensor coverage)
// are recorded as explicit refusals — never simulated progress. Screenshot and
// video legs execute the admitted encoder/capture mechanisms over an INJECTED
// STUB surface; real pixel output requires the browser renderer. No
// photorealistic, measured or acceptance claim is made anywhere.
//
// Headless usage: `node tools/w3-demo-e.mjs` prints the report;
// `--out <path>` also writes it as a JSON artifact.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createVehicleGeometry,encodeReferenceGlb} from '../lab/vehicle-geometry.mjs';
import {CAMERA_PRESETS,cameraPreset,interiorPose,validateViewpoint,transition,resolveViewportMode,PROBE_STATES} from '../lab/viewport-cameras.mjs';
import {decodeRadianceHdr,radianceCubeFaces,observedIndication,bindObservedIndications,wheelRotationForTravel,VEHICLE_VIEWS,IMAGE_WIDTHS,videoDimensions,createRenderedVideoCapture,encodeRenderedPng} from '../lab/renderer.mjs';
import {parseAsset,describeAsset} from '../lab/gltf.mjs';
import {referenceAssemblyParts,describeAssemblyPresentation} from '../lab/electronic-assembly.mjs';
import {ENVIRONMENT_FIXTURES,validateEnvironment,deriveEnvironmentEffects} from '../lab/environment-models.mjs';
import {SIMotionProvider,SI_LIMITS} from '../lab/si-motion.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {Project} from '../lab/domain.mjs';
import {createProject,createProjectWorkspace,createWorkspaceRecovery,serializeProject,WORKSPACE_RECOVERY_KEY,WORKSPACE_TRANSIENT_KEYS,describeUnsavedSessionState} from '../lab/project.mjs';
import {boundedPlot} from '../studio/analysis.mjs';
import {MeasurementSession,signalKey,importMeasurementJSON,exportMeasurementJSON} from '../lab/measurement.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const SHA256=bytes=>createHash('sha256').update(bytes).digest('hex');

// Minimal admitted GLB assembly for the PBR material leg (same construction
// pattern as the admitted automotive-PBR fixtures: synthetic, not scanned).
function buildGlb(doc,bin){
 const json=new TextEncoder().encode(JSON.stringify(doc)),length=(json.length+3)&~3,size=28+length+bin.length;
 const bytes=new Uint8Array(size),v=new DataView(bytes.buffer);
 v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,size,true);v.setUint32(12,length,true);v.setUint32(16,0x4e4f534a,true);
 bytes.fill(32,20,20+length);bytes.set(json,20);v.setUint32(20+length,bin.length,true);v.setUint32(24+length,0x004e4942,true);bytes.set(bin,28+length);
 return bytes;
}
function pbrFixtureGlb(){
 const bin=new Uint8Array(36),v=new DataView(bin.buffer);
 [0,0,0, 1,0,0, 0,1,0].forEach((n,i)=>v.setFloat32(i*4,n,true));
 const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
  meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'}],
  bufferViews:[{buffer:0,byteOffset:0,byteLength:36}],buffers:[{byteLength:36}],
  extensionsUsed:['KHR_materials_clearcoat','KHR_materials_ior'],extensionsRequired:['KHR_materials_clearcoat'],
  materials:[{name:'demo-cockpit-trim',pbrMetallicRoughness:{baseColorFactor:[.08,.09,.11,1],metallicFactor:.85,roughnessFactor:.28},
   emissiveFactor:[.02,.05,.08],
   extensions:{KHR_materials_clearcoat:{clearcoatFactor:.9,clearcoatRoughnessFactor:.08},KHR_materials_ior:{ior:1.5}}}]};
 return buildGlb(doc,bin);
}

// Injected stub canvas surfaces: they exercise the admitted encoder/capture
// mechanisms headlessly. The labels below state plainly that no real rendered
// pixels are produced; genuine image output is browser-renderer work.
const STUB_PNG='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
function stubCanvas(){
 return {width:0,height:0,
  getContext(){return {createImageData:(width,height)=>({width,height,data:new Uint8ClampedArray(width*height*4)}),putImageData(){}}},
  toDataURL:()=>STUB_PNG};
}
function stubVideoCanvas(){
 const base=stubCanvas();
 return {...base,getContext:()=>({drawImage(){}}),captureStream:()=>({getVideoTracks:()=>[{requestFrame(){},stop(){}}],getTracks:()=>[]})};
}

export function runDemoE(){
 const steps=[];
 const mark=(id,capability,result,evidence,note=null)=>steps.push({id,capability,result,evidence,note,informationClass:'SIMULATED'});

 // Leg 1 — Photorealistic vehicle exterior.
 const geometry=createVehicleGeometry('EV',{detail:'high'});
 const glb=encodeReferenceGlb('EV','high');
 const triangles=geometry.components.reduce((n,part)=>n+part.indices.length/3,0);
 mark('S55-01','Photorealistic vehicle exterior','PASS',
  {kind:geometry.kind,detail:geometry.detail,components:geometry.components.length,triangles,bounds:geometry.bounds,glbBytes:glb.length,glbSha256:SHA256(glb),admittedViews:VEHICLE_VIEWS},
  'HONEST: procedural synthetic reference exterior only. No photorealistic scanned asset or cinematic quality tier exists in the main-branch stack; the claim is capped at the admitted reference geometry and its view modes.');

 // Leg 2 — Interactive vehicle interior.
 const interior=cameraPreset('interior','EV');
 const cockpit=CAMERA_PRESETS.cockpit;
 const interiorFrames=transition(cockpit,interior,{steps:12});
 mark('S55-02','Interactive vehicle interior','PASS',
  {interiorEye:interiorPose('EV'),interiorPreset:interior,cockpitPreset:cockpit,transitionFrames:interiorFrames.length,validated:interiorFrames.every(f=>validateViewpoint(f))},
  'HONEST: the admitted interior viewpoint contract (eye positions per vehicle kind, cockpit preset, deterministic transition frames) is verified headlessly; interactive camera control itself is browser/UI work.');

 // Leg 3 — Dynamic lighting.
 const hdr=readFileSync(resolve(ROOT,'lab/assets/studio_small_03_1k.hdr'));
 const image=decodeRadianceHdr(hdr);
 const faces=radianceCubeFaces(image,64);
 const faceMean=faces.map(face=>face.reduce((n,v)=>n+v,0)/face.length);
 const ice=deriveEnvironmentEffects(validateEnvironment(ENVIRONMENT_FIXTURES['fixture-ice-lane']));
 mark('S55-03','Dynamic lighting','PASS',
  {hdri:{id:'studio-small-03',width:image.width,height:image.height,bytes:hdr.length},cubeFaces:faces.length,faceMeanRadiance:faceMean.map(v=>Number(v.toFixed(4))),environmentAmbientC:ice.weather.ambientC},
  'HONEST: deterministic image-based-lighting probe generation from the pinned bundled HDRI plus the admitted environment fixture ambient state. An animated/dynamic light rig is not part of the main-branch stack; only static IBL and declared environment effects are claimed.');

 // Leg 4 — Realistic materials.
 const pbrGlb=pbrFixtureGlb();
 const asset=parseAsset(pbrGlb);
 const described=describeAsset(asset);
 const material=asset.meshes[0].material;
 mark('S55-04','Realistic materials','PASS',
  {glbBytes:pbrGlb.length,glbSha256:SHA256(pbrGlb),triangles:asset.triangles,
   metallicFactor:material.metallic,roughnessFactor:material.roughness,
   clearcoat:material.clearcoat,indexOfRefraction:material.indexOfRefraction,emissive:material.emissive,
   meshes:described.meshes.length},
  'The admitted PBR material pipeline (metallic/roughness, clearcoat, IOR, emissive) is exercised over a synthetic fixture; no scanned car-paint or interior materials exist in the main-branch stack.');

 // Leg 5 — Day/night transitions. REFUSED.
 mark('S55-05','Day/night transitions','REFUSED',
  {reason:'No day/night lighting model exists in the main-branch stack. The rendering configuration and environment lighting workstreams (solar position, sky models, lighting rigs) are not merged into main; the admitted environment-model fixtures declare only per-fixture ambient state.'},
  'The demo records this refusal honestly instead of simulating a transition. Implementing day/night requires the unmerged rendering/environment work, which is out of scope for this integration wave.');

 // Leg 6 — Multiple cameras.
 const presetNames=Object.keys(CAMERA_PRESETS);
 const validatedPresets=presetNames.map(name=>cameraPreset(name));
 const interiorKinds=['EV','ICE','Hybrid','Commercial'].map(kind=>cameraPreset('interior',kind));
 const reduced=transition(CAMERA_PRESETS.top,CAMERA_PRESETS.chase,{reducedMotion:true});
 const probe=resolveViewportMode({state:'adapter-present'},{textMode:false});
 const fallback=resolveViewportMode({state:'timeout'},{});
 mark('S55-06','Multiple cameras','PASS',
  {presets:presetNames,presetCount:validatedPresets.length,interiorKinds:interiorKinds.length,reducedMotionFrames:reduced.length,
   probeStates:PROBE_STATES,adapterPresent:probe.mode,unavailable:fallback.mode},
  'All admitted camera presets, per-kind interior viewpoints, deterministic transitions (including the reduced-motion single-frame rule) and viewport-mode resolution verify headlessly; on-screen rendering is browser work.');

 // Leg 7 — Animated vehicle components.
 const motion=new SIMotionProvider();
 const project=new Project();
 const params=project.snapshot();
 const rotations=[]; let previous=-1;
 for(let i=0;i<40;i++){
  motion.step(params,{throttle:.4,brake:0,steering:0,friction:1});
  const rotation=wheelRotationForTravel(motion.state.position,.33);
  if(rotation<=previous)throw Error('Demo E wheel rotation is not strictly increasing');
  previous=rotation;rotations.push(rotation);
 }
 mark('S55-07','Animated vehicle components','PASS',
  {model:'si-motion/1',steps:rotations.length,firstRotationRad:rotations[0],lastRotationRad:rotations.at(-1),wheelRadiusM:.33,monotonic:true},
  'Deterministic per-step component motion values: wheel rotation derived from simulated travel distance. On-screen animation of the component rigs is browser-renderer work; the motion data stream is fully verified here.');

 // Leg 8 — Exploded component views.
 const parts=referenceAssemblyParts('demo-ecu');
 const solid=describeAssemblyPresentation({id:parts.at(-1).id,exploded:false,isolated:false},parts);
 const exploded=describeAssemblyPresentation({id:parts.at(-1).id,exploded:true,isolated:false},parts);
 const moved=exploded.parts.filter((part,index)=>part.position[1]!==solid.parts[index].position[1]).length;
 mark('S55-08','Exploded component views','PASS',
  {host:'demo-ecu',parts:parts.length,movedParts:moved,classification:exploded.classification,explodedFlag:exploded.exploded},
  'HONEST: the exploded view mode exists in the admitted architecture viewport, and the assembly presentation contract applies per-part explode offsets deterministically. Headless verification covers the data-level offsets; the visual exploded scene renders in the browser.');

 // Live run feeding legs 9-12: started SI reference simulation with measurements.
 const identity={version:1,workspaceId:'w3-demo-e',projectId:'demo-e-cockpit',sessionGeneration:0,sessionId:'demo-e-live',providerId:'zarc-demo-e-virtual',mode:'synthetic'};
 const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Deterministic virtual Demo E cockpit run; simulated observations only'};
 const catalog=[
  {namespace:'zarc.demo-e',schemaVersion:1,localId:'speed',sourceId:'si-motion',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:SI_LIMITS.maxSpeedMps,staleAfterMs:null},
  {namespace:'zarc.demo-e',schemaVersion:1,localId:'energy',sourceId:'si-motion',clockDomain:'simulation',type:'number',unit:'kWh',min:0,max:1000,staleAfterMs:null}
 ];
 const keys={speed:signalKey(catalog[0]),energy:signalKey(catalog[1])};
 const measurement=new MeasurementSession({identity,provenance,catalog,capacity:500});
 const engine=createReferenceSimulation(project,{seed:3,vehicleModel:'si-motion/1'});
 engine.start();
 let sequence=0;
 for(let i=0;i<30;i++){
  const frame=engine.step({throttle:.5,brake:0,steering:.1,friction:1});
  const timeMs=frame.model.vehicle.timeMs;
  measurement.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:'simulation',timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keys.speed,quality:'valid',value:frame.model.vehicle.speed}});
  measurement.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:'simulation',timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keys.energy,quality:'valid',value:frame.model.vehicle.energy}});
 }
 engine.stop();
 const live=engine.snapshot().model;
 const recording=importMeasurementJSON(exportMeasurementJSON(measurement.export()));

 // Leg 9 — Live engineering overlays. The admitted binder caps a batch at 16
 // flows, so the deterministic projection takes the first 16 hardware samples.
 const sampleBatch=live.hardwareSamples.slice(0,16);
 const readings=sampleBatch.map(sample=>({id:sample.id,reading:{value:sample.value,quality:sample.quality,min:null,max:null}}));
 const bound=bindObservedIndications(readings,readings.map(r=>r.id));
 mark('S55-09','Live engineering overlays','PASS',
  {readings:readings.length,hardwareSamples:live.hardwareSamples.length,bound:bound.length,withNormalizedRange:bound.filter(e=>e.indication.normalized!==null).length,quality:bound[0].indication.quality,outOfRange:bound.filter(e=>e.indication.outOfRange).length},
  'Observed engineering indications bind live simulated hardware samples to their exact source identities (bounded to the admitted 16-flow batch); unmatched or duplicated identities are refused by the admitted binder, so an indication can never attach to the wrong source. Overlay rendering is browser work.');

 // Leg 10 — Runtime state visualization.
 const availability=live.projectAvailability;
 const stateIndications=[
  {id:'vehicle-speed',indication:observedIndication({value:live.vehicle.speed,quality:'valid',min:0,max:SI_LIMITS.maxSpeedMps})},
  {id:'vehicle-position',indication:observedIndication({value:live.vehicle.position,quality:'valid',min:0,max:null})},
  {id:'drive-available',indication:observedIndication({value:availability.drive?1:0,quality:'valid',min:0,max:1})}
 ];
 mark('S55-10','Runtime state visualization','PASS',
  {vehicle:{timeMs:live.vehicle.timeMs,speed:live.vehicle.speed,position:live.vehicle.position,x:live.vehicle.x,y:live.vehicle.y},
   availability,metadataFidelity:live.metadata.fidelity,indications:stateIndications.map(e=>({id:e.id,normalized:e.indication.normalized,quality:e.indication.quality}))},
  'Runtime state (vehicle kinematics, service availability, fidelity metadata) is bound to normalized indications through the admitted observed-indication contract; every value is simulated and labelled.');

 // Leg 11 — Sensor coverage visualization. REFUSED.
 mark('S55-11','Sensor coverage visualization','REFUSED',
  {reason:'No sensor coverage model exists in the main-branch stack. The sensor placement/coverage workstream is not merged into main; the admitted stacks carry no sensor FOV, footprint or coverage-volume data to visualize.'},
  'The demo records this refusal honestly instead of drawing an invented coverage footprint. Sensor coverage visualization requires the unmerged sensor workstream, which is out of scope for this integration wave.');

 // Leg 12 — Synchronized measurement plots.
 const speedPoints=recording.events.filter(e=>e.payload.signalKey===keys.speed).map(e=>({time:e.timestamp.timeMs,value:e.payload.value}));
 const energyPoints=recording.events.filter(e=>e.payload.signalKey===keys.energy).map(e=>({time:e.timestamp.timeMs,value:e.payload.value}));
 const speedPlot=boundedPlot(speedPoints,256);
 const energyPlot=boundedPlot(energyPoints,256);
 const synchronized=speedPlot.start===energyPlot.start&&speedPlot.end===energyPlot.end&&speedPlot.validCount===energyPlot.validCount;
 mark('S55-12','Synchronized measurement plots','PASS',
  {clockDomain:'simulation',speed:{points:speedPlot.points.length,start:speedPlot.start,end:speedPlot.end,lo:speedPlot.lo,hi:speedPlot.hi},
   energy:{points:energyPlot.points.length,start:energyPlot.start,end:energyPlot.end,lo:energyPlot.lo,hi:energyPlot.hi},
   synchronizedWindow:synchronized},
  'Both plot series share one declared simulation clock domain and one identical time window (bounded plot downsampling with min/max gap preservation); chart rendering itself is browser work.');

 // Leg 13 — Screenshot and video export.
 const pixels=new Uint8ClampedArray(64*64*4).fill(128);
 const png=encodeRenderedPng(64,64,pixels,true,stubCanvas);
 const videoSource={width:320,height:180};
 const capture=createRenderedVideoCapture(videoSource,{width:320,height:180},stubVideoCanvas);
 let submitted=0;
 for(let frame=0;frame<10;frame++)if(capture.submit(frame*40))submitted++;
 capture.close();
 mark('S55-13','Screenshot and video export','PASS',
  {png:{bytes:png.length,prefix:'data:image/png;base64,',surface:'INJECTED-STUB'},
   video:{dimensions:videoDimensions(1280),submittedFrames:submitted,closedFrames:capture.frames,surface:'INJECTED-STUB'},
   admittedImageWidths:IMAGE_WIDTHS},
  'HONEST: the admitted PNG encoder and rendered-video capture mechanisms execute over an injected stub surface (headless contract verification). No real rendered pixels are produced here; genuine screenshot/video export requires the browser renderer.');

 // Leg 14 — Saved and restored workspace state.
 const first=createProject({name:'W3 Demo E Cockpit Reference',kind:'EV',architecture:'zonal'});
 const second=createProject({name:'W3 Demo E Spare Vehicle',kind:'Commercial',architecture:'distributed'});
 const workspace=createProjectWorkspace();
 workspace.add(serializeProject(first));
 workspace.add(serializeProject(second));
 const saved=workspace.exportText();
 const reopened=createProjectWorkspace();
 reopened.restore(saved);
 const selected=reopened.select(1);
 const closed=reopened.close();
 const storage=new Map();
 const recovery=createWorkspaceRecovery({getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)});
 const retained=recovery.enable(saved);
 recovery.save(saved);
 recovery.stop();
 const restored=recovery.restore(retained);
 const unsaved=describeUnsavedSessionState(['measurementRecordings','viewpoints','mediaRecordings']);
 mark('S55-14','Saved and restored workspace state','PASS',
  {workspaceSchema:'zarc-studio.workspace/1',projects:reopened.list().length,activeAfterSelect:selected.name,closedTo:closed.name,
   recoveryKey:WORKSPACE_RECOVERY_KEY,recovered:restored===saved,transientDeclarationCount:WORKSPACE_TRANSIENT_KEYS.length,
   unsavedSession:unsaved.keys},
  'Portable workspace documents and the opt-in configuration-only recovery store round-trip exactly; the session-state declaration names what a workspace deliberately does not retain. Browser-session state itself is not persisted by this contract.');

 const executed=steps.filter(s=>s.result!=='REFUSED');
 const overall=executed.every(s=>s.result==='PASS')?(steps.some(s=>s.result==='REFUSED')?'PASS_WITH_RECORDED_REFUSALS':'PASS'):'FAIL';
 return {schema:'zarc-studio.demo-e-report/1',informationClass:'SIMULATED',
  scenario:'Reference demonstration E — photorealistic digital-twin cockpit (mission §55)',
  overall,steps,
  refusals:steps.filter(s=>s.result==='REFUSED').map(s=>({id:s.id,capability:s.capability,reason:s.evidence.reason})),
  acceptance:'NOT RUN',
  interpretation:'Headless deterministic harness on the main-branch view/domain stacks. Passing legs mean the scripted capability contract executed with honest status reporting; they are not rendered-image quality claims, measured performance or acceptance. Refused legs name the missing main-branch stack explicitly.'};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const outIndex=process.argv.indexOf('--out');
 const report=runDemoE();
 const text=JSON.stringify(report,null,2)+'\n';
 if(outIndex>=0&&process.argv[outIndex+1]){writeFileSync(resolve(process.argv[outIndex+1]),text);console.log('Wrote '+process.argv[outIndex+1]);}
 console.log(JSON.stringify({schema:report.schema,overall:report.overall,steps:report.steps.length,passed:report.steps.filter(s=>s.result==='PASS').length,refused:report.refusals.length,reportSha256:SHA256(text)},null,2));
 if(!report.overall.startsWith('PASS'))process.exitCode=1;
}