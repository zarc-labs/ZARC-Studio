/* SPDX-License-Identifier: MIT */
// Virtual transport-layer emulation for automotive network protocols.
// Provides in-process loopback for TCP/UDP-style request-response patterns,
// plus a feasibility registry for protocols requiring external verification
// (DDS, gRPC, websocket, Serial, IPC, Shared Memory). No real sockets are
// opened. Every exchange is tagged simulated basis and virtual-only isolation.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=128)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// Transport emulation modes.
export const TRANSPORT_MODES=Object.freeze({
 LOOPBACK_ECHO:'loopback-echo',
 LOOPBACK_ECHO_DISCARD:'loopback-echo-discard',
 LOOPBACK_ECHO_MODIFY:'loopback-echo-modify',
 LOOPBACK_DELAY:'loopback-delay'});

// Feasibility categories for protocol support.
export const FEASIBILITY=Object.freeze({
 IMPLEMENTED:'implemented',
 PARTIAL:'partial',
 FEASIBILITY_PENDING:'feasibility-pending',
 LICENSING_PENDING:'licensing-pending',
 SCOPE_PENDING:'scope-pending',
 EXTERNAL_DEPENDENCY:'external-dependency',
 OUT_OF_SCOPE_VIRTUAL:'out-of-scope-virtual'});

/** Virtual loopback transport: echoes requests back as responses. */
export function createLoopbackTransport({mode=TRANSPORT_MODES.LOOPBACK_ECHO,modifyHandler=null}={}){
 check(Object.values(TRANSPORT_MODES).includes(mode),'Invalid transport mode');
 if(mode===TRANSPORT_MODES.LOOPBACK_ECHO_MODIFY){
  check(typeof modifyHandler==='function','Modify handler required for echo-modify mode');
 }
 let sequence=0;
 const log=[];

 function exchange({request,metadata=null}){
  check(request instanceof Uint8Array||typeof request==='string','Invalid request');
  const requestBytes=typeof request==='string'?new TextEncoder().encode(request):request;
  let responseBytes;
  switch(mode){
   case TRANSPORT_MODES.LOOPBACK_ECHO:
    responseBytes=new Uint8Array(requestBytes);
    break;
   case TRANSPORT_MODES.LOOPBACK_ECHO_DISCARD:
    responseBytes=new Uint8Array(0);
    break;
   case TRANSPORT_MODES.LOOPBACK_ECHO_MODIFY:
    responseBytes=modifyHandler(copy(Array.from(requestBytes)));
    check(responseBytes instanceof Uint8Array,'Modify handler must return Uint8Array');
    break;
   case TRANSPORT_MODES.LOOPBACK_DELAY:
    // Deterministic "delay" - just echo (no wall-clock).
    responseBytes=new Uint8Array(requestBytes);
    break;
  }
  const record=Object.freeze({schema:'zarc-studio.transport-event/1',interpretation:'simulated transport exchange',
   sequence:sequence++,mode,requestLength:requestBytes.length,responseLength:responseBytes.length,
   metadata:metadata?copy(metadata):null});
  log.push(record);
  return Object.freeze({schema:'zarc-studio.transport-exchange/1',interpretation:'simulated transport exchange',
   response:copy(Array.from(responseBytes)),mode,record});
 }

 return Object.freeze({
  get mode(){return mode;},
  exchange,
  log:()=>copy(log),
 });
}

/** Feasibility registry entry for a protocol or transport. */
export const PROTOCOL_FEASIBILITY=Object.freeze([
 {name:'CAN',status:FEASIBILITY.IMPLEMENTED,notes:'Virtual CAN/CAN FD simulator in lab/comm-can.mjs'},
 {name:'CAN FD',status:FEASIBILITY.IMPLEMENTED,notes:'CAN FD frame timing in can.mjs'},
 {name:'CAN XL',status:FEASIBILITY.FEASIBILITY_PENDING,notes:'Requires payload length and timing model verification'},
 {name:'LIN',status:FEASIBILITY.IMPLEMENTED,notes:'Virtual LIN schedule simulator in lab/comm-lin.mjs'},
 {name:'Automotive Ethernet',status:FEASIBILITY.PARTIAL,notes:'SOME/IP and DoIP implemented; full Ethernet stack pending'},
 {name:'SOME/IP',status:FEASIBILITY.IMPLEMENTED,notes:'Codec and SD in lab/comm-someip.mjs'},
 {name:'Service Discovery',status:FEASIBILITY.PARTIAL,notes:'SOME/IP-SD implemented; generic SD pending'},
 {name:'DoIP',status:FEASIBILITY.IMPLEMENTED,notes:'Entity identification and routing in lab/comm-doip.mjs'},
 {name:'UDS',status:FEASIBILITY.IMPLEMENTED,notes:'Virtual UDS ECU in lab/comm-uds.mjs'},
 {name:'MQTT',status:FEASIBILITY.IMPLEMENTED,notes:'In-process broker in lab/comm-mqtt.mjs'},
 {name:'DDS',status:FEASIBILITY.FEASIBILITY_PENDING,notes:'Requires QoS model and RTPS subset verification'},
 {name:'TCP',status:FEASIBILITY.IMPLEMENTED,notes:'Virtual loopback in lab/comm-transports.mjs'},
 {name:'UDP',status:FEASIBILITY.IMPLEMENTED,notes:'Virtual loopback in lab/comm-transports.mjs'},
 {name:'gRPC',status:FEASIBILITY.FEASIBILITY_PENDING,notes:'Requires protobuf and HTTP/2 subset verification'},
 {name:'WebSocket',status:FEASIBILITY.FEASIBILITY_PENDING,notes:'Requires HTTP upgrade and frame model verification'},
 {name:'Serial',status:FEASIBILITY.SCOPE_PENDING,notes:'Physical serial is out of virtual scope; virtual serial pending'},
 {name:'IPC',status:FEASIBILITY.SCOPE_PENDING,notes:'Platform-specific IPC requires scope decision'},
 {name:'Shared Memory',status:FEASIBILITY.SCOPE_PENDING,notes:'Platform-specific shared memory requires scope decision'},
 {name:'ZARC-native',status:FEASIBILITY.IMPLEMENTED,notes:'Contract-based batch exchange in lab/comm-zarc-native.mjs'}
]);

/** Build a feasibility summary for reporting. */
export function feasibilitySummary(){
 const implemented=PROTOCOL_FEASIBILITY.filter(p=>p.status===FEASIBILITY.IMPLEMENTED).map(p=>p.name);
 const partial=PROTOCOL_FEASIBILITY.filter(p=>p.status===FEASIBILITY.PARTIAL).map(p=>p.name);
 const pending=PROTOCOL_FEASIBILITY.filter(p=>p.status===FEASIBILITY.FEASIBILITY_PENDING).map(p=>p.name);
 const scope=PROTOCOL_FEASIBILITY.filter(p=>p.status===FEASIBILITY.SCOPE_PENDING).map(p=>p.name);
 return Object.freeze({schema:'zarc-studio.transport-feasibility/1',interpretation:'transport feasibility summary',
  total:PROTOCOL_FEASIBILITY.length,implemented:copy(implemented),partial:copy(partial),
  feasibilityPending:copy(pending),scopePending:copy(scope)});
}

/** Virtual automotive Ethernet switch with port-based forwarding. */
export function createVirtualSwitch({portCount=4}){
 check(Number.isSafeInteger(portCount)&&portCount>=2&&portCount<=16,'Invalid port count');
 const portTable=new Map(); // mac -> port
 let sequence=0;
 const log=[];

 function learnMac({mac,port}){
  check(txt(mac,17),'Invalid MAC');
  check(Number.isSafeInteger(port)&&port>=0&&port<portCount,'Invalid port');
  portTable.set(mac,port);
  log.push(Object.freeze({schema:'zarc-studio.switch-event/1',interpretation:'simulated MAC learn',
   sequence:sequence++,mac,port}));
 }

 function forward({srcMac,dstMac,payload}){
  check(txt(srcMac,17),'Invalid source MAC');
  check(txt(dstMac,17),'Invalid destination MAC');
  check(payload instanceof Uint8Array||typeof payload==='string','Invalid payload');
  const payloadBytes=typeof payload==='string'?new TextEncoder().encode(payload):payload;
  const srcPort=portTable.get(srcMac);
  const dstPort=portTable.get(dstMac);
  let flooded=false;
  if(!dstPort){
   // Flood to all ports except source.
   flooded=true;
  }
  log.push(Object.freeze({schema:'zarc-studio.switch-event/1',interpretation:'simulated frame forward',
   sequence:sequence++,srcMac,dstMac,srcPort:srcPort||null,dstPort:dstPort||null,flooded}));
  return Object.freeze({schema:'zarc-studio.switch-forward/1',interpretation:'simulated Ethernet forward',
   srcPort:srcPort||null,dstPort:dstPort||null,flooded,payloadLength:payloadBytes.length});
 }

 return Object.freeze({
  get portCount(){return portCount;},
  learnMac,forward,
  log:()=>copy(log),
 });
}