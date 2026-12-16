/* SPDX-License-Identifier: MIT */
// Virtual PCAP (Packet Capture) format reader and writer for CAN/Ethernet traces.
// Bounded subset: supports standard PCAP file format with CAN and Ethernet
// packet types. No conformance claim for full PCAP specification. All parsing
// is in-memory with simulated basis labels.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const txt=(x,max=256)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const copy=x=>JSON.parse(JSON.stringify(x));
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';

// PCAP link-layer types (subset).
export const PCAP_LINK_TYPES=Object.freeze({
 NULL:0, // BSD loopback
 ETHERNET:1, // Ethernet
 RAW:101, // Raw IP
 CAN:251 // SocketCAN (Linux-specific, not in RFC)
});

// PCAP magic numbers.
const PCAP_MAGIC_MICROSEC=0xa1b2c3d4;
const PCAP_MAGIC_NANOSEC=0xa1b23c4d;
const PCAP_MAGIC_SWAPPED=0x4d3c6a20;

/** Parse a PCAP file (bounded subset, binary format). */
export function parsePcap({bytes}){
 check(bytes instanceof Uint8Array||Array.isArray(bytes),'Invalid PCAP bytes');
 const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
 check(data.length>=24,'PCAP file too short for header');

 const view=new DataView(data.buffer,data.byteOffset,data.byteLength);

 // Parse global header.
 const magic=view.getUint32(0,true);
 check(magic===PCAP_MAGIC_MICROSEC||magic===PCAP_MAGIC_NANOSEC||magic===PCAP_MAGIC_SWAPPED,
  'Invalid PCAP magic number');
 const versionMajor=view.getUint16(4,true);
 const versionMinor=view.getUint16(6,true);
 check(versionMajor===2&&(versionMinor===0||versionMinor===6),'Unsupported PCAP version');
 const thiszone=view.getInt32(8,true);
 const sigfigs=view.getUint32(12,true);
 const snaplen=view.getUint32(16,true);
 const network=view.getUint32(20,true);

 // Parse packets.
 const packets=[];
 let offset=24;
 let packetIndex=0;

 while(offset<data.length){
  if(offset+16>data.length) break; // Incomplete packet header.
  const tsSec=view.getUint32(offset,true);
  const tsUsec=view.getUint32(offset+4,true);
  const inclLen=view.getUint32(offset+8,true);
  const origLen=view.getUint32(offset+12,true);
  offset+=16;

  if(offset+inclLen>data.length) break; // Incomplete packet data.
  const packetData=data.slice(offset,offset+inclLen);
  offset+=inclLen;

  packets.push({
   index:packetIndex++,
   timestamp:tsSec+tsUsec/1000000,
   capturedLength:inclLen,
   originalLength:origLen,
   data:copy(Array.from(packetData))
  });

  // Limit to 10000 packets for safety.
  if(packets.length>=10000) break;
 }

 return Object.freeze({schema:'zarc-studio.pcap-parse/1',interpretation:'bounded PCAP parse (simulated)',
  version:{major:versionMajor,minor:versionMinor},
  snaplen,linkType:network,
  packetCount:packets.length,
  packets:copy(packets),
  basis:BASIS,isolation:ISOLATION});
}

/** Write packets in PCAP format (bounded subset, binary). */
export function writePcap({packets,linkType=PCAP_LINK_TYPES.CAN,snaplen=65535}){
 check(Array.isArray(packets),'Packets must be an array');
 check(Object.values(PCAP_LINK_TYPES).includes(linkType),'Invalid link type');
 check(Number.isSafeInteger(snaplen)&&snaplen>0,'Invalid snaplen');

 // Global header: 24 bytes.
 const headerSize=24;
 const packetDataSize=packets.reduce((sum,p)=>{
  check(p.data&&Array.isArray(p.data),'Packet data must be an array');
  return sum+16+p.data.length; // 16-byte packet header + data.
 },0);
 const totalSize=headerSize+packetDataSize;
 const result=new Uint8Array(totalSize);
 const view=new DataView(result.buffer);

 // Write global header.
 view.setUint32(0,PCAP_MAGIC_MICROSEC,true); // magic
 view.setUint16(4,2,true); // version major
 view.setUint16(6,0,true); // version minor
 view.setInt32(8,0,true); // thiszone (UTC)
 view.setUint32(12,0,true); // sigfigs
 view.setUint32(16,snaplen,true); // snaplen
 view.setUint32(20,linkType,true); // network (link type)

 // Write packets.
 let offset=headerSize;
 for(const packet of packets){
  const tsSec=Math.floor(packet.timestamp||0);
  const tsUsec=Math.round(((packet.timestamp||0)-tsSec)*1000000);
  const dataLen=packet.data.length;

  view.setUint32(offset,tsSec,true);
  view.setUint32(offset+4,tsUsec,true);
  view.setUint32(offset+8,dataLen,true); // inclLen
  view.setUint32(offset+12,packet.originalLength||dataLen,true); // origLen
  offset+=16;

  for(let i=0;i<dataLen;i++){
   result[offset+i]=packet.data[i];
  }
  offset+=dataLen;
 }

 return Object.freeze({schema:'zarc-studio.pcap-write/1',interpretation:'PCAP writer (simulated)',
  linkType,packetCount:packets.length,
  bytes:copy(Array.from(result)),
  basis:BASIS,isolation:ISOLATION});
}

/** Convert CAN frames to PCAP SocketCAN format. */
export function canFramesToPcap({frames}){
 check(Array.isArray(frames),'Frames must be an array');
 const packets=frames.map(f=>{
  check(Number.isSafeInteger(f.id),'Invalid CAN ID');
  check(Array.isArray(f.data),'Data must be an array');
  // SocketCAN frame format: 16 bytes.
  // struct canfd_frame {
  //   canid_t can_id;  // 4 bytes
  //   __u8 len;        // 1 byte
  //   __u8 flags;      // 1 byte
  //   __u8 __res0;     // 1 byte
  //   __u8 __res1;     // 1 byte
  //   __u8 data[8];    // 8 bytes (CAN) or 64 bytes (CAN FD)
  // };
  const frameData=new Uint8Array(16);
  const frameView=new DataView(frameData.buffer);
  frameView.setUint32(0,f.canId!==undefined?f.canId:f.id,true);
  frameData[4]=f.data.length;
  frameData[5]=f.flags||0x00000008; // CAN_EXTENDED if 29-bit
  for(let i=0;i<Math.min(f.data.length,8);i++){
   frameData[8+i]=f.data[i];
  }
  return {
   timestamp:f.timestamp||0,
   data:copy(Array.from(frameData)),
   originalLength:16
  };
 });
 return writePcap({packets,linkType:PCAP_LINK_TYPES.CAN});
}

/** Extract CAN frames from PCAP SocketCAN packets. */
export function pcapToCanFrames({pcapResult}){
 check(pcapResult&&pcapResult.schema==='zarc-studio.pcap-parse/1','Invalid PCAP parse result');
 check(pcapResult.linkType===PCAP_LINK_TYPES.CAN,'PCAP is not SocketCAN format');
 const frames=pcapResult.packets.map(p=>{
  check(p.data.length>=16,'Invalid SocketCAN frame');
  const view=new DataView(new Uint8Array(p.data).buffer);
  const canId=view.getUint32(0,true);
  const len=view.getUint8(4);
  const data=[];
  for(let i=0;i<Math.min(len,8);i++){
   data.push(p.data[8+i]);
  }
  return {
   timestamp:p.timestamp,
   canId:canId&0x1fffffff, // Mask flags
   id:canId&0x1fffffff,
   dlc:len,
   data
  };
 });
 return Object.freeze({schema:'zarc-studio.internal-frames/1',interpretation:'internal CAN frames from PCAP',
  frames:copy(frames),
  basis:BASIS,isolation:ISOLATION});
}