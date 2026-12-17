// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WAVE W4 / S21-15 — dedicated fused-view visualization surface
   (lab/sensor-views.mjs buildFusedView over the gated radar-LiDAR association
   outputs of the sensor-fusion controller). These tests prove the fused view
   maps association outputs to the ego frame with per-source contributions,
   rasterizes them through the occupancy grid and refuses invalid inputs.
   Simulation only: confidence is fixed-weight bookkeeping, not Bayes output. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildFusedView} from '../lab/sensor-views.mjs';
import {createAdasController} from '../lab/adas-controllers.mjs';

test('buildFusedView maps gated association objects onto the ego frame', () => {
 const view = buildFusedView([
  {rangeM: 10, azimuthRad: 0, radialClosingMps: 2, confidence: 'high', sources: ['radar', 'lidar']},
  {rangeM: 20, azimuthRad: 0.1, confidence: 'medium', sources: ['lidar']}
 ]);
 assert.equal(view.version, 1);
 assert.equal(view.sourceKind, 'simulated');
 assert.equal(view.objects.length, 2);
 const first = view.objects[0];
 assert.ok(Math.abs(first.x - 10) < 1e-9);
 assert.ok(Math.abs(first.z) < 1e-9);
 assert.equal(first.confidenceRank, 3);
 assert.equal(first.multiSource, true);
 assert.equal(view.objects[1].multiSource, false);
 assert.equal(view.objects[1].radialClosingMps, null);
 assert.equal(view.counts.multiSource, 1);
 assert.equal(view.counts.byConfidence.high, 1);
 assert.equal(view.counts.byConfidence.medium, 1);
 assert.ok(view.limitations.length > 0);
 assert.ok(view.limitations.some(l => l.includes('Bayes')));
});

test('the fused grid rasterizes fused objects in the ego frame', () => {
 const view = buildFusedView([
  {rangeM: 10, azimuthRad: 0, confidence: 'high', sources: ['radar']}
 ], {grid: {cols: 20, rows: 10, cellSizeM: 2}});
 assert.equal(view.grid.cols, 20);
 // Object at x=10, z=0 → column 5; grid origin z=-lateralM/2=-10 → row 5.
 const col = Math.floor(10 / 2);
 const row = Math.floor((0 - view.grid.origin[1]) / 2);
 assert.equal(view.grid.cells[row * view.grid.cols + col], 1);
});

test('invalid fused objects, confidences and sources are refused', () => {
 assert.throws(() => buildFusedView(null), /must be an array/);
 assert.throws(() => buildFusedView([{rangeM: 'x', azimuthRad: 0, confidence: 'high', sources: ['radar']}]), /Invalid fused object/);
 assert.throws(() => buildFusedView([{rangeM: 1, azimuthRad: 0, confidence: 'certain', sources: ['radar']}]), /Invalid fused confidence/);
 assert.throws(() => buildFusedView([{rangeM: 1, azimuthRad: 0, confidence: 'high', sources: ['gps']}]), /Invalid fused sources/);
 assert.throws(() => buildFusedView([], {tracks: [{trackId: 't1', x: 'x', z: 0}]}), /Invalid track/);
});

test('track markers attach with stable identity and validated velocity', () => {
 const view = buildFusedView([], {tracks: [
  {trackId: 'track-1', confirmed: true, x: 8, z: 1, rangeM: 8.06, velocityXmps: 3, velocityZmps: 0.5, objectIds: ['a']}
 ]});
 assert.equal(view.tracks.length, 1);
 assert.equal(view.tracks[0].trackId, 'track-1');
 assert.equal(view.tracks[0].confirmed, true);
 assert.ok(Math.abs(view.tracks[0].rangeM - 8.06) < 1e-9);
 assert.equal(view.counts.tracks, 1);
});

test('the sensor-fusion controller emits a fused view with its objects', () => {
 const fusion = createAdasController('sensor-fusion');
 const observations = {
  timeMs: 1000,
  vehicleSignals: {speedMps: 10, steeringRatio: 0, yawRateRps: 0, accelerationMps2: 0, headingRad: 0, xM: 0, zM: 0},
  readings: [
   {sensorId: 'front-radar', kind: 'radar', quality: 'valid', values: {detections: [{rangeM: 12, azimuthRad: 0.02, radialClosingMps: 3}]}},
   {sensorId: 'front-lidar', kind: 'lidar', quality: 'valid', values: {pointsWorld: [12, 0, 0.2, 12, 0, 0.3, 12, 0, 0.1, 11.8, 0, 0.25]}, pose: {position: [0, 0, 0], headingRad: 0}}
  ]
 };
 const out = fusion.update(observations);
 const payload = out.values ?? out;
 const view = payload.fusedView;
 assert.ok(view, 'sensor-fusion result must carry a fusedView');
 assert.equal(view.sourceKind, 'simulated');
 assert.equal(view.objects.length, payload.objects.length);
 for (const o of view.objects) assert.ok(o.confidenceRank >= 1);
 assert.ok(view.objects.some(o => o.multiSource));
});

test('running the same inputs twice yields byte-identical fused views', () => {
 const inputs = [
  {rangeM: 10, azimuthRad: 0.1, radialClosingMps: 1, confidence: 'high', sources: ['radar', 'lidar']},
  {rangeM: 30, azimuthRad: -0.2, confidence: 'low', sources: ['camera']}
 ];
 assert.equal(JSON.stringify(buildFusedView(inputs)), JSON.stringify(buildFusedView(inputs)));
});