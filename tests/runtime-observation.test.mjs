// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {projectReferenceHostFrames} from '../core/contracts.mjs';
import {sortedMemberNames} from '../core/canonical-order.mjs';
import {describeRuntimeCapabilities,runtimeResourceEvidence,createRuntimeReportView,filterRuntimeReportRows,inspectRuntimeMemorySummary,runtimeReportSeries,runtimeReportReplay,runtimeSeriesPlot,createProvisionalP01Series,inspectVirtualDeploymentObservation,compareVirtualDeploymentObservations,inspectHostDomainObservations,inspectHostWorkloadEvidence,hostWorkloadPage,compareRuntimeReportViews,inspectDiagnosticClockEvidence,inspectHostProcessorEvidence} from '../studio/runtime-observation.mjs';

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

const identity=(providerId,mode)=>({version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'op-1',providerId,mode});
const reportFor=(id,frames)=>({version:1,profile:id.providerId,mode:id.mode,origin:'fixture',sourceRevision:'a'.repeat(40),studioRevision:'b'.repeat(40),providerSha256:'c'.repeat(64),acceptance:'NOT RUN',frames,omissionReason:frames?null:'No admitted frame projection'});
test('service states preserve false and zero, no fabricated clock',()=>{
 const id=identity('native-service','native-host');
 const view=createRuntimeReportView(id,reportFor(id,[{sequence:0,controller_epoch:1,guest_epoch:1,session:true,snapshot:false,availability_mask:0,service_available:false,restarts:0,service_expiries:0}]),'1.0.0');
 assert.equal(view.rows[0].values.service_available,false);
 assert.equal(view.rows[0].values.restarts,0);
 assert.equal(view.rows[0].clock,null);
 assert.equal(view.rows[0].timeMs,null);
 assert.equal(view.identity.sessionId,'op-1');
 assert.equal(view.clockMapping,'UNAVAILABLE');
});
test('guest components filter without inventing timestamps or mapping',()=>{
 const id=identity('runtime-qemu-grant','emulated');
 const v=createRuntimeReportView(id,reportFor(id,[{sequence:0,a_epoch:1,b_epoch:2,a_available:true,b_available:false,b_observed_value:-1}]),'1.0.0');
 assert.equal(v.rows.length,2);
 assert.equal(filterRuntimeReportRows(v,{component:'guest-b',query:'observed_value'}).length,1);
 assert.equal(filterRuntimeReportRows(v,{component:'guest-a',query:'observed_value'}).length,0);
 assert.equal(v.rows[1].values.observed_value,-1);
 assert.equal(v.rows[1].timeMs,null);
});
test('Renode role clocks stay distinct even with identical uptime',()=>{
 const id=identity('renode-native','emulated');
 const f={run:'a',role:'sensor',sequence:0,device_uptime_ms:10,button:false,duty:0,captureSha256:'d'.repeat(64)};
 const v=createRuntimeReportView(id,reportFor(id,[f,{...f,role:'body'}]),'1.0.0');
 assert.equal(v.rows[0].timeMs,10);
 assert.notEqual(v.rows[0].clock,v.rows[1].clock);
 assert.equal(v.clockMapping,'UNAVAILABLE');
});
test('refuses foreign, malformed, oversized and synthetic reports; omission stays visible',()=>{
 const id=identity('native-core','native-host'),r=reportFor(id,null);
 const v=createRuntimeReportView(id,r,'1.0.0');
 assert.equal(v.rows.length,0);
 assert.equal(v.omissionReason,'No admitted frame projection');
 assert.throws(()=>createRuntimeReportView({...id,providerId:'host-socket'},r,'1.0.0'));
 assert.throws(()=>createRuntimeReportView({...id,mode:'synthetic'},r,'1.0.0'));
 assert.throws(()=>createRuntimeReportView(id,{...r,frames:Array(33).fill({}),omissionReason:null},'1.0.0'));
 assert.throws(()=>filterRuntimeReportRows(v,{query:'a'.repeat(201)}));
 const service=identity('native-service','native-host');
 assert.throws(()=>createRuntimeReportView(service,reportFor(service,[{sequence:0,service_available:false}]),'1.0.0'));
});
test('lockstep summaries stay separate and are not mapped to elapsed time',()=>{
 const id=identity('runtime-lockstep','emulated');
 const v=createRuntimeReportView(id,reportFor(id,[{kind:'clock-fixture-summary',clockBasis:'logical-grants',grants:10,last_ns:500000000},{kind:'combined-fixture-summary',clockBasis:'separate-logical-grants',captured_ns:10,request_ns:0,relay_ns:100,response_ns:200}]),'1.0.0');
 assert.equal(v.rows[0].timeMs,null);assert.equal(v.rows[1].timeMs,null);
 assert.notEqual(v.rows[0].component,v.rows[1].component);
});

const memoryPin='e'.repeat(64);
const memoryRow={region_id:'stack-a',kind:'stack',allocated_bytes:1024,observed_peak_bytes:512,sample_count:2,first_sample_ms:0,last_sample_ms:5,max_sample_gap_ms:5,sampling_window_complete:true,result:'OBSERVED_WITHIN_BUDGET'};
const memoryReport={schema:'zarc.runtime-memory-summary/1',source_commit:'a'.repeat(40),image_sha256:'b'.repeat(64),allocation_sha256:'c'.repeat(64),workload_sha256:'d'.repeat(64),clock_id:'ecu-local',plan_sha256:'f'.repeat(64),observations_sha256:'1'.repeat(64),rows:[memoryRow],result:'OBSERVED_WITHIN_BUDGET',scope:'SUPPLIED_SAMPLES_ONLY',acceptance:'NOT RUN',limitations:['Collector not verified.','Sampled maxima only.','No physical acceptance.']};
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v!==null&&typeof v==='object'?'{'+sortedMemberNames(v).map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
const memoryHash=text=>createHash('sha256').update(text,'utf8').digest('hex');
const memoryFile=(record,pin=memoryHash(canonical(record)))=>({text:JSON.stringify({record,record_sha256:pin}),pin});
test('pinned memory summary preserves scoped observed peak and explicit non-authentication',async()=>{
 const f=memoryFile(memoryReport),v=await inspectRuntimeMemorySummary(f.text,f.pin,{digest:memoryHash});
 assert.equal(v.record.rows[0].observed_peak_bytes,512);
 assert.equal(v.sourceAuthentication,'NOT VERIFIED');
 assert.equal(v.association,'OFFLINE_SUPPLIED_EVIDENCE');
 assert.equal(v.recordSha256,f.pin);
 assert.equal(v.acceptance,'NOT RUN');
});
test('missing samples remain null, over-budget is not hidden',async()=>{
 const missing={...memoryRow,region_id:'pool-a',kind:'pool',observed_peak_bytes:null,sample_count:0,first_sample_ms:null,last_sample_ms:null,max_sample_gap_ms:null,sampling_window_complete:false,result:'INCOMPLETE'};
 const over={...memoryRow,observed_peak_bytes:2048,result:'OBSERVED_OVER_BUDGET'};
 const f=memoryFile({...memoryReport,rows:[missing,over],result:'OBSERVED_OVER_BUDGET'});
 const v=await inspectRuntimeMemorySummary(f.text,f.pin,{digest:memoryHash});
 assert.equal(v.record.rows[0].observed_peak_bytes,null);
 assert.equal(v.record.rows[1].observed_peak_bytes,2048);
});
test('memory summary refuses foreign pins, tampering, unsafe clocks and inconsistent results',async()=>{
 const f=memoryFile(memoryReport);
 await assert.rejects(inspectRuntimeMemorySummary(f.text,memoryPin,{digest:memoryHash}),/pin mismatch/);
 await assert.rejects(inspectRuntimeMemorySummary(f.text.replace('512','513'),f.pin,{digest:memoryHash}),/digest mismatch/);
 const bad=memoryFile({...memoryReport,rows:[{...memoryRow,last_sample_ms:Number.MAX_SAFE_INTEGER+1}]});
 await assert.rejects(inspectRuntimeMemorySummary(bad.text,bad.pin,{digest:memoryHash}),/Invalid sampled memory observation/);
 const wrong=memoryFile({...memoryReport,result:'INCOMPLETE'});
 await assert.rejects(inspectRuntimeMemorySummary(wrong.text,wrong.pin,{digest:memoryHash}),/Inconsistent memory summary result/);
});

test('historical replay keeps original frame order and full report immutable',()=>{
 const id=identity('runtime-qemu-grant','emulated');
 const f={sequence:0,a_epoch:1,b_epoch:1,a_available:true,b_available:false,b_observed_value:0};
 const view=createRuntimeReportView(id,reportFor(id,[f,{...f,sequence:1,b_observed_value:4}]),'1.0.0');
 assert.equal(runtimeReportReplay(view,0).rows.length,0);
 assert.equal(runtimeReportReplay(view,1).rows.length,2);
 assert.equal(runtimeReportReplay(view,2).rows.length,4);
 assert.equal(view.rows.length,4);
 assert.throws(()=>runtimeReportReplay(view,3));
 const series=runtimeReportSeries(view).find(s=>s.component==='guest-b'&&s.field==='observed_value');
 const plot=runtimeSeriesPlot(series,2);
 assert.equal(plot.xLabel,'Report ordinal (not time)');
 assert.equal(plot.points[0].value,0);
 assert.equal(plot.points[1].value,4);
 assert.equal(runtimeSeriesPlot(series,0).points.length,0);
});
test('Renode numeric plots never join independent clocks and preserve actual source time',()=>{
 const id=identity('renode-native','emulated');
 const f={run:'a',role:'sensor',sequence:0,device_uptime_ms:10,button:false,duty:0,captureSha256:'d'.repeat(64)};
 const v=createRuntimeReportView(id,reportFor(id,[f,{...f,role:'body'},{...f,sequence:1,device_uptime_ms:15,duty:20}]),'1.0.0');
 const s=runtimeReportSeries(v).filter(x=>x.field==='duty');
 assert.equal(s.length,2);
 assert.notEqual(s[0].clock,s[1].clock);
 assert.equal(runtimeSeriesPlot(s[0],3).points[1].timeMs,15);
 assert.equal(runtimeSeriesPlot(s[1],3).points.length,1);
});
test('boolean false and missing series are distinct; nonmonotonic clocks rejected',()=>{
 const id=identity('renode-native','emulated');
 const f={run:'a',role:'sensor',sequence:0,device_uptime_ms:10,button:false,duty:0,captureSha256:'d'.repeat(64)};
 const v=createRuntimeReportView(id,reportFor(id,[f]),'1.0.0');
 const s=runtimeReportSeries(v).find(x=>x.field==='button');
 assert.equal(runtimeSeriesPlot(s,1).points[0].value,false);
 assert.equal(runtimeSeriesPlot(s,1).min,0);
 assert.equal(runtimeSeriesPlot(s,1).max,1);
 const bad=createRuntimeReportView(id,reportFor(id,[f,{...f,sequence:1,device_uptime_ms:9}]),'1.0.0');
 assert.throws(()=>runtimeReportSeries(bad),/Nonmonotonic/);
});

test('native batch displays scoped host counters, not ECU or per-thread telemetry',()=>{
 const p={id:'native-service',mode:'native-host'};
 const hostBatchUsage={schema:'zarc-studio.native-batch-host-usage/1',scope:'LINUX_REAPED_CHILDREN_DURING_SINGLE_NATIVE_INVOCATION',clock:'HOST_MONOTONIC_NS',elapsed_ns:2000000,user_us:500,system_us:100,minor_faults:2,major_faults:0,voluntary_switches:1,involuntary_switches:0,acceptance:'NOT RUN'};
 const r={version:1,profile:p.id,mode:p.mode,acceptance:'NOT RUN',sourceRevision:'a'.repeat(40),providerSha256:'b'.repeat(64),hostBatchUsage};
 const s=runtimeResourceEvidence(p,r);
 assert.match(s,/core equivalents across invocation window: 0.300000/);
 assert.match(s,/Invocation-specific RSS: UNAVAILABLE/);
 assert.match(s,/Per-thread scheduling timeline: UNAVAILABLE/);
 assert.throws(()=>runtimeResourceEvidence(p,{...r,hostBatchUsage:{...hostBatchUsage,elapsed_ns:0}}));
 assert.throws(()=>runtimeResourceEvidence(p,{...r,hostBatchUsage:{...hostBatchUsage,user_us:-1}}));
 assert.throws(()=>runtimeResourceEvidence(p,{...r,hostBatchUsage:{...hostBatchUsage,clock:'ECU'}}));
 assert.throws(()=>runtimeResourceEvidence({id:'host-socket',mode:'native-host'},{...r,profile:'host-socket'}),/wrong profile/);
});

const p01Pin='a'.repeat(64);
const p01Identity={...identity('p01-native','emulated'),projectId:'p01-'+p01Pin};
function provisionalFrame(n){
 const f={sequence:n,logical_ms:n*1000,clockBasis:'application-logical-grant',projectInputSha256:p01Pin,
  front_model_input_uv:0,rear_model_input_uv:0,hpc_grant_observed:true,hpc_front_seq:n,hpc_rear_seq:n,hpc_bits:0};
 for(const role of ['front','rear'])Object.assign(f,{[role+'_adc']:0,[role+'_demand']:0,[role+'_output']:0,[role+'_seq']:n});
 for(const role of ['body','power'])Object.assign(f,{[role+'_demand']:0,[role+'_epoch']:1,[role+'_tx_seq']:n,[role+'_matched_zone_rx_seq']:n});
 return f;
}
const provisional=frames=>({version:1,quality:'PROVISIONAL_NATIVE_CAPTURE',projectInputSha256:p01Pin,requestedGrants:3,frames,acceptance:'NOT RUN'});
test('live P01 series preserves all nineteen measured fields and identifies prefix advancement',()=>{
 const first=createProvisionalP01Series(p01Identity,provisional([provisionalFrame(1)]));
 assert.equal(first.series.length,19);
 assert.equal(first.series.find(s=>s.key==='front/adc').points[0].value,0);
 assert.equal(first.advanced,true);
 const unchanged=createProvisionalP01Series(p01Identity,provisional([provisionalFrame(1)]),first);
 assert.equal(unchanged.advanced,false);
 const second=createProvisionalP01Series(p01Identity,provisional([provisionalFrame(1),provisionalFrame(2)]),unchanged);
 assert.equal(second.advanced,true);
 assert.equal(second.series.find(s=>s.key==='front/adc').points[1].timeMs,2000);
 assert.equal(second.clockMapping,'UNAVAILABLE');
 assert.equal(second.acceptance,'NOT RUN');
});
test('provisional P01 refuses foreign session, changed prefix and unadmitted fields',()=>{
 const first=createProvisionalP01Series(p01Identity,provisional([provisionalFrame(1)]));
 assert.throws(()=>createProvisionalP01Series({...p01Identity,sessionId:'op-2'},provisional([provisionalFrame(1)]),first),/prefix or session/);
 assert.throws(()=>createProvisionalP01Series(p01Identity,provisional([{...provisionalFrame(1),front_adc:1}]),first),/prefix or session/);
 assert.throws(()=>createProvisionalP01Series(p01Identity,provisional([{...provisionalFrame(1),campaignSha256:p01Pin}])),/Invalid provisional P01 frame/);
 assert.throws(()=>createProvisionalP01Series(p01Identity,provisional([{...provisionalFrame(1),hpc_bits:1}])),/HPC mismatch/);
 assert.throws(()=>createProvisionalP01Series(p01Identity,provisional([{...provisionalFrame(1),front_adc:-1}])),/Invalid provisional P01 frame/);
});

function referenceFixture(){
 const frames=Array.from({length:24},(_,i)=>({sequence:i,start_ms:i*100,end_ms:(i+1)*100,quality:'FUNCTIONAL_MODEL_OUTPUT',reverse_authority:false,
 inputs:{body:{lamp_request:1}},outputs:{diagnostic:{faults:i%3},thermal:{temp:20},gateway:{health:1},observer:{speed:100,soc:600}}}));
 const records=frames.flatMap(f=>['front-left','backbone'].map((network,hop)=>({sequence:f.sequence,connection:['zone_fl','lamp_request','body','lamp_request'],route:'zone_fl-to-body',network,hop,value:1,datagram_sha256:'a'.repeat(64)})));
 return {frames,delivery:{connection_deliveries:24,hop_deliveries:48,records_sha256:'b'.repeat(64),records}};
}
test('reference host socket projection counts actual retained local hops with logical time and fixture units',()=>{
 const source=referenceFixture(),frames=projectReferenceHostFrames('host-socket',source);
 assert.equal(frames.length,24);
 assert.equal(frames[0].localHopCounts['front-left'],1);
 assert.equal(frames[0].localHopCounts['rear-left'],0);
 const id=identity('host-socket','native-host'),v=createRuntimeReportView(id,reportFor(id,frames),'1.0.0');
 assert.equal(v.rows.length,144);
 assert.equal(v.rows[0].values.fixtureTemperature,20);
 assert.equal(v.rows[1].values.hopDeliveries,1);
 assert.match(v.rows[1].kind,/not wire traffic/);
 assert.equal(v.rows[1].timeMs,100);
 assert.equal(runtimeReportSeries(v).find(s=>s.component==='front-left').points.length,24);
});
test('host-only reference reports never invent transport counts; reject altered or incomplete socket records',()=>{
 const source=referenceFixture(),frames=projectReferenceHostFrames('host-vehicle',{...source,delivery:null});
 assert.equal(frames[0].localHopCounts,null);
 assert.equal(createRuntimeReportView(identity('host-vehicle','native-host'),reportFor(identity('host-vehicle','native-host'),frames),'1.0.0').rows.length,24);
 const altered=referenceFixture();altered.delivery.records[0].value=2;
 assert.throws(()=>projectReferenceHostFrames('host-socket',altered),/differs from admitted input/);
 const missing=referenceFixture();missing.delivery.records.pop();missing.delivery.hop_deliveries--;
 assert.throws(()=>projectReferenceHostFrames('host-socket',missing),/Incomplete or changing/);
 assert.throws(()=>projectReferenceHostFrames('host-vehicle',source),/Unexpected delivery/);
});

const deploymentReady={schema:'zarc.virtual-deployment-observation/1',scope:'LOCAL_VIRTUAL_ARTIFACT_STORE',unit:'bench',configuration_sha256:'a'.repeat(64),declared_source_commit:'b'.repeat(40),source_identity_verification:'CALLER_DECLARED',sequence:0,phase:'READY',accepted_digest:'c'.repeat(64),accepted_counter:1,pending_digest:null,pending_counter:null,selected_digest:'c'.repeat(64),artifact_integrity:'PASS',observed_runtime_digest:null,native_execution:'NOT RUN',physical_activation_authority:false,acceptance:'NOT RUN'};
const deploymentInspect=async record=>{const f=memoryFile(record);return inspectVirtualDeploymentObservation(f.text,f.pin,{digest:memoryHash});};
test('deployment snapshot distinguishes accepted, pending and selected image identities',async()=>{
 const ready=await deploymentInspect(deploymentReady);
 const pending={...deploymentReady,sequence:1,phase:'STAGED',pending_digest:'d'.repeat(64),pending_counter:2};
 const staged=await deploymentInspect(pending),trial=await deploymentInspect({...pending,sequence:2,phase:'HEALTH_PENDING',selected_digest:pending.pending_digest});
 const held=await deploymentInspect({...pending,sequence:3,phase:'RECOVERY_BLOCKED',selected_digest:null});
 assert.equal(ready.record.pending_digest,null);
 assert.equal(staged.record.selected_digest,ready.record.accepted_digest);
 assert.equal(trial.record.selected_digest,pending.pending_digest);
 assert.equal(held.record.selected_digest,null);
 assert.equal(held.record.observed_runtime_digest,null);
 assert.equal(compareVirtualDeploymentObservations(ready,held).continuity,'NOT VERIFIED');
 assert.equal(compareVirtualDeploymentObservations(ready,held).sequenceDelta,3);
});
test('deployment observation rejects forged runtime authority, pin mismatch and invalid selection',async()=>{
 await assert.rejects(deploymentInspect({...deploymentReady,observed_runtime_digest:deploymentReady.accepted_digest}),/identity or authority/);
 await assert.rejects(deploymentInspect({...deploymentReady,physical_activation_authority:true}),/identity or authority/);
 await assert.rejects(deploymentInspect({...deploymentReady,phase:'STAGED',pending_digest:'d'.repeat(64),pending_counter:2,selected_digest:'d'.repeat(64)}),/selected deployment/);
 const f=memoryFile(deploymentReady);
 await assert.rejects(inspectVirtualDeploymentObservation(f.text,'0'.repeat(64),{digest:memoryHash}),/pin mismatch/);
 await assert.rejects(inspectVirtualDeploymentObservation(f.text.replace('"bench"','"other"'),f.pin,{digest:memoryHash}),/digest mismatch/);
 const ready=await deploymentInspect(deploymentReady),foreign=await deploymentInspect({...deploymentReady,unit:'other'});
 assert.throws(()=>compareVirtualDeploymentObservations(ready,foreign),/same unit/);
 const later=await deploymentInspect({...deploymentReady,sequence:1});
 assert.throws(()=>compareVirtualDeploymentObservations(later,ready),/regressed/);
 const conflict=await deploymentInspect({...deploymentReady,accepted_counter:2});
 assert.throws(()=>compareVirtualDeploymentObservations(ready,conflict),/Conflicting state/);
});

const domainCounters={rx_bytes:100,tx_bytes:200,rx_packets:10,tx_packets:20,rx_dropped:0,tx_dropped:0,rx_errors:0,tx_errors:0};
const domainDelta={rx_bytes:50,tx_bytes:50,rx_packets:1,tx_packets:1,rx_dropped:0,tx_dropped:0,rx_errors:0,tx_errors:0};
function hostDomainFixture(){
 return {schema:'zarc.host-domain-observations/1',workload_id:'fixture',declared_source_commit:'a'.repeat(40),declared_configuration_sha256:'b'.repeat(64),workload_result:'COMPLETED',workload_error:null,workload_begin_ns:10,workload_end_ns:1000000000,declared_maximum_power_uw:500,
 observations:{network:{scope:'WHOLE_INTERFACE',selection:'lo',status:'OBSERVED',reason:null,before:{begin_ns:0,end_ns:10,ifindex:1,counters:{...domainCounters}},after:{begin_ns:1000000000,end_ns:1000000010,ifindex:1,counters:Object.fromEntries(Object.keys(domainCounters).map(k=>[k,domainCounters[k]+domainDelta[k]]))},delta:{...domainDelta}},
 energy:{scope:'WHOLE_POWER_DOMAIN',selection:'intel-rapl:0',status:'OBSERVED',reason:null,before:{begin_ns:0,end_ns:10,resolved_domain:'/sys/devices/fixture',range_uj:1000,energy_uj:100},after:{begin_ns:1000000000,end_ns:1000000010,resolved_domain:'/sys/devices/fixture',range_uj:1000,energy_uj:200},delta:{energy_delta_uj:100,interval_lower_ns:999999990,interval_upper_ns:1000000010,average_power_lower_uw:99,average_power_upper_uw:101}}},
 measurement_origin:'LINUX_SYSFS',calibration:'NOT VERIFIED',counter_reset_absence:'NOT VERIFIED',process_attribution:'NOT AVAILABLE',acceptance:'NOT RUN'};
}
const inspectDomains=async r=>{const f=memoryFile(r);return inspectHostDomainObservations(f.text,f.pin,{digest:memoryHash});};
test('host domain inspection recomputes interface and power interval values without ECU attribution',async()=>{
 const v=await inspectDomains(hostDomainFixture());
 assert.equal(v.rows[0].values.rx_bytes,50);
 assert.equal(v.rows[1].values.energy_delta_uj,100);
 assert.equal(v.rows[1].values.average_power_lower_uw,99);
 assert.equal(v.rows[1].values.average_power_upper_uw,101);
 assert.equal(v.record.process_attribution,'NOT AVAILABLE');
 assert.equal(v.sourceAuthentication,'NOT VERIFIED');
});
test('host domain inspection rejects resets, unsafe integers, forged power and identity changes',async()=>{
 let r=hostDomainFixture();r.observations.network.after.ifindex=2;
 await assert.rejects(inspectDomains(r),/Network counter identity/);
 r=hostDomainFixture();r.observations.network.after.counters.rx_bytes=Number.MAX_SAFE_INTEGER+1;
 await assert.rejects(inspectDomains(r),/unsafe network counters/);
 r=hostDomainFixture();r.declared_maximum_power_uw=1000;
 await assert.rejects(inspectDomains(r),/rollover ambiguity/);
 r=hostDomainFixture();r.observations.energy.delta.average_power_upper_uw=100;
 await assert.rejects(inspectDomains(r),/power interval mismatch/);
 r=hostDomainFixture();r.observations.energy.after.energy_uj=99;
 await assert.rejects(inspectDomains(r),/Energy identity/);
});
test('unavailable host domains remain unavailable and cannot claim fabricated zero',async()=>{
 const r=hostDomainFixture();r.observations.energy={scope:'WHOLE_POWER_DOMAIN',selection:null,status:'UNAVAILABLE',reason:'not allocated',before:null,after:null,delta:null};r.declared_maximum_power_uw=null;
 const v=await inspectDomains(r);assert.equal(v.rows[1].values,null);
 r.observations.energy.delta={energy_delta_uj:0};await assert.rejects(inspectDomains(r),/Unallocated domain/);
 const f=memoryFile(hostDomainFixture());await assert.rejects(inspectHostDomainObservations(f.text,'0'.repeat(64),{digest:memoryHash}),/pin mismatch/);
});

function hostTimingFixture(){
 const samples=[{index:0,release_ns:0,completion_ns:50,elapsed_ns:50,deadline_missed:false,outcome:'COMPLETED',error_type:null},
  {index:1,release_ns:60,completion_ns:180,elapsed_ns:120,deadline_missed:true,outcome:'COMPLETED',error_type:null},
  {index:2,release_ns:190,completion_ns:200,elapsed_ns:10,deadline_missed:false,outcome:'FAILED',error_type:'RuntimeError'}];
 return {schema:'zarc.host-resource-measurement/1',scope:'CURRENT_HOST_PROCESS',workload_id:'fixture',declared_source_commit:'a'.repeat(40),declared_configuration_sha256:'b'.repeat(64),source_identity_verification:'CALLER_DECLARED',python_version:'3.13.5',machine:'x86_64',system:'Linux',monotonic_clock_resolution_seconds:1e-9,process_clock_resolution_seconds:1e-9,requested_samples:4,recorded_samples:3,completed_samples:2,failed_samples:1,unexecuted_samples:1,candidate_deadline_ns:100,deadline_misses:1,max_elapsed_ns:120,wall_elapsed_ns:210,process_cpu_ns:150,peak_traced_python_bytes:64,process_lifetime_peak_rss_bytes:null,process_storage_delta_bytes:null,samples,host_result:'HOLD',unavailable:{network:'unavailable',power:'unavailable',queue_occupancy:'unavailable',ecu_memory:'unavailable',update_status:'unavailable',physical_timing_uncertainty:'unavailable',process_storage:'unavailable',process_rss:'unavailable'},limitations:['Host scheduling','Python only','All threads','Lifetime RSS'],acceptance:'NOT RUN'};
}
function timingFile(r,raw=canonical(r).replaceAll(':1e-9',':1e-09')){
 const pin=memoryHash(raw);return {text:JSON.stringify({schema:'zarc.host-resource-evidence/1',record_json:raw,record_sha256:pin}),pin};
}
const inspectTiming=async r=>{const f=timingFile(r);return inspectHostWorkloadEvidence(f.text,f.pin,{digest:memoryHash});};
test('portable timing uses exact Python float spelling and reconciles failed and missed samples',async()=>{
 const v=await inspectTiming(hostTimingFixture());
 assert.equal(v.summary.p50_ns,50);assert.equal(v.summary.p95_ns,120);assert.equal(v.summary.p99_ns,120);
 assert.equal(v.record.failed_samples,1);assert.equal(v.record.unexecuted_samples,1);assert.equal(v.record.process_lifetime_peak_rss_bytes,null);
 assert.equal(hostWorkloadPage(v,0,{missesOnly:true}).rows[0].index,1);
 assert.equal(hostWorkloadPage(v,0).total,3);assert.equal(v.sourceAuthentication,'NOT VERIFIED');assert.throws(()=>hostWorkloadPage(v,1),/outside/);
});
test('portable host timing rejects inconsistent deadline flags, chronology, verdict, unsafe values and missing samples',async()=>{
 let r=hostTimingFixture();r.samples[1].deadline_missed=false;await assert.rejects(inspectTiming(r),/sample or deadline/);
 r=hostTimingFixture();r.samples[1].release_ns=49;r.samples[1].elapsed_ns=131;await assert.rejects(inspectTiming(r),/sample or deadline/);
 r=hostTimingFixture();r.host_result='PASS';await assert.rejects(inspectTiming(r),/counts or verdict/);
 r=hostTimingFixture();r.process_cpu_ns=Number.MAX_SAFE_INTEGER+1;await assert.rejects(inspectTiming(r),/unsafe host timing/);
 r=hostTimingFixture();r.samples.pop();await assert.rejects(inspectTiming(r),/unsafe host timing/);
});
test('portable timing rejects tampered text and duplicate fields even with a matching supplied digest',async()=>{
 const r=hostTimingFixture(),f=timingFile(r);
 await assert.rejects(inspectHostWorkloadEvidence(f.text,'0'.repeat(64),{digest:memoryHash}),/pin mismatch/);
 await assert.rejects(inspectHostWorkloadEvidence(f.text.replace('fixture','changed'),f.pin,{digest:memoryHash}),/digest mismatch/);
 const raw=canonical(r).replace('"scope":','"scope":"CURRENT_HOST_PROCESS","scope":'),dup=timingFile(r,raw);
 await assert.rejects(inspectHostWorkloadEvidence(dup.text,dup.pin,{digest:memoryHash}),/canonical unique-field/);
});

test('retained session comparison matches observation identity without inventing time or missing values',()=>{
 const id=identity('runtime-qemu-grant','emulated'),next={...id,sessionId:'op-2'};
 const f={sequence:0,a_epoch:1,b_epoch:1,a_available:true,b_available:false,b_observed_value:0};
 const a=createRuntimeReportView(id,reportFor(id,[f,{...f,sequence:1,b_observed_value:5}]),'1.0.0');
 const b=createRuntimeReportView(next,reportFor(next,[{...f,b_observed_value:1}]),'1.0.0');
 const c=compareRuntimeReportViews(a,b);
 assert.equal(c.counts.VALUES_CHANGED,1);assert.equal(c.counts.SAME_VALUES,1);assert.equal(c.counts.MISSING,2);
 const change=c.rows.find(r=>r.status==='VALUES_CHANGED');assert.equal(change.beforeValues.observed_value,0);assert.equal(change.afterValues.observed_value,1);assert.equal(change.changedFields.join(','),'observed_value');
 assert.equal(c.rows.find(r=>r.status==='MISSING').afterValues,null);assert.equal(c.clockMapping,'UNAVAILABLE');
});
test('retained comparison refuses foreign scope, revisions, provider versions and repeated session',()=>{
 const id=identity('native-service','native-host'),f={sequence:0,controller_epoch:1,guest_epoch:1,session:true,snapshot:true,availability_mask:11,service_available:true,restarts:0,service_expiries:0};
 const a=createRuntimeReportView(id,reportFor(id,[f]),'1.0.0');
 assert.throws(()=>compareRuntimeReportViews(a,a),/distinct sessions/);
 for(const changed of [{projectId:'foreign'},{workspaceId:'foreign'},{sessionGeneration:id.sessionGeneration+1}]){
  const next={...id,...changed,sessionId:'op-2'};
  assert.throws(()=>compareRuntimeReportViews(a,createRuntimeReportView(next,reportFor(next,[f]),'1.0.0')),/same scope/);
 }
 const next={...id,sessionId:'op-2'};
 assert.throws(()=>compareRuntimeReportViews(a,createRuntimeReportView(next,{...reportFor(next,[f]),sourceRevision:'0'.repeat(40)},'1.0.0')),/same scope/);
 assert.throws(()=>compareRuntimeReportViews(a,createRuntimeReportView(next,reportFor(next,[f]),'2.0.0')),/same scope/);
});
test('retained comparison preserves separate source timestamps even when values match',()=>{
 const id=identity('renode-native','emulated'),next={...id,sessionId:'op-2'};
 const f={run:'a',role:'sensor',sequence:0,device_uptime_ms:10,button:false,duty:0,captureSha256:'d'.repeat(64)};
 const a=createRuntimeReportView(id,reportFor(id,[f]),'1.0.0'),b=createRuntimeReportView(next,reportFor(next,[{...f,device_uptime_ms:20}]),'1.0.0');
 const r=compareRuntimeReportViews(a,b).rows[0];assert.equal(r.status,'SAME_VALUES');assert.equal(r.beforeTimeMs,10);assert.equal(r.afterTimeMs,20);
});

function diagFixture({missing=false,loss=0,referenceEpoch='run-1',overlap=false}={}){
 const allocation={trace:['sensor','gateway']};
 const anchors=['sensor','gateway'].map((source,i)=>({source,epoch:'boot',reference_domain:'lab-clock',reference_epoch:i?referenceEpoch:'run-1',local_ms:10,reference_ms:i?(overlap?102:120):100,uncertainty_ms:1,drift_ppm:100,valid_from_ms:0,valid_until_ms:100}));
 const records=allocation.trace.filter(s=>!missing||s!=='gateway').map(source=>({schema:'zarc.diagnostic-identity/1',source,epoch:'boot',monotonic_timestamp_ms:10,quality:'VALID',correlation_id:'trace',build_sha256:'a'.repeat(64),configuration_sha256:'b'.repeat(64),clock_synchronization:'SYNCHRONIZED'}));
 const sources=Object.fromEntries(records.map(x=>[x.source,{sha256:'c'.repeat(64),lost:x.source==='sensor'?loss:0}]));
 const consistency=missing?'UNAVAILABLE':referenceEpoch!=='run-1'?'MISMATCH':'COMMON_DECLARED_REFERENCE',ordered=!missing&&loss===0&&consistency==='COMMON_DECLARED_REFERENCE'&&!overlap;
 return {schema:'zarc.diagnostic-collection-evidence/1',scope:'FINITE_METADATA_ONLY',allocation,clock_anchors:anchors,capture_sources:sources,collection:{allocation_sha256:memoryHash(canonical(allocation)),clock_calibration_sha256:memoryHash(canonical(anchors)),protected_payload_disclosed:false,acceptance:'NOT RUN',clock_evidence:'CALLER_PINNED_CALIBRATION',correlations:[{correlation_id:'trace',records,missing_sources:missing?['gateway']:[],complete:!missing,clock_synchronization:missing?'UNAVAILABLE':'DECLARED_SYNCHRONIZED',distributed_time_order_verified:ordered,loss_by_source:{sensor:loss,gateway:missing?null:0},reference_intervals_ms:{sensor:[99,101],gateway:missing?null:overlap?[101,103]:[119,121]},reference_identity_by_source:{sensor:{domain:'lab-clock',epoch:'run-1'},gateway:missing?null:{domain:'lab-clock',epoch:referenceEpoch}},reference_consistency:consistency,precedence:ordered?[['sensor','gateway']]:[]}]},raw_translation:'NOT VERIFIED',instrument_calibration:'NOT VERIFIED',acceptance:'NOT RUN'};
}
const inspectDiag=async r=>{const f=memoryFile(r);return inspectDiagnosticClockEvidence(f.text,f.pin,{digest:memoryHash});};
test('diagnostic metadata derives conditional precedence from explicit common reference intervals',async()=>{
 const v=await inspectDiag(diagFixture());
 assert.equal(v.groups[0].orderVerified,true);assert.equal(v.groups[0].precedence[0].join(','),'sensor,gateway');
 assert.equal(v.groups[0].rows[0].interval.join(','),'99,101');assert.equal(v.sourceAuthentication,'NOT VERIFIED');assert.equal(v.acceptance,'NOT RUN');
});
test('diagnostic metadata preserves unknown loss, missing observations, overlapping bounds and reference epoch mismatch',async()=>{
 for(const option of [{missing:true},{loss:null},{overlap:true},{referenceEpoch:'other'}]){
  const v=await inspectDiag(diagFixture(option));assert.equal(v.groups[0].orderVerified,false);assert.equal(v.groups[0].precedence.length,0);
 }
 const v=await inspectDiag(diagFixture({missing:true}));assert.equal(v.groups[0].rows[1].record,null);assert.equal(v.groups[0].rows[1].loss,null);
});
test('diagnostic evidence rejects fabricated order, protected fields, unsafe clocks and changed pins',async()=>{
 let r=diagFixture({loss:null});r.collection.correlations[0].distributed_time_order_verified=true;await assert.rejects(inspectDiag(r),/order mismatch/);
 r=diagFixture();r.collection.correlations[0].records[0].payload='forbidden';await assert.rejects(inspectDiag(r),/metadata record/);
 r=diagFixture();r.clock_anchors[0].reference_ms=Number.MAX_SAFE_INTEGER+1;await assert.rejects(inspectDiag(r),/clock anchor/);
 r=diagFixture();r.clock_anchors[0].reference_ms=101;await assert.rejects(inspectDiag(r),/calibration pin mismatch/);
 const f=memoryFile(diagFixture());await assert.rejects(inspectDiagnosticClockEvidence(f.text,'0'.repeat(64),{digest:memoryHash}),/pin mismatch/);
});

function processorFixture(){
 const before={user:10,nice:2,system:3,idle:100,iowait:1,irq:4,softirq:5,steal:6},after={user:12,nice:3,system:5,idle:104,iowait:2,irq:5,softirq:6,steal:7};
 return {schema:'zarc.host-processor-observations/1',scope:'HOST_ONLY',workload_id:'fixture',declared_source_commit:'a'.repeat(40),declared_configuration_sha256:'b'.repeat(64),workload_result:'COMPLETED',workload_error:null,clock:'HOST_MONOTONIC_NS',
 before_window_ns:[0,1],workload_window_ns:[2,102],after_window_ns:[103,104],process_cpu_ns:150,calling_thread_cpu_ns:50,cores:[{core:0,before,after,delta:{ticks:Object.fromEntries(Object.keys(before).map(k=>[k,after[k]-before[k]])),total_ticks:13,active_ticks:7},status:'OBSERVED',reason:null},{core:1,before:null,after:null,delta:null,status:'UNAVAILABLE',reason:'selected core missing at sampling boundary'}],
 thermal_zones:[{zone:0,before:{type:'fixture',temperature_millicelsius:42000},after:{type:'fixture',temperature_millicelsius:43000},status:'OBSERVED',reason:null}],
 core_scope:'WHOLE_HOST_CORE_ACCOUNTING',thermal_scope:'TWO_DRIVER_POINT_SAMPLES',calibration:'NOT VERIFIED',counter_continuity:'NOT VERIFIED',target_attribution:'NOT AVAILABLE',acceptance:'NOT RUN'};
}
const inspectProcessor=async r=>{const f=memoryFile(r);return inspectHostProcessorEvidence(f.text,f.pin,{digest:memoryHash});};
test('host processor inspection preserves exact core ticks, calling-thread scope and thermal point samples',async()=>{
 const v=await inspectProcessor(processorFixture());
 assert.equal(v.cores[0].activeFraction,7/13);assert.equal(v.cores[1].activeFraction,null);
 assert.equal(v.summary.average_process_core_equivalents,1.5);assert.equal(v.summary.calling_thread_cpu_to_wall_ratio,0.5);
 assert.equal(v.thermals[0].beforeMilliC,42000);assert.equal(v.thermals[0].afterMilliC,43000);assert.equal(v.record.target_attribution,'NOT AVAILABLE');
});
test('host processor evidence rejects counter resets, incorrect active totals, changed thermal identity and unsafe clocks',async()=>{
 let r=processorFixture();r.cores[0].after.iowait=0;await assert.rejects(inspectProcessor(r),/counter decreased/);
 r=processorFixture();r.cores[0].delta.active_ticks=8;await assert.rejects(inspectProcessor(r),/activity total mismatch/);
 r=processorFixture();r.thermal_zones[0].after.type='different';await assert.rejects(inspectProcessor(r),/sensor identity/);
 r=processorFixture();r.after_window_ns[0]=100;await assert.rejects(inspectProcessor(r),/Nonmonotonic/);
 r=processorFixture();r.cores[0].before.user=Number.MAX_SAFE_INTEGER+1;await assert.rejects(inspectProcessor(r),/selected core or counters/);
});
test('missing host processor data stays unavailable rather than becoming zero or target measurements',async()=>{
 let r=processorFixture();r.calling_thread_cpu_ns=null;r.thermal_zones[0]={zone:0,before:null,after:null,status:'UNAVAILABLE',reason:'OSError'};
 const v=await inspectProcessor(r);assert.equal(v.summary.calling_thread_cpu_to_wall_ratio,null);assert.equal(v.thermals[0].afterMilliC,null);
 r.target_attribution='ECU';await assert.rejects(inspectProcessor(r),/scope/);
 r=processorFixture();r.cores[1].delta={ticks:{},total_ticks:0,active_ticks:0};await assert.rejects(inspectProcessor(r),/must not supply/);
});
