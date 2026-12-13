/* Read-only projection of already admitted native runtime reports.
   No sampling, clock conversion, transport authority or qualification. */
import {createProvider,validateSustainedHostUsage,validateGrantHostTiming,createExecutionIdentity,validateBoundedJson} from '../core/contracts.mjs';

export function describeRuntimeCapabilities(profile,descriptor){
 if(!profile||!descriptor)return 'Provider capabilities UNAVAILABLE';
 const d=createProvider(descriptor);
 if(d.id!==profile.id)throw Error('Provider identity mismatch');
 const offered=d.capabilities.length?d.capabilities.join(', '):'none';
 const refused=d.unsupported.map(x=>x.capability+': UNAVAILABLE — '+x.reason);
 return [profile.mode+' · version '+d.version+' · '+d.health+' · authorization '+d.authorization.state,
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
