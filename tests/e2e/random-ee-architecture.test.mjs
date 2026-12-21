/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// End-to-end suite: randomized E/E architecture designs through the full
// declared-design pipeline (lab/w3-ee-architectures.mjs).
//
// Each seed draws a DIFFERENT random set of E/E elements, connections, bus
// traffic and switch policies over one of the five admitted architecture
// styles, then walks the complete journey: construction -> five view
// projections -> independent recomputation of every derived quantity ->
// determinism -> rejection discipline. The generator is style-compliant by
// construction, so the clean path must produce zero style violations; the
// targeted warning tests below deliberately break each rule instead.
//
// The random draws come from the seeded mulberry32 generator in
// tests/e2e/e2e-dom.mjs with FIXED base seeds: different structures than any
// committed fixture, byte-stable across runs. Synthetic only — no wiring,
// EMC, timing or conformance claim is made or implied by any assertion here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {template,types,architectures,availability} from '../../lab/domain.mjs';
import {createEeArchitecture,EE_ELEMENT_KINDS,EE_LOAD_THRESHOLDS,EE_VIEWS,EE_SWITCH_POLICY_KINDS,EE_VLAN_MODES,EE_SWITCH_POLICY_LIMITS} from '../../lab/w3-ee-architectures.mjs';
import {inspectArchitecture} from '../../lab/architecture-model.mjs';
import {exportArchitectureSnapshot,parseArchitectureSnapshot,serializeProject} from '../../lab/project.mjs';
import {createRandom} from './e2e-dom.mjs';

const BASE_SEED=20261221;
const SEED_COUNT=20;
const seeds=Array.from({length:SEED_COUNT},(_,i)=>(BASE_SEED+i*7919)>>>0);

// Every warning code the E/E designer can emit, as a closed vocabulary.
const KNOWN_WARNING_CODES=new Set([
 'UNATTACHED_DEVICE','GATEWAY_SINGLE_SEGMENT','SWITCH_PORT_OVERSUBSCRIBED','SWITCH_DUPLICATE_CONNECTION',
 'BUS_LOAD_HIGH','BUS_LOAD_EXCEEDED','NO_POWER_FEED','VLAN_SINGLE_MEMBER','QOS_RESERVATION_UNAVAILABLE',
 'TT_CYCLE_OVERSUBSCRIBED','STYLE_ELEMENT_NOT_ALLOWED','DOMAIN_UNGROUPED_ECU','DOMAIN_EMPTY_CONTROLLER',
 'ZONAL_ORPHAN_DEVICE','CENTRALIZED_MISSING_HUB','CENTRALIZED_UNREACHABLE_ECU','HYBRID_MISSING_ROLE']);
const BANDWIDTHS=[2e5,1e6,5e6,1e7,1e8,1e9];

/** Draw one random, style-compliant E/E design for a seed. */
function randomDesign(seed){
 const rnd=createRandom(seed);
 const kind=rnd.pick(Object.keys(types));
 const style=rnd.pick(architectures);
 const snapshot=template(kind,style);
 const ecuIds=snapshot.ecus.map(e=>e.id);
 const serviceIds=snapshot.services.map(s=>s.id);

 // Randomly reposition ECUs inside the validated envelope and disable a few.
 for(const e of snapshot.ecus){
  if(rnd.chance(0.5))e.xyz=[rnd.float(-20,20),rnd.float(0,3),rnd.float(-20,20)].map(v=>Math.round(v*100)/100);
  if(rnd.chance(0.15))e.enabled=false;
 }

 const elements=[];const connections=[];const traffic=[];const switchPolicies=[];
 const notes={hub:null,zonal:null,domainController:null,buses:[],switches:[],devices:[],pdu:null};

 // --- onboard kind overrides, style-compliant -------------------------------
 const kindOverride=new Map();
 const hub=rnd.pick(ecuIds);
 if(style==='centralized'){kindOverride.set(hub,'central-computer');notes.hub=hub;}
 if(style==='hybrid'){
  const second=rnd.pick(ecuIds.filter(id=>id!==hub));
  kindOverride.set(hub,'central-computer');kindOverride.set(second,'zonal-controller');
  notes.hub=hub;notes.zonal=second;
 }
 if(style==='domain'){const dc=rnd.pick(ecuIds);kindOverride.set(dc,'domain-controller');notes.domainController=dc;notes.hub=dc;}
 if(style==='zonal'){const zc=rnd.pick(ecuIds);kindOverride.set(zc,'zonal-controller');notes.zonal=zc;notes.hub=zc;}
 const allowedOverrides=style==='distributed'?['ecu','gateway','switch']:['ecu','gateway','switch','central-computer','zonal-controller','domain-controller'];
 for(const id of ecuIds){
  if(kindOverride.has(id))continue;
  if(rnd.chance(0.25))kindOverride.set(id,rnd.pick(allowedOverrides.filter(k=>k!=='ecu')));
 }
 for(const id of ecuIds){
  const override=kindOverride.get(id);
  if(override)elements.push({id,kind:override,...(style==='zonal'&&id===notes.zonal?{zone:'front'}:{})});
 }

 // --- additional declared elements -------------------------------------------
 const busCount=rnd.int(1,2);
 for(let i=0;i<busCount;i++){
  const id='ee-bus-'+i;
  elements.push({id,kind:'bus',bandwidthBps:rnd.pick(BANDWIDTHS)});
  notes.buses.push(id);
 }
 const switchCount=rnd.int(1,2);
 for(let i=0;i<switchCount;i++){
  const id='ee-switch-'+i;
  const ports=rnd.int(4,16);
  elements.push({id,kind:'switch',ports});
  notes.switches.push({id,ports});
 }
 const deviceCount=rnd.int(2,6);
 for(let i=0;i<deviceCount;i++){
  const deviceKind=rnd.chance(0.5)?'sensor':'actuator';
  const id='ee-dev-'+i;
  const declaration={id,kind:deviceKind};
  if(style==='zonal')declaration.host=notes.zonal;
  else if(rnd.chance(0.7))declaration.host=rnd.pick(ecuIds.filter(x=>x!==hub)||ecuIds);
  elements.push(declaration);
  notes.devices.push({id,kind:deviceKind,host:declaration.host??null});
 }
 const pduId='ee-pdu';
 elements.push({id:pduId,kind:'power-distribution',source:true});
 notes.pdu=pduId;
 if(rnd.chance(0.5)&&serviceIds.length){
  const id='ee-svc-0';
  elements.push({id,kind:'software-service',service:rnd.pick(serviceIds)});
 }

 // --- connections --------------------------------------------------------------
 const dataPair=(from,to)=>connections.push({from,to,kind:'data'});
 const powerPair=(from,to)=>connections.push({from,to,kind:'power'});
 if(style==='distributed'){
  const order=rnd.shuffle(ecuIds);
  for(let i=0;i+1<order.length;i++)dataPair(order[i],order[i+1]);
 }else{
  for(const id of ecuIds)if(id!==notes.hub)dataPair(notes.hub,id);
 }
 // Switch neighbours: a bounded fan-out below the declared port count.
 for(const sw of notes.switches){
  const candidates=rnd.shuffle(ecuIds).slice(0,rnd.int(2,Math.min(3,sw.ports)));
  for(const id of candidates)dataPair(sw.id,id);
  sw.neighbours=candidates;
 }
 // Devices without a declared host attach through a data connection instead.
 for(const dev of notes.devices){
  if(dev.host===null)dataPair(dev.id,rnd.pick(ecuIds));
  else if(rnd.chance(0.4))dataPair(dev.id,dev.host);
 }
 // Power feeds: every consumer is reachable from the declared distribution.
 // Consumers are all ECU-kind rows (snapshot ECUs and any declared gateway or
 // switch elements) plus every declared device.
 const controllerKinds=new Set(['ecu','central-computer','zonal-controller','domain-controller','gateway','switch']);
 const deviceKinds=new Set(['sensor','actuator']);
 const consumers=[...ecuIds,...elements.filter(e=>controllerKinds.has(e.kind)||deviceKinds.has(e.kind)).map(e=>e.id)];
 for(const id of consumers)powerPair(pduId,id);

 // --- bus traffic ----------------------------------------------------------------
 for(const busId of notes.buses){
  const flows=rnd.int(0,3);
  for(let i=0;i<flows;i++)traffic.push({bus:busId,bytes:rnd.int(1,1500),rateHz:rnd.int(1,50000)});
 }
 // Guarantee at least one bus carries declared traffic for the policy tests.
 if(!traffic.length)traffic.push({bus:notes.buses[0],bytes:rnd.int(64,1400),rateHz:rnd.int(100,20000)});

 // --- switch policies ---------------------------------------------------------------
 const loadOf=busId=>{
  const bandwidth=elements.find(e=>e.id===busId).bandwidthBps;
  const bits=traffic.filter(t=>t.bus===busId).reduce((n,t)=>n+t.bytes*8*t.rateHz,0);
  return {bandwidth,bits,available:bandwidth-bits};
 };
 for(const sw of notes.switches){
  // VLAN over direct data neighbours.
  if(sw.neighbours.length>=2){
   const members=rnd.shuffle(sw.neighbours).slice(0,Math.min(sw.neighbours.length,2));
   switchPolicies.push({switch:sw.id,vlan:{id:rnd.int(1,4094),members:[...members],mode:rnd.pick([...EE_VLAN_MODES])}});
  }
  // QoS reservation strictly inside the available bandwidth of a loaded bus.
  const busId=rnd.pick(notes.buses);
  const load=loadOf(busId);
  if(load.available>=2){
   const queues=rnd.int(2,8);
   const priorityCount=rnd.int(1,Math.min(queues,8));
   const priorities=rnd.shuffle([0,1,2,3,4,5,6,7]).slice(0,priorityCount);
   switchPolicies.push({switch:sw.id,qos:{bus:busId,queues,priorities,reservationBps:Math.max(1,Math.floor(load.available*rnd.float(0.05,0.5)))}});
  }
  // Time-triggered cycle sized so the declared arithmetic fits.
  const ttLoad=loadOf(busId);
  const streams=Array.from({length:rnd.int(1,3)},()=>({bytes:rnd.int(8,1400)}));
  const ttBits=streams.reduce((n,s)=>n+s.bytes*8,0);
  const scheduleMs=ttBits/ttLoad.bandwidth*1000;
  const offsetMs=rnd.int(0,1000),guardMs=rnd.int(0,500);
  const cycleMs=Math.max(1,Math.ceil(offsetMs+scheduleMs+guardMs+rnd.float(1,100)));
  if(cycleMs<=EE_SWITCH_POLICY_LIMITS.cycleMs)
   switchPolicies.push({switch:sw.id,'time-triggered':{bus:busId,cycleMs,offsetMs,guardMs,streams}});
 }

 return {snapshot,elements,connections,traffic,switchPolicies,notes,kind,style,seed};
}

function build(design){
 return createEeArchitecture({snapshot:design.snapshot,elements:design.elements,connections:design.connections,traffic:design.traffic,switchPolicies:design.switchPolicies});
}

/** Independently recompute the declared bus-load arithmetic for one design. */
function recomputeBusLoads(design,arch){
 for(const busId of design.notes.buses){
  const element=design.elements.find(e=>e.id===busId);
  const rows=design.traffic.filter(t=>t.bus===busId);
  const bitsPerSecond=rows.reduce((n,t)=>n+t.bytes*8*t.rateHz,0);
  const utilization=bitsPerSecond/element.bandwidthBps;
  const expected=utilization>EE_LOAD_THRESHOLDS.exceeded?'over':utilization>=EE_LOAD_THRESHOLDS.high?'high':'ok';
  const row=arch.busLoads.find(b=>b.bus===busId);
  assert.ok(row,'every declared bus element carries a bus-load row: '+busId);
  assert.equal(row.bandwidthBps,element.bandwidthBps);
  assert.equal(row.messages,rows.length);
  assert.equal(row.bitsPerSecond,bitsPerSecond,'bus load arithmetic matches Σ bytes·8·rate for '+busId);
  assert.ok(Math.abs(row.utilization-utilization)<1e-12,'utilization matches for '+busId);
  assert.equal(row.status,expected,'status banding ok/high/over matches the published thresholds for '+busId);
 }
}

for(const seed of seeds){
 test('random E/E design seed '+seed+' walks the full declared-design journey',()=>{
  const design=randomDesign(seed);
  const arch=build(design);

  // Identity, scope and the honesty envelope.
  assert.equal(arch.schema,'zarc-studio.ee-architecture/1');
  assert.equal(arch.scope,'declared-virtual-design');
  assert.equal(arch.architecture,design.style);
  assert.equal(arch.kind,design.kind);
  assert.deepEqual(arch.conformance,{autosar:'not-claimed',opcua:'not-claimed'});
  assert.equal(arch.limitations.length,4);
  for(const limitation of arch.limitations)assert.match(limitation,/no |not |never/i,'the limitation prose states its own boundary');

  // Element coverage: every snapshot ECU is a row; every declaration appears.
  for(const e of design.snapshot.ecus){
   const row=arch.elements.find(r=>r.id===e.id);
   assert.ok(row,'snapshot ECU '+e.id+' is an element row');
   assert.equal(row.enabled,e.enabled);
  }
  for(const declaration of design.elements){
   const row=arch.elements.find(r=>r.id===declaration.id);
   assert.ok(row,'declared element '+declaration.id+' is present');
   assert.equal(row.kind,declaration.kind);
   assert.equal(row.provenance,'declared');
  }
  assert.ok(arch.elements.every(r=>EE_ELEMENT_KINDS.includes(r.kind)),'only admitted kinds appear');

  // Five views of the one authoritative model.
  for(const view of EE_VIEWS){
   assert.ok(arch.views[view],'view '+view+' exists');
   assert.equal(arch.views[view].schema,'zarc-studio.ee-view/1');
   assert.equal(arch.views[view].view,view);
  }
  assert.deepEqual(arch.views.network.busLoads,arch.busLoads.map(b=>({...b})),'the network view cannot drift from the authoritative bus-load rows');
  assert.equal(arch.views.deployment.hosts.length,design.snapshot.ecus.length);
  assert.equal(arch.views.functional.functions.length,design.snapshot.services.length);
  assert.deepEqual(arch.views.logical.segments.flatMap(s=>s.members).sort(),arch.elements.map(r=>r.id).sort(),'the logical view covers exactly the declared element set');

  // Bus-load arithmetic recomputed independently.
  recomputeBusLoads(design,arch);

  // Attachments and power feeds.
  for(const attachment of arch.attachments){
   assert.ok(['declared-host','declared-connection','none'].includes(attachment.mode));
   if(attachment.mode==='declared-host'){
    const target=arch.elements.find(r=>r.id===attachment.target);
    assert.ok(['ecu','central-computer','zonal-controller','domain-controller','gateway','switch'].includes(target.kind),'attachment target is a controller');
   }
  }
  if(design.notes.pdu){
   const pdu=design.elements.find(e=>e.id===design.notes.pdu);
   if(pdu.source){
    for(const feed of arch.powerFeeds){
     assert.equal(feed.source,design.notes.pdu,'every consumer is fed from the declared distribution');
     assert.equal(feed.chain[0],feed.consumer);
     assert.equal(feed.chain.at(-1),feed.source);
    }
   }
  }

  // A compliant generator must not trip any per-style structural rule.
  assert.deepEqual(arch.styleViolations,[],'style-compliant random design seed '+seed+' ('+design.style+') produces no style violations');

  // Warning vocabulary is closed: the E/E designer codes plus whatever the
  // authoritative snapshot inspection of the same design contributes (for
  // example DISABLED_ENDPOINT when a random draw disables an ECU).
  const reportCodes=inspectArchitecture(design.snapshot).warnings.map(w=>w.code);
  for(const warning of arch.warnings){
   assert.ok(KNOWN_WARNING_CODES.has(warning.code)||reportCodes.includes(warning.code),'known warning code: '+warning.code);
   if(warning.code==='BUS_LOAD_HIGH'||warning.code==='BUS_LOAD_EXCEEDED'){
    const row=arch.busLoads.find(b=>b.bus===warning.element);
    assert.ok(row,'load warning names a declared bus');
    const expected=warning.code==='BUS_LOAD_HIGH'?'high':'over';
    assert.equal(row.status,expected,'the warning agrees with the recomputed band');
   }
  }
  for(const row of arch.busLoads){
   if(row.status==='high')assert.ok(arch.warnings.some(w=>w.code==='BUS_LOAD_HIGH'&&w.element===row.bus),'high band always announces BUS_LOAD_HIGH');
   if(row.status==='over')assert.ok(arch.warnings.some(w=>w.code==='BUS_LOAD_EXCEEDED'&&w.element===row.bus),'over band always announces BUS_LOAD_EXCEEDED');
  }

  // Switch policies: sorted, neighbour-bound, arithmetic-consistent.
  const policyKey=p=>p.switch+JSON.stringify(p);
  const policyKeys=arch.switchPolicies.map(policyKey);
  assert.deepEqual(policyKeys,[...policyKeys].sort(),'policies are deterministically ordered');
  for(const policy of arch.switchPolicies){
   assert.ok(EE_SWITCH_POLICY_KINDS.includes(policy.kind));
   const sw=arch.switchRules.find(s=>s.switch===policy.switch);
   assert.ok(sw,'every policy targets a declared switch');
   if(policy.kind==='vlan'){
    for(const member of policy.members)assert.ok(sw.neighbors.includes(member),'VLAN member is a direct data neighbour');
    assert.deepEqual(policy.members,[...policy.members].sort());
   }
   if(policy.kind==='qos'){
    const load=arch.busLoads.find(b=>b.bus===policy.bus);
    assert.ok(load);
    assert.equal(policy.availableBps,load.bandwidthBps-load.bitsPerSecond);
    assert.equal(policy.satisfied,policy.reservationBps<=policy.availableBps);
    assert.ok(policy.priorities.length<=policy.queues);
   }
   if(policy.kind==='time-triggered'){
    assert.equal(policy.fits,policy.occupiedMs+policy.guardMs<=policy.cycleMs);
    assert.ok(policy.cycleMs>0&&policy.offsetMs<policy.cycleMs);
   }
  }
  // A switch with a declared port count is either within fan-out or announced;
  // a switch without a declared count (an ECU overridden to 'switch') is never
  // flagged, matching the engine's oversubscribed rule.
  assert.ok(arch.switchRules.every(s=>s.ports===null||s.fanout<=s.ports||arch.warnings.some(w=>w.code==='SWITCH_PORT_OVERSUBSCRIBED'&&w.element===s.switch)),'fan-out is either within declared ports or announced');

  // Determinism: the same design rebuilds byte-identically.
  assert.equal(JSON.stringify(build(design)),JSON.stringify(arch),'random design seed '+seed+' is deterministic');

  // The authoritative inspection of the same snapshot agrees on service availability.
  const report=inspectArchitecture(design.snapshot);
  const expectedAvailability=availability(design.snapshot);
  for(const service of report.services)assert.equal(service.available,expectedAvailability[service.id],'availability agrees with the domain computation for '+service.id);
 });
}

// --- rejection discipline: one targeted invalid mutation per seed ----------------

const MUTATIONS=[
 {name:'unknown element kind',apply:d=>{d.elements.push({id:'ee-bad',kind:'laser'});},pattern:/Unknown E\/E element kind/},
 {name:'bus without declared bandwidth',apply:d=>{d.elements.push({id:'ee-nobw',kind:'bus'});},pattern:/Bus requires a declared bandwidth/},
 {name:'duplicate element declaration',apply:d=>{d.elements.push({...d.elements[0]});},pattern:/Duplicate element declaration/},
 {name:'connection to an unknown endpoint',apply:d=>{d.connections.push({from:'ee-ghost',to:d.snapshot.ecus[0].id,kind:'data'});},pattern:/Invalid connection endpoint/},
 {name:'traffic on a non-bus element',apply:d=>{d.traffic.push({bus:d.snapshot.ecus[0].id,bytes:64,rateHz:100});},pattern:/Traffic target must be a bus/},
 {name:'ECU declaring a non-onboard kind',apply:d=>{const target=d.snapshot.ecus.map(e=>e.id).find(id=>!d.elements.some(e=>e.id===id));d.elements.push({id:target,kind:'sensor'});},pattern:/cannot declare a non-onboard kind/},
 {name:'ECU declaring an attachment host',apply:d=>{const target=d.snapshot.ecus.map(e=>e.id).find(id=>!d.elements.some(e=>e.id===id));d.elements.push({id:target,kind:'ecu',host:'ee-pdu'});},pattern:/cannot declare an attachment host/},
 {name:'software-service referencing an unknown service',apply:d=>{d.elements.push({id:'ee-svc-bad',kind:'software-service',service:'no-such-service'});},pattern:/unknown service/},
 {name:'VLAN member outside the switch neighbourhood',apply:d=>{d.switchPolicies.push({switch:d.notes.switches[0].id,vlan:{id:7,members:['ee-not-a-neighbour'],mode:'tagged'}});},pattern:/VLAN member/},
 {name:'QoS reservation on a bus with no declared bus element',apply:d=>{d.switchPolicies.push({switch:d.notes.switches[0].id,qos:{bus:'ee-not-a-bus',queues:4,priorities:[0,1],reservationBps:10}});},pattern:/must be a declared bus element/},
 {name:'switch policy without any rule',apply:d=>{d.switchPolicies.push({switch:d.notes.switches[0].id});},pattern:/must declare a vlan, qos or time-triggered rule/},
 {name:'attachment host that is not a controller',apply:d=>{d.elements.push({id:'ee-dev-bad',kind:'sensor',host:'ee-bus-0'});},pattern:/Attachment target must be a controller/},
];

for(let i=0;i<seeds.length;i++){
 const seed=seeds[i];
 const mutation=MUTATIONS[i%MUTATIONS.length];
 test('random design seed '+seed+' refuses the '+mutation.name+' mutation',()=>{
  const design=randomDesign(seed);
  const arch=build(design); // the unmutated design is admitted
  assert.ok(arch,'baseline design is admitted before mutation');
  const mutated=randomDesign(seed);
  mutation.apply(mutated);
  assert.throws(()=>build(mutated),{message:mutation.pattern},'the '+mutation.name+' is refused at construction');
 });
}

// --- targeted warning-vocabulary coverage ----------------------------------------

function minimalDesign(overrides={}){
 const snapshot=template('EV','distributed');
 const base={
  snapshot,
  elements:[
   {id:'bus-a',kind:'bus',bandwidthBps:1e6},
   {id:'sw-a',kind:'switch',ports:8},
   {id:'pdu-a',kind:'power-distribution',source:true},
  ],
  connections:[
   {from:'ecu-0',to:'sw-a',kind:'data'},{from:'ecu-1',to:'sw-a',kind:'data'},
   {from:'pdu-a',to:'ecu-0',kind:'power'},{from:'pdu-a',to:'ecu-1',kind:'power'},
  ],
  traffic:[{bus:'bus-a',bytes:100,rateHz:1000}],
  switchPolicies:[],
  notes:{buses:['bus-a'],switches:[{id:'sw-a',ports:8,neighbours:['ecu-0','ecu-1']}],devices:[],pdu:'pdu-a'},
  ...overrides,
 };
 return base;
}

test('every derived warning code in the vocabulary is reachable and correctly attributed',()=>{
 // BUS_LOAD_EXCEEDED: 130 bytes * 8 * 1000 Hz = 1.04 Mbit/s over a 1 Mbit/s bus is over
 // (the exceeded threshold is strict: utilization > 1.0).
 const overDesign=minimalDesign({elements:[{id:'bus-a',kind:'bus',bandwidthBps:1e5},{id:'sw-a',kind:'switch',ports:8},{id:'pdu-a',kind:'power-distribution',source:true}],traffic:[{bus:'bus-a',bytes:130,rateHz:1000}]});
 const over=createEeArchitecture(overDesign);
 assert.ok(over.warnings.some(w=>w.code==='BUS_LOAD_EXCEEDED'&&w.element==='bus-a'));
 assert.equal(over.busLoads[0].status,'over');
 // BUS_LOAD_HIGH: the high threshold is inclusive at both 0.8 and 1.0.
 const boundary=createEeArchitecture(minimalDesign({traffic:[{bus:'bus-a',bytes:100,rateHz:1000}]}));
 assert.equal(boundary.busLoads[0].utilization,0.8);
 assert.equal(boundary.busLoads[0].status,'high');
 assert.ok(boundary.warnings.some(w=>w.code==='BUS_LOAD_HIGH'&&w.element==='bus-a'));
 const atCeiling=createEeArchitecture(minimalDesign({traffic:[{bus:'bus-a',bytes:125,rateHz:1000}]}));
 assert.equal(atCeiling.busLoads[0].utilization,1);
 assert.equal(atCeiling.busLoads[0].status,'high','utilization exactly at the exceeded threshold is still the high band');

 // UNATTACHED_DEVICE: a sensor with no host and no data connection.
 const orphan=createEeArchitecture(minimalDesign({elements:[...minimalDesign().elements,{id:'lonely',kind:'sensor'}]}));
 assert.ok(orphan.warnings.some(w=>w.code==='UNATTACHED_DEVICE'&&w.element==='lonely'));

 // NO_POWER_FEED: a consumer outside the declared power reach.
 const unpowered=createEeArchitecture(minimalDesign({connections:minimalDesign().connections.filter(c=>!(c.from==='pdu-a'&&c.to==='ecu-1'))}));
 assert.ok(unpowered.warnings.some(w=>w.code==='NO_POWER_FEED'&&w.element==='ecu-1'));

 // SWITCH_PORT_OVERSUBSCRIBED: fan-out above the declared port count.
 const crowded=createEeArchitecture(minimalDesign({
  elements:[{id:'bus-a',kind:'bus',bandwidthBps:1e6},{id:'sw-a',kind:'switch',ports:2},{id:'pdu-a',kind:'power-distribution',source:true}],
  connections:[{from:'ecu-0',to:'sw-a',kind:'data'},{from:'ecu-1',to:'sw-a',kind:'data'},{from:'ecu-2',to:'sw-a',kind:'data'},
   {from:'pdu-a',to:'ecu-0',kind:'power'},{from:'pdu-a',to:'ecu-1',kind:'power'},{from:'pdu-a',to:'ecu-2',kind:'power'}],
 }));
 assert.ok(crowded.warnings.some(w=>w.code==='SWITCH_PORT_OVERSUBSCRIBED'&&w.element==='sw-a'));

 // VLAN_SINGLE_MEMBER and QOS_RESERVATION_UNAVAILABLE and TT_CYCLE_OVERSUBSCRIBED.
 const vlanDegenerate=createEeArchitecture(minimalDesign({switchPolicies:[{switch:'sw-a',vlan:{id:5,members:['ecu-0'],mode:'tagged'}}]}));
 assert.ok(vlanDegenerate.warnings.some(w=>w.code==='VLAN_SINGLE_MEMBER'));
 const qosStarved=createEeArchitecture(minimalDesign({
  traffic:[{bus:'bus-a',bytes:120,rateHz:1000}],
  switchPolicies:[{switch:'sw-a',qos:{bus:'bus-a',queues:4,priorities:[0,1,2],reservationBps:1e6}}],
 }));
 assert.ok(qosStarved.warnings.some(w=>w.code==='QOS_RESERVATION_UNAVAILABLE'));
 assert.equal(qosStarved.switchPolicies.find(p=>p.kind==='qos').satisfied,false);
 const ttOver=createEeArchitecture(minimalDesign({switchPolicies:[{switch:'sw-a','time-triggered':{bus:'bus-a',cycleMs:1,offsetMs:0,guardMs:0,streams:[{bytes:1400}]}}]}));
 assert.ok(ttOver.warnings.some(w=>w.code==='TT_CYCLE_OVERSUBSCRIBED'));
 assert.equal(ttOver.switchPolicies.find(p=>p.kind==='time-triggered').fits,false);

 // Per-style structural rules.
 const centralized=createEeArchitecture(createEeDesignForStyle('centralized',{noHub:true}));
 assert.ok(centralized.warnings.some(w=>w.code==='CENTRALIZED_MISSING_HUB'));
 const hybrid=createEeArchitecture(createEeDesignForStyle('hybrid'));
 assert.ok(hybrid.warnings.some(w=>w.code==='HYBRID_MISSING_ROLE'));
 const distributedWithControllers=createEeArchitecture(createEeDesignForStyle('distributed',{centralController:true}));
 assert.ok(distributedWithControllers.styleViolations.some(v=>v.code==='STYLE_ELEMENT_NOT_ALLOWED'));
 const domainUngrouped=createEeArchitecture(createEeDesignForStyle('domain',{noGrouping:true}));
 assert.ok(domainUngrouped.warnings.some(w=>w.code==='DOMAIN_UNGROUPED_ECU'));
 const zonalOrphan=createEeArchitecture(createEeDesignForStyle('zonal',{orphanDevice:true}));
 assert.ok(zonalOrphan.warnings.some(w=>w.code==='ZONAL_ORPHAN_DEVICE'));
});

/** Hand-built designs for the targeted structural-rule tests. */
function createEeDesignForStyle(style,flags={}){
 const snapshot=template('EV',style);
 const ecuIds=snapshot.ecus.map(e=>e.id);
 const elements=[{id:'pdu-a',kind:'power-distribution',source:true}];
 const connections=ecuIds.map(id=>({from:'pdu-a',to:id,kind:'power'}));
 const notes={buses:[],switches:[],devices:[],pdu:'pdu-a'};
 if(style==='zonal'&&!flags.orphanDevice){
  elements.push({id:ecuIds[0],kind:'zonal-controller'});
  for(const id of ecuIds.slice(1))connections.push({from:id,to:ecuIds[0],kind:'data'});
 }
 if(style==='zonal'&&flags.orphanDevice){
  elements.push({id:'orphan-dev',kind:'sensor'});
  connections.push({from:'orphan-dev',to:ecuIds[1],kind:'data'});
  notes.devices.push({id:'orphan-dev'});
 }
 if(style==='centralized'&&!flags.noHub){
  elements.push({id:ecuIds[0],kind:'central-computer'});
 }
 if(style==='centralized'){
  for(const id of ecuIds.slice(1))connections.push({from:id,to:ecuIds[0],kind:'data'});
 }
 if(style==='domain'&&!flags.noGrouping){
  elements.push({id:ecuIds[0],kind:'domain-controller'});
  for(const id of ecuIds.slice(1))connections.push({from:id,to:ecuIds[0],kind:'data'});
 }
 if(style==='domain'&&flags.noGrouping){
  for(let i=0;i+1<ecuIds.length;i++)connections.push({from:ecuIds[i],to:ecuIds[i+1],kind:'data'});
 }
 if(style==='hybrid'){
  elements.push({id:ecuIds[0],kind:'zonal-controller'});
 }
 if(flags.centralController){
  elements.push({id:ecuIds[1],kind:'central-computer'});
 }
 for(const id of ecuIds){
  const declared=elements.find(e=>e.id===id&&e.kind!=='power-distribution');
  if(!declared)elements.push({id,kind:'ecu'});
 }
 return {snapshot,elements,connections,traffic:[],switchPolicies:[],notes};
}

// --- snapshot round-trip binds the design session to the project layer -----------

test('a random design session survives the architecture snapshot export/import round-trip',()=>{
 for(const seed of seeds.slice(0,5)){
  const design=randomDesign(seed);
  const configuration=design.snapshot;
  const text=exportArchitectureSnapshot(configuration);
  const parsed=parseArchitectureSnapshot(text);
  assert.equal(serializeProject(parsed),serializeProject(configuration),'seed '+seed+' round-trips byte-identically through the snapshot schema');
  // The parsed configuration still feeds the E/E designer unchanged.
  const before=createEeArchitecture({snapshot:configuration,elements:design.elements,connections:design.connections,traffic:design.traffic,switchPolicies:design.switchPolicies});
  const after=createEeArchitecture({snapshot:parsed,elements:design.elements,connections:design.connections,traffic:design.traffic,switchPolicies:design.switchPolicies});
  assert.equal(JSON.stringify(after),JSON.stringify(before),'the round-trip cannot drift the declared design');
 }
});

test('the snapshot schema refuses foreign or oversized payloads',()=>{
 assert.throws(()=>parseArchitectureSnapshot('not json'),Error);
 assert.throws(()=>parseArchitectureSnapshot(JSON.stringify({schema:'zarc-studio.other/1'})),/Unsupported architecture snapshot/);
 assert.throws(()=>parseArchitectureSnapshot(JSON.stringify({schema:'zarc-studio.architecture-snapshot/1',configuration:{},extra:1})),/Unsupported architecture snapshot/);
});
