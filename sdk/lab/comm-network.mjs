/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Network design and observation orchestration layer. Combines protocol
// simulators (CAN, LIN, SOME/IP, DoIP, UDS, MQTT) into a cohesive virtual
// network with topology, scheduling, statistics, and fault observation.
// All operations are in-process with simulated basis labels and virtual-only
// isolation. No physical interfaces.
import {createCanBus,simulateCanTraffic} from './comm-can.mjs';
import {createLinScheduleTable,runLinSchedule} from './comm-lin.mjs';
import {createSomeIpFabric} from './comm-someip.mjs';
import {createDoIpSession} from './comm-doip.mjs';
import {createVirtualEcu} from './comm-uds.mjs';
import {createVirtualBroker} from './comm-mqtt.mjs';
import {createFaultInjector,verifyIsolationAuthorization} from './comm-faults.mjs';
import {measureBusLoad,BASIS,ISOLATION} from './comm-bus.mjs';
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=128)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export {BASIS,ISOLATION};

/** Virtual network topology: nodes, channels, and connections. */
export function createNetworkTopology({name='virtual-network',nodes=[],channels=[]}){
 check(txt(name),'Invalid network name');
 check(Array.isArray(nodes),'Nodes must be an array');
 check(Array.isArray(channels),'Channels must be an array');
 const nodeMap=new Map();
 for(const node of nodes){
  check(node&&txt(node.id),'Invalid node');
  nodeMap.set(node.id,{...node,type:node.type||'unknown'});
 }
 const channelMap=new Map();
 for(const channel of channels){
  check(channel&&txt(channel.id),'Invalid channel');
  channelMap.set(channel.id,{...channel,protocol:channel.protocol||'unknown'});
 }
 return Object.freeze({
  schema:'zarc-studio.network-topology/1',interpretation:'virtual network topology',
  name,nodes:copy(nodes),channels:copy(channels),
  nodeMap:copy(Object.fromEntries(nodeMap)),
  channelMap:copy(Object.fromEntries(channelMap)),
 });
}

/** Virtual network orchestrator: manages multiple protocol simulators. */
export function createNetworkOrchestrator({topology}){
 check(topology&&topology.schema==='zarc-studio.network-topology/1','Invalid topology');
 const simulators=new Map();
 const observationLog=[];
 let sequence=0;

 // The bus identity, protocol and node population all come from the declared
 // topology channel: the orchestrator exists to bind declared topology to
 // simulators, so a bus that is not declared, or declared as a non-CAN channel,
 // is a design error rather than something to paper over with a default.
 function registerCanBus(busId,{bitrate=500000,dbcProfile=null}={}){
  check(txt(busId),'Invalid bus ID');
  const channel=topology.channelMap[busId];
  check(channel,`Bus ${busId} is not a declared topology channel`);
  check(channel.protocol==='can',`Declared channel ${busId} is not a CAN channel`);
  const bus=createCanBus({channel:busId,arbitrationRateBps:bitrate,nodes:channel.connectedNodes??[]});
  simulators.set(`can:${busId}`,{type:'can',bus,dbcProfile});
  return bus;
 }

 function registerLinCluster(clusterId,{profileText=null,profile=null,table=null}={}){
  check(txt(clusterId),'Invalid cluster ID');
  // A LIN cluster is only real once its schedule table is built over the
  // admitted LDF subset; the table carries the speed and jitter the run uses.
  const built=createLinScheduleTable({profileText,profile,table});
  simulators.set(`lin:${clusterId}`,{type:'lin',clusterId,table:built});
  return built;
 }

 function registerSomeIpFabric(fabricId){
  check(txt(fabricId),'Invalid fabric ID');
  // The declared topology nodes are the fabric's participant set; offerService
  // and callMethod refuse a nodeId outside it.
  const fabric=createSomeIpFabric({nodes:topology.nodes.map(node=>node.id)});
  simulators.set(`someip:${fabricId}`,{type:'someip',fabric});
  return fabric;
 }

 function registerDoIpSession(sessionId,{testerAddress,vehicleVin,entityLogicalAddress}={}){
  check(txt(sessionId),'Invalid session ID');
  const session=createDoIpSession({testerAddress,vehicleVin,entityLogicalAddress});
  simulators.set(`doip:${sessionId}`,{type:'doip',session});
  return session;
 }

 function registerVirtualEcu(ecuId,{vin,supportedServices}={}){
  check(txt(ecuId),'Invalid ECU ID');
  const ecu=createVirtualEcu({vin,supportedServices});
  simulators.set(`uds:${ecuId}`,{type:'uds',ecu});
  return ecu;
 }

 function registerMqttBroker(brokerId){
  check(txt(brokerId),'Invalid broker ID');
  const broker=createVirtualBroker({brokerId});
  simulators.set(`mqtt:${brokerId}`,{type:'mqtt',broker});
  return broker;
 }

 function getSimulator(key){
  check(simulators.has(key),`Simulator ${key} not found`);
  return simulators.get(key);
 }

 function listSimulators(){
  return Object.freeze(copy([...simulators.keys()]));
 }

 /** Run a CAN traffic simulation and record observations.
   *  durationNs is the declared observation window the bus load is measured
   *  against; measureBusLoad refuses a window any frame outlives, and it takes
   *  bare {startNs,endNs} intervals, so the traffic frames are projected onto
   *  the bus rather than passed through whole. */
 function runCanObservation({busId,plan,definitions=[],atOffsetNs=0,durationNs}){
  const sim=getSimulator(`can:${busId}`);
  check(sim.type==='can','Not a CAN simulator');
  const result=simulateCanTraffic({bus:sim.bus,plan,definitions,atOffsetNs});
  const observation=Object.freeze({schema:'zarc-studio.network-observation/1',interpretation:'virtual CAN observation',
   sequence:sequence++,busId,result,
   busLoad:measureBusLoad({channel:busId,frames:result.frames.map(frame=>({startNs:frame.startNs,endNs:frame.endNs})),durationNs}),
   basis:BASIS,isolation:ISOLATION});
  observationLog.push(observation);
  return observation;
 }

 /** Run a LIN schedule and record observations. */
 function runLinObservation({clusterId,cycles,startNs=0}){
  const sim=getSimulator(`lin:${clusterId}`);
  check(sim.type==='lin','Not a LIN simulator');
  const result=runLinSchedule({table:sim.table,cycles,startNs});
  const observation=Object.freeze({schema:'zarc-studio.network-observation/1',interpretation:'virtual LIN observation',
   sequence:sequence++,clusterId,result,
   basis:BASIS,isolation:ISOLATION});
  observationLog.push(observation);
  return observation;
 }

 /** Run a SOME/IP RPC call and record observations. */
 function runSomeIpObservation({fabricId,callConfig}){
  const sim=getSimulator(`someip:${fabricId}`);
  check(sim.type==='someip','Not a SOME/IP simulator');
  const result=sim.fabric.callMethod(callConfig);
  const observation=Object.freeze({schema:'zarc-studio.network-observation/1',interpretation:'virtual SOME/IP observation',
   sequence:sequence++,fabricId,result,
   basis:BASIS,isolation:ISOLATION});
  observationLog.push(observation);
  return observation;
 }

 /** Run a UDS diagnostic session and record observations. */
 function runUdsObservation({ecuId,requests}){
  const sim=getSimulator(`uds:${ecuId}`);
  check(sim.type==='uds','Not a UDS simulator');
  const responses=requests.map(req=>sim.ecu.handleRequest(req));
  const observation=Object.freeze({schema:'zarc-studio.network-observation/1',interpretation:'virtual UDS observation',
   sequence:sequence++,ecuId,responses,
   basis:BASIS,isolation:ISOLATION});
  observationLog.push(observation);
  return observation;
 }

 /** Run an MQTT publish/subscribe cycle and record observations. */
 function runMqttObservation({brokerId,publishConfig,subscribeConfig}){
  const sim=getSimulator(`mqtt:${brokerId}`);
  check(sim.type==='mqtt','Not an MQTT simulator');
  // Subscribe first.
  if(subscribeConfig){
   sim.broker.subscribe(subscribeConfig);
  }
  // Then publish.
  const publishResult=sim.broker.publish(publishConfig);
  const observation=Object.freeze({schema:'zarc-studio.network-observation/1',interpretation:'virtual MQTT observation',
   sequence:sequence++,brokerId,publishResult,
   basis:BASIS,isolation:ISOLATION});
  observationLog.push(observation);
  return observation;
 }

 /** Inject a fault and record the observation. */
 function runFaultObservation({faultType,target,severity,payload}){
  const auth=verifyIsolationAuthorization();
  check(auth.authorized&&auth.environment==='VIRTUAL-ONLY','Isolation authorization required');
  const injector=createFaultInjector({faultType,severity,authorization:auth});
  const result=injector.applyFault({target,payload});
  const observation=Object.freeze({schema:'zarc-studio.network-observation/1',interpretation:'virtual fault observation',
   sequence:sequence++,faultType,target,severity,result,
   basis:BASIS,isolation:ISOLATION});
  observationLog.push(observation);
  return observation;
 }

 /** Generate network statistics summary. */
 function networkStatistics(){
  const canObservations=observationLog.filter(o=>o.interpretation.includes('CAN'));
  const linObservations=observationLog.filter(o=>o.interpretation.includes('LIN'));
  const someIpObservations=observationLog.filter(o=>o.interpretation.includes('SOME/IP'));
  const udsObservations=observationLog.filter(o=>o.interpretation.includes('UDS'));
  const mqttObservations=observationLog.filter(o=>o.interpretation.includes('MQTT'));
  const faultObservations=observationLog.filter(o=>o.interpretation.includes('fault'));
  return Object.freeze({schema:'zarc-studio.network-statistics/1',interpretation:'virtual network statistics',
   totalObservations:observationLog.length,
   canObservations:canObservations.length,
   linObservations:linObservations.length,
   someIpObservations:someIpObservations.length,
   udsObservations:udsObservations.length,
   mqttObservations:mqttObservations.length,
   faultObservations:faultObservations.length,
   simulators:listSimulators(),
   basis:BASIS,isolation:ISOLATION});
 }

 return Object.freeze({
  get topology(){return topology;},
  registerCanBus,registerLinCluster,registerSomeIpFabric,
  registerDoIpSession,registerVirtualEcu,registerMqttBroker,
  getSimulator,listSimulators,
  runCanObservation,runLinObservation,runSomeIpObservation,
  runUdsObservation,runMqttObservation,runFaultObservation,
  networkStatistics,
  observationLog:()=>copy(observationLog),
 });
}

/** Network design validator: check topology completeness. */
export function validateNetworkDesign({topology,orchestrator}){
 check(topology&&topology.schema==='zarc-studio.network-topology/1','Invalid topology');
 check(orchestrator&&typeof orchestrator.listSimulators==='function','Invalid orchestrator');
 const issues=[];
 const simulators=orchestrator.listSimulators();

 // Check that each channel has at least one simulator.
 for(const channel of topology.channels){
  const hasSimulator=simulators.some(s=>s.includes(channel.protocol));
  if(!hasSimulator){
   issues.push(`Channel ${channel.id} (${channel.protocol}) has no registered simulator`);
  }
 }

 // Check that each node is connected to at least one channel.
 for(const node of topology.nodes){
  const connected=topology.channels.some(ch=>
   ch.connectedNodes&&ch.connectedNodes.includes(node.id));
  if(!connected){
   issues.push(`Node ${node.id} is not connected to any channel`);
  }
 }

 return Object.freeze({schema:'zarc-studio.network-design-validation/1',interpretation:'virtual network design validation',
  valid:issues.length===0,issues:copy(issues),
  simulatorCount:simulators.length,
  nodeCount:topology.nodes.length,
  channelCount:topology.channels.length,
  basis:BASIS,isolation:ISOLATION});
}