// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* WAVE W4 / S21-09 — multi-frame data-association tracker (lab/sensor-tracker.mjs).
   These tests prove stable track association across detection frames, tentative
   confirmation, coast deletion, gating refusals and byte-identical determinism.
   Simulation only: track figures are bookkeeping over simulated detections. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTracker, TRACKER_SCHEMA, TRACKER_LIMITS} from '../lab/sensor-tracker.mjs';

const det = (rangeM, azimuthRad, extra = {}) => ({rangeM, azimuthRad, ...extra});

test('the tracker declares its identity and published limits', () => {
 assert.equal(TRACKER_SCHEMA, 'zarc-studio.object-tracker/1');
 assert.ok(TRACKER_LIMITS.maxTracks > 0);
 assert.ok(TRACKER_LIMITS.confirmHits[0] <= TRACKER_LIMITS.confirmHits[1]);
 const tracker = createTracker();
 assert.equal(tracker.schema, TRACKER_SCHEMA);
 const snap = tracker.snapshot();
 assert.equal(snap.sourceKind, 'simulated');
 assert.equal(snap.frames, 0);
 assert.equal(snap.tracks.length, 0);
 assert.ok(snap.limitations.length > 0);
});

test('invalid parameters and frames are refused, not clamped silently', () => {
 assert.throws(() => createTracker({rangeGateM: 0}), /outside published limits/);
 assert.throws(() => createTracker({confirmHits: 2.5}), /outside published limits/);
 assert.throws(() => createTracker({coastFrames: -1}), /outside published limits/);
 const tracker = createTracker();
 assert.throws(() => tracker.update(null), /must be an object/);
 assert.throws(() => tracker.update({timeMs: -1, detections: []}), /non-negative integer/);
 assert.throws(() => tracker.update({timeMs: 0, detections: [null]}), /Invalid detection/);
 assert.throws(() => tracker.setFixInterval(99), /outside published limits/);
});

test('a stationary target keeps one stable trackId across frames and confirms', () => {
 const tracker = createTracker({confirmHits: 2});
 const frames = [];
 for (let i = 0; i < 5; i++) frames.push(tracker.update({timeMs: i * 100, detections: [det(10, 0.2, {objectId: 'truck-1', kind: 'radar'})]}));
 assert.equal(frames.length, 5);
 assert.equal(frames[0].unassigned, 1);
 assert.equal(frames[0].tracks[0].confirmed, false);
 assert.equal(frames[1].tracks[0].confirmed, true);
 const ids = frames.map(f => f.tracks[0].trackId);
 assert.equal(new Set(ids).size, 1);
 const final = frames[4].tracks[0];
 assert.equal(final.hits, 5);
 assert.equal(final.misses, 0);
 assert.deepEqual(final.objectIds, ['truck-1']);
 assert.ok(Math.abs(final.rangeM - 10) < 1e-9);
});

test('two crossing targets are kept apart with distinct stable trackIds', () => {
 const tracker = createTracker({confirmHits: 1, rangeGateM: 3, cartesianGateM: 5});
 let previous = [];
 for (let i = 0; i < 6; i++) {
  const r = tracker.update({timeMs: i * 100, detections: [det(10, 0.5, {objectId: 'a'}), det(10, -0.5, {objectId: 'b'})]});
  assert.equal(r.tracks.length, 2);
  // Assignment is stable frame to frame: each objectId stays on its track.
  if (previous.length) {
   for (const t of r.tracks) {
    const before = previous.find(p => p.trackId === t.trackId);
    assert.ok(before);
    assert.deepEqual(t.objectIds, before.objectIds);
   }
  }
  previous = r.tracks;
 }
});

test('a detection far outside the gate spawns a new track instead of hijacking', () => {
 const tracker = createTracker({confirmHits: 1, cartesianGateM: 2});
 const first = tracker.update({timeMs: 0, detections: [det(10, 0, {objectId: 'a'})]});
 assert.equal(first.tracks.length, 1);
 const second = tracker.update({timeMs: 100, detections: [det(10, 0, {objectId: 'a'}), det(40, 0, {objectId: 'b'})]});
 assert.equal(second.tracks.length, 2);
 assert.notEqual(second.tracks[0].trackId, second.tracks[1].trackId);
 assert.equal(second.assigned, 1);
 assert.equal(second.unassigned, 1);
});

test('coasting tracks survive K frames and are deleted past K', () => {
 const tracker = createTracker({confirmHits: 2, coastFrames: 2});
 tracker.update({timeMs: 0, detections: [det(10, 0, {objectId: 'a'})]});
 tracker.update({timeMs: 100, detections: [det(10, 0, {objectId: 'a'})]});
 const coast1 = tracker.update({timeMs: 200, detections: []});
 assert.equal(coast1.tracks.length, 1);
 assert.equal(coast1.tracks[0].misses, 1);
 const coast2 = tracker.update({timeMs: 300, detections: []});
 assert.equal(coast2.tracks.length, 1);
 assert.equal(coast2.tracks[0].misses, 2);
 const coast3 = tracker.update({timeMs: 400, detections: []});
 assert.equal(coast3.tracks.length, 0);
});

test('time order is enforced', () => {
 const tracker = createTracker();
 tracker.update({timeMs: 100, detections: []});
 assert.throws(() => tracker.update({timeMs: 50, detections: []}), /time-ordered/);
});

test('running the same detection log twice yields byte-identical snapshots', () => {
 const log = [
  {timeMs: 0, detections: [det(10, 0.1, {objectId: 'x'}), det(12, -0.2, {objectId: 'y'})]},
  {timeMs: 100, detections: [det(10.5, 0.1, {objectId: 'x'}), det(12.4, -0.2, {objectId: 'y'})]},
  {timeMs: 200, detections: [det(11, 0.1, {objectId: 'x'})]},
  {timeMs: 300, detections: [det(11.5, 0.1, {objectId: 'x'}), det(13, -0.2, {objectId: 'y'})]}
 ];
 const run = () => {
  const tracker = createTracker({confirmHits: 2});
  tracker.setFixInterval(0.1);
  for (const frame of log) tracker.update(frame);
  return JSON.stringify(tracker.snapshot());
 };
 assert.equal(run(), run());
 const snap = JSON.parse(run());
 assert.equal(snap.frames, 4);
 assert.ok(snap.tracks.length >= 2);
 const moving = snap.tracks.find(t => t.objectIds.includes('y'));
 assert.ok(moving);
 assert.ok(moving.lastTimeMs === 300);
});