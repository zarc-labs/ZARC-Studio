/* SPDX-License-Identifier: MIT */
/* Automotive Ethernet closure tests (mission §27): 802.1Q VLAN tagging,
   QoS scheduling and 802.1Qbv-style stream gating over the virtual Ethernet
   stack, plus the honest feasibility registry. Every model is deterministic
   and simulated — no real frames, no measured latency, no certification. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  createVirtualSwitch, createVlanTable, createQosScheduler, createTsnGateScheduler,
  feasibilitySummary, FEASIBILITY, VLAN_ID_MIN, VLAN_ID_MAX, QOS_CLASS_MIN, QOS_CLASS_MAX,
  PROTOCOL_FEASIBILITY,
} from '../lab/comm-transports.mjs';

test('vlan: membership gates ingress classification and tagging policy', () => {
  const vlan = createVlanTable({portCount: 4, portVlans: [
    {acceptedVlans: [10], untaggedVlan: 10},        // access port on VLAN 10
    {acceptedVlans: [10, 20]},                      // trunk
    {acceptedVlans: [20], untaggedVlan: 20},        // access port on VLAN 20
    {acceptedVlans: [10]},
  ]});
  const tagged = vlan.ingress({port: 1, vlan: 10, tagged: true});
  assert.equal(tagged.accepted, true);
  assert.equal(tagged.action, 'preserve');
  const untaggedAccess = vlan.ingress({port: 0, vlan: 10, tagged: false});
  assert.equal(untaggedAccess.action, 'preserve'); // untagged member of its access VLAN
  const foreign = vlan.ingress({port: 0, vlan: 20, tagged: false});
  assert.equal(foreign.accepted, false);
  assert.equal(foreign.action, 'drop');
  const insert = vlan.ingress({port: 1, vlan: 20, tagged: false});
  assert.equal(insert.action, 'insert-tag'); // trunk, not the untagged VLAN
  assert.throws(() => vlan.ingress({port: 0, vlan: VLAN_ID_MAX + 1}), /1\.\.4094/);
  assert.throws(() => createVlanTable({portCount: 2, portVlans: [{acceptedVlans: [1]}]}), /One VLAN membership/);
  assert.throws(() => createVlanTable({portCount: 2, portVlans: [{acceptedVlans: [0]}, {acceptedVlans: [1]}]}), /1\.\.4094/);
  assert.throws(() => createVlanTable({portCount: 2, portVlans: [{acceptedVlans: [1], untaggedVlan: 2}, {acceptedVlans: [1]}]}), /Untagged VLAN/);
});

test('vlan: forwarding is confined to ports sharing the frame VLAN', () => {
  const vlan = createVlanTable({portCount: 4, portVlans: [
    {acceptedVlans: [10], untaggedVlan: 10},
    {acceptedVlans: [10, 20]},
    {acceptedVlans: [20], untaggedVlan: 20},
    {acceptedVlans: [10]},
  ]});
  assert.deepEqual([...vlan.egressPorts({vlan: 10, srcPort: 0})], [1, 3]);
  assert.deepEqual([...vlan.egressPorts({vlan: 20, srcPort: 2})], [1]);
  assert.equal(vlan.deliveryMode({port: 0, vlan: 10}), 'untagged');
  assert.equal(vlan.deliveryMode({port: 1, vlan: 10}), 'tagged');
  assert.throws(() => vlan.deliveryMode({port: 2, vlan: 10}), /not a member/);
  assert.equal(vlan.log().every(e => e.interpretation.includes('simulated')), true);
});

test('qos: strict priority drains class 0 before lower classes', () => {
  const qos = createQosScheduler();
  qos.enqueue({trafficClass: 3, payload: 'bulk'});
  qos.enqueue({trafficClass: 1, payload: 'a-vv'});
  qos.enqueue({trafficClass: 0, payload: 'control'});
  qos.enqueue({trafficClass: 3, payload: 'bulk2'});
  const order = qos.drain();
  assert.deepEqual(order.map(f => f.trafficClass), [0, 1, 3, 3]);
  const depths = qos.depths();
  assert.equal(depths[0].depth, 0);
  assert.equal(depths.length, QOS_CLASS_MAX - QOS_CLASS_MIN + 1);
});

test('qos: weighted round-robin shares a traffic class deterministically', () => {
  const weights = [2, 1, 1, 1, 1, 1, 1, 1];
  const qos = createQosScheduler({weights});
  for (let i = 0; i < 4; i++) qos.enqueue({trafficClass: 2, payload: `s${i}`, streamId: `s${i}`, weightClass: 0});
  for (let i = 0; i < 4; i++) qos.enqueue({trafficClass: 2, payload: `o${i}`, streamId: `o${i}`, weightClass: 1});
  const drained = qos.drain();
  assert.equal(drained.length, 8);
  // weight 2 for group 0 vs weight 1 for group 1: two frames from group 0 per
  // pass, then one from group 1 — a reproducible interleaving.
  assert.deepEqual(drained.map(f => f.streamId), ['s0', 's1', 'o0', 's2', 's3', 'o1', 'o2', 'o3']);
  // repeatable: a fresh scheduler with the same script drains identically
  const again = createQosScheduler({weights});
  for (let i = 0; i < 4; i++) again.enqueue({trafficClass: 2, payload: `s${i}`, streamId: `s${i}`, weightClass: 0});
  for (let i = 0; i < 4; i++) again.enqueue({trafficClass: 2, payload: `o${i}`, streamId: `o${i}`, weightClass: 1});
  assert.deepEqual(again.drain().map(f => f.streamId), drained.map(f => f.streamId));
  assert.throws(() => createQosScheduler({weights: [0, 1, 1, 1, 1, 1, 1, 1]}), /1\.\.100/);
  assert.throws(() => qos.enqueue({trafficClass: 8, payload: 'x'}), /traffic class/);
});

test('tsn: gate windows admit frames only while open on the tick grid', () => {
  const tsn = createTsnGateScheduler({cycleTicks: 100, streams: [
    {streamId: 'control-loop', windows: [{trafficClass: 7, openTick: 0, durationTicks: 20}]},
    {streamId: 'avb-stream', windows: [{trafficClass: 6, openTick: 40, durationTicks: 30}]},
  ]});
  const open = tsn.admit({streamId: 'control-loop', trafficClass: 7, tick: 10});
  assert.equal(open.admitted, true);
  assert.equal(open.phase, 10);
  const closed = tsn.admit({streamId: 'control-loop', trafficClass: 7, tick: 55});
  assert.equal(closed.admitted, false);
  assert.equal(closed.nextOpenTick, 100); // next cycle open
  const wrapped = tsn.admit({streamId: 'control-loop', trafficClass: 7, tick: 105});
  assert.equal(wrapped.admitted, true);
  assert.equal(wrapped.phase, 5);
  const beforeOpen = tsn.admit({streamId: 'control-loop', trafficClass: 7, tick: 90});
  assert.equal(beforeOpen.admitted, false);
  assert.equal(beforeOpen.nextOpenTick, 100);
  const avb = tsn.admit({streamId: 'avb-stream', trafficClass: 6, tick: 45});
  assert.equal(avb.admitted, true);
  const gates = tsn.gateOpen('avb-stream', 75);
  assert.deepEqual(gates.map(g => g.open), [false]); // window 40..69 closed at 75
  assert.throws(() => tsn.admit({streamId: 'ghost', trafficClass: 7, tick: 0}), /Unknown stream/);
  assert.throws(() => tsn.admit({streamId: 'control-loop', trafficClass: 3, tick: 0}), /No gate window/);
  assert.throws(() => createTsnGateScheduler({cycleTicks: 10, streams: [{streamId: 'x', windows: [{trafficClass: 7, openTick: 8, durationTicks: 5}]}]}), /exceeds the cycle/);
  assert.throws(() => createTsnGateScheduler({cycleTicks: 10, streams: [{streamId: 'x', windows: []}]}), /at least one gate window/);
  assert.throws(() => createTsnGateScheduler({cycleTicks: 10, streams: []}), /1\.\.32/);
});

test('tsn: gating is deterministic and every decision carries the simulated label', () => {
  const script = [{streamId: 's', windows: [{trafficClass: 7, openTick: 0, durationTicks: 10}]}];
  const run = () => {
    const tsn = createTsnGateScheduler({cycleTicks: 20, streams: script});
    return [0, 5, 10, 15, 20, 25].map(t => tsn.admit({streamId: 's', trafficClass: 7, tick: t}).admitted);
  };
  assert.deepEqual(run(), run());
  assert.deepEqual(run(), [true, true, false, false, true, true]);
  const tsn = createTsnGateScheduler({cycleTicks: 20, streams: script});
  tsn.admit({streamId: 's', trafficClass: 7, tick: 3});
  assert.equal(tsn.log()[0].interpretation.includes('simulated'), true);
});

test('the virtual learning switch still forwards and floods deterministically', () => {
  const sw = createVirtualSwitch({portCount: 4});
  sw.learnMac({mac: 'aa:bb:cc:dd:ee:01', port: 0});
  sw.learnMac({mac: 'aa:bb:cc:dd:ee:02', port: 2});
  const known = sw.forward({srcMac: 'aa:bb:cc:dd:ee:01', dstMac: 'aa:bb:cc:dd:ee:02', payload: 'hello'});
  assert.equal(known.srcPort, 0);
  assert.equal(known.dstPort, 2);
  assert.equal(known.flooded, false);
  const unknown = sw.forward({srcMac: 'aa:bb:cc:dd:ee:01', dstMac: 'aa:bb:cc:dd:ee:03', payload: 'hello'});
  assert.equal(unknown.flooded, true);
});

test('feasibility registry records the bounded Automotive Ethernet coverage honestly', () => {
  const summary = feasibilitySummary();
  const ethernet = summary.partial;
  assert.ok(ethernet.includes('Automotive Ethernet'));
  assert.ok(summary.feasibilityPending.includes('MACsec'));
  const entry = PROTOCOL_FEASIBILITY.find(p => p.name === 'Automotive Ethernet');
  assert.equal(entry.status, FEASIBILITY.PARTIAL);
  assert.match(entry.notes, /VLAN/);
  assert.match(entry.notes, /MACsec/);
});