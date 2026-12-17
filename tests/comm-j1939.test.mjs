/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Tests for the virtual J1939 surface (lab/comm-j1939.mjs).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodeJ1939Id,formatJ1939Id,createJ1939Fabric,J1939_COMMON_PGNs,J1939_TP_CONTROL,J1939_LIMITS} from '../lab/comm-j1939.mjs';

test('j1939: 29-bit identifier decomposition and PGN derivation',()=>{
 // EEC1-style PDU1 identifier: priority 6, PF 0xF0, PS 0x04, SA 0.
 const eec1=decodeJ1939Id(0x18F00400);
 assert.equal(eec1.priority,6);
 assert.equal(eec1.pf,0xf0);
 assert.equal(eec1.ps,0x04);
 assert.equal(eec1.sa,0x00);
 assert.equal(eec1.pdu2,false);
 assert.equal(eec1.pgn,61444);
 assert.equal(eec1.pgn,J1939_COMMON_PGNs.EEC1);
 // Address-claimed-style PDU2 identifier: PF 0xEA < 240, PS is the destination.
 const claim=decodeJ1939Id(formatJ1939Id({priority:6,pf:0xea,ps:0x00,sa:0x20}));
 assert.equal(claim.pdu2,true);
 assert.equal(claim.pgn,59904);
 assert.equal(claim.pgn,J1939_COMMON_PGNs.ADDRESS_CLAIMED);
 assert.equal(claim.sa,0x20);
 // Round-trip.
 const id=formatJ1939Id({priority:7,dataPage:1,pf:0xec,ps:0xff,sa:0x10});
 assert.equal(decodeJ1939Id(id).dataPage,1);
 assert.equal(decodeJ1939Id(id).pf,0xec);
 // Refusals.
 assert.throws(()=>decodeJ1939Id(0x20000000),/29-bit/);
 assert.throws(()=>decodeJ1939Id(-1),/29-bit/);
 assert.throws(()=>formatJ1939Id({priority:8,pf:0,ps:0,sa:0}),/priority/);
 assert.throws(()=>formatJ1939Id({priority:0,extendedField:1,pf:0,ps:0,sa:0}),/Extended field/);
 assert.throws(()=>formatJ1939Id({priority:0,pf:0x100,ps:0,sa:0}),/protocol format/);
});

test('j1939: address claims are bounded and single-use',()=>{
 const fabric=createJ1939Fabric({nodes:[0x10,0x20]});
 const frame=fabric.claimAddress({sourceAddress:0x10});
 assert.equal(frame.pgn,59904);
 assert.equal(frame.pf,0xea);
 assert.equal(frame.sa,0x10);
 assert.equal(frame.bytes.length,8);
 assert.equal(fabric.isClaimed(0x10),true);
 assert.throws(()=>fabric.claimAddress({sourceAddress:0x10}),/already claimed/);
 assert.throws(()=>fabric.claimAddress({sourceAddress:0x99}),/not a declared node/);
 assert.throws(()=>createJ1939Fabric({nodes:[]}),/node address population/);
 assert.throws(()=>createJ1939Fabric({nodes:[0x10,0x10]}),/Duplicate/);
 assert.throws(()=>createJ1939Fabric({nodes:[0xff]}),/node address population/);
});

test('j1939: unicast connection-mode transfer runs RTS/CTS/TP.DT/EOMA',()=>{
 const fabric=createJ1939Fabric({nodes:[0x10,0x20]});
 fabric.claimAddress({sourceAddress:0x10});
 fabric.claimAddress({sourceAddress:0x20});
 const data=Array.from({length:20},(_,i)=>i+1);
 const transfer=fabric.transfer({sourceAddress:0x10,destinationAddress:0x20,pgn:0xf004,dataBytes:data});
 assert.equal(transfer.schema,'zarc-studio.virtual-j1939-transfer/1');
 assert.equal(transfer.mode,'unicast');
 assert.equal(transfer.packetCount,3); // ceil(20/7)
 assert.equal(transfer.frames.length,6); // RTS + CTS + 3 DT + EOMA
 const [rts,cts,...rest]=transfer.frames;
 assert.equal(rts.kind,'tp-cm-rts');
 assert.equal(rts.bytes[0],J1939_TP_CONTROL.RTS);
 assert.equal(rts.bytes[1],3);
 assert.equal(rts.pgn,60416);
 assert.equal(cts.kind,'tp-cm-cts');
 assert.equal(cts.bytes[0],J1939_TP_CONTROL.CTS);
 assert.equal(cts.bytes[1],1);
 const dts=rest.slice(0,3);
 assert.ok(dts.every(f=>f.kind==='tp-dt'&&f.pgn===60160));
 assert.deepEqual(dts.map(f=>f.bytes[0]),[1,2,3]);
 // DT payloads reconstruct the original data (zero-padded last packet).
 const reconstructed=dts.flatMap(f=>f.bytes.slice(1));
 assert.deepEqual(reconstructed.slice(0,20),data);
 const eoma=rest[3];
 assert.equal(eoma.kind,'tp-cm-eoma');
 assert.equal(eoma.bytes[0],J1939_TP_CONTROL.END_OF_MESSAGE_ACK);
 // The maximum bounded envelope transfers exactly.
 const max=fabric.transfer({sourceAddress:0x10,destinationAddress:0x20,pgn:0xf004,dataBytes:new Array(1785).fill(7)});
 assert.equal(max.packetCount,255);
 assert.equal(max.frames.length,258); // RTS + CTS + 255 DT + EOMA
});

test('j1939: broadcast announcement transfers without flow control',()=>{
 const fabric=createJ1939Fabric({nodes:[0x10,0x20]});
 fabric.claimAddress({sourceAddress:0x10});
 const transfer=fabric.transfer({sourceAddress:0x10,destinationAddress:0xff,pgn:0xf004,dataBytes:[1,2,3],mode:'broadcast'});
 assert.equal(transfer.mode,'broadcast');
 assert.equal(transfer.frames.length,2); // announcement + one DT packet
 assert.equal(transfer.frames[0].kind,'tp-cm-announcement');
 assert.equal(transfer.frames[0].bytes[0],J1939_TP_CONTROL.BAM_ANNOUNCEMENT);
 assert.equal(transfer.frames[0].ps,0xff);
 assert.equal(transfer.frames[1].kind,'tp-dt');
 assert.ok(!transfer.frames.some(f=>f.kind==='tp-cm-cts'||f.kind==='tp-cm-eoma'));
});

test('j1939: unclaimed endpoints, mode mismatches and oversize data are refused',()=>{
 const fabric=createJ1939Fabric({nodes:[0x10,0x20]});
 fabric.claimAddress({sourceAddress:0x10});
 assert.throws(()=>fabric.transfer({sourceAddress:0x20,destinationAddress:0x10,pgn:0xf004,dataBytes:[1]}),/has not claimed/);
 assert.throws(()=>fabric.transfer({sourceAddress:0x10,destinationAddress:0x30,pgn:0xf004,dataBytes:[1]}),/has not claimed/);
 assert.throws(()=>fabric.transfer({sourceAddress:0x10,destinationAddress:0xff,pgn:0xf004,dataBytes:[1]}),/broadcast mode/);
 assert.throws(()=>fabric.transfer({sourceAddress:0x10,destinationAddress:0x20,pgn:0xf004,dataBytes:[1],mode:'broadcast'}),/broadcast/);
 assert.throws(()=>fabric.transfer({sourceAddress:0x10,destinationAddress:0x20,pgn:0xf004,dataBytes:new Array(1786).fill(1)}),/1785/);
 assert.throws(()=>fabric.transfer({sourceAddress:0x10,destinationAddress:0x20,pgn:0xf004,dataBytes:[]}),/1785/);
 assert.throws(()=>fabric.transfer({sourceAddress:0x10,destinationAddress:0x20,pgn:-1,dataBytes:[1]}),/parameter group/);
 assert.equal(fabric.summary().frameCount,1); // only the claim was recorded
 assert.equal(J1939_LIMITS.maxTransferBytes,1785);
});