import test from 'node:test';
import assert from 'node:assert/strict';
import {describeRuntimeCapabilities,runtimeResourceEvidence} from '../studio/runtime-observation.mjs';

const profile={id:'p01-sustained',mode:'emulated'};
const counters={user_s:0,system_s:1.25,peak_rss_kib:123,major_faults:0,minor_faults:7};
const host_usage={scope:'LINUX_HOST_SUPERVISOR_AND_REAPED_CHILDREN',peak_rss_scope:'PROCESS_LIFETIME_HIGH_WATER_NOT_AGGREGATE',ecu_resources:'NOT MEASURED',gpu_resources:'NOT MEASURED',supervisor:{...counters},reaped_children:{...counters,peak_rss_kib:456}};
const grant_host_timing={scope:'AFTER_ECU_READY_TO_FINAL_COMMITTED_GRANT',clock:'HOST_MONOTONIC_NS',grants:2,elapsed_ns:20,max_grant_interval_ns:12,sha256:'c'.repeat(64),physical_timing:'NOT ASSERTED'};
const report={version:1,profile:profile.id,mode:profile.mode,acceptance:'NOT RUN',sourceRevision:'a'.repeat(40),providerSha256:'b'.repeat(64),recording:{requested_grants:2,observed_grants:2,recording_sha256:'d'.repeat(64),host_usage,grant_host_timing,one_hour_wall_clock_window:'NOT RUN'}};
test('missing report never presents zero as measurement',()=>{
 const s=runtimeResourceEvidence(profile,null);
 assert.match(s,/Host CPU time \/ peak RSS \/ page faults: UNAVAILABLE/);
 assert.match(s,/ECU \/ processor CPU utilization .*UNAVAILABLE/);
 assert.doesNotMatch(s,/CPU time delta: 0/);
});
test('completed report preserves host-only counter semantics and timing domain',()=>{
 const s=runtimeResourceEvidence(profile,report);
 assert.match(s,/Supervisor user CPU time delta: 0 s/);
 assert.match(s,/Reaped children lifetime peak RSS: 456 KiB \(not aggregate or current memory\)/);
 assert.match(s,/Maximum host grant interval: 12 ns/);
 assert.match(s,/No clock mapping or physical execution timing asserted/);
 assert.match(s,/Process and task CPU utilization: UNAVAILABLE/);
 assert.match(s,/Completed historical report/);
});
test('partial reports leave absent measurements unavailable',()=>{
 const r={...report,recording:{requested_grants:2,observed_grants:2,recording_sha256:'d'.repeat(64)}};
 const s=runtimeResourceEvidence(profile,r);
 assert.match(s,/Host CPU time \/ peak RSS \/ page faults: UNAVAILABLE/);
 assert.match(s,/Host monotonic grant timing: UNAVAILABLE/);
});
test('rejects foreign profile, foreign mode, incomplete or malformed resource reports',()=>{
 assert.throws(()=>runtimeResourceEvidence({id:'p01-native',mode:'emulated'},report),/identity mismatch/);
 assert.throws(()=>runtimeResourceEvidence({...profile,mode:'recorded'},report),/identity mismatch/);
 assert.throws(()=>runtimeResourceEvidence(profile,{...report,recording:{...report.recording,observed_grants:1}}));
 for(const value of [-1,Infinity,NaN])assert.throws(()=>runtimeResourceEvidence(profile,{...report,recording:{...report.recording,host_usage:{...host_usage,supervisor:{...counters,user_s:value}}}}));
 assert.throws(()=>runtimeResourceEvidence(profile,{...report,recording:{...report.recording,grant_host_timing:{...grant_host_timing,clock:'ECU'}}}));
});
test('capability list retains explicit refusals without revealing grant identity',()=>{
 const d={id:profile.id,version:'1.0.0',health:'ok',authorization:{state:'not-requested',grantId:null},capabilities:['observe'],unsupported:[{capability:'physical-health',reason:'No measurement'}]};
 const s=describeRuntimeCapabilities(profile,d);
 assert.match(s,/Advertised capabilities: observe/);
 assert.match(s,/physical-health: UNAVAILABLE — No measurement/);
 assert.match(s,/authorization not-requested/);
 assert.throws(()=>describeRuntimeCapabilities({...profile,id:'foreign'},d));
});
