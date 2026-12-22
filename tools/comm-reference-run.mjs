/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Reference run tool for W2-COMMS workstream: demonstrates deterministic
// communication network simulation with committed artifacts. Runs a complete
// campaign across CAN, LIN, SOME/IP, DoIP, UDS, MQTT protocols with fault
// injection and format export. All operations are in-process with simulated
// basis labels and virtual-only isolation.
//
// Every protocol is driven THROUGH the network orchestrator, because binding a
// declared topology to its simulators is the orchestrator's job and the
// observation log it accumulates is what networkStatistics() reports. Calling
// the protocol factories directly would bypass that log and report zeros.
import {createNetworkTopology,createNetworkOrchestrator,validateNetworkDesign} from '../lab/comm-network.mjs';
import {FAULT_TYPES,SEVERITY,verifyIsolationAuthorization} from '../lab/comm-faults.mjs';
import {createZarcNativeConnector,createZarcBridge} from '../lab/comm-zarc-native.mjs';
import {exportNetworkXml,exportSignalsYaml,exportTraceJson} from '../lab/comm-exporters.mjs';
import {canFramesToAsc} from '../lab/comm-asc.mjs';
import {canFramesToPcap} from '../lab/comm-pcap.mjs';
import {formatCompatibilitySummary} from '../lab/comm-compatibility.mjs';
import {feasibilitySummary} from '../lab/comm-transports.mjs';

const BASIS='simulated';
const ISOLATION='VIRTUAL-ONLY';

// Admitted LDF subset: spaced syntax, hyphen-free identifiers, a speed whose
// bps divides 1e9 exactly (bitsPerNanosecond refuses otherwise), and zero
// master jitter so every slot lands on a whole nanosecond.
const LDF_PROFILE=[
 'LIN_description_file;',
 'LIN_protocol_version = "2.1";',
 'LIN_language_version = "2.1";',
 'LIN_speed = 10 kbps;',
 'Nodes { Master: Gateway, 5 ms, 0 ms; Slaves: EngineNode, BodyNode; }',
 'Signals { WiperSpeed: 8, 0, BodyNode, Gateway; WiperStatus: 4, 0, Gateway, BodyNode; }',
 'Frames { WiperCommand: 0x01, Gateway, 1 { WiperStatus, 0; } WiperFeedback: 0x02, BodyNode, 1 { WiperSpeed, 0; } }',
].join('\n');

// A diagnostic tester belongs on a bus it can reach; declaring it with no
// channel is a design gap validateNetworkDesign correctly refuses to bless.
const TOPOLOGY_NODES=Object.freeze([
 {id:'ecu-engine',type:'ecu',description:'Engine control unit'},
 {id:'ecu-body',type:'ecu',description:'Body control unit'},
 {id:'gateway',type:'gateway',description:'Central gateway'},
 {id:'tester',type:'tester',description:'Diagnostic tester'}
]);
const TOPOLOGY_CHANNELS=Object.freeze([
 {id:'can-powertrain',protocol:'can',bitrate:500000,connectedNodes:['ecu-engine','gateway','tester']},
 {id:'can-body',protocol:'can',bitrate:500000,connectedNodes:['ecu-body','gateway']},
 {id:'lin-wipers',protocol:'lin',connectedNodes:['gateway']}
]);

// Virtual CAN frames carry {identifier,payload,startNs}; the ASC and PCAP
// writers consume {id,data,timestamp} in SECONDS. Project rather than pass
// through, or the writers refuse the identifier.
const toTraceFrames=frames=>frames.map(f=>({
 timestamp:f.startNs/1e9,id:f.identifier,dlc:f.dlcBytes,data:f.payload
}));

async function main(){
 console.log('=== W2-COMMS Reference Run ===');
 console.log('Basis:',BASIS);
 console.log('Isolation:',ISOLATION);
 console.log('');

 // 1. Network topology.
 const topology=createNetworkTopology({name:'zarc-virtual-vehicle-network',
  nodes:TOPOLOGY_NODES,channels:TOPOLOGY_CHANNELS});
 console.log('1. Network topology created:',topology.name);
 console.log('   Nodes:',topology.nodes.length);
 console.log('   Channels:',topology.channels.length);

 // 2. Network orchestrator.
 const orchestrator=createNetworkOrchestrator({topology});
 console.log('2. Network orchestrator created');

 // 3. CAN bus simulation: both declared CAN channels, so the design validator
 //    finds a simulator behind every channel.
 const canBus=orchestrator.registerCanBus('can-powertrain',{bitrate:500000});
 const canBodyBus=orchestrator.registerCanBus('can-body',{bitrate:500000});
 console.log('3. CAN buses registered:',canBus.channel,canBodyBus.channel);
 console.log('   can-powertrain nodes:',JSON.stringify(canBus.nodes));
 console.log('   can-body nodes:',JSON.stringify(canBodyBus.nodes));

 // 4. CAN traffic through the orchestrator, so the observation is logged.
 const canResult=orchestrator.runCanObservation({
  busId:'can-powertrain',
  plan:[
   {nodeId:'ecu-engine',messageId:'0x100',atNs:0},
   {nodeId:'gateway',messageId:'0x200',atNs:200_000},
   {nodeId:'ecu-engine',messageId:'0x100',atNs:400_000}
  ],
  definitions:[
   {messageId:'0x100',dlcBytes:8,payload:[0x00,0x64,0x00,0x00,0x00,0x00,0x00,0x00]},
   {messageId:'0x200',dlcBytes:8,payload:[0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x00]}
  ],
  durationNs:1_000_000});
 console.log('4. CAN traffic simulated:',canResult.result.frames.length,'frames,',
  canResult.result.droppedForBusOff,'dropped for bus-off');
 console.log('   bus load utilization:',canResult.busLoad.utilization);

 // 4b. Direct ECU-to-ECU interconnection: every other node on the bus receives.
 const direct=canBus.transmit({nodeId:'ecu-engine',messageId:0x321,bytes:[0x01,0x02,0x03],atNs:0});
 console.log('4b. ECU->ECU frame 0x'+direct.identifier.toString(16),
  'from',direct.nodeId,'-> receivers',JSON.stringify(direct.receivers));

 // 5. LIN schedule over the admitted LDF subset.
 const linTable=orchestrator.registerLinCluster('lin-wipers',{profileText:LDF_PROFILE,
  table:{name:'wiper-schedule',slots:[{frame:'WiperCommand'},{frame:'WiperFeedback'}]}});
 console.log('5. LIN cluster registered:',linTable.name,
  linTable.speedKbps+'kbps','jitter',linTable.jitterMs+'ms','slots',linTable.slots.length);
 const linResult=orchestrator.runLinObservation({clusterId:'lin-wipers',cycles:2});
 console.log('   LIN schedule simulated:',linResult.result.slots.length,'slot records,',
  linResult.result.cycles,'cycles, endNs',linResult.result.endNs);

 // 6. SOME/IP fabric bound to the declared topology nodes.
 const someIpFabric=orchestrator.registerSomeIpFabric('main-fabric');
 console.log('6. SOME/IP fabric registered; nodes:',JSON.stringify(someIpFabric.nodes));
 someIpFabric.offerService({nodeId:'gateway',serviceId:0x1234,instanceId:0x0001,
  interfaceVersion:0,methods:[0x0001],eventgroups:[0x0002]});
 console.log('7. SOME/IP service 0x1234 offered by gateway');

 // 7b. Service discovery and event delivery across ECUs.
 const found=someIpFabric.findService({nodeId:'tester',serviceId:0x1234});
 const acked=someIpFabric.subscribeEventgroup({nodeId:'tester',serviceId:0x1234,eventgroupId:0x0002});
 const event=someIpFabric.publishEvent({nodeId:'gateway',serviceId:0x1234,eventgroupId:0x0002,payload:new Uint8Array([0x01])});
 console.log('7b. SOME/IP discovery: found='+found.found,
  'eventgroup acked='+acked.acked,'event delivered to',JSON.stringify(event.delivered));

 // 7c. An RPC call recorded as an observation. SOME/IP payloads must be
 // Uint8Array; a plain array is refused by the codec rather than coerced.
 const someIpCall=orchestrator.runSomeIpObservation({fabricId:'main-fabric',
  callConfig:{nodeId:'tester',serviceId:0x1234,methodId:0x0001,interfaceVersion:0,
   payload:new Uint8Array([0x00,0x64]),sessionId:0}});
 console.log('   SOME/IP RPC returnCode:',someIpCall.result.decodedResponse.returnCode);

 // 8. DoIP session (a VIN is exactly 17 characters).
 const doipSession=orchestrator.registerDoIpSession('diagnostic-session',{
  testerAddress:0x00E0,
  vehicleVin:'ZARC-VIRT-0000001',
  entityLogicalAddress:0x0001
 });
 console.log('8. DoIP session registered; state='+doipSession.state);

 // 9. UDS virtual ECU. Requests are raw request bytes: [serviceId, subFunction, ...].
 const virtualEcu=orchestrator.registerVirtualEcu('ecu-engine',{
  vin:'ZARC-VIRT-0000001',
  supportedServices:[0x10,0x27,0x3E,0x22,0x14]
 });
 console.log('9. Virtual ECU registered:',virtualEcu.vin);
 const udsResult=orchestrator.runUdsObservation({ecuId:'ecu-engine',
  requests:[[0x10,0x01],[0x3E,0x00],[0x27,0x01],[0x55,0x01]]});
 console.log('   UDS responses:',udsResult.responses.length,
  'first service 0x'+udsResult.responses[0].serviceId.toString(16));

 // 10. MQTT broker. subscribe() requires a connected client, so connect first.
 const mqttBroker=orchestrator.registerMqttBroker('vehicle-mqtt');
 mqttBroker.connect('tester');
 const mqttResult=orchestrator.runMqttObservation({brokerId:'vehicle-mqtt',
  subscribeConfig:{clientId:'tester',filter:'zarc/+/status'},
  publishConfig:{topic:'zarc/engine/status',payload:'ok',qos:0,retain:true}});
 console.log('10. MQTT broker registered; publish delivered to',
  mqttResult.publishResult.delivered?.length??0,'subscriber(s)');

 // 11. Fault injection through the orchestrator, under isolation authorization.
 const auth=verifyIsolationAuthorization();
 console.log('11. Fault injection authorization:',auth.authorized?'GRANTED':'DENIED',
  '('+auth.environment+')');
 const faultResult=orchestrator.runFaultObservation({
  faultType:FAULT_TYPES.BIT_CORRUPTION,
  severity:SEVERITY.MEDIUM,
  target:'can:0x100',
  payload:new Uint8Array([0x00,0x64,0x00,0x00,0x00,0x00,0x00,0x00])
 });
 console.log('12. Fault injected:',faultResult.result.description);

 // 13. ZARC-native connector.
 const zarcConnector=createZarcNativeConnector({connectorId:'zarc-reference-connector'});
 const zarcBridge=createZarcBridge({connector:zarcConnector});
 console.log('13. ZARC-native connector created');

 // 14. Format exports.
 const xmlExport=exportNetworkXml({topology,metadata:{generatedBy:'W2-COMMS reference run'}});
 console.log('14. XML export generated:',xmlExport.content.length,'bytes');

 const yamlExport=exportSignalsYaml({
  signals:[
   {name:'EngineSpeed',startBit:0,length:16,factor:0.25,unit:'rpm'},
   {name:'VehicleSpeed',startBit:16,length:16,factor:0.01,unit:'km/h'}
  ]
 });
 console.log('15. YAML export generated:',yamlExport.content.length,'bytes');

 const jsonExport=exportTraceJson({trace:{can:canResult.result,lin:linResult.result}});
 console.log('16. JSON trace export generated:',jsonExport.content.length,'bytes');

 // 17. ASC format, from projected virtual frames.
 const ascResult=canFramesToAsc({frames:toTraceFrames(canResult.result.frames)});
 console.log('17. ASC format export generated:',ascResult.content.length,'bytes,',
  ascResult.frameCount,'frames');

 // 18. PCAP format, from the same projection.
 const pcapResult=canFramesToPcap({frames:toTraceFrames(canResult.result.frames)});
 console.log('18. PCAP format export generated:',pcapResult.bytes.length,'bytes,',
  pcapResult.packetCount,'packets');

 // 19. Compatibility summary.
 const compatSummary=formatCompatibilitySummary();
 console.log('19. Format compatibility:',compatSummary.supportedCount,'/',compatSummary.totalFormats,'supported');

 // 20. Feasibility summary.
 const feasSummary=feasibilitySummary();
 console.log('20. Protocol feasibility:',feasSummary.implemented.length,'implemented,',
  feasSummary.partial.length,'partial,',feasSummary.feasibilityPending.length,'pending');

 // 21. Network statistics: every orchestrator observation above is counted.
 const stats=orchestrator.networkStatistics();
 console.log('21. Network statistics:');
 console.log('    Total observations:',stats.totalObservations);
 console.log('    CAN observations:',stats.canObservations);
 console.log('    LIN observations:',stats.linObservations);
 console.log('    SOME/IP observations:',stats.someIpObservations);
 console.log('    UDS observations:',stats.udsObservations);
 console.log('    MQTT observations:',stats.mqttObservations);
 console.log('    Fault observations:',stats.faultObservations);
 console.log('    Simulators:',JSON.stringify(stats.simulators));

 // 22. Design validation.
 const designValidation=validateNetworkDesign({topology,orchestrator});
 console.log('22. Network design validation:',designValidation.valid?'VALID':'ISSUES FOUND');
 if(designValidation.issues.length>0){
  console.log('    Issues:',designValidation.issues.join(', '));
 }

 console.log('');
 console.log('=== Reference run complete ===');
 console.log('Basis:',BASIS);
 console.log('Isolation:',ISOLATION);
 console.log('No physical interfaces accessed.');
 console.log('All simulations are deterministic and in-process.');

 return {
  success:true,
  basis:BASIS,
  isolation:ISOLATION,
  topology,
  statistics:stats,
  designValidation,
  compatSummary,
  feasSummary
 };
}

main().then(result=>{
 if(result.success){
  console.log('\nSUCCESS: Reference run completed.');
  process.exit(0);
 }else{
  console.error('\nFAILURE: Reference run failed.');
  process.exit(1);
 }
}).catch(err=>{
 console.error('\nERROR:',err.message);
 console.error(err.stack);
 process.exit(1);
});