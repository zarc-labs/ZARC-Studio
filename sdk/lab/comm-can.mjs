/* SPDX-License-Identifier: MIT */
// Virtual CAN / CAN FD bus simulator. In-process only: no sockets, no physical
// bus access, no hardware claims. Fidelity is documented, approximate and
// deterministic: identifier bounds, declared bit timing, an approximate
// error-frame model and an error-counter/bus-off state machine.
// Nothing here is ISO 11898 conformance.
import {bitsPerNanosecond, canFrameBitLayout, canFrameDurationNs, canonicalFdLength, BASIS, ISOLATION} from './comm-bus.mjs';
import {parseDbcProfile} from './dbc-profile.mjs';

const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=96)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const ns=x=>Number.isSafeInteger(x)&&x>=0;
const copy=x=>JSON.parse(JSON.stringify(x));
// Documented approximations. ERROR_FRAME_BITS: 6 dominant error flag + 8
// delimiter + 3 intermission + a 6-bit stuffing approximation (23 bits total).
export const CAN_ERROR_MODEL={errorFrameBits:23,transmitterErrorIncrement:8,receiverErrorIncrement:1,
 transmitterSuccessDecrement:1,receiverSuccessDecrement:1,busOffThreshold:256,recoveryRecessiveOccurrences:128,recoveryBitsPerOccurrence:11};

export function createCanBus({channel,protocol='can',arbitrationRateBps=500_000,dataRateBps=null,idBits=11,nodes=[]}){
 check(txt(channel),'Invalid channel');
 check(['can','can-fd'].includes(protocol),'Unsupported CAN protocol');
 check(protocol==='can'?dataRateBps===null:ns(dataRateBps)&&dataRateBps>0,'CAN FD requires a data-phase rate');
 bitsPerNanosecond(arbitrationRateBps);
 if(protocol==='can-fd')bitsPerNanosecond(dataRateBps);
 check([11,29].includes(idBits),'Invalid identifier width');
 check(Array.isArray(nodes)&&nodes.length>=1&&nodes.length<=64&&nodes.every(node=>txt(node))&&new Set(nodes).size===nodes.length,'Invalid node population');
 const nodeState=new Map(nodes.map(n=>[n,{nodeId:n,tec:0,rec:0,state:'error-active',busOffAtNs:null,recoveredAtNs:null}]));
 let freeNs=0,sequence=0;
 const frames=[],errors=[];
 const layoutCache=new Map();
 const layoutFor=(messageId,dlcBytes,brs,fdDlcBytes)=>{
  const key=JSON.stringify([messageId,dlcBytes,brs,fdDlcBytes]);
  if(!layoutCache.has(key))layoutCache.set(key,canFrameBitLayout({protocol,idBits,dlcBytes,brs,fdDlcBytes}));
  return layoutCache.get(key);
 };
 function durationFor(layout,brs){
  return canFrameDurationNs(layout,{arbitrationRateBps,dataRateBps:protocol==='can-fd'&&brs?dataRateBps:arbitrationRateBps});
 }
 // Serialization approximation: transmissions occupy the bus in declaration
 // order; a transmission declared before the bus is free is deferred until the
 // bus frees and the deferral is recorded on the frame, never silent. This is
 // not identifier-priority arbitration: no reordering of already-declared
 // frames is performed.
 function transmit({nodeId,messageId,bytes=[],atNs=0,dlcBytes=null,brs=false,fdDlcBytes=null}){
  check(nodeState.has(nodeId),'Unknown transmitting node');
  const state=nodeState.get(nodeId);
  check(state.state!=='bus-off','Transmit refused: node '+nodeId+' is bus-off');
  check(ns(atNs),'Invalid transmit instant');
  const payloadOk=Array.isArray(bytes)&&bytes.every(b=>Number.isSafeInteger(b)&&b>=0&&b<=255);
  check(payloadOk,'Invalid payload bytes');
  const declared=dlcBytes??bytes.length;
  check(ns(declared),'Invalid declared DLC');
  if(protocol==='can'){check(declared<=8&&bytes.length===declared,'Classical CAN payload limit');}
  else{check(declared<=64,'CAN FD payload limit');if(fdDlcBytes!==null)canonicalFdLength(fdDlcBytes);check(bytes.length===(fdDlcBytes??declared),'CAN FD payload length mismatch');}
  const numericId=Number(messageId);
  check(Number.isSafeInteger(numericId)&&numericId>=0&&numericId<=(idBits===11?0x7ff:0x1fffffff),'Identifier outside the declared width');
  const layout=layoutFor(numericId,declared,brs,fdDlcBytes);
  const durationNs=durationFor(layout,brs);
  const startNs=Math.max(atNs,freeNs);
  const endNs=startNs+durationNs;
  freeNs=endNs;
  const deferredNs=startNs-atNs;
  const frame=Object.freeze({schema:'zarc-studio.virtual-can-frame/1',interpretation:'simulated CAN frame; declared timing model, not wire evidence',
   measurementBasis:BASIS,isolation:ISOLATION,sequence:sequence++,channel,nodeId,messageId,identifier:numericId,dlcBytes:declared,
   payload:copy(bytes),brs:protocol==='can-fd'?brs:false,startNs,endNs,durationNs,deferredNs,
   receivers:nodes.filter(n=>n!==nodeId)});
  frames.push(frame);
  // Documented counter approximation: a successful transmission decrements
  // both counters of every participant that stayed error-free.
  for(const n of nodes){
   const s=nodeState.get(n);
   if(s.state!=='bus-off'){s.tec=Math.max(0,s.tec-CAN_ERROR_MODEL.transmitterSuccessDecrement);s.rec=Math.max(0,s.rec-CAN_ERROR_MODEL.receiverSuccessDecrement);}
  }
  return frame;
 }
 // Error injection is a virtual-only operation: the caller must hold a fault
 // authorization token (see faults.mjs). The error frame occupies the bus and
 // the documented counter approximation applies.
 function injectError({nodeId,atNs,kind='bit'}){
  check(nodeState.has(nodeId),'Unknown error source');
  check(['bit','form','ack','crc','stuff'].includes(kind),'Unsupported error kind');
  check(ns(atNs),'Invalid error instant');
  const state=nodeState.get(nodeId);
  check(state.state!=='bus-off','Error injection refused: node '+nodeId+' is already bus-off');
  const startNs=Math.max(atNs,freeNs),endNs=startNs+CAN_ERROR_MODEL.errorFrameBits*bitsPerNanosecond(arbitrationRateBps);
  freeNs=endNs;
  state.tec=Math.min(65535,state.tec+CAN_ERROR_MODEL.transmitterErrorIncrement);
  for(const n of nodes){
   const s=nodeState.get(n);
   if(s.nodeId!==nodeId&&s.state!=='bus-off')s.rec=Math.min(65535,s.rec+CAN_ERROR_MODEL.receiverErrorIncrement);
  }
  const event=Object.freeze({schema:'zarc-studio.virtual-can-error/1',interpretation:'simulated error frame and counter approximation',
   measurementBasis:BASIS,isolation:ISOLATION,sequence:sequence++,channel,nodeId,kind,startNs,endNs,durationNs:endNs-startNs,
   tec:state.tec,rec:state.rec,busOff:state.tec>=CAN_ERROR_MODEL.busOffThreshold});
  errors.push(event);
  if(state.tec>=CAN_ERROR_MODEL.busOffThreshold&&state.state!=='bus-off'){state.state='bus-off';state.busOffAtNs=endNs;}
  return event;
 }
 // Fast-error-activation approximation: after the declared number of recessive
 // bit occurrences the node reactivates with cleared counters.
 function recoverFromBusOff({nodeId,atNs}){
  check(nodeState.has(nodeId),'Unknown node');
  const state=nodeState.get(nodeId);
  check(state.state==='bus-off','Node '+nodeId+' is not bus-off');
  check(ns(atNs)&&atNs>=(state.busOffAtNs??0),'Recovery instant precedes bus-off');
  state.state='error-active';state.tec=0;state.rec=0;state.recoveredAtNs=atNs;
  return Object.freeze({schema:'zarc-studio.virtual-can-recovery/1',interpretation:'simulated fast-error-activation approximation',
   measurementBasis:BASIS,isolation:ISOLATION,nodeId,atNs,recessiveOccurrences:CAN_ERROR_MODEL.recoveryRecessiveOccurrences,
   bitsPerOccurrence:CAN_ERROR_MODEL.recoveryBitsPerOccurrence});
 }
 return Object.freeze({
  channel,protocol,arbitrationRateBps,dataRateBps,idBits,nodes:[...nodes],
  transmit,injectError,recoverFromBusOff,
  busState:nodeId=>{check(nodeState.has(nodeId),'Unknown node');return copy(nodeState.get(nodeId));},
  frames:()=>copy(frames),
  errors:()=>copy(errors),
  summary:()=>Object.freeze({schema:'zarc-studio.virtual-can-summary/1',interpretation:'simulated bus summary',measurementBasis:BASIS,isolation:ISOLATION,
   channel,protocol,frameCount:frames.length,errorCount:errors.length,
   busOffNodes:nodes.filter(n=>nodeState.get(n).state==='bus-off'),
   lastFreeNs:freeNs}),
 });
}

// Drive a planned transmission list onto a virtual CAN bus. Planned entries
// come from planSchedule/createMessageSchedule; message definitions declare
// DLC and optional bit-rate switching. Deterministic: identical inputs produce
// identical ordered frame logs.
export function simulateCanTraffic({bus,plan,definitions=[],atOffsetNs=0}){
 check(bus&&typeof bus.transmit==='function','Invalid CAN bus');
 check(Array.isArray(plan)&&plan.length<=4096,'Invalid plan');
 const defs=new Map();
 for(const d of definitions){
  check(txt(d.messageId)&&ns(d.dlcBytes),'Invalid message definition');
  check(!defs.has(d.messageId),'Duplicate message definition');
  defs.set(d.messageId,{dlcBytes:d.dlcBytes,brs:d.brs??false,fdDlcBytes:d.fdDlcBytes??null,payload:d.payload??null});
 }
 const emitted=[];
 for(const p of plan){
  const def=defs.get(p.messageId);
  const payload=def?.payload??new Array(def?.dlcBytes??0).fill(0);
  emitted.push(bus.transmit({nodeId:p.nodeId,messageId:p.messageId,bytes:payload,
   atNs:p.atNs+atOffsetNs,dlcBytes:def?.dlcBytes??payload.length,brs:def?.brs??false,fdDlcBytes:def?.fdDlcBytes??null}));
 }
 return Object.freeze({schema:'zarc-studio.virtual-can-traffic/1',interpretation:'simulated CAN traffic run',measurementBasis:BASIS,isolation:ISOLATION,
  channel:bus.channel,frames:copy(emitted),droppedForBusOff:plan.length-emitted.length});
}

// Pack physical signal values into a DBC message payload. Only the parser's
// admitted little-endian (@1) signals are representable; the inverse scaling
// must land on an exact integer raw value inside the signal width.
export function packDbcMessage(profileText,messageId,values){
 const profile=parseDbcProfile(profileText);
 check(Number.isSafeInteger(messageId)&&messageId>=0&&messageId<=0x7ff,'Invalid DBC message identifier');
 const message=profile.messages.find(m=>m.id===messageId);
 check(message!==undefined,'Unknown DBC message identifier');
 check(values&&typeof values==='object'&&!Array.isArray(values),'Invalid signal value map');
 const names=Object.keys(values);
 check(names.length===message.signals.length&&names.every(n=>message.signals.some(s=>s.name===n))&&new Set(names).size===names.length,
  'Every declared signal must be given exactly once');
 const bytes=new Array(message.dlc).fill(0);
 for(const [name,value] of Object.entries(values)){
  const signal=message.signals.find(s=>s.name===name);
  check(signal!==undefined,'Unknown DBC signal: '+name);
  check(typeof value==='number'&&Number.isFinite(value),'Nonfinite signal value');
  const raw=Math.round((value-signal.offset)/signal.factor);
  check(Number.isFinite(raw),'Invalid raw scaling');
  const limit=signal.signed?2**(signal.length-1):2**signal.length;
  check(raw>=-(signal.signed?limit:0)&&raw<limit,'Raw value outside the signal width');
  for(let i=0;i<signal.length;i++){
   const position=signal.start+i,bit=(raw>>i)&1;
   bytes[position>>3]|=bit<<(position&7);
  }
 }
 return Object.freeze({schema:'zarc-studio.dbc-packed-message/1',interpretation:'declared little-endian DBC packing; no physical semantics claimed',
  measurementBasis:BASIS,isolation:ISOLATION,messageId,messageName:message.name,dlc:message.dlc,bytes:copy(bytes)});
}