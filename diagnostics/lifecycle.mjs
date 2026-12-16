/* SPDX-License-Identifier: MIT */
// Read-only projection of an admitted Studio runtime report. No device I/O.
const SHA=/^[a-f0-9]{40}$/, DIGEST=/^[a-f0-9]{64}$/;
const profiles=Object.freeze({
 'native-service':'fresh-native-core-scenario',
 'host-guest-pair':'fresh-native-host-guest-scenario'
});
const header=['version','profile','mode','origin','sourceRevision','studioRevision','providerSha256','acceptance','frames','omissionReason'];
const service=['sequence','controller_epoch','guest_epoch','session','snapshot','availability_mask','service_available','restarts','service_expiries'];
const pair=['sequence','a_epoch','b_epoch','a_available','b_available','b_observed_value'];
const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const uint=v=>Number.isSafeInteger(v)&&v>=0&&v<=0xffffffff;
const bool=v=>typeof v==='boolean';
function closed(v,keys){
 check(v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k)),'Invalid closed diagnostic record');
}
function validate(report){
 closed(report,header);
 check(report.version===1&&Object.hasOwn(profiles,report.profile)&&report.mode==='native-host'&&report.origin===profiles[report.profile]&&report.acceptance==='NOT RUN'&&report.omissionReason===null,'Unsupported diagnostic report');
 check(typeof report.sourceRevision==='string'&&SHA.test(report.sourceRevision)&&typeof report.studioRevision==='string'&&SHA.test(report.studioRevision)&&typeof report.providerSha256==='string'&&DIGEST.test(report.providerSha256),'Invalid evidence identity');
 check(Array.isArray(report.frames)&&report.frames.length===3,'Invalid frame population');
 const native=report.profile==='native-service',keys=native?service:pair;
 const flags=native?['session','snapshot','service_available']:['a_available','b_available'];
 const frames=Array.from(report.frames,(f,i)=>{
  closed(f,keys);
  check(keys.every(k=>flags.includes(k)?bool(f[k]):uint(f[k]))&&f.sequence===i,'Invalid diagnostic frame');
  return Object.fromEntries(keys.map(k=>[k,f[k]]));
 });
 for(let i=1;i<frames.length;i++){
  const counters=native?['controller_epoch','guest_epoch','restarts','service_expiries']:['a_epoch','b_epoch'];
  check(counters.every(k=>frames[i][k]>=frames[i-1][k]),'Regressive lifecycle counter');
 }
 return frames;
}
export function inspectLifecycle(report){
 const frames=validate(report),native=report.profile==='native-service';
 const events=[];
 for(let i=1;i<frames.length;i++){
  const before=frames[i-1],after=frames[i];
  for(const field of Object.keys(after)){
   if(field!=='sequence'&&before[field]!==after[field])events.push({sequence:i,field,before:before[field],after:after[field]});
  }
 }
 const {profile,origin,sourceRevision,studioRevision,providerSha256}=report;
 return {schema:'zarc-studio.lifecycle-inspection/1',profile,origin,sourceRevision,studioRevision,providerSha256,frames,events,latest:structuredClone(frames.at(-1)),
  interpretation:'HISTORICAL_OBSERVATIONS_ONLY',provenance:'CALLER_ADMITTED_REPORT_NOT_INDEPENDENTLY_AUTHENTICATED',physicalHealth:'UNKNOWN',dtcStatus:'UNAVAILABLE',freezeFrameStatus:'UNAVAILABLE',writeAuthority:false,acceptance:'NOT RUN',
  unavailable:native?['live-session','physical-health','dtc','freeze-frame','update']:['live-session','physical-health','dtc','freeze-frame','service-session','update']};
}
export function compareLifecycle(left,right){
 const a=inspectLifecycle(left),b=inspectLifecycle(right);
 check(a.profile===b.profile&&a.origin===b.origin,'Incompatible diagnostic profiles');
 const changes=[];
 for(let i=0;i<a.frames.length;i++)for(const field of Object.keys(a.frames[i])){
  if(a.frames[i][field]!==b.frames[i][field])changes.push({sequence:i,field,before:a.frames[i][field],after:b.frames[i][field]});
 }
 return {schema:'zarc-studio.lifecycle-comparison/1',profile:a.profile,left:{sourceRevision:a.sourceRevision,studioRevision:a.studioRevision,providerSha256:a.providerSha256},right:{sourceRevision:b.sourceRevision,studioRevision:b.studioRevision,providerSha256:b.providerSha256},changes,result:changes.length?'DIFFERENT_OBSERVATIONS':'MATCHING_OBSERVATIONS',acceptance:'NOT RUN'};
}
export function coordinateMultiEcuDebug(sessions){
 check(Array.isArray(sessions)&&sessions.length>0&&sessions.length<=8,'Invalid multi-ECU debug session population');
 const inspected=sessions.map(s=>inspectLifecycle(s));
 check(inspected.every(i=>i.profile===inspected[0].profile),'All sessions must use the same profile for coordination');
 const coordination={schema:'zarc-studio.multi-ecu-debug-coordination/1',execution:'NOT RUN',classification:'HISTORICAL_OBSERVATION_AGGREGATION_ONLY',profile:inspected[0].profile,sessionCount:sessions.length,sessions:inspected.map((s,i)=>({index:i,sourceRevision:s.sourceRevision,studioRevision:s.studioRevision,providerSha256:s.providerSha256,frameCount:s.frames.length,latestFrame:s.latest})),writeAuthority:false,acceptance:'NOT RUN'};
 return coordination;
}
export function recoverDebugState(session,stateSnapshot){
 check(session!==null&&typeof session==='object','Invalid debug session for recovery');
 check(stateSnapshot!==null&&typeof stateSnapshot==='object','Invalid state snapshot for recovery');
 const inspected=inspectLifecycle(session);
 // A lifecycle observation cannot authenticate or restore debugger state.
 // Until an owned debugger checkpoint contract exists, refuse recovery.
 const recovered={schema:'zarc-studio.debug-state-recovery/1',profile:inspected.profile,sourceRevision:inspected.sourceRevision,studioRevision:inspected.studioRevision,providerSha256:inspected.providerSha256,frameCount:inspected.frames.length,snapshotAccepted:false,recovery:'NOT RUN',reason:'NO_ADMITTED_DEBUG_CHECKPOINT_CONTRACT',writeAuthority:false,acceptance:'NOT RUN'};
 return recovered;
}
