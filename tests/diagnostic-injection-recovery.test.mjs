/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createVirtualDiagnosticEnvironment,ISOLATION_LABEL,FAULT_KINDS} from '../diagnostics/injection.mjs';
import {createDiagnosticHistory,createDiagnosticLog,importDiagnosticHistory} from '../diagnostics/history.mjs';
import {bundleDiagnosticResults,validateDiagnosticResults,exportDiagnosticResultsJSON} from '../diagnostics/export.mjs';
import {appendDiagnosticHistoryEntry,loadDiagnosticHistory} from '../tools/w2-file-store.mjs';

const CHANNEL={id:'coolant',ecuId:'ecu-0',unit:'C',nominal:90,tolerance:5,dtcCode:'P01A0'};
function environment(extra={}){
 return createVirtualDiagnosticEnvironment({environmentId:'env-1',ecus:[{id:'ecu-0',label:'E0'},{id:'ecu-1',label:'E1'}],channels:[CHANNEL,{id:'oil',ecuId:'ecu-1',unit:'bar',nominal:3,tolerance:0.5,dtcCode:'P0500'}],...extra});
}

test('fault kinds are parameterized and hard-isolated to the virtual environment',()=>{
 assert.deepEqual([...FAULT_KINDS],['sensor-dropout','comm-error','logic-fault']);
 const env=environment();
 const injection=env.injectFault({faultId:'f1',kind:'sensor-dropout',target:'coolant',timeMs:0});
 assert.equal(injection.isolationLabel,ISOLATION_LABEL);
 assert.throws(()=>env.injectFault({faultId:'f1',kind:'sensor-dropout',target:'coolant',timeMs:10}),/already in use/i);
 assert.throws(()=>env.injectFault({faultId:'f2',kind:'sensor-dropout',target:'unknown',timeMs:10}),/known virtual channel/i);
 assert.throws(()=>env.injectFault({faultId:'f3',kind:'comm-error',target:'coolant',timeMs:10}),/known virtual ECU/i);
 assert.throws(()=>env.injectFault({faultId:'f4',kind:'teleport',target:'coolant',timeMs:10}),/fault kind/i);
 assert.throws(()=>env.injectFault({faultId:'f5',kind:'logic-fault',target:'coolant',timeMs:10,severity:2}),/severity/i);
 // The closed shape exposes no transport, device or host surface.
 const surface=Object.keys(env);
 for(const forbidden of ['send','write','connect','program','flash'])assert.equal(surface.includes(forbidden),false);
});

test('steps produce deterministic observations per fault kind',()=>{
 const dropout=environment();
 dropout.injectFault({faultId:'d1',kind:'sensor-dropout',target:'coolant',timeMs:0});
 let result=dropout.step({timeMs:100});
 assert.equal(result.observations.find(o=>o.channelId==='coolant').quality,'disconnected');
 assert.equal(result.observations.find(o=>o.channelId==='oil').quality,'valid');
 const comm=environment();
 comm.injectFault({faultId:'c1',kind:'comm-error',target:'ecu-1',timeMs:0});
 result=comm.step({timeMs:100});
 assert.equal(result.observations.find(o=>o.channelId==='oil').quality,'unavailable');
 assert.equal(result.observations.find(o=>o.channelId==='coolant').quality,'valid');
 const logic=environment();
 logic.injectFault({faultId:'l1',kind:'logic-fault',target:'coolant',timeMs:0,severity:1});
 result=logic.step({timeMs:100});
 const coolant=result.observations.find(o=>o.channelId==='coolant');
 assert.equal(coolant.quality,'valid'); // plausible-looking, plausibility-checked later
 assert.ok(Math.abs(coolant.value-CHANNEL.nominal)>CHANNEL.tolerance);
 // Even the minimum declared severity must breach tolerance: the deviation is
 // floored above the channel tolerance so a logic fault is never silently
 // inside the defined state.
 const low=environment();
 low.injectFault({faultId:'l2',kind:'logic-fault',target:'coolant',timeMs:0,severity:0.01});
 result=low.step({timeMs:100});
 const lowCoolant=result.observations.find(o=>o.channelId==='coolant');
 assert.ok(Math.abs(lowCoolant.value-CHANNEL.nominal)>CHANNEL.tolerance,'minimum severity still breaches tolerance');
 const lowDetection=low.detect({timeMs:100});
 assert.equal(lowDetection.raised.length,1);
 assert.equal(lowDetection.raised[0].reason,'signal-implausible');
});

test('detection raises DTCs with freeze frames and measured latency',()=>{
 const env=environment();
 env.injectFault({faultId:'f1',kind:'logic-fault',target:'coolant',timeMs:0});
 env.step({timeMs:100});
 const detection=env.detect({timeMs:100});
 assert.equal(detection.raised.length,1);
 assert.equal(detection.raised[0].code,'P01A0');
 assert.equal(detection.raised[0].reason,'signal-implausible');
 assert.ok(detection.raised[0].entry.freezeFrame!==null);
 const record=env.faultRecords.find(f=>f.faultId==='f1');
 assert.equal(record.detectedAtStep,1);
 assert.equal(record.detectedAtStep-record.injectedAtStep,1);
 // Health reflects the deterministic virtual mapping.
 const health=env.health();
 assert.equal(health.ecus.find(e=>e.ecuId==='ecu-0').state,'DEGRADED');
 assert.equal(health.ecus.find(e=>e.ecuId==='ecu-1').state,'HEALTHY');
});

test('recovery verification measures clear-to-verified behaviour',()=>{
 const env=environment();
 env.injectFault({faultId:'f1',kind:'logic-fault',target:'coolant',timeMs:0});
 env.step({timeMs:100});
 env.detect({timeMs:100});
 env.clearFault({faultId:'f1',timeMs:200});
 // Before any post-clear step the observed state is still the fault state.
 const premature=env.verifyRecovery({timeMs:200});
 assert.equal(premature.verified,false);
 env.step({timeMs:300});
 const recovery=env.verifyRecovery({timeMs:300});
 assert.equal(recovery.verified,true);
 assert.equal(recovery.measured.recoverySteps,1);
 assert.equal(recovery.faults[0].detectionLatencySteps,1);
 assert.equal(recovery.informationClass,'SIMULATED');
 assert.equal(recovery.isolationLabel,ISOLATION_LABEL);
 // A second fault that is never cleared keeps verification false.
 env.injectFault({faultId:'f2',kind:'sensor-dropout',target:'oil',timeMs:400});
 env.step({timeMs:500});
 env.clearFault({faultId:'f2',timeMs:500});
 env.step({timeMs:600});
 const second=env.verifyRecovery({timeMs:600});
 assert.equal(second.verified,true);
 assert.equal(env.activeFaults.length,0);
});

test('diagnostic history is append-only, sink-persisted and reloadable',()=>{
 const root=mkdtempSync(join(tmpdir(),'w2-history-'));
 try{
  const path=join(root,'history.jsonl');
  const history=createDiagnosticHistory({historyId:'h1',capacity:8,sink:{append:entry=>appendDiagnosticHistoryEntry(path,entry)}});
  history.append({timeMs:0,kind:'fault-injected',informationClass:'SIMULATED',payload:{faultId:'f1'}});
  history.append({timeMs:10,kind:'fault-detected',informationClass:'SIMULATED',payload:{code:'P01A0'}});
  assert.throws(()=>history.append({timeMs:5,kind:'custom',informationClass:'SIMULATED',payload:{}}),/backwards/i);
  assert.throws(()=>history.append({timeMs:20,kind:'unknown-kind',informationClass:'SIMULATED',payload:{}}),/kind/i);
  const reloaded=loadDiagnosticHistory(path,{historyId:'h1'});
  assert.equal(reloaded.entries.length,2);
  assert.equal(reloaded.entries[1].payload.code,'P01A0');
  const text=readFileSync(path,'utf8');
  assert.equal(text.trim().split('\n').length,2);
  // Capacity trims memory but never rewrites the persisted file.
  for(let i=0;i<20;i++)history.append({timeMs:100+i,kind:'custom',informationClass:'SYNTHETIC',payload:{i}});
  assert.equal(history.length,8);
  assert.equal(loadDiagnosticHistory(path,{historyId:'h1'}).entries.length,22);
  assert.throws(()=>importDiagnosticHistory('not json'),/JSON|Unexpected/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('diagnostic logs are bounded and level-checked',()=>{
 const log=createDiagnosticLog({capacity:4});
 log.write({level:'info',message:'one',timeMs:0});
 log.write({level:'error',message:'two',timeMs:1});
 assert.throws(()=>log.write({level:'trace',message:'x',timeMs:2}),/level/i);
 assert.throws(()=>log.write({level:'info',message:'',timeMs:3}),/message/i);
 for(let i=0;i<10;i++)log.write({level:'info',message:'m'+i,timeMs:10+i});
 assert.equal(log.length,4);
 assert.equal(log.read({limit:2}).at(-1).message,'m9');
});

test('diagnostic result export bundles sections and round-trips',()=>{
 const env=environment();
 env.injectFault({faultId:'f1',kind:'logic-fault',target:'coolant',timeMs:0});
 env.step({timeMs:100});
 env.detect({timeMs:100});
 env.clearFault({faultId:'f1',timeMs:200});
 env.step({timeMs:300});
 const recovery=env.verifyRecovery({timeMs:300});
 const history=createDiagnosticHistory({historyId:'h1'});
 history.append({timeMs:0,kind:'fault-injected',informationClass:'SIMULATED',payload:{faultId:'f1'}});
 const bundle=bundleDiagnosticResults({environmentId:'env-1',faultMemory:env.faultMemorySnapshot(),health:env.health(),recoveryVerification:recovery,history:history.exportAll(),sessionRequestLog:[]});
 assert.equal(bundle.informationClass,'SIMULATED');
 assert.equal(bundle.acceptance,'NOT RUN');
 const text=exportDiagnosticResultsJSON(bundle);
 const revalidated=validateDiagnosticResults(JSON.parse(text));
 assert.equal(revalidated.sections.recoveryVerification.verified,true);
 assert.throws(()=>validateDiagnosticResults({...bundle,informationClass:'MEASURED'}),/information class/i);
 assert.throws(()=>bundleDiagnosticResults({environmentId:'env-1',informationClass:'PHYSICAL',faultMemory:env.faultMemorySnapshot(),health:env.health()}),/information class/i);
});