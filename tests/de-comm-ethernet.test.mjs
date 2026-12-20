/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W5 closure (mission §27, S27-05): bounded automotive-Ethernet completion —
   802.1Q VLAN tagging/filtering, priority QoS scheduling and TSN-style stream
   gating over the virtual switch. Deterministic in-process models only; no
   hardware or AVB/TSN certification claims. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  encodeVlanTag,decodeVlanTag,createVlanAwareSwitch,scheduleQos,QOS_SCHEDULERS,
  createTsnStreamGate,createVirtualSwitch,feasibilitySummary,PROTOCOL_FEASIBILITY,VLAN_LIMITS,
  createMacsecSecy,runMacsecKeyAgreement,modelTimeTransfer,MACSEC_LIMITS,
} from '../lab/comm-transports.mjs';
const require_feasibility=()=>({PROTOCOL_FEASIBILITY});

// S27-05 completion: the lab layer injects its AES-GCM transform and KDF; the
// test layer (may_import_node=true) supplies node:crypto here.
const aesGcmTransform={
 encrypt({key,iv,aad,plaintext}){
  const c=crypto.createCipheriv('aes-256-gcm',Buffer.from(key),Buffer.from(iv));
  c.setAAD(Buffer.from(aad));
  return {ciphertext:new Uint8Array(Buffer.concat([c.update(Buffer.from(plaintext)),c.final()])),
   tag:new Uint8Array(c.getAuthTag())};
 },
 decrypt({key,iv,aad,ciphertext,tag}){
  const d=crypto.createDecipheriv('aes-256-gcm',Buffer.from(key),Buffer.from(iv));
  d.setAAD(Buffer.from(aad));
  d.setAuthTag(Buffer.from(tag));
  return new Uint8Array(Buffer.concat([d.update(Buffer.from(ciphertext)),d.final()]));
 },
};
const kdfTransform={
 derive({cak,contextBytes}){
  return new Uint8Array(crypto.createHmac('sha256',Buffer.from(cak)).update(Buffer.from(contextBytes)).digest());
 },
};

const MAC_A='aa:bb:cc:dd:ee:01',MAC_B='aa:bb:cc:dd:ee:02',MAC_C='aa:bb:cc:dd:ee:03';
const payload=new Uint8Array([1,2,3,4]);

test('802.1Q tag round-trips PCP and VID',()=>{
  const tagged=encodeVlanTag({vid:100,priority:5,ethertype:0x0800,payload});
  assert.equal(tagged.length,6+payload.length);
  const decoded=decodeVlanTag(tagged);
  assert.equal(decoded.vid,100);
  assert.equal(decoded.priority,5);
  assert.equal(decoded.ethertype,0x0800);
  assert.deepEqual(decoded.payload,[1,2,3,4]);
  assert.throws(()=>encodeVlanTag({vid:0,priority:0,ethertype:0x0800,payload}),/Invalid VLAN id/);
  assert.throws(()=>encodeVlanTag({vid:4095,priority:0,ethertype:0x0800,payload}),/Invalid VLAN id/);
  assert.throws(()=>encodeVlanTag({vid:10,priority:8,ethertype:0x0800,payload}),/Invalid priority/);
  assert.throws(()=>decodeVlanTag(new Uint8Array(8)),/Missing 802.1Q TPID/);
});

test('VLAN switch delivers within a VLAN and refuses cross-VLAN forwarding',()=>{
  const sw=createVlanAwareSwitch({portCount:3,ports:[
    {vlans:[10],nativeVlan:10},{vlans:[10,20],nativeVlan:20},{vlans:[20],nativeVlan:20}]});
  sw.learnMac({mac:MAC_A,port:0,vlan:10});
  sw.learnMac({mac:MAC_B,port:1,vlan:10});
  sw.learnMac({mac:MAC_C,port:2,vlan:20});
  const within=sw.forward({srcMac:MAC_A,dstMac:MAC_B,payload});
  assert.equal(within.delivered,true);
  assert.equal(within.refusedCrossVlan,false);
  const cross=sw.forward({srcMac:MAC_A,dstMac:MAC_C,vid:10,payload});
  assert.equal(cross.refusedCrossVlan,true);
  assert.equal(cross.delivered,false);
  const unknown=sw.forward({srcMac:MAC_A,dstMac:'aa:bb:cc:dd:ee:ff',vid:10,payload});
  assert.equal(unknown.flooded,true);
  assert.throws(()=>sw.learnMac({mac:MAC_C,port:0,vlan:20}),/not a member/);
});

test('strict-priority QoS serves class 7 first and WDRR is deterministic',()=>{
  const flows=[
    {id:'best-effort',priority:0,bytes:1000},
    {id:'voice',priority:5,bytes:200},
    {id:'control',priority:7,bytes:150},
  ];
  const strict=scheduleQos({flows});
  assert.deepEqual(strict.order.map(f=>f.id),['control','voice','best-effort']);
  const weights=[10,10,10,10,20,20,30,30];
  const wdrr=scheduleQos({flows,mode:QOS_SCHEDULERS.WDRR,weights});
  const again=scheduleQos({flows,mode:QOS_SCHEDULERS.WDRR,weights});
  assert.deepEqual(wdrr.order,again.order);
  assert.equal(wdrr.order.length,3);
  assert.throws(()=>scheduleQos({flows,mode:QOS_SCHEDULERS.WDRR,weights:[1]}),/eight positive integer weights/);
  assert.throws(()=>scheduleQos({flows:[{id:'x',priority:9,bytes:1}]}),/Invalid flow priority/);
});

test('TSN stream gating replays gate lists deterministically and reports deferrals',()=>{
  const streams=[
    {id:'brake',queue:0,gates:[true,true,false,true],frameBytes:100,creditsPerCycle:200},
    {id:'camera',queue:1,gates:[false,true,true,true],frameBytes:500,creditsPerCycle:600},
  ];
  const gate=createTsnStreamGate({streams});
  const first=gate.replay({cycles:4});
  const second=gate.replay({cycles:4});
  assert.deepEqual(first.streams,second.streams);
  const brake=first.streams.find(s=>s.streamId==='brake');
  const camera=first.streams.find(s=>s.streamId==='camera');
  assert.equal(brake.released,3);
  assert.equal(brake.deferred,1);
  assert.deepEqual(brake.gateTrace,[true,true,false,true]);
  assert.equal(camera.released,3);
  assert.equal(camera.deferred,1);
  assert.equal(first.basis,'simulated');
  assert.throws(()=>createTsnStreamGate({streams:[...streams,
    {id:'dup-queue',queue:0,gates:[true],frameBytes:10,creditsPerCycle:20}]}),/share one queue/);
  assert.throws(()=>gate.replay({cycles:0}),/Invalid cycle count/);
});

test('feasibility registry reflects the bounded Ethernet and SD completion',()=>{
  const {PROTOCOL_FEASIBILITY}=require_feasibility();
  const ethernet=PROTOCOL_FEASIBILITY.find(p=>p.name==='Automotive Ethernet');
  assert.match(ethernet.notes,/VLAN/);
  const sd=PROTOCOL_FEASIBILITY.find(p=>p.name==='Service Discovery');
  assert.match(sd.notes,/DNS-SD/);
  const summary=feasibilitySummary();
  assert.ok(summary.partial.includes('Automotive Ethernet'));
});

// Ported from mission/residual-r2: pins the port-0 falsy fix — srcPort 0 is a
// real learned port, never collapsed to null by a ||-style falsy check.
test('the virtual learning switch forwards and floods deterministically incl. port 0',()=>{
  const sw=createVirtualSwitch({portCount:4});
  sw.learnMac({mac:MAC_A,port:0});
  sw.learnMac({mac:MAC_B,port:2});
  const known=sw.forward({srcMac:MAC_A,dstMac:MAC_B,payload});
  assert.equal(known.srcPort,0);
  assert.equal(known.dstPort,2);
  assert.equal(known.flooded,false);
  const unknown=sw.forward({srcMac:MAC_A,dstMac:MAC_C,payload});
  assert.equal(unknown.flooded,true);
});

// S27-05 completion: bounded MACsec SecY model (injected AES-GCM transform),
// MKA-style key agreement (injected KDF) and 802.1AS two-way transfer arithmetic.
test('MACsec key agreement is deterministic and refuses malformed declarations',()=>{
  const fixedCak=Uint8Array.from({length:32},(_,i)=>i+1);
  const peers=[
    {participantId:'ecu-b',nonce:Uint8Array.from({length:16},(_,i)=>0x10+i)},
    {participantId:'ecu-a',nonce:Uint8Array.from({length:16},(_,i)=>0x20+i)},
  ];
  const first=runMacsecKeyAgreement({cak:fixedCak,peers,transform:kdfTransform});
  const second=runMacsecKeyAgreement({cak:fixedCak,peers,transform:kdfTransform});
  assert.deepEqual(first.sak,second.sak,'same declarations must derive the same SAK');
  assert.equal(first.sak.length,32);
  assert.deepEqual(first.peers,['ecu-a','ecu-b'],'participants are sorted by id for determinism');
  // Peer declaration order must not change the result.
  const reordered=runMacsecKeyAgreement({cak:fixedCak,peers:[...peers].reverse(),transform:kdfTransform});
  assert.deepEqual(reordered.sak,first.sak);
  // A different CAK yields a different SAK.
  const otherCak=Uint8Array.from({length:32},(_,i)=>(i+100)&0xff);
  const diff=runMacsecKeyAgreement({cak:otherCak,peers,transform:kdfTransform});
  assert.notDeepEqual(diff.sak,first.sak);
  // A 16-byte CAK (AES-128) is admitted; a 17-byte one is not.
  assert.equal(runMacsecKeyAgreement({cak:new Uint8Array(16),peers,transform:kdfTransform}).sak.length,32);
  assert.throws(()=>runMacsecKeyAgreement({cak:new Uint8Array(17),peers,transform:kdfTransform}),/Invalid CAK length/);
  assert.throws(()=>runMacsecKeyAgreement({cak:fixedCak,peers:[peers[0],{...peers[1],participantId:'ecu-b'}],transform:kdfTransform}),/Duplicate participant id/);
  assert.throws(()=>runMacsecKeyAgreement({cak:fixedCak,peers:[peers[0]],transform:kdfTransform}),/2\.\.8 peers/);
  assert.throws(()=>runMacsecKeyAgreement({cak:fixedCak,peers:[{participantId:'a',nonce:new Uint8Array(4)},{...peers[1]}],transform:kdfTransform}),/Invalid peer nonce/);
  assert.throws(()=>runMacsecKeyAgreement({cak:fixedCak,peers}),/transform must be injected/);
  assert.throws(()=>runMacsecKeyAgreement({cak:fixedCak,peers,transform:{}}),/transform must be injected/);
  assert.throws(()=>runMacsecKeyAgreement({cak:fixedCak,peers,transform:{derive:()=>new Uint8Array(8)}}),/16- or 32-byte SAK/);
});

test('MACsec SecY protects, unprotects and refuses replay or tampering',()=>{
  const key=Uint8Array.from({length:32},(_,i)=>(i*7)&0xff);
  const salt=Uint8Array.from({length:12},(_,i)=>0xa0+i);
  const sci=Uint8Array.from({length:6},(_,i)=>0xb0+i);
  const secy=createMacsecSecy({cipher:aesGcmTransform,key,salt,sci,an:9,replayWindow:8n});
  const header=Uint8Array.from([0x01,0x02,0x03,0x04,0x05,0x06]);
  const frameA=secy.protectFrame({header,payload:Uint8Array.from([10,20,30,40])});
  const frameB=secy.protectFrame({header,payload:Uint8Array.from([50,60])});
  assert.equal(frameA.packetNumber,'1','transmit packet numbers start at pnStart');
  assert.equal(frameB.packetNumber,'2');
  const plainA=secy.unprotectFrame({frame:new Uint8Array(frameA.frame),headerBytes:header});
  assert.deepEqual(plainA.plaintext,[10,20,30,40]);
  assert.equal(plainA.packetNumber,'1');
  const plainB=secy.unprotectFrame({frame:new Uint8Array(frameB.frame),headerBytes:header});
  assert.deepEqual(plainB.plaintext,[50,60]);
  // Replay: the same frame offered again is refused (window leader advanced).
  assert.throws(()=>secy.unprotectFrame({frame:new Uint8Array(frameA.frame),headerBytes:header}),/replay refused/);
  // Header mismatch is refused (fresh packet number clears the replay check).
  const frameC=secy.protectFrame({header,payload:Uint8Array.from([70,80])});
  assert.throws(()=>secy.unprotectFrame({frame:new Uint8Array(frameC.frame),headerBytes:Uint8Array.from([9,9,9,9,9,9])}),/header does not match/);
  // Tampering: one flipped ciphertext byte fails the injected transform's authentication.
  const frameD=secy.protectFrame({header,payload:Uint8Array.from([90])});
  const tampered=new Uint8Array(frameD.frame);
  tampered[MACSEC_LIMITS.SEC_TAG_BYTES+header.length]^=0x01;
  assert.throws(()=>secy.unprotectFrame({frame:tampered,headerBytes:header}));
  // Association number and window checks fail closed.
  const other=createMacsecSecy({cipher:aesGcmTransform,key,salt,sci,an:10});
  assert.throws(()=>other.unprotectFrame({frame:new Uint8Array(frameB.frame),headerBytes:header}),/Association number mismatch/);
  // A frame far ahead of the window leader is refused.
  const leader=createMacsecSecy({cipher:aesGcmTransform,key,salt,sci,an:9,pnStart:1n,replayWindow:1n});
  const warm=leader.unprotectFrame({frame:new Uint8Array(leader.protectFrame({header,payload:Uint8Array.from([2])}).frame),headerBytes:header});
  assert.equal(warm.packetNumber,'1');
  const distant=createMacsecSecy({cipher:aesGcmTransform,key,salt,sci,an:9,pnStart:50n}).protectFrame({header,payload:Uint8Array.from([3])});
  assert.throws(()=>leader.unprotectFrame({frame:new Uint8Array(distant.frame),headerBytes:header}),/outside the replay window/);
  // Refusals fail closed on construction.
  assert.throws(()=>createMacsecSecy({cipher:aesGcmTransform,key:new Uint8Array(15)}),/Invalid key length/);
  assert.throws(()=>createMacsecSecy({cipher:aesGcmTransform,key,salt:new Uint8Array(11)}),/Salt must be 12 bytes/);
  assert.throws(()=>createMacsecSecy({key}),/transform must be injected/);
  assert.throws(()=>createMacsecSecy({cipher:aesGcmTransform,key,an:0}),/Invalid association number/);
});

test('802.1AS two-way transfer arithmetic recovers offset and path delay',()=>{
  // t1=0 t2=150 t3=200 t4=250 → offset=(150-50)/2=50, meanDelay=(150+50)/2=100.
  const result=modelTimeTransfer({syncSentNs:0,syncReceivedNs:150,delayReqSentNs:200,delayRespReceivedNs:250});
  assert.equal(result.offsetNs,50);
  assert.equal(result.meanPathDelayNs,100);
  assert.equal(result.peerDelayNs,null);
  // Follow_Up arriving 30ns after the Sync reports the peer delay.
  const withFollowUp=modelTimeTransfer({syncSentNs:0,syncReceivedNs:150,delayReqSentNs:200,delayRespReceivedNs:250,followUpReceivedNs:180});
  assert.equal(withFollowUp.peerDelayNs,30);
  // A symmetric exchange recovers zero offset.
  const symmetric=modelTimeTransfer({syncSentNs:1000,syncReceivedNs:1100,delayReqSentNs:1200,delayRespReceivedNs:1300});
  assert.equal(symmetric.offsetNs,0);
  assert.equal(symmetric.meanPathDelayNs,100);
  // Inconsistent and malformed timestamps fail closed.
  assert.throws(()=>modelTimeTransfer({syncSentNs:10,syncReceivedNs:5,delayReqSentNs:0,delayRespReceivedNs:5}),/Sync received before/);
  assert.throws(()=>modelTimeTransfer({syncSentNs:0,syncReceivedNs:100,delayReqSentNs:300,delayRespReceivedNs:200}),/Delay_Resp received before/);
  assert.throws(()=>modelTimeTransfer({syncSentNs:0,syncReceivedNs:0,delayReqSentNs:0,delayRespReceivedNs:0,followUpReceivedNs:-1}),/Invalid timestamp/);
  assert.throws(()=>modelTimeTransfer({syncSentNs:0.5,syncReceivedNs:100,delayReqSentNs:200,delayRespReceivedNs:250}),/Invalid timestamp/);
});
