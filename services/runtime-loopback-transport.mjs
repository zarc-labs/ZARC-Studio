/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Documented loopback FIXTURE transport for the runtime service-session
// manager (mission §25). This transport exists so the session protocol can be
// implemented and unit-tested on any host, including this Windows development
// machine where the real upstream runtime cannot run.
//
// HONESTY BOUNDARY (absolute): every artifact produced through this transport
// is tagged evidence_class:'FIXTURE' and real_interop:false. Per mission §25 a
// mock "shall not be accepted as evidence of real runtime integration". The
// deterministic frames below replay the field inventory of the admitted
// native-service batch oracle (guest_epoch 1,2,2 / service_available
// true,false,true — the same oracle runtime/bridge.mjs verifies against real
// upstream ZARC sources on Linux/CI); replaying them here is a DEVELOPMENT
// TEST, never proof of ZARC interop.
//
// The interactive-grant block is preserved: this transport advertises no
// interactive capability and refuses them exactly as runtime/bridge.py does.

import {createHash} from 'node:crypto';

export const LOOPBACK_ORIGIN='FIXTURE-LOOPBACK';
export const INTERACTIVE_REFUSAL='This provider does not expose interactive control through the bridge.';

// The admitted native-service oracle frame inventory (bridge-side contract).
const ORACLE_FRAMES=Object.freeze([
 Object.freeze({sequence:1,guest_epoch:1,service_available:true,logical_ms:1000}),
 Object.freeze({sequence:2,guest_epoch:2,service_available:false,logical_ms:2000}),
 Object.freeze({sequence:3,guest_epoch:2,service_available:true,logical_ms:3000}),
]);

const interactive=()=>['step','stimulus','reset','pause','live-control','physical-health'].map(capability=>({capability,reason:INTERACTIVE_REFUSAL}));

export function createLoopbackTransport({profiles=['native-service','native-core-scenario']}={}){
 if(!Array.isArray(profiles)||!profiles.length||profiles.some(p=>typeof p!=='string'))throw new TypeError('loopback profiles required');
 let cancelled=false,running=false;
 const deploymentDigest=config=>createHash('sha256').update(JSON.stringify(config),'utf8').digest('hex');
 return Object.freeze({
  evidence_class:'FIXTURE',
  real_interop:false,
  origin:LOOPBACK_ORIGIN,
  async discover(){
   return {
    origin:LOOPBACK_ORIGIN+' (development fixture; not upstream ZARC execution)',
    evidence_class:'FIXTURE',real_interop:false,
    protocol:{state:'compatible',version:'1.0.0',supported:['1.0.0','1.0.0'],reason:'fixture advertisement mirroring the admitted bridge protocol; not read from an upstream checkout',fixture:true},
    providers:profiles.map(id=>({
     id,version:'1.0.0',mode:'native-host',health:'ok',
     capabilities:['run-batch','observe','cancel'],
     unsupported:interactive(),
    })),
    unavailable:{'runtime-interactive-grant':'Arbitrary interactive grants require a separately admitted live session contract.'},
   };
  },
  async deploy(configuration){
   const id='loopback-deployment-'+deploymentDigest(configuration).slice(0,16);
   return {deployment_id:id,profile:configuration.profile??null,provider_id:configuration.provider_id,evidence_class:'FIXTURE'};
  },
  async execute(deployment,{onEvent=null}={}){
   running=true;cancelled=false;
   try{
    onEvent?.({kind:'log',level:'info',message:'fixture session started; no upstream process exists'});
    onEvent?.({kind:'metric',metric:'fixture_grants',value:ORACLE_FRAMES.length});
    const frames=[];
    for(const frame of ORACLE_FRAMES){
     // Yield once per frame so a cancellation request arriving while this
     // fixture session runs is observed between frames; without the await
     // point the fully synchronous replay would make cancel() unreachable
     // during execution.
     await new Promise(resolve=>setImmediate(resolve));
     if(cancelled)return {state:'CANCELLED',origin:LOOPBACK_ORIGIN,evidence_class:'FIXTURE',real_interop:false,observations:{frames,cancelled_at:frames.length}};
     frames.push({...frame});
     onEvent?.({kind:'communication',topic:'zarc.runtime.guest-lifecycle',payload:frame});
    }
    onEvent?.({kind:'metric',metric:'fixture_frames_observed',value:frames.length});
    onEvent?.({kind:'log',level:'info',message:'fixture session completed; oracle field inventory replayed'});
    return {state:'COMPLETED',origin:LOOPBACK_ORIGIN+' native-service-oracle-replay',evidence_class:'FIXTURE',real_interop:false,
     observations:{frames,fixture:'native-service-oracle-replay',note:'DEVELOPMENT TEST ONLY — not evidence of real ZARC runtime integration'}};
   }finally{running=false;}
  },
  cancel(){
   if(!running)return false;
   cancelled=true;
   return true;
  },
 });
}