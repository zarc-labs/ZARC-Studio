/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded from-scratch MDF 4.x (MF4) reader — closure wave W7, item S29-06.
// Declared bounded subset (fail-closed; never a full MDF implementation):
//   * MDF 4.x files only (ID block magic "MDF     ", version string "4.*",
//     mdf_version word in [400, 499]);
//   * uncompressed ##DT data blocks only — ##DZ/##DL/##DI/##DV/##RD/##SD are
//     refused;
//   * little-endian numeric channels only: unsigned {8,16,32}, signed
//     {8,16,32}, float {32,64} (data types 0, 2, 4);
//   * byte-aligned channels only (bit_offset % 8 === 0, bit_count % 8 === 0);
//   * VALUE (0) and MASTER (2) channels; the single master per group carries
//     in-record time (sync_type 1); VLSD/MLSD/VLSC/SYNC/VIRTUAL channels are
//     refused;
//   * no conversions (conversion_addr must be 0), no attachments
//     (attachment_nr must be 0), no record-ID data groups (DG record_id_len
//     must be 0), no invalidation bytes, no compressed data, no remote-master
//     or event channel groups (CG flags must be 0), non-zero channel flags
//     refused;
//   * exactly one channel group per data group (next_cg_addr must be 0);
//   * channel data resolved per channel: CN.data_block_addr != 0 → dedicated
//     ##DT block with contiguous samples; CN.data_block_addr === 0 → shared
//     interleaved record at DG.data_block_addr indexed by CN.byte_offset.
// Block layouts were ground-truthed against files written by asammdf 8.8.35
// (MDF 4.10); files whose layout does not match the verified reference layout
// are refused rather than guessed. No node built-ins; callers supply bytes.
export const MDF_LIMITS=Object.freeze({
 bytes:4194304, // admitted file size
 blocks:4096, // block visits (budget against cyclic/linked lists)
 channels:256, // channels across all groups
 cycles:65536, // records per channel group
 dataBytes:1048576, // decoded payload bytes per group
 textBytes:1024 // TX text budget per block
});
export const BASIS='simulated';
export const ISOLATION='VIRTUAL-ONLY';
const SCHEMA='zarc-studio.format-mdf4-ingest/1';
const check=(ok,msg)=>{if(!ok)throw new TypeError('MDF4 ingest: '+msg);};

const ASCII=(bytes,off,len)=>{
 let out='';
 for(let i=0;i<len;i++){
  const c=bytes[off+i];
  if(c===undefined)return null;
  out+=String.fromCharCode(c);
 }
 return out;
};
const trimNul=(s)=>s.replace(/\0+$/,'');
// MDF fixed-width ID fields are NUL- or space-padded; trim both for display fields.
const trimField=(s)=>s.replace(/[\0 ]+$/,'');

/**
 * Decode a bounded MDF 4.x subset from raw file bytes.
 * @param {Uint8Array|ArrayBuffer} bytes
 * @param {{maxBlocks?:number,maxChannels?:number,maxCycles?:number}} [opts]
 * @returns frozen decode result; throws TypeError on any refusal.
 */
export function parseMdf4(bytes,opts={}){
 const maxBlocks=Number.isInteger(opts.maxBlocks)&&opts.maxBlocks>0?opts.maxBlocks:MDF_LIMITS.blocks;
 const maxChannels=Number.isInteger(opts.maxChannels)&&opts.maxChannels>0?opts.maxChannels:MDF_LIMITS.channels;
 const maxCycles=Number.isInteger(opts.maxCycles)&&opts.maxCycles>0?opts.maxCycles:MDF_LIMITS.cycles;
 const view=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes||[]);
 const dv=new DataView(view.buffer,view.byteOffset,view.byteLength);
 check(view.byteLength>=104,'file shorter than the ID+HD region');
 check(view.byteLength<=MDF_LIMITS.bytes,'file exceeds the admitted byte budget');
 let blockVisits=0;
 const u16=(o)=>dv.getUint16(o,true);
 const u32=(o)=>dv.getUint32(o,true);
 const u64=(o)=>Number(dv.getBigUint64(o,true));
 const blockId=(o)=>ASCII(view,o,4);
 const bounded=(addr,len)=>Number.isSafeInteger(addr)&&addr>=0&&addr+len<=view.byteLength;
 const visit=()=>{blockVisits+=1;check(blockVisits<=maxBlocks,'block budget exceeded (cyclic or oversized block chain?)');};

 // --- ID block -------------------------------------------------------------
 check(ASCII(view,0,8)==='MDF     ','missing MDF file identification magic');
 const versionStr=trimField(ASCII(view,8,8));
 check(/^4\.\d+$/.test(versionStr),'MDF version outside the admitted 4.x subset: '+versionStr);
 const mdfVersion=u16(28);
 check(mdfVersion>=400&&mdfVersion<500,'mdf_version word outside [400,499]: '+mdfVersion);
 const programId=trimField(ASCII(view,16,8));

 // --- HD block -------------------------------------------------------------
 check(blockId(0x40)==='##HD','missing ##HD header block at 0x40');
 const hdLen=u64(0x48);
 check(hdLen>=104&&bounded(0x40,hdLen),'##HD block length invalid');
 const firstDg=u64(0x58);
 check(bounded(firstDg,64),'##HD first_dg_addr out of bounds');

 // --- TX text resolution ----------------------------------------------------
 const readText=(addr,label)=>{
  if(addr===0)return '';
  check(bounded(addr,24),'TX '+label+' address out of bounds');
  visit();
  check(blockId(addr)==='##TX','TX '+label+' block is not ##TX');
  const len=u64(addr+8);
  check(len>=25&&bounded(addr,len),'TX '+label+' block length invalid');
  const rawLen=len-24;
  check(rawLen<=MDF_LIMITS.textBytes,'TX '+label+' text exceeds budget');
  const text=trimNul(ASCII(view,addr+24,rawLen));
  check(!text.includes('\0'),'TX '+label+' text contains embedded NUL');
  return text;
 };

 // --- data block resolution -------------------------------------------------
 const readDataPayload=(addr,label)=>{
  check(bounded(addr,24),'data block '+label+' address out of bounds');
  visit();
  const id=blockId(addr);
  check(id==='##DT','data block '+label+' is '+id+' — only uncompressed ##DT admitted in the bounded subset');
  const len=u64(addr+8);
  check(len>=25&&bounded(addr,len),'data block '+label+' length invalid');
  return view.subarray(addr+24,addr+len);
 };
 const decodeSample=(dataType,bitCount,o)=>{
  if(dataType===4)return bitCount===32?dv.getFloat32(o,true):dv.getFloat64(o,true);
  if(dataType===0){
   if(bitCount===8)return dv.getUint8(o);
   if(bitCount===16)return dv.getUint16(o,true);
   return dv.getUint32(o,true);
  }
  if(bitCount===8)return dv.getInt8(o);
  if(bitCount===16)return dv.getInt16(o,true);
  return dv.getInt32(o,true);
 };

 // --- HD → DG → CG → CN traversal -------------------------------------------
 const dataGroups=[];
 let channelCount=0;
 let dgAddr=firstDg;
 let dgGuard=0;
 while(dgAddr!==0){
  dgGuard+=1;
  check(dgGuard<=maxBlocks,'data group chain exceeds budget');
  check(bounded(dgAddr,64),'data group address out of bounds');
  visit();
  check(blockId(dgAddr)==='##DG','block at '+dgAddr+' is not ##DG');
  const dgLen=u64(dgAddr+8);
  check(dgLen>=64&&bounded(dgAddr,dgLen),'##DG block length invalid');
  const recordIdLen=view[dgAddr+56];
  check(recordIdLen===0,'record-ID data groups are refused in the bounded subset (DG record_id_len='+recordIdLen+')');
  const firstCg=u64(dgAddr+32);
  const dgDataAddr=u64(dgAddr+40);
  check(bounded(firstCg,104),'first_cg_addr out of bounds');

  // exactly one channel group per data group in the bounded subset
  check(blockId(firstCg)==='##CG','first channel group block is not ##CG');
  visit();
  const cgLen=u64(firstCg+8);
  check(cgLen>=104&&bounded(firstCg,cgLen),'##CG block length invalid');
  const nextCg=u64(firstCg+24);
  check(nextCg===0,'multiple channel groups per data group are refused in the bounded subset');
  const cgFlags=u16(firstCg+88);
  check(cgFlags===0,'channel group flags must be 0 in the bounded subset (flags='+cgFlags+')');
  const cycles=u64(firstCg+80);
  check(cycles>=1&&cycles<=maxCycles,'channel group cycle count invalid: '+cycles);
  const samplesByteNr=u32(firstCg+96);
  check(samplesByteNr>=1&&samplesByteNr<=MDF_LIMITS.dataBytes,'channel group record size invalid: '+samplesByteNr);
  const invalBytes=u32(firstCg+100);
  check(invalBytes===0,'invalidation bytes are refused in the bounded subset');

  // channel walk
  const channels=[];
  let chAddr=u64(firstCg+32);
  let master=null;
  let chGuard=0;
  while(chAddr!==0){
   chGuard+=1;
   check(chGuard<=maxChannels,'channel budget exceeded');
   check(bounded(chAddr,160),'channel address out of bounds');
   visit();
   check(blockId(chAddr)==='##CN','block at '+chAddr+' is not ##CN');
   const cnLen=u64(chAddr+8);
   check(cnLen>=160&&bounded(chAddr,cnLen),'##CN block length invalid');
   const nextCh=u64(chAddr+24);
   const convAddr=u64(chAddr+56);
   check(convAddr===0,'channel conversions are refused in the bounded subset');
   const dbAddr=u64(chAddr+64);
   const channelType=view[chAddr+88];
   const syncType=view[chAddr+89];
   const dataType=view[chAddr+90];
   const bitOffset=view[chAddr+91];
   const byteOffset=u32(chAddr+92);
   const bitCount=u32(chAddr+96);
   const chFlags=u32(chAddr+100);
   const posInv=u32(chAddr+104);
   const attachmentNr=u16(chAddr+110);
   check(channelType===0||channelType===2,'channel type '+channelType+' (VLSD/MLSD/VLSC/SYNC/VIRTUAL) is refused in the bounded subset');
   check(dataType===0||dataType===2||dataType===4,'data type '+dataType+' is not little-endian numeric (0/2/4) — refused in the bounded subset');
   check(channelType===2?syncType===1:syncType===0,'sync_type '+syncType+' unexpected for channel type '+channelType);
   check(bitOffset%8===0,'channel is not byte-aligned (bit_offset='+bitOffset+')');
   check(bitCount%8===0,'channel is not byte-aligned (bit_count='+bitCount+')');
   if(dataType===4)check(bitCount===32||bitCount===64,'float channels admit 32/64 bits only (bit_count='+bitCount+')');
   else check(bitCount===8||bitCount===16||bitCount===32,'integer channels admit 8/16/32 bits only (bit_count='+bitCount+')');
   check(chFlags===0,'channel flags must be 0 in the bounded subset (flags='+chFlags+')');
   check(posInv===0,'invalidation bit positions are refused in the bounded subset');
   check(attachmentNr===0,'attachment channels are refused in the bounded subset');
   const byteWidth=bitCount/8;
   check(byteOffset+byteWidth<=samplesByteNr,'channel record offset exceeds the group record size');
   const name=readText(u64(chAddr+40),'name');
   const unit=readText(u64(chAddr+72),'unit');
   const channel={name,unit,channelType,syncType,dataType,byteOffset,bitCount,samples:null,dedicatedAddr:dbAddr};
   if(channelType===2){
    check(master===null,'multiple master channels per group are refused in the bounded subset');
    master=channel;
   }
   channels.push(channel);
   channelCount+=1;
   check(channelCount<=maxChannels,'channel budget exceeded');
   chAddr=nextCh;
  }
  check(channels.length>0,'channel group has no channels');
  check(master!==null,'channel group has no time master channel');

  // dedicated per-channel blocks first
  for(const channel of channels){
   if(channel.dedicatedAddr===0)continue;
   const payload=readDataPayload(channel.dedicatedAddr,'channel "'+channel.name+'"');
   check(payload.byteLength>=cycles*channel.bitCount/8,'dedicated data block too small for channel "'+channel.name+'"');
   check(cycles*channel.bitCount/8<=MDF_LIMITS.dataBytes,'decoded data exceeds budget for channel "'+channel.name+'"');
   channel.samples=[];
   const base=channel.dedicatedAddr+24;
   for(let r=0;r<cycles;r++)channel.samples.push(decodeSample(channel.dataType,channel.bitCount,base+r*channel.bitCount/8));
  }
  // shared interleaved records: resolve against the single group data block
  const hasShared=channels.some(c=>c.dedicatedAddr===0);
  if(hasShared){
   check(dgDataAddr!==0,'shared channels require a non-zero data group data block address');
   check(bounded(dgDataAddr,24),'shared data block address out of bounds');
   const payload=readDataPayload(dgDataAddr,'data group');
   check(payload.byteLength>=cycles*samplesByteNr,'shared data block too small for '+cycles+' records of '+samplesByteNr+' bytes');
   check(cycles*samplesByteNr<=MDF_LIMITS.dataBytes,'decoded data exceeds the byte budget');
   for(const channel of channels){
    if(channel.dedicatedAddr!==0)continue;
    channel.samples=[];
    for(let r=0;r<cycles;r++)channel.samples.push(decodeSample(channel.dataType,channel.bitCount,dgDataAddr+24+r*samplesByteNr+channel.byteOffset));
   }
  }
  delete master.dedicatedAddr;
  for(const channel of channels)delete channel.dedicatedAddr;

  dataGroups.push({address:dgAddr,cycles,recordSize:samplesByteNr,timeChannelName:master.name,time:master.samples.slice(),channels});
  dgAddr=u64(dgAddr+24); // next_dg_addr per verified layout
 }
 check(dataGroups.length>0,'no data groups found');

 return Object.freeze({
  schema:SCHEMA,
  interpretation:'bounded from-scratch MDF 4.x decode (uncompressed ##DT, byte-aligned numeric channels)',
  version:versionStr,
  mdfVersion,
  programId,
  dataGroups:Object.freeze(dataGroups.map(g=>Object.freeze({...g,channels:Object.freeze(g.channels.map(c=>Object.freeze(c)))}))),
  channelCount,
  recordCount:dataGroups.reduce((a,g)=>a+g.cycles,0),
  basis:BASIS,
  isolation:ISOLATION
 });
}