/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* WS2 Demo B LIVE tests: the twelve mission §52 legs over the admitted WS1
   core session shape, real WS2 transports carrying sensor-derived payloads,
   and the honest PROTOCOL_FEASIBILITY record with gRPC/DDS/FIBEX refusals.
   Simulated evidence only; committed output must be byte-deterministic. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runDemoBLive, runDemoBLiveReport} from '../tools/demo-b-live.mjs';

test('all twelve §52 legs pass on the default scenario', () => {
  const {legs, evidence} = runDemoBLive({});
  assert.equal(legs.length, 12);
  assert.deepEqual(legs.map(l => l.legId), ['S52-01', 'S52-02', 'S52-03', 'S52-04', 'S52-05', 'S52-06', 'S52-07', 'S52-08', 'S52-09', 'S52-10', 'S52-11', 'S52-12']);
  for (const leg of legs) assert.equal(leg.status, 'pass', leg.legId + ': ' + JSON.stringify(leg.detail));
  assert.equal(evidence.schema, 'zarc-studio.demo-b-evidence/1');
  assert.equal(evidence.classification, 'SIMULATION_ONLY');
});

test('every scenario passes all legs and its criteria', () => {
  for (const scenarioId of ['acc-leading-deceleration', 'aeb-stationary-obstacle', 'ldw-lane-drift']) {
    const {legs} = runDemoBLive({scenarioId});
    const failed = legs.filter(l => l.status !== 'pass').map(l => l.legId);
    assert.deepEqual(failed, [], scenarioId + ' failed legs: ' + failed.join(','));
  }
});

test('live transports carry sensor-derived payloads and verify end to end', async () => {
  const report = await runDemoBLiveReport({});
  assert.equal(report.schema, 'zarc-studio.demo-b-live-report/1');
  assert.equal(report.classification, 'SIMULATION_ONLY');
  assert.equal(report.transports.allVerified, true);
  assert.ok(report.transports.sensorPayloadBytes > 0);
  assert.match(report.transports.sensorPayloadSha256, /^[\da-f]{64}$/);
  assert.equal(report.transports.websocket.phase1NativeClient.binaryEchoVerified, true);
  assert.equal(report.transports.canXl.sensorDerivedRoundTripIdentical, true);
  assert.equal(report.transports.canXl.physicalTiming, 'NOT ASSERTED');
  assert.equal(report.transports.serial.physicalPort, false);
  assert.equal(report.transports.serial.roundTripIdentical, true);
  assert.equal(report.transports.ipc.messageCount, 1);
  assert.equal(report.transports.mqtt.deliveryVerified, true);
  assert.equal(report.transports.ptp.hardwareTimestamps, false);
  assert.equal(report.transports.blf.byteIdenticalRoundTrip, true);
  // Committed PTP evidence must exclude per-run host-clock estimates.
  for (const exchange of report.transports.ptp.exchanges) {
    assert.equal(Object.hasOwn(exchange, 'offsetEstimateNs'), false);
    assert.equal(Object.hasOwn(exchange, 'delayEstimateNs'), false);
  }
});

test('feasibility refusals and adjudications are embedded in the report', async () => {
  const report = await runDemoBLiveReport({scenarioId: 'ldw-lane-drift'});
  const feasibility = report.protocolFeasibility;
  assert.equal(feasibility.schema, 'zarc-studio.demo-b-live-feasibility/1');
  const refused = feasibility.refusals.map(r => r.protocol);
  assert.ok(refused.includes('gRPC'));
  assert.ok(refused.includes('DDS'));
  assert.ok(refused.some(p => p.startsWith('FIBEX')));
  for (const refusal of feasibility.refusals) {
    assert.equal(refusal.decision, 'REFUSED');
    assert.ok(refusal.reason.length > 20);
  }
  const adjudicated = feasibility.ws2Adjudications.map(a => a.protocol);
  for (const protocol of ['CAN XL', 'WebSocket', 'Serial', 'IPC', 'MQTT', 'Time sync (PTP-style)', 'BLF']) {
    assert.ok(adjudicated.includes(protocol), 'missing adjudication for ' + protocol);
  }
  assert.equal(feasibility.baseline.total >= 19, true);
});

test('live reports are byte-deterministic for the same scenario and seed', async () => {
  const a = await runDemoBLiveReport({scenarioId: 'aeb-stationary-obstacle', seed: 20261216});
  const b = await runDemoBLiveReport({scenarioId: 'aeb-stationary-obstacle', seed: 20261216});
  const strip = r => ({...r, reportDigestSha256: undefined});
  assert.equal(a.reportDigestSha256, b.reportDigestSha256);
  assert.equal(JSON.stringify(strip(a)) === JSON.stringify(strip(b)), true);
  assert.equal(a.legsVerdict, 'pass');
});