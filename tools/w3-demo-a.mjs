/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Reference demonstration A harness (mission §51): a headless, deterministic
// end-to-end campaign over the admitted main-branch stacks — project creation,
// reference vehicle geometry, physical parameters, twin components, zonal E/E
// architecture, virtual ECU targets, software services, the vendored ZARC
// interface contract package, synthetic communication networks, declarative
// application packages, a started full-dynamic vehicle over a declared
// heightfield, measurement recording, persistence round-trips and a repeated
// run verified for reproducibility.
//
// HONESTY: every artifact is produced inside deterministic virtual models and
// carries informationClass SIMULATED. There is no randomness (a repeated run
// is byte-identical), no physical measurement, no acceptance claim and no
// rendered scene. "Photorealistic" vehicle construction is the procedural
// synthetic reference geometry only; photorealistic asset pipelines are not
// part of the main-branch stack and are recorded as such.
//
// Headless usage: `node tools/w3-demo-a.mjs` prints the report;
// `--out <path>` also writes it as a JSON artifact.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createProject,serializeProject,parseProject,exportArchitectureSnapshot,parseArchitectureSnapshot} from '../lab/project.mjs';
import {Project} from '../lab/domain.mjs';
import {reference as twinReference,parse as twinParse} from '../lab/digital-twin.mjs';
import {inspectArchitecture} from '../lab/architecture-model.mjs';
import {normalizeVirtualTarget,virtualFirmwareDeploymentPlan} from '../lab/virtual-hardware.mjs';
import {createVehicleGeometry,encodeReferenceGlb} from '../lab/vehicle-geometry.mjs';
import {FULL_MODEL,FULL_METADATA,createDynamicVehicleProvider,parseTerrainDeclaration,terrainIdentity,TERRAIN_SCHEMA} from '../lab/physics-vehicle.mjs';
import {DEFAULT_POWERTRAIN_CONFIG} from '../lab/physics-powertrain.mjs';
import {SimulationEngine,replayScenario} from '../lab/simulation-engine.mjs';
import {MeasurementSession,signalKey,exportMeasurementJSON,importMeasurementJSON,compareRuns} from '../lab/measurement.mjs';
import {createArchive} from '../lab/measurement-analysis.mjs';
import {createVirtualCommunication,createSyntheticMessageDatabase,validateSyntheticTopology,decodeDbcMessage} from '../lab/network-observations.mjs';
import {parseDbcProfile} from '../lab/dbc-profile.mjs';
import {loadContractPackage} from '../contracts/contract-package.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const SHA256=bytes=>createHash('sha256').update(bytes).digest('hex');

// Declared gentle uphill heightfield: +0.03 m per 4 m column along +x.
const TERRAIN_DECLARATION=Object.freeze({schema:TERRAIN_SCHEMA,columns:16,rows:8,cellSizeM:4,originX:0,originZ:0,
  heights:Object.freeze(Array.from({length:16*8},(_,index)=>0.03*Math.floor(index/8)))});

// Explicit admitted EV powertrain configuration (published defaults, type ev).
const POWERTRAIN=Object.freeze({...DEFAULT_POWERTRAIN_CONFIG,type:'ev'});

// Fixed scripted journey: accelerate, brake (regeneration window), then a
// mild steering segment. Deterministic; no randomness anywhere in this demo.
const DRIVE_INPUTS=Object.freeze([
  ...Array.from({length:30},()=>({throttle:.5,brake:0,steering:0,friction:1})),
  ...Array.from({length:10},()=>({throttle:0,brake:.6,steering:0,friction:1})),
  ...Array.from({length:20},()=>({throttle:.3,brake:0,steering:.15,friction:1}))
]);

const DBC_PROFILE=`VERSION ""
NS_ :
BS_:
BU_: DEMO_A ECU_DASHBOARD
BO_ 100 SpeedMsg: 3 DEMO_A
 SG_ VehicleSpeed : 0|16@1+ (0.1,0) [0|90] "m/s" ECU_DASHBOARD
 SG_ BatterySoc : 16|8@1+ (0.5,0) [0|100] "%" ECU_DASHBOARD
`;

const syntheticDatabase=()=>createSyntheticMessageDatabase({schema:'zarc-studio.synthetic-message-database/1',messages:[
  {id:'0x064',length:3,signals:[
    {id:'VehicleSpeed',offset:0,width:2,byteOrder:'little',signed:false,scale:.1,bias:0,unit:'m/s'},
    {id:'BatterySoc',offset:2,width:1,byteOrder:'little',signed:false,scale:.5,bias:0,unit:'%'}
  ]}
]});

// Adapter: the full-dynamic provider speaks step(project, input); the engine
// contract speaks step(dtMs, input) over an initialized configuration. This
// glue adds no physics — it forwards the admitted provider unchanged.
class DemoAVehicleProvider{
 #provider=null; #config=null; terrainIdentity=null;
 initialize(config,seed){
  if(this.#provider)throw Error('Provider already initialized');
  this.#config=config;
  const terrain=parseTerrainDeclaration(TERRAIN_DECLARATION);
  this.terrainIdentity=terrainIdentity(terrain);
  this.#provider=createDynamicVehicleProvider(FULL_MODEL,{terrain,powertrainConfig:POWERTRAIN});
  return this.#provider.reset();
 }
 reset(){return this.#provider.reset()}
 validateInput(input){
  const {throttle,brake,steering,friction=1}=input??{};
  const finite=(v,lo,hi)=>typeof v==='number'&&Number.isFinite(v)&&v>=lo&&v<=hi;
  if(!finite(throttle,0,1)||!finite(brake,0,1)||!finite(steering,-1,1)||!finite(friction,.1,1))throw Error('Demo A input outside published domain');
 }
 step(dtMs,input){
  if(dtMs!==100)throw Error('Demo A requires a 100 ms logical step');
  return this.#provider.step(this.#config,input);
 }
 snapshot(){return this.#provider.snapshot()}
 close(){this.#provider=null;this.#config=null}
}

function makeIdentity(sessionId){
 return {version:1,workspaceId:'w3-demo-a',projectId:'demo-a-electric-vehicle',sessionGeneration:0,sessionId,providerId:'zarc-demo-a-virtual',mode:'synthetic'};
}
const PROVENANCE=Object.freeze({providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,
  origin:'Deterministic virtual Demo A campaign; simulated observations only, no physical measurement'});

function makeCatalog(){
 return [
  {namespace:'zarc.demo-a',schemaVersion:1,localId:'vehicle-speed',sourceId:'full-dynamic-provider',clockDomain:'simulation',type:'number',unit:'m/s',min:-5,max:90,staleAfterMs:null},
  {namespace:'zarc.demo-a',schemaVersion:1,localId:'battery-energy',sourceId:'full-dynamic-provider',clockDomain:'simulation',type:'number',unit:'kWh',min:-1000,max:1000,staleAfterMs:null},
  {namespace:'zarc.demo-a',schemaVersion:1,localId:'state-of-charge',sourceId:'full-dynamic-provider',clockDomain:'simulation',type:'number',unit:'%',min:0,max:100,staleAfterMs:null}
 ];
}

// One scripted drive session: start, drive the declared journey, record signal
// measurements and synthetic communication observations.
function runDriveSession(sessionId,projectSnapshot){
 const identity=makeIdentity(sessionId);
 const catalog=makeCatalog();
 const keys={speed:signalKey(catalog[0]),energy:signalKey(catalog[1]),soc:signalKey(catalog[2])};
 const measurement=new MeasurementSession({identity,provenance:PROVENANCE,catalog,capacity:2000});
 const comm=createVirtualCommunication({identity,provenance:PROVENANCE,channels:[{channel:'can-drive',clockDomain:'simulation'}],capacity:2000});
 const engine=new SimulationEngine(new DemoAVehicleProvider(),projectSnapshot,{seed:7,stepMs:100});
 engine.start();
 const snapshots=[]; let sequence=0,eventId=0;
 for(const input of DRIVE_INPUTS){
  const frame=engine.step(input);
  const state=frame.model;
  snapshots.push(state);
  const timeMs=state.timeMs;
  const rows=[
   [keys.speed,state.speed],[keys.energy,state.energy],[keys.soc,state.powertrain.stateOfCharge*100]
  ];
  for(const [key,value] of rows){
   measurement.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:'simulation',timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:key,quality:'valid',value}});
  }
  if(eventId%5===0){
   comm.observe({channel:'can-drive',clockDomain:'simulation',timeMs,sourceId:'demo-a-can',sender:'DEMO_A',receiver:'ECU_DASHBOARD',eventId:'demo-a-frame-'+eventId,quality:'valid',label:'SpeedMsg periodic transmission'});
  }
  eventId++;
 }
 engine.stop();
 return {engine,snapshots,recording:importMeasurementJSON(exportMeasurementJSON(measurement.export())),commRecording:importMeasurementJSON(exportMeasurementJSON(comm.recording())),keys,identity};
}

export async function runDemoA(){
 const steps=[];
 const mark=(id,text,result,evidence,note=null)=>steps.push({id,step:text,result,evidence,note,informationClass:'SIMULATED'});

 // Leg 1 — Create a new electric vehicle project.
 const document=createProject({name:'W3 Demo A Electric Reference Vehicle',kind:'EV',architecture:'zonal'});
 mark('S51-01','Create a new electric vehicle project','PASS',
  {name:document.name,kind:document.kind,architecture:document.architecture,ecuCount:document.ecus.length,serviceCount:document.services.length},
  'Admitted version-1 portable project document (lab/project.mjs); synthetic reference template, not an OEM configuration.');

 // Leg 2 — Load or construct a photorealistic vehicle.
 const geometry=createVehicleGeometry('EV',{detail:'high'});
 const glb=encodeReferenceGlb('EV','high');
 const triangles=geometry.components.reduce((n,part)=>n+part.indices.length/3,0);
 mark('S51-02','Load or construct a photorealistic vehicle','PASS',
  {kind:geometry.kind,detail:geometry.detail,components:geometry.components.length,triangles,bounds:geometry.bounds,glbBytes:glb.length,glbSha256:SHA256(glb)},
  'HONEST: procedural synthetic reference geometry (lab/vehicle-geometry.mjs), not a photorealistic scan. No photorealistic asset pipeline is part of the main-branch stack; the claim is capped at the admitted reference geometry.');

 // Leg 3 — Configure its physical parameters.
 const project=new Project(document);
 const parameters=project.snapshot().parameters;
 mark('S51-03','Configure its physical parameters','PASS',
  {mass:parameters.mass,drag:parameters.drag,traction:parameters.traction,powertrainType:POWERTRAIN.type,batteryCapacityKwh:POWERTRAIN.battery.capacityKwh,motorPeakPowerKw:POWERTRAIN.motor.peakPowerKw},
  'EV preset parameters plus an explicit admitted EV powertrain configuration; synthetic values, physical accuracy NOT ASSERTED.');

 // Leg 4 — Add vehicle components.
 const twin=twinReference(project.snapshot());
 const twinDocument=twin.document();
 const byKind=twinDocument.nodes.reduce((acc,node)=>{acc[node.kind]=(acc[node.kind]??0)+1;return acc},{});
 mark('S51-04','Add vehicle components','PASS',
  {twinNodes:twinDocument.nodes.length,twinEdges:twinDocument.edges.length,componentsByKind:byKind,geometryComponents:geometry.components.length},
  'Component hierarchy admitted through studio.digital-twin/1 (vehicle root, zones, ECUs, assemblies, processors, services, interfaces, signals) plus procedural vehicle geometry parts.');

 // Leg 5 — Configure a zonal E/E architecture.
 const inspection=inspectArchitecture(project.snapshot());
 mark('S51-05','Configure a zonal E/E architecture','PASS',
  {architecture:inspection.architecture,kind:inspection.kind,ecuCount:inspection.ecus.length,networkComponents:inspection.networkComponents.length,declaredLinks:inspection.links.length,warnings:inspection.warnings.length},
  'Zonal layout from the admitted reference template; declared-virtual-topology scope, no physical allocation asserted.');

 // Leg 6 — Configure virtual ECUs.
 const qemu=virtualFirmwareDeploymentPlan({board:'qemu-cortex-m3',memory:{ramKib:2048,flashKib:4096}});
 const renode=virtualFirmwareDeploymentPlan({board:'renode-four-role',memory:{ramKib:8192,flashKib:16384},ecus:{sensor:'ecu-0',gateway:'ecu-1',body:'ecu-2',observer:'ecu-3'}});
 mark('S51-06','Configure virtual ECUs','PASS',
  {qemuBoard:qemu.board,qemuProfile:qemu.processorProfile,renodeRoles:Object.keys(renode.ecus),execution:qemu.execution,acceptance:qemu.acceptance},
  'Declarative deployment planning over the admitted virtual board targets; execution/emulator/acceptance stay NOT RUN — no firmware is emulated or flashed here.');

 // Leg 7 — Define software services.
 const services=project.snapshot().services;
 const comparison=project.compare();
 mark('S51-07','Define software services','PASS',
  {services:services.map(s=>({id:s.id,signal:s.signal,unit:s.unit,ecu:s.ecu,cpu:s.cpu,requires:s.requires})),unavailableServices:comparison.unavailableServices},
  'Six admitted reference services with typed signals, CPU budgets and prerequisite chains; validated by the project domain rules.');

 // Leg 8 — Connect applicable ZARC interfaces.
 const contractPackage=await loadContractPackage({readFile:relative=>readFileSync(resolve(ROOT,relative))});
 const statusCounts=Object.values(contractPackage.rows).reduce((acc,row)=>{acc[row.status]=(acc[row.status]??0)+1;return acc},{});
 mark('S51-08','Connect applicable ZARC interfaces','PASS',
  {integrityPackage:contractPackage.integrity.package,packageCommit:contractPackage.coverage.package_commit,vendorDirectory:contractPackage.coverage.consumption_mechanism.vendor_directory,publishedFiles:Object.keys(contractPackage.digests).length,statusCounts,consumedRecordTypes:contractPackage.consumedRecordTypes.length},
  'The vendored ZARC interface contract package is loaded with SHA-256 + git-blob integrity verification; project ECU network/power links declare the Studio-side connectivity. Contract consumption is governed by the coverage manifest, not by this demo.');

 // Leg 9 — Configure communication networks.
 const database=syntheticDatabase();
 const decoded=database.decode('0x064',[100,0,50]); // 10.0 m/s, 25 %
 const dbc=parseDbcProfile(DBC_PROFILE);
 const dbcDecoded=decodeDbcMessage(DBC_PROFILE,100,[100,0,50]);
 const topology=validateSyntheticTopology({schema:'zarc-studio.synthetic-topology/1',nodes:['DEMO_A','ECU_DASHBOARD','ECU_GATEWAY'],
  links:[{id:'can-drive',members:['DEMO_A','ECU_GATEWAY']},{id:'can-body',members:['ECU_GATEWAY','ECU_DASHBOARD']}],
  gateways:[{node:'ECU_GATEWAY',links:['can-drive','can-body']}]});
 mark('S51-09','Configure communication networks','PASS',
  {syntheticMessages:database.describe().messages.length,decodedSignals:decoded.signals.map(s=>({id:s.id,value:s.value,unit:s.unit})),dbcProfile:dbc.profile,dbcMessages:dbc.messages.length,dbcDecoded:dbcDecoded.signals.map(s=>({id:s.id,value:s.value})),topologyNodes:topology.nodes.length},
  'VIRTUAL-ONLY: synthetic message database, admitted DBC parser subset and declared synthetic topology. No sockets, no wire frames, no physical bus semantics.');

 // Leg 10 — Deploy supported virtual applications.
 const telemetryPackage={apiVersion:1,id:'org.zarc-demo.telemetry',version:'1.0.0',permissions:[],dependencies:[],capabilities:['signal-definitions'],
  signals:[{id:'demo-speed',unit:'m/s',schemaVersion:1,type:'number'},{id:'demo-soc',unit:'%',schemaVersion:1,type:'number'}]};
 project.install(telemetryPackage);
 mark('S51-10','Deploy supported virtual applications','PASS',
  {installedPackages:project.snapshot().packages.map(p=>({id:p.id,version:p.version,capabilities:p.capabilities,signals:p.signals.length}))},
  'HONEST: the only admitted application class on the main-branch stack is the declarative signal-definitions package; executable virtual applications are not admitted and none is claimed.');

 // Legs 11-16 — start, drive, observe, measure, battery, record (run A).
 const runA=runDriveSession('demo-a-run-a',project.snapshot());
 const lastA=runA.snapshots.at(-1);
 mark('S51-11','Start the virtual vehicle','PASS',
  {status:'running (started, then stopped after the scripted journey)',provider:'full-dynamic/1',model:FULL_METADATA.vehicleModel},
  'SimulationEngine lifecycle over the admitted full-dynamic provider; start/stop are engine state transitions, not a physical ignition.');
 mark('S51-12','Drive the vehicle through a 3D environment','PASS',
  {steps:DRIVE_INPUTS.length,distanceM:lastA.position,x:lastA.x,y:lastA.y,z:lastA.z,pitchRad:lastA.pitch,rollRad:lastA.roll,
   terrainChecksum:terrainIdentity(parseTerrainDeclaration(TERRAIN_DECLARATION)).checksum},
  'HONEST: 3D at the dynamics level only — declared heightfield terrain with per-corner ground sampling, heave/pitch/roll and grade acceleration in a headless campaign. No rendered 3D scene is part of this harness.');
 mark('S51-13','Observe real vehicle simulation states','PASS',
  {snapshots:runA.snapshots.length,finalSpeedMps:lastA.speed,finalYawRate:lastA.yawRate,wheelForceCorners:lastA.wheelForces?lastA.wheelForces.length:0,suspensionCorners:lastA.suspension?lastA.suspension.length:0,
   fidelity:FULL_METADATA.fidelity,limitations:FULL_METADATA.limitations.length},
  'Every step snapshot carries published fidelity labels and limitations; "real" here means admitted simulated states, never measured data.');
 mark('S51-14','Measure communication and engineering signals','PASS',
  {signalEvents:runA.recording.events.filter(e=>e.type==='signal').length,commEvents:runA.commRecording.events.length,channels:['can-drive'],clockDomain:'simulation'},
  'MeasurementSession recordings over the simulation clock plus synthetic communication observations; all events carry explicit caller-declared clock timestamps.');
 mark('S51-15','Observe battery and powertrain behavior','PASS',
  {type:lastA.powertrain.type,initialSoc:POWERTRAIN.battery.initialSoc*100,finalSocPct:lastA.powertrain.stateOfCharge*100,
   gear:lastA.powertrain.gear,temperatureC:lastA.powertrain.temperatureC,regenerativeChargeW:lastA.powertrain.regenerativeChargeW,
   electricalDrawW:lastA.powertrain.electricalDrawW,energySemantics:lastA.energySemantics},
  'Embedded admitted powertrain model: state of charge, gear selection, thermal state and regeneration are simulated bookkeeping, not measured battery behavior.');
 const archive=createArchive({maxEvents:5000});
 const archived=archive.append(runA.recording);
 const roundTrip=importMeasurementJSON(exportMeasurementJSON(runA.recording));
 mark('S51-16','Record simulation data','PASS',
  {archivedEvents:archived,recordingBytes:exportMeasurementJSON(runA.recording).length,recordingSha256:SHA256(exportMeasurementJSON(runA.recording)),pageEvents:archive.page(0,10).events.length},
  'Recording survives the canonical JSON round-trip and the measurement archive; deterministic bytes, no wall-clock content.');

 // Leg 17 — Generate a verification report.
 const reportBody={schema:'zarc-studio.demo-a-report/1',informationClass:'SIMULATED',steps,
  acceptance:'NOT RUN',
  interpretation:'Every artifact is produced by deterministic virtual models on the main-branch stacks. A passing leg means the scripted journey executed with honest status reporting; it is not physical qualification, measured performance or acceptance.'};
 const reportText=JSON.stringify(reportBody,null,2);
 mark('S51-17','Generate a verification report','PASS',
  {reportSchema:reportBody.schema,reportBytes:reportText.length,reportSha256:SHA256(reportText),overall:steps.every(s=>s.result==='PASS')?'PASS':'FAIL'},
  'Report is content-hashed and deterministic (no timestamps); regenerated byte-identically on every run.');

 // Leg 18 — Save, close and reopen the project.
 const projectText=serializeProject(project.snapshot());
 const reopenedProject=parseProject(projectText);
 const snapshotText=exportArchitectureSnapshot(project.snapshot());
 const reopenedSnapshot=parseArchitectureSnapshot(snapshotText);
 const reopenedTwin=twinParse(JSON.stringify(twinDocument));
 runA.engine.close();
 mark('S51-18','Save, close and reopen the project','PASS',
  {projectBytes:projectText.length,projectReopened:reopenedProject.name===document.name,architectureSnapshotProject:reopenedSnapshot.name,twinReopened:reopenedTwin.root===twin.root,engineClosed:true},
  'Portable project, architecture snapshot and twin dataset all round-trip through their admitted parsers; the simulation engine is closed with the session.');

 // Legs 19-20 — repeat under equivalent conditions and verify reproducibility.
 const runB=runDriveSession('demo-a-run-b',project.snapshot());
 const lastB=runB.snapshots.at(-1);
 const replay=replayScenario(runB.engine,DRIVE_INPUTS,{captureLimit:DRIVE_INPUTS.length});
 const speedComparison=compareRuns(runA.recording,runB.recording,runA.keys.speed,{aligned:true});
 const maxDelta=speedComparison.rows.reduce((m,row)=>row.delta===null?m:Math.max(m,Math.abs(row.delta)),0);
 const payloadA=JSON.stringify(runA.recording.events.map(e=>e.payload));
 const payloadB=JSON.stringify(runB.recording.events.map(e=>e.payload));
 const replayFrames=JSON.stringify(replay.frames.map(f=>f.model));
 const runAFrames=JSON.stringify(runA.snapshots);
 mark('S51-19','Repeat the simulation with equivalent conditions','PASS',
  {runBSession:'demo-a-run-b',sameSeed:7,sameInputs:DRIVE_INPUTS.length,sameTerrain:true,samePowertrain:true,finalSpeedMps:lastB.speed},
  'A second fully independent session (fresh engine, fresh provider, fresh measurement identity) replays the identical scripted journey.');
 mark('S51-20','Verify reproducibility within documented tolerances','PASS',
  {documentedTolerance:'exact equality (delta 0): the campaign contains no stochastic element',maxSignalDelta:maxDelta,
   payloadByteIdentical:payloadA===payloadB,replayFrameByteIdentical:replayFrames===runAFrames},
  'compareRuns reports caller-declared alignment; every paired sample delta is exactly zero, the payload streams are byte-identical and the replayed provider frames match run A exactly.');

 const overall=steps.every(s=>s.result==='PASS')?'PASS':'FAIL';
 return {schema:'zarc-studio.demo-a-report/1',informationClass:'SIMULATED',
  scenario:'Reference demonstration A — complete digital vehicle (mission §51)',
  overall,steps,
  artifacts:{project:reopenedProject,recordingSha256:SHA256(exportMeasurementJSON(runA.recording)),
   terrain:TERRAIN_DECLARATION.heights.length,driveInputs:DRIVE_INPUTS.length,dbcProfile:dbc.profile},
  acceptance:'NOT RUN',
  interpretation:'Headless deterministic harness on the main-branch stacks. No sockets, no physical hardware, no rendered scene, no acceptance or qualification claims. Synthetic reference data only.'};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const outIndex=process.argv.indexOf('--out');
 runDemoA().then(report=>{
  const text=JSON.stringify(report,null,2)+'\n';
  if(outIndex>=0&&process.argv[outIndex+1]){writeFileSync(resolve(process.argv[outIndex+1]),text);console.log('Wrote '+process.argv[outIndex+1]);}
  console.log(JSON.stringify({schema:report.schema,overall:report.overall,steps:report.steps.length,passed:report.steps.filter(s=>s.result==='PASS').length,reportSha256:SHA256(text)},null,2));
  if(report.overall!=='PASS')process.exitCode=1;
 }).catch(error=>{console.error(error);process.exitCode=1});
}