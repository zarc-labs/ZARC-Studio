// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Sensor-data recording and replay (mission §21), extending the existing
// lab recording conventions (bounded capacity, dropped-frame accounting,
// sourceKind 'simulated', strict import validation). Timestamp alignment
// groups readings by their sample timestamp so multi-rate sensors can be
// compared on a common logical clock. Simulated data only; never measured.
import {CODES, expect} from '../core/errors.mjs';
import {SENSOR_BOUNDARY} from './sensor-schema.mjs';

const check = (condition, message) => expect(condition, CODES.INVALID_INPUT, message);
const ident = v => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(v);

export const SENSOR_RECORDING_LIMITS = Object.freeze({frames: 2000, frameReadings: 64});

/** Bounded ring recorder for sensor suite step outputs. */
export function createSensorRecorder(limit = 512) {
  check(Number.isSafeInteger(limit) && limit >= 1 && limit <= SENSOR_RECORDING_LIMITS.frames, 'Invalid recording capacity');
  const frames = []; let dropped = 0;
  return {
    limit,
    get count() { return frames.length; },
    get dropped() { return dropped; },
    add(stepOutput) {
      check(stepOutput && stepOutput.version === 1 && Number.isSafeInteger(stepOutput.timeMs), 'Invalid sensor step output');
      check(Array.isArray(stepOutput.readings) && stepOutput.readings.length <= SENSOR_RECORDING_LIMITS.frameReadings, 'Invalid reading count');
      for (const reading of stepOutput.readings) {
        check(ident(reading.sensorId) && ['valid', 'dropout', 'stuck'].includes(reading.quality), 'Invalid reading');
        check(reading.sourceKind === 'simulated' && reading.boundary?.classification === 'SIMULATION_ONLY', 'Recording admits simulated readings only');
      }
      if (frames.length === limit) { frames.shift(); dropped++; }
      frames.push(structuredClone({timeMs: stepOutput.timeMs, readings: stepOutput.readings}));
    },
    export() {
      return Object.freeze({version: 1, sourceKind: 'simulated', boundary: SENSOR_BOUNDARY, frames: structuredClone(frames), dropped,
        units: Object.freeze({timeMs: 'ms (logical simulation clock)'})});
    }
  };
}

/** Strict import of an exported sensor recording. */
export function importSensorRecording(record) {
  check(record && record.version === 1 && record.sourceKind === 'simulated', 'Invalid sensor recording');
  check(Array.isArray(record.frames) && record.frames.length <= SENSOR_RECORDING_LIMITS.frames, 'Recording length outside published limits');
  check(Number.isSafeInteger(record.dropped) && record.dropped >= 0, 'Invalid dropped count');
  const recorder = createSensorRecorder(Math.max(1, record.frames.length));
  for (const frame of record.frames) recorder.add({version: 1, timeMs: frame.timeMs, readings: frame.readings});
  return recorder;
}

/**
 * Timestamp alignment: group a recording's readings by sample timestamp so
 * sensors running at different rates can be compared on the common logical
 * clock. Pure function over the exported recording shape.
 */
export function alignSensorTimestamps(recording) {
  check(recording && recording.version === 1 && Array.isArray(recording.frames), 'Invalid recording');
  const byTime = new Map();
  for (const frame of recording.frames) {
    for (const reading of frame.readings) {
      const bucket = byTime.get(reading.timestampMs) ?? [];
      bucket.push({sensorId: reading.sensorId, kind: reading.kind, quality: reading.quality, releasedAtMs: reading.releasedAtMs});
      byTime.set(reading.timestampMs, bucket);
    }
  }
  const timestamps = [...byTime.keys()].sort((a, b) => a - b);
  return {version: 1, sourceKind: 'simulated', timestamps, groups: timestamps.map(timestampMs => ({timestampMs, sensors: byTime.get(timestampMs)})),
    note: 'Alignment by sample timestamp on the logical simulation clock; no wall-clock inference.'};
}

/**
 * Replay a recorded sensor stream deterministically: re-emits the recorded
 * readings per frame. Recordings are simulated evidence, not measurements;
 * replay never regenerates sensor data from a different seed.
 */
export function replaySensorRecording(recording, {fromFrame = 0, toFrame} = {}) {
  check(Number.isSafeInteger(fromFrame) && fromFrame >= 0, 'Invalid replay start');
  const total = recording.frames.length;
  const end = toFrame === undefined ? total : toFrame;
  check(Number.isSafeInteger(end) && end >= fromFrame && end <= total, 'Invalid replay end');
  const frames = recording.frames.slice(fromFrame, end);
  return {version: 1, sourceKind: 'simulated', boundary: SENSOR_BOUNDARY, replayedFrames: frames.length,
    frames: structuredClone(frames),
    note: 'Deterministic replay of recorded simulated sensor data; not a re-simulation.'};
}