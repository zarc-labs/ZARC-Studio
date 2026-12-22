/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* ECU-to-ECU interconnection coverage for lab/comm-network.mjs, the orchestrator
   that binds a declared topology to the CAN, LIN, SOME/IP, DoIP, UDS and MQTT
   simulators. Until this suite the orchestrator had no test of its own, which is
   how five mis-wired call sites survived: registerCanBus invented a `channel`
   parameter the bus factory never had, the CAN traffic and LIN runners were
   called positionally against object-argument APIs, measureBusLoad was handed
   whole virtual frames where it requires bare {startNs,endNs} intervals, and the
   SOME/IP fabric was built with no nodes at all. Every registration here is
   asserted against the DECLARED topology, and every runner is asserted through
   the orchestrator so the observation log it accumulates is covered too.
   Virtual setup = the declared-topology orchestrator; simulation setup = the
   protocol runs and the DoIP/UDS diagnostic chain over that topology. All
   in-process, no sockets, no physical bus, no conformance claim. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNetworkTopology,createNetworkOrchestrator,validateNetworkDesign} from '../lab/comm-network.mjs';
import {createCanBus,simulateCanTraffic} from '../lab/comm-can.mjs';
import {createVirtualBroker,createVirtualClient,topicMatches} from '../lab/comm-mqtt.mjs';
import {createVirtualEcu,SESSION_TYPES,UDS_SERVICES,NRC} from '../lab/comm-uds.mjs';
import {createFaultInjector,FAULT_TYPES,SEVERITY,verifyIsolationAuthorization} from '../lab/comm-faults.mjs';
import {createDoIpSession,DOIP_PAYLOAD_TYPES,ROUTING_ACTIVATION_CODES} from '../lab/comm-doip.mjs';

// Admitted LDF subset: spaced syntax, hyphen-free identifiers, a speed whose
// bps divides 1e9 exactly, and zero master jitter so every slot lands on a
// whole nanosecond (a fractional jitterMs makes runLinSchedule emit fractional
// nanoseconds, which is deterministic but not integral).
const LDF_PROFILE=[
 'LIN_description_file;',
 'LIN_protocol_version = "2.1";',
 'LIN_language_version = "2.1";',
 'LIN_speed = 10 kbps;',
 'Nodes { Master: Gateway, 5 ms, 0 ms; Slaves: EngineNode, BodyNode; }',
 'Signals { WiperSpeed: 8, 0, BodyNode, Gateway; WiperStatus: 4, 0, Gateway, BodyNode; }',
 'Frames { WiperCommand: 0x01, Gateway, 1 { WiperStatus, 0; } WiperFeedback: 0x02, BodyNode, 1 { WiperSpeed, 0; } }',
].join('\n');

// A diagnostic tester belongs on a bus it can reach; a node declared with no
// channel is a design gap validateNetworkDesign correctly refuses to bless.
const TOPOLOGY_NODES=[
 {id:'ecu-engine',type:'ecu',description:'Engine control unit'},
 {id:'ecu-body',type:'ecu',description:'Body control unit'},
 {id:'gateway',type:'gateway',description:'Central gateway'},
 {id:'tester',type:'tester',description:'Diagnostic tester'}
];
const TOPOLOGY_CHANNELS=[
 {id:'can-powertrain',protocol:'can',bitrate:500000,connectedNodes:['ecu-engine','gateway','tester']},
 {id:'can-body',protocol:'can',bitrate:500000,connectedNodes:['ecu-body','gateway']},
 {id:'lin-wipers',protocol:'lin',connectedNodes:['gateway']}
];

const declaredTopology=()=>createNetworkTopology({name:'zarc-virtual-vehicle-network',
 nodes:TOPOLOGY_NODES,channels:TOPOLOGY_CHANNELS});

// A fully registered orchestrator: every declared channel has a simulator and
// every declared node is connected, so the design validates.
function fullyRegistered(){
 const topology=declaredTopology();
 const orchestrator=createNetworkOrchestrator({topology});
 orchestrator.registerCanBus('can-powertrain',{bitrate:500000});
 orchestrator.registerCanBus('can-body',{bitrate:500000});
 orchestrator.registerLinCluster('lin-wipers',{profileText:LDF_PROFILE,
  table:{name:'wiper-schedule',slots:[{frame:'WiperCommand'},{frame:'WiperFeedback'}]}});
 orchestrator.registerSomeIpFabric('main-fabric');
 orchestrator.registerDoIpSession('diagnostic-session',{testerAddress:0x00E0,
  vehicleVin:'ZARC-VIRT-0000001',entityLogicalAddress:0x0001});
 orchestrator.registerVirtualEcu('ecu-engine',{vin:'ZARC-VIRT-0000001',supportedServices:[0x10,0x27,0x3E,0x22]});
 orchestrator.registerMqttBroker('vehicle-mqtt');
 return {topology,orchestrator};
}

const CAN_PLAN=[
 {nodeId:'ecu-engine',messageId:'0x100',atNs:0},
 {nodeId:'gateway',messageId:'0x200',atNs:200_000},
 {nodeId:'ecu-engine',messageId:'0x100',atNs:400_000}
];
const CAN_DEFINITIONS=[
 {messageId:'0x100',dlcBytes:8,payload:[0x00,0x64,0x00,0x00,0x00,0x00,0x00,0x00]},
 {messageId:'0x200',dlcBytes:8,payload:[0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x00]}
];

/* ============================ topology declaration ============================ */

test('createNetworkTopology freezes the declared nodes, channels and both lookups',()=>{
 const topology=declaredTopology();
 assert.equal(topology.schema,'zarc-studio.network-topology/1');
 assert.equal(topology.interpretation,'virtual network topology');
 assert.equal(topology.name,'zarc-virtual-vehicle-network');
 assert.equal(topology.nodes.length,4);
 assert.equal(topology.channels.length,3);
 // Nodes and channels carry a defaulted discriminator so a consumer never has to
 // guess what kind of thing it is holding.
 assert.deepEqual(topology.nodeMap['ecu-engine'],{id:'ecu-engine',type:'ecu',description:'Engine control unit'});
 assert.equal(topology.channelMap['can-powertrain'].protocol,'can');
 assert.equal(topology.channelMap['lin-wipers'].protocol,'lin');
 assert.ok(Object.isFrozen(topology));
 // The declared node list and the lookup map are separate copies, so rewriting
 // one view cannot rewrite the other.
 topology.nodes[0].type='tampered';
 assert.equal(topology.nodeMap['ecu-engine'].type,'ecu');
});

test('createNetworkTopology refuses an unnamed node, an unnamed channel and a non-array',()=>{
 assert.throws(()=>createNetworkTopology({name:'x',nodes:[{type:'ecu'}],channels:[]}),/Invalid node/);
 assert.throws(()=>createNetworkTopology({name:'x',nodes:[],channels:[{type:'can'}]}),/Invalid channel/);
 assert.throws(()=>createNetworkTopology({name:'',nodes:[],channels:[]}),/Invalid network name/);
 assert.throws(()=>createNetworkTopology({name:'x',nodes:{},channels:[]}),/Nodes must be an array/);
 assert.throws(()=>createNetworkTopology({name:'x',nodes:[],channels:'nope'}),/Channels must be an array/);
});

test('createNetworkOrchestrator refuses a topology it did not declare',()=>{
 assert.throws(()=>createNetworkOrchestrator({}),/Invalid topology/);
 assert.throws(()=>createNetworkOrchestrator({topology:{schema:'something-else/1'}}),/Invalid topology/);
 assert.throws(()=>createNetworkOrchestrator({topology:createCanBus({channel:'c',nodes:['A']})}),/Invalid topology/);
});

/* ================== registration binds the declared topology ================== */

test('registerCanBus derives channel, protocol and node population from the declared channel',()=>{
 const {orchestrator}=fullyRegistered();
 const bus=orchestrator.getSimulator('can:can-powertrain').bus;
 assert.equal(bus.channel,'can-powertrain');
 assert.equal(bus.protocol,'can');
 assert.equal(bus.arbitrationRateBps,500000);
 // The population comes from the declared channel, not from a caller-supplied list.
 assert.deepEqual(bus.nodes,['ecu-engine','gateway','tester']);
 const body=orchestrator.getSimulator('can:can-body').bus;
 assert.deepEqual(body.nodes,['ecu-body','gateway']);
});

test('registerCanBus refuses an undeclared bus id and a declared non-CAN channel',()=>{
 const {orchestrator}=fullyRegistered();
 assert.throws(()=>orchestrator.registerCanBus('can-invented'),/Bus can-invented is not a declared topology channel/);
 assert.throws(()=>orchestrator.registerCanBus('lin-wipers'),/Declared channel lin-wipers is not a CAN channel/);
 assert.throws(()=>orchestrator.registerCanBus(''),/Invalid bus ID/);
 assert.throws(()=>orchestrator.registerCanBus('can-nope',{}),/not a declared topology channel/);
});

test('registerLinCluster builds a schedule table over the admitted LDF subset',()=>{
 const {orchestrator}=fullyRegistered();
 const table=orchestrator.getSimulator('lin:lin-wipers').table;
 assert.equal(table.schema,'zarc-studio.virtual-lin-table/1');
 assert.equal(table.name,'wiper-schedule');
 assert.equal(table.speedKbps,10);
 assert.equal(table.jitterMs,0);
 assert.equal(table.master,'Gateway');
 assert.deepEqual(table.slaves,['EngineNode','BodyNode']);
 assert.equal(table.slots.length,2);
 assert.deepEqual(table.slots.map(s=>s.frame),['WiperCommand','WiperFeedback']);
 assert.deepEqual(table.slots.map(s=>s.frameId),[0x01,0x02]);
 assert.deepEqual(table.slots.map(s=>s.publisher),['Gateway','BodyNode']);
});

test('registerLinCluster refuses a table with no slots, a duplicate frame and an unknown frame',()=>{
 const {orchestrator}=fullyRegistered();
 assert.throws(()=>orchestrator.registerLinCluster('lin2',{profileText:LDF_PROFILE,table:{name:'x',slots:[]}}),/Invalid schedule table/);
 assert.throws(()=>orchestrator.registerLinCluster('lin2',{profileText:LDF_PROFILE,table:{name:'x',slots:[{frame:'WiperCommand'},{frame:'WiperCommand'}]}}),/Duplicate schedule frame/);
 assert.throws(()=>orchestrator.registerLinCluster('lin2',{profileText:LDF_PROFILE,table:{name:'x',slots:[{frame:'Nope'}]}}),/Unknown schedule frame: Nope/);
 assert.throws(()=>orchestrator.registerLinCluster('lin2',{profileText:LDF_PROFILE}),/Invalid schedule table/);
 assert.throws(()=>orchestrator.registerLinCluster(''),/Invalid cluster ID/);
});

test('registerSomeIpFabric binds the declared topology nodes as its participant set',()=>{
 const {orchestrator}=fullyRegistered();
 const fabric=orchestrator.getSimulator('someip:main-fabric').fabric;
 assert.deepEqual(fabric.nodes,TOPOLOGY_NODES.map(n=>n.id));
});

test('the remaining registrations return their simulator and every one is listed',()=>{
 const {orchestrator}=fullyRegistered();
 const listed=orchestrator.listSimulators();
 assert.deepEqual([...listed].sort(),[
  'can:can-body','can:can-powertrain','doip:diagnostic-session',
  'lin:lin-wipers','mqtt:vehicle-mqtt','someip:main-fabric','uds:ecu-engine']);
 assert.ok(Object.isFrozen(listed));
 assert.equal(orchestrator.getSimulator('uds:ecu-engine').type,'uds');
 assert.equal(orchestrator.getSimulator('uds:ecu-engine').ecu.vin,'ZARC-VIRT-0000001');
 assert.throws(()=>orchestrator.getSimulator('nope'),/Simulator nope not found/);
});

/* ========================= CAN: ECU-to-ECU interconnection ==================== */

test('a CAN frame from one ECU reaches every other node declared on that bus',()=>{
 const {orchestrator}=fullyRegistered();
 const bus=orchestrator.getSimulator('can:can-powertrain').bus;
 const frame=bus.transmit({nodeId:'ecu-engine',messageId:0x321,bytes:[1,2,3],atNs:0});
 assert.equal(frame.schema,'zarc-studio.virtual-can-frame/1');
 assert.equal(frame.nodeId,'ecu-engine');
 assert.equal(frame.identifier,0x321);
 assert.equal(frame.dlcBytes,3);
 // Broadcast semantics: every other declared node on the bus is a receiver.
 assert.deepEqual(frame.receivers,['gateway','tester']);
 // A frame on the body bus does not silently appear on the powertrain bus.
 const bodyBus=orchestrator.getSimulator('can:can-body').bus;
 const bodyFrame=bodyBus.transmit({nodeId:'ecu-body',messageId:0x322,bytes:[9],atNs:0});
 assert.deepEqual(bodyFrame.receivers,['gateway']);
 assert.equal(bus.frames().length,1);
 assert.equal(bodyBus.frames().length,1);
});

test('CAN serialization is declaration-order and a deferred frame records its delay',()=>{
 const {orchestrator}=fullyRegistered();
 const bus=createCanBus({channel:'can-order',arbitrationRateBps:500_000,nodes:['A','B']});
 const result=simulateCanTraffic({bus,
  plan:[{nodeId:'A',messageId:'0x100',atNs:0},{nodeId:'B',messageId:'0x200',atNs:0}],
  definitions:CAN_DEFINITIONS});
 assert.equal(result.frames.length,2);
 assert.equal(result.droppedForBusOff,0);
 const [first,second]=result.frames;
 assert.equal(second.startNs,first.endNs);
 assert.equal(second.deferredNs,first.durationNs);
 assert.equal(first.deferredNs,0);
});

test('runCanObservation logs the observation and measures load over the declared window',()=>{
 const {orchestrator}=fullyRegistered();
 const observation=orchestrator.runCanObservation({busId:'can-powertrain',
  plan:CAN_PLAN,definitions:CAN_DEFINITIONS,durationNs:1_000_000});
 assert.equal(observation.schema,'zarc-studio.network-observation/1');
 assert.equal(observation.interpretation,'virtual CAN observation');
 assert.equal(observation.busId,'can-powertrain');
 assert.equal(observation.result.frames.length,3);
 assert.equal(observation.result.channel,'can-powertrain');
 // The observation is appended to the orchestrator log, which is what the
 // statistics report reads; a runner that did not log would report zero.
 assert.equal(orchestrator.observationLog().length,1);
 assert.equal(orchestrator.networkStatistics().canObservations,1);
 assert.ok(observation.busLoad.busyNs>0);
 assert.ok(observation.busLoad.utilization>0&&observation.busLoad.utilization<=1);
 assert.equal(observation.busLoad.frameCount,3);
 assert.equal(observation.basis,'simulated');
 assert.equal(observation.isolation,'VIRTUAL-ONLY');
 assert.ok(Object.isFrozen(observation));
});

test('runCanObservation refuses a window any frame outlives and an unknown bus',()=>{
 const {orchestrator}=fullyRegistered();
 // measureBusLoad requires bare {startNs,endNs} intervals inside the window; a
 // frame that outlives it is refused rather than silently truncated.
 assert.throws(()=>orchestrator.runCanObservation({busId:'can-powertrain',
  plan:CAN_PLAN,definitions:CAN_DEFINITIONS,durationNs:1}),/Invalid frame interval/);
 assert.throws(()=>orchestrator.runCanObservation({busId:'nope',plan:[],durationNs:1}),/Simulator can:nope not found/);
 assert.throws(()=>orchestrator.runCanObservation({busId:'lin-wipers',plan:[],durationNs:1}),/Simulator can:lin-wipers not found/);
});

test('a bus-off node is refused outright rather than silently dropped',()=>{
 const {orchestrator}=fullyRegistered();
 const bus=orchestrator.getSimulator('can:can-powertrain').bus;
 // 32 error frames x the declared transmitter increment of 8 reaches the
 // bus-off threshold of 256; the 33rd injection is refused.
 for(let i=0;i<32;i++)bus.injectError({nodeId:'ecu-engine',atNs:i*1000});
 assert.equal(bus.busState('ecu-engine').state,'bus-off');
 assert.throws(()=>bus.injectError({nodeId:'ecu-engine',atNs:40_000}),/already bus-off/);
 assert.throws(()=>bus.transmit({nodeId:'ecu-engine',messageId:0x100,bytes:[1],atNs:0}),/Transmit refused: node ecu-engine is bus-off/);
 assert.throws(()=>orchestrator.runCanObservation({busId:'can-powertrain',
  plan:CAN_PLAN,definitions:CAN_DEFINITIONS,durationNs:1_000_000}),/bus-off/);
 // The gateway on the same bus is unaffected and still transmits.
 const gateway=bus.transmit({nodeId:'gateway',messageId:0x400,bytes:[7],atNs:0});
 assert.deepEqual(gateway.receivers,['ecu-engine','tester']);
});

/* ============================ LIN interconnection ============================ */

test('a whole-cycle LIN run lands every slot on a whole nanosecond',()=>{
 const {orchestrator}=fullyRegistered();
 const result=orchestrator.runLinObservation({clusterId:'lin-wipers',cycles:2}).result;
 assert.equal(result.schema,'zarc-studio.virtual-lin-run/1');
 assert.equal(result.cycles,2);
 assert.equal(result.slots.length,4);
 assert.equal(result.table,'wiper-schedule');
 for(const slot of result.slots){
  assert.ok(Number.isSafeInteger(slot.headerStartNs),slot.frame+' headerStartNs is not integral');
  assert.ok(Number.isSafeInteger(slot.responseEndNs),slot.frame+' responseEndNs is not integral');
  assert.ok(slot.responseEndNs>slot.headerStartNs);
 }
 // Cycles are contiguous: each cycle starts where the previous one ended.
 assert.equal(result.slots[2].headerStartNs,result.slots[1].responseEndNs);
 assert.equal(result.endNs,result.slots.at(-1).responseEndNs);
});

test('a non-zero master jitter shifts slots but never reorders them',()=>{
 const topology=createNetworkTopology({name:'jitter-net',nodes:[{id:'gw',type:'gateway'}],
  channels:[{id:'lin',protocol:'lin',connectedNodes:['gw']}]});
 const orchestrator=createNetworkOrchestrator({topology});
 const table=orchestrator.registerLinCluster('lin',{profileText:LDF_PROFILE.replace('5 ms, 0 ms','5 ms, 1 ms'),
  table:{name:'jt',slots:[{frame:'WiperCommand'},{frame:'WiperFeedback'}]}});
 assert.equal(table.jitterMs,1);
 const result=orchestrator.runLinObservation({clusterId:'lin',cycles:1}).result;
 assert.equal(result.slots.length,2);
 // Slot order is preserved even though the header delay pattern shifts each slot.
 assert.deepEqual(result.slots.map(s=>s.frame),['WiperCommand','WiperFeedback']);
 assert.ok(result.slots[0].jitterNs<=2*(2*1+1)*1_000_000);
});

test('runLinObservation refuses an unknown cluster and a zero cycle count',()=>{
 const {orchestrator}=fullyRegistered();
 assert.throws(()=>orchestrator.runLinObservation({clusterId:'nope',cycles:1}),/Simulator lin:nope not found/);
 assert.throws(()=>orchestrator.runLinObservation({clusterId:'lin-wipers',cycles:0}),/Invalid cycle count/);
 // Simulator keys are protocol-namespaced, so asking a CAN bus for a LIN run is
 // a not-found rather than a type error.
 assert.throws(()=>orchestrator.runLinObservation({clusterId:'can-powertrain',cycles:1}),/Simulator lin:can-powertrain not found/);
});

/* ========================= SOME/IP interconnection =========================== */

test('service discovery finds an offered service and an eventgroup is acked',()=>{
 const {orchestrator}=fullyRegistered();
 const fabric=orchestrator.getSimulator('someip:main-fabric').fabric;
 fabric.offerService({nodeId:'gateway',serviceId:0x1234,instanceId:0x0001,
  interfaceVersion:0,methods:[0x0001],eventgroups:[0x0002]});
 const found=fabric.findService({nodeId:'tester',serviceId:0x1234});
 assert.equal(found.found,true);
 assert.equal(found.offers.length,1);
 assert.equal(found.offers[0].serviceId,0x1234);
 const acked=fabric.subscribeEventgroup({nodeId:'tester',serviceId:0x1234,eventgroupId:0x0002});
 assert.equal(acked.acked,true);
 // An unknown service is reported as not found rather than throwing.
 assert.equal(fabric.findService({nodeId:'tester',serviceId:0x9999}).found,false);
 assert.throws(()=>fabric.findService({nodeId:'outsider',serviceId:0x1234}),/Unknown discovering node/);
});

test('a published event reaches only the declared subscribers',()=>{
 const {orchestrator}=fullyRegistered();
 const fabric=orchestrator.getSimulator('someip:main-fabric').fabric;
 fabric.offerService({nodeId:'gateway',serviceId:0x1234,instanceId:0x0001,
  interfaceVersion:0,methods:[0x0001],eventgroups:[0x0002]});
 // Nobody subscribed yet: the event is delivered to no one.
 assert.deepEqual(fabric.publishEvent({nodeId:'gateway',serviceId:0x1234,
  eventgroupId:0x0002,payload:new Uint8Array([1])}).delivered,[]);
 fabric.subscribeEventgroup({nodeId:'tester',serviceId:0x1234,eventgroupId:0x0002});
 fabric.subscribeEventgroup({nodeId:'ecu-engine',serviceId:0x1234,eventgroupId:0x0002});
 const event=fabric.publishEvent({nodeId:'gateway',serviceId:0x1234,
  eventgroupId:0x0002,payload:new Uint8Array([1,2])});
 // Delivery is deterministic: sorted subscriber ids, never insertion order.
 assert.deepEqual(event.delivered,['ecu-engine','tester']);
 assert.equal(event.decoded.serviceId,0x1234);
 // A node outside the declared topology can neither subscribe nor publish.
 assert.throws(()=>fabric.subscribeEventgroup({nodeId:'outsider',serviceId:0x1234,eventgroupId:0x0002}),/Unknown subscriber/);
 assert.throws(()=>fabric.publishEvent({nodeId:'outsider',serviceId:0x1234,eventgroupId:0x0002,payload:null}),/Unknown publisher/);
});

test('an RPC echoes with a matching interface version and refuses a mismatch',()=>{
 const {orchestrator}=fullyRegistered();
 const fabric=orchestrator.getSimulator('someip:main-fabric').fabric;
 fabric.offerService({nodeId:'gateway',serviceId:0x1234,instanceId:0x0001,
  interfaceVersion:1,methods:[0x0001],eventgroups:[]});
 const rpc=fabric.callMethod({nodeId:'tester',serviceId:0x1234,methodId:0x0001,
  interfaceVersion:1,payload:new Uint8Array([0x00,0x64]),sessionId:7});
 assert.equal(rpc.schema,'zarc-studio.virtual-someip-rpc/1');
 assert.equal(rpc.decodedResponse.returnCode,0);
 assert.equal(rpc.decodedResponse.sessionId,7);
 // The virtual RPC is an echo: the declared payload comes back with a zero
 // return code. No service logic is executed.
 assert.deepEqual(Array.from(rpc.decodedResponse.payload??[]),[0x00,0x64]);
 // Implicit interface-version conversion is forbidden.
 assert.throws(()=>fabric.callMethod({nodeId:'tester',serviceId:0x1234,methodId:0x0001,interfaceVersion:0}),
  /Interface version mismatch/);
 assert.throws(()=>fabric.callMethod({nodeId:'tester',serviceId:0x1234,methodId:0x9999,interfaceVersion:1}),
  /Unknown service or method/);
 assert.throws(()=>fabric.callMethod({nodeId:'outsider',serviceId:0x1234,methodId:0x0001,interfaceVersion:1}),
  /Unknown caller/);
 // A payload must be a Uint8Array; a plain array is refused, not coerced.
 assert.throws(()=>fabric.callMethod({nodeId:'tester',serviceId:0x1234,methodId:0x0001,interfaceVersion:1,payload:[1]}),
  /Invalid payload/);
});

test('offerService refuses a duplicate service and a node outside the topology',()=>{
 const {orchestrator}=fullyRegistered();
 const fabric=orchestrator.getSimulator('someip:main-fabric').fabric;
 fabric.offerService({nodeId:'gateway',serviceId:0x1234,instanceId:0x0001,interfaceVersion:0,methods:[],eventgroups:[]});
 assert.throws(()=>fabric.offerService({nodeId:'gateway',serviceId:0x1234,interfaceVersion:0}),/Service already offered/);
 assert.throws(()=>fabric.offerService({nodeId:'outsider',serviceId:0x5678,interfaceVersion:0}),/Unknown offering node/);
});

test('runSomeIpObservation records the RPC as an observation',()=>{
 const {orchestrator}=fullyRegistered();
 const fabric=orchestrator.getSimulator('someip:main-fabric').fabric;
 fabric.offerService({nodeId:'gateway',serviceId:0x1234,instanceId:0x0001,interfaceVersion:0,methods:[0x0001],eventgroups:[]});
 const observation=orchestrator.runSomeIpObservation({fabricId:'main-fabric',
  callConfig:{nodeId:'tester',serviceId:0x1234,methodId:0x0001,interfaceVersion:0,payload:null,sessionId:0}});
 assert.equal(observation.interpretation,'virtual SOME/IP observation');
 assert.equal(observation.fabricId,'main-fabric');
 assert.equal(observation.result.decodedResponse.returnCode,0);
 assert.equal(orchestrator.networkStatistics().someIpObservations,1);
 assert.throws(()=>orchestrator.runSomeIpObservation({fabricId:'nope',callConfig:{}}),/Simulator someip:nope not found/);
});

/* ==================== DoIP + UDS: the diagnostic chain ======================= */

test('the DoIP session advances default to authenticated to routing-active',()=>{
 const session=createDoIpSession({testerAddress:0x00E0,vehicleVin:'ZARC-VIRT-0000001',entityLogicalAddress:0x0001});
 assert.equal(session.state,'default');
 // Routing activation before identification is refused: the state machine is the gate.
 assert.throws(()=>session.activateRouting({}),/Routing activation requires an authenticated state/);
 assert.throws(()=>session.routeDiagnostic({payload:new Uint8Array([1]),handler:()=>1}),/Diagnostic routing requires routing activation/);
 const identified=session.identify();
 assert.equal(identified.schema,'zarc-studio.virtual-doip-identification/1');
 assert.equal(identified.state,'authenticated');
 assert.equal(session.state,'authenticated');
 // Identification is one-shot: a second attempt is refused.
 assert.throws(()=>session.identify(),/Identification requires the default state/);
 const routed=session.activateRouting({});
 assert.equal(routed.state,'routing-active');
 assert.equal(routed.decoded.payloadType,DOIP_PAYLOAD_TYPES.ROUTING_ACTIVATION_RESPONSE);
 assert.equal(routed.decoded.payload[4],ROUTING_ACTIVATION_CODES.ROUTING_ACTIVATED);
 assert.equal(session.log().length,3);
});

test('a routed diagnostic payload reaches the injected UDS handler',()=>{
 const session=createDoIpSession({vehicleVin:'ZARC-VIRT-0000001'});
 session.identify();
 session.activateRouting({});
 const ecu=createVirtualEcu({vin:'ZARC-VIRT-0000001',supportedServices:[UDS_SERVICES.SESSION_CONTROL]});
 const received=[];
 const result=session.routeDiagnostic({payload:new Uint8Array([0x10,0x01]),
  handler:bytes=>{received.push(bytes);return ecu.handleRequest(bytes);}});
 assert.equal(result.schema,'zarc-studio.virtual-doip-diagnostic/1');
 assert.deepEqual(received,[[0x10,0x01]]);
 assert.equal(result.response.serviceId,UDS_SERVICES.SESSION_CONTROL|0x40);
 // Routing without a handler is refused rather than silently succeeding.
 assert.throws(()=>session.routeDiagnostic({payload:new Uint8Array([1])}),/A diagnostic handler is required/);
});

test('UDS session control, tester present and an unsupported service follow the state machine',()=>{
 const ecu=createVirtualEcu({vin:'ZARC-VIRT-0000001',supportedServices:[0x10,0x27,0x3E,0x22]});
 assert.equal(ecu.session,SESSION_TYPES.DEFAULT);
 const sessionControl=ecu.handleRequest([0x10,0x03]);
 assert.equal(sessionControl.serviceId,UDS_SERVICES.SESSION_CONTROL|0x40);
 assert.equal(ecu.session,SESSION_TYPES.EXTENDED_DIAGNOSTIC);
 // Programming session without a security unlock is denied.
 const locked=createVirtualEcu({vin:'ZARC-VIRT-0000001',supportedServices:[0x10,0x27]});
 // A negative response names the request it refuses and carries 0x7F first.
 const denied=locked.handleRequest([0x10,0x02]);
 assert.equal(denied.serviceId,UDS_SERVICES.SESSION_CONTROL);
 assert.equal(denied.nrc,NRC.SECURITY_ACCESS_DENIED);
 assert.equal(denied.bytes[0],UDS_SERVICES.NEGATIVE_RESPONSE);
 assert.equal(locked.securityUnlocked,false);
 // An odd security level sends a seed; the even level unlocks.
 const seed=locked.handleRequest([0x27,0x01]);
 assert.equal(seed.serviceId,0x27|0x40);
 assert.equal(locked.handleRequest([0x27,0x02]).serviceId,0x27|0x40);
 assert.equal(locked.securityUnlocked,true);
 // Tester present echoes the sub-function.
 assert.deepEqual(ecu.handleRequest([0x3E,0x00]).bytes,[0x3E|0x40,0x00]);
 // An unsupported service yields a negative response, never a throw.
 const unsupported=ecu.handleRequest([0x55,0x01]);
 assert.equal(unsupported.serviceId,0x55);
 assert.equal(unsupported.nrc,NRC.SERVICE_NOT_SUPPORTED);
 assert.equal(unsupported.bytes[0],UDS_SERVICES.NEGATIVE_RESPONSE);
 // Malformed input is refused at the boundary.
 assert.throws(()=>ecu.handleRequest([]),/Invalid request bytes/);
 assert.throws(()=>ecu.handleRequest('nope'),/Invalid request bytes/);
});

test('runUdsObservation returns one response per request and logs it',()=>{
 const {orchestrator}=fullyRegistered();
 const observation=orchestrator.runUdsObservation({ecuId:'ecu-engine',
  requests:[[0x10,0x01],[0x3E,0x00],[0x27,0x01],[0x55,0x01]]});
 assert.equal(observation.interpretation,'virtual UDS observation');
 assert.equal(observation.ecuId,'ecu-engine');
 assert.equal(observation.responses.length,4);
 assert.equal(observation.responses[0].serviceId,0x50);
 assert.equal(observation.responses[3].nrc,NRC.SERVICE_NOT_SUPPORTED);
 assert.equal(orchestrator.networkStatistics().udsObservations,1);
 assert.throws(()=>orchestrator.runUdsObservation({ecuId:'nope',requests:[]}),/Simulator uds:nope not found/);
});

/* =========================== MQTT interconnection ============================ */

test('topic matching drives delivery to connected subscribers only',()=>{
 assert.equal(topicMatches('zarc/+/status','zarc/engine/status'),true);
 assert.equal(topicMatches('zarc/+/status','zarc/engine/other'),false);
 assert.equal(topicMatches('zarc/+/status','zarc/a/b/status'),false);
 const broker=createVirtualBroker({brokerId:'mqtt-x'});
 broker.connect('publisher');
 broker.connect('subscriber');
 // A client that never connected cannot subscribe at all.
 assert.throws(()=>broker.subscribe({clientId:'ghost',filter:'zarc/#'}),/Client ghost not connected/);
 broker.subscribe({clientId:'subscriber',filter:'zarc/engine/status'});
 const delivered=broker.publish({topic:'zarc/engine/status',payload:'ok',qos:0,retain:true});
 assert.equal(delivered.delivered.length,1);
 assert.equal(delivered.delivered[0].clientId,'subscriber');
 // A non-matching topic reaches nobody.
 assert.equal(broker.publish({topic:'zarc/other/status',payload:'x'}).delivered.length,0);
 // A retained message is replayed to a later subscriber.
 broker.connect('late');
 const suback=broker.subscribe({clientId:'late',filter:'zarc/engine/status'});
 assert.equal(suback.retainedDeliveries.length,1);
 assert.equal(suback.retainedDeliveries[0].topic,'zarc/engine/status');
 assert.ok(broker.getRetained('zarc/engine/status'));
 assert.equal(broker.getRetained('zarc/never/published'),null);
 // QoS 2 is not supported by the virtual broker.
 assert.throws(()=>broker.publish({topic:'t',payload:'x',qos:2}),/Only QoS 0 and 1 supported/);
});

test('a virtual client connects, subscribes and publishes through its broker',()=>{
 const broker=createVirtualBroker({brokerId:'mqtt-client'});
 const client=createVirtualClient({broker,clientId:'ecu-engine'});
 assert.equal(client.connected,false);
 // Every operation is gated on the connection.
 assert.throws(()=>client.publish('t','x'),/Client not connected/);
 assert.throws(()=>client.subscribe('t'),/Client not connected/);
 client.connect();
 assert.equal(client.connected,true);
 client.subscribe('zarc/engine/status');
 client.publish('zarc/engine/status','ok');
 assert.deepEqual(client.receive(),[]);
 // A second client cannot reuse a connected id.
 assert.throws(()=>broker.connect('ecu-engine'),/Client ecu-engine already connected/);
 client.disconnect();
 assert.equal(client.connected,false);
});

test('runMqttObservation needs a connected subscriber before it can subscribe',()=>{
 const {orchestrator}=fullyRegistered();
 const broker=orchestrator.getSimulator('mqtt:vehicle-mqtt').broker;
 // Without a prior connect the subscribe config is refused, not ignored.
 assert.throws(()=>orchestrator.runMqttObservation({brokerId:'vehicle-mqtt',
  subscribeConfig:{clientId:'tester',filter:'zarc/+/status'},
  publishConfig:{topic:'zarc/engine/status',payload:'ok'}}),/Client tester not connected/);
 broker.connect('tester');
 const observation=orchestrator.runMqttObservation({brokerId:'vehicle-mqtt',
  subscribeConfig:{clientId:'tester',filter:'zarc/+/status'},
  publishConfig:{topic:'zarc/engine/status',payload:'ok',qos:0,retain:true}});
 assert.equal(observation.interpretation,'virtual MQTT observation');
 assert.equal(observation.brokerId,'vehicle-mqtt');
 assert.equal(observation.publishResult.delivered.length,1);
 assert.equal(orchestrator.networkStatistics().mqttObservations,1);
 // Publish-only is a legal observation.
 broker.connect('publisher');
 const publishOnly=orchestrator.runMqttObservation({brokerId:'vehicle-mqtt',
  publishConfig:{topic:'zarc/body/status',payload:'ok'}});
 assert.equal(publishOnly.publishResult.delivered.length,1);
 assert.throws(()=>orchestrator.runMqttObservation({brokerId:'nope',publishConfig:{topic:'t',payload:'x'}}),
  /Simulator mqtt:nope not found/);
});

/* ============================ fault isolation gate =========================== */

test('fault injection requires VIRTUAL-ONLY isolation authorization',()=>{
 const {orchestrator}=fullyRegistered();
 const observation=orchestrator.runFaultObservation({faultType:'bit-corruption',
  severity:'medium',target:'can:0x100',payload:new Uint8Array([0,100,0,0,0,0,0,0])});
 assert.equal(observation.interpretation,'virtual fault observation');
 assert.equal(observation.faultType,'bit-corruption');
 assert.equal(observation.severity,'medium');
 assert.equal(observation.target,'can:0x100');
 assert.ok(observation.result.description.length>0);
 assert.equal(observation.isolation,'VIRTUAL-ONLY');
 assert.equal(orchestrator.networkStatistics().faultObservations,1);
});

test('the fault injector gate refuses a missing, tampered or unknown fault type',()=>{
 const authorization=verifyIsolationAuthorization();
 assert.equal(authorization.authorized,true);
 assert.equal(authorization.environment,'VIRTUAL-ONLY');
 assert.equal(authorization.physicalInterfacesForbidden,true);
 // No authorization at all is refused, and the refusal names the reason.
 assert.throws(()=>createFaultInjector({faultType:FAULT_TYPES.BIT_CORRUPTION}),/requires virtual-only authorization/);
 // The gate checks both fields, not merely their presence.
 assert.throws(()=>createFaultInjector({faultType:FAULT_TYPES.BIT_CORRUPTION,
  authorization:{...authorization,authorized:false}}),/requires virtual-only authorization/);
 assert.throws(()=>createFaultInjector({faultType:FAULT_TYPES.BIT_CORRUPTION,
  authorization:{...authorization,environment:'PHYSICAL'}}),/requires virtual-only authorization/);
 // An unknown fault type or severity is refused even under a valid token.
 assert.throws(()=>createFaultInjector({faultType:'not-a-fault',authorization}),/Invalid fault type/);
 assert.throws(()=>createFaultInjector({faultType:FAULT_TYPES.BIT_CORRUPTION,severity:'catastrophic',authorization}),/Invalid severity/);
 // A target with no payload is refused at the apply boundary.
 const injector=createFaultInjector({faultType:FAULT_TYPES.BIT_CORRUPTION,authorization});
 assert.throws(()=>injector.applyFault({target:'can:0x100'}),/Invalid payload/);
 // The orchestrator's fault path computes its own token, so it can only ever run
 // virtual-only; every declared fault type produces a description.
 const {orchestrator}=fullyRegistered();
 for(const faultType of Object.values(FAULT_TYPES)){
  const observation=orchestrator.runFaultObservation({faultType,severity:SEVERITY.HIGH,
   target:'can:0x100',payload:new Uint8Array([1,2,3,4])});
  assert.equal(observation.isolation,'VIRTUAL-ONLY');
  assert.ok(observation.result.description.length>0,faultType+' produced no description');
 }
 assert.equal(orchestrator.networkStatistics().faultObservations,Object.values(FAULT_TYPES).length);
});

/* ====================== cross-bus and whole-network checks =================== */

test('a gateway ECU is reachable from two different buses',()=>{
 const {orchestrator}=fullyRegistered();
 const powertrain=orchestrator.getSimulator('can:can-powertrain').bus;
 const body=orchestrator.getSimulator('can:can-body').bus;
 // The gateway is declared on both channels, so it receives from each.
 assert.ok(powertrain.nodes.includes('gateway'));
 assert.ok(body.nodes.includes('gateway'));
 const fromEngine=powertrain.transmit({nodeId:'ecu-engine',messageId:0x100,bytes:[1],atNs:0});
 const fromBody=body.transmit({nodeId:'ecu-body',messageId:0x100,bytes:[2],atNs:0});
 assert.ok(fromEngine.receivers.includes('gateway'));
 assert.ok(fromBody.receivers.includes('gateway'));
 // But the two buses are separate: neither frame appears on the other.
 assert.equal(powertrain.frames().length,1);
 assert.equal(body.frames().length,1);
 assert.equal(powertrain.frames()[0].channel,'can-powertrain');
 assert.equal(body.frames()[0].channel,'can-body');
 // A node on one bus cannot transmit on the other.
 assert.throws(()=>body.transmit({nodeId:'ecu-engine',messageId:0x100,bytes:[1],atNs:0}),/Unknown transmitting node/);
});

test('networkStatistics counts every observation type and lists every simulator',()=>{
 const {orchestrator}=fullyRegistered();
 orchestrator.runCanObservation({busId:'can-powertrain',plan:CAN_PLAN,definitions:CAN_DEFINITIONS,durationNs:1_000_000});
 orchestrator.runLinObservation({clusterId:'lin-wipers',cycles:1});
 orchestrator.runUdsObservation({ecuId:'ecu-engine',requests:[[0x3E,0x00]]});
 orchestrator.runMqttObservation({brokerId:'vehicle-mqtt',publishConfig:{topic:'t',payload:'x'}});
 const stats=orchestrator.networkStatistics();
 assert.equal(stats.schema,'zarc-studio.network-statistics/1');
 assert.equal(stats.totalObservations,4);
 assert.equal(stats.canObservations,1);
 assert.equal(stats.linObservations,1);
 assert.equal(stats.someIpObservations,0);
 assert.equal(stats.udsObservations,1);
 assert.equal(stats.mqttObservations,1);
 assert.equal(stats.faultObservations,0);
 assert.equal(stats.simulators.length,7);
 assert.equal(stats.basis,'simulated');
 assert.equal(stats.isolation,'VIRTUAL-ONLY');
 // The log accessor hands back copies, so a caller cannot rewrite history.
 const log=orchestrator.observationLog();
 log.length=0;
 assert.equal(orchestrator.observationLog().length,4);
});

test('validateNetworkDesign blesses a topology whose every channel is simulated',()=>{
 const {topology,orchestrator}=fullyRegistered();
 const result=validateNetworkDesign({topology,orchestrator});
 assert.equal(result.schema,'zarc-studio.network-design-validation/1');
 assert.equal(result.valid,true);
 assert.deepEqual(result.issues,[]);
 assert.equal(result.simulatorCount,7);
 assert.equal(result.nodeCount,4);
 assert.equal(result.channelCount,3);
 assert.throws(()=>validateNetworkDesign({topology,orchestrator:{}}),/Invalid orchestrator/);
 assert.throws(()=>validateNetworkDesign({topology:{},orchestrator}),/Invalid topology/);
});

test('validateNetworkDesign reports an unconnected node and an un-simulated channel',()=>{
 const topology=createNetworkTopology({name:'gap-network',
  nodes:[{id:'lonely',type:'ecu'},{id:'gw',type:'gateway'}],
  channels:[{id:'can0',protocol:'can',connectedNodes:['gw']}]});
 const orchestrator=createNetworkOrchestrator({topology});
 const result=validateNetworkDesign({topology,orchestrator});
 assert.equal(result.valid,false);
 assert.equal(result.issues.length,2);
 assert.ok(result.issues.includes('Node lonely is not connected to any channel'));
 assert.ok(result.issues.includes('Channel can0 (can) has no registered simulator'));
 // Registering a simulator clears the channel issue but not the node issue.
 orchestrator.registerCanBus('can0');
 const after=validateNetworkDesign({topology,orchestrator});
 assert.equal(after.valid,false);
 assert.deepEqual(after.issues,['Node lonely is not connected to any channel']);
});

test('two identical orchestrators produce byte-identical observation logs',()=>{
 const run=()=>{
  const {orchestrator}=fullyRegistered();
  orchestrator.runCanObservation({busId:'can-powertrain',plan:CAN_PLAN,definitions:CAN_DEFINITIONS,durationNs:1_000_000});
  orchestrator.runLinObservation({clusterId:'lin-wipers',cycles:2});
  orchestrator.runUdsObservation({ecuId:'ecu-engine',requests:[[0x10,0x01],[0x3E,0x00]]});
  orchestrator.runMqttObservation({brokerId:'vehicle-mqtt',publishConfig:{topic:'t',payload:'x'}});
  return JSON.stringify(orchestrator.observationLog());
 };
 const first=run(),second=run();
 assert.equal(first,second);
 assert.ok(first.length>0);
 // The observation log is a copy, so a caller cannot mutate the orchestrator's history.
 const {orchestrator}=fullyRegistered();
 orchestrator.runUdsObservation({ecuId:'ecu-engine',requests:[[0x3E,0x00]]});
 const log=orchestrator.observationLog();
 log[0].interpretation='tampered';
 assert.equal(orchestrator.observationLog()[0].interpretation,'virtual UDS observation');
});
