/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual SAE J1939-21 surface: 29-bit identifier decomposition into
// priority/EF/DP/PF/PS/SA with PGN derivation, and connection-mode transfer
// (TP.CM RTS/CTS and broadcast announcement BAM) with TP.DT data packets.
// In-process only: no sockets, no physical CAN, no timers. Bounded virtual
// subset: at most 255 TP.DT packets of 7 bytes (1785-byte envelope, matching
// the sequence-number budget), TP frames at a declared priority. Documented
// PGN subset only; no SAE J1939 conformance, registry or certification claim.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const copy=x=>JSON.parse(JSON.stringify(x));

export const J1939_LIMITS=Object.freeze({maxIdentifier:0x1fffffff,broadcastAddress:0xff,nullAddress:0x00,
 maxSourceAddress:0xfd,tpDataBytes:7,maxPacketCount:255,maxTransferBytes:1785,maxNodes:16,claimedAddressMax:0xfd});
export const J1939_TP_CONTROL=Object.freeze({RTS:0x10,CTS:0x11,END_OF_MESSAGE_ACK:0x12,CONNECTION_ABORT:0x13,BAM_ANNOUNCEMENT:0x20});
// Documented common-PGN subset (decimal values as widely published). This is
// not the authoritative SAE J1939-71 PGN registry; unlisted PGNs are refused
// by name lookups but the identifier codec itself is PGN-agnostic.
export const J1939_COMMON_PGNs=Object.freeze({
 ADDRESS_CLAIMED:59904, // 0xEA00
 EEC1:61444, // 0xF004
 TP_CM:60416, // 0xEC00
 TP_DT:60160 // 0xEB00
});
const PGN_TP_CM=J1939_COMMON_PGNs.TP_CM,PGN_TP_DT=J1939_COMMON_PGNs.TP_DT;

// Decompose a 29-bit J1939 identifier. PGN derivation follows the documented
// subset rule: PDU1 format (PF >= 240) carries the PGN in PF+PS (bits 23..8);
// PDU2 format (PF < 240) takes the PGN from PF alone and PS is the
// destination-specific address. EF/DP are reported but never folded into the
// PGN in this subset.
export function decodeJ1939Id(identifier){
 check(Number.isSafeInteger(identifier)&&identifier>=0&&identifier<=J1939_LIMITS.maxIdentifier,'Identifier outside the 29-bit range');
 const pf=(identifier>>>16)&0xff,ps=(identifier>>>8)&0xff;
 return Object.freeze({schema:'zarc-studio.virtual-j1939-id/1',interpretation:'simulated J1939 identifier decomposition (documented subset rule)',
  priority:(identifier>>>26)&0x07,extendedField:(identifier>>>25)&0x01,dataPage:(identifier>>>24)&0x01,
  pf,ps,sa:identifier&0xff,
  pdu2:pf<240,pgn:pf<240?(pf<<8):((pf<<8)|ps)});
}
export function formatJ1939Id({priority=0,extendedField=0,dataPage=0,pf,ps,sa}){
 check(Number.isSafeInteger(priority)&&priority>=0&&priority<=7,'Invalid priority');
 check(Number.isSafeInteger(extendedField)&&extendedField===0,'Extended field flag is not admitted in this subset');
 check(Number.isSafeInteger(dataPage)&&dataPage>=0&&dataPage<=1,'Invalid data page flag');
 check(Number.isSafeInteger(pf)&&pf>=0&&pf<=0xff,'Invalid protocol format');
 check(Number.isSafeInteger(ps)&&ps>=0&&ps<=0xff,'Invalid protocol specific field');
 check(Number.isSafeInteger(sa)&&sa>=0&&sa<=0xff,'Invalid source address');
 return (priority<<26)|(dataPage<<24)|(pf<<16)|(ps<<8)|sa;
}
export function pgnIsBroadcast(pgn){return pgn===PGN_TP_CM||pgn===PGN_TP_DT;}

// Virtual J1939 fabric with an address-claim registry. Everything is
// fail-closed: unclaimed sources and destinations are refused with a stated
// reason; broadcast targets must use the reserved broadcast address.
export function createJ1939Fabric({nodes=[]}){
 check(Array.isArray(nodes)&&nodes.length>=1&&nodes.length<=J1939_LIMITS.maxNodes&&nodes.every(a=>Number.isSafeInteger(a)&&a>=0&&a<=J1939_LIMITS.claimedAddressMax),'Invalid node address population');
 check(new Set(nodes).size===nodes.length,'Duplicate node address');
 const claimed=new Map(); // address → claim record
 let sequence=0;
 const frames=[];
 function emitFrame({identifier,pgn,bytes,kind}){
  const decoded=decodeJ1939Id(identifier);
  const frame=Object.freeze({schema:'zarc-studio.virtual-j1939-frame/1',interpretation:'simulated J1939 frame',
   sequence:sequence++,kind,identifier,pgn,priority:decoded.priority,pf:decoded.pf,ps:decoded.ps,sa:decoded.sa,
   bytes:copy(bytes)});
  frames.push(frame);
  return frame;
 }
 // Address claim (PGN 59904, PF 0xEA, PDU2 form). An address may be claimed
 // once; re-claiming is refused.
 function claimAddress({sourceAddress,priority=6}){
  check(nodes.includes(sourceAddress),'Address is not a declared node');
  check(!claimed.has(sourceAddress),'Address '+sourceAddress+' is already claimed');
  const identifier=formatJ1939Id({priority,pf:0xea,ps:0x00,sa:sourceAddress});
  // Documented placeholder encoding of the address-claim payload: three NAME
  // bytes derived from the declared virtual address, identity number and
  // manufacturer code zero, industry group NULL (0xff). No real NAME value
  // is claimed.
  const bytes=[0x5a,sourceAddress&0xff,(sourceAddress>>>8)&0xff,0x00,0x00,0x00,0x00,0xff];
  const frame=emitFrame({identifier,pgn:J1939_COMMON_PGNs.ADDRESS_CLAIMED,bytes,kind:'address-claim'});
  claimed.set(sourceAddress,{sourceAddress,claimed:true,frameSequence:frame.sequence});
  return frame;
 }
 function isClaimed(sourceAddress){return claimed.has(sourceAddress);}
 // Connection-mode transfer per J1939-21. Unicast uses the TP.CM RTS/CTS
 // handshake with TP.DT packets and the end-of-message acknowledgement; BAM
 // broadcasts without flow control. Deterministic frame sequence; no bus
 // timing is modelled.
 function transfer({sourceAddress,destinationAddress,pgn,dataBytes,mode='unicast',priority=7}={}){
  check(claimed.has(sourceAddress),'Transfer refused: source address '+sourceAddress+' has not claimed');
  check(Number.isSafeInteger(destinationAddress)&&destinationAddress>0&&destinationAddress<=0xff,'Invalid destination address');
  check(Number.isSafeInteger(pgn)&&pgn>=0&&pgn<=0x3ffff,'Invalid parameter group number');
  check(['unicast','broadcast'].includes(mode),'Unsupported transfer mode');
  check(Array.isArray(dataBytes)&&dataBytes.every(b=>Number.isSafeInteger(b)&&b>=0&&b<=255)&&dataBytes.length>=1&&dataBytes.length<=J1939_LIMITS.maxTransferBytes,'Data outside the bounded 1..1785 byte envelope');
  const packetCount=Math.ceil(dataBytes.length/J1939_LIMITS.tpDataBytes);
  check(packetCount<=J1939_LIMITS.maxPacketCount,'Packet count outside the 255-packet budget');
  const broadcast=destinationAddress===J1939_LIMITS.broadcastAddress;
  check(broadcast?mode==='broadcast':mode==='unicast','Broadcast destination requires broadcast mode and vice versa');
  if(!broadcast)check(claimed.has(destinationAddress),'Transfer refused: destination address '+destinationAddress+' has not claimed');
  const emitted=[];
  const tpCmId=destinationAddress;
  const pgnBytes=[pgn&0xff,(pgn>>>8)&0xff,(pgn>>>16)&0xff];
  const sizeBytes=[dataBytes.length&0xff,(dataBytes.length>>>8)&0xff];
  if(mode==='broadcast'){
   // Broadcast announcement (BAM) then data packets, no flow control.
   emitted.push(emitFrame({identifier:formatJ1939Id({priority,pf:0xec,ps:tpCmId,sa:sourceAddress}),pgn:PGN_TP_CM,
    bytes:[J1939_TP_CONTROL.BAM_ANNOUNCEMENT,packetCount,...pgnBytes,...sizeBytes,0x00,0x00],kind:'tp-cm-announcement'}));
  }else{
   // RTS: control, packet count, PGN (24-bit LE), size (16-bit LE), reserved.
   emitted.push(emitFrame({identifier:formatJ1939Id({priority,pf:0xec,ps:tpCmId,sa:sourceAddress}),pgn:PGN_TP_CM,
    bytes:[J1939_TP_CONTROL.RTS,packetCount,...pgnBytes,...sizeBytes,0x00,0x00],kind:'tp-cm-rts'}));
   // Documented virtual receiver: the destination grants CTS for packet 1.
   emitted.push(emitFrame({identifier:formatJ1939Id({priority,pf:0xec,ps:sourceAddress,sa:destinationAddress}),pgn:PGN_TP_CM,
    bytes:[J1939_TP_CONTROL.CTS,0x01,0x00,0x00,0x00,0x00,0x00,0x00],kind:'tp-cm-cts'}));
  }
  let cursor=0;
  for(let packet=1;packet<=packetCount;packet+=1){
   const chunk=dataBytes.slice(cursor,cursor+J1939_LIMITS.tpDataBytes);
   cursor+=chunk.length;
   emitted.push(emitFrame({identifier:formatJ1939Id({priority,pf:0xeb,ps:tpCmId,sa:sourceAddress}),pgn:PGN_TP_DT,
    bytes:[packet,...chunk,...new Array(J1939_LIMITS.tpDataBytes-chunk.length).fill(0x00)],kind:'tp-dt'}));
  }
  if(mode==='unicast'){
   // End-of-message acknowledgement from the destination.
   emitted.push(emitFrame({identifier:formatJ1939Id({priority,pf:0xec,ps:sourceAddress,sa:destinationAddress}),pgn:PGN_TP_CM,
    bytes:[J1939_TP_CONTROL.END_OF_MESSAGE_ACK,0xff,0x00,0x00,0x00,0x00,0x00,0x00],kind:'tp-cm-eoma'}));
  }
  return Object.freeze({schema:'zarc-studio.virtual-j1939-transfer/1',interpretation:'simulated J1939 connection-mode transfer; documented subset, no bus timing',
   mode,sourceAddress,destinationAddress,pgn,totalBytes:dataBytes.length,packetCount,frames:copy(emitted)});
 }
 return Object.freeze({
  nodes:[...nodes],
  claimAddress,isClaimed,transfer,
  frames:()=>copy(frames),
  summary:()=>Object.freeze({schema:'zarc-studio.virtual-j1939-summary/1',interpretation:'simulated J1939 fabric summary',
   nodeCount:nodes.length,claimedAddresses:[...claimed.keys()],frameCount:frames.length}),
 });
}