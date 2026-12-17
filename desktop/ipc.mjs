// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Trusted host composition: no renderer paths, commands or provider fallback. */
import {randomUUID,createHash} from 'node:crypto';
import {isAbsolute,join} from 'node:path';
import {realpath,stat} from 'node:fs/promises';
import {openSync,closeSync,fstatSync,readSync,realpathSync,writeFileSync,fsyncSync,constants} from 'node:fs';
import {createP01NativeProject,parseP01DemandSchedule,P01_SCENARIO_SCHEMA,P01_SUSTAINED_SCHEMA} from '../lab/project.mjs';
import {isDeepStrictEqual} from 'node:util';
import {CODES,fail,isStudioError} from '../core/errors.mjs';
import {IPC,MAX_OPERATION_TIMEOUT_MS,isPlainObject,validateGrant,validateInvocation,validateBoundedJson,validateSustainedHostUsage,validateGrantHostTiming,validateNativeBatchHostUsage,projectReferenceHostFrames,createProvider,createResource,createOperationRunner,okResult,errorFromCaught} from '../core/contracts.mjs';
import {discoverRuntime,RuntimeSession} from '../runtime/bridge.mjs';

export const RUNTIME_PROFILES=Object.freeze(Object.fromEntries(Object.entries({
 'native-service':['native-host','fresh-native-core-scenario'],
 'native-core-scenario':['native-host','fresh-native-core-scenario'],
 'native-core':['native-host','fresh-native-core-test'],
 'host-guests':['native-host','fresh-native-host-guest-test'],
 'host-guest-pair':['native-host','fresh-native-host-guest-scenario'],
 'host-vehicle':['native-host','fresh-compiled-reference-fixture'],
 'host-socket':['native-host','fresh-compiled-reference-fixture'],
 'qemu-vectors':['emulated','fresh-native-target-vector-test'],
 'runtime-qemu-grant':['emulated','fresh-native-qemu-grant-campaign'],
 'runtime-lockstep':['emulated','fresh-native-synchronized-campaign'],
 'p01-native':['emulated','fresh-native-p01-campaign'],
 'p01-sustained':['emulated','fresh-native-p01-sustained-recording'],
 'renode-native':['emulated','fresh-native-firmware-fixture'],
 'qemu-zephyr-native':['emulated','fresh-native-firmware-fixture'],
 'renode-capture':['recorded','recorded-replay']
}).map(([id,[mode,origin]])=>[id,Object.freeze({mode,origin})])));
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
const MAX_OPERATIONS=16,MAX_SUBSCRIPTIONS=64;
const scopeFields=['workspaceId','projectId','sessionGeneration'];
const need=(ok,code,message)=>{if(!ok)fail(code,message)};
const int=Number.isSafeInteger,bool=value=>typeof value==='boolean';
const validId=value=>typeof value==='string'&&ID.test(value);
function closed(value,required,optional=[]){
 need(isPlainObject(value)&&required.every(key=>Object.hasOwn(value,key))&&Object.keys(value).every(key=>required.includes(key)||optional.includes(key)),CODES.INVALID_INPUT,'Invalid closed host contract');
 return value;
}
function identity(value){
 need(value&&validId(value.workspaceId)&&validId(value.projectId)&&int(value.sessionGeneration)&&value.sessionGeneration>=0,CODES.INVALID_INPUT,'Invalid host project session');
 return Object.freeze(Object.fromEntries(scopeFields.map(k=>[k,value[k]])));
}
const same=(a,b)=>a&&b&&scopeFields.every(k=>a[k]===b[k]);
function frame(value,fields){
 closed(value,Object.keys(fields));
 for(const [key,check] of Object.entries(fields))need(check(value[key]),CODES.INVALID_INPUT,'Invalid admitted observation field: '+key);
 return Object.freeze(Object.fromEntries(Object.keys(fields).map(key=>[key,Array.isArray(value[key])?Object.freeze([...value[key]]):value[key]])));
}
const serviceFields={sequence:int,controller_epoch:int,guest_epoch:int,session:bool,snapshot:bool,availability_mask:int,service_available:bool,restarts:int,service_expiries:int};
const pairFields={sequence:int,a_epoch:int,b_epoch:int,a_available:bool,b_available:bool,b_observed_value:int};
const coreEvents=['composed','started','request-admitted','request-repeated','queue-delivery','faulted','stopped'];
function admittedFrames(profile,observations){
 if(['host-vehicle','host-socket'].includes(profile))return Object.freeze(projectReferenceHostFrames(profile,observations).map(Object.freeze));
 if(['renode-native','renode-capture','qemu-zephyr-native','qemu-vectors'].includes(profile))return firmwareFrames(profile,observations);
 if(profile==='runtime-lockstep')return lockstepFrames(observations);
 if(profile==='p01-native')return p01Frames(observations);
 if(!['native-service','native-core-scenario','host-guest-pair','runtime-qemu-grant'].includes(profile))return null;
 if(profile==='runtime-qemu-grant'){
  closed(observations,['frames','upstream_test','scope']);
  need(observations.upstream_test==='PASS'&&observations.scope==='two actual ARM QEMU guests; guest logical grants, not hardware clock',CODES.INVALID_INPUT,'Invalid ARM grant observation scope');
 }
 const frames=observations?.frames;
 need(Array.isArray(frames)&&frames.length===(profile==='native-core-scenario'?coreEvents.length:3),CODES.INVALID_INPUT,'Unexpected native observation population');
 return Object.freeze(frames.map((value,index)=>{
  if(profile!=='native-core-scenario'){
   const projected=frame(value,profile==='native-service'?serviceFields:pairFields);
   need(projected.sequence===index,CODES.CONFLICT,'Unexpected native observation sequence');return projected;
  }
  const event=coreEvents[index],fields={event:v=>v===event};
  if(['composed','started','faulted','stopped'].includes(event))Object.assign(fields,{ready:bool,services:v=>Array.isArray(v)&&v.length===2&&v.every(int)});
  else if(event==='request-admitted')Object.assign(fields,{value:int,result:int,request_id:int,repeat:bool});
  else if(event==='request-repeated')Object.assign(fields,{repeat:bool,result:int});
  else Object.assign(fields,{code:int,sequence:int,epoch:int,timestamp_ms:int});
  return frame(value,fields);
 }));
}
// These are two distinct selected fixture summaries, not a joined time
// series. Neither contains a physical or shared emulator hardware clock.
function lockstepFrames(observations){
 closed(observations,['clock','combined','native_app','qemu_time_domain','scope']);
 need(observations.scope==='selected native runtime campaign'&&observations.qemu_time_domain==='logical guest, not emulator hardware clock',CODES.INVALID_INPUT,'Invalid synchronized scope');
 const clock=frame(observations.clock,{grants:v=>v===10,last_ns:v=>v===500000000});
 const tick=v=>int(v)&&v>=0&&v<=800000000;
 const c=frame(observations.combined,{captured_ns:tick,request_ns:tick,relay_ns:tick,response_ns:tick});
 need(c.request_ns%50000000===0&&c.request_ns<=c.captured_ns&&c.captured_ns<=c.request_ns+50000000&&c.relay_ns===c.request_ns+100000000&&c.response_ns===c.relay_ns+100000000,CODES.INVALID_INPUT,'Invalid combined grant relationships');
 closed(observations.native_app,['qemu_cortex_m3','qemu_riscv32']);
 need(Object.values(observations.native_app).every(v=>v==='zarc.runtime.native_application'),CODES.INVALID_INPUT,'Invalid selected native application inventory');
 return Object.freeze([
  Object.freeze({kind:'clock-fixture-summary',clockBasis:'logical-grants',...clock}),
  Object.freeze({kind:'combined-fixture-summary',clockBasis:'separate-logical-grants',...c}),
  Object.freeze({kind:'native-application-result',board:'qemu_cortex_m3',test:'zarc.runtime.native_application'}),
  Object.freeze({kind:'native-application-result',board:'qemu_riscv32',test:'zarc.runtime.native_application'})
 ]);
}
// Only small, fixed, provider-verified projections cross the host boundary.
const roles=['sensor','gateway','body','observer'];
const variants=['baseline','revised'];
const bounded=(min,max)=>v=>int(v)&&v>=min&&v<=max;
// Keep observed firmware and host-model stimulus separate. Application
// grant time is neither an emulator hardware clock nor physical timing.
function p01Frames(observations,live=false){
 closed(observations,live?['frames','project_input_sha256']:['frames','project_sha256','campaign_sha256','scope']);
 need((live?DIGEST.test(observations.project_input_sha256??''):
  DIGEST.test(observations.project_sha256??'')&&DIGEST.test(observations.campaign_sha256??'')&&
  observations.scope==='selected five-node native P01 application grants; not shared emulator or physical time')&&
  Array.isArray(observations.frames)&&observations.frames.length>=1&&observations.frames.length<=32,CODES.INVALID_INPUT,'Invalid P01 observation scope');
 const binary=v=>v===0||v===1,seq=bounded(1,0xffffffff),last={front:0,rear:0};
 return Object.freeze(observations.frames.map((f,i)=>{
  closed(f,['sequence','end_ms','inputs','outputs']);closed(f.inputs,['front','rear']);closed(f.outputs,['front','rear','body','power','hpc']);
  need(f.sequence===i+1&&f.end_ms===(i+1)*1000,CODES.INVALID_INPUT,'Invalid P01 application grant');
  const result={sequence:f.sequence,logical_ms:f.end_ms,clockBasis:'application-logical-grant',...(live?{projectInputSha256:observations.project_input_sha256}:{projectSha256:observations.project_sha256,campaignSha256:observations.campaign_sha256})};
  for(const [zone,edge] of [['front','body'],['rear','power']]){
   const input=frame(f.inputs[zone],{model_adc_input_uv:bounded(0,3300000)});
   const z=frame(f.outputs[zone],{adc:bounded(0,65535),demand:binary,output:binary,seq});
   const e=frame(f.outputs[edge],{demand:binary,epoch:seq,tx_seq:seq,matched_zone_rx_seq:seq});
   need(z.seq>last[zone]&&e.demand===z.demand&&e.matched_zone_rx_seq===z.seq,CODES.INVALID_INPUT,'P01 CAN endpoints disagree');
   last[zone]=z.seq;
   for(const [k,v] of Object.entries(z))result[zone+'_'+k]=v;
   result[zone+'_model_input_uv']=input.model_adc_input_uv;
   for(const [k,v] of Object.entries(e))result[edge+'_'+k]=v;
  }
  const h=frame(f.outputs.hpc,{grant_observed:v=>v===true,front_seq:seq,rear_seq:seq,bits:bounded(0,3)});
  need(h.front_seq===last.front&&h.rear_seq===last.rear&&h.bits===(result.front_output|(result.rear_output<<1)),CODES.INVALID_INPUT,'P01 HPC observation disagrees');
  for(const [k,v] of Object.entries(h))result['hpc_'+k]=v;
  return Object.freeze(result);
 }));
}
// This contract intentionally has no campaign digest or qualification verdict.
export function projectP01Live(value,pin,previous=null){
 closed(value,['schema','project_input_sha256','requested_grants','frames','acceptance']);
 need(value.schema==='zarc.p01-live-observation/1'&&DIGEST.test(pin??'')&&value.project_input_sha256===pin&&
  value.acceptance==='NOT RUN'&&int(value.requested_grants)&&value.requested_grants>=1&&value.requested_grants<=32&&
  Array.isArray(value.frames)&&value.frames.length>=1&&value.frames.length<=value.requested_grants,CODES.INVALID_INPUT,'Invalid provisional P01 snapshot');
 const frames=p01Frames({frames:value.frames,project_input_sha256:pin},true);
 if(previous)need(previous.requestedGrants===value.requested_grants&&previous.frames.length<=frames.length&&
  isDeepStrictEqual(previous.frames,frames.slice(0,previous.frames.length)),CODES.CONFLICT,'Provisional P01 prefix changed');
 return Object.freeze({version:1,quality:'PROVISIONAL_NATIVE_CAPTURE',projectInputSha256:pin,requestedGrants:value.requested_grants,frames,acceptance:'NOT RUN'});
}
function readProvisional(root,id,name,project){
 let fd;
 try{
  const path=join(root,id,name);
  if(realpathSync(path)!==path)return null;
  fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  const info=fstatSync(fd);
  if(!info.isFile()||info.size<1||info.size>65536)return null;
  const bytes=Buffer.alloc(info.size);let offset=0;
  while(offset<bytes.length){const count=readSync(fd,bytes,offset,bytes.length-offset,null);if(!count)return null;offset+=count}
  if(readSync(fd,Buffer.alloc(1),0,1,null)!==0)return null;
  return project(JSON.parse(bytes.toString('utf8')));
 }catch{return null}finally{if(fd!==undefined)closeSync(fd)}
}
export function projectSoakProgress(value,pin,previous=null){
 closed(value,['schema','project_input_sha256','requested_grants','observed_grants','acceptance']);
 need(value.schema==='zarc.p01-soak-progress/1'&&DIGEST.test(pin??'')&&value.project_input_sha256===pin&&value.acceptance==='NOT RUN'&&
  int(value.requested_grants)&&value.requested_grants>=1&&value.requested_grants<=3600&&int(value.observed_grants)&&value.observed_grants>=1&&
  value.observed_grants<=value.requested_grants&&(!previous||previous.requestedGrants===value.requested_grants&&previous.observedGrants<=value.observed_grants),CODES.INVALID_INPUT,'Invalid sustained progress');
 return Object.freeze({version:1,projectInputSha256:pin,requestedGrants:value.requested_grants,observedGrants:value.observed_grants,acceptance:'NOT RUN'});
}
function sustainedRecording(value){
 closed(value,['requested_grants','observed_grants','rows','observed_application_ms','recording_sha256','recording_bytes','campaign_sha256','project_input_sha256','recording_file_sha256'],['host_usage','grant_host_timing','one_hour_wall_clock_window']);
 if(Object.hasOwn(value,'host_usage'))validateSustainedHostUsage(value.host_usage);
 const n=value.requested_grants;
 if(Object.hasOwn(value,'grant_host_timing')||Object.hasOwn(value,'one_hour_wall_clock_window')){
  need(Object.hasOwn(value,'one_hour_wall_clock_window'),CODES.INVALID_INPUT,'Missing wall-clock window');
  validateGrantHostTiming(value.grant_host_timing,n,value.one_hour_wall_clock_window);
 }
 need(int(n)&&n>=1&&n<=3600&&value.observed_grants===n&&value.rows===n*19&&value.observed_application_ms===n*1000&&
  int(value.recording_bytes)&&value.recording_bytes>0&&value.recording_bytes<=64*1024*1024&&
  ['recording_sha256','campaign_sha256','project_input_sha256','recording_file_sha256'].every(k=>DIGEST.test(value[k]??'')),CODES.INVALID_INPUT,'Invalid sustained recording summary');
 return Object.freeze({...value});
}
function firmwareFrames(profile,observations){
 const result=[];
 if(profile==='qemu-vectors'){
  const targets=['arm-m3','arm-m4','riscv32'];
  closed(observations.targets,targets);
  for(const target of targets){
   const record=observations.targets[target];
   need(record?.result==='PASS'&&record.vectors_checked===504&&DIGEST.test(record.elf_sha256??'')&&DIGEST.test(record.emulator_sha256??''),CODES.INVALID_INPUT,'Invalid target vector evidence');
   result.push(Object.freeze({target,vectorsChecked:record.vectors_checked,result:record.result,elfSha256:record.elf_sha256,emulatorSha256:record.emulator_sha256}));
  }
 }else if(profile==='qemu-zephyr-native'){
  need(['qemu_cortex_m3','qemu_riscv32'].includes(observations.board),CODES.INVALID_INPUT,'Unadmitted target board');
  closed(observations.observations,variants);
  for(const variant of variants){
   const events=observations.observations[variant];
   need(Array.isArray(events)&&events.length===3,CODES.INVALID_INPUT,'Invalid QEMU event population');
   events.forEach((value,i)=>{
    const event=frame(value,{sequence:v=>v===i,button:bool,duty:bounded(0,100)});
    result.push(Object.freeze({board:observations.board,variant,...event}));
   });
  }
 }else{
  const fresh=profile==='renode-native';
  if(fresh)closed(observations.runs,['a','b']);
  const runs=fresh?['a','b']:['recorded'];
  for(const run of runs){
   const nodes=fresh?observations.runs[run].nodes:observations.nodes;
   closed(nodes,roles);
   for(const role of roles){
    const node=nodes[role];
    need(DIGEST.test(node?.sha256??'')&&Array.isArray(node.events)&&node.events.length===3,CODES.INVALID_INPUT,'Invalid Renode observation population');
    node.events.forEach((value,i)=>{
     const event=frame(value,{role:v=>v===role,sequence:v=>v===i,device_uptime_ms:bounded(0,0xffffffff),button:bool,duty:bounded(0,100)});
     result.push(Object.freeze({run,...event,captureSha256:node.sha256}));
    });
   }
  }
 }
 return Object.freeze(result);
}
function projectReport(result,profile,commit){
 need(result?.schema==='zarc-studio.runtime-session/1'&&result.state==='COMPLETED'&&result.acceptance==='NOT RUN'&&result.profile===profile&&result.source_revision===commit&&typeof result.studio_revision==='string'&&SHA.test(result.studio_revision)&&typeof result.provider_sha256==='string'&&DIGEST.test(result.provider_sha256)&&result.origin===RUNTIME_PROFILES[profile].origin,CODES.CONFLICT,'Runtime result provenance mismatch');
 const frames=admittedFrames(profile,result.observations);
 const usage=Object.hasOwn(result.observations??{},'host_batch_usage')?validateNativeBatchHostUsage(result.observations.host_batch_usage):null;
 need(!usage||['native-service','native-core-scenario'].includes(profile),CODES.INVALID_INPUT,'Host batch resource counters on wrong profile');
 const report=Object.freeze({version:1,profile,mode:RUNTIME_PROFILES[profile].mode,origin:result.origin,sourceRevision:result.source_revision,studioRevision:result.studio_revision,providerSha256:result.provider_sha256,acceptance:'NOT RUN',frames,omissionReason:frames?null:profile==='p01-sustained'?'Sealed recording and replay retained by host; no full in-memory frame projection.':'Detailed observations retained by the host; no admitted frame projection for this profile.',...(profile==='p01-sustained'?{recording:sustainedRecording(result.observations)}:{}),...(usage?{hostBatchUsage:usage}:{})});
 validateBoundedJson(report);return report;
}
function profileOptions(id,options){
 const firmware=['renode-native','qemu-zephyr-native'].includes(id),grant=['runtime-qemu-grant','runtime-lockstep'].includes(id);
 closed(options,[],id==='qemu-vectors'?['arm','riscv']:id==='renode-capture'?['capture','pins','variant']:id==='renode-native'?['workspace','sdk','binarySha256','variant']:id==='qemu-zephyr-native'?['workspace','sdk','binarySha256','binary','board']:grant?['grantConfig']:['p01-native','p01-sustained'].includes(id)?['p01Project','p01ProjectSha256']:[]);
 if(firmware){
  need(typeof options.workspace==='string'&&isAbsolute(options.workspace)&&typeof options.sdk==='string'&&isAbsolute(options.sdk)&&typeof options.binarySha256==='string'&&DIGEST.test(options.binarySha256),CODES.INVALID_INPUT,'Trusted firmware toolchain and digest required');
  if(id==='renode-native')need(['baseline','revised'].includes(options.variant??'baseline'),CODES.INVALID_INPUT,'Unsupported Renode variant');
  else need(typeof options.binary==='string'&&isAbsolute(options.binary)&&['qemu_cortex_m3','qemu_riscv32'].includes(options.board??'qemu_cortex_m3'),CODES.INVALID_INPUT,'Trusted QEMU binary and supported board required');
 }
 if(grant)need(typeof options.grantConfig==='string'&&isAbsolute(options.grantConfig),CODES.INVALID_INPUT,'Trusted absolute grant configuration required');
 if(['p01-native','p01-sustained'].includes(id))need(typeof options.p01Project==='string'&&isAbsolute(options.p01Project)&&typeof options.p01ProjectSha256==='string'&&DIGEST.test(options.p01ProjectSha256),CODES.INVALID_INPUT,'Trusted pinned P01 project required');
 if(id==='qemu-vectors')need(DIGEST.test(options.arm??'')&&DIGEST.test(options.riscv??''),CODES.INVALID_INPUT,'Operator-pinned emulator digests required');
 if(id==='renode-capture')need(typeof options.capture==='string'&&isAbsolute(options.capture)&&typeof options.pins==='string'&&isAbsolute(options.pins)&&['baseline','revised'].includes(options.variant??'baseline'),CODES.INVALID_INPUT,'Trusted recording and digest file required');
 return Object.freeze({...options});
}
async function resolveOutputRoot(path){
 need(typeof path==='string'&&isAbsolute(path),CODES.INVALID_INPUT,'Trusted absolute output root required');
 const root=await realpath(path);need((await stat(root)).isDirectory(),CODES.INVALID_INPUT,'Output root must be a directory');return root;
}
// Machine-readable refusal causes (STUDIO-REV-000006). Stable kebab strings so an
// operator, a log reader and a test agree without parsing prose: the toolchain is
// not present (toolchain-absent), the runtime supervisor process failed or exited
// unexpectedly (runtime-crashed), the ZARC checkout or discovery payload is not
// the pinned one (source-mis-pinned), or the host honestly cannot attribute the
// failure (unknown). Unknown is never collapsed into absent.
export const HOST_CAUSES=Object.freeze({TOOLCHAIN_ABSENT:'toolchain-absent',RUNTIME_CRASHED:'runtime-crashed',SOURCE_MIS_PINNED:'source-mis-pinned',UNKNOWN:'unknown'});
// Classification reads the real underlying error (errno code, supervisor text,
// revision/schema wording), never the call site it was caught at.
export function classifyHostCause(error){
 const code=error!==null&&typeof error==='object'?String(error.code??''):'';
 const message=error instanceof Error?String(error.message):typeof error==='string'?error:String(error!==null&&typeof error==='object'?(error.error??''):error??'');
 if(code==='ENOENT'||/ENOENT|no such file/i.test(message)||/\bmissing\b[^]{0,40}\b(tool|source|binary|executable)\b/i.test(message))return HOST_CAUSES.TOOLCHAIN_ABSENT;
 if(/source revision|revision mismatch|\bpin(?:ned|ning)?\b|checkout|provenance|schema/i.test(message))return HOST_CAUSES.SOURCE_MIS_PINNED;
 if(/deadline|\bspawn\b|\bEACCES\b|\bEPERM\b|\bENOEXEC\b|result refused|invalid JSON|not valid JSON|\bexit(?:ed)?[ /]|\bsignal\b|SIG(?:KILL|TERM|SEGV|ABRT|INT)|\bkilled\b|crash|timed out/i.test(message))return HOST_CAUSES.RUNTIME_CRASHED;
 return HOST_CAUSES.UNKNOWN;
}

// Dependency injection is trusted host-side only; production defaults to
// actual discoverRuntime and RuntimeSession. Tests identify their fixtures.
export async function createRuntimeRouter({configuration,profiles,outputRoot,activeSession,authorize,allowProjectSwitch=false},dependencies={}){
 closed(configuration,['source','commit'],['timeout','python']);
 need(typeof configuration.source==='string'&&isAbsolute(configuration.source)&&typeof configuration.commit==='string'&&SHA.test(configuration.commit),CODES.INVALID_INPUT,'Pinned local source required');
 const timeout=configuration.timeout??120;
 need(int(timeout)&&timeout>=1&&timeout<=(Array.isArray(profiles)&&profiles.length===1&&profiles[0].id==='p01-sustained'?14400:1800),CODES.INVALID_INPUT,'Invalid runtime timeout');
 if(configuration.python!==undefined)need(typeof configuration.python==='string'&&isAbsolute(configuration.python),CODES.INVALID_INPUT,'Trusted Python executable required');
 need(typeof activeSession==='function'&&typeof authorize==='function',CODES.INVALID_INPUT,'Trusted session and authorization functions required');
 need(Array.isArray(profiles)&&profiles.length>0&&profiles.length<=MAX_OPERATIONS,CODES.INVALID_INPUT,'Bounded configured profile list required');
 const configs=new Map();
 for(const profile of profiles){
  closed(profile,['id'],['options']);
  need(Object.hasOwn(RUNTIME_PROFILES,profile.id)&&!configs.has(profile.id),CODES.INVALID_INPUT,'Unknown or duplicate configured runtime profile');
  configs.set(profile.id,profileOptions(profile.id,profile.options??{}));
 }
 const root=await (dependencies.resolveOutputRoot??resolveOutputRoot)(outputRoot);
 const config=Object.freeze({...configuration,timeout});
 const makeSession=dependencies.makeSession??(value=>new RuntimeSession(value)),newId=dependencies.newId??randomUUID;
 const hostLog=dependencies.log??(line=>console.error(line));
 // A discovery failure never collapses into a null provider set with a generic
 // reason: the distinguishing cause is classified from the real thrown error or
 // from the bridge's failed discovery record and reaches the operator through
 // both the log and the synthesized refusal.
 let discovery=null,discoveryCause=HOST_CAUSES.UNKNOWN;
 try{
  const found=await (dependencies.discover??discoverRuntime)(config);
  if(found&&typeof found.source_revision!=='string')discoveryCause=classifyHostCause(found.error??'Runtime discovery produced no source revision');
  else if(found&&found.state==='FAILED')discoveryCause=classifyHostCause(found.error??'Runtime discovery refused');
  else if(found&&found.source_revision!==config.commit)discoveryCause=HOST_CAUSES.SOURCE_MIS_PINNED;
  else if(found)discovery=found;
 }catch(error){discoveryCause=classifyHostCause(error)}
 if(!discovery)hostLog('Studio runtime discovery refused: cause='+discoveryCause);
 const causes=new Map();
 const descriptors=new Map();
 for(const id of configs.keys()){
  let descriptor=null,cause=null;
  try{
   const matches=discovery?(discovery.descriptors??[]).filter(d=>d.id===id):[];
   if(matches.length===1)descriptor=createProvider(matches[0]);
   else cause=discovery?(matches.length===0?HOST_CAUSES.TOOLCHAIN_ABSENT:HOST_CAUSES.UNKNOWN):discoveryCause;
  }catch(error){descriptor=null;cause=classifyHostCause(error)}
  if(!descriptor){
   causes.set(id,cause);
   hostLog('Studio runtime provider '+id+' unavailable: cause='+cause);
   descriptor=createProvider({id,version:null,
    protocol:{state:'absent',version:null,reason:'No provider descriptor was produced for this pinned revision'},
    health:'unavailable',authorization:{state:'not-requested',grantId:null},capabilities:[],unsupported:[{capability:'run-batch',reason:'Configured provider unavailable [cause='+cause+']'}]});
  }
  const capabilities=[...descriptor.capabilities],unsupported=[...descriptor.unsupported];
  const canRun=capabilities.includes(RUNTIME_PROFILES[id].mode==='recorded'?'import-recorded':'run-batch');
  // The actual host session adapter exposes a cooperative cancel operation.
  if(canRun&&!capabilities.includes('cancel')&&!unsupported.some(x=>x.capability==='cancel'))capabilities.push('cancel');
  for(const capability of ['pause','step','reset'])if(!capabilities.includes(capability)&&!unsupported.some(x=>x.capability===capability))unsupported.push({capability,reason:'Fixed batch/import provider has no interactive '+capability});
  descriptors.set(id,createProvider({...descriptor,capabilities,unsupported}));
 }
 const operations=new Map(),subscriptions=new Map();let closedHost=false,selectedScope=null;
 need(typeof allowProjectSwitch==='boolean'&&(!allowProjectSwitch||configs.size===1&&(configs.has('p01-native')||configs.has('p01-sustained'))),CODES.INVALID_INPUT,'Native switching requires a dedicated P01 host');
 const current=()=>identity(selectedScope??activeSession());
 function selectNativeProject(input){
  need(allowProjectSwitch,CODES.CONFLICT,'Native project switching is not authorized by host');
  closed(input,[...scopeFields,'name','sourceRevision','demands']);
  const scope=checkScope(input),profile=configs.has('p01-sustained')?'p01-sustained':'p01-native';authorized(profile,scope);
  need(![...operations.values()].some(e=>e.runner.observe().cleanupPending),CODES.CONFLICT,'Finish runtime operation and cleanup before switching');
  need(input.sourceRevision===config.commit,CODES.CONFLICT,'Project revision differs from pinned ZARC source');
  let scenario=parseP01DemandSchedule(input.demands);
  if(profile==='p01-sustained'){
   need(scenario!==null,CODES.INVALID_INPUT,'Sustained project requires explicit demands');
   scenario={...scenario,schema:P01_SUSTAINED_SCHEMA};
  }else need(scenario===null||scenario.schema===P01_SCENARIO_SCHEMA,CODES.INVALID_INPUT,'Short P01 profile admits at most 32 grants');
  const project=createP01NativeProject({name:input.name,sourceRevision:input.sourceRevision,scenario});
  const bytes=Buffer.from(JSON.stringify(project),'utf8'),pin=createHash('sha256').update(bytes).digest('hex');
  if(scope.projectId==='p01-'+pin)return scope;
  need(scope.sessionGeneration<Number.MAX_SAFE_INTEGER,CODES.LIMIT_EXCEEDED,'Session generation exhausted');
  const path=join(root,'project-'+pin+'.json');
  let fd;
  try{
   fd=openSync(path,constants.O_WRONLY|constants.O_CREAT|constants.O_EXCL|constants.O_NOFOLLOW,0o600);
   writeFileSync(fd,bytes);fsyncSync(fd);
  }catch(error){
   if(error.code!=='EEXIST')throw error;
   if(fd!==undefined){closeSync(fd);fd=undefined}
   need(realpathSync(path)===path,CODES.CONFLICT,'Project location mismatch');
   fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
   const info=fstatSync(fd);
   need(info.isFile()&&info.size===bytes.length,CODES.CONFLICT,'Retained project size mismatch');
   const actual=Buffer.alloc(info.size);let offset=0;
   while(offset<actual.length){const n=readSync(fd,actual,offset,actual.length-offset,null);need(n>0,CODES.CONFLICT,'Retained project truncated');offset+=n}
   need(actual.equals(bytes)&&readSync(fd,Buffer.alloc(1),0,1,null)===0,CODES.CONFLICT,'Retained project changed');
  }finally{if(fd!==undefined)closeSync(fd)}
  configs.set(profile,profileOptions(profile,{p01Project:path,p01ProjectSha256:pin}));
  selectedScope=Object.freeze({...scope,projectId:'p01-'+pin,sessionGeneration:scope.sessionGeneration+1});
  reconcile();return selectedScope;
 }
 function checkScope(request){
  need(!closedHost,CODES.CONFLICT,'Runtime host is closed');
  const scope=identity(request);need(same(scope,current()),CODES.CONFLICT,'Stale or foreign project session');return scope;
 }
 function provider(id,scope){
  need(configs.has(id),CODES.UNKNOWN_IDENTIFIER,'Runtime profile is not configured');
  const grant=authorize(Object.freeze({...scope,providerId:id}));
  if(grant!=null)validateGrant(grant);
  return createProvider({...descriptors.get(id),authorization:grant==null?{state:'denied',grantId:null}:{state:'granted',grantId:grant}});
 }
 function authorized(id,scope){
  const descriptor=provider(id,scope);need(descriptor.authorization.state==='granted',CODES.CONFLICT,'Host authorization required');return descriptor;
 }
 function reconcile(){
  const scope=current();
  for(const entry of operations.values())if(!same(entry.scope,scope)&&entry.runner.observe().cleanupPending){try{entry.runner.requestCancel()}catch{/* cleanup remains active */}}
  for(const [id,entry] of subscriptions)if(!same(entry.scope,scope))subscriptions.delete(id);
 }
 function operation(id,scope){
  const entry=operations.get(id);need(entry&&same(entry.scope,scope),CODES.UNKNOWN_IDENTIFIER,'Unknown operation for current project session');authorized(entry.profile,scope);return entry;
 }
 function evidence(entry){
  if(entry.runner.observe().operation.status!=='succeeded'||!entry.report)return null;
  return createResource({id:'evidence-'+entry.id,workspaceId:entry.scope.workspaceId,projectId:entry.scope.projectId,type:'evidence',revision:1,dirty:false});
 }
 function start(input,scope){
  closed(input,['providerId'],['value']);
  const profile=input.providerId,descriptor=authorized(profile,scope),capability=RUNTIME_PROFILES[profile].mode==='recorded'?'import-recorded':'run-batch';
  // The refusal carries the same machine-readable cause the discovery stage
  // recorded; present-but-incompatible providers classify from their own
  // unsupported-reason text instead of being labelled absent by guesswork.
  const unavailableCause=causes.get(profile)??classifyHostCause(descriptor.unsupported.find(x=>x.capability===capability)?.reason??'');
  need(descriptor.health!=='unavailable'&&descriptor.capabilities.includes(capability),CODES.CONFLICT,'Selected runtime provider unavailable [cause='+unavailableCause+']');
  if(Object.hasOwn(input,'value'))need(profile==='native-core-scenario'&&descriptor.capabilities.includes('batch-stimulus')&&int(input.value)&&input.value>=0&&input.value<=100,CODES.INVALID_INPUT,'Unsupported batch stimulus');
  need(operations.size<MAX_OPERATIONS,CODES.LIMIT_EXCEEDED,'Runtime retention limit reached; retained evidence is not deleted');
  need(![...operations.values()].some(entry=>entry.runner.observe().cleanupPending),CODES.CONFLICT,'Runtime operation or cleanup still active');
  const id='run-'+newId();need(validId(id)&&!operations.has(id),CODES.INTERNAL,'Invalid host operation identifier');
  const session=makeSession({...config,...configs.get(profile),profile,output:join(root,id),...(Object.hasOwn(input,'value')?{value:input.value}:{})});
  const entry={id,scope,profile,report:null,runner:null,live:null,progress:null};
  const initial={id,...scope,sequence:0,status:'queued',progress:null,cancellable:descriptor.capabilities.includes('cancel'),diagnostics:[]};
  const diagnostic=(code,message)=>({severity:'error',code,message,resourceId:null,location:null,providerId:profile,operationId:id});
  entry.runner=createOperationRunner(initial,{
   run:async()=>{
    const result=await session.start();
    if(result?.state==='COMPLETED'){entry.report=projectReport(result,profile,config.commit);return {status:'succeeded'}}
    if(result?.state==='CANCELLED'&&result.acceptance==='NOT RUN')return {status:'cancelled'};
    return {status:'failed',diagnostics:[diagnostic(result?.state==='TIMED_OUT'?'runtime.timeout':'runtime.failed','Runtime did not complete successfully; consult retained host evidence if available')]};
   },cancel:()=>session.cancel()
  },{timeoutMs:Math.min(MAX_OPERATION_TIMEOUT_MS,(timeout+10)*1000)});
  operations.set(id,entry);entry.runner.start();return entry.runner.observe().operation;
 }
 function invoke(invocation){
  validateInvocation(invocation);const {method,request}=invocation;
  try{
   const scope=checkScope(request);reconcile();need(!Object.hasOwn(request,'expectedRevision'),CODES.INVALID_INPUT,'Runtime requests cannot carry save revisions');
   const payload=request.payload;let data;
   switch(method){
    case IPC.PROVIDER_CAPABILITIES:data={provider:provider(payload.providerId,scope)};break;
    case IPC.START_OPERATION:need(payload.kind==='runtime.run',CODES.UNKNOWN_IDENTIFIER,'Unknown runtime operation kind');data={operation:start(payload.input,scope)};break;
    case IPC.CANCEL_OPERATION:{const entry=operation(payload.operationId,scope),outcome=entry.runner.requestCancel();data={operation:entry.runner.observe().operation,outcome};break}
    case IPC.SUBSCRIBE_OPERATION:{
     const entry=operation(payload.operationId,scope);need(subscriptions.size<MAX_SUBSCRIPTIONS,CODES.LIMIT_EXCEEDED,'Runtime subscription limit reached');
     const subscription='sub-'+newId();need(validId(subscription)&&!subscriptions.has(subscription),CODES.INTERNAL,'Invalid host subscription identifier');
     subscriptions.set(subscription,entry);data={subscription};break;
    }
    case IPC.UNSUBSCRIBE_OPERATION:{
     const entry=subscriptions.get(payload.subscription);need(entry&&same(entry.scope,scope),CODES.UNKNOWN_IDENTIFIER,'Unknown runtime subscription');
     subscriptions.delete(payload.subscription);data={subscription:payload.subscription,removed:true};break;
    }
    case IPC.LIST_RESOURCES:{
     const resources=[];if(payload.type===undefined||payload.type==='evidence')for(const entry of operations.values()){
      if(same(entry.scope,scope)&&provider(entry.profile,scope).authorization.state==='granted'){const resource=evidence(entry);if(resource)resources.push(resource)}
     }
     data={resources};break;
    }
    case IPC.READ_RESOURCE:{
     const entry=[...operations.values()].find(e=>same(e.scope,scope)&&'evidence-'+e.id===payload.resourceId);
     need(entry,CODES.UNKNOWN_IDENTIFIER,'Unknown runtime evidence resource');authorized(entry.profile,scope);
     const resource=evidence(entry);need(resource,CODES.UNKNOWN_IDENTIFIER,'Runtime evidence not available');data={resource};break;
    }
    default:fail(CODES.UNKNOWN_IDENTIFIER,'Method not owned by runtime router');
   }
   return okResult(method,request,data);
  }catch(error){return errorFromCaught(request,isStudioError(error)?error:new Error('Runtime host operation failed'))}
 }
 // The local transport must authenticate callers before polling.
 function observe(input){
  closed(input,[...scopeFields,'subscription']);const scope=checkScope(input);reconcile();
  const entry=subscriptions.get(input.subscription);need(entry&&same(entry.scope,scope),CODES.UNKNOWN_IDENTIFIER,'Unknown runtime subscription');authorized(entry.profile,scope);
  const snapshot=entry.runner.observe();
  let live=null,progress=null;
  if(snapshot.operation.status==='running'&&!snapshot.cancelRequested){
   if(entry.profile==='p01-native'){
    live=readProvisional(root,entry.id,'live.json',v=>projectP01Live(v,configs.get(entry.profile).p01ProjectSha256,entry.live));
    if(live)entry.live=live;
   }else if(entry.profile==='p01-sustained'){
    progress=readProvisional(root,entry.id,'live-soak.json',v=>projectSoakProgress(v,configs.get(entry.profile).p01ProjectSha256,entry.progress));
    if(progress)entry.progress=progress;
   }
  }
  const result=Object.freeze({...snapshot,report:snapshot.operation.status==='succeeded'?entry.report:null,...(live?{live}:{}),...(progress?{progress}:{})});
  validateBoundedJson(result);return result;
 }
 function recoverable(input){
  closed(input,scopeFields);const scope=checkScope(input);reconcile();
  const result=[];
  for(const entry of operations.values()){
   if(!same(entry.scope,scope)||provider(entry.profile,scope).authorization.state!=='granted')continue;
   const value=entry.runner.observe();
   result.push({operationId:entry.id,profileId:entry.profile,status:value.operation.status,cleanupPending:value.cleanupPending,
    reportAvailable:value.operation.status==='succeeded'&&entry.report!==null});
  }
  return result;
 }
 function recover(input){
  closed(input,[...scopeFields,'operationId']);const scope=checkScope(input);reconcile();
  const entry=operation(input.operationId,scope);
  const replaced=[...subscriptions].filter(([,candidate])=>candidate===entry).map(([id])=>id);
  need(subscriptions.size-replaced.length<MAX_SUBSCRIPTIONS,CODES.LIMIT_EXCEEDED,'Runtime subscription limit reached');
  const subscription='sub-'+newId();need(validId(subscription)&&!subscriptions.has(subscription),CODES.INTERNAL,'Invalid host subscription identifier');
  for(const id of replaced)subscriptions.delete(id);
  subscriptions.set(subscription,entry);
  return {operationId:entry.id,profileId:entry.profile,subscription};
 }
 function close(){
  closedHost=true;subscriptions.clear();
  for(const entry of operations.values())if(entry.runner.observe().cleanupPending){try{entry.runner.requestCancel()}catch{/* cleanup remains pending */}}
  return [...operations.values()].map(entry=>entry.runner.observe());
 }
 return Object.freeze({invoke,observe,reconcile,recoverable,recover,close,getScope:current,projectSwitch:allowProjectSwitch,selectNativeProject,hasPending:()=>[...operations.values()].some(e=>e.runner.observe().cleanupPending),profileIds:Object.freeze([...configs.keys()])});
}
