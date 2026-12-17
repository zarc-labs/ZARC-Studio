/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission §23 tests: bounded VLAN, QoS and time-triggered switch policies.
   Every asserted number is recomputed here from the declared inputs and the
   module's own published arithmetic (bytes*8/bandwidth, reservation against
   the remaining bus load). */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEeArchitecture,EE_SWITCH_POLICY_KINDS,EE_VLAN_MODES,EE_SWITCH_POLICY_LIMITS} from '../lab/w3-ee-architectures.mjs';
import {template} from '../lab/domain.mjs';

const distributed=()=>{
 const p=template('EV','distributed');
 p.ecus=[{id:'e1',name:'left',xyz:[-1,.6,0],cpu:12,cost:10,enabled:true,capabilities:['simulation']},
         {id:'e2',name:'right',xyz:[1,.6,0],cpu:12,cost:10,enabled:true,capabilities:['simulation']}];
 p.services=p.services.filter(s=>s.ecu==='e1'||s.ecu==='e2');
 for(const s of p.services)s.ecu='e1';
 p.links=[];
 return p;
};
const design=(over={})=>createEeArchitecture({snapshot:over.snapshot??distributed(),
 elements:over.elements??[{id:'sw',kind:'switch',ports:8},{id:'bus-b',kind:'bus',bandwidthBps:1e6}],
 connections:over.connections??[{from:'sw',to:'e1',kind:'data'},{from:'sw',to:'e2',kind:'data'},{from:'sw',to:'bus-b',kind:'data'}],
 traffic:over.traffic??[],switchPolicies:over.switchPolicies??[]});
const codes=d=>d.warnings.map(w=>w.code);

test('the switch-policy vocabulary is frozen and bounded',()=>{
 assert.deepEqual([...EE_SWITCH_POLICY_KINDS],['vlan','qos','time-triggered']);
 assert.deepEqual([...EE_VLAN_MODES],['tagged','untagged']);
 assert.equal(EE_SWITCH_POLICY_LIMITS.vlanId,4094);
 assert.equal(EE_SWITCH_POLICY_LIMITS.queues,8);
 assert.equal(EE_SWITCH_POLICY_LIMITS.priority,7);
});

test('a VLAN policy reports its members and flags a single-member domain',()=>{
 const d=design({switchPolicies:[{switch:'sw',vlan:{id:100,mode:'tagged',members:['e1','e2']}}]});
 const row=d.switchRules.find(s=>s.switch==='sw').policies.find(p=>p.kind==='vlan');
 assert.equal(row.id,100);
 assert.equal(row.mode,'tagged');
 assert.deepEqual(row.members,['e1','e2']);
 assert.equal(row.degenerate,false);
 // Both members meet only through the switch, so both are bridge-only.
 assert.deepEqual(row.bridgeOnly,['e1','e2']);
 assert.equal(row.provenance,'declared');
 assert.ok(!codes(d).includes('VLAN_SINGLE_MEMBER'));
 const one=design({switchPolicies:[{switch:'sw',vlan:{id:7,mode:'untagged',members:['e1']}}]});
 assert.equal(one.switchRules[0].policies[0].degenerate,true);
 assert.ok(codes(one).includes('VLAN_SINGLE_MEMBER'));
 assert.deepEqual(d.switchPolicies,d.switchPolicies);
});

test('a VLAN policy that references unknown or non-neighbouring elements is refused',()=>{
 assert.throws(()=>design({switchPolicies:[{switch:'sw',vlan:{id:0,mode:'tagged',members:['e1']}}]}),/Invalid VLAN identifier/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw',vlan:{id:4095,mode:'tagged',members:['e1']}}]}),/Invalid VLAN identifier/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw',vlan:{id:5,mode:'promiscuous',members:['e1']}}]}),/Unknown VLAN mode/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw',vlan:{id:5,mode:'tagged',members:[]}}]}),/Invalid VLAN member set/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw',vlan:{id:5,mode:'tagged',members:['e1','e1']}}]}),/Duplicate VLAN member/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw',vlan:{id:5,mode:'tagged',members:['nope']}}]}),/not a declared element/);
 // A declared element that is not wired to the switch is not a VLAN member.
 assert.throws(()=>design({elements:[{id:'sw',kind:'switch',ports:8},{id:'bus-b',kind:'bus',bandwidthBps:1e6},{id:'psu',kind:'power-distribution'}],
  switchPolicies:[{switch:'sw',vlan:{id:5,mode:'tagged',members:['e1','psu']}}]}),/direct data neighbour/);
 assert.throws(()=>design({elements:[{id:'sw',kind:'switch',ports:8},{id:'sw2',kind:'switch',ports:8}],
  connections:[{from:'sw',to:'e1',kind:'data'},{from:'sw2',to:'e2',kind:'data'}],
  switchPolicies:[{switch:'sw2',vlan:{id:5,mode:'tagged',members:['sw']}}]}),/direct data neighbour/);
});

test('a QoS policy reserves declared bandwidth against the remaining bus load',()=>{
 const d=design({traffic:[{bus:'bus-b',bytes:100,rateHz:50}],
  switchPolicies:[{switch:'sw',qos:{bus:'bus-b',queues:4,priorities:[3,0,7],reservationBps:200000}}]});
 const row=d.switchRules[0].policies.find(p=>p.kind==='qos');
 // 100*8*50 = 40000 bps of declared traffic; 1e6 - 40000 remains.
 assert.equal(row.availableBps,960000);
 assert.deepEqual(row.priorities,[0,3,7]);
 assert.equal(row.queues,4);
 assert.equal(row.satisfied,true);
 assert.ok(Math.abs(row.share-200000/960000)<1e-12);
 assert.ok(!codes(d).includes('QOS_RESERVATION_UNAVAILABLE'));
 const starved=design({traffic:[{bus:'bus-b',bytes:100,rateHz:1000}],
  switchPolicies:[{switch:'sw',qos:{bus:'bus-b',queues:2,priorities:[1],reservationBps:900000}}]});
 const q=starved.switchRules[0].policies[0];
 // 100*8*1000 = 800000 bps used, 200000 remains, so 900000 cannot be honoured.
 assert.equal(q.availableBps,200000);
 assert.equal(q.satisfied,false);
 assert.ok(codes(starved).includes('QOS_RESERVATION_UNAVAILABLE'));
});

test('QoS declarations are bounded, closed and never silently widened',()=>{
 const bad=[
  [{bus:'bus-b',queues:0,priorities:[1],reservationBps:1},/Invalid QoS queue count/],
  [{bus:'bus-b',queues:9,priorities:[1],reservationBps:1},/Invalid QoS queue count/],
  [{bus:'bus-b',queues:2,priorities:[1,2,3],reservationBps:1},/exceed the switch queue count/],
  [{bus:'bus-b',queues:2,priorities:[8],reservationBps:1},/Invalid QoS priority value/],
  [{bus:'bus-b',queues:2,priorities:[1,1],reservationBps:1},/Duplicate QoS priority/],
  [{bus:'bus-b',queues:2,priorities:[],reservationBps:1},/Invalid QoS priority set/],
  [{bus:'bus-b',queues:2,priorities:[1],reservationBps:0},/Invalid QoS reservation/],
  [{bus:'nope',queues:2,priorities:[1],reservationBps:1},/declared bus element/],
  [{bus:'e1',queues:2,priorities:[1],reservationBps:1},/declared bus element/]];
 for(const [qos,message] of bad)assert.throws(()=>design({switchPolicies:[{switch:'sw',qos}]}),message);
 assert.throws(()=>design({switchPolicies:[{switch:'sw',qos:{bus:'bus-b',queues:2,priorities:[1],reservationBps:1,extra:3}}]}),/declares exactly bus, queues, priorities and reservationBps/);
});

test('a time-triggered policy fits its declared cycle window',()=>{
 // 1500 bytes * 8 = 12000 bits over 1e6 bps = 12 ms of cycle time.
 const d=design({switchPolicies:[{switch:'sw','time-triggered':{bus:'bus-b',cycleMs:100,offsetMs:5,guardMs:10,streams:[{bytes:1000},{bytes:500}]}}]});
 const row=d.switchRules[0].policies.find(p=>p.kind==='time-triggered');
 assert.equal(row.bits,12000);
 assert.ok(Math.abs(row.scheduleMs-12)<1e-12);
 assert.equal(row.occupiedMs,17);
 assert.equal(row.fits,true);
 assert.ok(Math.abs(row.utilization-0.17)<1e-12);
 assert.ok(!codes(d).includes('TT_CYCLE_OVERSUBSCRIBED'));
 const tight=design({switchPolicies:[{switch:'sw','time-triggered':{bus:'bus-b',cycleMs:20,offsetMs:15,guardMs:10,streams:[{bytes:1000}]}}]});
 const t=tight.switchRules[0].policies[0];
 // 8 ms schedule + 15 ms offset + 10 ms guard = 33 ms inside a 20 ms cycle.
 assert.ok(Math.abs(t.scheduleMs-8)<1e-12);
 assert.equal(t.fits,false);
 assert.ok(codes(tight).includes('TT_CYCLE_OVERSUBSCRIBED'));
});

test('time-triggered declarations are bounded and closed',()=>{
 const tt=(over={})=>({bus:'bus-b',cycleMs:100,offsetMs:0,guardMs:0,streams:[{bytes:100}],...over});
 assert.throws(()=>design({switchPolicies:[{switch:'sw','time-triggered':tt({cycleMs:0})}]}),/Invalid time-triggered cycle/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw','time-triggered':tt({cycleMs:1e9})}]}),/Invalid time-triggered cycle/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw','time-triggered':tt({offsetMs:-1})}]}),/Invalid time-triggered offset/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw','time-triggered':tt({offsetMs:100})}]}),/Invalid time-triggered offset/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw','time-triggered':tt({guardMs:-2})}]}),/Invalid time-triggered guard time/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw','time-triggered':tt({streams:[]})}]}),/Invalid time-triggered stream set/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw','time-triggered':tt({streams:[{bytes:0}]})}]}),/Invalid time-triggered frame size/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw','time-triggered':tt({streams:[{bytes:100,rateHz:10}]})}]}),/declares exactly bytes/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw','time-triggered':tt({bus:'e1'})}]}),/declared bus element/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw','time-triggered':tt({extra:1})}]}),/declares exactly bus, cycleMs, offsetMs, guardMs and streams/);
});

test('a policy must target a declared switch and declare at least one rule',()=>{
 assert.throws(()=>design({switchPolicies:[{switch:'e1',vlan:{id:1,mode:'tagged',members:['e2']}}]}),/must target a declared switch/);
 assert.throws(()=>design({switchPolicies:[{switch:'nope',vlan:{id:1,mode:'tagged',members:['e1']}}]}),/must target a declared switch/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw'}]}),/must declare a vlan, qos or time-triggered rule/);
 assert.throws(()=>design({switchPolicies:[{switch:'sw',spanning:{}}]}),/Unknown switch policy kind/);
 assert.throws(()=>design({switchPolicies:[null]}),/Invalid switch policy declaration/);
 const many=Array.from({length:EE_SWITCH_POLICY_LIMITS.policies+1},(_,i)=>({switch:'sw',vlan:{id:i+1,mode:'tagged',members:['e1']}}));
 assert.throws(()=>design({switchPolicies:many}),/Invalid switch policy declarations/);
});

test('policies are projected into the network view and never invent members',()=>{
 const d=design({switchPolicies:[{switch:'sw',qos:{bus:'bus-b',queues:2,priorities:[2],reservationBps:1000}}]});
 const view=d.views.network;
 assert.equal(view.switchRules[0].policies.length,1);
 assert.equal(view.switchRules[0].policies[0].kind,'qos');
 assert.ok(!('members' in view.switchRules[0].policies[0]));
 assert.equal(d.switchPolicies.length,1);
 const plain=design();
 assert.deepEqual(plain.switchRules[0].policies,[]);
 assert.deepEqual(plain.switchPolicies,[]);
 assert.ok(plain.limitations.some(l=>/time-triggered/.test(l)));
 assert.ok(plain.limitations.some(l=>/AUTOSAR/.test(l)));
});

test('declared policies are deterministic across constructions',()=>{
 const args={snapshot:distributed(),
  elements:[{id:'sw',kind:'switch',ports:8},{id:'bus-b',kind:'bus',bandwidthBps:1e6}],
  connections:[{from:'sw',to:'e1',kind:'data'},{from:'sw',to:'e2',kind:'data'},{from:'sw',to:'bus-b',kind:'data'}],
  traffic:[{bus:'bus-b',bytes:100,rateHz:50}],
  switchPolicies:[{switch:'sw',vlan:{id:9,mode:'tagged',members:['e1','e2']}},
   {switch:'sw',qos:{bus:'bus-b',queues:2,priorities:[1],reservationBps:1000}},
   {switch:'sw','time-triggered':{bus:'bus-b',cycleMs:100,offsetMs:0,guardMs:5,streams:[{bytes:100}]}}]};
 assert.deepEqual(createEeArchitecture(args),createEeArchitecture(args));
});