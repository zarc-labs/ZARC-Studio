/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Typed communication surface over the runtime service-session contract
// (mission §25: typed communication, publication/subscription, request/
// response, event delivery, service registration/discovery/lifecycle).
//
// This is a STUDIO SESSION CONTRACT, not a new normative authority: messages
// carry schema zarc-studio.runtime-session-message/1 and the session schema
// zarc-studio.runtime-service-session/1. The discovery/refusal vocabulary
// (UNKNOWN_SERVICE, UNSUPPORTED_REVISION, UNAVAILABLE, DUPLICATE_REGISTRATION)
// deliberately mirrors the OAIF draft D05 service-discovery vectors so the
// surface aligns with the OAIF review direction — OAIF drafts are REVIEW_ONLY
// and unapproved (mission §26), so this alignment is a design reference, never
// an admission.
//
// ZARC-native typed contracts are reused from contracts/zarc-interfaces/
// (provider-protocol.json for protocol negotiation vocabulary); no new
// interface package is published here.
//
// Everything is fail-closed: unknown topics, services, methods and type
// mismatches are refused results, never silent drops or inferred defaults.

import {createHash} from 'node:crypto';
import {MESSAGE_SCHEMA as SESSION_MESSAGE_SCHEMA} from './runtime-session-manager.mjs';

export const MESSAGE_SCHEMA=SESSION_MESSAGE_SCHEMA;

export const REGISTRATION_STATES=Object.freeze(['REGISTERED','ACTIVE','UNAVAILABLE','DEREGISTERED']);
export const MESSAGE_TYPES=Object.freeze(['integer','number','boolean','string','observation']);
export const MESSAGE_KINDS=Object.freeze(['publication','response','event']);
export const LIMITS=Object.freeze({services:64,topics_per_service:64,requests_per_service:64,subscribers_per_topic:64,payload_bytes:16384,ledger_events:512});

const fail=message=>{throw new TypeError(message);};
const require=(ok,message)=>{if(!ok)fail(message);};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const ident=x=>typeof x==='string'&&x.length<=64&&/^[A-Za-z][A-Za-z0-9._-]*$/.test(x);
const contractId=x=>typeof x==='string'&&x.length<=64&&/^[A-Za-z][A-Za-z0-9._-]*\/[A-Za-z0-9._-]*$/.test(x);
const semver=x=>typeof x==='string'&&/^\d+\.\d+\.\d+$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);

function boundedPayload(value){
 const text=JSON.stringify(value??null);
 if(typeof text!=='string'||text.length>LIMITS.payload_bytes)fail('payload exceeds the bounded serialization limit');
 return JSON.parse(text);
}

function typedMatches(type,value){
 switch(type){
  case 'integer':return Number.isSafeInteger(value);
  case 'number':return typeof value==='number'&&Number.isFinite(value);
  case 'boolean':return typeof value==='boolean';
  case 'string':return typeof value==='string'&&value.length>0&&value.length<=4096;
  case 'observation':return plain(value)&&typeof value.sequence==='number'&&typeof value.guest_epoch==='number';
  default:return false;
 }
}

export function createTypedCommunication({sessionId='runtime-session',ledger=null}={}){
 require(ident(sessionId),'session id required');
 const services=new Map();
 const subscriptions=new Map(); // topic → [{service, handler}]
 let sequence=0,closed=false;
 const metrics={publications:0,deliveries:0,requests:0,responses:0,errors:0,events:0};
 const record=event=>{
  metrics.events=(metrics.events??0)+1;
  ledger?.append({session:sessionId,kind:'communication',...event});
 };
 const envelope=kind=>({schema:MESSAGE_SCHEMA,session_id:sessionId,kind,sequence:sequence++,correlation_id:createHash('sha256').update(sessionId+':'+sequence,'utf8').digest('hex').slice(0,16)});

 return Object.freeze({
  schema:MESSAGE_SCHEMA,
  session_id:sessionId,
  // Service registration with a persisted lifecycle state machine.
  registerService({id,contract,revision,publications=[],requests=[],events=[]}={}){
   require(!closed,'session is closed');
   require(ident(id)&&contractId(contract)&&semver(revision),'service identity, contract and revision required');
   for(const list of [publications,requests,events])require(Array.isArray(list)&&list.length<=LIMITS.topics_per_service,'service surface bound violated');
   if(services.has(id)){
    record({status:'DUPLICATE_REGISTRATION',service:id});
    return {status:'DUPLICATE_REGISTRATION',service:id};
   }
   if(services.size>=LIMITS.services)fail('service registry limit exceeded');
   const registration=Object.freeze({
    id,contract,revision,
    publications:Object.freeze([...publications]),
    requests:Object.freeze(requests.map(entry=>{require(plain(entry)&&ident(entry.method)&&typeof entry.handler==='function','request binding requires method and handler');return Object.freeze({method:entry.method,handler:entry.handler});})),
    events:Object.freeze([...events]),
    state:'REGISTERED',
   });
   services.set(id,registration);
   record({status:'REGISTERED',service:id,contract,revision,publications:registration.publications.length,requests:registration.requests.length,events:registration.events.length});
   return {status:'REGISTERED',service:id,state:'REGISTERED'};
  },
  activate(id){
   const registration=services.get(id);
   require(registration,'unknown service: '+id);
   services.set(id,{...registration,state:'ACTIVE'});
   record({status:'ACTIVE',service:id});
   return {status:'ACTIVE',service:id};
  },
  deactivate(id){
   const registration=services.get(id);
   require(registration,'unknown service: '+id);
   services.set(id,{...registration,state:'UNAVAILABLE'});
   record({status:'UNAVAILABLE',service:id});
   return {status:'UNAVAILABLE',service:id};
  },
  deregister(id){
   const registration=services.get(id);
   require(registration,'unknown service: '+id);
   services.delete(id);
   for(const [topic,list] of subscriptions)subscriptions.set(topic,list.filter(entry=>entry.service!==id));
   record({status:'DEREGISTERED',service:id});
   return {status:'DEREGISTERED',service:id};
  },
  // Service discovery over the registered surface with explicit refusals.
  discover({service,contract=null,revision=null}={}){
   require(!closed,'session is closed');
   const registration=services.get(service);
   if(!registration)return {status:'UNKNOWN_SERVICE',service,registrations:[]};
   if(contract!==null&&registration.contract!==contract)return {status:'UNSUPPORTED_CONTRACT',service,registrations:[]};
   if(revision!==null&&registration.revision!==revision)return {status:'UNSUPPORTED_REVISION',service,registrations:[]};
   if(registration.state!=='REGISTERED'&&registration.state!=='ACTIVE')return {status:'UNAVAILABLE',service,registrations:[{id:registration.id,state:registration.state}]};
   return {status:'AVAILABLE',service,registrations:[{id:registration.id,contract:registration.contract,revision:registration.revision,state:registration.state,publications:[...registration.publications],events:[...registration.events]}]};
  },
  subscribe({service,topic,handler}={}){
   require(!closed,'session is closed');
   require(ident(service)&&ident(topic)&&typeof handler==='function','subscription identity, topic and handler required');
   const registration=services.get(service);
   require(registration,'unknown service: '+service);
   // A subscriber may listen to any topic any registered service declares;
   // governance stays on the publishing side. Unknown topics are refused.
   const declared=[...services.values()].some(entry=>entry.publications.includes(topic)||entry.events.includes(topic));
   require(declared,'topic is not declared by any registered service: '+topic);
   const list=subscriptions.get(topic)??[];
   require(list.length<LIMITS.subscribers_per_topic,'subscriber limit exceeded');
   require(!list.some(entry=>entry.service===service),'service already subscribed to topic');
   subscriptions.set(topic,[...list,{service,handler}]);
   record({status:'SUBSCRIBED',service,topic});
   return {status:'SUBSCRIBED',service,topic};
  },
  // Publication and subscription with typed payload validation.
  publish({from,topic,payload,type='observation'}={}){
   require(!closed,'session is closed');
   require(ident(from)&&ident(topic),'publisher and topic required');
   require(MESSAGE_TYPES.includes(type),'unknown message type: '+String(type));
   const registration=services.get(from);
   require(registration,'unknown publisher: '+from);
   require(registration.publications.includes(topic),'publisher does not declare the topic: '+topic);
   const value=boundedPayload(payload);
   require(typedMatches(type,value),'payload does not match the declared message type '+type);
   const message={...envelope('publication'),topic,payload:value,type,from};
   const delivered=[];
   for(const entry of subscriptions.get(topic)??[]){
    try{entry.handler(value,message);delivered.push(entry.service);}catch{metrics.errors++;}
   }
   metrics.publications++;
   record({status:'PUBLISHED',from,topic,type,delivered:delivered.length});
   return {status:'OK',correlation_id:message.correlation_id,delivered};
  },
  // Event delivery: services emit declared event topics to event subscribers.
  deliver({from,topic,payload,type='observation'}={}){
   require(!closed,'session is closed');
   require(ident(from)&&ident(topic),'emitter and topic required');
   const registration=services.get(from);
   require(registration,'unknown emitter: '+from);
   require(registration.events.includes(topic),'emitter does not declare the event topic: '+topic);
   const value=boundedPayload(payload);
   require(typedMatches(type,value),'payload does not match the declared message type '+type);
   const message={...envelope('event'),topic,payload:value,type,from};
   const delivered=[];
   for(const entry of subscriptions.get(topic)??[]){
    try{entry.handler(value,message);delivered.push(entry.service);}catch{metrics.errors++;}
   }
   // `metrics.events` counts retained ledger events and record() below already
   // advances it once per event; advancing it here as well double-counted every
   // delivery relative to every other surface. `metrics.deliveries` counts
   // delivered event messages, mirroring how `metrics.publications` counts
   // publications; it was declared and exposed but never incremented, so it
   // reported 0 for any number of real deliveries.
   metrics.deliveries+=1;
   record({status:'EVENT_DELIVERED',from,topic,type,delivered:delivered.length});
   return {status:'OK',correlation_id:message.correlation_id,delivered};
  },
  // Request and response with correlation and an explicit deadline refusal.
  async request({from,to,method,payload,type='observation',deadline_ms=1000}={}){
   require(!closed,'session is closed');
   require(ident(from)&&ident(to)&&ident(method),'request identity required');
   require(Number.isSafeInteger(deadline_ms)&&deadline_ms>0&&deadline_ms<=60000,'deadline bound violated');
   require(MESSAGE_TYPES.includes(type),'unknown message type: '+String(type));
   const target=services.get(to);
   if(!target)return {status:'UNKNOWN_SERVICE',to};
   if(target.state!=='REGISTERED'&&target.state!=='ACTIVE')return {status:'UNAVAILABLE',to};
   const binding=target.requests.find(entry=>entry.method===method);
   if(!binding)return {status:'UNKNOWN_METHOD',to,method};
   const value=boundedPayload(payload);
   require(typedMatches(type,value),'payload does not match the declared message type '+type);
   const message={...envelope('publication'),topic:'request:'+method,payload:value,type,from,to,method};
   metrics.requests++;
   record({status:'REQUEST',from,to,method});
   let deadlineTimer=null;
   try{
    const response=await Promise.race([
     Promise.resolve(binding.handler(value,message)),
     new Promise((_,reject)=>{deadlineTimer=setTimeout(()=>reject(new Error('deadline exceeded')),deadline_ms);}),
    ]);
    const bounded=boundedPayload(response);
    metrics.responses++;
    record({status:'RESPONSE',from,to,method});
    return {status:'OK',correlation_id:message.correlation_id,response:bounded};
   }catch(error){
    metrics.errors++;
    const expired=String(error.message).includes('deadline exceeded');
    record({status:expired?'DEADLINE_EXCEEDED':'REQUEST_FAILED',from,to,method});
    return {status:expired?'DEADLINE_EXCEEDED':'REQUEST_FAILED',correlation_id:message.correlation_id,error:String(error.message).slice(0,512)};
   }finally{
    // The deadline timer never outlives the request: clearing it keeps the
    // event loop free of the (up to 60 s) pending timeout on the resolved path.
    if(deadlineTimer!==null)clearTimeout(deadlineTimer);
   }
  },
  close(){
   if(closed)return {status:'ALREADY_CLOSED'};
   closed=true;
   services.clear();subscriptions.clear();
   record({status:'CLOSED'});
   return {status:'CLOSED'};
  },
  inspect(){
   return Object.freeze({
    schema:MESSAGE_SCHEMA,session_id:sessionId,closed,
    services:[...services.values()].map(({requests,handler,...entry})=>({...entry,requests:requests.map(({method})=>method)})),
    topics:[...subscriptions.keys()],
    metrics:{...metrics},sequence,
    ledger_digest:ledger?.digest()??null,
   });
  },
 });
}

// ---------------------------------------------------------------------------
// In-process loopback discovery broker (mission §24, S24-18). Resolves the
// declarative discovery entries of lab/w3-swa-model.mjs discoveryBindings
// against the LIVE typed-communication registry: an entry whose service is
// registered and available leaves pending-runtime as RESOLVED with its
// declared endpoints; anything else stays PENDING_RUNTIME with an explicit
// reason. The broker is loopback-only: no socket, no network, no host
// authority — declared addresses are records, never dialled.
// ---------------------------------------------------------------------------
export const DISCOVERY_STATES=Object.freeze(['PENDING_RUNTIME','RESOLVED']);
export const DISCOVERY_MECHANISMS=Object.freeze(['static-config','declared-manifest']);

export function createLoopbackDiscoveryBroker({typed,bindings=[],ledger=null}={}){
 require(plain(typed)&&typeof typed.discover==='function'&&typeof typed.registerService==='function','typed communication surface required');
 require(Array.isArray(bindings)&&bindings.length<=LIMITS.services,'discovery binding bound violated');
 const record=event=>{ledger?.append({session:'discovery-broker',kind:'discovery',...event});};
 const resolutions=new Map();
 const resolveEntry=(binding)=>{
  require(plain(binding)&&ident(binding.serviceId),'discovery binding requires a service identity');
  require(DISCOVERY_MECHANISMS.includes(binding.mechanism),'unknown discovery mechanism: '+String(binding.mechanism));
  const endpoints=Array.isArray(binding.endpoints)?binding.endpoints:[];
  require(endpoints.length<=LIMITS.topics_per_service,'endpoint bound violated');
  for(const endpoint of endpoints){
   require(plain(endpoint)&&ident(endpoint.id)&&typeof endpoint.address==='string'&&endpoint.address.length<=LIMITS.payload_bytes,'endpoint entries must be bounded records');
  }
  const found=typed.discover({service:binding.serviceId});
  let resolution;
  if(found.status==='AVAILABLE'){
   resolution=Object.freeze({serviceId:binding.serviceId,mechanism:binding.mechanism,status:'RESOLVED',
    endpoints:Object.freeze(endpoints.map(endpoint=>Object.freeze({id:endpoint.id,kind:typeof endpoint.kind==='string'?endpoint.kind:null,address:endpoint.address}))),
    registration:found.registrations[0]});
  }else{
   resolution=Object.freeze({serviceId:binding.serviceId,mechanism:binding.mechanism,status:'PENDING_RUNTIME',reason:found.status});
  }
  resolutions.set(binding.serviceId,resolution);
  record({status:'DISCOVERY_'+resolution.status,service:binding.serviceId,mechanism:binding.mechanism,reason:resolution.reason??null});
  return resolution;
 };
 return Object.freeze({
  schema:'zarc-studio.sw-discovery-broker/1',
  scope:'in-process loopback resolution of declared discovery entries; no sockets, no network',
  resolve(binding){return resolveEntry(binding);},
  resolveAll(){return bindings.map(resolveEntry);},
  status(serviceId){
   require(ident(serviceId),'service identity required');
   const resolution=resolutions.get(serviceId);
   return resolution??{serviceId,status:'PENDING_RUNTIME',reason:'NOT_QUERIED'};
  },
  inspect(){
   return Object.freeze({
    schema:'zarc-studio.sw-discovery-broker/1',
    resolutions:[...resolutions.values()],
    metrics:{resolved:[...resolutions.values()].filter(r=>r.status==='RESOLVED').length,pending:[...resolutions.values()].filter(r=>r.status==='PENDING_RUNTIME').length},
   });
  },
 });
}
