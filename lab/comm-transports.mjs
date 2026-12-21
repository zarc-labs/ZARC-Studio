/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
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
 {name:'Automotive Ethernet',status:FEASIBILITY.PARTIAL,notes:'SOME/IP, DoIP, virtual learning switch, 802.1Q VLAN model, priority QoS scheduling, bounded TSN-style stream gating, a bounded MACsec SecY model with injected AES-GCM transform and 802.1AS two-way time-transfer arithmetic; certification-class AVB/TSN conformance is never claimed'},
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
// AVB/TSN certification-class conformance. The bounded MACsec SecY model and
// 802.1AS time-transfer arithmetic below (S27-05 completion) keep the lab
// layer free of Node built-ins by INJECTING the AES-GCM transform and the
// key-agreement KDF from callers (tests inject node:crypto; a browser shell
// may inject a WebCrypto adapter). Confidentiality is delegated to the
// injected transform; nothing here is a wire-compatibility or certification
// claim.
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

// ---------------------------------------------------------------------------
// Bounded MACsec (IEEE 802.1AE) SecY model + 802.1AS two-way time-transfer
// arithmetic (mission §27, S27-05 completion). The lab layer stays free of
// Node built-ins: the AES-GCM transform and the key-agreement KDF are
// INJECTED by callers (tests inject node:crypto; a browser shell may inject a
// WebCrypto adapter). The model pins SecTAG framing, strictly increasing 64-bit
// packet numbers with a bounded replay window, and two-way transfer
// offset/path-delay arithmetic over declared timestamps. No wire-compatibility,
// 802.1X, PTP-hardware or certification-class conformance claim is made.
// ---------------------------------------------------------------------------

export const MACSEC_LIMITS=Object.freeze({
 AN_MAX:0xffff,
 SALT_BYTES:12,        // 96-bit salt forming the GCM IV prefix (model choice)
 PN_BITS:64,           // declared 64-bit packet-number field; JS numbers cannot pin it exactly
 TAG_BYTES:16,         // GCM authentication-tag length assumed by the model
 SCI_BYTES:6,          // opaque secure-channel identifier in the model
 SEC_TAG_BYTES:12,     // AN(2) + PN(8) + LEN(2)
 MAX_HEADER_BYTES:64,
 MAX_UNIT_BYTES:65535,
 KEY_LENGTHS:[16,32],  // AES-128 / AES-256
 PEERS_MIN:2,
 PEERS_MAX:8,
 NONCE_MIN:16,
 NONCE_MAX:64});
export const PTP_LIMITS=Object.freeze({TIMESTAMP_MAX:Number.MAX_SAFE_INTEGER});

const macsecPn=value=>{
 let pn;
 if(typeof value==='bigint'){pn=value;}
 else{check(Number.isSafeInteger(value),'Packet number must be a safe integer or BigInt');pn=BigInt(value);}
 check(pn>=0n&&pn<(1n<<BigInt(MACSEC_LIMITS.PN_BITS)),'Packet number out of the declared 64-bit range');
 return pn;
};

/** Bounded MKA-style key agreement: peers declare nonces; the injected KDF
 * derives one shared SAK from the CAK and a deterministic context (participants
 * sorted by id, each followed by its declared nonce). Deterministic and
 * in-process; no 802.1X/EAPOL wire behaviour is modelled or claimed. */
export function runMacsecKeyAgreement({cak,peers,transform}){
 check(cak instanceof Uint8Array&&MACSEC_LIMITS.KEY_LENGTHS.includes(cak.length),'Invalid CAK length (AES-128 or AES-256)');
 check(transform&&typeof transform.derive==='function','Key-agreement transform must be injected');
 check(Array.isArray(peers)&&peers.length>=MACSEC_LIMITS.PEERS_MIN&&peers.length<=MACSEC_LIMITS.PEERS_MAX,'Point-to-point model needs 2..8 peers');
 const ids=new Set();
 for(const peer of peers){
  check(txt(peer.participantId,64),'Invalid participant id');
  check(!ids.has(peer.participantId),'Duplicate participant id');
  ids.add(peer.participantId);
  check(peer.nonce instanceof Uint8Array&&peer.nonce.length>=MACSEC_LIMITS.NONCE_MIN&&peer.nonce.length<=MACSEC_LIMITS.NONCE_MAX,'Invalid peer nonce');
 }
 const sorted=[...peers].sort((a,b)=>a.participantId<b.participantId?-1:a.participantId>b.participantId?1:0);
 const chunks=[];
 for(const peer of sorted){
  chunks.push(new TextEncoder().encode(peer.participantId),peer.nonce);
 }
 const contextBytes=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));
 let cursor=0;
 for(const chunk of chunks){contextBytes.set(chunk,cursor);cursor+=chunk.length;}
 const sak=transform.derive({cak:cak.slice(),contextBytes});
 check(sak instanceof Uint8Array&&MACSEC_LIMITS.KEY_LENGTHS.includes(sak.length),'Injected KDF must return a 16- or 32-byte SAK');
 return Object.freeze({schema:'zarc-studio.macsec-mka/1',interpretation:'simulated bounded MACsec key agreement (MKA-style); no 802.1X wire claim',
  cipherSuite:'AES-GCM (injected transform)',
  sak:copy(Array.from(sak)),
  peers:copy(sorted.map(p=>p.participantId)),
  basis:'declared participant nonces + injected KDF over a CAK; deterministic, not a key-exchange certification'});
}

/** Bounded MACsec SecY: SecTAG framing (AN + 64-bit PN + LEN), a 96-bit salt
 * prefix forming the per-packet GCM IV, and strictly increasing transmit packet
 * numbers with a bounded replay window on receive. The AES-GCM confidentiality
 * and authentication are DELEGATED to the injected cipher transform. */
export function createMacsecSecy({cipher,key,salt=new Uint8Array(MACSEC_LIMITS.SALT_BYTES),sci=new Uint8Array(MACSEC_LIMITS.SCI_BYTES),an=1,pnStart=1n,replayWindow=1024n}){
 check(cipher&&typeof cipher.encrypt==='function'&&typeof cipher.decrypt==='function','AES-GCM transform must be injected');
 check(key instanceof Uint8Array&&MACSEC_LIMITS.KEY_LENGTHS.includes(key.length),'Invalid key length');
 check(salt instanceof Uint8Array&&salt.length===MACSEC_LIMITS.SALT_BYTES,'Salt must be 12 bytes');
 check(sci instanceof Uint8Array&&sci.length===MACSEC_LIMITS.SCI_BYTES,'SCI must be 6 bytes');
 check(Number.isSafeInteger(an)&&an>=1&&an<=MACSEC_LIMITS.AN_MAX,'Invalid association number');
 let transmitPn=macsecPn(pnStart);
 const window=macsecPn(replayWindow);
 check(window>0n,'Replay window must be positive');
 let lastAcceptedPn=null;
 const log=[];let sequence=0;

 const ivOf=packetNumber=>{
  const iv=new Uint8Array(MACSEC_LIMITS.SALT_BYTES+8);
  iv.set(salt,0);
  new DataView(iv.buffer).setBigUint64(MACSEC_LIMITS.SALT_BYTES,packetNumber);
  return iv;
 };

 /** Protect one frame: assigns the next transmit packet number, builds the
   * SecTAG, encrypts the payload over (SecTAG || header) as AAD and appends the
   * injected transform's authentication tag. */
 function protectFrame({header,payload}){
  check(header instanceof Uint8Array&&header.length>0&&header.length<=MACSEC_LIMITS.MAX_HEADER_BYTES,'Invalid frame header');
  check(payload instanceof Uint8Array&&payload.length<=MACSEC_LIMITS.MAX_UNIT_BYTES,'Invalid payload');
  const secTag=new Uint8Array(MACSEC_LIMITS.SEC_TAG_BYTES);
  const tv=new DataView(secTag.buffer);
  tv.setUint16(0,an);
  tv.setBigUint64(2,transmitPn);
  tv.setUint16(10,header.length+payload.length);
  const aad=new Uint8Array(secTag.length+header.length);
  aad.set(secTag,0);
  aad.set(header,secTag.length);
  const encrypted=cipher.encrypt({key,iv:ivOf(transmitPn),aad,plaintext:payload});
  check(encrypted&&encrypted.ciphertext instanceof Uint8Array&&encrypted.ciphertext.length===payload.length,'Cipher must preserve payload length');
  check(encrypted.tag instanceof Uint8Array&&encrypted.tag.length===MACSEC_LIMITS.TAG_BYTES,'Cipher tag must be 16 bytes');
  const frame=new Uint8Array(secTag.length+header.length+payload.length+MACSEC_LIMITS.TAG_BYTES);
  frame.set(secTag,0);
  frame.set(header,secTag.length);
  frame.set(encrypted.ciphertext,secTag.length+header.length);
  frame.set(encrypted.tag,secTag.length+header.length+payload.length);
  const packetNumber=transmitPn;
  transmitPn+=1n;
  log.push(Object.freeze({schema:'zarc-studio.macsec-protect/1',interpretation:'simulated SecY protect',
   sequence:sequence++,packetNumber:String(packetNumber),headerBytes:header.length,payloadBytes:payload.length}));
  return Object.freeze({schema:'zarc-studio.macsec-frame/1',interpretation:'simulated MACsec SecY frame (injected AES-GCM transform)',
   packetNumber:String(packetNumber),frame:copy(Array.from(frame)),
   basis:'SecTAG framing over an injected AES-GCM transform; confidentiality delegated to the caller'});
 }

 /** Unprotect one frame: checks the association number and declared length,
   * enforces the bounded replay window, verifies the header bytes and decrypts
   * with the injected transform (authentication failures propagate). */
 function unprotectFrame({frame,headerBytes}){
  check(frame instanceof Uint8Array&&frame.length>=MACSEC_LIMITS.SEC_TAG_BYTES+MACSEC_LIMITS.TAG_BYTES,'Frame too short');
  const tv=new DataView(frame.buffer,frame.byteOffset,frame.byteLength);
  check(tv.getUint16(0)===an,'Association number mismatch');
  const framePn=tv.getBigUint64(2);
  const declaredLen=tv.getUint16(10);
  check(MACSEC_LIMITS.SEC_TAG_BYTES+declaredLen+MACSEC_LIMITS.TAG_BYTES===frame.length,'Declared length does not match the frame');
  if(lastAcceptedPn!==null){
   if(framePn<=lastAcceptedPn){throw new TypeError('MACsec replay refused: packet number is not newer than the window leader');}
   if(framePn-lastAcceptedPn>window){throw new TypeError('MACsec frame refused: packet number is outside the replay window');}
  }
  check(headerBytes instanceof Uint8Array&&headerBytes.length>0&&headerBytes.length<=declaredLen,'Invalid header bytes');
  for(let i=0;i<headerBytes.length;i+=1){
   check(frame[MACSEC_LIMITS.SEC_TAG_BYTES+i]===headerBytes[i],'Frame header does not match the declared header');
  }
  const payloadLen=declaredLen-headerBytes.length;
  const ciphertextStart=MACSEC_LIMITS.SEC_TAG_BYTES+headerBytes.length;
  const ciphertext=frame.slice(ciphertextStart,ciphertextStart+payloadLen);
  const tag=frame.slice(ciphertextStart+payloadLen);
  const plaintext=cipher.decrypt({key,iv:ivOf(framePn),aad:frame.slice(0,ciphertextStart),ciphertext,tag});
  check(plaintext instanceof Uint8Array,'Cipher must return plaintext bytes');
  lastAcceptedPn=framePn;
  log.push(Object.freeze({schema:'zarc-studio.macsec-unprotect/1',interpretation:'simulated SecY unprotect',
   sequence:sequence++,packetNumber:String(framePn),payloadBytes:plaintext.length}));
  return Object.freeze({schema:'zarc-studio.macsec-plaintext/1',interpretation:'simulated MACsec SecY plaintext (injected AES-GCM transform)',
   packetNumber:String(framePn),plaintext:copy(Array.from(plaintext)),
   basis:'authentication and confidentiality delegated to the injected transform'});
 }

 return Object.freeze({protectFrame,unprotectFrame,
  get lastAcceptedPn(){return lastAcceptedPn===null?null:String(lastAcceptedPn);},
  log:()=>copy(log),
  describe:()=>Object.freeze({schema:'zarc-studio.macsec-secy-config/1',interpretation:'simulated bounded SecY configuration',
   an,sci:copy(Array.from(sci)),saltBytes:MACSEC_LIMITS.SALT_BYTES,replayWindow:String(window),
   basis:BASIS,isolation:ISOLATION})});
}

/** 802.1AS-style two-way time-transfer arithmetic over DECLARED nanosecond
 * timestamps (t1 Sync sent at master, t2 Sync received at slave, t3 Delay_Req
 * sent at slave, t4 Delay_Resp received at master):
 *   offset       = ((t2 - t1) - (t4 - t3)) / 2
 *   meanDelay    = ((t2 - t1) + (t4 - t3)) / 2
 * Pure arithmetic over declared values; no PTP hardware, measurement or
 * conformance claim. */
export function modelTimeTransfer({syncSentNs,syncReceivedNs,delayReqSentNs,delayRespReceivedNs,followUpReceivedNs=null}){
 const readNs=(value,label)=>{
  check(Number.isSafeInteger(value)&&value>=0&&value<=PTP_LIMITS.TIMESTAMP_MAX,'Invalid timestamp: '+label);
  return value;
 };
 const t1=readNs(syncSentNs,'syncSentNs');
 const t2=readNs(syncReceivedNs,'syncReceivedNs');
 const t3=readNs(delayReqSentNs,'delayReqSentNs');
 const t4=readNs(delayRespReceivedNs,'delayRespReceivedNs');
 check(t2>=t1,'Sync received before it was sent');
 check(t4>=t3,'Delay_Resp received before Delay_Req was sent');
 const masterToSlave=t2-t1;
 const slaveToMaster=t4-t3;
 const offsetNs=Math.round((masterToSlave-slaveToMaster)/2);
 const meanPathDelayNs=Math.round((masterToSlave+slaveToMaster)/2);
 check(meanPathDelayNs>=0,'Timestamps are inconsistent: mean path delay came out negative');
 let peerDelayNs=null;
 if(followUpReceivedNs!==null){
  const t2p=readNs(followUpReceivedNs,'followUpReceivedNs');
  check(t2p>=t2,'Follow_Up precedes its Sync');
  peerDelayNs=t2p-t2;
 }
 return Object.freeze({schema:'zarc-studio.ptp-time-transfer/1',interpretation:'simulated 802.1AS two-way time-transfer arithmetic over declared timestamps',
  offsetNs,meanPathDelayNs,peerDelayNs,
  basis:'declared nanosecond timestamps and two-way transfer arithmetic; no PTP hardware, measurement or conformance claim'});
}
