/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Controlled virtual diagnostic environment (mission §32): a deterministic
// virtual plant with parameterized fault injection, ECU health monitoring,
// DTC detection with freeze-frame capture and recovery verification.
// HARD ISOLATION: every injection carries the VIRTUAL_ONLY label and the
// closed shape of this module exposes no transport, device or host surface.
// Nothing here runs on, reads or writes any external control unit.
import {createDtcMemory} from './dtc.mjs';

const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const plain=value=>value!==null&&typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype;
const fields=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const clock=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;
const finite=(value,min,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;

export const FAULT_KINDS=Object.freeze(['sensor-dropout','comm-error','logic-fault']);
export const ISOLATION_LABEL='VIRTUAL_ONLY';
export const HEALTH_STATES=Object.freeze(['HEALTHY','DEGRADED','FAULT','UNAVAILABLE']);
// Deterministic virtual health mapping per fault kind.
const HEALTH_BY_KIND=Object.freeze({'sensor-dropout':'FAULT','comm-error':'UNAVAILABLE','logic-fault':'DEGRADED'});
// Deterministic virtual DTC status: testFailed | testFailedThisOperationCycle
// | pendingDTC | warningIndicatorRequested. No ISO 14229 conformance claimed.
const DETECTED_STATUS_MASK=(1<<0)|(1<<1)|(1<<2)|(1<<6);

export function createVirtualDiagnosticEnvironment({environmentId,ecus,channels,history=null}){
 check(identifier(environmentId),'Invalid environment identifier');
 check(Array.isArray(ecus)&&ecus.length>=1&&ecus.length<=32&&ecus.every(e=>fields(e,['id','label'])&&identifier(e.id)&&typeof e.label==='string'&&e.label.length>0&&e.label.length<=200)&&new Set(ecus.map(e=>e.id)).size===ecus.length,'Invalid virtual ECU inventory');
 check(Array.isArray(channels)&&channels.length>=1&&channels.length<=256&&channels.every(c=>fields(c,['id','ecuId','unit','nominal','tolerance','dtcCode'])&&identifier(c.id)&&ecus.some(e=>e.id===c.ecuId)&&typeof c.unit==='string'&&c.unit.length>0&&c.unit.length<=40&&finite(c.nominal,-1e6,1e6)&&finite(c.tolerance,1e-9,1e6)&&/^(?:[0-9A-F]{6}|[PBC][0-9A-F]{4,5})$/.test(c.dtcCode))&&new Set(channels.map(c=>c.id)).size===channels.length,'Invalid virtual channel inventory');
 const channelById=new Map(channels.map(c=>[c.id,c]));
 const dtcMemory=createDtcMemory({informationClass:'SIMULATED'});
 const faults=new Map();let injections=0,detections=0,clears=0;
 let timeMs=-1,stepCount=0,previousClock=-1;
 let latestObservations=new Map();
 const injectedEvents=[];
 function emit(timeMsValue,kind,payload){
  injectedEvents.push({timeMs:timeMsValue,kind,informationClass:'SIMULATED',payload:copy(payload)});
  injectedEvents.length<=512||injectedEvents.shift();
  if(history&&typeof history.append==='function')history.append({timeMs:timeMsValue,kind,informationClass:'SIMULATED',payload});
 }
 function stamp(value){check(clock(value),'Explicit caller-declared clock time required');check(value>=previousClock,'Environment clock moved backwards');previousClock=value;timeMs=value;}
 function injectFault({faultId,kind,target,timeMs,severity=1}){
  stamp(timeMs);
  check(identifier(faultId),'Invalid fault identifier');
  check(FAULT_KINDS.includes(kind),'Unknown virtual fault kind');
  check(!faults.has(faultId),'Fault identifier already in use');
  check(faults.size<64,'Virtual fault capacity exceeded');
  check(finite(severity,0.01,1),'Fault severity must be in (0,1]');
  if(kind==='comm-error'){
   check(ecus.some(e=>e.id===target),'Comm-error fault requires a known virtual ECU');
  }else{
   check(channelById.has(target),'Channel fault requires a known virtual channel');
  }
  injections++;
  const record={faultId,kind,target,severity,injectedAtStep:stepCount,injectedAtTimeMs:timeMs,isolationLabel:ISOLATION_LABEL,status:'ACTIVE',detectedAtStep:null,detectedAtTimeMs:null,clearedAtStep:null,clearedAtTimeMs:null};
  faults.set(faultId,record);
  emit(timeMs,'fault-injected',{faultId,kind,target,severity,isolationLabel:ISOLATION_LABEL});
  return copy(record);
 }
 function clearFault({faultId,timeMs}){
  stamp(timeMs);
  const record=faults.get(faultId);
  check(record,'Unknown virtual fault');
  check(record.status!=='CLEARED','Fault already cleared');
  record.status='CLEARED';record.clearedAtStep=stepCount;record.clearedAtTimeMs=timeMs;clears++;
  emit(timeMs,'fault-cleared',{faultId,kind:record.kind,isolationLabel:ISOLATION_LABEL});
  return copy(record);
 }
 function step({timeMs}){
  stamp(timeMs);
  stepCount++;
  const observations=[];
  for(const channel of channels){
   const active=[...faults.values()].filter(f=>f.status==='ACTIVE');
   const dropout=active.find(f=>f.kind==='sensor-dropout'&&f.target===channel.id);
   const comm=active.find(f=>f.kind==='comm-error'&&f.target===channel.ecuId);
   const logic=active.find(f=>f.kind==='logic-fault'&&f.target===channel.id);
   let value=channel.nominal,quality='valid';
   if(comm){value=null;quality='unavailable';}
   else if(dropout){value=null;quality='disconnected';}
   else if(logic){
    // A logic fault drives a plausible-looking value beyond tolerance, growing
    // with severity. The floor guarantees that even the minimum declared
    // severity (0.01) breaches the channel tolerance, so an injected logic
    // fault is never silently inside the defined state. Detection is by
    // plausibility, not quality.
    const proportional=Math.max(channel.tolerance*1.5,1)*logic.severity;
    const deviation=Math.max(proportional,channel.tolerance*1.05);
    value=channel.nominal+deviation;quality='valid';
   }
   latestObservations.set(channel.id,{channelId:channel.id,ecuId:channel.ecuId,timeMs,value,quality});
   observations.push({channelId:channel.id,ecuId:channel.ecuId,timeMs,value,quality});
  }
  return copy({schema:'zarc-studio.virtual-environment-step/1',informationClass:'SIMULATED',environmentId,timeMs,step:stepCount,observations,activeFaults:[...faults.values()].filter(f=>f.status==='ACTIVE'),isolationLabel:ISOLATION_LABEL});
 }
 function detect({timeMs}){
  stamp(timeMs);
  const raised=[];
  for(const observation of latestObservations.values()){
   const channel=channelById.get(observation.channelId);
   let reason=null;
   if(observation.quality==='disconnected')reason='sensor-dropout';
   else if(observation.quality==='unavailable')reason='comm-unavailable';
   else if(observation.quality==='valid'&&Math.abs(observation.value-channel.nominal)>channel.tolerance)reason='signal-implausible';
   if(!reason)continue;
   const freezeFrame=channels.map(c=>{
    const o=latestObservations.get(c.id);
    // Missing observations are represented by an explicit unavailable marker,
    // never by a fabricated numeric value.
    return o.quality==='valid'?{name:c.id,value:o.value,unit:c.unit}:{name:c.id,value:0,unit:'unavailable'};
   });
   const entry=dtcMemory.raise({codeValue:channel.dtcCode,label:'Virtual '+reason+' on '+channel.id,statusMask:DETECTED_STATUS_MASK,freezeFrame,timeMs});
   detections++;
   for(const fault of faults.values()){
    if(fault.status!=='ACTIVE'||fault.detectedAtStep!==null)continue;
    const matches=(fault.kind==='sensor-dropout'&&reason==='sensor-dropout'&&fault.target===observation.channelId)||(fault.kind==='comm-error'&&reason==='comm-unavailable'&&fault.target===observation.ecuId)||(fault.kind==='logic-fault'&&reason==='signal-implausible'&&fault.target===observation.channelId);
    if(matches){fault.detectedAtStep=stepCount;fault.detectedAtTimeMs=timeMs;}
   }
   raised.push({code:channel.dtcCode,channelId:observation.channelId,reason,entry});
   emit(timeMs,'fault-detected',{code:channel.dtcCode,channelId:observation.channelId,reason,isolationLabel:ISOLATION_LABEL});
  }
  return copy({schema:'zarc-studio.virtual-detection/1',informationClass:'SIMULATED',environmentId,timeMs,step:stepCount,raised,isolationLabel:ISOLATION_LABEL,acceptance:'NOT RUN'});
 }
 function health(){
  const active=[...faults.values()].filter(f=>f.status==='ACTIVE');
  const perEcu=ecus.map(ecu=>{
   const affecting=active.filter(f=>f.kind==='comm-error'?f.target===ecu.id:(channelById.get(f.target)?.ecuId===ecu.id));
   const state=affecting.length?HEALTH_BY_KIND[affecting[0].kind]:'HEALTHY';
   return {ecuId:ecu.id,label:ecu.label,state,activeFaults:affecting.map(f=>f.faultId)};
  });
  return copy({schema:'zarc-studio.ecu-health-report/1',informationClass:'SIMULATED',environmentId,ecus:perEcu,activeFaultCount:active.length,
   interpretation:'Virtual ECU health derived deterministically from active virtual faults; not measured hardware health',
   isolationLabel:ISOLATION_LABEL,acceptance:'NOT RUN'});
 }
 function verifyRecovery({timeMs}){
  stamp(timeMs);
  const cleared=[...faults.values()].filter(f=>f.status==='CLEARED'&&f.detectedAtStep!==null);
  check(cleared.length>0,'No detected fault awaiting recovery verification');
  const perChannel=channels.map(channel=>{
   const observation=latestObservations.get(channel.id);
   const within=observation&&observation.quality==='valid'&&Math.abs(observation.value-channel.nominal)<=channel.tolerance;
   return {channelId:channel.id,expectedNominal:channel.nominal,tolerance:channel.tolerance,observedValue:observation?.value??null,quality:observation?.quality??null,withinDefinedState:Boolean(within)};
  });
  const verified=perChannel.every(c=>c.withinDefinedState);
  const recoverySteps=cleared.every(f=>f.clearedAtStep!==null)?stepCount-Math.max(...cleared.map(f=>f.clearedAtStep)):null;
  const report={schema:'zarc-studio.recovery-verification/1',informationClass:'SIMULATED',environmentId,timeMs,verified,
   perChannel,
   measured:{recoverySteps,note:'Step and clock measurements are taken inside the deterministic virtual simulation; not physical timings'},
   faults:cleared.map(f=>({faultId:f.faultId,kind:f.kind,detectionLatencySteps:f.detectedAtStep-f.injectedAtStep,detectionLatencyMs:f.detectedAtTimeMs-f.injectedAtTimeMs,recoveryLatencySteps:f.clearedAtStep!==null?stepCount-f.clearedAtStep:null})),
   isolationLabel:ISOLATION_LABEL,acceptance:'NOT RUN'};
  if(verified)emit(timeMs,'recovery-verified',{verified,isolationLabel:ISOLATION_LABEL});
  return copy(report);
 }
 function definedState(){
  return copy(channels.map(channel=>({channelId:channel.id,nominal:channel.nominal,tolerance:channel.tolerance})));
 }
 return Object.freeze({
  injectFault,clearFault,step,detect,health,verifyRecovery,definedState,
  diagnosticTarget:()=>({
   listFaultMemory:()=>dtcMemory.snapshot().entries,
   clearFaultMemory:()=>dtcMemory.clear(),
   health:()=>health()
  }),
  dtcMemory,
  faultMemorySnapshot:()=>dtcMemory.snapshot(),
  eventLog:()=>copy(injectedEvents),
  get environmentId(){return environmentId;},
  get stepCount(){return stepCount;},
  get activeFaults(){return copy([...faults.values()].filter(f=>f.status==='ACTIVE'));},
  get faultRecords(){return copy([...faults.values()]);},
  get timeMs(){return timeMs<0?null:timeMs;}
 });
}