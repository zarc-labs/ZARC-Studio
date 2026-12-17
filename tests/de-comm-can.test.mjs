/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W5 closure: virtual CAN / CAN FD bus simulator coverage for lab/comm-can.mjs.
   Regression focus: the createCanBus node-population check (nodes.every(txt)
   passed the array index as the second argument, so any non-string node slipped
   through) and the transmit payload validation (the payload validity boolean
   shadowed the byte array, so declared-DLC comparisons read undefined.length
   and every classical/CAN FD transmit was refused). Everything here is an
   in-process simulation: no sockets, no physical bus, no ISO 11898 claim. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCanBus,simulateCanTraffic,packDbcMessage,CAN_ERROR_MODEL} from '../lab/comm-can.mjs';

const DBC_FIXTURE=[
 'VERSION "synthetic-1"',
 'NS_ :',
 'BS_:',
 'BU_: SyntheticSender SyntheticReceiver',
 'BO_ 100 ExampleFrame: 8 SyntheticSender',
 ' SG_ ExampleValue : 0|16@1+ (0.25,0) [0|100] "unit" SyntheticReceiver',
 ' SG_ ExampleSigned : 16|8@1- (1,-2) [-130|125] "unit" SyntheticReceiver',
].join('\n')+'\n';

test('createCanBus refuses non-string and duplicate nodes (regression for the nodes.every(txt) index bug)',()=>{
  assert.throws(()=>createCanBus({channel:'can0',nodes:[0,'B']}),/Invalid node population/);
  assert.throws(()=>createCanBus({channel:'can0',nodes:['A','A']}),/Invalid node population/);
  assert.throws(()=>createCanBus({channel:'can0',nodes:[]}),/Invalid node population/);
  assert.throws(()=>createCanBus({channel:'can0',protocol:'can-fd',dataRateBps:null,nodes:['A']}),/data-phase rate/);
  const bus=createCanBus({channel:'can0',nodes:['A','B']});
  assert.deepEqual(bus.nodes,['A','B']);
});

test('classical CAN transmit produces a bounded frozen frame with declaration-order serialization',()=>{
  const bus=createCanBus({channel:'can0',arbitrationRateBps:500_000,nodes:['A','B','C']});
  const high=bus.transmit({nodeId:'A',messageId:0x321,bytes:[1,2,3],atNs:0});
  const low=bus.transmit({nodeId:'B',messageId:0x100,bytes:[4],atNs:0});
  assert.equal(high.schema,'zarc-studio.virtual-can-frame/1');
  assert.equal(high.dlcBytes,3);
  assert.deepEqual(high.payload,[1,2,3]);
  assert.deepEqual(high.receivers,['B','C']);
  assert.ok(high.durationNs>0);
  // Serialization is declaration-order: the first-declared frame occupies the
  // bus and the later one is deferred by exactly its duration (recorded).
  assert.equal(low.startNs,high.endNs);
  assert.equal(low.deferredNs,high.durationNs);
  assert.ok(high.deferredNs===0);
  assert.equal(high.startNs,high.endNs-high.durationNs);
  assert.equal(bus.frames().length,2);
  const summary=bus.summary();
  assert.equal(summary.frameCount,2);
  assert.deepEqual(summary.busOffNodes,[]);
  assert.ok(summary.lastFreeNs>0);
});

test('classical CAN payload limits and CAN FD rules are enforced',()=>{
  const bus=createCanBus({channel:'can0',nodes:['A']});
  assert.throws(()=>bus.transmit({nodeId:'A',messageId:0x100,bytes:new Array(9).fill(0)}),/Classical CAN payload limit/);
  assert.throws(()=>bus.transmit({nodeId:'A',messageId:0x100,bytes:[1],dlcBytes:2}),/Classical CAN payload limit/);
  assert.throws(()=>bus.transmit({nodeId:'X',messageId:0x100,bytes:[1]}),/Unknown transmitting node/);
  assert.throws(()=>bus.transmit({nodeId:'A',messageId:0x800,bytes:[1]}),/Identifier outside the declared width/);
  const fd=createCanBus({channel:'can0',protocol:'can-fd',arbitrationRateBps:500_000,dataRateBps:2_000_000,nodes:['A','B']});
  const frame=fd.transmit({nodeId:'A',messageId:0x123,bytes:new Array(64).fill(7),atNs:0});
  assert.equal(frame.dlcBytes,64);
  assert.equal(frame.payload.length,64);
  assert.equal(frame.brs,false);
  assert.throws(()=>fd.transmit({nodeId:'A',messageId:0x123,bytes:new Array(65).fill(7)}),/CAN FD payload limit/);
  assert.throws(()=>fd.transmit({nodeId:'A',messageId:0x123,bytes:[1,2],fdDlcBytes:8}),/CAN FD payload length mismatch/);
  // Extended identifiers are admitted on a 29-bit bus.
  const ext=createCanBus({channel:'can0',idBits:29,nodes:['A']});
  assert.equal(ext.transmit({nodeId:'A',messageId:0x1fffffff,bytes:[0]}).identifier,0x1fffffff);
});

test('error injection, bus-off and recovery follow the documented counter approximation',()=>{
  const bus=createCanBus({channel:'can0',arbitrationRateBps:500_000,nodes:['A','B']});
  const event=bus.injectError({nodeId:'A',atNs:0});
  assert.equal(event.tec,CAN_ERROR_MODEL.transmitterErrorIncrement);
  assert.equal(bus.busState('B').rec,CAN_ERROR_MODEL.receiverErrorIncrement);
  assert.equal(event.busOff,false);
  // 32 injections x 8 = 256 reaches the bus-off threshold; the 33rd is refused.
  let last=null;
  for(let i=0;i<31;i++)last=bus.injectError({nodeId:'A',atNs:0});
  assert.equal(last.tec,256);
  assert.equal(last.busOff,true);
  assert.equal(bus.busState('A').state,'bus-off');
  assert.throws(()=>bus.transmit({nodeId:'A',messageId:0x100,bytes:[1]}),/bus-off/);
  assert.throws(()=>bus.injectError({nodeId:'A',atNs:0}),/already bus-off/);
  assert.deepEqual(bus.summary().busOffNodes,['A']);
  const recovery=bus.recoverFromBusOff({nodeId:'A',atNs:bus.busState('A').busOffAtNs});
  assert.equal(recovery.schema,'zarc-studio.virtual-can-recovery/1');
  assert.equal(recovery.recessiveOccurrences,CAN_ERROR_MODEL.recoveryRecessiveOccurrences);
  const state=bus.busState('A');
  assert.equal(state.state,'error-active');
  assert.equal(state.tec,0);
  assert.equal(state.recoveredAtNs,state.busOffAtNs);
  // A successful transmission decrements the counters of error-free participants.
  bus.injectError({nodeId:'B',atNs:0});
  bus.transmit({nodeId:'A',messageId:0x100,bytes:[1],atNs:0});
  assert.equal(bus.busState('A').tec,0);
});

test('simulateCanTraffic replays a planned list deterministically with definitions',()=>{
  const plan=[
    {nodeId:'A',messageId:'0x100',atNs:0},
    {nodeId:'B',messageId:'0x200',atNs:1_000},
    {nodeId:'A',messageId:'0x100',atNs:2_000},
  ];
  const definitions=[{messageId:'0x100',dlcBytes:4},{messageId:'0x200',dlcBytes:2,payload:[9,8]}];
  const run=simulateCanTraffic({bus:createCanBus({channel:'can0',nodes:['A','B']}),plan,definitions});
  const again=simulateCanTraffic({bus:createCanBus({channel:'can0',nodes:['A','B']}),plan,definitions});
  assert.equal(run.schema,'zarc-studio.virtual-can-traffic/1');
  assert.equal(run.frames.length,3);
  assert.equal(run.droppedForBusOff,0);
  assert.deepEqual(JSON.parse(JSON.stringify(run.frames)),JSON.parse(JSON.stringify(again.frames)));
  assert.deepEqual(run.frames[0].payload,[0,0,0,0]);
  assert.deepEqual(run.frames[1].payload,[9,8]);
  assert.throws(()=>simulateCanTraffic({bus:null,plan}),/Invalid CAN bus/);
  assert.throws(()=>simulateCanTraffic({bus:createCanBus({channel:'can0',nodes:['A']}),plan:[],definitions:[{messageId:'0x1',dlcBytes:1},{messageId:'0x1',dlcBytes:2}]}),/Duplicate message definition/);
});

test('packDbcMessage packs admitted little-endian signals and refuses bad inputs',()=>{
  const packed=packDbcMessage(DBC_FIXTURE,100,{ExampleValue:50,ExampleSigned:-2});
  assert.equal(packed.schema,'zarc-studio.dbc-packed-message/1');
  assert.equal(packed.dlc,8);
  // ExampleValue raw = (50-0)/0.25 = 200 -> little-endian bytes 0..1.
  assert.equal(packed.bytes[0],200);
  assert.equal(packed.bytes[1],0);
  // ExampleSigned raw = (-2 - -2)/1 = 0 -> byte 2.
  assert.equal(packed.bytes[2],0);
  assert.throws(()=>packDbcMessage(DBC_FIXTURE,100,{ExampleValue:50}),/exactly once/);
  assert.throws(()=>packDbcMessage(DBC_FIXTURE,100,{ExampleValue:50,ExampleSigned:-2,Nope:1}),/exactly once/);
  // raw = 100000/0.25 = 400000 exceeds the 16-bit width (2^16).
  assert.throws(()=>packDbcMessage(DBC_FIXTURE,100,{ExampleValue:100000,ExampleSigned:0}),/outside the signal width/);
  assert.throws(()=>packDbcMessage(DBC_FIXTURE,101,{ExampleValue:1}),/Unknown DBC message identifier/);
});