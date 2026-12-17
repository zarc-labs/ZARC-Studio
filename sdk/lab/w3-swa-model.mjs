/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission §24 — Software architecture designer (headless contract).

   A bounded software-architecture document: data types, interfaces with
   methods/properties/events/signals, components with provided/required
   ports and a port-satisfaction rule, applications with a dependency DAG,
   validated state machines, a lifecycle transition table, fixed-period
   scheduling with an honestly-labelled utilization heuristic, resource
   budgets, deployment mappings cross-checked against a domain snapshot CPU
   budget, declarative-only service discovery and bounded communication
   endpoints.

   Everything is declarative: no executable code, no runtime discovery, no
   wall-clock or network access. The scheduling figure is a declared-budget
   utilization heuristic, not a schedulability proof. ZARC contract use is a
   bounded declared subset; OAIF contract use is pending, not claimed. */
import {validate} from './domain.mjs';

const fail=m=>{throw new Error(m)};
const order=(a,b)=>a<b?-1:a>b?1:0;
const ident=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(v);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const positive=v=>typeof v==='number'&&Number.isFinite(v)&&v>0;

export const SWA_PRIMITIVES=Object.freeze(['boolean','integer','float32','float64','string']);
export const SWA_DATA_TYPE_KINDS=Object.freeze(['primitive','enum','array','struct']);
export const SWA_ENDPOINT_KINDS=Object.freeze(['ipc','shared-memory','loopback','file']);
export const SWA_DISCOVERY_MECHANISMS=Object.freeze(['static-config','declared-manifest']);
export const SWA_LIMITS=Object.freeze({dataTypes:64,interfaces:64,components:128,applications:32,contexts:16,tasks:128,
 deployments:128,endpoints:64,discovery:128,maxTypeDepth:4,maxAddressLength:128,maxRateHz:1e6});
export const SWA_SCHEDULING_THRESHOLDS=Object.freeze({high:0.8,exceeded:1.0});

// DAG admission: throws on a cycle; used for application and component edges.
function assertAcyclic(nodes,edges,label){
 const adjacency=new Map(nodes.map(n=>[n,[]]));
 for(const [from,to] of edges)adjacency.get(from).push(to);
 const state=new Map();
 const visit=n=>{
  if(state.get(n)===1)fail(label+' cycle at '+n);
  if(state.get(n)===2)return;
  state.set(n,1);
  for(const m of [...adjacency.get(n)].sort(order))visit(m);
  state.set(n,2);
 };
 for(const n of [...nodes].sort(order))visit(n);
}

export function createSoftwareArchitecture(document,domainSnapshot=null){
 if(!plain(document))fail('Invalid software architecture document');
 if(domainSnapshot!==null)validate(domainSnapshot);
 const {name,dataTypes=[],interfaces=[],components=[],applications=[],stateMachines=[],lifecycle=null,
  executionContexts=[],scheduling=[],resources=[],deployment=[],serviceDiscovery=[],endpoints=[]}=document;
 if(typeof name!=='string'||!name.length||name.length>100)fail('Invalid architecture name');
 for(const list of [dataTypes,interfaces,components,applications,stateMachines,executionContexts,scheduling,resources,deployment,serviceDiscovery,endpoints])
  if(!Array.isArray(list))fail('Invalid document section');
 if(dataTypes.length>SWA_LIMITS.dataTypes||interfaces.length>SWA_LIMITS.interfaces||components.length>SWA_LIMITS.components||
  applications.length>SWA_LIMITS.applications||executionContexts.length>SWA_LIMITS.contexts||scheduling.length>SWA_LIMITS.tasks||
  deployment.length>SWA_LIMITS.deployments||endpoints.length>SWA_LIMITS.endpoints||serviceDiscovery.length>SWA_LIMITS.discovery)
  fail('Document section limit exceeded');

 const warnings=[];
 const uniqueIds=rows=>{
  const seen=new Set();
  for(const r of rows){if(!plain(r)||!ident(r.id)||seen.has(r.id))fail('Invalid or duplicate identity');seen.add(r.id)}
  return new Map(rows.map(r=>[r.id,r]));
 };

 // Data types: primitives, enums, arrays and structs with a bounded nesting
 // depth; every type reference must resolve to a declared type or primitive.
 const typeMap=uniqueIds(dataTypes);
 const resolves=t=>SWA_PRIMITIVES.includes(t)||typeMap.has(t);
 const depthOf=(t,depth=0)=>{
  if(!resolves(t))return depth;
  if(!typeMap.has(t))return depth;
  if(depth>=SWA_LIMITS.maxTypeDepth)fail('Data type nesting exceeds the bounded depth: '+t);
  const d=typeMap.get(t);
  if(d.kind==='array')return depthOf(d.element,depth+1);
  if(d.kind==='struct')return d.fields.reduce((n,f)=>Math.max(n,depthOf(f.type,depth+1)),depth);
  return depth;
 };
 for(const t of dataTypes){
  if(t.kind==='primitive'){if(!SWA_PRIMITIVES.includes(t.type))fail('Unknown primitive data type: '+t.id)}
  else if(t.kind==='enum'){if(!Array.isArray(t.values)||!t.values.length||t.values.some(v=>typeof v!=='string'||!v.length)||new Set(t.values).size!==t.values.length)fail('Invalid enum data type: '+t.id)}
  else if(t.kind==='array'){if(!resolves(t.element))fail('Array element type must resolve: '+t.id)}
  else if(t.kind==='struct'){
   if(!Array.isArray(t.fields)||!t.fields.length||t.fields.some(f=>!plain(f)||!ident(f.name)||!resolves(f.type))||new Set(t.fields.map(f=>f.name)).size!==t.fields.length)fail('Invalid struct data type: '+t.id);
  }else fail('Unknown data type kind: '+t.id);
  depthOf(t.id);
 }

 // Interfaces: methods, properties, events and signals; every referenced data
 // type must resolve so port satisfaction is checkable.
 const interfaceMap=uniqueIds(interfaces);
 for(const i of interfaces){
  if(!Array.isArray(i.methods)||!Array.isArray(i.properties)||!Array.isArray(i.events)||!Array.isArray(i.signals))fail('Invalid interface members: '+i.id);
  for(const m of i.methods){
   if(!ident(m.name)||!Array.isArray(m.in)||m.in.some(t=>!resolves(t))||!(m.out===null||resolves(m.out)))fail('Invalid interface method: '+i.id+'.'+m.name);
  }
  for(const p of i.properties)if(!ident(p.name)||!resolves(p.type)||!['read','read-write'].includes(p.access))fail('Invalid interface property: '+i.id+'.'+p.name);
  for(const e of i.events)if(!ident(e.name)||!(e.payload===null||resolves(e.payload)))fail('Invalid interface event: '+i.id+'.'+e.name);
  for(const s of i.signals)if(!ident(s.name)||!resolves(s.type)||!(s.rateHz===undefined||(positive(s.rateHz)&&s.rateHz<=SWA_LIMITS.maxRateHz)))fail('Invalid interface signal: '+i.id+'.'+s.name);
 }

 // Components: services are components with role 'service'; ports reference
 // declared interfaces and dependencies must resolve without self-reference.
 const componentMap=uniqueIds(components);
 const serviceIds=new Set([...componentMap.values()].filter(c=>c.role==='service').map(c=>c.id));
 for(const c of components){
  if(!['component','service'].includes(c.role))fail('Unknown component role: '+c.id);
  if(!Array.isArray(c.provided)||c.provided.some(p=>!interfaceMap.has(p)))fail('Provided port references an unknown interface: '+c.id);
  if(new Set(c.provided).size!==c.provided.length)fail('Duplicate provided port: '+c.id);
  if(!Array.isArray(c.required))fail('Invalid required ports: '+c.id);
  for(const r of c.required)if(!plain(r)||!interfaceMap.has(r.interface))fail('Required port references an unknown interface: '+c.id);
  if(!Array.isArray(c.dependsOn)||c.dependsOn.some(d=>!componentMap.has(d)||d===c.id))fail('Component dependency must resolve without self-reference: '+c.id);
 }

 // Applications group components declaratively; both application and
 // component dependency graphs must be acyclic.
 const applicationMap=uniqueIds(applications);
 for(const a of applications){
  if(!Array.isArray(a.components)||a.components.some(id=>!componentMap.has(id)))fail('Application references an unknown component: '+a.id);
  if(!Array.isArray(a.requires)||a.requires.some(id=>!applicationMap.has(id)||id===a.id))fail('Application dependency must resolve without self-reference: '+a.id);
 }
 assertAcyclic([...applicationMap.keys()],applications.flatMap(a=>a.requires.map(r=>[a.id,r])),'Application dependency');
 assertAcyclic([...componentMap.keys()],components.flatMap(c=>c.dependsOn.map(d=>[c.id,d])),'Component dependency');

 // Port satisfaction: a required port is satisfied when at least one declared
 // component provides the interface; otherwise it stays unsatisfied.
 const providerOf=new Map();
 for(const c of components)for(const p of c.provided)if(!providerOf.has(p))providerOf.set(p,c.id);
 const portSatisfaction=components.flatMap(c=>c.required.map(r=>({component:c.id,interface:r.interface,
  satisfied:providerOf.has(r.interface),provider:providerOf.get(r.interface)??null})))
  .sort((a,b)=>order(a.component+a.interface,b.component+b.interface));
 for(const p of portSatisfaction)if(!p.satisfied)warnings.push({code:'UNSATISFIED_PORT',component:p.component,interface:p.interface});

 // State machines: validated transitions, determinism and reachability.
 const machineIds=new Set();
 const stateWarnings=[];
 for(const sm of stateMachines){
  if(!ident(sm.id)||machineIds.has(sm.id))fail('Invalid or duplicate state machine identity');
  machineIds.add(sm.id);
  if(!componentMap.has(sm.componentId))fail('State machine references an unknown component: '+sm.id);
  if(!Array.isArray(sm.states)||!sm.states.length||sm.states.some(s=>!ident(s))||new Set(sm.states).size!==sm.states.length)fail('Invalid state machine states: '+sm.id);
  if(!Array.isArray(sm.events)||!sm.events.length||sm.events.some(e=>!ident(e))||new Set(sm.events).size!==sm.events.length)fail('Invalid state machine events: '+sm.id);
  if(!sm.states.includes(sm.initial))fail('Initial state is not declared: '+sm.id);
  if(!Array.isArray(sm.transitions))fail('Invalid state machine transitions: '+sm.id);
  const seen=new Set();
  for(const t of sm.transitions){
   if(!plain(t)||!sm.states.includes(t.from)||!sm.states.includes(t.to)||!sm.events.includes(t.event))fail('Invalid transition: '+sm.id);
   const k=t.from+'|'+t.event;
   if(seen.has(k))fail('Non-deterministic state machine: '+sm.id+' at '+k);
   seen.add(k);
  }
  const reached=new Set([sm.initial]),queue=[sm.initial];
  for(let i=0;i<queue.length;i++)for(const t of sm.transitions)if(t.from===queue[i]&&!reached.has(t.to)){reached.add(t.to);queue.push(t.to)}
  for(const s of sm.states)if(!reached.has(s))stateWarnings.push({code:'UNREACHABLE_STATE',machine:sm.id,state:s});
 }

 // Lifecycle transition table over declared states.
 const lifecycleRows=[];
 if(lifecycle!==null){
  if(!plain(lifecycle)||!Array.isArray(lifecycle.states)||!lifecycle.states.length||lifecycle.states.some(s=>!ident(s))||new Set(lifecycle.states).size!==lifecycle.states.length)fail('Invalid lifecycle table');
  if(!lifecycle.states.includes(lifecycle.initial))fail('Lifecycle initial state is not declared');
  if(!Array.isArray(lifecycle.transitions))fail('Invalid lifecycle transitions');
  for(const t of lifecycle.transitions){
   if(!plain(t)||!lifecycle.states.includes(t.from)||!lifecycle.states.includes(t.to)||!ident(t.trigger))fail('Invalid lifecycle transition');
   lifecycleRows.push({from:t.from,to:t.to,trigger:t.trigger});
  }
  const reached=new Set([lifecycle.initial]),queue=[lifecycle.initial];
  for(let i=0;i<queue.length;i++)for(const t of lifecycle.transitions)if(t.from===queue[i]&&!reached.has(t.to)){reached.add(t.to);queue.push(t.to)}
  for(const s of lifecycle.states)if(!reached.has(s))stateWarnings.push({code:'UNREACHABLE_LIFECYCLE_STATE',machine:'lifecycle',state:s});
 }

 // Fixed-period scheduling: utilization = Σ budgetMs/periodMs per context.
 // This is a declared-budget heuristic, never a schedulability proof.
 const contextMap=uniqueIds(executionContexts);
 for(const c of executionContexts)if(c.policy!=='fixed-period')fail('Only fixed-period execution contexts are admitted: '+c.id);
 const taskIds=new Set();
 for(const t of scheduling){
  if(!ident(t.id)||taskIds.has(t.id)||!contextMap.has(t.contextId))fail('Scheduling task references an unknown or duplicate identity: '+t.id);
  taskIds.add(t.id);
  if(!(positive(t.periodMs))||!(positive(t.budgetMs)&&t.budgetMs<=t.periodMs))fail('Invalid fixed-period task: '+t.id);
 }
 const schedulingRows=[...contextMap.keys()].sort(order).map(contextId=>{
  const tasks=scheduling.filter(t=>t.contextId===contextId);
  const utilization=tasks.reduce((n,t)=>n+t.budgetMs/t.periodMs,0);
  const status=utilization>SWA_SCHEDULING_THRESHOLDS.exceeded?'over':utilization>=SWA_SCHEDULING_THRESHOLDS.high?'high':'ok';
  return {contextId,tasks:tasks.map(t=>t.id).sort(order),taskCount:tasks.length,utilization,status,
   method:'fixed-period utilization heuristic (Σ declared budget per period); not a schedulability proof',provenance:'inferred'};
 }).filter(r=>r.taskCount>0);

 // Resource allocations per context: declared CPU and memory budget units,
 // cross-checked against the summed task budgets of the same context.
 const resourceMap=new Map();
 for(const r of resources){
  if(!ident(r.contextId)||!contextMap.has(r.contextId)||resourceMap.has(r.contextId))fail('Invalid or duplicate resource allocation');
  if(!positive(r.cpuUnits)||!positive(r.memoryUnits))fail('Invalid resource allocation: '+r.contextId);
  resourceMap.set(r.contextId,r);
 }
 for(const row of schedulingRows){
  if(row.status==='high')warnings.push({code:'SCHEDULING_BUDGET_HIGH',context:row.contextId,utilization:row.utilization});
  if(row.status==='over')warnings.push({code:'SCHEDULING_BUDGET_EXCEEDED',context:row.contextId,utilization:row.utilization});
  const alloc=resourceMap.get(row.contextId);
  if(alloc){
   const budgetMs=scheduling.filter(t=>t.contextId===row.contextId).reduce((n,t)=>n+t.budgetMs,0);
   if(budgetMs>alloc.cpuUnits)warnings.push({code:'RESOURCE_BUDGET_EXCEEDED',context:row.contextId});
  }
 }

 // Deployment mappings: contexts mapped to hosts, cross-checked against the
 // domain snapshot CPU budget when a snapshot is supplied. CPU and memory
 // values are declared budget units; no throughput or utilization is inferred.
 const hostCpu=domainSnapshot===null?null:new Map(domainSnapshot.ecus.map(e=>[e.id,e.cpu]));
 const deployedContexts=new Set();
 const deploymentRows=deployment.map(d=>{
  if(!plain(d)||!ident(d.contextId)||!contextMap.has(d.contextId))fail('Deployment references an unknown context');
  if(typeof d.hostId!=='string'||!d.hostId.length)fail('Deployment host identity required');
  if(hostCpu&&!hostCpu.has(d.hostId))fail('Deployment host is not an ECU of the domain snapshot: '+d.hostId);
  deployedContexts.add(d.contextId);
  const alloc=resourceMap.get(d.contextId);
  return {contextId:d.contextId,hostId:d.hostId,cpuUnits:alloc?alloc.cpuUnits:null,provenance:hostCpu?'cross-checked':'unverified'};
 }).sort((a,b)=>order(a.hostId+a.contextId,b.hostId+b.contextId));
 if(hostCpu){
  const loadByHost=new Map();
  for(const d of deploymentRows)loadByHost.set(d.hostId,(loadByHost.get(d.hostId)??0)+(d.cpuUnits??0));
  for(const [hostId,load] of [...loadByHost].sort((a,b)=>order(a[0],b[0])))
   if(load>hostCpu.get(hostId))warnings.push({code:'DEPLOYMENT_CPU_EXCEEDED',host:hostId,allocatedCpuUnits:load,declaredCpu:hostCpu.get(hostId)});
 }
 for(const contextId of [...contextMap.keys()].sort(order))
  if(!deployedContexts.has(contextId))warnings.push({code:'CONTEXT_UNDEPLOYED',context:contextId});

 // Service discovery: declarative configuration only. Every entry stays
 // 'pending-runtime'; no runtime discovery, broker or socket is performed.
 const discoveryRows=serviceDiscovery.map(d=>{
  if(!plain(d)||!ident(d.serviceId)||!serviceIds.has(d.serviceId))warnings.push({code:'DISCOVERY_UNKNOWN_SERVICE',service:d&&typeof d.serviceId==='string'?d.serviceId:null});
  if(!SWA_DISCOVERY_MECHANISMS.includes(d.mechanism))fail('Unknown discovery mechanism');
  return {serviceId:d.serviceId,mechanism:d.mechanism,status:'pending-runtime',provenance:'declared'};
 }).sort((a,b)=>order(a.serviceId,a.mechanism));

 // Bounded communication endpoints bound to declared services.
 const endpointRows=endpoints.map(e=>{
  if(!ident(e.id))fail('Invalid endpoint identity');
  if(!SWA_ENDPOINT_KINDS.includes(e.kind))fail('Unknown endpoint kind');
  if(typeof e.address!=='string'||!e.address.length||e.address.length>SWA_LIMITS.maxAddressLength)fail('Invalid endpoint address');
  return {id:e.id,kind:e.kind,address:e.address,serviceId:e.serviceId,provenance:'declared'};
 });
 const endpointIds=new Set(),endpointAddresses=new Set();
 for(const e of endpointRows){
  if(endpointIds.has(e.id))fail('Duplicate endpoint identity');
  endpointIds.add(e.id);
  const k=e.kind+'|'+e.address;
  if(endpointAddresses.has(k))fail('Duplicate endpoint address');
  endpointAddresses.add(k);
  if(!serviceIds.has(e.serviceId))warnings.push({code:'ENDPOINT_UNKNOWN_SERVICE',endpoint:e.id,serviceId:e.serviceId});
 }

 const rows=table=>[...table.values()].map(r=>JSON.parse(JSON.stringify(r))).sort((a,b)=>order(a.id,b.id));
 return {schema:'zarc-studio.sw-architecture/1',scope:'declarative-sw-architecture',name,
  dataTypes:rows(typeMap),interfaces:rows(interfaceMap),components:rows(componentMap),applications:rows(applicationMap),
  services:[...serviceIds].sort(order),
  stateMachines:JSON.parse(JSON.stringify(stateMachines)).sort((a,b)=>order(a.id,b.id)),
  lifecycle:lifecycle===null?null:{states:[...lifecycle.states],initial:lifecycle.initial,transitions:lifecycleRows.sort((a,b)=>order(a.from+a.to,a.from+a.to+b.trigger))},
  executionContexts:rows(contextMap),scheduling:JSON.parse(JSON.stringify(scheduling)).sort((a,b)=>order(a.contextId,a.id)),
  schedulingRows,resources:JSON.parse(JSON.stringify(resources)).sort((a,b)=>order(a.contextId,b.contextId)),
  deployment:deploymentRows,portSatisfaction,serviceDiscovery:discoveryRows,endpoints:endpointRows.sort((a,b)=>order(a.id,b.id)),
  warnings:warnings.concat(stateWarnings).sort((a,b)=>order(a.code+JSON.stringify(a),b.code+JSON.stringify(b))),
  conformance:Object.freeze({zarc:'bounded-declared-subset',oaif:'pending-not-implemented'}),
  limitations:Object.freeze([
   'Declarative architecture document only: no executable software, code generation or runtime behaviour.',
   'Scheduling utilization is a declared-budget heuristic; no schedulability proof or real-time guarantee.',
   'Service discovery configuration is declarative and pending-runtime; no runtime discovery is performed.',
   'CPU and memory figures are declared budget units; no throughput, utilization or physical measurement is claimed.',
   'OAIF contract use is pending; no approved OAIF contract conformance is claimed.'
  ])};
}

// ---------------------------------------------------------------------------
// Application instance semantics (mission §24, S24-02). Instantiation of the
// declarative application groupings over the virtual runtime: each application
// becomes one instance record with a deterministic component order, and the
// acyclic requires DAG yields a start order with dependencies first. This is
// still pure declarative data: the runtime semantics live in the injected
// supervisor (services/runtime-session-manager.mjs), never here.
// ---------------------------------------------------------------------------
export function createApplicationInstances(architecture){
 if(!plain(architecture)||architecture.schema!=='zarc-studio.sw-architecture/1')fail('Invalid software architecture record');
 const applications=architecture.applications;
 const componentIds=new Set(architecture.components.map(c=>c.id));
 const instances=applications.map(a=>({
  instanceId:'app-instance:'+a.id,applicationId:a.id,
  components:[...a.components].sort(order),requires:[...a.requires].sort(order)
 }));
 for(const i of instances)for(const c of i.components)if(!componentIds.has(c))fail('Instance references an unknown component: '+i.instanceId);
 // Deterministic topological start order over the requires DAG; the DAG was
 // already asserted acyclic at document creation, so this always terminates.
 const placed=new Set();const startOrder=[];
 let progress=true;
 while(startOrder.length<applications.length&&progress){
  progress=false;
  for(const a of [...applications].sort((x,y)=>order(x.id,y.id))){
   if(placed.has(a.id))continue;
   if(a.requires.every(r=>placed.has(r))){placed.add(a.id);startOrder.push(a.id);progress=true;}
  }
 }
 if(startOrder.length!==applications.length)fail('Application requires DAG could not be topologically ordered');
 return {schema:'zarc-studio.sw-application-instances/1',scope:'virtual-runtime-instantiation',
  instances:instances.sort((a,b)=>order(a.instanceId,b.instanceId)),startOrder,
  limitations:Object.freeze([
   'Instances are declarative records over the acyclic requires DAG; execution lives behind an injected runtime runner.',
   'Component order is declared order; no scheduling, timing or process semantics is claimed here.'
  ])};
}

// ---------------------------------------------------------------------------
// Discovery bindings (mission §24, S24-18): the declarative discovery rows and
// their endpoints packaged for the in-process loopback resolution broker
// (services/runtime-typed-communication.mjs). Status stays pending-runtime
// until a live registration resolves it; nothing is resolved here.
// ---------------------------------------------------------------------------
export function discoveryBindings(architecture){
 if(!plain(architecture)||architecture.schema!=='zarc-studio.sw-architecture/1')fail('Invalid software architecture record');
 return architecture.serviceDiscovery.map(d=>({
  serviceId:d.serviceId,mechanism:d.mechanism,status:d.status,
  endpoints:architecture.endpoints.filter(e=>e.serviceId===d.serviceId)
   .map(e=>({id:e.id,kind:e.kind,address:e.address})).sort((a,b)=>order(a.id,b.id))
 })).sort((a,b)=>order(a.serviceId,a.mechanism));
}
