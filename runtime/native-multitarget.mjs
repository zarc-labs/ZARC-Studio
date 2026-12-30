// SPDX-License-Identifier: Apache-2.0
// Trusted-host coordination of independently verified fixed runtime campaigns.
// This does not grant transport, firmware deployment or clock synchronization.
import {RuntimeSession} from './bridge.mjs';

const PROFILES=new Set(['native-service','native-core-scenario','host-guest-pair',
  'renode-native','qemu-zephyr-native','runtime-qemu-grant','runtime-lockstep','p01-native']);
const SHA=/^[a-f0-9]{40}$/;
const DIGEST=/^[a-f0-9]{64}$/;
const ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const assert=(condition,message)=>{if(!condition)throw new TypeError(message);};
const terminal=new Set(['COMPLETED','FAILED','TIMED_OUT','CANCELLED']);
const copy=value=>structuredClone(value);

/**
 * Operator-only API. Each entry supplies the same trusted configuration
 * accepted by RuntimeSession. Paths and tool arguments must never originate
 * from a renderer. The existing session verifies retained provider evidence.
 */
export class NativeMultiTargetCampaign {
  #entries;#state='CONFIGURED';#listeners=new Set();#results=new Map();#cancel=false;
  constructor(targets,{createSession=config=>new RuntimeSession(config)}={}){
    assert(Array.isArray(targets)&&targets.length>=2&&targets.length<=4,'Expected two to four targets');
    assert(typeof createSession==='function','Session factory required');
    const ids=new Set();
    this.#entries=targets.map(({id,config})=>{
      assert(typeof id==='string'&&ID.test(id)&&!ids.has(id),'Unique target identity required');
      assert(config&&PROFILES.has(config.profile)&&SHA.test(config.commit??''),'Native fixed profile and source revision required');
      ids.add(id);
      return {id,profile:config.profile,commit:config.commit,session:createSession({...config})};
    });
  }
  subscribe(listener){
    assert(typeof listener==='function','Listener required');
    this.#listeners.add(listener);return()=>this.#listeners.delete(listener);
  }
  observe(){
    return {schema:'zarc-studio.multi-target/1',state:this.#state,
      scope:'INDEPENDENT_FIXED_CAMPAIGNS',clock:'UNSYNCHRONIZED',
      acceptance:'NOT RUN',targets:this.#entries.map(({id,profile})=>({
        id,profile,...copy(this.#results.get(id)??{state:'CONFIGURED'})
      }))};
  }
  #notify(){
    for(const listener of this.#listeners){try{listener(this.observe());}catch{/* observers cannot alter execution */}}
  }
  #project(entry,result){
    if(!result||!terminal.has(result.state))return {state:'FAILED',reason:'INVALID_TERMINAL_RESULT'};
    if(result.state!=='COMPLETED')return {state:result.state,reason:'TARGET_DID_NOT_COMPLETE'};
    if(result.schema!=='zarc-studio.runtime-session/1'||result.acceptance!=='NOT RUN'||
       result.profile!==entry.profile||result.source_revision!==entry.commit||
       !SHA.test(result.studio_revision??'')||!DIGEST.test(result.provider_sha256??'')||
       !result.observations||typeof result.observations!=='object')
      return {state:'FAILED',reason:'INVALID_COMPLETED_IDENTITY'};
    return {state:'COMPLETED',sourceRevision:result.source_revision,
      studioRevision:result.studio_revision,providerSha256:result.provider_sha256,
      origin:typeof result.origin==='string'?result.origin.slice(0,128):'UNDECLARED',
      observations:copy(result.observations)};
  }
  async start(){
    assert(this.#state==='CONFIGURED','Campaign is single-use');
    this.#state='RUNNING';this.#notify();
    await Promise.all(this.#entries.map(async entry=>{
      if(this.#cancel){this.#results.set(entry.id,{state:'CANCELLED',reason:'CANCELLED_BEFORE_START'});return;}
      this.#results.set(entry.id,{state:'RUNNING'});this.#notify();
      try{
        const result=await entry.session.start();
        this.#results.set(entry.id,this.#project(entry,result));
      }catch{
        this.#results.set(entry.id,{state:'FAILED',reason:'TARGET_SESSION_ERROR'});
      }
      this.#notify();
    }));
    const states=[...this.#results.values()].map(x=>x.state);
    const revisions=new Set([...this.#results.values()].filter(x=>x.state==='COMPLETED').map(x=>x.studioRevision));
    this.#state=revisions.size>1?'FAILED':states.every(x=>x==='COMPLETED')?'COMPLETED':
      states.includes('FAILED')?'FAILED':states.includes('TIMED_OUT')?'TIMED_OUT':'CANCELLED';
    this.#notify();return this.observe();
  }
  cancel(){
    if(this.#state!=='RUNNING')return false;
    this.#cancel=true;
    for(const {session} of this.#entries){try{session.cancel();}catch{/* continue cancelling other targets */}}
    return true;
  }
}
