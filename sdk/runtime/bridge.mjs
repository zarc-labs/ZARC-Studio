/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Trusted desktop/CLI host only. Never pass renderer-controlled paths or argv. */
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isAbsolute,join} from 'node:path';
import {open,realpath} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {sortedMemberNames} from '../core/canonical-order.mjs';
import {createProvider,validateSustainedHostUsage,validateGrantHostTiming,validateNativeBatchHostUsage,projectReferenceHostFrames} from '../core/contracts.mjs';

const worker=fileURLToPath(new URL('./bridge.py',import.meta.url));
const profiles=new Set(['native-service','native-core-scenario','native-core','host-guests','host-guest-pair','host-vehicle','host-socket','qemu-vectors','renode-capture','renode-native','qemu-zephyr-native','runtime-qemu-grant','runtime-lockstep','p01-native','p01-sustained']);
const LIMIT=8*1024*1024+4096;
const refusal='This provider does not expose interactive control through the bridge.';
const failed=error=>({schema:'zarc-studio.runtime-session/1',state:'FAILED',error:String(error).slice(0,2048),acceptance:'NOT RUN'});
function assert(ok,message){if(!ok)throw new TypeError(message);}
function invocation(config,action){
 assert(config&&isAbsolute(config.source)&&/^[a-f0-9]{40}$/.test(config.commit),'Trusted absolute source path and full commit required');
 const timeout=action==='discover'?Math.min(config.timeout??120,1800):config.timeout??120;
 assert(Number.isInteger(timeout)&&timeout>=1&&timeout<=(config.profile==='p01-sustained'?14400:1800),'Invalid timeout');
 assert(config.python===undefined||isAbsolute(config.python),'Python path must be absolute');
 const args=['-I','-B',worker,action,'--source',config.source,'--commit',config.commit,'--timeout',String(timeout)];
 if(action==='run'){
  assert(profiles.has(config.profile)&&isAbsolute(config.output),'Fixed profile and trusted absolute output required');
  args.push('--profile',config.profile,'--output',config.output);
  assert(config.value===undefined||(config.profile==='native-core-scenario'&&Number.isInteger(config.value)&&config.value>=0&&config.value<=100),'Batch request value only admitted for native-core-scenario (0..100)');
  if(config.value!==undefined)args.push('--value',String(config.value));
  if(config.profile==='qemu-vectors'){
   assert(/^[a-f0-9]{64}$/.test(config.arm??'')&&/^[a-f0-9]{64}$/.test(config.riscv??''),'Pinned emulator digests required');
   args.push('--arm',config.arm,'--riscv',config.riscv);
  }
  if(['runtime-qemu-grant','runtime-lockstep'].includes(config.profile)){
   assert(typeof config.grantConfig==='string'&&isAbsolute(config.grantConfig),'Trusted grant toolchain configuration required');
   args.push('--grant-config',config.grantConfig);
  }
  if(['p01-native','p01-sustained'].includes(config.profile)){
   assert(typeof config.p01Project==='string'&&isAbsolute(config.p01Project)&&/^[a-f0-9]{64}$/.test(config.p01ProjectSha256??''),'Trusted pinned P01 project required');
   args.push('--p01-project',config.p01Project,'--p01-project-sha256',config.p01ProjectSha256);
  }
  if(['renode-native','qemu-zephyr-native'].includes(config.profile)){
   assert(isAbsolute(config.workspace)&&isAbsolute(config.sdk)&&/^[a-f0-9]{64}$/.test(config.binarySha256??''),'Trusted toolchain paths and pinned emulator digest required');
   args.push('--workspace',config.workspace,'--sdk',config.sdk,'--binary-sha256',config.binarySha256);
   if(config.profile==='qemu-zephyr-native'){
    assert(isAbsolute(config.binary)&&['qemu_cortex_m3','qemu_riscv32'].includes(config.board??'qemu_cortex_m3'),'Trusted emulator and supported board required');
    args.push('--binary',config.binary,'--board',config.board??'qemu_cortex_m3');
   }else{
    assert(['baseline','revised'].includes(config.variant??'baseline'),'Supported Renode variant required');
    args.push('--variant',config.variant??'baseline');
   }
  }
  if(config.profile==='renode-capture'){
   assert(isAbsolute(config.capture)&&isAbsolute(config.pins)&&['baseline','revised'].includes(config.variant??'baseline'),'Trusted capture, pins and variant required');
   args.push('--capture',config.capture,'--pins',config.pins,'--variant',config.variant??'baseline');
  }
 }
 return {command:config.python??'python3',args,timeout};
}
async function retainedFile(path){
 const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const stat=await handle.stat();
  assert(stat.isFile()&&stat.size<=LIMIT,'Retained evidence is not a bounded regular file');
  const bytes=Buffer.alloc(stat.size);
  let offset=0;
  while(offset<bytes.length){
   const {bytesRead}=await handle.read(bytes,offset,bytes.length-offset,offset);
   assert(bytesRead>0,'Retained evidence truncated');
   offset+=bytesRead;
  }
  const tail=Buffer.alloc(1);
  assert((await handle.read(tail,0,1,offset)).bytesRead===0,'Retained evidence grew');
  return bytes;
 }finally{await handle.close();}
}
async function retainedArtifactDigest(root,name,armGrant=false){
 assert(typeof name==='string'&&(armGrant||name.startsWith('build/'))&&name.split('/').every(p=>p&&p!=='.'&&p!=='..')&&!name.includes('\\'),'Invalid synchronized artifact path');
 const path=join(root,name);
 assert(await realpath(path)===path,'Synchronized artifact is not a canonical local file');
 const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const stat=await handle.stat();
  assert(stat.isFile()&&stat.size<=64*1024*1024,'Synchronized artifact is not a bounded regular file');
  const hash=createHash('sha256');
  const chunk=Buffer.alloc(65536);
  let offset=0;
  while(offset<stat.size){
   const {bytesRead}=await handle.read(chunk,0,Math.min(chunk.length,stat.size-offset),offset);
   assert(bytesRead>0,'Synchronized artifact truncated');
   hash.update(chunk.subarray(0,bytesRead));offset+=bytesRead;
  }
  assert((await handle.read(chunk,0,1,offset)).bytesRead===0,'Synchronized artifact grew');
  return hash.digest('hex');
 }finally{await handle.close();}
}
async function verifyLockstepEvidence(config,result,provider){
 const record=provider.record;
 assert(record&&record.source_commit===config.commit&&record.acceptance==='NOT RUN'&&record.full_completion===false&&record.selected_native_campaign==='PASS','Invalid synchronized campaign record');
 const root=await realpath(join(config.output,'isolated-source'));
 assert(root===join(await realpath(config.output),'isolated-source'),'Invalid synchronized evidence root');
 const summary=JSON.parse((await retainedFile(join(root,'build/runtime-native-evidence/summary.json'))).toString('utf8'));
 assert(isDeepStrictEqual(summary,record),'Retained synchronized summary mismatch');
 const observed=Object.fromEntries(['clock','combined','native_app','qemu_time_domain','scope'].map(key=>[key,record[key]]));
 assert(isDeepStrictEqual(observed,result.observations),'Synchronized observation mismatch');
 assert(isDeepStrictEqual(record.clock,{grants:10,last_ns:500000000}),'Invalid synchronized clock');
 const boards=['qemu_cortex_m3','qemu_riscv32'];
 assert(isDeepStrictEqual(Object.keys(record.native_app).sort(),boards)&&boards.every(b=>record.native_app[b]==='zarc.runtime.native_application'),'Invalid synchronized application inventory');
 const inventory=record.artifacts_sha256;
 assert(inventory&&typeof inventory==='object'&&!Array.isArray(inventory),'Invalid synchronized artifact inventory');
 const entries=Object.entries(inventory);
 const evidence='build/runtime-native-evidence/';
 const required=['build/runtime-lockstep-evidence/grants.txt','build/runtime-lockstep-evidence/native.uart','build/runtime-combined-evidence/grants.txt','build/runtime-combined-evidence/native.uart',...['qemu-target.log','qemu-target.status','source-commit.txt','inputs.sha256','tool-versions.txt'].map(n=>evidence+n)];
 for(const board of boards){
  const prefix=evidence+'native-app-'+board+'/';
  required.push(prefix+'twister.json',prefix+'kernel.config');
  for(const name of ['zephyr.elf','handler.log']){
   const matches=entries.filter(([path])=>path.startsWith(prefix)&&path.endsWith('/'+name));
   assert(matches.length===1,'Missing or ambiguous synchronized application artifact');
   required.push(matches[0][0]);
  }
 }
 assert(entries.length===required.length&&required.every(p=>Object.hasOwn(inventory,p)),'Unexpected synchronized artifact inventory');
 for(const [name,digest] of entries){
  assert(typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest),'Invalid synchronized artifact digest');
  assert(await retainedArtifactDigest(root,name)===digest,'Retained synchronized artifact digest mismatch');
 }
}
async function verifyArmGrantEvidence(config,result,provider){
 const record=provider.record;
 assert(record&&provider.source_commit===config.commit&&provider.acceptance==='NOT RUN'&&record.acceptance==='NOT RUN'&&record.schema==='zarc-studio.native-qemu-pair/1'&&record.upstream_test==='PASS'&&result.origin==='fresh-native-qemu-grant-campaign','Invalid ARM grant record');
 const root=await realpath(config.output);
 const rawPath=join(root,'native-qemu-pair.json');
 assert(await realpath(rawPath)===rawPath,'ARM grant capture is not canonical');
 const raw=await retainedFile(rawPath);
 assert(raw.length<=65536&&createHash('sha256').update(raw).digest('hex')===record.stdout_sha256,'ARM grant capture digest mismatch');
 const capture=JSON.parse(raw.toString('utf8'));
 assert(isDeepStrictEqual(capture,{schema:record.schema,frames:record.frames,acceptance:'NOT RUN'}),'ARM grant capture differs from record');
 const frames=record.frames;
 const keys=['a_available','a_epoch','b_available','b_epoch','b_observed_value','sequence'];
 assert(Array.isArray(frames)&&frames.length===3&&frames.every((f,i)=>f&&isDeepStrictEqual(Object.keys(f).sort(),keys)&&f.sequence===i&&f.a_available===(i!==2)&&f.b_available===true&&f.b_observed_value===10752&&Number.isSafeInteger(f.a_epoch)&&f.a_epoch>0&&Number.isSafeInteger(f.b_epoch)&&f.b_epoch>0),'Invalid ARM grant observations');
 assert(frames[0].a_epoch!==frames[1].a_epoch&&frames[1].a_epoch===frames[2].a_epoch&&frames.every(f=>f.b_epoch===frames[0].b_epoch),'Invalid ARM grant lifecycle');
 assert(isDeepStrictEqual(result.observations,{frames,upstream_test:'PASS',scope:'two actual ARM QEMU guests; guest logical grants, not hardware clock'}),'ARM grant observation mismatch');
 const logs=record.retained_log_sha256;
 assert(logs&&isDeepStrictEqual(Object.keys(logs).sort(),['firmware-build.log','qemu-target.log']),'Invalid ARM grant log inventory');
 const artifacts={'guest-build/zephyr/zephyr.elf':record.artifact_sha256?.firmware,'build/test_provider':record.artifact_sha256?.upstream_test,'native-qemu-pair':record.pair_sha256,...logs};
 for(const [name,digest] of Object.entries(artifacts)){
  assert(typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest),'Invalid ARM grant artifact digest');
  assert(await retainedArtifactDigest(root,name,true)===digest,'Retained ARM grant artifact digest mismatch');
 }
}
async function verifyProducerTiming(native,observations,count){
 const timing=validateGrantHostTiming(observations.grant_host_timing,count),name='plant-evidence/hpc/grant-host-timing.json';
 assert(observations.captures?.[name]===timing.sha256,'Grant timing capture inventory mismatch');
 const path=join(native,name);
 assert(await realpath(path)===path,'Grant timing path is not canonical');
 const raw=await retainedFile(path);
 assert(raw.length<=131072&&createHash('sha256').update(raw).digest('hex')===timing.sha256,'Retained grant timing digest mismatch');
 const value=JSON.parse(raw.toString('utf8')),series=value?.grant_elapsed_ns;
 assert(value?.schema==='zarc.p01-grant-host-timing/1'&&value.clock===timing.clock&&
  Object.keys(value).length===3&&Array.isArray(series)&&series.length===count&&
  series.every((n,i)=>Number.isSafeInteger(n)&&n>(i?series[i-1]:0)&&n<=14400e9),'Invalid retained grant timing sequence');
 const max=Math.max(...series.map((n,i)=>n-(i?series[i-1]:0)));
 assert(series.at(-1)===timing.elapsed_ns&&max===timing.max_grant_interval_ns,'Grant timing projection differs');
 return timing;
}
async function verifyP01Evidence(config,result,provider){
 const pin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 const review=provider?.review;
 assert(provider?.schema==='zarc-studio.native-p01/1'&&provider.source_commit===config.commit&&provider.acceptance==='NOT RUN'&&
  provider.containment==='PID_AND_NETWORK_NAMESPACE'&&provider.project_input_sha256===config.p01ProjectSha256&&pin(provider.project_input_sha256)&&
  pin(provider.campaign_sha256)&&pin(provider.project_sha256)&&result.origin==='fresh-native-p01-campaign','Invalid native P01 provider record');
 const root=await realpath(config.output);
 const readPinned=async(name,digest)=>{
  const path=join(root,name);
  assert(await realpath(path)===path,'P01 evidence is not canonical');
  const bytes=await retainedFile(path);
  assert(createHash('sha256').update(bytes).digest('hex')===digest,'Retained P01 artifact digest mismatch');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 };
 const input=await readPinned('project-input.json',provider.project_input_sha256);
 const project=await readPinned('run/project.json',provider.project_sha256);
 const campaign=await readPinned('run/campaign.json',provider.campaign_sha256);
 assert(isDeepStrictEqual(input,project)&&project.schema==='zarc.studio-native-vehicle-project/1'&&project.source_commit===config.commit&&
  (project.scenario===null||project.scenario?.schema==='zarc.p01-demand/1'&&Array.isArray(project.scenario.demands)&&project.scenario.demands.length>=1&&project.scenario.demands.length<=32),'P01 admitted project differs from pinned input');
 const count=project.scenario?.demands.length??7;
 assert(campaign.schema==='zarc.studio-p01-demo/1'&&campaign.source_commit===config.commit&&campaign.state==='COMPLETED'&&
  campaign.native_execution==='PASS_SCOPED'&&campaign.network_cleanup==='LOOPBACK_ONLY'&&campaign.acceptance==='NOT RUN'&&
  campaign.physical_timing==='NOT ASSERTED'&&campaign.source_authentication==='NOT VERIFIED'&&campaign.project_sha256===provider.project_sha256&&
  campaign.project_name===project.name,'Invalid completed P01 campaign');
 if(project.scenario===null){
  assert(campaign.scenario==='P01_NETWORK_AND_THERMAL_FIXED'&&!Object.hasOwn(campaign,'scenario_sha256'),'Unexpected P01 scenario');
 }else{
  assert(campaign.scenario==='P01_NETWORK_AND_CONFIGURED_DEMAND'&&pin(campaign.scenario_sha256)&&
   isDeepStrictEqual(await readPinned('run/scenario.json',campaign.scenario_sha256),project.scenario),'Retained P01 scenario differs');
 }
 assert(review?.schema==='zarc.p01-retained-campaign-review/1'&&review.source_commit===config.commit&&review.campaign_sha256===provider.campaign_sha256&&
  review.run_id===campaign.run_id&&review.observed_grants===count&&review.reported_native_execution==='PASS_SCOPED'&&
  review.retained_projection==='MATCH_SCOPED'&&review.raw_capture_inventory==='MATCH_SCOPED'&&review.acceptance==='NOT RUN','Invalid P01 retained review');
 const observations=campaign.observations,frames=observations?.projection?.frames;
 assert(Array.isArray(frames)&&frames.length===count&&observations.frame_count===count&&observations.projection.quality==='NATIVE_CAPTURE_MATCHED'&&
  observations.projection.reverse_authority===false&&observations.projection.acceptance==='NOT RUN','Invalid P01 observation inventory');
 assert(isDeepStrictEqual(result.observations,{frames,project_sha256:provider.project_sha256,campaign_sha256:provider.campaign_sha256,
  scope:'selected five-node native P01 application grants; not shared emulator or physical time'}),'P01 observation mismatch');
 const captures=['hpc-evidence/hpc-uart.log','hpc-evidence/plant-hpc-uart.log','hpc-evidence/renode-console.log','hpc-evidence/plant-console.log','plant-evidence/hpc/grants.jsonl',
  ...['front','rear','body','power'].map(role=>'plant-evidence/hpc/'+role+'.uart')];
 if(Object.hasOwn(observations,'grant_host_timing')){
  await verifyProducerTiming(join(root,'run','native'),observations,count);
  captures.push('plant-evidence/hpc/grant-host-timing.json');
 }
 const robot={network:'hpc-results/robot_output.xml',plant:'plant-results/robot_output.xml'};
 assert(observations.captures&&isDeepStrictEqual(Object.keys(observations.captures).sort(),[...captures].sort())&&
  observations.robot&&isDeepStrictEqual(Object.keys(observations.robot).sort(),Object.keys(robot).sort()),'Invalid P01 raw artifact inventory');
 const native=join(root,'run','native');
 for(const [name,digest] of [...captures.map(name=>[name,observations.captures[name]]),...Object.entries(robot).map(([key,name])=>[name,observations.robot[key]])]){
  assert(pin(digest)&&await retainedArtifactDigest(native,name,true)===digest,'Retained P01 raw capture digest mismatch');
 }
}
export async function verifySustainedEvidence(config,result,provider){
 const pin=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 const root=await realpath(config.output);
 const report=provider.report;
 assert(provider.schema==='zarc-studio.native-p01-sustained/1'&&provider.containment==='PID_AND_NETWORK_NAMESPACE'&&provider.acceptance==='NOT RUN'&&
  report?.schema==='zarc.studio-native-soak/1'&&report.source_commit===config.commit&&report.project_input_sha256===config.p01ProjectSha256&&
  report.acceptance==='NOT RUN'&&report.native_execution==='PASS_SCOPED'&&report.integrity==='PASS_SCOPED','Invalid sustained provider report');
 const count=report.requested_grants;
 assert(Number.isSafeInteger(count)&&count>=1&&count<=3600&&report.observed_grants===count&&report.rows===count*19&&
  report.observed_application_ms===count*1000&&pin(report.recording_sha256)&&report.replay_sha256===report.recording_sha256&&
  pin(report.campaign_sha256)&&Number.isSafeInteger(report.recording_bytes)&&report.recording_bytes>0&&report.recording_bytes<=64*1024*1024,'Invalid sustained recording population');
 const get=async name=>JSON.parse((await retainedFile(join(root,name))).toString('utf8'));
 assert(isDeepStrictEqual(await get('soak/soak-report.json'),report),'Retained sustained report mismatch');
 const input=await get('project-input.json'),selected=await get('soak/run/project.json');
 assert(await retainedArtifactDigest(root,'project-input.json',true)===config.p01ProjectSha256&&
  isDeepStrictEqual(input,selected)&&input.source_commit===config.commit&&input.scenario?.schema==='zarc.p01-sustained-demand/1'&&input.scenario.demands?.length===count,'Sustained project identity mismatch');
 assert(await retainedArtifactDigest(root,'soak/run/campaign.json',true)===report.campaign_sha256,'Sustained campaign digest mismatch');
 const campaign=await get('soak/run/campaign.json');
 assert(campaign.state==='COMPLETED'&&campaign.source_commit===config.commit&&campaign.native_execution==='PASS_SCOPED'&&campaign.network_cleanup==='LOOPBACK_ONLY'&&campaign.acceptance==='NOT RUN'&&
  campaign.project_sha256===report.project_sha256&&campaign.scenario_sha256===report.scenario_sha256&&campaign.observations?.frame_count===count,'Sustained campaign identity mismatch');
 const digest=provider.files?.['recording.jsonl'];
 assert(pin(digest)&&provider.files?.['replay.jsonl']===digest&&
  await retainedArtifactDigest(root,'soak/recording.jsonl',true)===digest&&
  await retainedArtifactDigest(root,'soak/replay.jsonl',true)===digest,'Retained sustained recording/replay bytes mismatch');
 const expected=Object.fromEntries(['requested_grants','observed_grants','rows','observed_application_ms','recording_sha256','recording_bytes','campaign_sha256','project_input_sha256'].map(k=>[k,report[k]]));
 expected.recording_file_sha256=digest;
 if(Object.hasOwn(report,'host_usage'))expected.host_usage=validateSustainedHostUsage(report.host_usage);
 const timingPresent=Object.hasOwn(report,'grant_host_timing')||Object.hasOwn(report,'one_hour_wall_clock_window')||Object.hasOwn(campaign.observations,'grant_host_timing');
 if(timingPresent){
  assert(Object.hasOwn(report,'one_hour_wall_clock_window'),'Missing wall-clock window');
  const timing=validateGrantHostTiming(report.grant_host_timing,count,report.one_hour_wall_clock_window);
  assert(isDeepStrictEqual(timing,await verifyProducerTiming(join(root,'soak','run','native'),campaign.observations,count)),'Sustained producer timing differs');
  expected.grant_host_timing=timing;expected.one_hour_wall_clock_window=report.one_hour_wall_clock_window;
 }
 assert(isDeepStrictEqual(result.observations,expected),'Sustained observation mismatch');
}
export async function verifyCompleted(config,result){
 assert(result.state==='COMPLETED'&&result.acceptance==='NOT RUN'&&result.source_revision===config.commit&&result.profile===config.profile&&/^[a-f0-9]{40}$/.test(result.studio_revision),'Invalid completed session identity');
 const evidence=await retainedFile(join(config.output,'provider.json'));
 assert(createHash('sha256').update(evidence).digest('hex')===result.provider_sha256,'Retained provider digest mismatch');
 const session=JSON.parse((await retainedFile(join(config.output,'session.json'))).toString('utf8'));
 assert(isDeepStrictEqual(session,result),'Retained session differs from worker result');
 if(config.profile==='runtime-qemu-grant')await verifyArmGrantEvidence(config,result,JSON.parse(evidence.toString('utf8')));
 if(config.profile==='runtime-lockstep')await verifyLockstepEvidence(config,result,JSON.parse(evidence.toString('utf8')));
 if(config.profile==='p01-native')await verifyP01Evidence(config,result,JSON.parse(evidence.toString('utf8')));
 if(config.profile==='p01-sustained')await verifySustainedEvidence(config,result,JSON.parse(evidence.toString('utf8')));
 if(['host-vehicle','host-socket'].includes(config.profile)){
  const envelope=JSON.parse(evidence.toString('utf8')),socket=config.profile==='host-socket',outer=envelope.record;
  const host=socket?outer?.host_run?.record:outer;
  assert(outer?.schema===(socket?'zarc.reference-socket-campaign/1':'zarc.reference-host-campaign/1')&&outer.acceptance==='NOT RUN'&&
   host?.schema==='zarc.reference-host-campaign/1'&&host.host_execution==='COMPLETED'&&host.comparison==='MATCH'&&host.acceptance==='NOT RUN',
   'Invalid retained reference host campaign');
  const frames=host.host_graph?.record?.graph_run?.record?.frames;
  assert(isDeepStrictEqual(frames,result.observations.frames)&&host.compared_frames===24&&
   ['binary_sha256','compiler_sha256','source_sha256'].every(k=>/^[a-f0-9]{64}$/.test(host[k])&&host[k]===result.observations[k]),'Reference host observation mismatch');
  if(socket){
   assert(outer.transport==='AF_UNIX_LOCAL_DATAGRAM_SOCKETPAIR'&&outer.scope==='LOGICAL_ROUTE_HOP_DELIVERY'&&outer.wire_execution==='NOT RUN'&&
    isDeepStrictEqual(outer.delivery,result.observations.delivery),'Reference socket delivery mismatch');
   const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v!==null&&typeof v==='object'?'{'+sortedMemberNames(v).map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
   const hash=v=>createHash('sha256').update(canonical(v),'utf8').digest('hex');
   assert(hash(outer.delivery.records)===outer.delivery.records_sha256,'Reference socket transcript digest mismatch');
   for(const {datagram_sha256,...record} of outer.delivery.records)assert(hash(record)===datagram_sha256,'Reference socket datagram digest mismatch');
  }
  projectReferenceHostFrames(config.profile,result.observations);
 }
 if(['native-service','native-core-scenario'].includes(config.profile)){
  const record=JSON.parse(evidence.toString('utf8'));
  const usage=validateNativeBatchHostUsage(record.host_batch_usage);
  assert(isDeepStrictEqual(usage,result.observations.host_batch_usage),'Native host resource observation mismatch');
  assert(isDeepStrictEqual(record.frames,result.observations.frames),'Native observation mismatch');
  if(config.profile==='native-service'){
   const binary=await retainedFile(join(config.output,'native-service'));
   assert(createHash('sha256').update(binary).digest('hex')===record.binary_sha256,'Native executable digest mismatch');
  }
 }
 if(config.profile==='native-core-scenario'){
  const record=JSON.parse(evidence.toString('utf8'));
  const raw=await retainedFile(join(config.output,'native.stdout.jsonl'));
  const binary=await retainedFile(join(config.output,'native-core-scenario'));
  assert(createHash('sha256').update(raw).digest('hex')===record.stdout_sha256,'Native capture digest mismatch');
  assert(createHash('sha256').update(binary).digest('hex')===record.binary_sha256,'Native executable digest mismatch');
  const actual=raw.toString('utf8').trim().split('\n').map(l=>JSON.parse(l));
  assert(isDeepStrictEqual(actual,record.frames)&&isDeepStrictEqual(actual,result.observations.frames),'Native observation mismatch');
 }
 return result;
}
function launch(config,action,attach=()=>{}){
 const {command,args,timeout}=invocation(config,action);
 return new Promise(resolve=>{
  const child=spawn(command,args,{stdio:['ignore','pipe','pipe'],shell:false});
  let out=[],size=0,problem=null,finished=false,killTimer=null;
  // runtime/bridge.py installs a cooperative SIGTERM handler, so a stuck child
  // may never exit on SIGTERM alone and 'close' would never fire. Escalate to
  // SIGKILL after a bounded grace period, per the desktop/development.mjs
  // convention; stop() callers (the watchdog, output-limit and the attach
  // escape hatch) keep their own semantics — this only guarantees termination.
  const stop=()=>{if(finished||killTimer!==null)return;child.kill('SIGTERM');killTimer=setTimeout(()=>{if(!finished)child.kill('SIGKILL');},5000);};
  attach(stop);
  const watchdog=setTimeout(()=>{problem='Supervisor deadline exceeded';stop();},(timeout+5)*1000);
  function collect(chunk,stdout){
   size+=chunk.length;
   if(size>LIMIT){problem='Supervisor output limit exceeded';stop();return;}
   if(stdout)out.push(chunk);
  }
  child.stdout.on('data',chunk=>collect(chunk,true));
  child.stderr.on('data',chunk=>collect(chunk,false));
  child.on('error',error=>{problem=error.message;});
  child.on('close',async(code,signal)=>{
   finished=true;clearTimeout(watchdog);clearTimeout(killTimer);
   try{
    const raw=Buffer.concat(out).toString('utf8');
    let result;try{result=JSON.parse(raw)}catch{resolve(failed(problem??'Supervisor produced invalid JSON output'));return}
    if(problem)resolve(failed(problem));
    else if(action==='discover'&&code===0&&result.source_revision===config.commit)resolve(result);
    else if(action==='run'&&result.schema==='zarc-studio.runtime-session/1'&&result.acceptance==='NOT RUN'&&code===0&&result.state==='COMPLETED')resolve(await verifyCompleted(config,result));
    else if(action==='run'&&result.schema==='zarc-studio.runtime-session/1'&&result.acceptance==='NOT RUN'&&((code===130&&result.state==='CANCELLED')||(code===1&&['FAILED','TIMED_OUT'].includes(result.state))))resolve(result);
    else{
     const detail=result&&typeof result==='object'?[result.schema,result.state,result.acceptance].join('/'):'non-object';
     resolve(failed('Supervisor result refused (exit '+code+'/'+signal+', result: '+detail+')'));
    }
   }catch(error){resolve(failed(problem??String(error).slice(0,2048)));}
  });
 });
}
// Single Studio-side definition of the ZARC provider-bridge protocol rule
// (audit CROSS-REV-000001). Studio states the version it speaks and the range it
// has actually exercised, and accepts only a provider version that matches it.
// Nothing is inferred from a revision pin, and a version that was never received
// is never stamped onto a descriptor.
export const BRIDGE_PROTOCOL=Object.freeze({version:'1.0.0',supported:Object.freeze(['1.0.0','1.0.0'])});
const SEMVER=/^(\d+)\.(\d+)\.(\d+)$/;
const PROTOCOL_REFUSED=['run-batch','import-recorded','observe','cancel','step','stimulus','reset','pause','live-control','physical-health'];
const triple=version=>SEMVER.test(version)?version.split('.').map(Number):null;
const within=(value,bounds)=>{const actual=Array.isArray(value)?value:triple(value),a=triple(bounds[0]),b=triple(bounds[1]);return actual!==null&&a!==null&&b!==null&&a[0]===b[0]&&compare(a,actual)<=0&&compare(actual,b)<=0;};
const compare=(left,right)=>left[0]-right[0]||left[1]-right[1]||left[2]-right[2];
export function negotiateProviderProtocol(advertisement,consumer=BRIDGE_PROTOCOL){
 const refuse=(state,version,reason)=>({state,version,reason});
 const speaking=triple(consumer?.version);
 const admitted=Array.isArray(consumer?.supported)&&consumer.supported.length===2
  &&consumer.supported.every(bound=>typeof bound==='string'&&triple(bound)!==null)
  ?consumer.supported:null;
 assert(speaking!==null&&admitted!==null&&within(consumer.version,admitted),
  'The Studio bridge must state one usable protocol version and range');
 if(advertisement===null||advertisement===undefined||typeof advertisement!=='object')
  return refuse('absent',null,'the discovery payload carried no protocol advertisement');
 if(advertisement.state==='absent')
  return refuse('absent',null,typeof advertisement.reason==='string'&&advertisement.reason
   ?advertisement.reason:'the provider published no protocol advertisement');
 if(advertisement.state==='invalid')
  return refuse('invalid',null,'the published advertisement is unusable: '
   +(typeof advertisement.reason==='string'?advertisement.reason:'unspecified'));
 if(advertisement.state!=='advertised')
  return refuse('invalid',null,'the provider reported the unknown protocol state '+String(advertisement.state));
 const stated=typeof advertisement.version==='string'?triple(advertisement.version):null;
 if(stated===null)return refuse('invalid',null,'the advertised version is not major.minor.patch');
 const version=stated.join('.');
 const bounds=Array.isArray(advertisement.supported)&&advertisement.supported.length===2
  &&advertisement.supported.every(bound=>typeof bound==='string'&&triple(bound)!==null)
  ?advertisement.supported:null;
 if(bounds===null)return refuse('invalid',version,'the advertisement states no usable supported range');
 if(!within(version,bounds))return refuse('invalid',version,'the advertised version is outside its own supported range');
 if(stated[0]!==speaking[0])
  return refuse('incompatible',version,'provider major version '+stated[0]+' is not the supported major '+speaking[0]);
 if(!within(version,admitted))
  return refuse('incompatible',version,'provider version '+version+' is outside the supported Studio range '
   +admitted.join(' to '));
 if(!within(consumer.version,bounds))
  return refuse('incompatible',version,'the provider range '+bounds.join(' to ')
   +' does not admit the Studio bridge version '+consumer.version);
 return refuse('compatible',version,'exact major match inside both declared ranges');
}
function mergeRefusals(refused,additions){
 const seen=new Set(refused.map(entry=>entry.capability));
 return [...refused,...additions.filter(entry=>!seen.has(entry.capability))];
}
export function providerDescriptors(data,consumer=BRIDGE_PROTOCOL){
 const protocol=negotiateProviderProtocol(data.provider_protocol,consumer);
 const compatible=protocol.state==='compatible';
 // An unusable advertisement withdraws every runtime capability. The state and
 // its cause stay separate so absent, invalid and incompatible never collapse.
 const withheld=compatible?[]:PROTOCOL_REFUSED.map(capability=>({capability,
  reason:'Provider bridge protocol is '+protocol.state+': '+protocol.reason}));
 const descriptors=Object.entries(data.providers).map(([id,p])=>{
  const interactive=['step','stimulus','reset','pause','live-control','physical-health']
   .map(capability=>({capability,reason:refusal}));
  const incomplete=p.missing.length
   ?[{capability:p.mode==='replay'?'import-recorded':'run-batch',reason:'Missing local tools or source: '+p.missing.join(', ')},
     {capability:'observe',reason:'No admitted execution or import'}]
   :[];
  return createProvider({id,version:compatible?protocol.version:null,
   protocol:{state:protocol.state,version:protocol.version,reason:protocol.reason},
   health:p.health,authorization:{state:'not-requested',grantId:null},
   capabilities:compatible&&!p.missing.length
    ?[p.mode==='replay'?'import-recorded':'run-batch','observe','cancel',...(p.batch_stimulus?['batch-stimulus']:[]),...(['native-service','native-core-scenario'].includes(id)?['host-batch-resource-observation']:[])]
    :[],
   unsupported:mergeRefusals([...interactive,...incomplete],withheld)});
 });
 for(const [id,reason] of Object.entries(data.unavailable??{}))descriptors.push(createProvider({id,
  version:compatible?protocol.version:null,
  protocol:{state:protocol.state,version:protocol.version,reason:protocol.reason},
  health:'unavailable',authorization:{state:'not-requested',grantId:null},capabilities:[],
  unsupported:mergeRefusals(['run-batch','observe','cancel','step','stimulus','reset','pause','live-control','physical-health'].map(capability=>({capability,reason})),withheld)}));
 return {protocol,descriptors};
}
export async function discoverRuntime(config){
 const data=await launch({...config},'discover');
 if(!data.providers)return data;
 return {...data,...providerDescriptors(data)};
}
export class RuntimeSession{
 #config;#snapshot;#stop=null;#listeners=new Set();#cancel=false;
 constructor(config){this.#config={...config};invocation(this.#config,'run');this.#snapshot={state:'CONFIGURED',profile:config.profile,acceptance:'NOT RUN'};}
 observe(){return structuredClone(this.#snapshot);}
 subscribe(listener){assert(typeof listener==='function','Listener required');this.#listeners.add(listener);return()=>this.#listeners.delete(listener);}
 #publish(snapshot){this.#snapshot=snapshot;for(const listener of this.#listeners){try{listener(this.observe());}catch{/* observers cannot alter execution */}}}
 async start(){
  assert(this.#snapshot.state==='CONFIGURED','Session is single-use');
  this.#publish({...this.#snapshot,state:'RUNNING'});
  let result;
  try{result=await launch(this.#config,'run',stop=>{this.#stop=stop;if(this.#cancel)stop();});}
  catch(error){result=failed(error);}
  this.#stop=null;this.#publish(result);return this.observe();
 }
 cancel(){if(this.#snapshot.state!=='RUNNING')return false;this.#cancel=true;this.#stop?.();return true;}
}
