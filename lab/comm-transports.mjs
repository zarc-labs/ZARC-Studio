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
 {name:'Automotive Ethernet',status:FEASIBILITY.PARTIAL,notes:'SOME/IP, DoIP, learning switch, 802.1Q VLAN, QoS scheduling and 802.1Qbv-style gating implemented; MACsec, 802.1AS time sync and certification-class conformance pending'},
 {name:'MACsec',status:FEASIBILITY.FEASIBILITY_PENDING,notes:'Requires an admitted AES-GCM confidentiality dependency and key agreement model; not implemented'},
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
   sequence:sequence++,srcMac,dstMac,srcPort:srcPort??null,dstPort:dstPort??null,flooded}));
  return Object.freeze({schema:'zarc-studio.switch-forward/1',interpretation:'simulated Ethernet forward',
   srcPort:srcPort??null,dstPort:dstPort??null,flooded,payloadLength:payloadBytes.length});
 }

 return Object.freeze({
  get portCount(){return portCount;},
  learnMac,forward,
  log:()=>copy(log),
 });
}

/* ------------------------------------------------- 802.1Q VLAN model (S27) */

export const VLAN_ID_MIN=1;
export const VLAN_ID_MAX=4094;

/** Virtual 802.1Q VLAN table over the Ethernet switch model. Each port
 * declares its accepted VLANs and an optional untagged (access) VLAN; frames
 * are classified on ingress (tag inserted for tagged members, tag preserved or
 * stripped per port policy) and forwarded only among ports that share the
 * frame VLAN. Deterministic and simulated: no real frames traverse any wire. */
export function createVlanTable({portCount=4,portVlans=[]}={}){
 check(Number.isSafeInteger(portCount)&&portCount>=2&&portCount<=16,'Invalid port count');
 check(portVlans.length===portCount,'One VLAN membership per port is required');
 const ports=portVlans.map((membership,index)=>{
  check(membership&&typeof membership==='object','Invalid VLAN membership');
  check(Array.isArray(membership.acceptedVlans)&&membership.acceptedVlans.length>0,'Port requires at least one accepted VLAN');
  const accepted=[...new Set(membership.acceptedVlans)];
  for(const vlan of accepted)check(Number.isSafeInteger(vlan)&&vlan>=VLAN_ID_MIN&&vlan<=VLAN_ID_MAX,'VLAN id outside 1..4094');
  const untagged=membership.untaggedVlan??null;
  if(untagged!==null)check(accepted.includes(untagged),'Untagged VLAN must be an accepted VLAN');
  return Object.freeze({port:index,acceptedVlans:Object.freeze(accepted),untaggedVlan:untagged});
 });
 const log=[];
 let sequence=0;
 function ingress({port,vlan,tagged=false}){
  check(Number.isSafeInteger(port)&&port>=0&&port<portCount,'Invalid port');
  check(Number.isSafeInteger(vlan)&&vlan>=VLAN_ID_MIN&&vlan<=VLAN_ID_MAX,'VLAN id outside 1..4094');
  const entry=ports[port];
  const accepted=entry.acceptedVlans.includes(vlan);
  const action=!accepted?'drop':tagged?'preserve':entry.untaggedVlan===vlan?'preserve':'insert-tag';
  const record=Object.freeze({schema:'zarc-studio.vlan-event/1',interpretation:'simulated 802.1Q ingress classification',
   sequence:sequence++,port,vlan,tagged,accepted,action});
  log.push(record);
  return Object.freeze({...record});
 }
 function egressPorts({vlan,srcPort=null}){
  check(Number.isSafeInteger(vlan)&&vlan>=VLAN_ID_MIN&&vlan<=VLAN_ID_MAX,'VLAN id outside 1..4094');
  return Object.freeze(ports.filter(p=>p.acceptedVlans.includes(vlan)&&(srcPort===null||p.port!==srcPort)).map(p=>p.port));
 }
 function deliveryMode({port,vlan}){
  check(Number.isSafeInteger(port)&&port>=0&&port<portCount,'Invalid port');
  const entry=ports[port];
  check(entry.acceptedVlans.includes(vlan),'Delivery port is not a member of the frame VLAN');
  return entry.untaggedVlan===vlan?'untagged':'tagged';
 }
 return Object.freeze({
  get portCount(){return portCount;},
  ports:()=>copy(ports),
  ingress,egressPorts,deliveryMode,
  log:()=>copy(log),
 });
}

/* ----------------------------------------------------- QoS scheduling (S27) */

export const QOS_CLASS_MIN=0;
export const QOS_CLASS_MAX=7;

/** Deterministic QoS scheduler for the virtual Ethernet stack: eight traffic
 * classes, strict priority across classes and weighted deficit round-robin
 * inside each class. Frames are queued in arrival order and drained in a
 * fixed, reproducible order — a scheduling model, never real traffic shaping
 * or measured latency. */
export function createQosScheduler({weights=null}={}){
 const queue=Array.from({length:QOS_CLASS_MAX-QOS_CLASS_MIN+1},()=>[]);
 if(weights!==null){
  check(Array.isArray(weights)&&weights.length===queue.length,'One weight per traffic class is required');
  for(const w of weights)check(Number.isSafeInteger(w)&&w>0&&w<=100,'QoS weight outside 1..100');
 }
 const effective=weights??Array(queue.length).fill(1);
 let sequence=0;
 const log=[];
 function enqueue({trafficClass,payload,streamId=null,weightClass=null}){
  check(Number.isSafeInteger(trafficClass)&&trafficClass>=QOS_CLASS_MIN&&trafficClass<=QOS_CLASS_MAX,'Invalid traffic class');
  check(payload instanceof Uint8Array||typeof payload==='string','Invalid payload');
  if(weightClass!==null)check(Number.isSafeInteger(weightClass)&&weightClass>=0&&weightClass<effective.length,'Invalid weight class');
  const bytes=typeof payload==='string'?new TextEncoder().encode(payload):payload;
  const record=Object.freeze({schema:'zarc-studio.qos-event/1',interpretation:'simulated QoS enqueue',
   sequence:sequence++,trafficClass,streamId,length:bytes.length});
  log.push(record);
  queue[trafficClass].push({record,payload:copy(Array.from(bytes)),trafficClass,weightClass:weightClass??trafficClass});
  return Object.freeze({...record,depth:queue[trafficClass].length});
 }
 function drain({maxFrames=queue.reduce((n,q)=>n+q.length,0)}={}){
  check(Number.isSafeInteger(maxFrames)&&maxFrames>0,'Invalid drain limit');
  const emitted=[];
  // Strict priority: lowest class number first (class 0 highest priority).
  for(let cls=QOS_CLASS_MIN;cls<=QOS_CLASS_MAX&&emitted.length<maxFrames;cls++){
   const lane=queue[cls];
   if(!lane.length)continue;
   // Weighted round-robin across the weight classes sharing this traffic class.
   const groups=[...new Set(lane.map(f=>f.weightClass))].sort((a,b)=>a-b);
   let progress=true;
   while(progress&&emitted.length<maxFrames){
    progress=false;
    for(const group of groups){
     const credit=effective[group];
     for(let taken=0;taken<credit&&emitted.length<maxFrames;taken++){
      const index=lane.findIndex(f=>f.weightClass===group);
      if(index<0)break;
      emitted.push(lane.splice(index,1)[0]);
      progress=true;
     }
    }
   }
  }
  return Object.freeze(emitted.map(f=>Object.freeze({schema:'zarc-studio.qos-frame/1',interpretation:'simulated QoS drain order',
   sequence:f.record.sequence,trafficClass:f.trafficClass,streamId:f.record.streamId,length:f.payload.length})));
 }
 function depths(){return Object.freeze(queue.map((lane,cls)=>Object.freeze({trafficClass:cls,depth:lane.length})));}
 return Object.freeze({enqueue,drain,depths,log:()=>copy(log)});
}

/* ------------------------------------------- TSN stream gating model (S27) */

/** 802.1Qbv-style time-aware gating over a caller-driven tick grid (no wall
 * clock). Each stream declares per-class open windows within a repeating
 * cycle; a frame is admitted only while its gate is open, otherwise the
 * scheduler reports the hold with the next open tick. A deterministic gating
 * fixture — not 802.1AS-synchronised real TSN and never certification-class. */
export function createTsnGateScheduler({streams=[],cycleTicks=100}={}){
 check(Number.isSafeInteger(cycleTicks)&&cycleTicks>=1&&cycleTicks<=10000,'Invalid gating cycle');
 check(Array.isArray(streams)&&streams.length>0&&streams.length<=32,'Stream list must hold 1..32 streams');
 const table=streams.map((stream,index)=>{
  check(stream&&typeof stream==='object','Invalid stream entry');
  check(typeof stream.streamId==='string'&&stream.streamId.length>0&&stream.streamId.length<=64,'Invalid stream id');
  check(Array.isArray(stream.windows)&&stream.windows.length>0,'Stream requires at least one gate window');
  const windows=stream.windows.map((w,wi)=>{
   check(w&&typeof w==='object','Invalid gate window');
   check(Number.isSafeInteger(w.trafficClass)&&w.trafficClass>=QOS_CLASS_MIN&&w.trafficClass<=QOS_CLASS_MAX,'Invalid gate traffic class');
   check(Number.isSafeInteger(w.openTick)&&w.openTick>=0&&w.openTick<cycleTicks,`Window ${wi} open tick outside the cycle`);
   check(Number.isSafeInteger(w.durationTicks)&&w.durationTicks>0&&w.openTick+w.durationTicks<=cycleTicks,`Window ${wi} exceeds the cycle`);
   return Object.freeze({trafficClass:w.trafficClass,openTick:w.openTick,durationTicks:w.durationTicks});
  });
  return Object.freeze({streamId:stream.streamId,windows:Object.freeze(windows)});
 });
 check(new Set(table.map(s=>s.streamId)).size===table.length,'Duplicate stream id');
 const log=[];
 let sequence=0;
 function gateOpen(streamId,tick){
  check(Number.isSafeInteger(tick)&&tick>=0,'Invalid tick');
  const stream=table.find(s=>s.streamId===streamId);
  check(stream,'Unknown stream');
  return Object.freeze(stream.windows.map(w=>Object.freeze({trafficClass:w.trafficClass,
   open:tick%cycleTicks>=w.openTick&&tick%cycleTicks<w.openTick+w.durationTicks})));
 }
 function admit({streamId,trafficClass,tick}){
  check(Number.isSafeInteger(trafficClass)&&trafficClass>=QOS_CLASS_MIN&&trafficClass<=QOS_CLASS_MAX,'Invalid traffic class');
  const gates=gateOpen(streamId,tick);
  const gate=gates.find(g=>g.trafficClass===trafficClass);
  check(gate,'No gate window declared for this traffic class');
  const phase=tick%cycleTicks;
  const window=table.find(s=>s.streamId===streamId).windows.find(w=>w.trafficClass===trafficClass);
  const nextOpen=gate.open?null:window.openTick+(phase>=window.openTick?cycleTicks:0);
  const record=Object.freeze({schema:'zarc-studio.tsn-event/1',interpretation:'simulated 802.1Qbv-style gate decision',
   sequence:sequence++,streamId,trafficClass,tick,phase,admitted:gate.open,
   nextOpenTick:gate.open?tick:nextOpen});
  log.push(record);
  return Object.freeze({...record});
 }
 return Object.freeze({
  cycleTicks,
  streams:()=>copy(table),
  gateOpen,admit,
  log:()=>copy(log),
 });
}