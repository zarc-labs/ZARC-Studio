/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission §23 — Visual E/E architecture designer (headless contract).

   Computed engineering rules over the validated domain snapshot: an E/E
   element taxonomy, sensor/actuator attachment, gateway segment bridging,
   switch fan-out limits, bus-load utilization arithmetic, power-feed chains,
   per-style structural rules for all five admitted architectures, and five
   view projections (logical, physical, network, deployment, functional) of
   one authoritative model.

   This is a declarative virtual design surface only: no wiring, cable
   routing, physical placement, EMC or thermal claims, and no bus
   arbitration or timing simulation. No AUTOSAR or OPC UA conformance is
   claimed; only the bounded declared subset below is modelled. */
import {validate, architectures} from './domain.mjs';
import {inspectArchitecture} from './architecture-model.mjs';

const fail=m=>{throw new Error(m)};
const order=(a,b)=>a<b?-1:a>b?1:0;

/* Every admitted element kind of the E/E designer. ECU_KINDS are roles an
   onboard controller may declare; the remaining kinds are additional
   declared elements attached to the vehicle network. */
export const EE_ELEMENT_KINDS=Object.freeze(['ecu','central-computer','zonal-controller','domain-controller','gateway','switch','sensor','actuator','power-distribution','bus','software-service']);
const ECU_KINDS=Object.freeze(['ecu','central-computer','zonal-controller','domain-controller','gateway','switch']);
// Kinds that only an ECU of the snapshot may declare; gateways and switches
// are onboard network elements and may also be declared as additional elements.
const ECU_ONLY_KINDS=Object.freeze(['ecu','central-computer','zonal-controller','domain-controller']);
const DEVICE_KINDS=Object.freeze(['sensor','actuator']);
const EXTRA_KINDS=Object.freeze(['sensor','actuator','power-distribution','bus','software-service']);
const POWER_CONSUMERS=Object.freeze([...ECU_KINDS,...DEVICE_KINDS]);
const LIMITS=Object.freeze({elements:256,connections:512,traffic:256,minPorts:2,maxPorts:64,maxBytes:65535,maxRateHz:1e6,maxBandwidthBps:1e12});
export const EE_LOAD_THRESHOLDS=Object.freeze({high:0.8,exceeded:1.0});
export const EE_VIEWS=Object.freeze(['logical','physical','network','deployment','functional']);
// Bounded switch-policy vocabulary: VLAN membership, QoS queue reservation and
// time-triggered (TT) cycle fit are declared arithmetic over the declared
// members and the declared bus bandwidth. No arbitration or scheduling is run.
export const EE_SWITCH_POLICY_KINDS=Object.freeze(['vlan','qos','time-triggered']);
export const EE_VLAN_MODES=Object.freeze(['tagged','untagged']);
export const EE_SWITCH_POLICY_LIMITS=Object.freeze({policies:64,vlanMembers:64,vlanId:4094,queues:8,priority:7,streams:64,cycleMs:3600000});

function unionFind(ids){
 const parent=new Map(ids.map(id=>[id,id]));
 const find=x=>{let root=x;while(parent.get(root)!==root)root=parent.get(root);return root};
 const union=(a,b)=>{const ra=find(a),rb=find(b);if(ra!==rb)parent.set(ra,rb)};
 return {find,union};
}
// Connected components of the declared data graph, sorted for determinism.
function segmentsOver(ids,pairs){
 const uf=unionFind(ids);
 for(const [a,b] of pairs)uf.union(a,b);
 const groups=new Map();
 for(const id of ids){const root=uf.find(id);if(!groups.has(root))groups.set(root,[]);groups.get(root).push(id)}
 return [...groups.values()].map(g=>g.sort(order));
}

export function createEeArchitecture({snapshot,elements=[],connections=[],traffic=[],switchPolicies=[]}={}){
 if(!snapshot)fail('Architecture snapshot required');
 validate(snapshot);
 // The authoritative connectivity, dependency and CPU inspection of the same
 // snapshot; every view below projects this one report plus the declared E/E
 // elements, so no view can drift from the authoritative model.
 const report=inspectArchitecture(snapshot);
 if(!Array.isArray(elements)||elements.length>LIMITS.elements)fail('Invalid element declarations');
 if(!Array.isArray(connections)||connections.length>LIMITS.connections)fail('Invalid connection declarations');
 if(!Array.isArray(traffic)||traffic.length>LIMITS.traffic)fail('Invalid traffic declarations');
 if(!Array.isArray(switchPolicies)||switchPolicies.length>EE_SWITCH_POLICY_LIMITS.policies)fail('Invalid switch policy declarations');

 const declared=new Map();
 for(const raw of elements){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))fail('Invalid element declaration');
  if(typeof raw.id!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/.test(raw.id))fail('Invalid element id');
  if(!EE_ELEMENT_KINDS.includes(raw.kind))fail('Unknown E/E element kind: '+raw.kind);
  if(declared.has(raw.id))fail('Duplicate element declaration: '+raw.id);
  declared.set(raw.id,raw);
 }
 const serviceIds=new Set(snapshot.services.map(s=>s.id));
 const rows=[];
 for(const e of [...snapshot.ecus].sort((a,b)=>order(a.id,b.id))){
  const d=declared.get(e.id);
  if(d&&!ECU_KINDS.includes(d.kind))fail('An ECU cannot declare a non-onboard kind: '+e.id);
  if(d&&d.host!==undefined&&d.host!==null)fail('An ECU cannot declare an attachment host: '+e.id);
  if(d&&d.source)fail('Only power distribution may declare a supply source: '+e.id);
  rows.push({id:e.id,name:(d&&typeof d.name==='string'&&d.name.length<=100)?d.name:e.name,kind:(d&&d.kind)||'ecu',
   enabled:e.enabled,xyz:[...e.xyz],host:null,ports:null,source:false,zone:(d&&d.zone)||null,service:null,
   provenance:d?'declared':'inferred'});
  declared.delete(e.id);
 }
 for(const d of [...declared.values()].sort((a,b)=>order(a.id,b.id))){
  if(ECU_ONLY_KINDS.includes(d.kind))fail('This kind requires an ECU declaration: '+d.id);
  if(d.kind==='bus'&&!(typeof d.bandwidthBps==='number'&&Number.isFinite(d.bandwidthBps)&&d.bandwidthBps>0&&d.bandwidthBps<=LIMITS.maxBandwidthBps))fail('Bus requires a declared bandwidth: '+d.id);
  if(d.kind==='switch'){
   if(d.ports!==undefined&&d.ports!==null&&(!Number.isSafeInteger(d.ports)||d.ports<LIMITS.minPorts||d.ports>LIMITS.maxPorts))fail('Invalid switch port count: '+d.id);
  }
  if(d.kind==='software-service'&&!serviceIds.has(d.service))fail('Software service element references an unknown service: '+d.id);
  if(DEVICE_KINDS.includes(d.kind)&&d.host!==undefined&&d.host!==null&&(typeof d.host!=='string'||!d.host.length))fail('Invalid attachment host: '+d.id);
  rows.push({id:d.id,name:typeof d.name==='string'&&d.name.length<=100?d.name:d.id,kind:d.kind,enabled:true,xyz:null,
   host:(DEVICE_KINDS.includes(d.kind)&&d.host!==undefined)?d.host:null,ports:d.ports??null,
   source:d.kind==='power-distribution'?d.source===true:false,zone:typeof d.zone==='string'?d.zone:null,
   service:d.service??null,bandwidthBps:d.kind==='bus'?d.bandwidthBps:null,provenance:'declared'});
 }
 const ids=rows.map(r=>r.id),idSet=new Set(ids),kindOf=new Map(rows.map(r=>[r.id,r.kind])),rowOf=new Map(rows.map(r=>[r.id,r]));

 const dataPairs=[],powerPairs=[],pairCounts=new Map();
 for(const c of connections){
  if(!c||!idSet.has(c.from)||!idSet.has(c.to)||c.from===c.to)fail('Invalid connection endpoint');
  if(!['data','power'].includes(c.kind))fail('Unknown connection kind');
  const k=[c.from,c.to].sort(order).join('|');
  pairCounts.set(k,(pairCounts.get(k)??0)+1);
  if(c.kind==='data')dataPairs.push([c.from,c.to]);else powerPairs.push([c.from,c.to]);
 }
 // Declared snapshot network links are data connectivity between the ECUs.
 for(const l of snapshot.links)if(l.kind==='network')dataPairs.push([l.from,l.to]);

 const segments=segmentsOver(ids,dataPairs);
 const segmentOf=new Map();
 segments.forEach((seg,i)=>seg.forEach(id=>segmentOf.set(id,i)));
 const neighborsOf=id=>{const n=new Set();for(const [a,b] of dataPairs){if(a===id)n.add(b);if(b===id)n.add(a)}return [...n].sort(order)};

 // Attachment: a declared host wins; otherwise a declared data connection or
 // a controller inside the element's segment counts as inferred attachment.
 const attachments=[];
 const controllerKinds=new Set(ECU_KINDS);
 for(const r of rows){
  if(!DEVICE_KINDS.includes(r.kind))continue;
  let mode='none',target=null;
  if(r.host!==null){
   if(!idSet.has(r.host))fail('Unknown attachment host for '+r.id);
   const targetKind=kindOf.get(r.host);
   if(!controllerKinds.has(targetKind))fail('Attachment target must be a controller: '+r.id);
   mode='declared-host';target=r.host;
  }else if(neighborsOf(r.id).length>0){mode='declared-connection';target=neighborsOf(r.id)[0];}
  attachments.push({id:r.id,kind:r.kind,mode,target,provenance:mode==='declared-host'?'declared':'inferred'});
 }

 // Gateway bridging: a gateway bridges as many segments as its neighbours
 // fall into once the gateway itself is removed from the data graph.
 const gatewayBridges=rows.filter(r=>r.kind==='gateway').map(g=>{
  const others=ids.filter(id=>id!==g.id);
  const uf=unionFind(others);
  for(const [a,b] of dataPairs)if(a!==g.id&&b!==g.id)uf.union(a,b);
  const neighbors=neighborsOf(g.id);
  const segs=[...new Set(neighbors.map(id=>uf.find(id)))].sort(order);
  return {gateway:g.id,bridgedSegments:segs.length,neighbors,provenance:'inferred'};
 });

 // Switch rules: fan-out against the declared port count, duplicate declared
 // connections, and the declared VLAN / QoS / time-triggered policies below.
 const switchRules=rows.filter(r=>r.kind==='switch').map(s=>{
  const neighbors=neighborsOf(s.id);
  const duplicates=[...pairCounts.entries()].filter(([k,n])=>n>1&&(k.split('|').includes(s.id))).map(([k])=>k.split('|')).sort(order);
  return {switch:s.id,ports:s.ports,fanout:neighbors.length,neighbors,duplicates,
   oversubscribed:s.ports!==null&&neighbors.length>s.ports,policies:[],provenance:'inferred'};
 });

 // Bus-load arithmetic: utilization = Σ bytes·8·rate(Hz) / bandwidth(bps).
 // Pure declared-traffic arithmetic; no arbitration or timing behaviour.
 const busRows=rows.filter(r=>r.kind==='bus');
 for(const t of traffic){
  if(!t||!idSet.has(t.bus))fail('Traffic references an unknown element');
  if(kindOf.get(t.bus)!=='bus')fail('Traffic target must be a bus: '+t.bus);
  if(!Number.isSafeInteger(t.bytes)||t.bytes<1||t.bytes>LIMITS.maxBytes)fail('Invalid traffic frame size');
  if(typeof t.rateHz!=='number'||!Number.isFinite(t.rateHz)||t.rateHz<=0||t.rateHz>LIMITS.maxRateHz)fail('Invalid traffic rate');
 }
 const busLoads=busRows.map(b=>{
  const rowsOn=traffic.filter(t=>t.bus===b.id);
  const bitsPerSecond=rowsOn.reduce((n,t)=>n+t.bytes*8*t.rateHz,0);
  const utilization=bitsPerSecond/b.bandwidthBps;
  const status=utilization>EE_LOAD_THRESHOLDS.exceeded?'over':utilization>=EE_LOAD_THRESHOLDS.high?'high':'ok';
  return {bus:b.id,bandwidthBps:b.bandwidthBps,messages:rowsOn.length,bitsPerSecond,utilization,status,provenance:'inferred'};
 });

 // Declared switch policies: VLAN membership, QoS queue reservation and
 // time-triggered cycle fit. Every rule is bounded declared arithmetic; a
 // policy that references unknown, non-neighbouring or over-capacity declared
 // data is refused at construction rather than silently tolerated.
 const componentsWithout=exclude=>{
  const uf=unionFind(ids.filter(id=>id!==exclude));
  for(const [a,b] of dataPairs)if(a!==exclude&&b!==exclude)uf.union(a,b);
  return uf.find;
 };
 const policyFields=p=>Object.keys(p).filter(k=>p[k]!==undefined&&p[k]!==null).sort(order);
 const policyWarnings=[];
 const policies=[];
 for(const p of switchPolicies){
  if(!p||typeof p!=='object'||Array.isArray(p))fail('Invalid switch policy declaration');
  if(!idSet.has(p.switch)||kindOf.get(p.switch)!=='switch')fail('A switch policy must target a declared switch element');
  const kinds=policyFields(p).filter(k=>k!=='switch');
  if(kinds.length===0)fail('A switch policy must declare a vlan, qos or time-triggered rule');
  for(const k of kinds)if(!EE_SWITCH_POLICY_KINDS.includes(k))fail('Unknown switch policy kind: '+k);
  const owner=switchRules.find(s=>s.switch===p.switch);
  const neighbours=new Set(neighborsOf(p.switch));
  const busOf=name=>{
   if(!idSet.has(name)||kindOf.get(name)!=='bus')fail('A switch policy bus must be a declared bus element');
   const load=busLoads.find(b=>b.bus===name);
   if(!load)fail('A switch policy bus must carry declared bus-load arithmetic');
   return load;
  };
  if(p.vlan!==undefined&&p.vlan!==null){
   const v=p.vlan;
   if(!v||typeof v!=='object'||Array.isArray(v))fail('Invalid VLAN policy declaration');
   const keys=policyFields(v);
   if(keys.join(',')!=='id,members,mode')fail('A VLAN policy declares exactly id, members and mode');
   if(!Number.isSafeInteger(v.id)||v.id<1||v.id>EE_SWITCH_POLICY_LIMITS.vlanId)fail('Invalid VLAN identifier');
   if(!EE_VLAN_MODES.includes(v.mode))fail('Unknown VLAN mode: '+v.mode);
   if(!Array.isArray(v.members)||v.members.length<1||v.members.length>EE_SWITCH_POLICY_LIMITS.vlanMembers)fail('Invalid VLAN member set');
   const members=[...new Set(v.members)];
   if(members.length!==v.members.length)fail('Duplicate VLAN member declared');
   for(const m of members){
    if(!idSet.has(m))fail('VLAN member is not a declared element');
    if(!neighbours.has(m))fail('A VLAN member must be a direct data neighbour of the switch: '+m);
   }
   members.sort(order);
   // Members that only meet through this switch are bridge-only members.
   const find=componentsWithout(p.switch);
   const bridgeOnly=members.filter(m=>members.every(o=>o===m||find(m)!==find(o)));
   const row={kind:'vlan',switch:p.switch,id:v.id,mode:v.mode,members,bridgeOnly,
    degenerate:members.length<2,provenance:'declared'};
   policies.push(row);owner.policies.push(row);
   if(row.degenerate)policyWarnings.push({code:'VLAN_SINGLE_MEMBER',element:p.switch,vlan:v.id});
  }
  if(p.qos!==undefined&&p.qos!==null){
   const q=p.qos;
   if(!q||typeof q!=='object'||Array.isArray(q))fail('Invalid QoS policy declaration');
   if(policyFields(q).join(',')!=='bus,priorities,queues,reservationBps')fail('A QoS policy declares exactly bus, queues, priorities and reservationBps');
   if(!Number.isSafeInteger(q.queues)||q.queues<1||q.queues>EE_SWITCH_POLICY_LIMITS.queues)fail('Invalid QoS queue count');
   if(!Array.isArray(q.priorities)||q.priorities.length<1)fail('Invalid QoS priority set');
   const priorities=[...new Set(q.priorities)];
   if(priorities.length!==q.priorities.length)fail('Duplicate QoS priority declared');
   for(const n of priorities)if(!Number.isSafeInteger(n)||n<0||n>EE_SWITCH_POLICY_LIMITS.priority)fail('Invalid QoS priority value');
   priorities.sort(order);
   if(priorities.length>q.queues)fail('Declared QoS priorities exceed the switch queue count');
   if(!(typeof q.reservationBps==='number'&&Number.isFinite(q.reservationBps)&&q.reservationBps>0))fail('Invalid QoS reservation');
   const load=busOf(q.bus);
   const availableBps=load.bandwidthBps-load.bitsPerSecond;
   const row={kind:'qos',switch:p.switch,queues:q.queues,priorities,reservationBps:q.reservationBps,bus:q.bus,
    availableBps,satisfied:q.reservationBps<=availableBps,
    share:availableBps>0?q.reservationBps/availableBps:null,provenance:'declared'};
   policies.push(row);owner.policies.push(row);
   if(!row.satisfied)policyWarnings.push({code:'QOS_RESERVATION_UNAVAILABLE',element:p.switch,bus:q.bus,reservationBps:q.reservationBps,availableBps});
  }
  if(p['time-triggered']!==undefined&&p['time-triggered']!==null){
   const t=p['time-triggered'];
   if(!t||typeof t!=='object'||Array.isArray(t))fail('Invalid time-triggered policy declaration');
   if(policyFields(t).join(',')!=='bus,cycleMs,guardMs,offsetMs,streams')fail('A time-triggered policy declares exactly bus, cycleMs, offsetMs, guardMs and streams');
   if(!Number.isSafeInteger(t.cycleMs)||t.cycleMs<=0||t.cycleMs>EE_SWITCH_POLICY_LIMITS.cycleMs)fail('Invalid time-triggered cycle');
   if(!Number.isSafeInteger(t.offsetMs)||t.offsetMs<0||t.offsetMs>=t.cycleMs)fail('Invalid time-triggered offset');
   if(!Number.isSafeInteger(t.guardMs)||t.guardMs<0)fail('Invalid time-triggered guard time');
   if(!Array.isArray(t.streams)||t.streams.length<1||t.streams.length>EE_SWITCH_POLICY_LIMITS.streams)fail('Invalid time-triggered stream set');
   const load=busOf(t.bus);
   let bits=0;
   for(const s of t.streams){
    if(!s||typeof s!=='object'||Array.isArray(s))fail('Invalid time-triggered stream');
    if(policyFields(s).join(',')!=='bytes')fail('A time-triggered stream declares exactly bytes');
    if(!Number.isSafeInteger(s.bytes)||s.bytes<1||s.bytes>LIMITS.maxBytes)fail('Invalid time-triggered frame size');
    bits+=s.bytes*8;
   }
   // Every declared frame is transmitted once per cycle: the occupied time is
   // bits / bandwidth, compared against the declared cycle window.
   const scheduleMs=bits/load.bandwidthBps*1000;
   const occupiedMs=t.offsetMs+scheduleMs;
   const row={kind:'time-triggered',switch:p.switch,bus:t.bus,cycleMs:t.cycleMs,offsetMs:t.offsetMs,guardMs:t.guardMs,
    streams:t.streams.map(s=>({bytes:s.bytes})),bits,scheduleMs,occupiedMs,
    fits:occupiedMs+t.guardMs<=t.cycleMs,utilization:occupiedMs/t.cycleMs,provenance:'declared'};
   policies.push(row);owner.policies.push(row);
   if(!row.fits)policyWarnings.push({code:'TT_CYCLE_OVERSUBSCRIBED',element:p.switch,bus:t.bus,cycleMs:t.cycleMs,occupiedMs:t.occupiedMs+t.guardMs});
  }
 }
 policies.sort((a,b)=>order(a.switch+JSON.stringify(a),b.switch+JSON.stringify(b)));

 // Power feeds: multi-source breadth-first reachability over declared power
 // connections; the chain is the shortest declared feed path to a source.
 const powerSources=new Set(rows.filter(r=>r.source).map(r=>r.id));
 const powerAdj=new Map(rows.map(r=>[r.id,[]]));
 for(const [a,b] of powerPairs){powerAdj.get(a).push(b);powerAdj.get(b).push(a)}
 const parent=new Map(),queue=[];
 for(const s of [...powerSources].sort(order)){parent.set(s,null);queue.push(s)}
 for(let i=0;i<queue.length;i++)for(const n of powerAdj.get(queue[i]))if(!parent.has(n)){parent.set(n,queue[i]);queue.push(n)}
 const powerFeeds=rows.filter(r=>POWER_CONSUMERS.includes(r.kind)).map(r=>{
  if(!parent.has(r.id))return {consumer:r.id,source:null,chain:null,provenance:'inferred'};
  const chain=[];let cur=r.id;while(cur){chain.push(cur);cur=parent.get(cur)}
  return {consumer:r.id,source:chain[chain.length-1],chain,provenance:'inferred'};
 });

 // Per-style structural rules for the five admitted architectures.
 const style=snapshot.architecture;
 const kinds=new Set(rows.map(r=>r.kind));
 const segmentHas=(idx,pred)=>segments[idx].some(id=>pred(kindOf.get(id)));
 const styleViolations=[];
 const isEcuKind=k=>ECU_KINDS.includes(k)&&k!=='gateway'&&k!=='switch';
 if(style==='distributed'){
  for(const k of ['central-computer','zonal-controller','domain-controller'])if(kinds.has(k))styleViolations.push({code:'STYLE_ELEMENT_NOT_ALLOWED',style,element:k});
 }else if(style==='domain'){
  for(const r of rows)if(isEcuKind(r.kind)&&!segmentHas(segmentOf.get(r.id),k=>k==='domain-controller'))styleViolations.push({code:'DOMAIN_UNGROUPED_ECU',style,element:r.id});
  for(const r of rows)if(r.kind==='domain-controller'&&!segments[segmentOf.get(r.id)].some(id=>id!==r.id&&isEcuKind(kindOf.get(id))))styleViolations.push({code:'DOMAIN_EMPTY_CONTROLLER',style,element:r.id});
 }else if(style==='zonal'){
  for(const a of attachments){
   const hostZone=a.mode==='declared-host'?kindOf.get(a.target)==='zonal-controller':segmentHas(segmentOf.get(a.id),k=>k==='zonal-controller');
   if(!hostZone)styleViolations.push({code:'ZONAL_ORPHAN_DEVICE',style,element:a.id});
  }
 }else if(style==='centralized'){
  if(!kinds.has('central-computer'))styleViolations.push({code:'CENTRALIZED_MISSING_HUB',style,element:null});
  for(const r of rows)if(isEcuKind(r.kind)&&!segmentHas(segmentOf.get(r.id),k=>k==='central-computer'))styleViolations.push({code:'CENTRALIZED_UNREACHABLE_ECU',style,element:r.id});
 }else if(style==='hybrid'){
  if(!kinds.has('central-computer')||!kinds.has('zonal-controller'))styleViolations.push({code:'HYBRID_MISSING_ROLE',style,element:null});
 }
 if(!architectures.includes(style))fail('Unknown architecture style');

 const warnings=[];
 for(const a of attachments)if(a.mode==='none')warnings.push({code:'UNATTACHED_DEVICE',element:a.id});
 for(const g of gatewayBridges)if(g.bridgedSegments<2)warnings.push({code:'GATEWAY_SINGLE_SEGMENT',element:g.gateway});
 for(const s of switchRules){
  if(s.oversubscribed)warnings.push({code:'SWITCH_PORT_OVERSUBSCRIBED',element:s.switch});
  for(const d of s.duplicates)warnings.push({code:'SWITCH_DUPLICATE_CONNECTION',element:s.switch,from:d[0],to:d[1]});
 }
 for(const b of busLoads){
  if(b.status==='high')warnings.push({code:'BUS_LOAD_HIGH',element:b.bus,utilization:b.utilization});
  if(b.status==='over')warnings.push({code:'BUS_LOAD_EXCEEDED',element:b.bus,utilization:b.utilization});
 }
 for(const f of powerFeeds)if(f.source===null)warnings.push({code:'NO_POWER_FEED',element:f.consumer});
 for(const w of policyWarnings)warnings.push(w);
 for(const v of styleViolations)warnings.push(v);
 for(const w of report.warnings)warnings.push(w);
 warnings.sort((a,b)=>order(a.code+JSON.stringify(a),b.code+JSON.stringify(b)));

 const copyPolicy=p=>{const c={...p};if(c.members)c.members=[...c.members];if(c.priorities)c.priorities=[...c.priorities];if(c.streams)c.streams=c.streams.map(s=>({...s}));return c};
 // Five views of the same authoritative model.
 const views={
  logical:{schema:'zarc-studio.ee-view/1',view:'logical',
   elements:rows.map(({id,kind,enabled,provenance})=>({id,kind,enabled,provenance})),
   segments:segments.map((seg,i)=>({index:i,members:seg})),
   dependencies:report.dependencies.map(d=>({...d}))},
  physical:{schema:'zarc-studio.ee-view/1',view:'physical',
   positions:rows.filter(r=>r.xyz!==null).map(r=>({id:r.id,xyz:r.xyz,zone:r.zone})),
   powerFeeds:powerFeeds.map(f=>({...f}))},
  network:{schema:'zarc-studio.ee-view/1',view:'network',
   buses:busRows.map(b=>({id:b.id,bandwidthBps:b.bandwidthBps})),
   segments:segments.map((seg,i)=>({index:i,members:seg})),
   busLoads:busLoads.map(b=>({...b})),gatewayBridges:gatewayBridges.map(g=>({...g})),switchRules:switchRules.map(s=>({...s}))},
  deployment:{schema:'zarc-studio.ee-view/1',view:'deployment',
   hosts:report.ecus.map(e=>({id:e.id,enabled:e.enabled,declaredCpu:e.declaredCpu,allocatedCpu:e.allocatedCpu,remainingCpu:e.remainingCpu})),
   services:report.services.map(s=>({id:s.id,host:s.ecu,available:s.available}))},
  functional:{schema:'zarc-studio.ee-view/1',view:'functional',
   functions:report.services.map(s=>({serviceId:s.id,signal:s.signal,unit:s.unit,host:s.ecu,hostKind:kindOf.get(s.ecu),available:s.available})),
   declaredServices:rows.filter(r=>r.kind==='software-service').map(r=>({element:r.id,service:r.service,provenance:'declared'})),
   packages:snapshot.packages.map(p=>({id:p.id,capability:p.capabilities[0]}))}
 };

 return {schema:'zarc-studio.ee-architecture/1',scope:'declared-virtual-design',
  name:snapshot.name,architecture:style,kind:snapshot.kind,
  elements:rows.map(r=>({...r})),connections:connections.map(c=>({...c,provenance:'declared'})),
  attachments:attachments.map(a=>({...a})),gatewayBridges:gatewayBridges.map(g=>({...g})),
  switchRules:switchRules.map(s=>({...s,policies:s.policies.map(copyPolicy)})),
  switchPolicies:policies.map(copyPolicy),busLoads:busLoads.map(b=>({...b})),powerFeeds:powerFeeds.map(f=>({...f})),
  styleViolations:styleViolations.map(v=>({...v})),views,warnings,
  conformance:Object.freeze({autosar:'not-claimed',opcua:'not-claimed'}),
  limitations:Object.freeze([
   'Declarative virtual design only: no wiring, cable routing, physical placement, EMC or thermal claims.',
   'Bus load is declared traffic arithmetic (Σ bytes·8·rate / bandwidth); no bus arbitration, scheduling or timing simulation.',
   'Switch rules cover fan-out, duplicate-connection checks and declared VLAN/QoS/time-triggered arithmetic; no bus arbitration, scheduling or timing simulation is run and no real-time conformance is claimed.',
   'No AUTOSAR or OPC UA conformance is claimed; only the bounded declared subset is modelled.'
  ])};
}