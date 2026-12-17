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
 {name:'Automotive Ethernet',status:FEASIBILITY.PARTIAL,notes:'SOME/IP, DoIP, virtual learning switch, 802.1Q VLAN model, priority QoS scheduling and bounded TSN-style stream gating; certification-class AVB/TSN and MACsec stay pending'},
 {name:'SOME/IP',status:FEASIBILITY.IMPLEMENTED,notes:'Codec and SD in lab/comm-someip.mjs'},
 {name:'Service Discovery',status:FEASIBILITY.PARTIAL,notes:'SOME/IP-SD and a bounded DNS-SD-style generic registry in lab/comm-someip.mjs; multicast mDNS wire behaviour stays out of virtual scope'},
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

// ---------------------------------------------------------------------------
// Bounded automotive-Ethernet completion (mission §27, S27-05): IEEE 802.1Q
// VLAN tagging/filtering, priority-based QoS scheduling and a bounded
// time-aware stream-gating (TSN-style) model over the virtual switch above.
// These are deterministic in-process models only: no hardware claims, no
// AVB/TSN certification-class conformance, and MACsec stays noted-but-unbuilt
// (a bounded AES-GCM subset via Node crypto would require tooling-layer code;
// it is deliberately not claimed here).
// ---------------------------------------------------------------------------

export const VLAN_LIMITS=Object.freeze({VID_MIN:1,VID_MAX:4094,PCP_MAX:7,PORTS_MAX:16});
export const TSN_LIMITS=Object.freeze({STREAMS:32,CYCLES:64,SLOPE_NS:1000,IDLE_SLOPE_NS:0});

/** Encode one 802.1Q tag (TPID 0x8100 + PCP/VID) ahead of an Ethernet payload. */
export function encodeVlanTag({vid,priority=0,ethertype,payload}){
 check(Number.isSafeInteger(vid)&&vid>=VLAN_LIMITS.VID_MIN&&vid<=VLAN_LIMITS.VID_MAX,'Invalid VLAN id');
 check(Number.isSafeInteger(priority)&&priority>=0&&priority<=VLAN_LIMITS.PCP_MAX,'Invalid priority');
 check(Number.isSafeInteger(ethertype)&&ethertype>=0x0600&&ethertype<=0xffff,'Invalid ethertype');
 check(payload instanceof Uint8Array&&payload.length>0&&payload.length<=1500,'Invalid payload');
 const out=new Uint8Array(6+payload.length);
 const view=new DataView(out.buffer);
 view.setUint16(0,0x8100);
 view.setUint16(2,((priority&7)<<13)|(vid&0x0fff));
 view.setUint16(4,ethertype);
 out.set(payload,6);
 return out;
}

/** Decode one 802.1Q tag; returns the tag and the remaining payload. */
export function decodeVlanTag(bytes){
 check(bytes instanceof Uint8Array&&bytes.length>=8,'VLAN frame too short');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 check(view.getUint16(0)===0x8100,'Missing 802.1Q TPID');
 const tci=view.getUint16(2);
 return Object.freeze({schema:'zarc-studio.vlan-tag/1',interpretation:'simulated 802.1Q tag decode',
  priority:(tci>>13)&7,vid:tci&0x0fff,ethertype:view.getUint16(4),
  payload:copy(Array.from(bytes.slice(6)))});
}

/** VLAN-aware virtual switch: ports carry membership lists and a native VLAN;
 * tagged frames are forwarded only inside their VLAN, untagged frames inside
 * the port's native VLAN. Cross-VLAN forwarding is refused, never routed. */
export function createVlanAwareSwitch({portCount=4,ports=[]}={}){
 check(Number.isSafeInteger(portCount)&&portCount>=2&&portCount<=VLAN_LIMITS.PORTS_MAX,'Invalid port count');
 check(ports.length===portCount,'One membership entry per port required');
 for(const entry of ports){
  check(Array.isArray(entry.vlans)&&entry.vlans.length>0&&entry.vlans.every(v=>Number.isSafeInteger(v)&&v>=VLAN_LIMITS.VID_MIN&&v<=VLAN_LIMITS.VID_MAX),'Invalid port VLAN membership');
  check(Number.isSafeInteger(entry.nativeVlan)&&entry.vlans.includes(entry.nativeVlan),'Native VLAN must be a member VLAN');
 }
 const portTable=new Map(); // mac -> {port, vlan}
 const log=[];let sequence=0;
 function learnMac({mac,port,vlan}){
  check(txt(mac,17),'Invalid MAC');
  check(Number.isSafeInteger(port)&&port>=0&&port<portCount,'Invalid port');
  check(ports[port].vlans.includes(vlan),'MAC VLAN is not a member of the port');
  portTable.set(mac,{port,vlan});
  log.push(Object.freeze({schema:'zarc-studio.vlan-switch-event/1',interpretation:'simulated VLAN MAC learn',sequence:sequence++,mac,port,vlan}));
 }
 function forward({srcMac,dstMac,vid=null,payload}){
  check(txt(srcMac,17),'Invalid source MAC');
  check(txt(dstMac,17),'Invalid destination MAC');
  check(payload instanceof Uint8Array||typeof payload==='string','Invalid payload');
  const src=portTable.get(srcMac);
  check(src,'Source MAC not learned');
  const frameVlan=vid===null?ports[src.port].nativeVlan:vid;
  check(ports[src.port].vlans.includes(frameVlan),'Frame VLAN is not a member of the source port');
  const dst=portTable.get(dstMac);
  let delivered=false,flooded=false;
  if(dst){
   if(ports[dst.port].vlans.includes(frameVlan)){delivered=true;}
   else{log.push(Object.freeze({schema:'zarc-studio.vlan-switch-event/1',interpretation:'simulated cross-VLAN frame refused',sequence:sequence++,srcMac,dstMac,vlan:frameVlan}));}
  }else{
   flooded=true; // Flood inside the frame VLAN only.
  }
  log.push(Object.freeze({schema:'zarc-studio.vlan-switch-event/1',interpretation:'simulated VLAN frame forward',sequence:sequence++,srcMac,dstMac,vlan:frameVlan,srcPort:src.port,dstPort:dst?dst.port:null,flooded,delivered}));
  return Object.freeze({schema:'zarc-studio.vlan-forward/1',interpretation:'simulated VLAN-aware Ethernet forward',
   vlan:frameVlan,srcPort:src.port,dstPort:dst?dst.port:null,flooded,delivered,refusedCrossVlan:Boolean(dst)&&!flooded&&!delivered});
 }
 return Object.freeze({get portCount(){return portCount;},learnMac,forward,log:()=>copy(log)});
}

/** Bounded priority QoS scheduler: eight priority classes, strict-priority or
 * weighted-deficit round-robin. Deterministic: a schedule is a pure function of
 * the declared flow set; no wall-clock, no preemption simulation. */
export const QOS_SCHEDULERS=Object.freeze({STRICT_PRIORITY:'strict-priority',WDRR:'weighted-deficit-round-robin'});
export function scheduleQos({flows,mode=QOS_SCHEDULERS.STRICT_PRIORITY,weights=null}){
 check(Array.isArray(flows)&&flows.length>0&&flows.length<=64,'Invalid flow set');
 check(Object.values(QOS_SCHEDULERS).includes(mode),'Invalid QoS scheduler mode');
 const normalized=flows.map((flow,index)=>{
  check(txt(flow.id,64),'Invalid flow id');
  check(Number.isSafeInteger(flow.priority)&&flow.priority>=0&&flow.priority<=VLAN_LIMITS.PCP_MAX,'Invalid flow priority');
  check(Number.isSafeInteger(flow.bytes)&&flow.bytes>0&&flow.bytes<=1_000_000,'Invalid flow size');
  return {id:flow.id,priority:flow.priority,bytes:flow.bytes,index};
 });
 check(new Set(normalized.map(f=>f.id)).size===normalized.length,'Duplicate flow ids');
 let ordered;
 if(mode===QOS_SCHEDULERS.STRICT_PRIORITY){
  ordered=[...normalized].sort((a,b)=>b.priority-a.priority||a.index-b.index);
 }else{
  check(Array.isArray(weights)&&weights.length===8&&weights.every(w=>Number.isSafeInteger(w)&&w>0&&w<=100),'WDRR needs eight positive integer weights');
  const credit=weights.slice();
  ordered=[];
  let remaining=[...normalized];
  let guard=0;
  while(remaining.length&&guard++<1024){
   // Deterministic WDRR: scan priorities low-to-high, pick the highest-priority
   // non-empty class whose deficit is sufficient, charge it, refill when drained.
   let picked=null;
   for(let priority=7;priority>=0&&!picked;priority-=1){
    const candidate=remaining.find(f=>f.priority===priority);
    if(!candidate)continue;
    credit[priority]+=weights[priority];
    if(credit[priority]>=candidate.bytes){credit[priority]-=candidate.bytes;picked=candidate;}
   }
   if(!picked){
    // Deficit starvation fallback: serve the lowest-priority remaining flow with
    // a full weight charge so the schedule always terminates deterministically.
    const lowest=remaining.reduce((a,b)=>a.priority>b.priority?a:b);
    credit[lowest.priority]+=weights[lowest.priority];
    credit[lowest.priority]=Math.max(0,credit[lowest.priority]-lowest.bytes);
    picked=lowest;
   }
   ordered.push(picked);
   remaining=remaining.filter(f=>f!==picked);
  }
 }
 return Object.freeze({schema:'zarc-studio.qos-schedule/1',interpretation:'simulated deterministic QoS schedule; not measured latency',
  mode,order:copy(ordered.map(f=>({id:f.id,priority:f.priority,bytes:f.bytes}))),
  note:'Strict priority serves class 7 first; WDRR charges declared byte weights. Neither is a hardware shaper measurement.'});
}

/** Bounded time-aware stream gating (TSN-style): each stream declares a cyclic
 * gate-control list over a bounded cycle count and a credit budget per cycle
 * (a bounded credit-based-shaper abstraction). Frames are released only while
 * the gate for their stream's queue is open in the current cycle; gated frames
 * are reported as deferred, never silently dropped. */
export function createTsnStreamGate({streams,cycleNs=1_000_000}){
 check(Array.isArray(streams)&&streams.length>0&&streams.length<=TSN_LIMITS.STREAMS,'Invalid stream set');
 check(Number.isSafeInteger(cycleNs)&&cycleNs>=1000&&cycleNs<=100_000_000,'Invalid cycle length');
 const table=new Map();
 for(const stream of streams){
  check(txt(stream.id,64),'Invalid stream id');
  check(Number.isSafeInteger(stream.queue)&&stream.queue>=0&&stream.queue<=7,'Invalid stream queue');
  check(Array.isArray(stream.gates)&&stream.gates.length>0&&stream.gates.length<=TSN_LIMITS.CYCLES,'Invalid gate-control list');
  check(stream.gates.every(g=>typeof g==='boolean'),'Gates must be open/closed booleans');
  check(Number.isSafeInteger(stream.frameBytes)&&stream.frameBytes>0&&stream.frameBytes<=1500,'Invalid stream frame size');
  check(Number.isSafeInteger(stream.creditsPerCycle)&&stream.creditsPerCycle>=stream.frameBytes&&stream.creditsPerCycle<=1_000_000,'Cycle credit budget must cover one frame');
  check(!table.has(stream.id),'Duplicate stream id');
  check(![...table.values()].some(s=>s.queue===stream.queue),'Two streams share one queue');
  table.set(stream.id,{...stream});
 }
 let sequence=0;
 const log=[];
 /** Replay `cycles` macrocycles; each cycle releases every stream once per
   * open gate slot (the list repeats deterministically). Returns per-stream
   * released/deferred counts and the deterministic gate trace. */
 function replay({cycles}){
  check(Number.isSafeInteger(cycles)&&cycles>=1&&cycles<=TSN_LIMITS.CYCLES,'Invalid cycle count');
  const perStream=new Map([...table.keys()].map(id=>[id,{released:0,deferred:0,gateTrace:[]}]));
  for(let cycle=0;cycle<cycles;cycle+=1){
   for(const stream of [...table.values()].sort((a,b)=>a.queue-b.queue)){
    const open=stream.gates[cycle%stream.gates.length];
    const record=perStream.get(stream.id);
    record.gateTrace.push(open);
    if(open){record.released+=1;}else{record.deferred+=1;}
    log.push(Object.freeze({schema:'zarc-studio.tsn-gate-event/1',interpretation:'simulated TSN gate decision',
     sequence:sequence++,cycle,streamId:stream.id,queue:stream.queue,open,
     creditsRemaining:open?stream.creditsPerCycle-stream.frameBytes:stream.creditsPerCycle}));
   }
  }
  return Object.freeze({schema:'zarc-studio.tsn-gate-replay/1',interpretation:'simulated bounded time-aware gating replay; no AVB/TSN conformance claim',
   cycleNs,cycles,
   streams:copy([...perStream.entries()].map(([id,r])=>({streamId:id,released:r.released,deferred:r.deferred,gateTrace:r.gateTrace}))),
   basis:BASIS,isolation:ISOLATION});
 }
 return Object.freeze({replay,log:()=>copy(log),
  describe:()=>Object.freeze({schema:'zarc-studio.tsn-gate-config/1',interpretation:'simulated bounded TSN gate configuration',
   streams:copy([...table.values()].map(({id,queue,gates,frameBytes,creditsPerCycle})=>({streamId:id,queue,gates:[...gates],frameBytes,creditsPerCycle})))})});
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