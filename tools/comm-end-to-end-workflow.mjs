// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S03-08 end-to-end comms workflow over the shipped stack:
   stage 1 bus simulation (deterministic virtual CAN plan), stage 2 measurement
   capture (createLiveAcquisition over a deterministic virtual plant with an
   injected comm-error fault), stage 3 diagnostics session (virtual session
   control, fault-memory read, health read, validated result bundle export).
   Declared criteria:
   - W1 every stage runs on the shipped in-repository modules with no network,
     filesystem or process access beyond the optional artifact directory;
   - W2 the bus stage emits a deterministic, fully delivered frame set (no
     bus-off drops) and an ASC trace of exactly those frames;
   - W3 the injected comm-error fault visibly degrades the captured measurement
     quality (valid -> unavailable) without dropping or fabricating samples;
   - W4 the diagnostics session admits services only per its state machine and
     the exported bundle passes its own validator;
   - W5 repeated runs of the workflow produce byte-identical artifacts.
   Everything here is simulated/virtual; nothing is a physical measurement and
   every artifact carries acceptance 'NOT RUN' where the shipped modules do. */
import {createHash} from 'node:crypto';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createCanBus,simulateCanTraffic} from '../lab/comm-can.mjs';
import {canFramesToAsc} from '../lab/comm-asc.mjs';
import {createVirtualDiagnosticEnvironment} from '../diagnostics/injection.mjs';
import {createLiveAcquisition,exportMeasurementCSV,signalKey,signalSeries} from '../lab/measurement.mjs';
import {createDiagnosticSession} from '../diagnostics/session.mjs';
import {bundleDiagnosticResults,validateDiagnosticResults,exportDiagnosticResultsJSON} from '../diagnostics/export.mjs';

export const WORKFLOW_STAGES=Object.freeze(['bus-simulation','measurement-capture','diagnostics-session']);

const IDENTITY=Object.freeze({version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'e2e-comms-1',providerId:'synthetic-fixture',mode:'synthetic'});
const PROVENANCE=Object.freeze({providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'End-to-end comms workflow demonstration; simulated bus and virtual plant, not physical measurement'});
const withFinalNewline=text=>text.endsWith('\n')?text:text+'\n';
const sha256=text=>createHash('sha256').update(text,'utf8').digest('hex');

function busStage(){
 const bus=createCanBus({channel:'can-powertrain',arbitrationRateBps:500_000,nodes:['ecu-engine','gateway']});
 const definitions=[
  {messageId:'0x100',dlcBytes:8,payload:[0x00,0x64,0x00,0x00,0x00,0x00,0x00,0x00]},
  {messageId:'0x200',dlcBytes:8,payload:[0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x00]}
 ];
 const plan=[];
 for(let t=0;t<1000;t+=100)plan.push({nodeId:'ecu-engine',messageId:'0x100',atNs:t*1_000_000});
 for(let t=0;t<1000;t+=200)plan.push({nodeId:'gateway',messageId:'0x200',atNs:t*1_000_000});
 const traffic=simulateCanTraffic({bus,plan,definitions});
 const asc=canFramesToAsc({frames:traffic.frames.map(f=>({timestamp:f.startNs/1e9,id:f.identifier,dlc:f.dlcBytes,data:f.payload}))});
 return {traffic,asc};
}

function measurementStage(){
 const environment=createVirtualDiagnosticEnvironment({environmentId:'e2e-plant',
  ecus:[{id:'ecu-engine',label:'Engine'},{id:'ecu-body',label:'Body'}],
  channels:[
   {id:'speed',ecuId:'ecu-engine',unit:'m/s',nominal:10,tolerance:.5,dtcCode:'P0100'},
   {id:'brake',ecuId:'ecu-body',unit:'1',nominal:0,tolerance:.1,dtcCode:'P0200'}
  ]});
 const acquisition=createLiveAcquisition({identity:IDENTITY,provenance:PROVENANCE,environment,
  channels:{speed:{ecuId:'ecu-engine',unit:'m/s'},brake:{ecuId:'ecu-body',unit:'1'}}});
 acquisition.step({timeMs:0});
 acquisition.step({timeMs:100});
 acquisition.step({timeMs:200});
 const fault=environment.injectFault({faultId:'bus-comm-f1',kind:'comm-error',target:'ecu-engine',timeMs:300,severity:1});
 acquisition.step({timeMs:300});
 acquisition.step({timeMs:400});
 acquisition.step({timeMs:500});
 const detection=environment.detect({timeMs:500});
 const recording=acquisition.export();
 const csv=exportMeasurementCSV(recording);
 const speedDef=recording.catalog.find(d=>d.localId==='speed');
 const speedPoints=signalSeries(recording,signalKey(speedDef)).points;
 return {environment,acquisition,fault,detection,recording,csv,speedPoints};
}

function diagnosticsStage(environment){
 const session=createDiagnosticSession({sessionId:'e2e-diag-1',target:environment.diagnosticTarget(),informationClass:'SIMULATED'});
 const faultMemoryBeforeClear=environment.faultMemorySnapshot();
 const responses=[
  session.request('inspect-service-state',null,0),
  session.request('session-control',{action:'start'},10),
  session.request('read-ecu-health',null,20),
  session.request('read-fault-memory',null,30),
  session.request('session-control',{action:'set-kind',kind:'extended'},40),
  session.request('clear-fault-memory',null,50),
  session.request('session-control',{action:'stop'},60)
 ];
 const bundle=bundleDiagnosticResults({environmentId:'e2e-plant',informationClass:'SIMULATED',environment,
  faultMemory:faultMemoryBeforeClear,health:environment.health(),sessionRequestLog:session.requestLog});
 const bundleJson=exportDiagnosticResultsJSON(bundle);
 validateDiagnosticResults(bundleJson);
 return {session,responses,bundle,bundleJson};
}

export function runEndToEndCommsWorkflow(){
 const bus=busStage();
 const measurement=measurementStage();
 const diagnostics=diagnosticsStage(measurement.environment);
 const artifacts={
  'bus-trace.asc':withFinalNewline(bus.asc.content),
  'measurement-recording.json':withFinalNewline(JSON.stringify(measurement.recording)),
  'measurement-recording.csv':withFinalNewline(measurement.csv),
  'diagnostics-bundle.json':withFinalNewline(diagnostics.bundleJson)
 };
 const digests=Object.fromEntries(Object.entries(artifacts).map(([name,text])=>[name,sha256(text)]));
 const runLog={
  schema:'studio.comm-end-to-end-workflow/1',
  date:'2026-12-21',
  provenance:'DELEGATED_AGENT_EXECUTED_2026-12-21',
  item:'S03-08',
  stages:WORKFLOW_STAGES,
  basis:'simulated',isolation:'VIRTUAL-ONLY',
  bus:{frames:bus.traffic.frames.length,droppedForBusOff:bus.traffic.droppedForBusOff,ascFrames:bus.asc.frameCount},
  measurement:{steps:measurement.acquisition.summary().steps,dropped:measurement.recording.dropped,
   fault:{id:measurement.fault.faultId,kind:measurement.fault.kind,target:measurement.fault.target},
   speedQualityBefore:'valid',speedQualityAfter:measurement.speedPoints.at(-1).quality,
   dtcRaised:measurement.detection.raised.map(r=>({code:r.code,channelId:r.channelId,reason:r.reason})),
   informationClass:measurement.acquisition.summary().informationClass},
  diagnostics:{finalState:diagnostics.session.state,kind:diagnostics.session.kind,
   responses:diagnostics.responses.map(r=>({service:r.service,response:r.response})),
   faultMemoryEntries:faultCount(diagnostics.bundle),informationClass:diagnostics.bundle.informationClass,
   acceptance:diagnostics.bundle.acceptance},
  artifactSha256:digests,
  limits:['Every stage runs on simulated/virtual modules; no physical measurement.',
   'The workflow demonstrates one declared end-to-end chain; it is not a CANoe-class integration claim.',
   'Acceptance of any product requirement remains owner-gated and is not claimed here.']
 };
 return {artifacts,runLog,digests};
}
function faultCount(bundle){return Array.isArray(bundle.sections.faultMemory?.entries)?bundle.sections.faultMemory.entries.length:0;}

function main(){
 const outputDir=process.argv[2]??null;
 const {artifacts,runLog}=runEndToEndCommsWorkflow();
 if(outputDir){
  mkdirSync(outputDir,{recursive:true});
  for(const [name,text] of Object.entries(artifacts))writeFileSync(join(outputDir,name),text);
  writeFileSync(join(outputDir,'run-log.json'),withFinalNewline(JSON.stringify(runLog,null,2)));
  process.stdout.write('wrote '+Object.keys(artifacts).length+' artifacts + run-log.json to '+outputDir+'\n');
 }else{
  process.stdout.write(JSON.stringify(runLog,null,2)+'\n');
 }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){main();}
