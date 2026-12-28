// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Read-only projection of already admitted native runtime reports.
   No sampling, clock conversion, transport authority or qualification. */
import {sortedMemberNames} from '../core/canonical-order.mjs';
import {createProvider,validateSustainedHostUsage,validateGrantHostTiming,validateNativeBatchHostUsage,validateReferenceHostFrame,createExecutionIdentity,validateBoundedJson} from '../core/contracts.mjs';

export function describeRuntimeCapabilities(profile,descriptor){
 if(!profile||!descriptor)return 'Provider capabilities UNAVAILABLE';
 const d=createProvider(descriptor);
 if(d.id!==profile.id)throw Error('Provider identity mismatch');
 const offered=d.capabilities.length?d.capabilities.join(', '):'none';
 const refused=d.unsupported.map(x=>x.capability+': UNAVAILABLE — '+x.reason);
 // The bridge protocol is stated as advertised or explicitly not advertised.
 const protocol=d.protocol?' · bridge protocol '+d.protocol.state
  +(d.protocol.version?' '+d.protocol.version:' — '+d.protocol.reason):'';
 return [profile.mode+' · version '+(d.version===null?'none advertised':d.version)+protocol
  +' · '+d.health+' · authorization '+d.authorization.state,
  'Advertised capabilities: '+offered,...refused].join('\n');
}

const unavailable=[
 'ECU / processor CPU utilization (including per-core)',
 'Process and task CPU utilization',
 'ECU memory allocation, consumption, heap and stack',
 'Thread/task scheduling and deadline metrics',
 'ECU execution latency, physical thermal, power and energy',
 'GPU resources'
];
const rowsFor=(name,value)=>[
 name+' user CPU time delta: '+value.user_s+' s',
 name+' system CPU time delta: '+value.system_s+' s',
 name+' lifetime peak RSS: '+value.peak_rss_kib+' KiB (not aggregate or current memory)',
 name+' major page fault delta: '+value.major_faults,
 name+' minor page fault delta: '+value.minor_faults
];
export function runtimeResourceEvidence(profile,report){
 const lines=unavailable.map(x=>x+': UNAVAILABLE');
 if(!report)return ['No completed admitted resource report. Values are not inferred from configuration or provisional progress.',
  ...lines,'Host CPU time / peak RSS / page faults: UNAVAILABLE','Host monotonic grant timing: UNAVAILABLE'].join('\n');
 if(!profile||report.version!==1||report.profile!==profile.id||report.mode!==profile.mode||report.acceptance!=='NOT RUN')
  throw Error('Runtime resource report identity mismatch');
 if(Object.hasOwn(report,'hostBatchUsage')){
  if(!['native-service','native-core-scenario'].includes(report.profile))throw Error('Host batch resource counters on wrong profile');
  const h=validateNativeBatchHostUsage(report.hostBatchUsage);
  const average=(h.user_us/h.elapsed_ns+h.system_us/h.elapsed_ns)*1000;
  return ['Completed historical native batch report; not live measurements or product acceptance.',
   'Source revision: '+report.sourceRevision,'Provider artifact SHA-256: '+report.providerSha256,
   'Host scope: '+h.scope,'Host monotonic invocation window (launch, drain, cleanup): '+h.elapsed_ns+' ns',
   'Reaped child user CPU time: '+h.user_us+' µs','Reaped child system CPU time: '+h.system_us+' µs',
   'Average host CPU core equivalents across invocation window: '+average.toFixed(6)+' (not per-core utilization)',
   'Minor page faults: '+h.minor_faults,'Major page faults: '+h.major_faults,
   'Voluntary context switches: '+h.voluntary_switches,'Involuntary context switches: '+h.involuntary_switches,
   'Invocation-specific RSS: UNAVAILABLE','Per-thread scheduling timeline: UNAVAILABLE',...lines,
   'No target CPU time or physical clock mapping asserted.'].join('\n');
 }
 if(report.profile!=='p01-sustained')return ['No resource-counter projection for this profile.',...lines,
  'Host CPU time / peak RSS / page faults: UNAVAILABLE','Host monotonic grant timing: UNAVAILABLE'].join('\n');
 const r=report.recording;
 if(!r||!Number.isSafeInteger(r.requested_grants)||r.requested_grants<1||r.requested_grants>3600||r.observed_grants!==r.requested_grants)
  throw Error('Invalid completed sustained report');
 const result=['Completed historical report; not live measurements or product acceptance.',
  'Source revision: '+report.sourceRevision,'Provider artifact SHA-256: '+report.providerSha256,
  'Recording SHA-256: '+r.recording_sha256,...lines];
 if(Object.hasOwn(r,'host_usage')){
  const h=validateSustainedHostUsage(r.host_usage);
  result.push('Host-only resource scope: '+h.scope,...rowsFor('Supervisor',h.supervisor),...rowsFor('Reaped children',h.reaped_children));
 }else result.push('Host CPU time / peak RSS / page faults: UNAVAILABLE');
 if(Object.hasOwn(r,'grant_host_timing')){
  const t=validateGrantHostTiming(r.grant_host_timing,r.requested_grants,r.one_hour_wall_clock_window);
  result.push('Host monotonic grant timing: '+t.scope,'Elapsed host time: '+t.elapsed_ns+' ns',
   'Maximum host grant interval: '+t.max_grant_interval_ns+' ns','Timing SHA-256: '+t.sha256,
   'No clock mapping or physical execution timing asserted.');
 }else result.push('Host monotonic grant timing: UNAVAILABLE');
 return result.join('\n');
}

// Presentation only: input must already have been admitted by runtime-client.
// Do not use this as a file-import authentication boundary.
const viewNeed=(ok,message)=>{if(!ok)throw Error(message);};
const viewUInt=v=>Number.isSafeInteger(v)&&v>=0;
const viewScalar=v=>typeof v==='boolean'||typeof v==='string'||Number.isSafeInteger(v);
const viewText=v=>typeof v==='string'&&v.length>0&&v.length<=200;
const viewModes={'native-service':'native-host','native-core-scenario':'native-host','host-guest-pair':'native-host',
 'runtime-qemu-grant':'emulated','runtime-lockstep':'emulated','qemu-zephyr-native':'emulated','qemu-vectors':'emulated',
 'renode-native':'emulated','renode-capture':'recorded','p01-native':'emulated','p01-sustained':'emulated',
 'native-core':'native-host','host-guests':'native-host','host-vehicle':'native-host','host-socket':'native-host'};
export function createRuntimeReportView(identity,report,providerVersion){
 const id=createExecutionIdentity(identity);
 viewNeed(Object.hasOwn(viewModes,id.providerId)&&viewModes[id.providerId]===id.mode&&report?.profile===id.providerId&&report.mode===id.mode&&
  report.version===1&&report.acceptance==='NOT RUN'&&/^[a-f0-9]{40}$/.test(report.sourceRevision)&&/^[a-f0-9]{40}$/.test(report.studioRevision)&&/^[a-f0-9]{64}$/.test(report.providerSha256)&&
  typeof providerVersion==='string'&&/^\d+\.\d+\.\d+$/.test(providerVersion)&&viewText(report.origin),'Runtime report identity mismatch');
 validateBoundedJson(report);
 const profile=id.providerId,rows=[],frames=report.frames;
 viewNeed(frames===null?viewText(report.omissionReason):Array.isArray(frames)&&frames.length>=1&&frames.length<=32&&report.omissionReason===null,'Invalid runtime report frame inventory');
 const emit=(ordinal,component,kind,values,clock=null,time=null)=>{
  viewNeed(viewUInt(ordinal)&&viewText(component)&&viewText(kind)&&(clock===null?time===null:viewText(clock)&&viewUInt(time))&&
   Object.values(values).every(v=>viewScalar(v)||Array.isArray(v)&&v.length<=8&&v.every(viewScalar)),'Invalid runtime observation row');
  rows.push({ordinal,component,kind,clock,timeMs:time,quality:'RETAINED_HOST_ADMITTED',values});
 };
 const pick=(f,keys)=>Object.fromEntries(keys.map(k=>[k,f[k]]));
 for(const [i,f] of (frames??[]).entries()){
  viewNeed(f&&typeof f==='object'&&!Array.isArray(f),'Invalid runtime report frame');
  if(profile==='native-service'){
   const fields=['controller_epoch','guest_epoch','session','snapshot','availability_mask','service_available','restarts','service_expiries'];
   viewNeed(f.sequence===i&&['session','snapshot','service_available'].every(k=>typeof f[k]==='boolean')&&fields.filter(k=>!['session','snapshot','service_available'].includes(k)).every(k=>viewUInt(f[k])),'Invalid service observation');
   emit(i,'native-service','service lifecycle snapshot',pick(f,fields));
  }else if(['host-guest-pair','runtime-qemu-grant'].includes(profile)){
   viewNeed(f.sequence===i&&viewUInt(f.a_epoch)&&viewUInt(f.b_epoch)&&typeof f.a_available==='boolean'&&typeof f.b_available==='boolean'&&Number.isSafeInteger(f.b_observed_value),'Invalid guest observation');
   emit(i,'guest-a','guest lifecycle',{epoch:f.a_epoch,available:f.a_available});
   emit(i,'guest-b','guest lifecycle / observed value',{epoch:f.b_epoch,available:f.b_available,observed_value:f.b_observed_value});
  }else if(profile==='native-core-scenario'){
   const event=['composed','started','request-admitted','request-repeated','queue-delivery','faulted','stopped'][i];
   viewNeed(event&&f.event===event,'Invalid core lifecycle order');
   if(event==='queue-delivery')emit(i,'native-core.queue',event,pick(f,['code','sequence','epoch']),'native-core.logical-event',f.timestamp_ms);
   else emit(i,'native-core',event,pick(f,['composed','started','faulted','stopped'].includes(event)?['ready','services']:event==='request-admitted'?['value','result','request_id','repeat']:['repeat','result']));
  }else if(['host-vehicle','host-socket'].includes(profile)){
   validateReferenceHostFrame(f,i,profile==='host-socket');
   emit(i,'reference vehicle fixture','host-executed logical fixture outputs (not physical units)',pick(f,['fixtureFaults','fixtureTemperature','fixtureGatewayHealth','fixtureSpeed','fixtureSoc']),'reference.graph.logical-step',f.logical_ms);
   if(profile==='host-socket')for(const [network,count] of Object.entries(f.localHopCounts))
    emit(i,network,'local socketpair hop deliveries per graph step (not wire traffic)',{hopDeliveries:count},'reference.graph.logical-step',f.logical_ms);
  }else if(profile==='p01-native'){
   viewNeed(f.sequence===i+1&&f.logical_ms===(i+1)*1000&&f.clockBasis==='application-logical-grant'&&f.hpc_grant_observed===true,'Invalid P01 report grant');
   for(const role of ['front','rear','body','power','hpc']){
    const fields=role==='front'||role==='rear'?['adc','demand','output','seq']:role==='body'||role==='power'?['demand','epoch','tx_seq','matched_zone_rx_seq']:['front_seq','rear_seq','bits'];
    const values=Object.fromEntries(fields.map(k=>[k,f[role+'_'+k]]));
    viewNeed(Object.values(values).every(viewUInt),'Invalid P01 observed value');
    emit(i,role,role==='body'||role==='power'?'matched application endpoint':'application grant',values,'p01.application-grant',f.logical_ms);
   }
  }else if(['renode-native','renode-capture'].includes(profile)){
   viewNeed((profile==='renode-native'?['a','b'].includes(f.run):f.run==='recorded')&&['sensor','gateway','body','observer'].includes(f.role)&&viewUInt(f.sequence)&&f.sequence<3&&
    viewUInt(f.device_uptime_ms)&&f.device_uptime_ms<=0xffffffff&&typeof f.button==='boolean'&&viewUInt(f.duty)&&f.duty<=100&&/^[a-f0-9]{64}$/.test(f.captureSha256),'Invalid Renode observation');
   emit(i,f.run+'/'+f.role,'firmware command observation',pick(f,['sequence','button','duty','captureSha256']),'renode.'+f.run+'.'+f.role+'.uptime',f.device_uptime_ms);
  }else if(profile==='qemu-zephyr-native'){
   viewNeed(['qemu_cortex_m3','qemu_riscv32'].includes(f.board)&&['baseline','revised'].includes(f.variant)&&viewUInt(f.sequence)&&f.sequence<3&&typeof f.button==='boolean'&&viewUInt(f.duty)&&f.duty<=100,'Invalid QEMU firmware observation');
   emit(i,f.board+'/'+f.variant,'firmware command observation',pick(f,['sequence','button','duty']));
  }else if(profile==='runtime-lockstep'){
   if(f.kind==='clock-fixture-summary'){
    viewNeed(f.clockBasis==='logical-grants','Invalid logical clock summary');
    emit(i,'clock fixture','logical grant summary',pick(f,['clockBasis','grants','last_ns']));
   }else if(f.kind==='combined-fixture-summary'){
    viewNeed(f.clockBasis==='separate-logical-grants','Invalid separate logical grant summary');
    emit(i,'combined fixture','separate logical grant summary',pick(f,['clockBasis','captured_ns','request_ns','relay_ns','response_ns']));
   }else{
    viewNeed(f.kind==='native-application-result'&&['qemu_cortex_m3','qemu_riscv32'].includes(f.board)&&f.test==='zarc.runtime.native_application','Invalid application result');
    emit(i,f.board,'native application test identity',{test:f.test});
   }
  }else if(profile==='qemu-vectors'){
   viewNeed(['arm-m3','arm-m4','riscv32'].includes(f.target)&&viewUInt(f.vectorsChecked)&&f.result==='PASS'&&/^[a-f0-9]{64}$/.test(f.elfSha256)&&/^[a-f0-9]{64}$/.test(f.emulatorSha256),'Invalid vector summary');
   emit(i,f.target,'vector fixture result',pick(f,['vectorsChecked','result','elfSha256','emulatorSha256']));
  }else throw Error('Unsupported runtime frame projection');
 }
 viewNeed(rows.length<=160,'Runtime observation row limit');
 return {schema:'zarc-studio.runtime-report-view/1',identity:id,providerVersion,report:JSON.parse(JSON.stringify(report)),
  clockMapping:'UNAVAILABLE',interpretation:'Retained host-admitted report; ordinal is not time; no cross-domain synchronization, live freshness or product acceptance inferred.',
  rows,omissionReason:report.omissionReason,acceptance:'NOT RUN'};
}
export function filterRuntimeReportRows(view,{component='',query=''}={}){
 viewNeed(view?.schema==='zarc-studio.runtime-report-view/1'&&Array.isArray(view.rows)&&view.rows.length<=160&&typeof component==='string'&&component.length<=200&&typeof query==='string'&&query.length<=200,'Invalid runtime report filter');
 const term=query.toLowerCase().trim();
 return view.rows.filter(r=>(!component||r.component===component)&&(!term||[r.kind,r.component,JSON.stringify(r.values)].some(v=>v.toLowerCase().includes(term))));
}

// Offline ZARC runtime-memory-summary/1 inspection. Integrity of the supplied
// record and an operator pin is checked; this is not authenticated runtime
// acquisition, verification of the sampling plan, or physical qualification.
export const MAX_RUNTIME_MEMORY_BYTES=262144;
const memoryFields=(value,keys)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const memoryDigest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const memoryName=v=>typeof v==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(v);
const memoryUint=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const memoryRequire=(ok,msg)=>{if(!ok)throw Error(msg);};
function canonicalMemory(value){
 if(Array.isArray(value))return '['+value.map(canonicalMemory).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+sortedMemberNames(value).map(k=>JSON.stringify(k)+':'+canonicalMemory(value[k])).join(',')+'}';
 return JSON.stringify(value);
}
async function memorySha256(text){
 const bytes=await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function inspectRuntimeMemorySummary(text,expectedRecordSha256,{digest=memorySha256}={}){
 memoryRequire(typeof text==='string'&&text.length<=MAX_RUNTIME_MEMORY_BYTES&&memoryDigest(expectedRecordSha256),'Bounded memory summary and independent record SHA-256 pin required');
 const envelope=JSON.parse(text);
 memoryRequire(memoryFields(envelope,['record','record_sha256'])&&envelope.record_sha256===expectedRecordSha256,'Runtime memory record pin mismatch');
 const r=envelope.record;
 const fields=['schema','source_commit','image_sha256','allocation_sha256','workload_sha256','clock_id','plan_sha256','observations_sha256','rows','result','scope','acceptance','limitations'];
 memoryRequire(memoryFields(r,fields)&&r.schema==='zarc.runtime-memory-summary/1'&&r.scope==='SUPPLIED_SAMPLES_ONLY'&&r.acceptance==='NOT RUN'&&
  typeof r.source_commit==='string'&&/^[a-f0-9]{40}$/.test(r.source_commit)&&memoryName(r.clock_id)&&
  ['image_sha256','allocation_sha256','workload_sha256','plan_sha256','observations_sha256'].every(k=>memoryDigest(r[k]))&&
  Array.isArray(r.rows)&&r.rows.length>=1&&r.rows.length<=256&&Array.isArray(r.limitations)&&r.limitations.length===3&&
  r.limitations.every(v=>typeof v==='string'&&/^[ -~]{1,256}$/.test(v)),'Invalid runtime memory summary identity or inventory');
 const rowFields=['region_id','kind','allocated_bytes','observed_peak_bytes','sample_count','first_sample_ms','last_sample_ms','max_sample_gap_ms','sampling_window_complete','result'];
 let previous='',samples=0,over=false,incomplete=false;
 for(const row of r.rows){
  memoryRequire(memoryFields(row,rowFields)&&memoryName(row.region_id)&&row.region_id>previous&&['stack','pool'].includes(row.kind)&&
   memoryUint(row.allocated_bytes,2**32)&&row.allocated_bytes>0&&memoryUint(row.sample_count,100000)&&typeof row.sampling_window_complete==='boolean','Invalid memory region inventory');
  previous=row.region_id;samples+=row.sample_count;
  memoryRequire(samples<=100000,'Memory sample population exceeds producer limit');
  const count=row.sample_count,first=row.first_sample_ms,last=row.last_sample_ms,gap=row.max_sample_gap_ms,peak=row.observed_peak_bytes;
  if(count===0)memoryRequire(peak===null&&first===null&&last===null&&gap===null&&!row.sampling_window_complete,'Invalid missing memory observation');
  else{
   memoryRequire(memoryUint(peak,2**32)&&memoryUint(first)&&memoryUint(last)&&last>=first,'Invalid sampled memory observation');
   if(count===1)memoryRequire(first===last&&gap===null&&!row.sampling_window_complete,'Invalid single memory sample');
   else memoryRequire(last-first>=count-1&&memoryUint(gap)&&gap>=Math.ceil((last-first)/(count-1))&&gap<=last-first,'Invalid sampled memory timing');
  }
  const result=peak!==null&&peak>row.allocated_bytes?'OBSERVED_OVER_BUDGET':!row.sampling_window_complete?'INCOMPLETE':'OBSERVED_WITHIN_BUDGET';
  memoryRequire(row.result===result,'Inconsistent memory region result');
  over||=result==='OBSERVED_OVER_BUDGET';incomplete||=result==='INCOMPLETE';
 }
 memoryRequire(r.result===(over?'OBSERVED_OVER_BUDGET':incomplete?'INCOMPLETE':'OBSERVED_WITHIN_BUDGET'),'Inconsistent memory summary result');
 memoryRequire(await digest(canonicalMemory(r))===expectedRecordSha256,'Runtime memory summary digest mismatch');
 return {schema:'zarc-studio.runtime-memory-inspection/1',recordSha256:expectedRecordSha256,sourceAuthentication:'NOT VERIFIED',association:'OFFLINE_SUPPLIED_EVIDENCE',
  interpretation:'Supplied sampled stack/pool maxima only; sampling plan, collector authority and source identity not independently verified. Not live ECU memory or continuous high-water bounds.',
  record:r,acceptance:'NOT RUN'};
}

// Replay over report ordinals only. A source clock is used for a plot only
// within the exact component/field/domain series; never join clock domains.
export function runtimeReportSeries(view){
 viewNeed(view?.schema==='zarc-studio.runtime-report-view/1'&&Array.isArray(view.rows)&&view.rows.length<=160,'Invalid report series source');
 const series=new Map();
 for(const row of view.rows){
  viewNeed(viewUInt(row.ordinal)&&viewText(row.component)&&row.quality==='RETAINED_HOST_ADMITTED'&&
   (row.clock===null?row.timeMs===null:viewText(row.clock)&&viewUInt(row.timeMs))&&row.values&&typeof row.values==='object','Invalid report series row');
  for(const [field,value] of Object.entries(row.values)){
   if(typeof value!=='boolean'&&!Number.isSafeInteger(value))continue;
   const key=JSON.stringify([row.component,row.clock,field,typeof value]);
   if(!series.has(key))series.set(key,{key,component:row.component,field,clock:row.clock,type:typeof value,points:[]});
   const s=series.get(key),previous=s.points.at(-1);
   viewNeed(!previous||row.ordinal>previous.ordinal&&(row.clock===null||row.timeMs>=previous.timeMs),'Nonmonotonic report series');
   s.points.push({ordinal:row.ordinal,timeMs:row.timeMs,value});
  }
 }
 return [...series.values()];
}
export function runtimeReportReplay(view,position){
 viewNeed(view?.schema==='zarc-studio.runtime-report-view/1'&&Array.isArray(view.rows)&&view.rows.length<=160,'Invalid report replay source');
 const length=view.report.frames?.length??0;
 viewNeed(viewUInt(length)&&length<=32&&viewUInt(position)&&position<=length,'Replay position outside report');
 return {...view,rows:view.rows.filter(row=>row.ordinal<position),position,length};
}
// Produce chart coordinates for discrete observations only, no interpolation,
// hold-last-value, or time mapping. Boolean signals use the explicit 0/1 axis.
export function runtimeSeriesPlot(series,position){
 viewNeed(series&&Array.isArray(series.points)&&series.points.length<=32&&viewUInt(position)&&position<=32,'Invalid plot request');
 const points=series.points.filter(p=>p.ordinal<position);
 if(!points.length)return {points:[],xLabel:series.clock??'Report ordinal (not time)',min:null,max:null};
 const values=points.map(p=>Number(p.value)),min=series.type==='boolean'?0:Math.min(...values),max=series.type==='boolean'?1:Math.max(...values);
 const x=points.map(p=>series.clock===null?p.ordinal:p.timeMs),lo=Math.min(...x),hi=Math.max(...x);
 return {xLabel:series.clock===null?'Report ordinal (not time)':series.clock+' (ms)',min,max,points:points.map((p,i)=>({...p,x:lo===hi?160:20+280*(x[i]-lo)/(hi-lo),y:min===max?60:110-100*(values[i]-min)/(max-min)}))};
}

// Provisional views retain the host-admitted application-grant prefix only.
// They have no sealed provider/campaign digest, clock map, or export authority.
export function createProvisionalP01Series(identity,live,previous=null){
 const id=createExecutionIdentity(identity);
 const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
 const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 viewNeed(id.mode==='emulated'&&id.providerId==='p01-native'&&exact(live,['version','quality','projectInputSha256','requestedGrants','frames','acceptance'])&&
  live.version===1&&live.quality==='PROVISIONAL_NATIVE_CAPTURE'&&live.acceptance==='NOT RUN'&&digest(live.projectInputSha256)&&
  (!id.projectId.startsWith('p01-')||id.projectId==='p01-'+live.projectInputSha256)&&integer(live.requestedGrants,1,32)&&
  Array.isArray(live.frames)&&live.frames.length>=1&&live.frames.length<=live.requestedGrants,'Invalid provisional P01 series identity');
 const spec=[];
 for(const role of ['front','rear'])for(const [field,min,max] of [['adc',0,65535],['demand',0,1],['output',0,1],['seq',1,0xffffffff]])spec.push({component:role,field,min,max});
 for(const role of ['body','power'])for(const field of ['demand','epoch','tx_seq','matched_zone_rx_seq'])spec.push({component:role,field,min:field==='demand'?0:1,max:field==='demand'?1:0xffffffff});
 for(const field of ['front_seq','rear_seq','bits'])spec.push({component:'hpc',field,min:field==='bits'?0:1,max:field==='bits'?3:0xffffffff});
 const keys=['sequence','logical_ms','clockBasis','projectInputSha256','front_model_input_uv','rear_model_input_uv','hpc_grant_observed',...spec.map(s=>s.component+'_'+s.field)];
 const last={front:0,rear:0};
 for(const [i,f] of live.frames.entries()){
  viewNeed(exact(f,keys)&&f.sequence===i+1&&f.logical_ms===(i+1)*1000&&f.clockBasis==='application-logical-grant'&&f.projectInputSha256===live.projectInputSha256&&
   f.hpc_grant_observed===true&&integer(f.front_model_input_uv,0,3300000)&&integer(f.rear_model_input_uv,0,3300000)&&
   spec.every(s=>integer(f[s.component+'_'+s.field],s.min,s.max)),'Invalid provisional P01 frame');
  for(const [zone,edge] of [['front','body'],['rear','power']]){
   viewNeed(f[zone+'_seq']>last[zone]&&f[zone+'_seq']===f[edge+'_matched_zone_rx_seq']&&f[zone+'_demand']===f[edge+'_demand']&&f['hpc_'+zone+'_seq']===f[zone+'_seq'],'Provisional P01 endpoint mismatch');
   last[zone]=f[zone+'_seq'];
  }
  viewNeed(f.hpc_bits===(f.front_output|(f.rear_output<<1)),'Provisional P01 HPC mismatch');
 }
 if(previous)viewNeed(previous.schema==='zarc-studio.provisional-p01-series/1'&&Object.keys(id).every(k=>id[k]===previous.identity[k])&&
   previous.projectInputSha256===live.projectInputSha256&&previous.requestedGrants===live.requestedGrants&&
   previous.frames.length<=live.frames.length&&previous.frames.every((f,i)=>keys.every(k=>f[k]===live.frames[i][k])),'Provisional P01 prefix or session changed');
 const frames=live.frames.map(f=>({...f}));
 const series=spec.map(s=>({key:s.component+'/'+s.field,component:s.component,field:s.field,clock:'p01.application-grant',type:'number',
  points:frames.map((f,i)=>({ordinal:i,timeMs:f.logical_ms,value:f[s.component+'_'+s.field]}))}));
 return {schema:'zarc-studio.provisional-p01-series/1',identity:id,projectInputSha256:live.projectInputSha256,
  requestedGrants:live.requestedGrants,frames,series,advanced:!previous||frames.length>previous.frames.length,
  quality:'PROVISIONAL_NATIVE_CAPTURE',clockMapping:'UNAVAILABLE',acceptance:'NOT RUN'};
}

// Existing virtual store snapshots are supplied, not live/authenticated.
export const MAX_DEPLOYMENT_OBSERVATION_BYTES=8192;
export async function inspectVirtualDeploymentObservation(text,expectedRecordSha256,{digest=memorySha256}={}){
 memoryRequire(typeof text==='string'&&text.length<=MAX_DEPLOYMENT_OBSERVATION_BYTES&&memoryDigest(expectedRecordSha256),'Bounded deployment observation and independent SHA-256 pin required');
 const envelope=JSON.parse(text);
 memoryRequire(memoryFields(envelope,['record','record_sha256'])&&envelope.record_sha256===expectedRecordSha256,'Deployment observation pin mismatch');
 const r=envelope.record;
 const keys=['schema','scope','unit','configuration_sha256','declared_source_commit','source_identity_verification','sequence','phase','accepted_digest','accepted_counter','pending_digest','pending_counter','selected_digest','artifact_integrity','observed_runtime_digest','native_execution','physical_activation_authority','acceptance'];
 memoryRequire(memoryFields(r,keys)&&r.schema==='zarc.virtual-deployment-observation/1'&&r.scope==='LOCAL_VIRTUAL_ARTIFACT_STORE'&&
  memoryName(r.unit)&&memoryDigest(r.configuration_sha256)&&typeof r.declared_source_commit==='string'&&/^[a-f0-9]{40}$/.test(r.declared_source_commit)&&
  r.source_identity_verification==='CALLER_DECLARED'&&memoryUint(r.sequence,2**31-1)&&
  ['READY','STAGED','HEALTH_PENDING','RECOVERY_BLOCKED'].includes(r.phase)&&memoryDigest(r.accepted_digest)&&memoryUint(r.accepted_counter,2**31-1)&&
  r.artifact_integrity==='PASS'&&r.observed_runtime_digest===null&&r.native_execution==='NOT RUN'&&r.physical_activation_authority===false&&r.acceptance==='NOT RUN',
  'Invalid deployment observation identity or authority');
 if(r.phase==='READY'){
  memoryRequire(r.pending_digest===null&&r.pending_counter===null&&r.selected_digest===r.accepted_digest,'Inconsistent ready deployment');
 }else{
  memoryRequire(memoryDigest(r.pending_digest)&&r.pending_digest!==r.accepted_digest&&memoryUint(r.pending_counter,2**31-1)&&r.pending_counter>r.accepted_counter,'Invalid pending deployment identity');
  memoryRequire(r.selected_digest===(r.phase==='RECOVERY_BLOCKED'?null:r.phase==='HEALTH_PENDING'?r.pending_digest:r.accepted_digest),'Inconsistent selected deployment');
 }
 memoryRequire(await digest(canonicalMemory(r))===expectedRecordSha256,'Deployment observation digest mismatch');
 return {schema:'zarc-studio.virtual-deployment-inspection/1',recordSha256:expectedRecordSha256,sourceAuthentication:'NOT VERIFIED',association:'OFFLINE_SUPPLIED_EVIDENCE',
  interpretation:'Supplied local virtual artifact store snapshot; reported artifact integrity is not independently rerun. Selection is not observed runtime execution or deployment authority. No live association or physical acceptance.',
  record:r,acceptance:'NOT RUN'};
}
export function compareVirtualDeploymentObservations(before,after){
 const valid=v=>v?.schema==='zarc-studio.virtual-deployment-inspection/1'&&memoryDigest(v.recordSha256)&&v.association==='OFFLINE_SUPPLIED_EVIDENCE';
 memoryRequire(valid(before)&&valid(after),'Two inspected deployment snapshots required');
 const a=before.record,b=after.record;
 memoryRequire(a.unit===b.unit&&a.configuration_sha256===b.configuration_sha256,'Deployment comparison requires same unit and configuration');
 memoryRequire(b.sequence>=a.sequence,'Deployment snapshot sequence regressed');
 memoryRequire(b.sequence!==a.sequence||['phase','accepted_digest','accepted_counter','pending_digest','pending_counter','selected_digest'].every(k=>a[k]===b[k]),'Conflicting state at same deployment sequence');
 return {scope:'SUPPLIED_SNAPSHOT_COMPARISON_ONLY',sequenceDelta:b.sequence-a.sequence,
  changes:['phase','accepted_digest','accepted_counter','pending_digest','pending_counter','selected_digest','declared_source_commit'].filter(k=>a[k]!==b[k]).map(k=>({field:k,before:a[k],after:b[k]})),
  continuity:'NOT VERIFIED',acceptance:'NOT RUN'};
}

// Offline inspection of the existing ZARC Linux sysfs producer. Reject
// counters outside the exact JS integer range instead of rounding them.
export const MAX_HOST_DOMAIN_OBSERVATION_BYTES=32768;
const hostNetworkFields=['rx_bytes','tx_bytes','rx_packets','tx_packets','rx_dropped','tx_dropped','rx_errors','tx_errors'];
const hostText=(v,max=256)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const hostInterface=v=>typeof v==='string'&&/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,14}$/.test(v);
const hostPowerDomain=v=>typeof v==='string'&&v.length<=64&&/^[A-Za-z0-9_-]+(?::[0-9]+){1,3}$/.test(v);
const hostUInt=v=>Number.isSafeInteger(v)&&v>=0;
function hostDomainSnapshot(s,kind){
 if(s===null)return;
 const network=kind==='network';
 memoryRequire(memoryFields(s,network?['begin_ns','end_ns','ifindex','counters']:['begin_ns','end_ns','resolved_domain','range_uj','energy_uj'])&&
  hostUInt(s.begin_ns)&&hostUInt(s.end_ns)&&s.end_ns>=s.begin_ns,'Invalid or unsafe host counter snapshot');
 if(network)memoryRequire(hostUInt(s.ifindex)&&s.ifindex>0&&memoryFields(s.counters,hostNetworkFields)&&hostNetworkFields.every(k=>hostUInt(s.counters[k])),'Invalid or unsafe network counters');
 else memoryRequire(hostText(s.resolved_domain,1024)&&s.resolved_domain.startsWith('/')&&hostUInt(s.range_uj)&&s.range_uj>0&&hostUInt(s.energy_uj)&&s.energy_uj<s.range_uj,'Invalid or unsafe energy counters');
}
export async function inspectHostDomainObservations(text,expectedRecordSha256,{digest=memorySha256}={}){
 memoryRequire(typeof text==='string'&&text.length<=MAX_HOST_DOMAIN_OBSERVATION_BYTES&&memoryDigest(expectedRecordSha256),'Bounded host domain evidence and independent SHA-256 pin required');
 const envelope=JSON.parse(text),r=envelope?.record;
 memoryRequire(memoryFields(envelope,['record','record_sha256'])&&envelope.record_sha256===expectedRecordSha256,'Host domain observation pin mismatch');
 const keys=['schema','workload_id','declared_source_commit','declared_configuration_sha256','workload_result','workload_error','workload_begin_ns','workload_end_ns','declared_maximum_power_uw','observations','measurement_origin','calibration','counter_reset_absence','process_attribution','acceptance'];
 memoryRequire(memoryFields(r,keys)&&r.schema==='zarc.host-domain-observations/1'&&typeof r.workload_id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(r.workload_id)&&
  typeof r.declared_source_commit==='string'&&/^[a-f0-9]{40}$/.test(r.declared_source_commit)&&memoryDigest(r.declared_configuration_sha256)&&
  ['COMPLETED','FAILED'].includes(r.workload_result)&&(r.workload_result==='COMPLETED'?r.workload_error===null:hostText(r.workload_error,128))&&
  hostUInt(r.workload_begin_ns)&&hostUInt(r.workload_end_ns)&&r.workload_end_ns>=r.workload_begin_ns&&
  ['LINUX_SYSFS','UNAVAILABLE'].includes(r.measurement_origin)&&r.calibration==='NOT VERIFIED'&&r.counter_reset_absence==='NOT VERIFIED'&&
  r.process_attribution==='NOT AVAILABLE'&&r.acceptance==='NOT RUN'&&memoryFields(r.observations,['network','energy']),'Invalid or unsafe host domain observation');
 const rows=[];
 for(const kind of ['network','energy']){
  const o=r.observations[kind],network=kind==='network',scope=network?'WHOLE_INTERFACE':'WHOLE_POWER_DOMAIN';
  memoryRequire(memoryFields(o,['scope','selection','status','reason','before','after','delta'])&&o.scope===scope&&
   (o.selection===null||(network?hostInterface(o.selection):hostPowerDomain(o.selection)))&&['OBSERVED','UNAVAILABLE'].includes(o.status),'Invalid host domain selection or status');
  if(!network)memoryRequire(o.selection===null?r.declared_maximum_power_uw===null:hostUInt(r.declared_maximum_power_uw)&&r.declared_maximum_power_uw>0,'Invalid declared power bound');
  hostDomainSnapshot(o.before,kind);hostDomainSnapshot(o.after,kind);
  if(o.selection===null)memoryRequire(o.status==='UNAVAILABLE'&&o.reason==='not allocated'&&o.before===null&&o.after===null&&o.delta===null,'Unallocated domain cannot supply counters');
  if(o.status==='UNAVAILABLE'){
   memoryRequire(hostText(o.reason)&&o.delta===null,'Unavailable host domain must not supply a delta');
   rows.push({kind,scope,selection:o.selection,status:o.status,reason:o.reason,values:null});
   continue;
  }
  const a=o.before,b=o.after;
  memoryRequire(o.selection!==null&&o.reason===null&&a!==null&&b!==null&&r.measurement_origin==='LINUX_SYSFS'&&
   a.end_ns<=r.workload_begin_ns&&r.workload_end_ns<=b.begin_ns,'Host counter window does not enclose workload');
  if(network){
   memoryRequire(a.ifindex===b.ifindex&&memoryFields(o.delta,hostNetworkFields)&&hostNetworkFields.every(k=>hostUInt(o.delta[k])&&b.counters[k]>=a.counters[k]&&o.delta[k]===b.counters[k]-a.counters[k]),'Network counter identity, reset or delta mismatch');
  }else{
   const keys=['energy_delta_uj','interval_lower_ns','interval_upper_ns','average_power_lower_uw','average_power_upper_uw'];
   memoryRequire(memoryFields(o.delta,keys)&&keys.every(k=>hostUInt(o.delta[k]))&&a.resolved_domain===b.resolved_domain&&a.range_uj===b.range_uj&&b.energy_uj>=a.energy_uj,'Energy identity, reset or unsafe delta');
   const outer=BigInt(b.end_ns)-BigInt(a.begin_ns),inner=BigInt(b.begin_ns)-BigInt(a.end_ns),delta=BigInt(b.energy_uj)-BigInt(a.energy_uj),bound=BigInt(r.declared_maximum_power_uw),scale=1000000000n;
   memoryRequire(inner>0n&&outer>=inner&&bound*outer<BigInt(a.range_uj)*scale&&delta*scale<=bound*outer,'Energy rollover ambiguity or invalid power bound');
   const expected=[delta,inner,outer,delta*scale/outer,(delta*scale+inner-1n)/inner];
   memoryRequire(keys.every((k,i)=>BigInt(o.delta[k])===expected[i]),'Energy delta or power interval mismatch');
  }
  rows.push({kind,scope,selection:o.selection,status:o.status,reason:null,values:{...o.delta}});
 }
 memoryRequire(await digest(canonicalMemory(r))===expectedRecordSha256,'Host domain observation digest mismatch');
 return {schema:'zarc-studio.host-domain-inspection/1',recordSha256:expectedRecordSha256,association:'OFFLINE_SUPPLIED_EVIDENCE',
  sourceAuthentication:'NOT VERIFIED',rows,record:r,interpretation:'Supplied Linux host interface and power-domain counters. Not attributed to a process, ECU or vehicle. Counter reset absence and calibration are NOT VERIFIED; no physical acceptance.',acceptance:'NOT RUN'};
}


// The original canonical Python record text is hashed, not a JS
// reserialization of the clock-resolution floats. Exact integer counters
// outside the JS safe range are deliberately rejected.
export const MAX_HOST_TIMING_EVIDENCE_BYTES=4*1024*1024;
const hostTimingFields=['schema','scope','workload_id','declared_source_commit','declared_configuration_sha256','source_identity_verification','python_version','machine','system','monotonic_clock_resolution_seconds','process_clock_resolution_seconds','requested_samples','recorded_samples','completed_samples','failed_samples','unexecuted_samples','candidate_deadline_ns','deadline_misses','max_elapsed_ns','wall_elapsed_ns','process_cpu_ns','peak_traced_python_bytes','process_lifetime_peak_rss_bytes','process_storage_delta_bytes','samples','host_result','unavailable','limitations','acceptance'];
function validateHostRecordText(raw,r){
 // Require canonical field inventory and text, including exact original
 // float spellings at the two known keys. This refuses duplicate JSON keys.
 const floats=['monotonic_clock_resolution_seconds','process_clock_resolution_seconds'];
 const repr={};
 for(const k of floats){
  const found=[...raw.matchAll(new RegExp('"'+k+'":(-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?)(?=[,}])','g'))];
  memoryRequire(found.length===1&&Number(found[0][1])===r[k],'Invalid clock resolution text');
  repr[k]=found[0][1];
 }
 const quoted=v=>JSON.stringify(v).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 const canonical=(v,top=false)=>Array.isArray(v)?'['+v.map(x=>canonical(x)).join(',')+']':v!==null&&typeof v==='object'?'{'+sortedMemberNames(v).map(k=>quoted(k)+':'+(top&&Object.hasOwn(repr,k)?repr[k]:canonical(v[k]))).join(',')+'}':typeof v==='string'?quoted(v):JSON.stringify(v);
 memoryRequire(canonical(r,true)===raw,'Host record text is not a canonical unique-field representation');
}
export async function inspectHostWorkloadEvidence(text,expectedRecordSha256,{digest=memorySha256}={}){
 memoryRequire(typeof text==='string'&&text.length<=MAX_HOST_TIMING_EVIDENCE_BYTES&&memoryDigest(expectedRecordSha256),'Bounded host timing evidence and independent SHA-256 pin required');
 const e=JSON.parse(text);
 memoryRequire(memoryFields(e,['schema','record_json','record_sha256'])&&e.schema==='zarc.host-resource-evidence/1'&&e.record_sha256===expectedRecordSha256&&typeof e.record_json==='string'&&e.record_json.length<=2*1024*1024&&/^[\x20-\x7e]+$/.test(e.record_json),'Invalid portable host timing evidence or pin mismatch');
 memoryRequire(await digest(e.record_json)===expectedRecordSha256,'Host timing record digest mismatch');
 const r=JSON.parse(e.record_json);
 const counts=['requested_samples','recorded_samples','completed_samples','failed_samples','unexecuted_samples','candidate_deadline_ns','deadline_misses','max_elapsed_ns','wall_elapsed_ns','process_cpu_ns','peak_traced_python_bytes'];
 memoryRequire(memoryFields(r,hostTimingFields)&&r.schema==='zarc.host-resource-measurement/1'&&r.scope==='CURRENT_HOST_PROCESS'&&
  r.source_identity_verification==='CALLER_DECLARED'&&typeof r.workload_id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(r.workload_id)&&
  typeof r.declared_source_commit==='string'&&/^[a-f0-9]{40}$/.test(r.declared_source_commit)&&memoryDigest(r.declared_configuration_sha256)&&r.acceptance==='NOT RUN'&&
  ['python_version','machine','system'].every(k=>typeof r[k]==='string'&&r[k].length<=128)&&
  ['monotonic_clock_resolution_seconds','process_clock_resolution_seconds'].every(k=>typeof r[k]==='number'&&Number.isFinite(r[k])&&r[k]>0)&&counts.every(k=>hostUInt(r[k]))&&
  r.requested_samples>=1&&r.requested_samples<=10000&&r.recorded_samples>=1&&r.recorded_samples<=r.requested_samples&&
  r.candidate_deadline_ns>0&&Array.isArray(r.samples)&&r.samples.length===r.recorded_samples&&
  (r.process_lifetime_peak_rss_bytes===null||hostUInt(r.process_lifetime_peak_rss_bytes))&&
  (r.process_storage_delta_bytes===null||memoryFields(r.process_storage_delta_bytes,['read_bytes','write_bytes'])&&Object.values(r.process_storage_delta_bytes).every(hostUInt)),
  'Invalid or unsafe host timing record');
 const unavailable=['network','power','queue_occupancy','ecu_memory','update_status','physical_timing_uncertainty',...(r.process_storage_delta_bytes===null?['process_storage']:[]),...(r.process_lifetime_peak_rss_bytes===null?['process_rss']:[])];
 memoryRequire(memoryFields(r.unavailable,unavailable)&&Object.values(r.unavailable).every(x=>hostText(x,256))&&Array.isArray(r.limitations)&&r.limitations.length===4&&r.limitations.every(x=>hostText(x,256)),'Invalid host timing limitations');
 let previous=0,misses=0,failed=0,max=0;
 const sorted=[];
 for(const [i,s] of r.samples.entries()){
  memoryRequire(memoryFields(s,['index','release_ns','completion_ns','elapsed_ns','deadline_missed','outcome','error_type'])&&s.index===i&&
   ['release_ns','completion_ns','elapsed_ns'].every(k=>hostUInt(s[k]))&&s.release_ns>=previous&&s.completion_ns>=s.release_ns&&s.completion_ns<=r.wall_elapsed_ns&&
   s.elapsed_ns===s.completion_ns-s.release_ns&&s.deadline_missed===(s.elapsed_ns>r.candidate_deadline_ns)&&
   (s.outcome==='COMPLETED'?s.error_type===null:s.outcome==='FAILED'&&i===r.samples.length-1&&hostText(s.error_type,128)),'Invalid host timing sample or deadline arithmetic');
  previous=s.completion_ns;misses+=Number(s.deadline_missed);failed+=Number(s.outcome==='FAILED');max=Math.max(max,s.elapsed_ns);sorted.push(s.elapsed_ns);
 }
 memoryRequire(r.deadline_misses===misses&&r.failed_samples===failed&&r.completed_samples===r.recorded_samples-failed&&
  r.unexecuted_samples===r.requested_samples-r.recorded_samples&&(failed===1||r.unexecuted_samples===0)&&r.max_elapsed_ns===max&&
  r.host_result===(misses||failed?'HOLD':'PASS'),'Inconsistent host timing counts or verdict');
 validateHostRecordText(e.record_json,r);
 sorted.sort((a,b)=>a-b);
 const rank=p=>sorted[Math.ceil(p*sorted.length)-1];
 return {schema:'zarc-studio.host-workload-inspection/1',recordSha256:expectedRecordSha256,sourceAuthentication:'NOT VERIFIED',association:'OFFLINE_SUPPLIED_EVIDENCE',
  record:r,summary:{p50_ns:rank(0.5),p95_ns:rank(0.95),p99_ns:rank(0.99),max_ns:max,average_host_cpu_core_equivalents:r.wall_elapsed_ns===0?null:r.process_cpu_ns/r.wall_elapsed_ns},
  interpretation:'Supplied current-host-process measurements, including host scheduling and instrumentation. Candidate host deadlines are not ECU deadlines. Python traced allocation peak excludes native allocations; RSS is process-lifetime peak. No physical timing or acceptance.',acceptance:'NOT RUN'};
}
export function hostWorkloadPage(view,page=0,{missesOnly=false}={}){
 memoryRequire(view?.schema==='zarc-studio.host-workload-inspection/1'&&Array.isArray(view.record?.samples)&&view.record.samples.length<=10000&&hostUInt(page)&&typeof missesOnly==='boolean','Invalid host timing page');
 const selected=missesOnly?view.record.samples.filter(s=>s.deadline_missed):view.record.samples,total=selected.length,pages=Math.max(1,Math.ceil(total/100));
 memoryRequire(page<pages,'Host timing page outside sample inventory');
 return {page,pages,total,rows:selected.slice(page*100,(page+1)*100)};
}

// Compare only retained admitted report projections with the same scope,
// provider and source revision. Ordinal pairing is not time synchronization.
export function compareRuntimeReportViews(baseline,current){
 const admit=v=>{
  viewNeed(v?.schema==='zarc-studio.runtime-report-view/1','Two retained report views required');
  return createRuntimeReportView(v.identity,v.report,v.providerVersion);
 };
 const a=admit(baseline),b=admit(current),scope=['workspaceId','projectId','sessionGeneration','providerId','mode'];
 viewNeed(scope.every(k=>a.identity[k]===b.identity[k])&&a.identity.sessionId!==b.identity.sessionId&&
  a.providerVersion===b.providerVersion&&['sourceRevision','studioRevision','origin'].every(k=>a.report[k]===b.report[k]),'Runtime comparison requires distinct sessions in the same scope, provider and revisions');
 viewNeed(a.rows.length>0&&b.rows.length>0,'Both reports must contain admitted observations');
 if(a.identity.providerId==='p01-native'){
  const pin=a.report.frames[0].projectSha256;
  viewNeed(memoryDigest(pin)&&[...a.report.frames,...b.report.frames].every(f=>f.projectSha256===pin),'Runtime comparison requires the same P01 project digest');
 }
 const index=v=>{
  const map=new Map();
  for(const row of v.rows){
   const key=JSON.stringify([row.ordinal,row.component,row.kind,row.clock]);
   viewNeed(!map.has(key),'Duplicate comparison row identity');map.set(key,row);
  }
  return map;
 };
 const x=index(a),y=index(b),keys=[...new Set([...x.keys(),...y.keys()])];
 viewNeed(keys.length<=320,'Runtime comparison row limit');
 const rows=keys.map(k=>{
  const left=x.get(k)??null,right=y.get(k)??null,row=left??right;
  const fields=[...new Set([...Object.keys(left?.values??{}),...Object.keys(right?.values??{})])].sort();
  const changedFields=fields.filter(f=>!left||!right||!Object.hasOwn(left.values,f)||!Object.hasOwn(right.values,f)||canonicalMemory(left.values[f])!==canonicalMemory(right.values[f]));
  return {ordinal:row.ordinal,component:row.component,kind:row.kind,clock:row.clock,
   status:!left?'ADDED':!right?'MISSING':changedFields.length?'VALUES_CHANGED':'SAME_VALUES',
   beforeTimeMs:left?.timeMs??null,afterTimeMs:right?.timeMs??null,beforeValues:left?.values??null,afterValues:right?.values??null,changedFields};
 }).sort((u,v)=>u.ordinal-v.ordinal||u.component.localeCompare(v.component)||u.kind.localeCompare(v.kind)||String(u.clock).localeCompare(String(v.clock)));
 const counts=Object.fromEntries(['ADDED','MISSING','VALUES_CHANGED','SAME_VALUES'].map(k=>[k,rows.filter(r=>r.status===k).length]));
 const provenance=v=>({identity:v.identity,providerVersion:v.providerVersion,sourceRevision:v.report.sourceRevision,studioRevision:v.report.studioRevision,providerSha256:v.report.providerSha256});
 return {schema:'zarc-studio.runtime-report-comparison/1',baseline:provenance(a),current:provenance(b),rows,counts,
  pairing:'REPORT_ORDINAL_COMPONENT_KIND_AND_CLOCK_LABEL',clockMapping:'UNAVAILABLE',
  interpretation:'Retained observation value comparison only. Report ordinals are not time. Source timestamps are shown separately; no cross-run clock synchronization, causation or physical acceptance inferred.',acceptance:'NOT RUN'};
}

// Offline metadata from the existing ZARC finite diagnostic collector.
// Only the declared anchors can provide reference-clock intervals.
export const MAX_DIAGNOSTIC_CLOCK_EVIDENCE_BYTES=2*1024*1024+65536;
const diagObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const diagName=v=>typeof v==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(v);
const diagKey=(...v)=>JSON.stringify(v);
export async function inspectDiagnosticClockEvidence(text,pin,{digest=memorySha256}={}){
 memoryRequire(typeof text==='string'&&text.length<=MAX_DIAGNOSTIC_CLOCK_EVIDENCE_BYTES&&memoryDigest(pin),'Bounded diagnostic evidence and independent pin required');
 const e=JSON.parse(text),r=e?.record;
 memoryRequire(memoryFields(e,['record','record_sha256'])&&e.record_sha256===pin,'Diagnostic evidence pin mismatch');
 memoryRequire(memoryFields(r,['schema','scope','allocation','clock_anchors','capture_sources','collection','raw_translation','instrument_calibration','acceptance'])&&
  r.schema==='zarc.diagnostic-collection-evidence/1'&&r.scope==='FINITE_METADATA_ONLY'&&r.raw_translation==='NOT VERIFIED'&&r.instrument_calibration==='NOT VERIFIED'&&r.acceptance==='NOT RUN','Invalid diagnostic evidence scope');
 const {allocation,clock_anchors:anchors,capture_sources:sources,collection:c}=r;
 memoryRequire(diagObject(allocation)&&diagObject(sources)&&Array.isArray(anchors)&&anchors.length<=4096&&Object.keys(sources).length<=256,'Invalid diagnostic inventory');
 const ids=Object.keys(allocation).sort();let allocated=0;
 memoryRequire(ids.length>=1&&ids.length<=4096,'Invalid diagnostic correlation allocation');
 for(const id of ids){const s=allocation[id];memoryRequire(diagName(id)&&Array.isArray(s)&&s.length>=1&&s.length<=32&&s.every(diagName)&&new Set(s).size===s.length,'Invalid diagnostic allocation');allocated+=s.length;}
 memoryRequire(allocated<=16384,'Diagnostic allocation budget exceeded');
 for(const [s,v] of Object.entries(sources))memoryRequire(diagName(s)&&memoryFields(v,['sha256','lost'])&&memoryDigest(v.sha256)&&(v.lost===null||hostUInt(v.lost)),'Invalid source capture identity or loss');
 const amap=new Map(),numeric=['local_ms','reference_ms','uncertainty_ms','drift_ppm','valid_from_ms','valid_until_ms'],names=['source','epoch','reference_domain','reference_epoch'];
 for(const a of anchors){
  memoryRequire(memoryFields(a,[...names,...numeric])&&names.every(k=>diagName(a[k]))&&numeric.every(k=>hostUInt(a[k]))&&a.drift_ppm<=1000000&&a.valid_from_ms<=a.local_ms&&a.local_ms<=a.valid_until_ms,'Invalid diagnostic clock anchor');
  const k=diagKey(a.source,a.epoch);memoryRequire(!amap.has(k),'Duplicate diagnostic clock anchor');amap.set(k,a);
 }
 memoryRequire(memoryFields(c,['allocation_sha256','correlations','protected_payload_disclosed','acceptance','clock_calibration_sha256','clock_evidence'])&&memoryDigest(c.allocation_sha256)&&memoryDigest(c.clock_calibration_sha256)&&
  c.protected_payload_disclosed===false&&c.acceptance==='NOT RUN'&&c.clock_evidence==='CALLER_PINNED_CALIBRATION'&&Array.isArray(c.correlations)&&c.correlations.length===ids.length,'Invalid diagnostic collection');
 memoryRequire(await digest(canonicalMemory(allocation))===c.allocation_sha256&&await digest(canonicalMemory(anchors))===c.clock_calibration_sha256,'Diagnostic allocation or calibration pin mismatch');
 const epochs=new Map(),groups=[];let total=0;
 for(const [i,g] of c.correlations.entries()){
  const id=ids[i],expected=allocation[id];
  memoryRequire(memoryFields(g,['correlation_id','records','missing_sources','complete','clock_synchronization','distributed_time_order_verified','loss_by_source','reference_intervals_ms','reference_identity_by_source','reference_consistency','precedence'])&&
   g.correlation_id===id&&Array.isArray(g.records)&&g.records.length<=expected.length,'Invalid diagnostic correlation group');
  const records=new Map(),intervals=new Map(),refs=new Map();
  for(const s of expected){intervals.set(s,null);refs.set(s,null);}
  for(const row of g.records){
   memoryRequire(memoryFields(row,['schema','source','epoch','monotonic_timestamp_ms','quality','correlation_id','build_sha256','configuration_sha256','clock_synchronization'])&&
    row.schema==='zarc.diagnostic-identity/1'&&row.correlation_id===id&&expected.includes(row.source)&&Object.hasOwn(sources,row.source)&&!records.has(row.source)&&diagName(row.epoch)&&
    hostUInt(row.monotonic_timestamp_ms)&&['VALID','INVALID','UNKNOWN','HISTORICAL'].includes(row.quality)&&['SYNCHRONIZED','UNAVAILABLE','UNSYNCHRONIZED'].includes(row.clock_synchronization)&&memoryDigest(row.build_sha256)&&memoryDigest(row.configuration_sha256),'Invalid diagnostic metadata record');
   const key=diagKey(row.source,row.epoch),identity=diagKey(row.build_sha256,row.configuration_sha256);
   memoryRequire(!epochs.has(key)||epochs.get(key)===identity,'Conflicting build/configuration in source epoch');epochs.set(key,identity);records.set(row.source,row);total++;
   const a=amap.get(key),local=row.monotonic_timestamp_ms;
   if(!a||row.quality!=='VALID'||row.clock_synchronization!=='SYNCHRONIZED'||local<a.valid_from_ms||local>a.valid_until_ms)continue;
   const delta=BigInt(local)-BigInt(a.local_ms),distance=delta<0n?-delta:delta,error=BigInt(a.uncertainty_ms)+(distance*BigInt(a.drift_ppm)+999999n)/1000000n,center=BigInt(a.reference_ms)+delta;
   const low=center-error,high=center+error;
   if(low<0n||high>9223372036854775807n)continue;
   memoryRequire(high<=BigInt(Number.MAX_SAFE_INTEGER),'Reference interval exceeds exact integer range');
   intervals.set(row.source,[Number(low),Number(high)]);refs.set(row.source,{domain:a.reference_domain,epoch:a.reference_epoch});
  }
  memoryRequire(total<=16384,'Diagnostic record budget exceeded');
  const missing=expected.filter(s=>!records.has(s)).sort(),syncStates=[...records.values()].map(x=>x.clock_synchronization);
  const sync=syncStates.includes('UNSYNCHRONIZED')?'UNSYNCHRONIZED':missing.length||!records.size||syncStates.includes('UNAVAILABLE')?'UNAVAILABLE':'DECLARED_SYNCHRONIZED';
  const losses=Object.fromEntries(expected.map(s=>[s,Object.hasOwn(sources,s)?sources[s].lost:null]));
  const distinct=new Set([...refs.values()].filter(Boolean).map(x=>diagKey(x.domain,x.epoch)));
  const consistency=distinct.size>1?'MISMATCH':[...refs.values()].some(x=>x===null)?'UNAVAILABLE':'COMMON_DECLARED_REFERENCE';
  const complete=!missing.length&&expected.every(s=>losses[s]===0&&intervals.get(s)!==null)&&consistency==='COMMON_DECLARED_REFERENCE';
  const precedence=[],ordered=[...expected].sort();
  if(complete)for(let a=0;a<ordered.length;a++)for(let b=a+1;b<ordered.length;b++){
   const x=ordered[a],y=ordered[b],u=intervals.get(x),v=intervals.get(y);
   if(u[1]<v[0])precedence.push([x,y]);else if(v[1]<u[0])precedence.push([y,x]);
  }
  const verified=complete&&expected.length>=2&&precedence.length===expected.length*(expected.length-1)/2;
  const derived={missing_sources:missing,complete:missing.length===0,clock_synchronization:sync,distributed_time_order_verified:verified,loss_by_source:losses,
   reference_intervals_ms:Object.fromEntries(intervals),reference_identity_by_source:Object.fromEntries(refs),reference_consistency:consistency,precedence};
  memoryRequire(Object.entries(derived).every(([k,v])=>canonicalMemory(g[k])===canonicalMemory(v)),'Diagnostic group loss, interval or order mismatch');
  groups.push({id,referenceConsistency:consistency,orderVerified:verified,precedence,rows:expected.map(s=>({source:s,record:records.get(s)??null,loss:losses[s],interval:intervals.get(s),reference:refs.get(s),captureSha256:Object.hasOwn(sources,s)?sources[s].sha256:null}))});
 }
 memoryRequire(await digest(canonicalMemory(r))===pin,'Diagnostic evidence digest mismatch');
 return {schema:'zarc-studio.diagnostic-clock-inspection/1',recordSha256:pin,record:r,groups,association:'OFFLINE_SUPPLIED_EVIDENCE',sourceAuthentication:'NOT VERIFIED',
  interpretation:'Supplied finite diagnostic metadata. Reference intervals and precedence are conditional on declared anchors and loss reports, not authenticated clock synchronization. Raw capture translation and physical calibration are NOT VERIFIED. No protected payload or live association.',acceptance:'NOT RUN'};
}

// Offline inspection of explicitly selected host processor counters.
// Neither whole-core activity nor the calling thread is ECU telemetry.
export const MAX_HOST_PROCESSOR_EVIDENCE_BYTES=131072;
const processorFields=['user','nice','system','idle','iowait','irq','softirq','steal'];
const processorActive=['user','nice','system','irq','softirq'];
const processorSnapshot=v=>v===null||memoryFields(v,processorFields)&&processorFields.every(k=>hostUInt(v[k]));
const thermalSnapshot=v=>v===null||memoryFields(v,['type','temperature_millicelsius'])&&diagName(v.type)&&Number.isSafeInteger(v.temperature_millicelsius)&&v.temperature_millicelsius>=-273150&&v.temperature_millicelsius<=1000000;
export async function inspectHostProcessorEvidence(text,pin,{digest=memorySha256}={}){
 memoryRequire(typeof text==='string'&&text.length<=MAX_HOST_PROCESSOR_EVIDENCE_BYTES&&memoryDigest(pin),'Bounded host processor evidence and independent pin required');
 const e=JSON.parse(text),r=e?.record;
 memoryRequire(memoryFields(e,['record','record_sha256'])&&e.record_sha256===pin,'Host processor evidence pin mismatch');
 const keys=['schema','scope','workload_id','declared_source_commit','declared_configuration_sha256','workload_result','workload_error','clock','before_window_ns','workload_window_ns','after_window_ns','process_cpu_ns','calling_thread_cpu_ns','cores','thermal_zones','core_scope','thermal_scope','calibration','counter_continuity','target_attribution','acceptance'];
 memoryRequire(memoryFields(r,keys)&&r.schema==='zarc.host-processor-observations/1'&&r.scope==='HOST_ONLY'&&typeof r.workload_id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(r.workload_id)&&
  typeof r.declared_source_commit==='string'&&/^[a-f0-9]{40}$/.test(r.declared_source_commit)&&memoryDigest(r.declared_configuration_sha256)&&['COMPLETED','FAILED'].includes(r.workload_result)&&(r.workload_result==='COMPLETED'?r.workload_error===null:hostText(r.workload_error,128))&&
  r.clock==='HOST_MONOTONIC_NS'&&r.core_scope==='WHOLE_HOST_CORE_ACCOUNTING'&&r.thermal_scope==='TWO_DRIVER_POINT_SAMPLES'&&r.calibration==='NOT VERIFIED'&&r.counter_continuity==='NOT VERIFIED'&&r.target_attribution==='NOT AVAILABLE'&&r.acceptance==='NOT RUN'&&
  hostUInt(r.process_cpu_ns)&&(r.calling_thread_cpu_ns===null||hostUInt(r.calling_thread_cpu_ns))&&Array.isArray(r.cores)&&r.cores.length<=64&&Array.isArray(r.thermal_zones)&&r.thermal_zones.length<=16,'Invalid host processor evidence scope');
 const windows=[r.before_window_ns,r.workload_window_ns,r.after_window_ns];
 memoryRequire(windows.every(w=>Array.isArray(w)&&w.length===2&&w.every(hostUInt)),'Invalid host sampling windows');
 const clocks=windows.flat();
 memoryRequire(clocks.every((v,i)=>!i||v>=clocks[i-1]),'Nonmonotonic host sampling windows');
 let prior=-1;const cores=[];
 for(const c of r.cores){
  memoryRequire(memoryFields(c,['core','before','after','delta','status','reason'])&&hostUInt(c.core)&&c.core<=4095&&c.core>prior&&processorSnapshot(c.before)&&processorSnapshot(c.after)&&['OBSERVED','UNAVAILABLE'].includes(c.status),'Invalid selected core or counters');
  prior=c.core;
  if(c.status==='UNAVAILABLE'){
   memoryRequire(hostText(c.reason,160)&&c.delta===null,'Unavailable core must not supply a delta');
   cores.push({core:c.core,status:c.status,reason:c.reason,activeTicks:null,totalTicks:null,activeFraction:null});continue;
  }
  memoryRequire(c.reason===null&&c.before!==null&&c.after!==null&&memoryFields(c.delta,['ticks','total_ticks','active_ticks'])&&memoryFields(c.delta.ticks,processorFields)&&
   processorFields.every(k=>hostUInt(c.delta.ticks[k])&&c.after[k]>=c.before[k]&&c.delta.ticks[k]===c.after[k]-c.before[k]),'Host core counter decreased or delta mismatch');
  const total=processorFields.reduce((s,k)=>s+BigInt(c.delta.ticks[k]),0n),active=processorActive.reduce((s,k)=>s+BigInt(c.delta.ticks[k]),0n);
  memoryRequire(hostUInt(c.delta.total_ticks)&&hostUInt(c.delta.active_ticks)&&total>0n&&total===BigInt(c.delta.total_ticks)&&active===BigInt(c.delta.active_ticks),'Host core activity total mismatch');
  cores.push({core:c.core,status:c.status,reason:null,activeTicks:c.delta.active_ticks,totalTicks:c.delta.total_ticks,activeFraction:c.delta.active_ticks/c.delta.total_ticks});
 }
 prior=-1;const thermals=[];
 for(const t of r.thermal_zones){
  memoryRequire(memoryFields(t,['zone','before','after','status','reason'])&&hostUInt(t.zone)&&t.zone<=4095&&t.zone>prior&&thermalSnapshot(t.before)&&thermalSnapshot(t.after)&&['OBSERVED','UNAVAILABLE'].includes(t.status),'Invalid thermal zone or sample');
  prior=t.zone;
  if(t.status==='UNAVAILABLE'){
   memoryRequire(hostText(t.reason,160),'Unavailable thermal sample requires reason');
   thermals.push({zone:t.zone,status:t.status,reason:t.reason,type:null,beforeMilliC:null,afterMilliC:null});continue;
  }
  memoryRequire(t.reason===null&&t.before!==null&&t.after!==null&&t.before.type===t.after.type,'Thermal sensor identity changed or sample missing');
  thermals.push({zone:t.zone,status:t.status,reason:null,type:t.before.type,beforeMilliC:t.before.temperature_millicelsius,afterMilliC:t.after.temperature_millicelsius});
 }
 memoryRequire(await digest(canonicalMemory(r))===pin,'Host processor evidence digest mismatch');
 const wall=r.workload_window_ns[1]-r.workload_window_ns[0];
 return {schema:'zarc-studio.host-processor-inspection/1',recordSha256:pin,record:r,cores,thermals,
  summary:{wall_ns:wall,process_cpu_ns:r.process_cpu_ns,calling_thread_cpu_ns:r.calling_thread_cpu_ns,average_process_core_equivalents:wall?r.process_cpu_ns/wall:null,calling_thread_cpu_to_wall_ratio:wall&&r.calling_thread_cpu_ns!==null?r.calling_thread_cpu_ns/wall:null},
  association:'OFFLINE_SUPPLIED_EVIDENCE',sourceAuthentication:'NOT VERIFIED',interpretation:'Supplied whole-host core accounting (all workloads), current-process and calling-thread CPU clocks, and two thermal driver readings. No ECU attribution, authenticated continuity, calibrated temperature or measured thermal peak. Guest time is not double counted; steal, idle and iowait are not active ticks.',acceptance:'NOT RUN'};
}

/* Genesis #1734 capture reader: raw central UART bytes, not a live provider.
   Candidate grammar: ZARC ff29ab9d8140e15a93dd019968ad785bdf38e184,
   src/engineering/simulation/genesis_capture.py. No producer authentication. */
export const MAX_GENESIS_CAPTURE_BYTES=32*1024*1024;
export const GENESIS_CAPTURE_ROLES=Object.freeze(['front-left','front-right','rear-left','rear-right','cabin']);
const genesisPrefix='ZARC-GENESIS-HPC ';
const genesisSeq='([1-9][0-9]{0,9})';
const genesisSample=new RegExp('^'+genesisPrefix+'SAMPLE seq='+genesisSeq+' zone=([1-5]) value=([01])$');
const genesisMissing=new RegExp('^'+genesisPrefix+'UNAVAILABLE seq='+genesisSeq+' zone=([1-5])$');
const genesisAck=new RegExp('^'+genesisPrefix+'(ACK|NO_ACK) seq='+genesisSeq+' zone=([1-5]) led=([01])$');
const genesisRound=new RegExp('^'+genesisPrefix+'ROUND seq='+genesisSeq+' complete=([01]) warning=([01])$');
function genesisNeed(condition,message){if(!condition)throw Error(message);}
async function genesisByteDigest(bytes){
 genesisNeed(globalThis.crypto?.subtle,'SHA-256 unavailable in this browser context');
 return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function inspectGenesisNativeCapture(raw,expectedSha256){
 genesisNeed(raw instanceof Uint8Array&&raw.length>0&&raw.length<=MAX_GENESIS_CAPTURE_BYTES,'Select a bounded raw UART capture');
 genesisNeed(typeof expectedSha256==='string'&&/^[a-f0-9]{64}$/.test(expectedSha256),'Independent lowercase capture SHA-256 required');
 // Keep the hashed bytes identical to the bytes interpreted, including CR/LF.
 const bytes=new Uint8Array(raw);
 genesisNeed(await genesisByteDigest(bytes)===expectedSha256,'Capture digest mismatch');
 let ready=false,samples=new Map(),acks=new Map(),sequence=1;
 const rounds=[];
 function complete(){return samples.size===5&&[...samples.values()].every(v=>v!==null);}
 function warning(){return complete()&&Boolean(samples.get(1)||samples.get(2));}
 function inspectLine(start,end){
  genesisNeed(end-start<=4096,'Capture line exceeds bound');
  if(end-start<genesisPrefix.length)return;
  for(let i=0;i<genesisPrefix.length;i++)if(bytes[start+i]!==genesisPrefix.charCodeAt(i))return;
  const line=bytes.subarray(start,end);
  genesisNeed(line.every(b=>b<128),'Non-ASCII Genesis observation');
  const text=String.fromCharCode(...line);
  if(text===genesisPrefix+'READY zones=5'){
   genesisNeed(!ready&&rounds.length===0,'Duplicate central boot marker');ready=true;return;
  }
  genesisNeed(ready,'Observation before central boot marker');
  const sample=genesisSample.exec(text),missing=sample?null:genesisMissing.exec(text);
  if(sample||missing){
   const row=sample||missing,zone=Number(row[2]);
   genesisNeed(Number(row[1])===sequence&&acks.size===0&&!samples.has(zone),'Out-of-order or duplicate zone sample');
   samples.set(zone,sample?Number(sample[3]):null);return;
  }
  const ack=genesisAck.exec(text);
  if(ack){
   const zone=Number(ack[3]),command=Number(ack[4]);
   genesisNeed(Number(ack[2])===sequence&&samples.size===5&&samples.has(zone)&&samples.get(zone)!==null&&!acks.has(zone),'Unexpected or duplicate acknowledgement');
   const expected=complete()?(zone===5?Number(warning()):samples.get(zone)):0;
   genesisNeed(command===expected,'Command contradicts declared bench logic');
   acks.set(zone,Object.freeze({command,acknowledged:ack[1]==='ACK'}));return;
  }
  const round=genesisRound.exec(text);
  genesisNeed(round,'Unrecognized Genesis observation');
  genesisNeed(Number(round[1])===sequence&&samples.size===5,'Incomplete or out-of-order round');
  genesisNeed([...samples].every(([zone,value])=>acks.has(zone)===(value!==null)),'Missing acknowledgement disposition');
  genesisNeed(Number(round[2])===Number(complete())&&Number(round[3])===Number(warning()),'Round summary contradicts samples');
  genesisNeed(rounds.length<3600,'Capture round limit exceeded');
  rounds.push(Object.freeze({sequence,all_zones_observed:complete(),warning:warning(),zones:Object.freeze(GENESIS_CAPTURE_ROLES.map((id,index)=>{
   const button=samples.get(index+1);
   return Object.freeze({id,button,quality:button===null?'unavailable':'valid',led:acks.get(index+1)??null});
  }))}));
  sequence++;samples=new Map();acks=new Map();
 }
 let start=0;
 for(let i=0;i<bytes.length;i++){
  if(bytes[i]===10||bytes[i]===13){inspectLine(start,i);if(bytes[i]===13&&bytes[i+1]===10)i++;start=i+1;}
  else genesisNeed(i-start<4096,'Capture line exceeds bound');
 }
 if(start<bytes.length)inspectLine(start,bytes.length);
 genesisNeed(ready,'Central boot marker absent');
 return Object.freeze({schema:'zarc.genesis-native-capture/1',capture_sha256:expectedSha256,rounds:Object.freeze(rounds),completed_rounds:rounds.length,
  trailing_round_incomplete:Boolean(samples.size||acks.size),observed_scope:'CAPTURED_CENTRAL_UDP_REPORTS_NOT_INDEPENDENT_GPIO_READBACK',
  producer_authenticity:'NOT_ESTABLISHED',clock_order:'SEQUENCE_ONLY',acceptance:'NOT RUN'});
}
