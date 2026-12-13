/* Read-only projection of already admitted native runtime reports.
   No sampling, clock conversion, transport authority or qualification. */
import {createProvider,validateSustainedHostUsage,validateGrantHostTiming} from '../core/contracts.mjs';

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
