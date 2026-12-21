// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Bounded per-kind test harnesses (mission §41, S41-05..S41-17, W5 closure).

   Each harness builds a campaign from the shipped bounded test-engineering
   model (lab/w3-test-model.mjs: closed case shapes, deterministic generation
   and scheduling), executes real work against SHIPPED engines as read-only
   consumers, and accounts the outcomes through the shipped execution
   accounting (lab/w3-test-execution.mjs). Nothing here reimplements an
   engine; every harness is a consumer of one:

   * scenario        -> lab/simulation-engine.mjs (replayScenario)
   * integration     -> lab/comm-playback.mjs + lab/comm-can.mjs + engine
   * system          -> services/runtime-session-manager.mjs over the
                        documented FIXTURE loopback transport (never real
                        runtime interop)
   * regression      -> deterministic replay + lab/w3-devws-workspace.mjs diff
   * virtual-fault   -> diagnostics/injection.mjs (the SHIPPED fault engine;
                        VIRTUAL_ONLY isolation preserved)
   * model           -> lab/w3-interop-fmi.mjs bounded parser/exporter
   * communication   -> lab/comm-can/lin/uds/faults.mjs
   * performance     -> tools/w3-perf-benchmarks.mjs + tools/performance-harness.mjs
   * rendering       -> lab/renderer.mjs deterministic surfaces (the heavy
                        NullEngine path stays in the existing W1 suite; the
                        browser path is reported NOT RUN, never implied)
   * data-format     -> lab/comm-exporters.mjs + lab/comm-compatibility.mjs
   * compatibility   -> protocol-version rules + architecture/platform-stack.json
   * graphical       -> tools/w3-test-run.mjs contract campaign + a bounded
                        execution view model for a graphical surface

   Honesty rules: outcomes carry their basis (declared/measured/simulated);
   fixture and virtual runs are 'simulated', never physical claims; coverage
   is not assessed (harness cases carry no requirement linkage) and is never
   invented; the module holds no transport, device or host authority beyond
   the admitted consumer edges. */
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createTestCase,createTestSuite,createTestConfiguration,scheduleTestExecution} from '../lab/w3-test-model.mjs';
import {recordExecution,collectEvidence,accountCoverage,visualizeResults} from '../lab/w3-test-execution.mjs';
import {SimulationEngine,replayScenario} from '../lab/simulation-engine.mjs';
import {createPlaybackEngine} from '../lab/comm-playback.mjs';
import {createCanBus,simulateCanTraffic} from '../lab/comm-can.mjs';
import {createLinScheduleTable,runLinSchedule} from '../lab/comm-lin.mjs';
import {createVirtualEcu,encodeUdsRequest,UDS_SERVICES} from '../lab/comm-uds.mjs';
import {createFaultCampaign,FAULT_TYPES} from '../lab/comm-faults.mjs';
import {parseModelDescription,exportCoSimulationDescriptor} from '../lab/w3-interop-fmi.mjs';
import {checkProtocolVersionCompatibility,protocolVersionRuleSummary,formatCompatibilitySummary,roundTripValidation} from '../lab/comm-compatibility.mjs';
import {exportNetworkXml,exportSignalsYaml,exportMeasurementsCHeader,exportMeasurementsCsv,exportTraceJson} from '../lab/comm-exporters.mjs';
import {referenceDetailForTier,createAdaptiveQuality,observedIndication,videoDimensions,VEHICLE_VIEWS} from '../lab/renderer.mjs';
import {diffLines,buildDiffPanel} from '../lab/w3-devws-workspace.mjs';
import {createVirtualDiagnosticEnvironment,FAULT_KINDS,ISOLATION_LABEL} from '../diagnostics/injection.mjs';
import {createRuntimeSessionManager,verifyLedgerChain} from '../services/runtime-session-manager.mjs';
import {createLoopbackTransport} from '../services/runtime-loopback-transport.mjs';
import {runCampaign} from './w3-test-run.mjs';

export const HARNESS_ENGINE='zarc-test-harness/1';

const ASC_CONTENT=[
 'date Mon Jan  1 00:00:00.000 pm',
 'base  0.000000',
 '  0.002  456   4   01 02 03 04',
 '  0.001  123   8   11 22 33 44 55 66 77',
 '  0.001  789   2   ab cd',
].join('\n')+'\n';

const LDF_PROFILE=[
 'LIN_description_file;',
 'LIN_protocol_version = "2.1";',
 'LIN_language_version = "2.1";',
 'LIN_speed = 10 kbps;',
 'Nodes {',
 ' Master: M, 10 ms, 1 ms;',
 ' Slaves: S1;',
 '}',
 'Signals {',
 ' Speed: 16, 0, M, S1;',
 '}',
 'Frames {',
 ' Stat: 0x1, M, 2 {',
 '  Speed, 0;',
 ' }',
 '}',
].join('\n')+'\n';

const FMI_MANIFEST=[
 '<?xml version="1.0" encoding="UTF-8"?>',
 '<fmiModelDescription fmiVersion="2.0" guid="11111111-2222-3333-4444-555555555555" modelIdentifier="HarnessToy" description="bounded harness fixture" generationTool="ZARC test">',
 '  <CoSimulation modelVariablesKind="all" canRunAsSequence="true"/>',
 '  <ModelVariables>',
 '    <ScalarVariable name="throttle" value="parameter" causality="input" variability="tunable">',
 '      <Real start="0.0" unit="1"/>',
 '    </ScalarVariable>',
 '  </ModelVariables>',
 '</fmiModelDescription>',
].join('\n');

function recordingProvider(){
 const seen=[];
 return {
  seen,
  initialize(){},
  reset(){seen.length=0;},
  step(_stepMs,input){seen.push(input??{});},
  snapshot(){return {steps:seen.length};},
  close(){},
 };
}

function scenarioEngine(){
 const provider=recordingProvider();
 return {provider,engine:new SimulationEngine(provider,{},{seed:1,stepMs:100})};
}

const SCENARIO_INPUTS=Object.freeze([
 {throttle:1,brake:0},{throttle:2,brake:0},{throttle:0,brake:1},{throttle:1,brake:0},
]);

/* Shared campaign runner: schedule through the shipped model, execute each
   selected case for real, account through the shipped execution record. */
async function runHarness({campaignId,name,kind,basis='simulated',cases,execute}){
 const suite=createTestSuite({
  id:campaignId+':suite',name,
  caseIds:cases.map(item=>item.id),
  ordering:'alphabetical',
 });
 const configuration=createTestConfiguration({
  id:campaignId+':config',name,kinds:[kind],maxCases:128,parallelism:1,environment:'headless-node',
 });
 const schedule=scheduleTestExecution([suite],configuration,cases);
 const byId=new Map(cases.map(item=>[item.id,item]));
 const plan={id:campaignId+':plan',cases:schedule.selected.map(id=>({id,kind:byId.get(id).kind}))};
 const outcomes=[];
 for(const id of schedule.selected){
  try{
   const result=await execute(byId.get(id));
   outcomes.push({caseId:id,state:result.state,basis:result.basis??basis,detail:result.detail});
  }catch(error){
   outcomes.push({caseId:id,state:'errored',basis:'declared',detail:String(error&&error.message?error.message:error).slice(0,3000)});
  }
 }
 const execution=recordExecution(plan,outcomes);
 const evidence=collectEvidence(execution);
 const coverage=accountCoverage([],[],execution.outcomes.map(item=>({caseId:item.caseId,state:item.state})));
 const visualization=visualizeResults(execution,coverage);
 return Object.freeze({
  harness:HARNESS_ENGINE,campaignId,kind,
  schedule,execution,evidence,coverage,visualization,
  totals:execution.totals,
 });
}

const harnessCase=(campaignId,id,title,kind,target)=>createTestCase({
 id:campaignId+':'+id,title,kind,target,basis:'declared',requirementIds:[],
 assertion:{type:'harness-check',detail:{}},
});

/* --- S41-06 scenario orchestration/execution over the simulation engine --- */
export async function runScenarioHarness(){
 const campaignId='w3-harness:scenario';
 const cases=[
  harnessCase(campaignId,'deterministic-replay','Identical scenario inputs replay to identical engine histories','scenario','lab/simulation-engine.mjs'),
  harnessCase(campaignId,'input-ordering','Replay delivers scenario inputs in declared order','scenario','lab/simulation-engine.mjs'),
  harnessCase(campaignId,'capture-bound','Capture limit bounds retained frames and reports drops honestly','scenario','lab/simulation-engine.mjs'),
 ];
 return runHarness({campaignId,name:'Scenario orchestration harness',kind:'scenario',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  if(suffix==='deterministic-replay'){
   const first=scenarioEngine(),second=scenarioEngine();
   const a=replayScenario(first.engine,SCENARIO_INPUTS,{captureLimit:4});
   const b=replayScenario(second.engine,SCENARIO_INPUTS,{captureLimit:4});
   assert.deepEqual(first.provider.seen,second.provider.seen);
   assert.equal(JSON.stringify(a.frames),JSON.stringify(b.frames));
   return {state:'passed',detail:'two identical replays produced identical provider histories and frame records'};
  }
  if(suffix==='input-ordering'){
   const {provider,engine}=scenarioEngine();
   replayScenario(engine,SCENARIO_INPUTS,{captureLimit:0});
   assert.deepEqual(provider.seen,SCENARIO_INPUTS);
   return {state:'passed',detail:'provider observed the declared input order exactly'};
  }
  const {engine}=scenarioEngine();
  const result=replayScenario(engine,SCENARIO_INPUTS,{captureLimit:2});
  assert.equal(result.frames.length,2);
  assert.equal(result.dropped,SCENARIO_INPUTS.length-2);
  return {state:'passed',detail:'capture limit retained 2 frames and reported '+result.dropped+' dropped'};
 }});
}

/* --- S41-08 multi-module integration harness --- */
export async function runIntegrationHarness(){
 const campaignId='w3-harness:integration';
 const cases=[
  harnessCase(campaignId,'can-traffic-into-simulation','Virtual CAN traffic feeds the simulation engine as scenario inputs','integration','lab/comm-can.mjs + lab/simulation-engine.mjs'),
  harnessCase(campaignId,'playback-into-simulation','Parsed ASC playback inputs feed the simulation engine','integration','lab/comm-playback.mjs + lab/simulation-engine.mjs'),
  harnessCase(campaignId,'integration-determinism','The integrated CAN-to-simulation run replays identically','integration','lab/comm-can.mjs + lab/simulation-engine.mjs'),
 ];
 const canRun=()=>{
  const bus=createCanBus({channel:'harness-integration',nodes:['node-a','node-b']});
  const traffic=simulateCanTraffic({bus,plan:[
   {nodeId:'node-a',messageId:0x123,atNs:0},
   {nodeId:'node-b',messageId:0x100,atNs:0},
  ]});
  const {provider,engine}=scenarioEngine();
  const inputs=traffic.frames.map(frame=>({messageId:frame.messageId,startNs:frame.startNs}));
  const result=replayScenario(engine,inputs,{captureLimit:0});
  return {traffic,provider,result};
 };
 return runHarness({campaignId,name:'Multi-module integration harness',kind:'integration',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  if(suffix==='can-traffic-into-simulation'){
   const {traffic,provider,result}=canRun();
   assert.equal(traffic.frames.length,2);
   assert.equal(provider.seen.length,2);
   assert.deepEqual(provider.seen.map(input=>input.messageId),[0x123,0x100]);
   assert.equal(result.dropped,2);
   return {state:'passed',detail:'two virtual CAN frames reached the simulation provider in arbitration order'};
  }
  if(suffix==='playback-into-simulation'){
   const playback=createPlaybackEngine({kind:'asc',protocol:'can',content:ASC_CONTENT});
   const inputs=playback.engineInputs();
   const {provider,engine}=scenarioEngine();
   const result=replayScenario(engine,inputs,{captureLimit:0});
   assert.equal(inputs.length,3);
   assert.equal(provider.seen.length,3);
   assert.equal(result.dropped,3);
   return {state:'passed',detail:'parsed ASC trace replayed through the simulation engine'};
  }
  const first=canRun(),second=canRun();
  assert.equal(JSON.stringify(first.provider.seen),JSON.stringify(second.provider.seen));
  assert.equal(JSON.stringify(first.traffic.frames),JSON.stringify(second.traffic.frames));
  return {state:'passed',detail:'the integrated run is deterministic across repetitions'};
 }});
}

/* --- S41-09 system harness over engine + runtime session manager --- */
export async function runSystemHarness(){
 const campaignId='w3-harness:system';
 const cases=[
  harnessCase(campaignId,'session-lifecycle','The full session lifecycle runs over the fixture transport','system','services/runtime-session-manager.mjs'),
  harnessCase(campaignId,'interactive-refusal','Interactive capabilities stay refused at the session boundary','system','services/runtime-session-manager.mjs'),
  harnessCase(campaignId,'inspection-honesty','Session inspection reports fixture evidence and never real interop','system','services/runtime-session-manager.mjs'),
 ];
 const lifecycle=async()=>{
  const manager=createRuntimeSessionManager({transport:createLoopbackTransport(),sessionId:'harness-system'});
  await manager.discover();
  manager.configure({providerId:'native-service',profile:'native-service'});
  await manager.deploy();
  const started=await manager.start();
  return {manager,started};
 };
 return runHarness({campaignId,name:'System-level harness',kind:'system',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  if(suffix==='session-lifecycle'){
   // The native-service provider is a batch runtime: start() runs the whole
   // session to completion and leaves the manager STOPPED, so there is no
   // separate stop() transition to exercise here (a completed batch has
   // nothing running). We assert the terminal state and the ledger chain.
   const {manager,started}=await lifecycle();
   assert.equal(manager.state(),'STOPPED');
   assert.equal(started.result.state,'COMPLETED');
   assert.equal(verifyLedgerChain(manager.ledger.entries()).valid,true);
   return {state:'passed',detail:'discover-configure-deploy-start ran the batch session to completion over the fixture transport and left a valid ledger chain'};
  }
  if(suffix==='interactive-refusal'){
   const manager=createRuntimeSessionManager({transport:createLoopbackTransport()});
   const found=await manager.discover();
   assert.ok(found.registrations.length>=1);
   for(const registration of found.registrations){
    assert.ok(!registration.capabilities.includes('step'));
    assert.ok(registration.unsupported.some(entry=>entry.capability==='step'));
   }
   return {state:'passed',detail:'no provider leaked an interactive capability through discovery'};
  }
  const {manager}=await lifecycle();
  const inspection=manager.inspect();
  assert.equal(inspection.acceptance,'NOT RUN');
  assert.equal(inspection.evidence_class,'FIXTURE');
  assert.equal(inspection.real_interop,false);
  return {state:'passed',detail:'inspection labels the run FIXTURE with acceptance NOT RUN and real_interop false'};
 }});
}

/* --- S41-10 regression gate over deterministic replay/diff --- */
export async function runRegressionHarness(){
 const campaignId='w3-harness:regression';
 const cases=[
  harnessCase(campaignId,'replay-digest-stable','An unchanged scenario replays to a stable digest','regression','lab/simulation-engine.mjs'),
  harnessCase(campaignId,'changed-input-diverges','A changed scenario input changes the replay digest','regression','lab/simulation-engine.mjs'),
  harnessCase(campaignId,'diff-hunks','The shipped LCS diff engine reports hunks for a changed text','regression','lab/w3-devws-workspace.mjs'),
 ];
 const digest=inputs=>{
  const {provider,engine}=scenarioEngine();
  replayScenario(engine,inputs,{captureLimit:4});
  return JSON.stringify(provider.seen);
 };
 return runHarness({campaignId,name:'Regression harness',kind:'regression',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  if(suffix==='replay-digest-stable'){
   const a=digest(SCENARIO_INPUTS),b=digest(SCENARIO_INPUTS);
   assert.equal(a,b);
   return {state:'passed',detail:'two replays of the unchanged scenario produced the same digest'};
  }
  if(suffix==='changed-input-diverges'){
   const changed=SCENARIO_INPUTS.map((input,index)=>index===1?{throttle:9,brake:0}:input);
   assert.notEqual(digest(SCENARIO_INPUTS),digest(changed));
   return {state:'passed',detail:'the changed input produced a different replay digest'};
  }
  const oldText='alpha\nbeta\ngamma\n';
  const newText='alpha\nbeta-changed\ngamma\n';
  const hunks=diffLines(oldText,newText);
  assert.equal(hunks.identical,false);
  assert.ok(hunks.hunks.length>0);
  const panel=buildDiffPanel(oldText,newText);
  assert.equal(panel.schema,'zarc-studio.diff-panel/1');
  assert.ok(panel.hunks.length>0);
  assert.ok(panel.hunks.every(hunk=>Array.isArray(hunk.rows)&&hunk.rows.length>0));
  return {state:'passed',detail:'the LCS diff engine and the diff panel model both report the change'};
 }});
}

/* --- S41-11 virtual-fault harness wired to the shipped injection engine --- */
function virtualEnvironment(){
 return createVirtualDiagnosticEnvironment({
  environmentId:'harness-virtual',
  ecus:[{id:'ecu-a',label:'Virtual ECU A'},{id:'ecu-b',label:'Virtual ECU B'}],
  channels:[
   {id:'ch-temp',ecuId:'ecu-a',unit:'degC',nominal:90,tolerance:2,dtcCode:'P0100'},
   {id:'ch-press',ecuId:'ecu-b',unit:'kPa',nominal:100,tolerance:5,dtcCode:'P0200'},
  ],
 });
}

export async function runVirtualFaultHarness(){
 const campaignId='w3-harness:virtual-fault';
 const cases=[
  harnessCase(campaignId,'sensor-dropout-detected','A sensor-dropout fault is detected on the virtual channel','virtual-fault','diagnostics/injection.mjs'),
  harnessCase(campaignId,'comm-error-detected','A comm-error fault takes the virtual ECU unavailable','virtual-fault','diagnostics/injection.mjs'),
  harnessCase(campaignId,'logic-fault-detected','A logic fault drives a plausibility failure','virtual-fault','diagnostics/injection.mjs'),
  harnessCase(campaignId,'recovery-verified','A cleared fault recovers to the defined state','virtual-fault','diagnostics/injection.mjs'),
  harnessCase(campaignId,'isolation-and-refusals','Every virtual event is VIRTUAL_ONLY and bad targets are refused','virtual-fault','diagnostics/injection.mjs'),
 ];
 return runHarness({campaignId,name:'Virtual-fault harness',kind:'virtual-fault',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  const env=virtualEnvironment();
  env.step({timeMs:0});
  if(suffix==='sensor-dropout-detected'){
   env.injectFault({faultId:'f-drop',kind:'sensor-dropout',target:'ch-temp',timeMs:100,severity:1});
   env.step({timeMs:200});
   const detection=env.detect({timeMs:300});
   assert.ok(detection.raised.some(entry=>entry.reason==='sensor-dropout'&&entry.channelId==='ch-temp'));
   assert.ok(env.faultRecords[0].detectedAtStep!==null);
   return {state:'passed',detail:'sensor dropout raised a virtual DTC and the fault was marked detected'};
  }
  if(suffix==='comm-error-detected'){
   env.injectFault({faultId:'f-comm',kind:'comm-error',target:'ecu-a',timeMs:100,severity:1});
   env.step({timeMs:200});
   const detection=env.detect({timeMs:300});
   assert.ok(detection.raised.some(entry=>entry.reason==='comm-unavailable'&&entry.channelId==='ch-temp'));
   const health=env.health();
   assert.equal(health.ecus.find(entry=>entry.ecuId==='ecu-a').state,'UNAVAILABLE');
   assert.ok(health.interpretation.includes('not measured hardware health'));
   return {state:'passed',detail:'comm error marked the virtual ECU unavailable with an honest health interpretation'};
  }
  if(suffix==='logic-fault-detected'){
   env.injectFault({faultId:'f-logic',kind:'logic-fault',target:'ch-press',timeMs:100,severity:1});
   env.step({timeMs:200});
   const detection=env.detect({timeMs:300});
   assert.ok(detection.raised.some(entry=>entry.reason==='signal-implausible'&&entry.channelId==='ch-press'));
   return {state:'passed',detail:'the logic fault produced a plausibility detection, not a quality failure'};
  }
  if(suffix==='recovery-verified'){
   env.injectFault({faultId:'f-rec',kind:'sensor-dropout',target:'ch-temp',timeMs:100,severity:1});
   env.step({timeMs:200});
   env.detect({timeMs:300});
   env.clearFault({faultId:'f-rec',timeMs:400});
   env.step({timeMs:500});
   const report=env.verifyRecovery({timeMs:600});
   assert.equal(report.verified,true);
   assert.ok(report.faults[0].detectionLatencySteps>0);
   return {state:'passed',detail:'the cleared fault verified recovery to the defined state inside the virtual simulation'};
  }
  for(const event of env.eventLog())assert.equal(event.isolationLabel,ISOLATION_LABEL);
  assert.ok(FAULT_KINDS.includes('sensor-dropout')&&FAULT_KINDS.includes('comm-error')&&FAULT_KINDS.includes('logic-fault'));
  assert.throws(()=>env.injectFault({faultId:'f-bad',kind:'sensor-dropout',target:'nope',timeMs:700}),/Channel fault requires a known virtual channel/);
  return {state:'passed',detail:'all events carry VIRTUAL_ONLY and unknown targets are refused'};
 }});
}

/* --- S41-12 model-verification harness over the w3-interop parsers --- */
export async function runModelHarness(){
 const campaignId='w3-harness:model';
 const cases=[
  harnessCase(campaignId,'manifest-parsed','The bounded reader parses the admitted FMI declaration subset','model','lab/w3-interop-fmi.mjs'),
  harnessCase(campaignId,'export-roundtrip','An exported CoSimulation skeleton round-trips through the bounded reader','model','lab/w3-interop-fmi.mjs'),
  harnessCase(campaignId,'malformed-refused','A malformed manifest is refused, never partially accepted','model','lab/w3-interop-fmi.mjs'),
 ];
 return runHarness({campaignId,name:'Model-verification harness',kind:'model',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  if(suffix==='manifest-parsed'){
   const parsed=parseModelDescription(FMI_MANIFEST);
   assert.equal(parsed.manifest.modelIdentifier,'HarnessToy');
   assert.equal(parsed.manifest.variables.length,1);
   assert.equal(parsed.manifest.variables[0].name,'throttle');
   return {state:'passed',detail:'the admitted declaration subset parsed with one model variable'};
  }
  if(suffix==='export-roundtrip'){
   const exported=exportCoSimulationDescriptor({modelIdentifier:'HarnessToy',variables:[{name:'x',causality:'input',start:0,unit:'1'}]});
   assert.equal(exported.qualification,'NOT_QUALIFIED');
   const roundTrip=parseModelDescription(exported.xml);
   assert.equal(roundTrip.manifest.modelIdentifier,'HarnessToy');
   assert.equal(roundTrip.manifest.variables.length,1);
   return {state:'passed',detail:'the exported skeleton round-trips through the bounded reader and stays NOT_QUALIFIED'};
  }
  assert.throws(()=>parseModelDescription('<fmiModelDescription>'));
  return {state:'passed',detail:'the malformed manifest was refused'};
 }});
}

/* --- S41-13 communication harness over the shipped comm stack --- */
export async function runCommunicationHarness(){
 const campaignId='w3-harness:communication';
 const cases=[
  harnessCase(campaignId,'can-traffic','Virtual CAN traffic transmits deterministically on the declared bus','communication','lab/comm-can.mjs'),
  harnessCase(campaignId,'lin-schedule','The admitted LDF subset schedules and runs deterministically','communication','lab/comm-lin.mjs'),
  harnessCase(campaignId,'uds-session','A virtual ECU answers Tester Present and refuses an unsupported service','communication','lab/comm-uds.mjs'),
  harnessCase(campaignId,'fault-campaign','A virtual fault campaign runs under the isolation authorization','communication','lab/comm-faults.mjs'),
 ];
 return runHarness({campaignId,name:'Communication harness',kind:'communication',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  if(suffix==='can-traffic'){
   const bus=createCanBus({channel:'harness-comm',nodes:['node-a','node-b']});
   const traffic=simulateCanTraffic({bus,plan:[
    {nodeId:'node-a',messageId:0x123,atNs:0},
    {nodeId:'node-b',messageId:0x100,atNs:0},
   ]});
   assert.equal(traffic.frames.length,2);
   assert.equal(traffic.frames[0].messageId,0x123);
   assert.equal(bus.summary().frameCount,2);
   assert.equal(bus.busState('node-a').state,'error-active');
   return {state:'passed',detail:'two planned frames transmitted with error counters intact'};
  }
  if(suffix==='lin-schedule'){
   const table=createLinScheduleTable({profileText:LDF_PROFILE,table:{name:'harness',slots:[{frame:'Stat'}]}});
   const run=runLinSchedule({table,cycles:2});
   assert.equal(table.slots.length,1);
   assert.equal(run.slots.length,2);
   return {state:'passed',detail:'the LIN schedule ran two cycles of the declared table'};
  }
  if(suffix==='uds-session'){
   const ecu=createVirtualEcu({});
   const present=encodeUdsRequest({serviceId:UDS_SERVICES.TESTER_PRESENT,subFunction:0});
   const positive=ecu.handleRequest(present.bytes);
   assert.equal(positive.serviceId,UDS_SERVICES.TESTER_PRESENT|0x40);
   const reset=encodeUdsRequest({serviceId:UDS_SERVICES.ECU_RESET,subFunction:1});
   const negative=ecu.handleRequest(reset.bytes);
   assert.equal(negative.bytes[0],0x7F);
   return {state:'passed',detail:'Tester Present answered positively and an unsupported service was refused'};
  }
  const campaign=createFaultCampaign({name:'harness-comm',faults:[
   {faultType:FAULT_TYPES.FRAME_LOSS,target:'ch-1',payload:new Uint8Array(2)},
  ]});
  const report=campaign.run();
  assert.equal(report.total,1);
  assert.equal(report.authorization.environment,'VIRTUAL-ONLY');
  assert.ok(report.results[0].result);
  return {state:'passed',detail:'the fault campaign ran under the virtual-only authorization'};
 }});
}

/* --- S41-14 performance measurement harness --- */
export async function runPerformanceHarness(){
 const campaignId='w3-harness:performance';
 const cases=[
  harnessCase(campaignId,'benchmark-suite','The shipped benchmark suite runs and labels its basis','performance','tools/w3-perf-benchmarks.mjs'),
  harnessCase(campaignId,'interval-summary','Interval summarisation reports bounded percentiles','performance','tools/performance-harness.mjs'),
  harnessCase(campaignId,'budget-honesty','An unset budget stays NOT SET instead of implying a verdict','performance','tools/w3-perf-benchmarks.mjs'),
 ];
 const {runBenchmarkSuite,runSceneWorkload}=await import('./w3-perf-benchmarks.mjs');
 const {summarizeIntervals}=await import('./performance-harness.mjs');
 return runHarness({campaignId,name:'Performance measurement harness',kind:'performance',basis:'measured',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  if(suffix==='benchmark-suite'){
   const report=runBenchmarkSuite({items:100,queries:25,chunks:200,capacity:8,records:100});
   assert.equal(report.workloads.length,3);
   assert.equal(report.basis,'measured-in-this-environment');
   return {state:'passed',detail:'three workloads ran; timings are host observations, not hardware qualification'};
  }
  if(suffix==='interval-summary'){
   const summary=summarizeIntervals([4,1,3,2]);
   assert.equal(summary.count,4);
   assert.equal(summary.minMs,1);
   assert.equal(summary.maxMs,4);
   assert.ok(summary.p95Ms>=summary.p50Ms);
   return {state:'passed',detail:'percentile summary is monotonic and bounded'};
  }
  const result=runSceneWorkload({items:100,queries:20});
  assert.equal(result.budget.status,'NOT SET');
  assert.equal(result.budget.basis,'simulated-budget-unset');
  return {state:'passed',detail:'the unset budget is reported honestly as NOT SET'};
 }});
}

/* --- S41-15 rendering verification harness --- */
export async function runRenderingHarness(){
 const campaignId='w3-harness:rendering';
 const cases=[
  harnessCase(campaignId,'view-surfaces','The renderer view and capture surfaces stay bounded and deterministic','rendering','lab/renderer.mjs'),
  harnessCase(campaignId,'adaptive-quality','Adaptive quality responds to declared hints deterministically','rendering','lab/renderer.mjs'),
  harnessCase(campaignId,'indication-honesty','Non-valid observations never produce an invented number','rendering','lab/renderer.mjs'),
 ];
 return runHarness({campaignId,name:'Rendering verification harness',kind:'rendering',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  if(suffix==='view-surfaces'){
   assert.equal(VEHICLE_VIEWS.length,11);
   assert.equal(referenceDetailForTier(0,'ultra'),'high');
   assert.equal(referenceDetailForTier(2),'low');
   assert.deepEqual(videoDimensions(1920),{width:1920,height:1080,bitrate:4000000});
   return {state:'passed',detail:'view tiers, capture dimensions and detail selection are deterministic'};
  }
  if(suffix==='adaptive-quality'){
   const quality=createAdaptiveQuality({hardwareConcurrency:8,deviceMemory:8});
   assert.equal(quality.settings().tier,0);
   assert.equal(quality.setMode('battery').tier,3);
   const weak=createAdaptiveQuality({hardwareConcurrency:2,deviceMemory:2});
   assert.equal(weak.settings().tier,2);
   return {state:'passed',detail:'declared hints select the documented tiers without wall-clock input'};
  }
  const invalid=observedIndication({quality:'disconnected',value:null});
  assert.equal(invalid.value,null);
  const valid=observedIndication({quality:'valid',value:5,min:0,max:10});
  assert.equal(valid.normalized,0.5);
  const clamped=observedIndication({quality:'valid',value:42,min:0,max:10});
  assert.equal(clamped.clamped,true);
  assert.equal(clamped.value,10);
  return {state:'passed',detail:'non-valid readings stay null and out-of-range values are clamped and reported'};
 }});
}

/* --- S41-16 data-format verification harness --- */
export async function runDataFormatHarness(){
 const campaignId='w3-harness:data-format';
 const cases=[
  harnessCase(campaignId,'exporters','The shipped exporters emit bounded, parseable content','data-format','lab/comm-exporters.mjs'),
  harnessCase(campaignId,'format-summary','The format compatibility summary accounts every registry entry','data-format','lab/comm-compatibility.mjs'),
  harnessCase(campaignId,'round-trip-honesty','Round-trip support is only claimed where parse and write both exist','data-format','lab/comm-compatibility.mjs'),
 ];
 return runHarness({campaignId,name:'Data-format verification harness',kind:'data-format',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  if(suffix==='exporters'){
   const topology={schema:'zarc-studio.network-topology/1',name:'harness',nodes:[{id:'n1',type:'ecu'}],channels:[{id:'c1',protocol:'can'}]};
   const xml=exportNetworkXml({topology});
   assert.ok(xml.content.includes('<?xml'));
   const yaml=exportSignalsYaml({signals:[{name:'Speed',startBit:0,length:16,factor:0.1,unit:'km/h'}]});
   assert.ok(yaml.content.includes('Speed'));
   const header=exportMeasurementsCHeader({measurements:[{name:'EngineSpeed',dataType:'uint32_t',address:0x1000}]});
   assert.ok(header.content.includes('uint32_t'));
   const csv=exportMeasurementsCsv({measurements:[{timestamp:0,EngineSpeed:1000},{timestamp:0.1,EngineSpeed:1100}]});
   assert.ok(csv.content.includes('timestamp'));
   const json=exportTraceJson({trace:{frames:[{id:0x100,data:[1,2,3]}]}});
   assert.ok(json.content.includes('frames'));
   return {state:'passed',detail:'all five exporter surfaces emitted bounded content'};
  }
  if(suffix==='format-summary'){
   const summary=formatCompatibilitySummary();
   assert.equal(summary.totalFormats,summary.supportedCount+summary.notSupportedCount);
   assert.equal(summary.basis,'simulated');
   return {state:'passed',detail:'the summary accounts the whole format registry with an honest basis'};
  }
  const both=formatCompatibilitySummary();
  assert.ok(both.supported.length>0);
  const probe=roundTripValidation({formatName:'no-such-format'});
  assert.equal(probe.valid,false);
  const supported=both.supported[0];
  assert.equal(roundTripValidation({formatName:supported}).valid,true);
  return {state:'passed',detail:'round-trip claims track parse+write support exactly'};
 }});
}

/* --- S41-17 compatibility harness over platform-stack + format matrices --- */
export async function runCompatibilityHarness(){
 const campaignId='w3-harness:compatibility';
 const cases=[
  harnessCase(campaignId,'version-rules','The bounded protocol-version rules decide declared compatibility','compatibility','lab/comm-compatibility.mjs'),
  harnessCase(campaignId,'can-family-mixing','CAN/CAN FD mixing refuses undeclared capabilities','compatibility','lab/comm-compatibility.mjs'),
  harnessCase(campaignId,'platform-stack-matrix','The platform-stack matrix stays a source-level review, never qualification','compatibility','architecture/platform-stack.json'),
 ];
 const platformStackPath=fileURLToPath(new URL('../architecture/platform-stack.json',import.meta.url));
 return runHarness({campaignId,name:'Compatibility harness',kind:'compatibility',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  if(suffix==='version-rules'){
   const ok=checkProtocolVersionCompatibility({protocol:'someip-interface',offeredMajor:1,offeredMinor:2,requestedMajor:1,requestedMinor:2});
   assert.equal(ok.compatible,true);
   const mismatch=checkProtocolVersionCompatibility({protocol:'someip-interface',offeredMajor:1,offeredMinor:2,requestedMajor:2,requestedMinor:0});
   assert.equal(mismatch.compatible,false);
   const summary=protocolVersionRuleSummary();
   assert.equal(summary.ruleCount,4);
   assert.equal(summary.basis,'simulated');
   return {state:'passed',detail:'major-version mismatch refused; rule summary accounts all four protocols'};
  }
  if(suffix==='can-family-mixing'){
   const mixed=checkProtocolVersionCompatibility({protocol:'can-family',networkFormat:'can-fd',nodes:[
    {id:'fd-node',canFdCapable:true},{id:'classic-node',canFdCapable:false},
   ]});
   assert.equal(mixed.compatible,false);
   assert.equal(mixed.problems.length,1);
   const clean=checkProtocolVersionCompatibility({protocol:'can-family',networkFormat:'can-fd',nodes:[{id:'fd-node',canFdCapable:true}]});
   assert.equal(clean.compatible,true);
   return {state:'passed',detail:'a classic-only node on a CAN FD network is refused, not downgraded'};
  }
  const stack=JSON.parse(readFileSync(platformStackPath,'utf8'));
  assert.equal(stack.schema,1);
  assert.ok(stack.candidates.length>0);
  assert.equal(stack.qualification.nativeFramework,'NOT_QUALIFIED');
  assert.equal(stack.qualification.productAcceptance,'NOT_RUN');
  assert.ok(stack.scope.includes('not platform qualification'));
  return {state:'passed',detail:'the platform-stack matrix is a source-level review with qualification fields intact'};
 }});
}

/* --- S41-05 graphical test execution over the shipped headless runner --- */
export async function runGraphicalExecution(){
 const campaignId='w3-harness:graphical-execution';
 const cases=[
  harnessCase(campaignId,'execution-view-rows','The contract campaign renders bounded graphical execution rows','unit','tools/w3-test-run.mjs'),
  harnessCase(campaignId,'report-determinism','The campaign report replays identically','unit','tools/w3-test-run.mjs'),
  harnessCase(campaignId,'browser-path-honesty','The browser execution path is reported, never implied','unit','tools/browser-smoke.mjs'),
 ];
 /* The harness never launches a browser itself; it reports the browser execution
    path honestly instead of implying one ran. With Playwright installed the
    graphical pass exists and is executed by tools/w3-test-run.mjs --graphical
    (and tools/browser-smoke.mjs for the workspace smoke); without it the pass
    cannot run and the report says so. Both branches keep the delegation and the
    not-run-by-this-harness fact stated. */
 let browserPath;
 try{
  createRequire(import.meta.url).resolve('playwright');
  browserPath='NOT RUN by this harness: the graphical browser pass is executed by tools/w3-test-run.mjs --graphical and tools/browser-smoke.mjs against the served workspace, and Playwright is installed in this environment';
 }catch{
  browserPath='NOT RUN: the graphical browser pass is delegated to the existing tools/browser-smoke.mjs runner and requires Playwright, which is not installed in this environment';
 }
 const result=await runHarness({campaignId,name:'Graphical test execution harness',kind:'unit',basis:'measured',cases,execute:async testCase=>{
  const suffix=testCase.id.split(':').pop();
  const campaign=runCampaign();
  if(suffix==='execution-view-rows'){
   assert.ok(campaign.execution.outcomes.length>0);
   const rows=campaign.execution.outcomes.map(outcome=>({caseId:outcome.caseId,kind:'unit',state:outcome.state}));
   assert.ok(rows.every(row=>['passed','failed','errored','skipped'].includes(row.state)));
   return {state:'passed',detail:rows.length+' execution rows rendered for the graphical surface'};
  }
  if(suffix==='report-determinism'){
   const again=runCampaign();
   assert.equal(campaign.json,again.json);
   assert.equal(campaign.execution.totals.passed,again.execution.totals.passed);
   return {state:'passed',detail:'two campaign runs produced identical reports'};
  }
  // browser-path-honesty: the graphical browser pass is NOT executed here; the
  // harness must report it honestly as delegated/not-run rather than imply it
  // ran. Assert the reported status is a truthful NOT RUN declaration.
  assert.equal(typeof browserPath,'string');
  assert.match(browserPath,/NOT RUN/);
  assert.match(browserPath,/browser-smoke\.mjs/);
  return {state:'passed',detail:browserPath};
 }});
 return Object.freeze({harness:HARNESS_ENGINE,campaignId,browserPath,...result});
}