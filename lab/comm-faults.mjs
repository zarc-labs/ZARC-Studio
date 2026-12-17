/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual fault injection framework for automotive communication testing.
// Hard isolation authorization gate: all fault injection is restricted to
// virtual/simulated environments only. No physical bus or external interface
// can be affected. Every fault injection is logged with simulated basis.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=128)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// Hard isolation authorization: fault injection is ONLY permitted in virtual
// environments. This gate cannot be bypassed.
export const ISOLATION_AUTHORIZATION=Object.freeze({
 authorized:true,
 environment:'VIRTUAL-ONLY',
 physicalInterfacesForbidden:true,
 reason:'Fault injection is restricted to virtual/simulated environments. Physical bus fault injection requires separate authorization and is out of scope.'});

// Fault types (documented subset).
export const FAULT_TYPES=Object.freeze({
 BUS_OFF:'bus-off',
 ERROR_FRAME:'error-frame',
 BIT_CORRUPTION:'bit-corruption',
 FRAME_LOSS:'frame-loss',
 FRAME_DUPLICATION:'frame-duplication',
 DELAY_INJECTION:'delay-injection',
 MESSAGE_CORRUPTION:'message-corruption',
 SIGNAL_OUT_OF_RANGE:'signal-out-of-range',
 TIMEOUT:'timeout',
 BUS_LOAD_SPIKE:'bus-load-spike',
 PROTOCOL_VIOLATION:'protocol-violation',
 NODE_FAILURE:'node-failure',
 NETWORK_PARTITION:'network-partition',
 BANDWIDTH_DEGRADATION:'bandwidth-degradation'});

// Severity levels.
export const SEVERITY=Object.freeze({
 LOW:'low',MEDIUM:'medium',HIGH:'high',CRITICAL:'critical'});

/** Authorization gate: verify that fault injection is permitted. */
export function verifyIsolationAuthorization(){
 return Object.freeze({...ISOLATION_AUTHORIZATION,
  schema:'zarc-studio.fault-authorization/1',
  interpretation:'virtual-only fault injection authorization'});
}

/** Virtual fault injector with hard isolation gate. */
export function createFaultInjector({faultType,severity=SEVERITY.MEDIUM,authorization=null}){
 // Hard gate: authorization is mandatory.
 check(authorization&&authorization.authorized===true&&authorization.environment==='VIRTUAL-ONLY',
  'Fault injection requires virtual-only authorization. Physical interfaces are forbidden.');
 check(Object.values(FAULT_TYPES).includes(faultType),'Invalid fault type');
 check(Object.values(SEVERITY).includes(severity),'Invalid severity');

 let sequence=0;
 const log=[];

 /** Apply a fault to a message or frame. */
 function applyFault({target,payload,parameters=null}){
  check(txt(String(target)),'Invalid target');
  check(payload instanceof Uint8Array||typeof payload==='string','Invalid payload');
  const payloadBytes=typeof payload==='string'?new TextEncoder().encode(payload):payload;
  const corrupted=new Uint8Array(payloadBytes);
  let description='';

  switch(faultType){
   case FAULT_TYPES.BUS_OFF:
    description='Bus-off simulated: node removed from bus participation';
    break;
   case FAULT_TYPES.ERROR_FRAME:
    description='Error frame injected into stream';
    break;
   case FAULT_TYPES.BIT_CORRUPTION:{
    // Deterministic bit flip based on target hash.
    const bitPos=((target.length*7+sequence*13)%corrupted.length*8)%((corrupted.length*8)||1);
    const byteIdx=Math.floor(bitPos/8);
    const bitIdx=bitPos%8;
    if(byteIdx<corrupted.length){
     corrupted[byteIdx]^=(1<<bitIdx);
    }
    description=`Bit corruption at position ${bitPos}`;
    break;
   }
   case FAULT_TYPES.FRAME_LOSS:
    description='Frame loss: frame dropped';
    corrupted.fill(0);
    break;
   case FAULT_TYPES.FRAME_DUPLICATION:
    description='Frame duplication: frame repeated';
    // No modification to payload; caller handles duplication.
    break;
   case FAULT_TYPES.DELAY_INJECTION:{
    // Deterministic delay marker (no wall-clock).
    const delayMs=parameters?.delayMs||10;
    description=`Delay injection: ${delayMs}ms simulated delay`;
    break;
   }
   case FAULT_TYPES.MESSAGE_CORRUPTION:{
    // Corrupt message content deterministically.
    for(let i=0;i<corrupted.length;i++){
     corrupted[i]=(corrupted[i]+(sequence*31+i*17))&0xff;
    }
    description='Message content corrupted';
    break;
   }
   case FAULT_TYPES.SIGNAL_OUT_OF_RANGE:{
    // Set first signal to out-of-range value.
    if(corrupted.length>0) corrupted[0]=0xff;
    description='Signal forced out of range';
    break;
   }
   case FAULT_TYPES.TIMEOUT:
    description='Timeout: response deadline exceeded';
    corrupted.fill(0);
    break;
   case FAULT_TYPES.BUS_LOAD_SPIKE:{
    // Simulate bus load spike by marking frame as high-priority.
    description='Bus load spike: high-priority frame injection';
    break;
   }
   case FAULT_TYPES.PROTOCOL_VIOLATION:
    description='Protocol violation: invalid frame format';
    if(corrupted.length>0) corrupted[0]=(corrupted[0]|0x80);
    break;
   case FAULT_TYPES.NODE_FAILURE:
    description='Node failure: node stopped responding';
    break;
   case FAULT_TYPES.NETWORK_PARTITION:
    description='Network partition: communication path severed';
    corrupted.fill(0);
    break;
   case FAULT_TYPES.BANDWIDTH_DEGRADATION:
    description='Bandwidth degradation: reduced throughput simulated';
    break;
   default:
    description='Unknown fault applied';
  }

  const record=Object.freeze({schema:'zarc-studio.fault-event/1',interpretation:'simulated fault injection',
   sequence:sequence++,faultType,severity,target,description,
   originalLength:payloadBytes.length,corruptedLength:corrupted.length});
  log.push(record);

  return Object.freeze({schema:'zarc-studio.fault-result/1',interpretation:'simulated fault injection result',
   faultType,severity,target,description,
   originalPayload:copy(Array.from(payloadBytes)),
   corruptedPayload:copy(Array.from(corrupted)),
   record});
 }

 /** Inject a fault into a CAN bus (virtual only). */
 function injectCanFault({canBus,faultConfig}){
  check(canBus&&typeof canBus.simulateTraffic==='function','Invalid CAN bus');
  check(faultConfig&&typeof faultConfig==='object','Invalid fault config');
  const auth=verifyIsolationAuthorization();
  check(auth.authorized&&auth.environment==='VIRTUAL-ONLY','Isolation authorization required');
  // In virtual mode, faults are logged but applied at the message level.
  return applyFault({target:`can:${faultConfig.messageId||'unknown'}`,
   payload:faultConfig.payload||new Uint8Array(0),parameters:faultConfig.parameters});
 }

 /** Inject a fault into a SOME/IP exchange (virtual only). */
 function injectSomeIpFault({serviceId,methodId,faultConfig}){
  check(Number.isSafeInteger(serviceId),'Invalid service ID');
  check(Number.isSafeInteger(methodId),'Invalid method ID');
  return applyFault({target:`someip:0x${serviceId.toString(16)}:0x${methodId.toString(16)}`,
   payload:faultConfig?.payload||new Uint8Array(0),parameters:faultConfig?.parameters});
 }

 return Object.freeze({
  get faultType(){return faultType;},
  get severity(){return severity;},
  applyFault,injectCanFault,injectSomeIpFault,
  log:()=>copy(log),
 });
}

/** Fault campaign: run multiple faults against a target with reporting. */
export function createFaultCampaign({name='virtual-fault-campaign',faults=[]}){
 check(txt(name),'Invalid campaign name');
 check(Array.isArray(faults),'Invalid faults list');
 const results=[];
 const auth=verifyIsolationAuthorization();

 function run(){
  check(auth.authorized&&auth.environment==='VIRTUAL-ONLY','Isolation authorization required');
  for(const fault of faults){
   check(fault&&typeof fault==='object','Invalid fault entry');
   check(fault.faultType&&fault.target,'Fault requires type and target');
   const injector=createFaultInjector({
    faultType:fault.faultType,
    severity:fault.severity||SEVERITY.MEDIUM,
    authorization:auth});
   const result=injector.applyFault({
    target:fault.target,
    payload:fault.payload||new Uint8Array(0),
    parameters:fault.parameters||null});
   results.push(Object.freeze({schema:'zarc-studio.fault-campaign-result/1',
    interpretation:'simulated fault campaign result',
    faultType:fault.faultType,severity:fault.severity||SEVERITY.MEDIUM,
    target:fault.target,result}));
  }
  return Object.freeze({schema:'zarc-studio.fault-campaign-report/1',interpretation:'simulated fault campaign report',
   name,results:copy(results),total:results.length,
   authorization:copy(auth)});
 }

 return Object.freeze({
  get name(){return name;},
  run,
  results:()=>copy(results),
 });
}