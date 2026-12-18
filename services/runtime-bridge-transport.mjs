/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Real-upstream transport for the runtime service-session manager. This is the
// ONLY transport that produces real_interop evidence: it delegates to the
// existing runtime/bridge.mjs mechanisms (fixed profiles, clean-checkout +
// exact-revision enforcement, bwrap PID/network namespacing, sha256-chained
// retained evidence). No new execution path is invented here.
//
// PLATFORM BOUNDARY (honest): runtime/bridge.py requires Linux
// ("Linux process-group supervision required") and a local toolchain. On this
// Windows development machine discovery fails closed with that reason; the
// real-upstream path runs on Linux CI, which already exercises the pinned
// runtime end to end (see tests/runtime-bridge.test.mjs, gated on
// ZARC_SOURCE + ZARC_COMMIT). Nothing here claims real interop on a host
// where the bridge cannot execute.
//
// The interactive-grant block (runtime/bridge.py BLOCKED) is untouched: the
// bridge reports interactive capabilities as unsupported, and this transport
// projects that refusal without re-deriving any capability.

import {discoverRuntime,RuntimeSession} from '../runtime/bridge.mjs';

const fail=message=>{throw new TypeError(message);};
export const BRIDGE_ORIGIN='runtime/bridge.mjs fixed-profile execution';

// ---------------------------------------------------------------------------
// Discovery projection.
//
// runtime/bridge.mjs answers discovery with the upstream advertisement kept
// verbatim as an OBJECT keyed by provider id (`providers`) plus the negotiated
// descriptors in a separate `descriptors` array. The session-manager contract
// is an array of registration entries, so forwarding the payload unchanged
// makes the manager refuse a real bridge with "discovery providers bound
// violated". This is the one place allowed to translate between the two: it
// reads fields, it never infers a capability the bridge did not advertise, and
// the raw advertisement stays readable as `upstream_providers`.
// ---------------------------------------------------------------------------
export function projectBridgeDiscovery(payload,{origin,evidence_class,real_interop}={}){
 const advertisement=payload?.providers,descriptors=payload?.descriptors;
 if(advertisement===null||typeof advertisement!=='object'||Array.isArray(advertisement))fail('bridge discovery carried no provider advertisement object');
 if(!Array.isArray(descriptors))fail('bridge discovery carried no negotiated provider descriptors');
 const registrations=descriptors.map(descriptor=>{
  if(typeof descriptor?.id!=='string')fail('bridge descriptor without a provider id');
  const advertised=advertisement[descriptor.id]??null;
  return Object.freeze({
   id:descriptor.id,
   version:descriptor.version??null,
   mode:typeof advertised?.mode==='string'?advertised.mode:null,
   health:typeof descriptor.health==='string'?descriptor.health:'unknown',
   capabilities:Object.freeze([...(descriptor.capabilities??[])]),
   unsupported:Object.freeze((descriptor.unsupported??[]).map(({capability,reason})=>({capability,reason}))),
  });
 });
 if(!registrations.length)fail('bridge discovery advertised no providers');
 return Object.freeze({...payload,providers:registrations,upstream_providers:Object.freeze({...advertisement}),
  origin,evidence_class,real_interop});
}

export function createBridgeTransport({source,commit,profile,output,timeout=120,python}={}){
 if(typeof source!=='string'||!source)fail('trusted absolute ZARC source checkout required');
 if(typeof commit!=='string'||!/^[a-f0-9]{40}$/.test(commit))fail('full 40-hex ZARC commit pin required');
 if(typeof output!=='string'||!output)fail('trusted absolute output directory required');
 let session=null,cancelRequested=false;
 const base={source,commit,timeout,python};
 return Object.freeze({
  evidence_class:'REAL-UPSTREAM',
  real_interop:true,
  origin:BRIDGE_ORIGIN,
  platform:'linux-only (bridge.py supervises Linux process groups)',
  async discover(){
   // The bridge payload is projected, not re-interpreted: `descriptors` becomes
   // the registration array the manager contract requires, and the transport's
   // own declared evidence class travels with it so the retained discovery
   // record never reads as UNDECLARED for a real upstream session.
   return projectBridgeDiscovery(await discoverRuntime({...base}),
    {origin:BRIDGE_ORIGIN,evidence_class:'REAL-UPSTREAM',real_interop:true});
  },
  async deploy(configuration){
   // The bridge has no separate deployment stage: native compilation and
   // execution happen inside the single RuntimeSession start (the bridge
   // 'run' launch). This record states that truthfully — it is the admitted
   // RuntimeSession configuration record consumed by execute(), not a
   // fabricated deployment artifact and no process is launched here.
   const profile=typeof configuration.profile==='string'&&configuration.profile?configuration.profile:configuration.provider_id;
   if(typeof profile!=='string'||!profile)fail('bridge deployment requires an admitted profile or provider id');
   return Object.freeze({deployment_id:'bridge-session-'+profile,profile,provider_id:configuration.provider_id,
    deployment_model:'runtime-session-configuration',
    note:'bridge deployment is the RuntimeSession configuration itself; native build and run execute at start() through runtime/bridge.mjs',
    evidence_class:'REAL-UPSTREAM'});
  },
  async execute(deployment,{onEvent=null}={}){
   cancelRequested=false;
   session=new RuntimeSession({...base,profile:deployment.profile??deployment.provider_id,output});
   const unsubscribe=session.subscribe(snapshot=>{
    onEvent?.({kind:'log',level:snapshot.state==='FAILED'?'error':'info',message:'bridge session state '+snapshot.state+(snapshot.error?': '+snapshot.error:'')});
    onEvent?.({kind:'state',state:snapshot.state});
   });
   try{
    const result=await session.start();
    const observations=result.observations??null;
    if(observations&&Array.isArray(observations.frames)){
     for(const frame of observations.frames)onEvent?.({kind:'communication',topic:'zarc.runtime.observed-frame',payload:frame});
     onEvent?.({kind:'metric',metric:'observed_frames',value:observations.frames.length});
    }
    return {state:result.state==='COMPLETED'?'COMPLETED':result.state==='CANCELLED'?'CANCELLED':'FAILED',
     error:result.error??null,origin:result.origin??null,evidence_class:'REAL-UPSTREAM',real_interop:result.state==='COMPLETED',
     observations,source_revision:result.source_revision??null,provider_sha256:result.provider_sha256??null};
   }finally{unsubscribe();session=null;}
  },
  cancel(){
   if(!session)return false;
   cancelRequested=true;
   return session.cancel();
  },
 });
}