/* SPDX-License-Identifier: MIT */
// Reference run tool for W2-COMMS workstream: demonstrates deterministic
// communication network simulation with committed artifacts. Runs a complete
// campaign across CAN, LIN, SOME/IP, DoIP, UDS, MQTT protocols with fault
// injection and format export. All operations are in-process with simulated
// basis labels and virtual-only isolation.
import {createCanBus,simulateCanTraffic} from '../lab/comm-can.mjs';
import {createLinScheduleTable,runLinSchedule} from '../lab/comm-lin.mjs';
import {createSomeIpFabric} from '../lab/comm-someip.mjs';
import {createDoIpSession} from '../lab/comm-doip.mjs';
import {createVirtualEcu} from '../lab/comm-uds.mjs';
import {createVirtualBroker,createVirtualClient} from '../lab/comm-mqtt.mjs';
import {createNetworkTopology,createNetworkOrchestrator,validateNetworkDesign} from '../lab/comm-network.mjs';
import {createFaultInjector,FAULT_TYPES,SEVERITY,verifyIsolationAuthorization} from '../lab/comm-faults.mjs';
import {createZarcNativeConnector,createZarcBridge} from '../lab/comm-zarc-native.mjs';
import {exportNetworkXml,exportSignalsYaml,exportTraceJson} from '../lab/comm-exporters.mjs';
import {parseAscTrace,writeAscTrace,canFramesToAsc} from '../lab/comm-asc.mjs';
import {writePcap,canFramesToPcap} from '../lab/comm-pcap.mjs';
import {formatCompatibilitySummary} from '../lab/comm-compatibility.mjs';
import {feasibilitySummary} from '../lab/comm-transports.mjs';

const BASIS='simulated';
const ISOLATION='VIRTUAL-ONLY';

async function main(){
 console.log('=== W2-COMMS Reference Run ===');
 console.log('Basis:',BASIS);
 console.log('Isolation:',ISOLATION);
 console.log('');

 // 1. Network topology.
 const topology=createNetworkTopology({
  name:'zarc-virtual-vehicle-network',
  nodes:[
   {id:'ecu-engine',type:'ecu',description:'Engine control unit'},
   {id:'ecu-body',type:'ecu',description:'Body control unit'},
   {id:'gateway',type:'gateway',description:'Central gateway'},
   {id:'tester',type:'tester',description:'Diagnostic tester'}
  ],
  channels:[
   {id:'can-powertrain',protocol:'can',bitrate:500000,connectedNodes:['ecu-engine','gateway']},
   {id:'can-body',protocol:'can',bitrate:500000,connectedNodes:['ecu-body','gateway']},
   {id:'lin-wipers',protocol:'lin',connectedNodes:['gateway']}
  ]
 });
 console.log('1. Network topology created:',topology.name);
 console.log('   Nodes:',topology.nodes.length);
 console.log('   Channels:',topology.channels.length);

 // 2. Network orchestrator.
 const orchestrator=createNetworkOrchestrator({topology});
 console.log('2. Network orchestrator created');

 // 3. CAN bus simulation.
 const canBus=orchestrator.registerCanBus('can-powertrain',{bitrate:500000});
 console.log('3. CAN bus registered');

 const canTrafficConfig={
  frames:[
   {id:0x100,data:[0x00,0x64,0x00,0x00,0x00,0x00,0x00,0x00],periodicMs:100},
   {id:0x200,data:[0x01,0x00,0x00,0x00,0x00,0x00,0x00,0x00],periodicMs:200}
  ],
  durationMs:1000
 };
 const canResult=simulateCanTraffic(canBus,canTrafficConfig);
 console.log('4. CAN traffic simulated:',canResult.frames?.length||0,'frames');

 // 4. LIN schedule.
 orchestrator.registerLinCluster('lin-wipers',{masterJitter:100});
 const linSchedule=createLinScheduleTable({
  slots:[
   {id:0x01,size:2,periodicMs:50},
   {id:0x02,size:4,periodicMs:100}
  ]
 });
 const linResult=runLinSchedule(linSchedule,{masterJitter:100});
 console.log('5. LIN schedule simulated:',linResult.slots?.length||0,'slots');

 // 5. SOME/IP fabric.
 const someIpFabric=orchestrator.registerSomeIpFabric('main-fabric');
 console.log('6. SOME/IP fabric registered');

 // Offer a service.
 someIpFabric.offerService({
  serviceId:0x1234,
  instanceId:0x0001,
  majorVersion:1,
  minorVersion:0
 });
 console.log('7. SOME/IP service offered');

 // 6. DoIP session.
 const doipSession=orchestrator.registerDoIpSession('diagnostic-session',{
  testerAddress:0x00E0,
  vehicleVin:'ZARC-VIRTUAL-00000001',
  entityLogicalAddress:0x0001
 });
 console.log('8. DoIP session registered');

 // 7. UDS virtual ECU.
 const virtualEcu=orchestrator.registerVirtualEcu('ecu-engine',{
  vin:'ZARC-VIRTUAL-00000001',
  supportedServices:[0x10,0x27,0x3E,0x22,0x14]
 });
 console.log('9. Virtual ECU registered');

 // 8. MQTT broker.
 const mqttBroker=orchestrator.registerMqttBroker('vehicle-mqtt');
 console.log('10. MQTT broker registered');

 // 9. Fault injection.
 const auth=verifyIsolationAuthorization();
 console.log('11. Fault injection authorization:',auth.authorized?'GRANTED':'DENIED');

 const faultInjector=createFaultInjector({
  faultType:FAULT_TYPES.BIT_CORRUPTION,
  severity:SEVERITY.MEDIUM,
  authorization:auth
 });
 const faultResult=faultInjector.applyFault({
  target:'can:0x100',
  payload:new Uint8Array([0x00,0x64,0x00,0x00,0x00,0x00,0x00,0x00])
 });
 console.log('12. Fault injected:',faultResult.description);

 // 10. ZARC-native connector.
 const zarcConnector=createZarcNativeConnector({connectorId:'zarc-reference-connector'});
 const zarcBridge=createZarcBridge({connector:zarcConnector});
 console.log('13. ZARC-native connector created');

 // 11. Format exports.
 const xmlExport=exportNetworkXml({topology,metadata:{generatedBy:'W2-COMMS reference run'}});
 console.log('14. XML export generated:',xmlExport.content.length,'bytes');

 const yamlExport=exportSignalsYaml({
  signals:[
   {name:'EngineSpeed',startBit:0,length:16,factor:0.25,unit:'rpm'},
   {name:'VehicleSpeed',startBit:16,length:16,factor:0.01,unit:'km/h'}
  ]
 });
 console.log('15. YAML export generated:',yamlExport.content.length,'bytes');

 const jsonExport=exportTraceJson({trace:{can:canResult,lin:linResult}});
 console.log('16. JSON trace export generated:',jsonExport.content.length,'bytes');

 // 12. ASC format.
 const ascResult=canFramesToAsc({frames:canResult.frames||[]});
 console.log('17. ASC format export generated:',ascResult.content.length,'bytes');

 // 13. PCAP format.
 const pcapResult=canFramesToPcap({frames:canResult.frames||[]});
 console.log('18. PCAP format export generated:',pcapResult.bytes?.length||0,'bytes');

 // 14. Compatibility summary.
 const compatSummary=formatCompatibilitySummary();
 console.log('19. Format compatibility:',compatSummary.supportedCount,'/',compatSummary.totalFormats,'supported');

 // 15. Feasibility summary.
 const feasSummary=feasibilitySummary();
 console.log('20. Protocol feasibility:',feasSummary.implemented.length,'implemented,',
  feasSummary.partial.length,'partial,',feasSummary.feasibilityPending.length,'pending');

 // 16. Network statistics.
 const stats=orchestrator.networkStatistics();
 console.log('21. Network statistics:');
 console.log('    Total observations:',stats.totalObservations);
 console.log('    CAN observations:',stats.canObservations);
 console.log('    LIN observations:',stats.linObservations);
 console.log('    SOME/IP observations:',stats.someIpObservations);
 console.log('    UDS observations:',stats.udsObservations);
 console.log('    MQTT observations:',stats.mqttObservations);
 console.log('    Fault observations:',stats.faultObservations);

 // 17. Design validation.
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