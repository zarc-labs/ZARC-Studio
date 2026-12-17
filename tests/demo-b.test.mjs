/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Demo B harness tests (mission §52): end-to-end ADAS virtual validation
   campaigns over the virtual sensor framework — execution, sensor feeds,
   detections, controller-behavior measurement, expected-vs-actual criteria,
   evidence digests and deterministic replay. Every artifact is SIMULATED;
   outcomes are not measured vehicle performance. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {DEMO_B_SCENARIOS, DEMO_B_SCENARIO_IDS, runDemoB, verifyDemoBReplay, demoBScene} from '../lab/adas-demo-b.mjs';
import {sha256Hex} from '../lab/adas-sha256.mjs';

test('pure-JS sha256 matches the node crypto implementation byte for byte', () => {
 for (const value of ['', 'abc', 'zarc-studio.demo-b-evidence/1', 'x'.repeat(1000), 'Ünicode ✓ 传感器', JSON.stringify({seed: 20261216, steps: 400})]) {
  assert.equal(sha256Hex(value), createHash('sha256').update(value, 'utf8').digest('hex'));
 }
 assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
 assert.throws(() => sha256Hex(42));
});

test('all Demo B scenarios execute end to end and pass their criteria', () => {
 assert.deepEqual([...DEMO_B_SCENARIO_IDS].sort(), Object.keys(DEMO_B_SCENARIOS).sort());
 assert.equal(DEMO_B_SCENARIO_IDS.length, 3);
 const verdicts = {};
 for (const scenarioId of DEMO_B_SCENARIO_IDS) {
  const evidence = runDemoB({scenarioId});
  verdicts[scenarioId] = evidence.verdict;
  assert.equal(evidence.verdict, 'PASS', scenarioId + ' must pass: ' + JSON.stringify(evidence.criteria.criteria));
  assert.equal(evidence.schema, 'zarc-studio.demo-b-evidence/1');
  assert.equal(evidence.classification, 'SIMULATION_ONLY');
  assert.equal(evidence.sourceKind, 'simulated');
  assert.equal(evidence.boundary.physicalVehicleControlAuthority, false);
  assert.ok(evidence.evidenceDigestSha256.match(/^[0-9a-f]{64}$/));
  assert.ok(evidence.recordingDigestSha256.match(/^[0-9a-f]{64}$/));
  assert.ok(evidence.recording.sourceKind === 'simulated');
  assert.equal(evidence.recording.frames.length, DEMO_B_SCENARIOS[scenarioId].steps);
  assert.ok(evidence.trajectory.length > 0);
  assert.ok(evidence.limitations.some(l => /not measured/.test(l)));
 }
 assert.deepEqual(verdicts, {'acc-leading-deceleration': 'PASS', 'aeb-stationary-obstacle': 'PASS', 'ldw-lane-drift': 'PASS'});
});

test('Demo B campaigns are deterministic for a fixed seed', () => {
 const first = runDemoB({scenarioId: 'aeb-stationary-obstacle', seed: 4242});
 const second = runDemoB({scenarioId: 'aeb-stationary-obstacle', seed: 4242});
 assert.equal(first.evidenceDigestSha256, second.evidenceDigestSha256);
 assert.equal(first.recordingDigestSha256, second.recordingDigestSha256);
 assert.deepEqual(first.measurements, second.measurements);
 const different = runDemoB({scenarioId: 'aeb-stationary-obstacle', seed: 99});
 assert.equal(different.verdict, 'PASS', 'verdict is stable across seeds');
});

test('Demo B replay verification re-runs and replays the recorded sensor stream', () => {
 const evidence = runDemoB({scenarioId: 'ldw-lane-drift'});
 const replay = verifyDemoBReplay(evidence);
 assert.equal(replay.deterministicReplay, true);
 assert.equal(replay.criteriaMatch, true);
 assert.equal(replay.sourceKind, 'simulated');
 assert.equal(replay.sensorReplayFrames, evidence.recording.frames.length);
 assert.ok(replay.alignmentGroups > 0);
 assert.throws(() => verifyDemoBReplay({...evidence, sourceKind: 'measured'}));
 assert.throws(() => verifyDemoBReplay({schema: 'other'}));
});

test('Demo B measures controller behavior against ground truth honestly', () => {
 const acc = runDemoB({scenarioId: 'acc-leading-deceleration'});
 assert.ok(acc.measurements.minGap >= 2, 'ACC keeps a safe gap');
 assert.ok(acc.measurements.maxBrake > 0, 'ACC intervenes');
 assert.ok(acc.warnings.every(w => typeof w.timeMs === 'number'));
 const aeb = runDemoB({scenarioId: 'aeb-stationary-obstacle'});
 assert.equal(aeb.measurements.aebTriggered, true);
 assert.ok(aeb.measurements.fcwFirstMs <= aeb.measurements.brakeFirstMs);
 assert.ok(aeb.measurements.finalSpeedMps <= 0.5);
 assert.ok(aeb.detections.length > 0, 'radar detections are recorded as evidence');
 assert.ok(aeb.detections.every(d => d.detections.every(x => Number.isFinite(x.rangeM))));
 const ldw = runDemoB({scenarioId: 'ldw-lane-drift'});
 assert.ok(ldw.measurements.firstWarningMs < ldw.measurements.firstCrossingMs);
 assert.ok(ldw.measurements.laneVisibleSteps > ldw.measurements.steps * 0.5);
 assert.throws(() => runDemoB({scenarioId: 'nope'}));
 assert.throws(() => runDemoB({scenarioId: 'acc-leading-deceleration', seed: -1}));
});

test('Demo B scene construction is strict and lane-aligned', () => {
 const scenario = DEMO_B_SCENARIOS['acc-leading-deceleration'];
 const scene = demoBScene(scenario, [{id: 'lead', kind: 'vehicle', lane: 0, x: 34, speedMps: 8, size: [4.2, 1.5, 1.8]}]);
 assert.equal(scene.objects.length, 1);
 assert.equal(scene.objects[0].position[0], 34);
 assert.equal(scene.objects[0].position[1], 0.75);
 assert.equal(scene.laneMarkingOffsetM, 1.75);
 assert.throws(() => demoBScene(scenario, [{id: 'x', kind: 'dragon', lane: 0, x: 1, speedMps: 1, size: [1, 1, 1]}]));
});