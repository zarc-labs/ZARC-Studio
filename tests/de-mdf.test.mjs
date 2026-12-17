/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Bounded MDF4 reader tests — closure wave W7, item S29-06.
// Provenance: REF_HEX below is the exact byte content of a 1680-byte MDF 4.10
// file written by asammdf 8.8.35 in a throwaway virtualenv. asammdf is used
// ONLY to produce ground-truth test bytes; the reader module under test
// (lab/de-mdf-reader.mjs) is dependency-free and from-scratch. Reference
// signals: internal master channel 'time' (f64), 'Time' f64 [0,1,2] s,
// 'Speed' u16 [1000,2000,3000] km/h, 'Temp' f32 [10.5,11.5,12.5] C; one
// shared interleaved ##DT block, 3 records x 22 bytes (time f64@0, Time f64@8,
// Speed u16@16, Temp f32@18).
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMdf4,MDF_LIMITS} from '../lab/de-mdf-reader.mjs';

const REF_HEX='4d44462020202020342e313020202020616d6466382e382e000000009a010000000000000000000000000000000000000000000000000000000000000000000023234844000000006800000000000000060000000000000048020000000000001002000000000000000000000000000000000000000000000000000000000000a8000000000000000034913eaed9f1183c000000020000000000000000000000000000000000000023234d4400000000500000000000000000000000000000003c4844636f6d6d656e743e0a3c54582f3e0a3c636f6d6d6f6e5f70726f706572746965732f3e0a3c2f4844636f6d6d656e743e000000000023234454000000005a00000000000000000000000000000000000000000000000000000000000000e80300002841000000000000f03f000000000000f03fd0070000384100000000000000400000000000000040b80b0000484100000000000023234d4400000000b80000000000000000000000000000003c4648636f6d6d656e743e0a202020203c54583e637265617465643c2f54583e0a202020203c746f6f6c5f69643e6173616d6d64663c2f746f6f6c5f69643e0a202020203c746f6f6c5f76656e646f723e6173616d6d64663c2f746f6f6c5f76656e646f723e0a202020203c746f6f6c5f76657273696f6e3e382e382e33353c2f746f6f6c5f76657273696f6e3e0a3c2f4648636f6d6d656e743e0000000000232346480000000038000000000000000200000000000000000000000000000058010000000000000057f83eaed9f1183c0000000200000023234447000000004000000000000000040000000000000000000000000000002806000000000000f8000000000000000000000000000000000000000000000023235458000000002000000000000000000000000000000074696d650000000023235458000000002000000000000000000000000000000073000000000000002323434e00000000a0000000000000000800000000000000900300000000000000000000000000008802000000000000000000000000000000000000000000000000000000000000a8020000000000000000000000000000020104000000000040000000000000000000000003000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000023235458000000002000000000000000000000000000000054696d65000000002323434e00000000a0000000000000000800000000000000780400000000000000000000000000007003000000000000000000000000000000000000000000000000000000000000a8020000000000000000000000000000000004000800000040000000000000000000000003000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000023235458000000002000000000000000000000000000000053706565640000002323545800000000200000000000000000000000000000006b6d2f68000000002323434e00000000a000000000000000080000000000000060050000000000000000000000000000380400000000000000000000000000000000000000000000000000000000000058040000000000000000000000000000000000001000000010000000000000000000000003000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000023235458000000002000000000000000000000000000000054656d700000000023235458000000002000000000000000000000000000000043000000000000002323434e00000000a0000000000000000800000000000000000000000000000000000000000000002005000000000000000000000000000000000000000000000000000000000000400500000000000000000000000000000000040012000000200000000000000000000000030000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000232354580000000020000000000000000000000000000000507974686f6e00002323434700000000680000000000000006000000000000000000000000000000c80200000000000000000000000000000000000000000000000000000000000008060000000000000100000000000000030000000000000000000000000000001600000000000000';
const refBytes=()=>Uint8Array.from(Buffer.from(REF_HEX,'hex'));

// Structural walk of the reference file (HD → DG → CG → CN chain).
const walk=(bytes)=>{
 const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const u64=(o)=>Number(dv.getBigUint64(o,true));
 const dg=u64(0x58);
 const cg=u64(dg+32);
 const chans=[];
 let ch=u64(cg+32);
 while(ch!==0){chans.push(ch);ch=u64(ch+24);}
 return {dg,cg,chans,dt:u64(dg+40)};
};

test('bounded MDF4 reader decodes the asammdf-written reference file',()=>{
 const r=parseMdf4(refBytes());
 assert.equal(r.schema,'zarc-studio.format-mdf4-ingest/1');
 assert.equal(r.version,'4.10');
 assert.equal(r.mdfVersion,410);
 // asammdf writes tool_short 'amdf' + version, truncated to the 8-byte field.
 assert.equal(r.programId,'amdf8.8.');
 assert.equal(r.basis,'simulated');
 assert.equal(r.isolation,'VIRTUAL-ONLY');
 assert.equal(r.dataGroups.length,1);
 const g=r.dataGroups[0];
 assert.equal(g.cycles,3);
 assert.equal(g.recordSize,22);
 assert.equal(g.timeChannelName,'time');
 assert.deepEqual(g.time,[0,1,2]);
 assert.equal(r.channelCount,4);
 assert.equal(r.recordCount,3);
 const byName=Object.fromEntries(g.channels.map(c=>[c.name,c]));
 assert.deepEqual(Object.keys(byName),['time','Time','Speed','Temp']);
 assert.equal(byName.time.channelType,2);
 assert.equal(byName.time.syncType,1);
 assert.deepEqual(byName.time.samples,[0,1,2]);
 assert.equal(byName.Time.unit,'s');
 assert.equal(byName.Time.dataType,4);
 assert.equal(byName.Time.bitCount,64);
 assert.deepEqual(byName.Time.samples,[0,1,2]);
 assert.equal(byName.Speed.unit,'km/h');
 assert.equal(byName.Speed.dataType,0);
 assert.equal(byName.Speed.bitCount,16);
 assert.equal(byName.Speed.byteOffset,16);
 assert.deepEqual(byName.Speed.samples,[1000,2000,3000]);
 assert.equal(byName.Temp.unit,'C');
 assert.equal(byName.Temp.dataType,4);
 assert.equal(byName.Temp.bitCount,32);
 assert.equal(byName.Temp.byteOffset,18);
 assert.deepEqual(byName.Temp.samples,[10.5,11.5,12.5]);
 assert.ok(Object.isFrozen(r));
 assert.ok(Object.isFrozen(g.channels));
});

test('bounded MDF4 reader refuses out-of-subset input (fail-closed)',()=>{
 const refusal=(mutate,fragment)=>{
  const b=refBytes();
  mutate(b);
  assert.throws(()=>parseMdf4(b),(e)=>e instanceof TypeError&&e.message.includes(fragment),'expected refusal containing: '+fragment);
 };
 const {dg,cg,chans,dt}=walk(refBytes());
 // chans[0]=time master, chans[1]=Time, chans[2]=Speed, chans[3]=Temp
 refusal((b)=>{b[0]=0x4e;},'missing MDF file identification magic');
 refusal((b)=>{b[8]=0x33;},'outside the admitted 4.x subset');
 refusal((b)=>{const dv=new DataView(b.buffer);dv.setUint16(28,350,true);},'outside [400,499]');
 refusal((b)=>{b[0x40]=0x21;},'missing ##HD header block');
 refusal((b)=>{for(let i=0;i<4;i++)b[dt+i]=0x41;},'only uncompressed ##DT admitted'); // ##DT→AAAA
 refusal((b)=>{b[chans[2]+88]=1;},'channel type 1'); // VLSD
 refusal((b)=>{b[chans[2]+90]=6;},'not little-endian numeric'); // string data type
 refusal((b)=>{b[chans[2]+90]=1;},'not little-endian numeric'); // Motorola unsigned
 refusal((b)=>{b[chans[2]+91]=1;},'not byte-aligned (bit_offset=1)');
 refusal((b)=>{new DataView(b.buffer).setUint32(chans[2]+96,64,true);},'integer channels admit 8/16/32 bits only');
 refusal((b)=>{new DataView(b.buffer).setBigUint64(chans[2]+56,BigInt(0x288),true);},'conversions are refused');
 refusal((b)=>{new DataView(b.buffer).setUint16(chans[2]+110,1,true);},'attachment channels are refused');
 refusal((b)=>{new DataView(b.buffer).setUint32(chans[2]+100,1,true);},'channel flags must be 0');
 refusal((b)=>{new DataView(b.buffer).setUint16(cg+88,8,true);},'channel group flags must be 0');
 refusal((b)=>{new DataView(b.buffer).setUint32(cg+100,2,true);},'invalidation bytes are refused');
 refusal((b)=>{new DataView(b.buffer).setBigUint64(cg+24,BigInt(chans[0]),true);},'multiple channel groups per data group');
 refusal((b)=>{b[dg+56]=1;},'record-ID data groups are refused');
 refusal((b)=>{new DataView(b.buffer).setBigUint64(dg+40,BigInt(0),true);},'shared channels require a non-zero data group data block address');
 // truncated file
 assert.throws(()=>parseMdf4(refBytes().slice(0,100)),(e)=>e.message.includes('shorter than the ID+HD region'));
 // empty input
 assert.throws(()=>parseMdf4(new Uint8Array(0)),(e)=>e.message.includes('shorter than the ID+HD region'));
 // budget refusal
 assert.throws(()=>parseMdf4(refBytes(),{maxChannels:2}),(e)=>e.message.includes('channel budget exceeded'));
 assert.throws(()=>parseMdf4(refBytes(),{maxBlocks:5}),(e)=>e.message.includes('budget exceeded'));
 assert.equal(MDF_LIMITS.bytes>0,true);
});

test('bounded MDF4 reader decodes dedicated per-channel data blocks (synthetic construction)',()=>{
 // Honest scope note: this file is a hand-built synthetic construction that
 // exercises the reader's dedicated-block code path (CN.data_block_addr != 0).
 // It is NOT evidence of compliance with any external writer; the
 // asammdf-written reference above is the ground-truth fixture.
 const b=new Uint8Array(0x380);
 const dv=new DataView(b.buffer);
 const str=(o,s,n)=>{for(let i=0;i<n;i++)b[o+i]=i<s.length?s.charCodeAt(i):0;};
 const u16=(o,v)=>dv.setUint16(o,v,true);
 const u32=(o,v)=>dv.setUint32(o,v,true);
 const u64=(o,v)=>dv.setBigUint64(o,BigInt(v),true);
 const f64=(o,v)=>dv.setFloat64(o,v,true);
 // ID block
 str(0,'MDF     ',8);str(8,'4.10    ',8);str(16,'synth   ',8);u16(28,410);
 // HD @0x40
 str(0x40,'##HD',4);u64(0x48,104);u64(0x58,0xA8);
 // DG @0xA8
 str(0xA8,'##DG',4);u64(0xB0,64);u64(0xC8,0xE8);u64(0xD0,0);b[0xD8]=0;
 // CG @0xE8: first_ch@+32=0x108, record_id@+72=0x130, cycles@+80=0x138, samples@+96=0x148
 str(0xE8,'##CG',4);u64(0xF0,104);u64(0x108,0x150);u64(0x130,1);u64(0x138,2);u32(0x148,10);
 // CN1 (master 't', f64, dedicated DT1 @0x2F4)
 str(0x150,'##CN',4);u64(0x158,160);u64(0x168,0x1F0);u64(0x178,0x290);u64(0x190,0x2F4);u64(0x198,0x2A9);
 b[0x150+88]=2;b[0x150+89]=1;b[0x150+90]=4;u32(0x150+96,64);
 // CN2 ('v', u16, dedicated DT2 @0x31C)
 str(0x1F0,'##CN',4);u64(0x1F8,160);u64(0x208,0);u64(0x218,0x2C2);u64(0x230,0x31C);u64(0x238,0x2DB);
 b[0x1F0+88]=0;b[0x1F0+89]=0;b[0x1F0+90]=0;u32(0x1F0+96,16);
 // TX blocks
 const tx=(o,s)=>{str(o,'##TX',4);u64(o+8,24+s.length);u64(o+16,0);str(o+24,s,s.length);};
 tx(0x290,'t');tx(0x2A9,'s');tx(0x2C2,'v');tx(0x2DB,'u');
 // DT1: 2 x f64 [1.5, 2.5]
 str(0x2F4,'##DT',4);u64(0x2FC,40);f64(0x30C,1.5);f64(0x314,2.5);
 // DT2: 2 x u16 [7, 9] (data at 0x31C+24=0x334)
 str(0x31C,'##DT',4);u64(0x324,28);u16(0x334,7);u16(0x336,9);
 const r=parseMdf4(b);
 assert.equal(r.dataGroups.length,1);
 const g=r.dataGroups[0];
 assert.equal(g.cycles,2);
 assert.equal(g.timeChannelName,'t');
 assert.deepEqual(g.time,[1.5,2.5]);
 const byName=Object.fromEntries(g.channels.map(c=>[c.name,c]));
 assert.deepEqual(byName.t.samples,[1.5,2.5]);
 assert.equal(byName.t.unit,'s');
 assert.deepEqual(byName.v.samples,[7,9]);
 assert.equal(byName.v.unit,'u');
 assert.equal(r.channelCount,2);
});