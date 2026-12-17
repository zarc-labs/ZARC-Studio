/* SPDX-License-Identifier: MIT */
/* W5 closure (mission §27, S27-05): bounded automotive-Ethernet completion —
   802.1Q VLAN tagging/filtering, priority QoS scheduling and TSN-style stream
   gating over the virtual switch. Deterministic in-process models only; no
   hardware or AVB/TSN certification claims. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeVlanTag,decodeVlanTag,createVlanAwareSwitch,scheduleQos,QOS_SCHEDULERS,
  createTsnStreamGate,createVirtualSwitch,feasibilitySummary,PROTOCOL_FEASIBILITY,VLAN_LIMITS,
} from '../lab/comm-transports.mjs';
const require_feasibility=()=>({PROTOCOL_FEASIBILITY});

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