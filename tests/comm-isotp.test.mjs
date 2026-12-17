/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Tests for the virtual ISO 15765-2 (ISO-TP) surface (lab/comm-isotp.mjs).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {segmentIsoTpMessage,decodeIsoTpFrame,encodeIsoTpFrame,createIsoTpReceiver,transferIsoTpMessage,
 ISO_TP_FRAME_TYPES,ISO_TP_FLOW_STATUS,ISO_TP_LIMITS} from '../lab/comm-isotp.mjs';

const payload=n=>Array.from({length:n},(_,i)=>(i%251)+1);

test('isotp: single-frame segmentation for payloads up to 7 bytes',()=>{
 const bytes=payload(7);
 const seg=segmentIsoTpMessage({bytes});
 assert.equal(seg.frameCount,1);
 assert.equal(seg.frames[0].type,'single');
 assert.equal(seg.frames[0].bytes[0],7);
 assert.deepEqual(seg.frames[0].bytes.slice(1,8),bytes);
 const decoded=decodeIsoTpFrame(seg.frames[0].bytes);
 assert.equal(decoded.type,ISO_TP_FRAME_TYPES.SINGLE);
 assert.equal(decoded.lengthBytes,7);
 assert.deepEqual(decoded.data,bytes);
});

test('isotp: segmented transfer uses first/consecutive frames with wrapping sequence',()=>{
 const bytes=payload(20); // 6 + 7 + 7 = 20
 const seg=segmentIsoTpMessage({bytes,stMinMs:5});
 assert.equal(seg.frameCount,3);
 const [ff,cf1,cf2]=seg.frames;
 assert.equal(ff.type,'first');
 assert.equal(ff.bytes[0],0x10|((20>>8)&0x0f));
 assert.equal(ff.bytes[1],20);
 assert.deepEqual(ff.bytes.slice(2,8),bytes.slice(0,6));
 assert.equal(cf1.type,'consecutive');
 assert.equal(cf1.bytes[0],0x20|1);
 assert.deepEqual(cf1.bytes.slice(1,8),bytes.slice(6,13));
 assert.equal(cf2.bytes[0],0x20|2);
 // STmin separation accumulates deterministically on the logical clock.
 assert.equal(ff.atMs,0);
 assert.equal(cf1.atMs,5);
 assert.equal(cf2.atMs,10);
 // Sequence wrapping past 15 stays bounded.
 const long=payload(6+16*7);
 const longSeg=segmentIsoTpMessage({bytes:long});
 const seqs=longSeg.frames.filter(f=>f.type==='consecutive').map(f=>f.bytes[0]&0x0f);
 assert.ok(seqs.includes(0)); // wrapped at least once
});

test('isotp: over-long messages and bad payloads are refused',()=>{
 assert.throws(()=>segmentIsoTpMessage({bytes:payload(4096)}),/1\.\.4095/);
 assert.throws(()=>segmentIsoTpMessage({bytes:[]}),/1\.\.4095/);
 assert.throws(()=>segmentIsoTpMessage({bytes:[1,2,300]}),/Invalid frame data|message length/);
 assert.throws(()=>segmentIsoTpMessage({bytes:payload(10),stMinMs:126}),/STmin/);
 assert.throws(()=>decodeIsoTpFrame([0x50,0,0,0,0,0,0,0]),/Unsupported ISO-TP frame type/);
 assert.throws(()=>decodeIsoTpFrame([0,1,2]),/Invalid CAN payload/);
});

test('isotp: receiver reassembles with flow control and strict sequence checking',()=>{
 const receiver=createIsoTpReceiver({blockSize:2,stMinMs:3});
 const bytes=payload(20);
 const seg=segmentIsoTpMessage({bytes});
 const first=receiver.feed({bytes:seg.frames[0].bytes});
 assert.equal(first.status,'FLOW_CONTROL');
 assert.equal(first.frame[0],0x30|ISO_TP_FLOW_STATUS.CTS);
 assert.equal(first.frame[1],2); // declared block size
 assert.equal(first.frame[2],3); // declared STmin
 const cf1=receiver.feed({bytes:seg.frames[1].bytes});
 assert.equal(cf1.status,'IN_PROGRESS'); // first consecutive of a block of 2
 assert.equal(cf1.remainingBytes,7);
 const cf2=receiver.feed({bytes:seg.frames[2].bytes});
 assert.equal(cf2.status,'COMPLETE');
 assert.deepEqual(cf2.bytes,bytes);
 assert.equal(receiver.busy(),false);
 // Fail-closed: sequence errors, orphan consecutive frames and sender-side
 // flow control are all refused with a stated reason.
 const r2=createIsoTpReceiver();
 r2.feed({bytes:seg.frames[0].bytes});
 assert.throws(()=>r2.feed({bytes:seg.frames[2].bytes}),/sequence error/);
 const r3=createIsoTpReceiver();
 assert.throws(()=>r3.feed({bytes:seg.frames[1].bytes}),/without a first frame/);
 assert.throws(()=>r3.feed({bytes:[0x30,0,0,0,0,0,0,0]}),/sender-side/);
 const single=encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.SINGLE,data:payload(3)});
 assert.equal(receiver.feed({bytes:single}).status,'COMPLETE');
});

test('isotp: handshake driver honours block sizes and bounded WAIT budgets',()=>{
 const bytes=payload(20);
 const plain=transferIsoTpMessage({bytes,receiverBlockSize:0,receiverStMinMs:1});
 assert.equal(plain.status,'COMPLETE');
 assert.equal(plain.frames.length,3);
 assert.equal(plain.flowControl.length,1);
 assert.equal(plain.flowControl[0].bytes[0],0x30|ISO_TP_FLOW_STATUS.CTS);
 const blocked=transferIsoTpMessage({bytes:payload(34),receiverBlockSize:2});
 assert.equal(blocked.status,'COMPLETE');
 assert.equal(blocked.frames.length,5); // FF + four consecutive frames
 assert.equal(blocked.flowControl.length,2); // CTS after FF and after the first full block
 const waiting=transferIsoTpMessage({bytes,receiverBlockSize:0,initialWaitCount:1});
 assert.equal(waiting.status,'COMPLETE');
 assert.equal(waiting.flowControl[0].bytes[0],0x30|ISO_TP_FLOW_STATUS.WAIT);
 assert.equal(waiting.flowControl[1].bytes[0],0x30|ISO_TP_FLOW_STATUS.CTS);
 // A receiver that never clears the WAIT budget aborts the transfer.
 const aborted=transferIsoTpMessage({bytes,receiverBlockSize:0,initialWaitCount:5,maxFlowRetries:3});
 assert.equal(aborted.status,'ABORTED');
 assert.equal(aborted.abortReason,'FLOW_CONTROL_TIMEOUT');
 // Budget refusals.
 assert.throws(()=>transferIsoTpMessage({bytes,initialWaitCount:17}),/WAIT count/);
 assert.throws(()=>transferIsoTpMessage({bytes,maxFlowRetries:4}),/retry budget/);
 assert.throws(()=>transferIsoTpMessage({bytes,receiverStMinMs:200}),/STmin/);
 // Single-frame transfers bypass flow control entirely.
 const single=transferIsoTpMessage({bytes:payload(5)});
 assert.equal(single.status,'COMPLETE');
 assert.equal(single.flowControl.length,0);
 assert.equal(single.frames[0].kind,'single');
 assert.ok(ISO_TP_LIMITS.maxMessageBytes===4095);
});