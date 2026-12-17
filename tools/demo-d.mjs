/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Reference demonstration D harness (mission §54): an isolated virtual scenario
// in which a controlled simulation fault is introduced, detected, made visible
// in the diagnostic workspace data, recorded as measurements, and its recovery
// behaviour evaluated until the environment returns to its defined state.
//
// HONESTY: every artifact is produced inside the deterministic virtual
// environment and carries informationClass SIMULATED. No physical hardware,
// no external ECU, no acceptance claims. Headless: `node tools/demo-d.mjs`
// prints the report; `--out <path> [--history <path>]` writes artifacts.
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {createVirtualDiagnosticEnvironment,ISOLATION_LABEL} from '../diagnostics/injection.mjs';
import {createDiagnosticSession,RESPONSE} from '../diagnostics/session.mjs';
import {createFaultTree,evaluateFaultTree,faultTreeLayout} from '../diagnostics/fault-tree.mjs';
import {createDiagnosticHistory,createDiagnosticLog} from '../diagnostics/history.mjs';
import {bundleDiagnosticResults,validateDiagnosticResults} from '../diagnostics/export.mjs';
import {MeasurementSession,createTriggeredCapture,signalKey,exportMeasurementJSON,importMeasurementJSON} from '../lab/measurement.mjs';
import {thresholdCrossings,aggregateTimeSeries} from '../lab/measurement-advanced.mjs';
import {measurementStatistics} from '../lab/measurement.mjs';
import {appendDiagnosticHistoryEntry,writeJsonArtifact} from './w2-file-store.mjs';

const CHANNEL={id:'coolant-temperature',ecuId:'virtual-ecu-0',unit:'C',nominal:90,tolerance:5,dtcCode:'P01A0'};
const THRESHOLD_LIMIT=95; // between nominal (90) and the injected fault value (97.5)
const STEP_MS=100;

export function runDemoD({historyFile=null}={}){
 const identity={version:1,workspaceId:'w2-diag-demo',projectId:'demo-d',sessionGeneration:0,sessionId:'demo-d-session',providerId:'zarc-demo-d-virtual',mode:'synthetic'};
 const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Virtual Demo D environment; deterministic simulated observations only'};
 const history=createDiagnosticHistory({historyId:'demo-d-history',capacity:1024,sink:historyFile===null?null:{append:entry=>appendDiagnosticHistoryEntry(historyFile,entry)}});
 const log=createDiagnosticLog({capacity:256});
 const environment=createVirtualDiagnosticEnvironment({environmentId:'demo-d-environment',ecus:[{id:CHANNEL.ecuId,label:'Virtual demo ECU'}],channels:[CHANNEL],history});
 const session=createDiagnosticSession({sessionId:'demo-d-session',target:environment.diagnosticTarget()});
 const catalog=[{namespace:'zarc.demo-d',schemaVersion:1,localId:CHANNEL.id,sourceId:CHANNEL.ecuId,clockDomain:'simulation',type:'number',unit:CHANNEL.unit,min:-40,max:215,staleAfterMs:null}];
 const key=signalKey(catalog[0]);
 const measurement=new MeasurementSession({identity,provenance,catalog,capacity:2000});
 const capture=createTriggeredCapture({identity,provenance,catalog,trigger:{signalKey:key,operator:'at-or-above',threshold:THRESHOLD_LIMIT},preEvents:20,postEvents:20});
 const steps=[];let sequence=0,timeMs=0;
 const mark=(step,result,evidence)=>steps.push({step,result,evidence,informationClass:'SIMULATED'});
 function advance(count){
  for(let i=0;i<count;i++){
   timeMs+=STEP_MS;
   const result=environment.step({timeMs});
   for(const observation of result.observations){
    const event={version:1,identity,sequence:sequence++,timestamp:{clockDomain:'simulation',timeMs:observation.timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:key,quality:observation.quality,value:observation.value}};
    measurement.append(event);
    // The trigger window closes once its post-trigger budget is consumed.
    if(capture.state==='armed'||capture.state==='triggered')capture.append(event);
   }
  }
 }
 // 1. Virtual session established and baseline observed.
 const started=session.request('session-control',{action:'start'},timeMs);
 history.append({timeMs,kind:'session-event',informationClass:'SIMULATED',payload:{action:'start',response:started.response}});
 log.write({level:'info',message:'Demo D virtual session started',timeMs,informationClass:'SIMULATED'});
 advance(10);
 mark('baseline-observed','PASS',{note:'10 baseline steps at nominal '+CHANNEL.nominal+' '+CHANNEL.unit,stepCount:environment.stepCount});
 // 2. A controlled simulation fault is introduced (hard virtual isolation).
 const injection=environment.injectFault({faultId:'demo-fault-1',kind:'logic-fault',target:CHANNEL.id,severity:1,timeMs:(timeMs+=STEP_MS)});
 mark('fault-injected',injection.isolationLabel===ISOLATION_LABEL?'PASS':'FAIL',{faultId:injection.faultId,kind:injection.kind,severity:injection.severity,isolationLabel:injection.isolationLabel});
 // 3. The system detects the condition (plausibility detection + DTC + freeze frame).
 advance(1);
 const detection=environment.detect({timeMs});
 const raised=detection.raised.at(-1)??null;
 const faultRecord=environment.faultRecords.find(f=>f.faultId==='demo-fault-1');
 mark('condition-detected',raised&&faultRecord.detectedAtStep!==null?'PASS':'FAIL',raised?{code:raised.code,reason:raised.reason,freezeFrameCaptured:raised.entry.freezeFrame!==null,detectionLatencySteps:faultRecord.detectedAtStep-injection.injectedAtStep}:{});
 // 4. The fault becomes visible in the diagnostic workspace data.
 const faultMemoryRead=session.request('read-fault-memory',null,timeMs);
 const healthRead=session.request('read-ecu-health',null,timeMs);
 const tree=createFaultTree({treeId:'demo-d-tree',label:'Coolant temperature implausibility',nodes:[
  {id:'root-sensor-drift',kind:'root-cause',label:'Coolant sensor drift (virtual)',children:['branch-plausibility'],evidence:{}},
  {id:'branch-plausibility',kind:'branch',label:'Signal plausibility branch',children:['symptom-dtc','symptom-high-temp'],evidence:{}},
  {id:'symptom-dtc',kind:'symptom',label:'DTC '+CHANNEL.dtcCode+' present',children:[],evidence:{dtcCodes:[CHANNEL.dtcCode]}},
  {id:'symptom-high-temp',kind:'symptom',label:'Temperature above plausibility tolerance',children:[],evidence:{}}
 ]});
 const evaluation=evaluateFaultTree(tree,{dtcCodes:raised?[raised.code]:[],observedSymptoms:[],confirmedCauses:[],ruledOutCauses:[]});
 const layout=faultTreeLayout(tree,evaluation);
 const visible=faultMemoryRead.response===RESPONSE.positive&&healthRead.response===RESPONSE.positive&&layout.nodes.some(n=>n.state==='observed');
 mark('fault-visible-in-workspace',visible?'PASS':'FAIL',{dtcReadResponse:faultMemoryRead.response,healthState:healthRead.health.ecus[0].state,faultTreeStates:evaluation.states});
 history.append({timeMs,kind:'dtc-event',informationClass:'SIMULATED',payload:{code:raised?.code??null,reason:raised?.reason??null}});
 // 5. Relevant measurements are recorded (recording + trigger window + analysis).
 // The fault persists while the workspace is inspected; the trigger window
 // completes over the retained post-trigger samples.
 advance(20);
 const recording=importMeasurementJSON(exportMeasurementJSON(measurement.export()));
 const window=capture.exportWindow();
 const crossings=thresholdCrossings(recording,key,{thresholds:[{id:'coolant-high',limit:THRESHOLD_LIMIT,operator:'at-or-above'}]});
 const statistics=measurementStatistics(recording,key);
 const aggregation=aggregateTimeSeries(recording,key,{bucketCount:16});
 const recorded=crossings.crossings.length>0&&window.state==='completed'&&recording.events.length>0;
 mark('measurements-recorded',recorded?'PASS':'FAIL',{triggerState:window.state,triggerSequence:window.triggerSequence,crossingCount:crossings.crossings.length,retainedEvents:recording.events.length,mean:statistics.mean});
 // 6. Expected recovery behaviour is evaluated (clear -> recover -> verify).
 environment.clearFault({faultId:'demo-fault-1',timeMs:(timeMs+=STEP_MS)});
 advance(3);
 const recovery=environment.verifyRecovery({timeMs});
 session.request('session-control',{action:'set-kind',kind:'extended'},timeMs);
 const cleared=session.request('clear-fault-memory',null,timeMs);
 mark('recovery-evaluated',recovery.verified&&cleared.response===RESPONSE.positive?'PASS':'FAIL',{verified:recovery.verified,measured:recovery.measured,detectionLatency:recovery.faults.map(f=>({steps:f.detectionLatencySteps,ms:f.detectionLatencyMs})),dtcCleared:cleared.response===RESPONSE.positive});
 // 7. The virtual environment returns to its defined state.
 const defined=environment.definedState();
 const returnedToDefined=environment.activeFaults.length===0&&recovery.verified&&defined.every(d=>{
  const observation=recovery.perChannel.find(c=>c.channelId===d.channelId);
  return observation&&Math.abs(observation.observedValue-d.nominal)<=d.tolerance;
 });
 mark('environment-returned-to-defined-state',returnedToDefined?'PASS':'FAIL',{definedState:defined,activeFaults:environment.activeFaults.length});
 log.write({level:'info',message:'Demo D completed with '+steps.filter(s=>s.result==='PASS').length+'/'+steps.length+' passing steps',timeMs,informationClass:'SIMULATED'});
 const bundle=bundleDiagnosticResults({environmentId:'demo-d-environment',informationClass:'SIMULATED',environment,faultMemory:environment.faultMemorySnapshot(),health:environment.health(),faultTreeEvaluation:evaluation,recoveryVerification:recovery,history:history.exportAll(),sessionRequestLog:session.requestLog});
 validateDiagnosticResults(bundle);
 const report={schema:'zarc-studio.demo-d-report/1',informationClass:'SIMULATED',
  scenario:'Isolated virtual scenario: controlled logic fault on a virtual coolant-temperature channel',
  isolationLabel:ISOLATION_LABEL,steps,
  overall:steps.every(s=>s.result==='PASS')?'PASS':'FAIL',
  artifacts:{diagnosticResults:bundle,recording,triggerWindow:window,thresholdCrossings:crossings,statistics:{mean:statistics.mean,min:statistics.min,max:statistics.max},aggregation:{bucketCount:aggregation.bucketCount,buckets:aggregation.buckets.length},faultTreeLayout:layout,log:log.read({limit:64}),history:historyFile===null?{persisted:false,note:'History kept in memory only'}:{persisted:true,path:historyFile,note:'Append-only JSONL history persisted by the tooling file store'}},
  acceptance:'NOT RUN',
  interpretation:'Every artifact is simulated inside the deterministic virtual environment; no physical measurement or acceptance claim'};
 return report;
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const outIndex=process.argv.indexOf('--out');
 const historyIndex=process.argv.indexOf('--history');
 const report=runDemoD({historyFile:historyIndex>=0?process.argv[historyIndex+1]:null});
 if(outIndex>=0){writeJsonArtifact(process.argv[outIndex+1],report);console.log('Demo D '+report.overall+' written to '+process.argv[outIndex+1]);}
 else console.log(JSON.stringify(report,null,1));
 process.exitCode=report.overall==='PASS'?0:1;
}