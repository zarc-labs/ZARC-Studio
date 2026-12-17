/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual ISO 15765-2 (ISO-TP) segmentation, reassembly and flow control over
// the classical 8-byte CAN payload. In-process only: no sockets, no physical
// bus, no timers — every separation is a declared integer millisecond value on
// the logical clock. Documented subset: classical CAN DLC 8 only (CAN FD
// extended single/first frames are not modelled), STmin restricted to the
// 0..127 ms encoding (the 100..900 ms extended encoding is not modelled).
// No ISO 15765-2 conformance claim.
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const copy=x=>JSON.parse(JSON.stringify(x));

export const ISO_TP_FRAME_TYPES=Object.freeze({SINGLE:0,FIRST:1,CONSECUTIVE:2,FLOW_CONTROL:3});
export const ISO_TP_FLOW_STATUS=Object.freeze({CTS:0,WAIT:1,OVERFLOW:2});
export const ISO_TP_LIMITS=Object.freeze({maxMessageBytes:4095,classicalDlc:8,singleFrameMaxBytes:7,
 firstFrameDataBytes:6,consecutiveDataBytes:7,blockSizeMax:255,stMinMsMax:125,maxFlowRetries:3,paddingByte:0xCC});
const FRAME_TYPES=Object.values(ISO_TP_FRAME_TYPES);
const bytesOk=b=>Array.isArray(b)&&b.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=255);

function padded(bytes,dlc){
 const out=bytes.slice(0,dlc);
 while(out.length<dlc)out.push(ISO_TP_LIMITS.paddingByte);
 return out;
}

// Encode one ISO-TP frame into a fixed DLC-byte CAN payload.
export function encodeIsoTpFrame({type,lengthBytes=null,sequence=null,flowStatus=null,blockSize=0,stMinMs=0,data=[],dlc=ISO_TP_LIMITS.classicalDlc}){
 check(FRAME_TYPES.includes(type),'Unsupported ISO-TP frame type');
 check(Number.isSafeInteger(dlc)&&dlc===ISO_TP_LIMITS.classicalDlc,'Only the classical 8-byte DLC is admitted');
 check(bytesOk(data),'Invalid frame data bytes');
 if(type===ISO_TP_FRAME_TYPES.SINGLE){
  check(lengthBytes===null&&sequence===null&&flowStatus===null,'Single frame carries no extra PCI fields');
  check(data.length<=ISO_TP_LIMITS.singleFrameMaxBytes,'Single frame payload limit');
  return Object.freeze([data.length,...padded(data,dlc-1)]);
 }
 if(type===ISO_TP_FRAME_TYPES.FIRST){
  check(Number.isSafeInteger(lengthBytes)&&lengthBytes>=ISO_TP_LIMITS.firstFrameDataBytes+1&&lengthBytes<=ISO_TP_LIMITS.maxMessageBytes,'Invalid total message length');
  check(data.length<=dlc-2,'First frame data limit');
  return Object.freeze([0x10|((lengthBytes>>8)&0x0f),lengthBytes&0xff,...padded(data,dlc-2)]);
 }
 if(type===ISO_TP_FRAME_TYPES.CONSECUTIVE){
  check(Number.isSafeInteger(sequence)&&sequence>=0&&sequence<=15,'Invalid consecutive sequence number');
  check(data.length<=ISO_TP_LIMITS.consecutiveDataBytes,'Consecutive frame data limit');
  return Object.freeze([0x20|(sequence&0x0f),...padded(data,dlc-1)]);
 }
 check(Number.isSafeInteger(flowStatus)&&Object.values(ISO_TP_FLOW_STATUS).includes(flowStatus),'Invalid flow status');
 check(Number.isSafeInteger(blockSize)&&blockSize>=0&&blockSize<=ISO_TP_LIMITS.blockSizeMax,'Invalid block size');
 check(Number.isSafeInteger(stMinMs)&&stMinMs>=0&&stMinMs<=ISO_TP_LIMITS.stMinMsMax,'STmin outside the admitted 0..127 ms encoding');
 return Object.freeze([0x30|flowStatus,blockSize,stMinMs,...padded([],dlc-3)]);
}

// Decode one CAN payload into an ISO-TP frame descriptor. Fail-closed on any
// unknown PCI type or malformed length.
export function decodeIsoTpFrame(bytes){
 check(bytesOk(bytes)&&bytes.length===ISO_TP_LIMITS.classicalDlc,'Invalid CAN payload');
 const type=bytes[0]>>4;
 check(FRAME_TYPES.includes(type),'Unsupported ISO-TP frame type');
 if(type===ISO_TP_FRAME_TYPES.SINGLE){
  const length=bytes[0]&0x0f;
  check(length<=ISO_TP_LIMITS.singleFrameMaxBytes,'Single frame length outside the classical limit');
  return Object.freeze({type,lengthBytes:length,data:copy(bytes.slice(1,1+length))});
 }
 if(type===ISO_TP_FRAME_TYPES.FIRST){
  const lengthBytes=((bytes[0]&0x0f)<<8)|bytes[1];
  check(lengthBytes>ISO_TP_LIMITS.firstFrameDataBytes&&lengthBytes<=ISO_TP_LIMITS.maxMessageBytes,'Invalid total message length');
  return Object.freeze({type,lengthBytes,data:copy(bytes.slice(2))});
 }
 if(type===ISO_TP_FRAME_TYPES.CONSECUTIVE){
  return Object.freeze({type,sequence:bytes[0]&0x0f,data:copy(bytes.slice(1))});
 }
 return Object.freeze({type,flowStatus:bytes[0]&0x0f,blockSize:bytes[1],stMinMs:bytes[2]});
}

// Pure segmentation of one ISO message into the declared frame sequence. The
// returned atMs values accumulate the declared STmin separation between
// consecutive frames on the logical clock (documented approximation).
export function segmentIsoTpMessage({bytes,dlc=ISO_TP_LIMITS.classicalDlc,stMinMs=0}){
 check(bytesOk(bytes)&&bytes.length>=1&&bytes.length<=ISO_TP_LIMITS.maxMessageBytes,'ISO-TP message length outside 1..4095 bytes');
 check(Number.isSafeInteger(dlc)&&dlc===ISO_TP_LIMITS.classicalDlc,'Only the classical 8-byte DLC is admitted');
 check(Number.isSafeInteger(stMinMs)&&stMinMs>=0&&stMinMs<=ISO_TP_LIMITS.stMinMsMax,'STmin outside the admitted 0..127 ms encoding');
 const frames=[];
 let atMs=0;
 if(bytes.length<=ISO_TP_LIMITS.singleFrameMaxBytes){
  frames.push({type:'single',bytes:copy(encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.SINGLE,data:bytes,dlc})),atMs});
  return Object.freeze({schema:'zarc-studio.virtual-isotp-segmentation/1',interpretation:'simulated ISO-TP segmentation',
   frameCount:1,totalBytes:bytes.length,frames:copy(frames)});
 }
 const firstData=bytes.slice(0,dlc-2);
 frames.push({type:'first',bytes:copy(encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.FIRST,lengthBytes:bytes.length,data:firstData,dlc})),atMs});
 atMs+=stMinMs;
 let cursor=firstData.length,sequence=1;
 while(cursor<bytes.length){
  const chunk=bytes.slice(cursor,cursor+ISO_TP_LIMITS.consecutiveDataBytes);
  frames.push({type:'consecutive',sequence,bytes:copy(encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.CONSECUTIVE,sequence:sequence&0x0f,data:chunk,dlc})),atMs});
  atMs+=stMinMs;
  cursor+=chunk.length;
  sequence=(sequence+1)&0x0f;
 }
 return Object.freeze({schema:'zarc-studio.virtual-isotp-segmentation/1',interpretation:'simulated ISO-TP segmentation',
  frameCount:frames.length,totalBytes:bytes.length,frames:copy(frames)});
}

// Bounded virtual ISO-TP receiver. Feed frames in arrival order; the receiver
// emits flow control after the first frame and reassembles consecutive frames
// with strict sequence checking. Errors are refused with a stated reason.
export function createIsoTpReceiver({blockSize=0,stMinMs=0}={}){
 check(Number.isSafeInteger(blockSize)&&blockSize>=0&&blockSize<=ISO_TP_LIMITS.blockSizeMax,'Invalid block size');
 check(Number.isSafeInteger(stMinMs)&&stMinMs>=0&&stMinMs<=ISO_TP_LIMITS.stMinMsMax,'STmin outside the admitted 0..127 ms encoding');
 let assembly=null;
 function feed(frame){
  check(frame&&Array.isArray(frame.bytes)&&frame.bytes.length===ISO_TP_LIMITS.classicalDlc,'Invalid received frame');
  const decoded=decodeIsoTpFrame(frame.bytes);
  if(decoded.type===ISO_TP_FRAME_TYPES.FLOW_CONTROL)throw new TypeError('Flow control is a sender-side frame; refusing receiver feed');
  if(decoded.type===ISO_TP_FRAME_TYPES.SINGLE){
   check(assembly===null,'Receiver is busy reassembling a segmented message');
   return Object.freeze({schema:'zarc-studio.virtual-isotp-receive/1',interpretation:'simulated ISO-TP single-frame reception',
    status:'COMPLETE',bytes:copy(decoded.data)});
  }
  if(decoded.type===ISO_TP_FRAME_TYPES.FIRST){
   check(assembly===null,'Receiver is already reassembling a message');
   assembly={lengthBytes:decoded.lengthBytes,received:copy(decoded.data),expectedSequence:1,consecutiveCount:0};
   return Object.freeze({schema:'zarc-studio.virtual-isotp-receive/1',interpretation:'simulated ISO-TP flow control after the first frame',
    status:'FLOW_CONTROL',
    frame:copy(encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.FLOW_CONTROL,flowStatus:ISO_TP_FLOW_STATUS.CTS,blockSize,stMinMs}))});
  }
  // consecutive
  check(assembly!==null,'Consecutive frame without a first frame');
  if(decoded.sequence!==assembly.expectedSequence)throw new TypeError('ISO-TP sequence error: expected '+assembly.expectedSequence+', received '+decoded.sequence);
  assembly.received.push(...decoded.data);
  assembly.consecutiveCount+=1;
  assembly.expectedSequence=(assembly.expectedSequence+1)&0x0f;
  const remaining=assembly.lengthBytes-assembly.received.length;
  if(remaining===0){
   const bytes=copy(assembly.received);
   assembly=null;
   return Object.freeze({schema:'zarc-studio.virtual-isotp-receive/1',interpretation:'simulated ISO-TP reassembly',
    status:'COMPLETE',bytes});
  }
  const needFlowControl=blockSize>0&&assembly.consecutiveCount%blockSize===0;
  if(needFlowControl){
   return Object.freeze({schema:'zarc-studio.virtual-isotp-receive/1',interpretation:'simulated ISO-TP block flow control',
    status:'FLOW_CONTROL',
    frame:copy(encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.FLOW_CONTROL,flowStatus:ISO_TP_FLOW_STATUS.CTS,blockSize,stMinMs}))});
  }
  return Object.freeze({schema:'zarc-studio.virtual-isotp-receive/1',interpretation:'simulated ISO-TP consecutive reception',
   status:'IN_PROGRESS',remainingBytes:remaining});
 }
 return Object.freeze({feed,
  busy:()=>assembly!==null,
  reset:()=>{assembly=null;}});
}

// Full virtual handshake driver: first frame, receiver flow control (with an
// optional bounded WAIT prefix), block-wise consecutive frames honouring the
// receiver block size and STmin, and an explicit abort when the receiver
// never clears the WAIT budget. Deterministic; no timers.
export function transferIsoTpMessage({bytes,receiverBlockSize=0,receiverStMinMs=0,initialWaitCount=0,maxFlowRetries=ISO_TP_LIMITS.maxFlowRetries}={}){
 check(bytesOk(bytes)&&bytes.length>=1&&bytes.length<=ISO_TP_LIMITS.maxMessageBytes,'ISO-TP message length outside 1..4095 bytes');
 check(Number.isSafeInteger(receiverBlockSize)&&receiverBlockSize>=0&&receiverBlockSize<=ISO_TP_LIMITS.blockSizeMax,'Invalid receiver block size');
 check(Number.isSafeInteger(receiverStMinMs)&&receiverStMinMs>=0&&receiverStMinMs<=ISO_TP_LIMITS.stMinMsMax,'STmin outside the admitted 0..127 ms encoding');
 check(Number.isSafeInteger(initialWaitCount)&&initialWaitCount>=0&&initialWaitCount<=16,'Initial WAIT count outside the bounded budget');
 check(Number.isSafeInteger(maxFlowRetries)&&maxFlowRetries>=0&&maxFlowRetries<=ISO_TP_LIMITS.maxFlowRetries,'Flow retry budget outside the bounded limit');
 const frames=[],flowControl=[];
 let atMs=0;
 if(bytes.length<=ISO_TP_LIMITS.singleFrameMaxBytes){
  frames.push({kind:'single',bytes:copy(encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.SINGLE,data:bytes})),atMs});
  return Object.freeze({schema:'zarc-studio.virtual-isotp-transfer/1',interpretation:'simulated ISO-TP single-frame transfer',
   status:'COMPLETE',totalBytes:bytes.length,frames:copy(frames),flowControl:copy(flowControl),abortReason:null});
 }
 frames.push({kind:'first',bytes:copy(encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.FIRST,lengthBytes:bytes.length,data:bytes.slice(0,ISO_TP_LIMITS.firstFrameDataBytes)})),atMs});
 atMs+=receiverStMinMs;
 let waitsLeft=initialWaitCount,retries=0;
 // Returns 'cts' when the receiver grants transmission, 'wait' when it asks
 // the sender to hold, and 'abort' when the sender's bounded retry budget is
 // exhausted. WAIT frames consume the retry budget deterministically.
 const requestFlowControl=()=>{
  if(waitsLeft>0){
   waitsLeft-=1;retries+=1;
   if(retries>maxFlowRetries)return 'abort';
   const fc=encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.FLOW_CONTROL,flowStatus:ISO_TP_FLOW_STATUS.WAIT,blockSize:receiverBlockSize,stMinMs:receiverStMinMs});
   flowControl.push({kind:'wait',bytes:copy(fc),atMs});
   atMs+=receiverStMinMs;
   return 'wait';
  }
  const fc=encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.FLOW_CONTROL,flowStatus:ISO_TP_FLOW_STATUS.CTS,blockSize:receiverBlockSize,stMinMs:receiverStMinMs});
  flowControl.push({kind:'cts',bytes:copy(fc),atMs});
  atMs+=receiverStMinMs;
  return 'cts';
 };
 const abortRecord=()=>Object.freeze({schema:'zarc-studio.virtual-isotp-transfer/1',interpretation:'simulated ISO-TP flow-control abort',
  status:'ABORTED',totalBytes:bytes.length,frames:copy(frames),flowControl:copy(flowControl),abortReason:'FLOW_CONTROL_TIMEOUT'});
 let outcome=requestFlowControl();
 while(outcome==='wait')outcome=requestFlowControl();
 if(outcome==='abort')return abortRecord();
 let cursor=ISO_TP_LIMITS.firstFrameDataBytes,sequence=1,sentInBlock=0;
 while(cursor<bytes.length){
  const chunk=bytes.slice(cursor,cursor+ISO_TP_LIMITS.consecutiveDataBytes);
  frames.push({kind:'consecutive',sequence:sequence&0x0f,bytes:copy(encodeIsoTpFrame({type:ISO_TP_FRAME_TYPES.CONSECUTIVE,sequence:sequence&0x0f,data:chunk})),atMs});
  atMs+=receiverStMinMs;
  cursor+=chunk.length;
  sequence=(sequence+1)&0x0f;
  sentInBlock+=1;
  if(receiverBlockSize>0&&sentInBlock>=receiverBlockSize&&cursor<bytes.length){
   sentInBlock=0;
   outcome=requestFlowControl();
   while(outcome==='wait')outcome=requestFlowControl();
   if(outcome==='abort')return abortRecord();
  }
 }
 return Object.freeze({schema:'zarc-studio.virtual-isotp-transfer/1',interpretation:'simulated ISO-TP segmented transfer with bounded flow control',
  status:'COMPLETE',totalBytes:bytes.length,frames:copy(frames),flowControl:copy(flowControl),abortReason:null});
}