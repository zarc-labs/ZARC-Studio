/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Demo C — SDV development lifecycle campaign harness (mission §53).
//
// A runnable, headless end-to-end campaign: software architecture definition →
// typed interfaces → generated bindings (the existing lab/sdv-bindings
// machinery) → sample application → build → virtual ECU configuration →
// deployment to the supported runtime surface → service start → communication
// observation → integration tests → results traced to requirements.
//
// HONESTY BOUNDARY (absolute):
//  - The default transport is the documented loopback FIXTURE. Per mission
//    §25 a mock is never evidence of real runtime integration, so the report
//    carries evidence_class:'FIXTURE' and real_interop:false and every stage
//    says what it proves.
//  - With a real bridge transport (Linux/CI, pinned ZARC checkout) the report
//    carries evidence_class:'REAL-UPSTREAM' — that is the only path that can
//    evidence real interop, and it is recorded as NOT RUN on hosts where the
//    bridge cannot execute.
//  - Nothing here is an acceptance; acceptance stays 'NOT RUN' everywhere.

import {createHash} from 'node:crypto';
import {sortedMemberNames} from '../core/canonical-order.mjs';
import {createRuntimeSessionManager,createMemoryLedger} from './runtime-session-manager.mjs';
import {createTypedCommunication} from './runtime-typed-communication.mjs';
import {createBindingSet} from '../lab/sdv-bindings.mjs';

export const CAMPAIGN_SCHEMA='zarc-studio.demo-c-campaign/1';
export const NATIVE_BUILD_COMMAND='python runtime/bridge.py run --source <ZARC checkout> --commit <40-hex pin> --profile native-service --output <directory>';

const fail=message=>{throw new TypeError(message);};
const require=(ok,message)=>{if(!ok)fail(message);};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const ident=x=>typeof x==='string'&&x.length<=64&&/^[A-Za-z][A-Za-z0-9._-]*$/.test(x);
const canonical=value=>{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+sortedMemberNames(value).map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
 return JSON.stringify(value);
};

// The demo C reference architecture: three virtual ECUs, three services with
// typed publications, one request and one event between them.
export const DEMO_C_ARCHITECTURE=Object.freeze({
 schema:'zarc-studio.demo-c-architecture/1',
 name:'demo-c-sdv-lifecycle',
 ecus:Object.freeze([
  Object.freeze({id:'ecu-front',kind:'sensor-ecu'}),
  Object.freeze({id:'ecu-body',kind:'body-ecu'}),
  Object.freeze({id:'ecu-hpc',kind:'high-performance-computer'}),
 ]),
 services:Object.freeze([
  Object.freeze({id:'vehicle.speed-service',ecu:'ecu-front',
   publications:Object.freeze([{topic:'zarc.demo-c.speed',type:'number'}]),
   requests:Object.freeze([{method:'get-speed'}]),
   events:Object.freeze([{topic:'zarc.demo-c.speed-alert',type:'boolean'}])}),
  Object.freeze({id:'vehicle.body-service',ecu:'ecu-body',
   publications:Object.freeze([{topic:'zarc.demo-c.body-status',type:'integer'}]),
   requests:Object.freeze([]),
   events:Object.freeze([])}),
  Object.freeze({id:'vehicle.hpc-service',ecu:'ecu-hpc',
   publications:Object.freeze([]),
   requests:Object.freeze([]),
   events:Object.freeze([])}),
 ]),
});

function validateArchitecture(architecture){
 require(plain(architecture)&&architecture.schema===DEMO_C_ARCHITECTURE.schema,'architecture schema required');
 require(Array.isArray(architecture.ecus)&&architecture.ecus.length>0&&architecture.ecus.length<=16,'architecture ECU bound violated');
 const ecus=new Set();
 for(const ecu of architecture.ecus){require(plain(ecu)&&ident(ecu.id)&&typeof ecu.kind==='string'&&!ecus.has(ecu.id),'ECU identity required');ecus.add(ecu.id);}
 require(Array.isArray(architecture.services)&&architecture.services.length>0&&architecture.services.length<=16,'service bound violated');
 for(const service of architecture.services){
  require(plain(service)&&ident(service.id)&&ecus.has(service.ecu),'service must name a discovered ECU: '+String(service?.id));
  for(const surface of ['publications','requests','events']){
   require(Array.isArray(service[surface])&&service[surface].length<=16,'service '+surface+' bound violated');
  }
  for(const publication of service.publications)require(ident(publication.topic)&&['integer','number','boolean','string','observation'].includes(publication.type),'publication declaration required');
  for(const request of service.requests)require(ident(request.method),'request declaration required');
  for(const event of service.events)require(ident(event.topic)&&['integer','number','boolean','string','observation'].includes(event.type),'event declaration required');
 }
 return architecture;
}

// Deterministic sample-application script: one speed sample per admitted
// session frame, one alert threshold, one body-status derivation.
const SAMPLE_SPEEDS=Object.freeze([120,140,90]);
const ALERT_THRESHOLD=130;

export async function runDemoCCampaign({transport,ledger=createMemoryLedger(),sessionId='demo-c-session'}={}){
 require(transport&&typeof transport.discover==='function','a session transport is required');
 const stages=[];
 const stage=(id,mission,title,result)=>{stages.push({id,mission,title,...result});return result;};

 // S53-01 software architecture definition.
 const architecture=validateArchitecture(structuredClone(DEMO_C_ARCHITECTURE));
 stage('software-architecture',['S53-01'],'Create a software architecture',{
  status:'PASS',evidence_class:'STUDIO_MODEL',
  detail:architecture.ecus.length+' virtual ECUs, '+architecture.services.length+' services with typed interfaces.',
  evidence:{architecture_sha256:createHash('sha256').update(canonical(architecture),'utf8').digest('hex')},
 });

 // S53-02 typed interfaces.
 const interfaces=architecture.services.map(service=>({
  service:service.id,
  publications:service.publications.map(p=>({topic:p.topic,type:p.type})),
  requests:service.requests.map(r=>({method:r.method})),
  events:service.events.map(e=>({topic:e.topic,type:e.type})),
 }));
 stage('typed-interfaces',['S53-02'],'Define typed interfaces',{
  status:'PASS',evidence_class:'STUDIO_MODEL',
  detail:'Every interface member declares a topic/method and a bounded message type; the session contract validates payloads against the declared type.',
  evidence:{interface_count:interfaces.length},
 });

 // S53-03 generated bindings — the existing sdv-bindings machinery.
 const definitions=[
  {namespace:'demo-c',schemaVersion:1,localId:'speed',sourceId:'vehicle.speed-service',clockDomain:'demo-c.clock',type:'number',unit:'km-per-h',min:0,max:300,staleAfterMs:2000},
  {namespace:'demo-c',schemaVersion:1,localId:'body-status',sourceId:'vehicle.body-service',clockDomain:'demo-c.clock',type:'integer',unit:'1',min:0,max:3,staleAfterMs:2000},
 ];
 const bindings=createBindingSet(definitions);
 const speedBinding=bindings.bind({id:'binding-speed',kind:'virtual-sensor',label:'Demo C speed sensor',
  signal:{namespace:'demo-c',schemaVersion:1,localId:'speed',sourceId:'vehicle.speed-service',clockDomain:'demo-c.clock'},widget:null});
 const gaugeBinding=bindings.bind({id:'binding-speed-gauge',kind:'cockpit-widget',label:'Demo C speed gauge',
  signal:{namespace:'demo-c',schemaVersion:1,localId:'speed',sourceId:'vehicle.speed-service',clockDomain:'demo-c.clock'},
  widget:{type:'gauge',label:'Speed (km/h)'}});
 const bodyBinding=bindings.bind({id:'binding-body',kind:'virtual-sensor',label:'Demo C body status',
  signal:{namespace:'demo-c',schemaVersion:1,localId:'body-status',sourceId:'vehicle.body-service',clockDomain:'demo-c.clock'},widget:null});
 const resolved=bindings.resolve('binding-speed',{value:SAMPLE_SPEEDS[0],quality:'valid'});
 require(resolved.state==='known','generated binding must resolve the first sample');
 stage('generated-bindings',['S53-03'],'Generate supported bindings',{
  status:'PASS',evidence_class:'STUDIO_MODEL',
  detail:bindings.bindings().length+' declarative bindings generated through the existing sdv-bindings machinery (virtual-sensor + cockpit-widget); descriptors only, no runtime IO.',
  evidence:{bindings:bindings.snapshot()},
 });

 // Session manager + typed communication over the injected transport.
 const manager=createRuntimeSessionManager({transport,ledger,sessionId});
 const communication=createTypedCommunication({sessionId,ledger});

 // S53-04 sample application (fixture service implementations).
 const application={speed:SAMPLE_SPEEDS[0],index:0,alerts:0};
 const registrations=[];
 for(const service of architecture.services){
  const surface=interfaces.find(entry=>entry.service===service.id);
  const registration=communication.registerService({
   id:service.id,contract:'zarc-studio.demo-c-service/1',revision:'1.0.0',
   publications:surface.publications.map(p=>p.topic),
   requests:surface.requests.map(r=>({method:r.method,handler:payload=>{
    if(r.method==='get-speed')return {speed:application.speed,unit:'km-per-h'};
    fail('unknown request method: '+r.method);
   }})),
   events:surface.events.map(e=>e.topic),
  });
  require(registration.status==='REGISTERED','sample application registration failed: '+JSON.stringify(registration));
  require(communication.activate(service.id).status==='ACTIVE','sample application activation failed');
  registrations.push(registration);
 }
 stage('sample-application',['S53-04'],'Implement a sample application',{
  status:'PASS',evidence_class:'STUDIO_MODEL',
  detail:registrations.length+' services registered and activated on the session typed-communication surface with deterministic sample behaviour.',
  evidence:{registrations},
 });

 // S53-05 build: deterministic bundle assembly (real, hashed) + honest record
 // that native compilation is Linux/CI-only.
 const bundle={schema:'zarc-studio.demo-c-bundle/1',architecture,interfaces,bindings:bindings.snapshot(),
  application:{script:'sample-speeds',speeds:[...SAMPLE_SPEEDS],alert_threshold:ALERT_THRESHOLD}};
 const bundleText=canonical(bundle);
 const bundleSha256=createHash('sha256').update(bundleText,'utf8').digest('hex');
 stage('build',['S53-05'],'Build the application',{
  status:'PASS',evidence_class:'STUDIO_MODEL',
  detail:'Deterministic model bundle assembled and hashed on this host; not compiled or deployed to the native provider. Native provider execution, when requested, is a separate fixed-profile run.',
  linux_only:{command:NATIVE_BUILD_COMMAND,reason:'runtime/bridge.py requires Linux process-group supervision and a local toolchain'},
  evidence:{bundle_sha256:bundleSha256,bundle_bytes:bundleText.length},
 });

 // S53-06 virtual ECU configuration.
 const virtualEcuConfig=architecture.services.map(service=>({service:service.id,ecu:service.ecu,kind:'virtual'}));
 stage('virtual-ecu-configuration',['S53-06'],'Configure a virtual ECU',{
  status:'PASS',evidence_class:'STUDIO_MODEL',
  detail:virtualEcuConfig.length+' services mapped onto virtual ECUs; every mapping names an architecture ECU.',
  evidence:{mappings:virtualEcuConfig},
 });

 // S53-07 deploy to the supported runtime surface (session manager lifecycle).
 await manager.discover();
 const provider=manager.inspect().discovery.registrations.find(entry=>entry.id==='native-service')??manager.inspect().discovery.registrations[0];
 manager.configure({providerId:provider.id,profile:provider.id});
 await manager.deploy();
 stage('deploy',['S53-07'],'Deploy to the supported ZARC runtime',{
  status:'PASS',evidence_class:transport.real_interop===true?'STUDIO_MODEL':transport.evidence_class,real_interop:false,
  detail:transport.real_interop===true
   ?'Prepared the pinned upstream RuntimeSession configuration; native build and execution occur at start. The generated model bundle is not deployed to the provider.'
   :'Deployed through the documented loopback FIXTURE transport. Per mission §25 this is a development test, NOT evidence of real runtime integration.',
  evidence:{deployment:manager.inspect().deployment,protocol:manager.inspect().discovery.protocol},
 });

 // S53-08 start the service + S53-09 observe communication.
 const frames=[];
 const started=await manager.start({onEvent:event=>{
  if(event.kind==='communication'&&(event.topic==='zarc.runtime.observed-frame'||event.topic==='zarc.runtime.guest-lifecycle'))frames.push(event.payload);
 }});
 require(started.result.state==='COMPLETED','runtime session did not complete: '+JSON.stringify(started.result));
 const runtime=Object.freeze({state:started.result.state,origin:started.result.origin,
  evidence_class:started.result.evidence_class,real_interop:started.result.real_interop===true,
  source_revision:started.result.source_revision,provider_sha256:started.result.provider_sha256});
 stage('service-start',['S53-08'],'Start the supported runtime service',{
  status:'PASS',evidence_class:runtime.evidence_class,real_interop:runtime.real_interop,
  detail:runtime.real_interop
   ?'Executed the pinned upstream native-service profile and verified its retained provider evidence; this is not execution of the generated model application.'
   :'Session completed without native execution attestation; fixture replay is development evidence only.',
  evidence:{...runtime,frames},
 });
 // Drive the sample application per admitted frame and observe the typed
 // communication between the services.
 const bodyReceived=[];
 require(communication.subscribe({service:'vehicle.body-service',topic:'zarc.demo-c.speed',handler:value=>bodyReceived.push(value)}).status==='SUBSCRIBED','body subscription failed');
 const publications=[];
 for(let index=0;index<frames.length;index++){
  application.speed=SAMPLE_SPEEDS[index%SAMPLE_SPEEDS.length];
  const published=communication.publish({from:'vehicle.speed-service',topic:'zarc.demo-c.speed',payload:application.speed,type:'number'});
  require(published.status==='OK','publication refused: '+JSON.stringify(published));
  publications.push(published);
  if(application.speed>ALERT_THRESHOLD){
   const event=communication.deliver({from:'vehicle.speed-service',topic:'zarc.demo-c.speed-alert',payload:true,type:'boolean'});
   require(event.status==='OK','event delivery refused');
   application.alerts++;
  }
  const body=communication.publish({from:'vehicle.body-service',topic:'zarc.demo-c.body-status',payload:index%2,type:'integer'});
  require(body.status==='OK','body publication refused');
 }
 const response=await communication.request({from:'vehicle.hpc-service',to:'vehicle.speed-service',method:'get-speed',payload:0,type:'integer'});
 require(response.status==='OK'&&response.response.speed===application.speed,'request/response mismatch: '+JSON.stringify(response));
 const discoveryAvailable=communication.discover({service:'vehicle.speed-service',contract:'zarc-studio.demo-c-service/1',revision:'1.0.0'});
 require(discoveryAvailable.status==='AVAILABLE','discovery of a registered service failed');
 const discoveryUnknown=communication.discover({service:'vehicle.missing-service'});
 require(discoveryUnknown.status==='UNKNOWN_SERVICE','unknown-service discovery refusal failed');
 stage('service-start-and-communication',['S53-09'],'Observe model communication',{
  status:'PASS',evidence_class:'STUDIO_MODEL',real_interop:false,
  detail:frames.length+' admitted session frames drive an in-process model: '+publications.length+' typed publications delivered; '+application.alerts+' alert events delivered; 1 request/response round trip completed; discovery refusals exercised. These are not native-provider messages.',
  evidence:{frames,publications:publications.length,body_received:bodyReceived.length,response,discovery:discoveryAvailable.status,discovery_refusal:discoveryUnknown.status,alerts:application.alerts},
 });

 // S53-10 debug: structured error propagation drill (fixture; live-runtime
 // debugging is Linux-only through the bridge).
 communication.deactivate('vehicle.speed-service');
 const unavailableRequest=await communication.request({from:'vehicle.hpc-service',to:'vehicle.speed-service',method:'get-speed',payload:0,type:'integer'});
 require(unavailableRequest.status==='UNAVAILABLE','unavailable-service refusal failed');
 communication.activate('vehicle.speed-service');
 const unknownMethod=await communication.request({from:'vehicle.hpc-service',to:'vehicle.speed-service',method:'no-such-method',payload:0,type:'integer'});
 require(unknownMethod.status==='UNKNOWN_METHOD','unknown-method refusal failed');
 stage('debug',['S53-10'],'Debug the application',{
  status:'PASS',evidence_class:'STUDIO_MODEL',real_interop:false,
  detail:'In-process model requests exercise unavailable-service and unknown-method refusals. No native-provider debugger is attached.',
  linux_only:{command:NATIVE_BUILD_COMMAND,reason:'live-runtime debug sessions require the admitted bridge execution path'},
  evidence:{unavailable:unavailableRequest.status,unknown_method:unknownMethod.status,error_events:manager.inspect().metrics.error_events},
 });

 // S53-11 measure runtime behavior (simulated/fixture counters — never
 // physical measurements).
 const sessionInspection=manager.inspect();
 const communicationInspection=communication.inspect();
 stage('measure-runtime-behavior',['S53-11'],'Measure runtime behavior',{
  status:'PASS',evidence_class:'STUDIO_MODEL',
  real_interop:false,
  detail:'Session event counts and in-process model communication counters only; not native timing and not measured physical runtime behavior.',
  evidence:{session_metrics:sessionInspection.metrics,communication_metrics:communicationInspection.metrics,ledger_digest:sessionInspection.ledger_digest},
 });

 // S53-12 integration tests.
 const integrationTests=[
  {name:'session-frames-match-admitted-inventory',pass:frames.length===3&&frames.map(f=>f.guest_epoch).join(',')==='1,2,2'},
  {name:'typed-publications-delivered',pass:bodyReceived.length===frames.length},
  {name:'request-response-completed',pass:response.status==='OK'},
  {name:'discovery-refusal-explicit',pass:discoveryUnknown.status==='UNKNOWN_SERVICE'},
  {name:'generated-binding-resolves',pass:bindings.resolve('binding-speed',{value:120,quality:'valid'}).state==='known'},
  {name:'binding-unknown-sample-stays-unknown',pass:bindings.resolve('binding-speed',null).state==='unknown'},
 ];
 require(integrationTests.every(test=>test.pass),'integration test failed: '+integrationTests.filter(t=>!t.pass).map(t=>t.name).join(', '));
 stage('integration-tests',['S53-12'],'Execute integration tests',{
  status:'PASS',evidence_class:'STUDIO_MODEL',real_interop:false,
  detail:integrationTests.length+' deterministic integration assertions executed over the captured campaign evidence; model assertions are not native-provider tests.',
  evidence:{tests:integrationTests},
 });

 // S53-13 trace results to requirements. The trace stage itself is included
 // in the trace so every §53 inventory item, including S53-13, is traced.
 const traceStage=stage('trace-to-requirements',['S53-13'],'Trace the result to requirements',{
  status:'PASS',evidence_class:'STUDIO_MODEL',
  detail:'Every campaign stage traces to its mission §53 inventory item; fixture evidence is tagged as such and never presented as real interop.',
  evidence:{trace_rows:0},
 });
 const trace=stages.flatMap(entry=>entry.mission.map(mission=>({
  requirement:mission,stage:entry.id,status:entry.status,
  evidence_class:entry.evidence_class??'STUDIO_MODEL',
  evidence:entry.evidence?.bundle_sha256??entry.evidence?.deployment?.deployment_id??null,
 })));
 traceStage.evidence.trace_rows=trace.length;

 communication.close();
 return Object.freeze({
  schema:CAMPAIGN_SCHEMA,
  campaign:'Reference demonstration C — SDV development lifecycle (mission §53)',
  evidence_class:runtime.evidence_class,
  real_interop:runtime.real_interop,
  acceptance:'NOT RUN',
  native_upstream_execution:runtime.real_interop?'EXECUTED VIA BRIDGE':'NOT RUN — Linux/CI only; command: '+NATIVE_BUILD_COMMAND,
  runtime,
  bundle_sha256:bundleSha256,
  stages,trace,
  session:{state:sessionInspection.state,metrics:sessionInspection.metrics,ledger_digest:sessionInspection.ledger_digest,ledger_entries:sessionInspection.ledger_entries},
 });
}