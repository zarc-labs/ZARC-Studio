/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Trusted-host runtime service-session manager for ZARC runtime integration
// (mission §25). The manager owns the discover → configure → deploy → start →
// observe → stop lifecycle over an INJECTED transport. Two transports ship:
//
//  - bridge-transport.mjs wraps the existing runtime/bridge.mjs mechanisms
//    (fixed profiles, bwrap namespacing, sha256-chained retained evidence).
//    That path genuinely compiles and executes pinned upstream ZARC sources and
//    is Linux/CI-only. It is the only real-upstream transport.
//  - loopback-transport.mjs is a documented in-process FIXTURE for isolated
//    development tests. Per mission §25 a mock is never evidence of real
//    runtime integration, so every loopback artifact is tagged
//    evidence_class:'FIXTURE' and real_interop:false.
//
// The interactive-grant block (runtime/bridge.py BLOCKED['runtime-interactive-
// grant'], bridge.mjs refusal) is preserved exactly: this manager refuses the
// same interactive capabilities with the same refusal and never offers a path
// around it. Physical/interactive control stays gated as the repository
// defines it.

import {createHash} from 'node:crypto';
import {sortedMemberNames} from '../core/canonical-order.mjs';
import {appendFileSync,existsSync,readFileSync} from 'node:fs';

export const SESSION_SCHEMA='zarc-studio.runtime-service-session/1';
export const MESSAGE_SCHEMA='zarc-studio.runtime-session-message/1';
export const SESSION_STATES=Object.freeze(['DISCOVERED','CONFIGURED','DEPLOYED','RUNNING','STOPPED','FAILED']);
// The transitions the session state machine admits. Anything else is refused.
export const SESSION_TRANSITIONS=Object.freeze({
 DISCOVERED:Object.freeze(['CONFIGURED']),
 CONFIGURED:Object.freeze(['DEPLOYED']),
 DEPLOYED:Object.freeze(['RUNNING']),
 RUNNING:Object.freeze(['STOPPED','FAILED']),
 STOPPED:Object.freeze([]),
 FAILED:Object.freeze([]),
});
// Mirrors runtime/bridge.mjs: these capabilities are never exposed through the
// bridge and this manager refuses them identically.
export const INTERACTIVE_CAPABILITIES=Object.freeze(['step','stimulus','reset','pause','live-control','physical-health']);
export const INTERACTIVE_REFUSAL='This provider does not expose interactive control through the bridge.';
export const EVENT_LIMIT=1024;
export const PROVIDER_LIMIT=64;

const fail=message=>{throw new TypeError(message);};
const require=(ok,message)=>{if(!ok)fail(message);};
// A SHA-256 hash-chained ledger verifies by property access but records by JSON
// normalisation (JSON.parse(JSON.stringify(event))). Those two readings disagree
// for anything reached through a prototype chain or an accessor: the inherited
// value or getter result is visible to `entry.ordinal`/`entry.prev_sha256` and to
// the caller's check, yet it never reaches the digest. The gate therefore has to
// accept a data object and nothing else — own enumerable data properties only, on
// a plain prototype — so the object validated, the object hashed and the object
// verified are one and the same object. (services/oaif-deep-consumer.mjs:96
// already applies the prototype half of this test.)
const plainObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
 &&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const plain=value=>plainObject(value)&&plainData(value);
function plainData(value){
 if(value===null||typeof value!=='object')return true;
 if(Array.isArray(value))return value.every(plainData);
 // Date, RegExp, Map, Set and typed arrays all survive JSON.stringify as
 // something else (or as `{}`), so they cannot be part of a hashed record.
 if(Object.prototype.toString.call(value)!=='[object Object]')return false;
 if(!plainObject(value))return false;
 return Object.values(Object.getOwnPropertyDescriptors(value))
  .every(desc=>desc.enumerable===true&&'value' in desc&&plainData(desc.value));
}
const ident=x=>typeof x==='string'&&x.length<=64&&/^[A-Za-z][A-Za-z0-9._-]*$/.test(x);
const token=x=>typeof x==='string'&&x.length<=64;
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const canonical=value=>{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+sortedMemberNames(value).map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
 return JSON.stringify(value);
};
const sha256=value=>createHash('sha256').update(typeof value==='string'?value:canonical(value),'utf8').digest('hex');

// ---------------------------------------------------------------------------
// Evidence ledger. Persisted, hash-chained, append-only session evidence:
// every entry carries the digest of the previous entry, so a retained ledger
// can be re-verified end to end. The memory ledger keeps entries in process;
// the file ledger appends one canonical JSON line per entry.
// ---------------------------------------------------------------------------
export function createMemoryLedger(){
 const entries=[];let previous=null;
 return {
  kind:'memory',
  entries:()=>entries.slice(),
  append(event){
   require(plain(event),'ledger event must be a plain object');
   const entry={ordinal:entries.length,prev_sha256:previous,event:JSON.parse(JSON.stringify(event))};
   entry.sha256=sha256(entry);
   previous=entry.sha256;entries.push(entry);
   return entry;
  },
  digest(){return previous??sha256([]);},
 };
}

export function createFileLedger(path,{appendEntry}={}){
 // The writer is injected so the manager itself holds no filesystem policy;
 // the default writer appends one canonical JSON line.
 const write=appendEntry??(line=>{appendFileSync(path,line,'utf8');});
 const entries=[];let previous=null;
 // Resume: seed the chain from the retained file so a resumed run continues
 // the same hash chain instead of silently starting a new one. Fail closed on
 // a corrupt tail or a broken chain.
 if(existsSync(path)){
  const lines=readFileSync(path,'utf8').split('\n').filter(line=>line.length>0);
  for(const [index,line] of lines.entries()){
   let entry;
   try{entry=JSON.parse(line);}catch{fail('file ledger tail is corrupt at line '+index);}
   if(!plain(entry)||entry.ordinal!==index||entry.prev_sha256!==previous||!digest(entry.sha256))fail('file ledger chain is broken at line '+index);
   const {sha256:self,...rest}=entry;
   if(sha256(rest)!==self)fail('file ledger entry digest mismatch at line '+index);
   entries.push(Object.freeze(entry));previous=self;
  }
 }
 return {
  kind:'file',path,
  entries:()=>entries.slice(),
  append(event){
   require(plain(event),'ledger event must be a plain object');
   const entry={ordinal:entries.length,prev_sha256:previous,event:JSON.parse(JSON.stringify(event))};
   entry.sha256=sha256(entry);
   previous=entry.sha256;entries.push(entry);
   write(JSON.stringify(entry)+'\n');
   return entry;
  },
  digest(){return previous??sha256([]);},
 };
}

// Re-verify a retained ledger chain. Returns {entries, valid, broken_at}.
export function verifyLedgerChain(entries){
 let previous=null;
 for(const [index,entry] of entries.entries()){
  if(!plain(entry)||entry.ordinal!==index||entry.prev_sha256!==previous)return {entries:entries.length,valid:false,broken_at:index};
  const {sha256:self,...rest}=entry;
  if(sha256(rest)!==self)return {entries:entries.length,valid:false,broken_at:index};
  previous=self;
 }
 return {entries:entries.length,valid:true,broken_at:null};
}

// ---------------------------------------------------------------------------
// Transport contract. A transport must provide:
//   discover()                       → discovery payload (see bridge-transport)
//   deploy(configuration)            → deployment record
//   execute(deployment, {onEvent})   → terminal session result
//   cancel()                         → request cancellation of a running execute
// and must declare evidence_class and real_interop so the manager can never
// mistake a fixture for real upstream interop.
// ---------------------------------------------------------------------------
function assertTransport(transport){
 require(plain(transport),'a transport object is required');
 for(const method of ['discover','deploy','execute','cancel'])require(typeof transport[method]==='function','transport.'+method+' is required');
 require(typeof transport.evidence_class==='string'&&transport.evidence_class.length>0,'transport must declare evidence_class');
 require(typeof transport.real_interop==='boolean','transport must declare real_interop');
 require(transport.evidence_class==='FIXTURE'?(transport.real_interop===false):true,'a fixture transport must declare real_interop:false');
 return transport;
}

function assertDiscovery(payload){
 require(plain(payload),'discovery payload must be a plain object');
 require(Array.isArray(payload.providers)&&payload.providers.length<=PROVIDER_LIMIT,'discovery providers bound violated');
 require(plain(payload.protocol)&&typeof payload.protocol.state==='string','discovery protocol advertisement required');
 const registrations=payload.providers.map(provider=>{
  require(plain(provider),'provider entry must be a plain object');
  require(typeof provider.id==='string'&&ident(provider.id),'provider id required');
  require(Array.isArray(provider.capabilities),'provider capabilities required');
  require(Array.isArray(provider.unsupported),'provider unsupported list required');
  // Interactive capabilities are refused at the session boundary even if a
  // transport somehow advertises them; the bridge block stays authoritative.
  const leaked=provider.capabilities.filter(capability=>INTERACTIVE_CAPABILITIES.includes(capability));
  require(!leaked.length,'interactive capability leaked through discovery: '+leaked.join(', '));
  return Object.freeze({
   id:provider.id,
   version:typeof provider.version==='string'?provider.version:null,
   mode:typeof provider.mode==='string'?provider.mode:null,
   health:typeof provider.health==='string'?provider.health:'unknown',
   capabilities:Object.freeze([...provider.capabilities]),
   unsupported:Object.freeze(provider.unsupported.map(entry=>({capability:String(entry.capability),reason:String(entry.reason)}))),
  });
 });
 return Object.freeze({registrations,protocol:Object.freeze({...payload.protocol}),origin:typeof payload.origin==='string'?payload.origin:null,real_interop:payload.real_interop===true,evidence_class:payload.evidence_class??'UNDECLARED'});
}

// ---------------------------------------------------------------------------
// The session manager.
// ---------------------------------------------------------------------------
export function createRuntimeSessionManager({transport,ledger=createMemoryLedger(),sessionId='runtime-session'}={}){
 assertTransport(transport);
 require(ident(sessionId),'session id required');
 let state='DISCOVERED';
 let discovered=false;
 let discovery=null,configuration=null,deployment=null,result=null;
 const events=[];
 // Retained ordinals are absolute and monotonic for the whole session. The
 // in-memory view is a bounded ring (EVENT_LIMIT), so its ARRAY POSITION
 // saturates once the ring wraps: deriving the ordinal from events.length
 // persisted the same ordinal (EVENT_LIMIT) into the retained evidence ledger
 // for every later event. verifyLedgerChain cannot catch that, because it only
 // checks the ledger's own append ordinal, so the corruption was invisible to
 // re-verification. The monotonic counter below is what gets retained.
 let emitted=0;
 const emit=(kind,event)=>{
  const entry={kind,ordinal:emitted,...JSON.parse(JSON.stringify(event))};
  emitted+=1;
  events.push(entry);
  if(events.length>EVENT_LIMIT)events.splice(0,events.length-EVENT_LIMIT);
  ledger.append({session:sessionId,kind,ordinal:entry.ordinal,payload:entry});
  return entry;
 };
 const transition=next=>{
  require(Object.hasOwn(SESSION_TRANSITIONS,state)&&SESSION_TRANSITIONS[state].includes(next),'refused state transition '+state+' → '+next);
  state=next;
 };
 const requireState=expected=>require(state===expected,'session is '+state+', expected '+expected);

 return Object.freeze({
  schema:SESSION_SCHEMA,
  session_id:sessionId,
  evidence_class:transport.evidence_class,
  real_interop:transport.real_interop,
  state:()=>state,
  // discover → DISCOVERED. Service registration entries come from the actual
  // provider advertisement; nothing is invented for a missing provider.
  async discover(){
   require(!discovered,'discovery already completed');
   const payload=await transport.discover();
   discovered=true;
   discovery=assertDiscovery(payload);
   emit('state',{from:null,to:'DISCOVERED',registrations:discovery.registrations.length,evidence_class:discovery.evidence_class,real_interop:discovery.real_interop});
   return {state,registrations:discovery.registrations,protocol:discovery.protocol,evidence_class:discovery.evidence_class};
  },
  // configure → CONFIGURED. Only a discovered provider may be configured, and
  // interactive capabilities are refused here exactly as the bridge refuses them.
  configure({providerId,profile=null,parameters={}}={}){
   requireState('DISCOVERED');
   require(ident(providerId),'provider id required');
   const registration=discovery?.registrations.find(entry=>entry.id===providerId);
   require(registration,'provider was not discovered: '+providerId);
   const refused=INTERACTIVE_CAPABILITIES.filter(capability=>registration.capabilities.includes(capability));
   require(!refused.length,'interactive configuration refused: '+INTERACTIVE_REFUSAL);
   if(profile!==null){
    require(typeof profile==='string'&&profile.length<=64,'profile must be a bounded token');
    require(registration.capabilities.includes('run-batch'),'provider does not advertise run-batch');
   }
   configuration=Object.freeze({provider_id:providerId,profile,parameters:JSON.parse(JSON.stringify(parameters??{})),registration_sha256:sha256(registration)});
   transition('CONFIGURED');
   emit('state',{from:'DISCOVERED',to:'CONFIGURED',provider_id:providerId,profile});
   return {state,configuration};
  },
  // deploy → DEPLOYED. The deployment record hashes the exact admitted
  // configuration so retained evidence pins what will execute.
  async deploy(){
   requireState('CONFIGURED');
   require(typeof transport.deploy==='function','transport cannot deploy');
   const record=await transport.deploy(Object.freeze({provider_id:configuration.provider_id,profile:configuration.profile,parameters:configuration.parameters}));
   require(plain(record),'deployment record must be a plain object');
   // The manager-computed provenance fields are applied AFTER the transport
   // record so a transport can contribute fields but can never overwrite the
   // configuration digest or the evidence-class attestation.
   deployment=Object.freeze({...record,deployment_id:typeof record.deployment_id==='string'?record.deployment_id:'deployment',config_sha256:sha256(configuration),transport:transport.evidence_class});
   transition('DEPLOYED');
   emit('state',{from:'CONFIGURED',to:'DEPLOYED',deployment_id:deployment.deployment_id,config_sha256:deployment.config_sha256});
   return {state,deployment};
  },
  // start → RUNNING. Structured log/metric/communication/error events arrive
  // through the transport observation hook and are retained as events.
  async start({onEvent=null}={}){
   requireState('DEPLOYED');
   transition('RUNNING');
   emit('state',{from:'DEPLOYED',to:'RUNNING'});
   const sink=onEvent?event=>{emit(event.kind??'observation',event);onEvent(event);}:event=>emit(event.kind??'observation',event);
   let terminal;
   try{terminal=await transport.execute(deployment,{onEvent:sink});}
   catch(error){
    const message=String(error).slice(0,2048);
    emit('error',{message});
    terminal={state:'FAILED',error:message};
   }
   require(plain(terminal),'terminal result must be a plain object');
   if(!['COMPLETED','FAILED','CANCELLED'].includes(terminal.state))fail('unknown terminal state: '+String(terminal.state));
   // Honesty: only a completed success may claim real interop. A FAILED or
   // CANCELLED session never does, even on a transport that declares the
   // capability; the declaration stays visible as transport_real_interop.
   result=Object.freeze({state:terminal.state,error:terminal.error??null,origin:terminal.origin??null,observations:terminal.observations??null,evidence_class:terminal.evidence_class??transport.evidence_class,
    source_revision:terminal.source_revision??null,provider_sha256:terminal.provider_sha256??null,
    real_interop:terminal.state==='COMPLETED'&&(terminal.real_interop??transport.real_interop)===true,transport_real_interop:transport.real_interop});
   transition(result.state==='FAILED'?'FAILED':'STOPPED');
   emit('state',{from:'RUNNING',to:state,terminal:result.state,error:result.error,origin:result.origin});
   return {state,result};
  },
  // stop → cancellation request while RUNNING. The bridge cancellation path is
  // the only stop mechanism; there is no kill or interactive intervention.
  stop(){
   if(state!=='RUNNING')return {stopped:false,reason:'session is '+state};
   const requested=transport.cancel();
   emit('stop-requested',{requested:requested!==false});
   return {stopped:true,reason:'cancellation requested through the transport'};
  },
  // Structured inspection of the whole session: state, registrations,
  // deployment, retained events, metrics and error surface.
  inspect(){
   // `events` and the per-kind counters describe the bounded retained VIEW and
   // therefore saturate at EVENT_LIMIT. `emitted_events` is the absolute count
   // for the session, so a wrapped ring is visible instead of silently looking
   // like a session that emitted exactly EVENT_LIMIT events.
   const metrics={events:events.length,emitted_events:emitted,log_events:events.filter(e=>e.kind==='log').length,metric_events:events.filter(e=>e.kind==='metric').length,communication_events:events.filter(e=>e.kind==='communication').length,error_events:events.filter(e=>e.kind==='error').length};
   return Object.freeze({
    schema:SESSION_SCHEMA,session_id:sessionId,state,evidence_class:transport.evidence_class,real_interop:transport.real_interop,
    acceptance:'NOT RUN',
    discovery:discovery?{registrations:discovery.registrations,protocol:discovery.protocol,origin:discovery.origin}:null,
    configuration,deployment,result,metrics,
    ledger_digest:ledger.digest(),ledger_entries:ledger.entries().length,
    events:events.slice(),
   });
  },
  ledger,
 });
}

// ---------------------------------------------------------------------------
// Application instance supervisor (mission §24, S24-02). Start/stop/execution
// semantics over the virtual runtime for the declarative application
// instances of lab/w3-swa-model.mjs createApplicationInstances. Component
// execution is an INJECTED runner — the supervisor owns ordering, the
// requires-DAG admission and rollback, never real processes. Every artifact
// is labelled virtual-runtime: no OS process, container or host authority.
// ---------------------------------------------------------------------------
export const APPLICATION_STATES=Object.freeze(['INSTANTIATED','STARTED','STOPPED','FAILED']);
export const APPLICATION_TRANSITIONS=Object.freeze({
 INSTANTIATED:Object.freeze(['STARTED','FAILED']),
 STARTED:Object.freeze(['STOPPED']),
 STOPPED:Object.freeze([]),
 FAILED:Object.freeze([]),
});
export const APPLICATION_INSTANCE_LIMIT=32; // mirrors SWA_LIMITS.applications
export const APPLICATION_EVENT_LIMIT=1024;

export function createApplicationSupervisor({instances,runner}={}){
 require(plain(instances)&&Array.isArray(instances.instances),'application instances record required');
 require(instances.instances.length<=APPLICATION_INSTANCE_LIMIT,'application instance bound violated');
 require(Array.isArray(instances.startOrder),'application start order required');
 require(plain(runner)&&typeof runner.start==='function'&&typeof runner.stop==='function','runner.start and runner.stop are required');
 const byInstance=new Map();
 for(const instance of instances.instances){
  require(plain(instance)&&token(instance.instanceId)&&instance.instanceId.length>0&&ident(instance.applicationId),'instance identity required');
  require(!byInstance.has(instance.instanceId),'duplicate instance identity: '+instance.instanceId);
  require(Array.isArray(instance.components)&&Array.isArray(instance.requires),'instance component and requires lists required');
  byInstance.set(instance.instanceId,Object.freeze({instanceId:instance.instanceId,applicationId:instance.applicationId,components:Object.freeze([...instance.components]),requires:Object.freeze([...instance.requires])}));
 }
 const instanceOfApplication=new Map([...byInstance.values()].map(i=>[i.applicationId,i.instanceId]));
 for(const applicationId of instances.startOrder)require(instanceOfApplication.has(applicationId),'start order references an unknown application');
 const state=new Map([...byInstance.keys()].map(id=>[id,'INSTANTIATED']));
 const events=[];
 const activeOperations=new Set();
 const startedComponents=new Map([...byInstance.keys()].map(id=>[id,[]]));
 // Retained ordinals are absolute and monotonic, exactly as in
 // createRuntimeSessionManager above: the bounded ring (APPLICATION_EVENT_LIMIT)
 // saturates its ARRAY POSITION once it wraps, so deriving the ordinal from
 // events.length persisted the same ordinal (APPLICATION_EVENT_LIMIT) into
 // every later retained event. The monotonic counter is what gets retained.
 let emitted=0;
 const emit=(event)=>{
  const entry={ordinal:emitted,...JSON.parse(JSON.stringify(event))};
  emitted+=1;
  events.push(entry);
  if(events.length>APPLICATION_EVENT_LIMIT)events.splice(0,events.length-APPLICATION_EVENT_LIMIT);
  return entry;
 };
 const transition=(instanceId,next,from)=>{
  require(APPLICATION_TRANSITIONS[from].includes(next),'refused instance transition '+from+' → '+next);
  state.set(instanceId,next);
 };
 return Object.freeze({
  schema:'zarc-studio.sw-application-supervisor/1',
  scope:'virtual-runtime application semantics over an injected runner; no real processes',
  status(instanceId){
   require(state.has(instanceId),'unknown instance: '+String(instanceId));
   return Object.freeze({instanceId,state:state.get(instanceId),components:[...startedComponents.get(instanceId)]});
  },
  // Start: requires-DAG dependencies must already be STARTED, then every
  // component is started in declared order. Any component failure rolls the
  // already-started components back in reverse order and marks FAILED.
  async start(instanceId){
   require(state.has(instanceId),'unknown instance: '+String(instanceId));
   require(!activeOperations.has(instanceId),'instance '+instanceId+' has an operation in progress');
   const current=state.get(instanceId);
   require(current==='INSTANTIATED','instance '+instanceId+' is '+current+'; only INSTANTIATED instances may start');
   const instance=byInstance.get(instanceId);
   for(const dependency of instance.requires){
    const dependencyInstance=instanceOfApplication.get(dependency);
    require(dependencyInstance!==undefined,'dependency is not an admitted application: '+dependency);
    require(state.get(dependencyInstance)==='STARTED','dependency not started: '+dependency);
   }
   const started=[];
   activeOperations.add(instanceId);
   try{
    for(const componentId of instance.components){
     await runner.start({instanceId,applicationId:instance.applicationId,componentId});
     started.push(componentId);
    }
    startedComponents.set(instanceId,[...instance.components]);
    transition(instanceId,'STARTED',current);
    emit({kind:'instance-started',instanceId,components:[...instance.components]});
    return Object.freeze({state:'STARTED',instanceId,components:[...instance.components]});
   }catch(error){
    for(const componentId of [...started].reverse()){
     try{await runner.stop({instanceId,applicationId:instance.applicationId,componentId});}catch{ /* rollback stays best-effort */ }
    }
    transition(instanceId,'FAILED',current);
    emit({kind:'instance-failed',instanceId,error:String((error&&error.message)??error).slice(0,512),rolledBack:started.length});
    return Object.freeze({state:'FAILED',instanceId,error:String((error&&error.message)??error).slice(0,512),rolledBack:started});
   }finally{activeOperations.delete(instanceId);}
  },
  // Stop: components stop in reverse declared order; dependents stop before
  // their dependencies are the caller's concern (start order is reversed).
  async stop(instanceId){
   require(state.has(instanceId),'unknown instance: '+String(instanceId));
   require(!activeOperations.has(instanceId),'instance '+instanceId+' has an operation in progress');
   const current=state.get(instanceId);
   require(current==='STARTED','instance '+instanceId+' is '+current+'; only STARTED instances may stop');
   const instance=byInstance.get(instanceId);
   const stopped=[];
   activeOperations.add(instanceId);
   try{
    for(const componentId of [...instance.components].reverse()){
     await runner.stop({instanceId,applicationId:instance.applicationId,componentId});
     stopped.push(componentId);
    }
    startedComponents.set(instanceId,[]);
    transition(instanceId,'STOPPED',current);
    emit({kind:'instance-stopped',instanceId,components:stopped});
    return Object.freeze({state:'STOPPED',instanceId,components:stopped});
   }finally{activeOperations.delete(instanceId);}
  },
  inspect(){
   return Object.freeze({
    schema:'zarc-studio.sw-application-supervisor/1',
    instances:[...byInstance.values()].map(instance=>({instanceId:instance.instanceId,applicationId:instance.applicationId,state:state.get(instance.instanceId)})),
    startOrder:[...instances.startOrder],
    events:events.slice(),
   });
  },
 });
}
