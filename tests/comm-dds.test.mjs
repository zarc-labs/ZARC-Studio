/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Tests for the virtual DDS surface (lab/comm-dds.mjs).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDdsDomain,DDS_QOS_POLICIES,DDS_LIMITS,DDS_REFUSALS} from '../lab/comm-dds.mjs';

const participants=['publisher','subscriber'];

test('dds: publish/subscribe delivers synchronously and deterministically',()=>{
 const domain=createDdsDomain({domainId:7,participants});
 domain.createTopic({topic:'Vehicle/Speed',dataType:'float',qos:{reliability:'RELIABLE',durability:'VOLATILE',historyKind:'KEEP_LAST',historyDepth:4}});
 domain.subscribe({participant:'subscriber',topic:'Vehicle/Speed',subscriberId:'sub-1'});
 const pub=domain.publish({participant:'publisher',topic:'Vehicle/Speed',value:{speed:42},atMs:0});
 assert.equal(pub.delivered.length,1);
 assert.equal(pub.sequence,0);
 const taken=domain.take({participant:'subscriber',topic:'Vehicle/Speed',subscriberId:'sub-1'});
 assert.equal(taken.samples.length,1);
 assert.deepEqual(taken.samples[0].value,{speed:42});
 assert.equal(domain.take({participant:'subscriber',topic:'Vehicle/Speed',subscriberId:'sub-1'}).samples.length,0);
});

test('dds: PERSISTENT RELIABLE topics retain history for late subscribers; VOLATILE does not',()=>{
 const domain=createDdsDomain({participants});
 domain.createTopic({topic:'Retained',dataType:'int',qos:{reliability:'RELIABLE',durability:'PERSISTENT',historyKind:'KEEP_LAST',historyDepth:2}});
 domain.createTopic({topic:'Volatile',dataType:'int',qos:{reliability:'RELIABLE',durability:'VOLATILE'}});
 domain.publish({participant:'publisher',topic:'Retained',value:1,atMs:0});
 domain.publish({participant:'publisher',topic:'Retained',value:2,atMs:1});
 domain.publish({participant:'publisher',topic:'Volatile',value:1,atMs:0});
 const late=domain.subscribe({participant:'subscriber',topic:'Retained',subscriberId:'late'});
 assert.equal(late.retained.length,2);
 const lateVolatile=domain.subscribe({participant:'subscriber',topic:'Volatile',subscriberId:'late-v'});
 assert.equal(lateVolatile.retained.length,0);
 // BEST_EFFORT never replays retained history even when PERSISTENT.
 domain.createTopic({topic:'BestEffortPersist',dataType:'int',qos:{reliability:'BEST_EFFORT',durability:'PERSISTENT'}});
 domain.publish({participant:'publisher',topic:'BestEffortPersist',value:9,atMs:0});
 const be=domain.subscribe({participant:'subscriber',topic:'BestEffortPersist',subscriberId:'be-1'});
 assert.equal(be.retained.length,0);
});

test('dds: bounded history overflow records an explicit drop',()=>{
 const domain=createDdsDomain({participants});
 domain.createTopic({topic:'Bounded',dataType:'int',qos:{historyKind:'KEEP_LAST',historyDepth:1}});
 domain.subscribe({participant:'subscriber',topic:'Bounded',subscriberId:'s1'});
 domain.publish({participant:'publisher',topic:'Bounded',value:1,atMs:0});
 domain.publish({participant:'publisher',topic:'Bounded',value:2,atMs:1});
 const drops=domain.drops();
 assert.equal(drops.length,1);
 assert.equal(drops[0].status,'HISTORY_OVERFLOW');
 const taken=domain.take({participant:'subscriber',topic:'Bounded',subscriberId:'s1'});
 assert.equal(taken.samples.length,1);
 assert.equal(taken.samples[0].value,2); // oldest evicted, newest kept
});

test('dds: deadline evaluation is deterministic on the logical clock',()=>{
 const domain=createDdsDomain({participants});
 domain.createTopic({topic:'Timed',dataType:'int',qos:{deadlineMs:100}});
 domain.createTopic({topic:'Untimed',dataType:'int'});
 domain.publish({participant:'publisher',topic:'Timed',value:1,atMs:0});
 assert.equal(domain.checkDeadline({topic:'Timed',atMs:50}).status,'OK');
 assert.equal(domain.checkDeadline({topic:'Timed',atMs:200}).status,'DEADLINE_VIOLATED');
 assert.equal(domain.checkDeadline({topic:'Untimed',atMs:0}).status,'NO_DEADLINE_POLICY');
 assert.ok(DDS_REFUSALS.includes('DEADLINE_VIOLATED'));
});

test('dds: unknown topics, participants and duplicate declarations are refused',()=>{
 const domain=createDdsDomain({domainId:DDS_LIMITS.maxDomainId,participants});
 assert.throws(()=>domain.publish({participant:'publisher',topic:'Missing',value:1}),/Unknown topic/);
 assert.throws(()=>domain.publish({participant:'stranger',topic:'Missing',value:1}),/Unknown participant/);
 domain.createTopic({topic:'T',dataType:'int'});
 assert.throws(()=>domain.createTopic({topic:'T',dataType:'int'}),/Duplicate topic/);
 domain.subscribe({participant:'subscriber',topic:'T',subscriberId:'s1'});
 assert.throws(()=>domain.subscribe({participant:'subscriber',topic:'T',subscriberId:'s1'}),/Duplicate subscriber/);
 assert.throws(()=>domain.take({participant:'subscriber',topic:'T',subscriberId:'s2'}),/Unknown subscriber/);
 assert.throws(()=>domain.unsubscribe({participant:'stranger',topic:'T',subscriberId:'s1'}),/Unknown participant/);
 domain.unsubscribe({participant:'subscriber',topic:'T',subscriberId:'s1'});
 assert.equal(domain.topicState('T').subscriberCount,0);
});

test('dds: QoS policies are validated against the bounded vocabulary',()=>{
 const domain=createDdsDomain({participants});
 assert.throws(()=>domain.createTopic({topic:'A',dataType:'int',qos:{reliability:'MAYBE'}}),/reliability/);
 assert.throws(()=>domain.createTopic({topic:'A',dataType:'int',qos:{durability:'SORT_OF'}}),/durability/);
 assert.throws(()=>domain.createTopic({topic:'A',dataType:'int',qos:{historyKind:'SOME'}}),/history/);
 assert.throws(()=>domain.createTopic({topic:'A',dataType:'int',qos:{deadlineMs:DDS_LIMITS.deadlineMsMax+1}}),/Deadline bound/);
 assert.throws(()=>domain.createTopic({topic:'A',dataType:'int',qos:{historyDepth:DDS_LIMITS.historyDepthMax+1}}),/history depth/);
 assert.throws(()=>domain.createTopic({topic:'A',dataType:'int',qos:{ownership:'MINE'}}),/Unsupported QoS policy field/);
 assert.throws(()=>domain.createTopic({topic:'A',dataType:'int',qos:'nope'}),/QoS policy map/);
 assert.ok(DDS_QOS_POLICIES.RELIABILITY.includes('RELIABLE'));
});

test('dds: domain and payload bounds are enforced',()=>{
 assert.throws(()=>createDdsDomain({domainId:DDS_LIMITS.maxDomainId+1}),/domain identifier/);
 assert.throws(()=>createDdsDomain({participants:['a','a']}),/participant population/);
 assert.throws(()=>createDdsDomain({participants:[]}),/participant population/);
 const domain=createDdsDomain({participants});
 domain.createTopic({topic:'Big',dataType:'bytes'});
 const huge={blob:'x'.repeat(DDS_LIMITS.payloadBytes)};
 assert.throws(()=>domain.publish({participant:'publisher',topic:'Big',value:huge}),/bounded serialization limit/);
 const summary=domain.summary();
 assert.equal(summary.topicCount,1);
 assert.equal(summary.publishedSequence,0);
});