/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* WAVE W4 / S21-09 — multi-frame data-association object tracker over the
   sensor detection stream (mission §21).

   The sensors emit per-frame detections (lab/sensor-models.mjs radar/camera
   readings with range/azimuth and optional stable scene objectIds). This
   module associates those detections across frames into stable tracks:

   - polar detections are converted to the ego-frame Cartesian plane;
   - tracks are predicted with a deterministic constant-velocity extrapolation
     over a caller-declared fix interval;
   - association is gated (Cartesian distance + range + azimuth) and assigned
     by a deterministic greedy minimum-cost matching (published: greedy, not
     Hungarian, not a Bayes/JPDAP filter);
   - unmatched detections spawn tentative tracks; tracks are confirmed after N
     consecutive hits and deleted after K coast frames without a detection.

   Determinism: no clock, no randomness; identical input sequences produce
   identical track histories. Simulation only: track figures are bookkeeping
   over simulated detections, never physical perception claims. */

export const TRACKER_SCHEMA = 'zarc-studio.object-tracker/1';

export const TRACKER_LIMITS = Object.freeze({
  frames: 4096,
  detectionsPerFrame: 64,
  maxTracks: 32,
  rangeGateM: Object.freeze([0.5, 50]),
  azimuthGateRad: Object.freeze([0.01, 1]),
  cartesianGateM: Object.freeze([0.5, 100]),
  confirmHits: Object.freeze([1, 10]),
  coastFrames: Object.freeze([0, 30]),
  fixIntervalS: Object.freeze([0, 10])
});

const fail = m => { throw new Error(m); };
const finite = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

const toCartesian = d => ({x: d.rangeM * Math.cos(d.azimuthRad), z: d.rangeM * Math.sin(d.azimuthRad)});

/**
 * Create a deterministic multi-frame association tracker.
 *
 * @param {object} options — bounded gating/lifecycle parameters.
 * @returns {object} frozen tracker handle.
 */
export function createTracker(options = {}) {
  const p = {
    rangeGateM: 3,
    azimuthGateRad: 0.15,
    cartesianGateM: 5,
    confirmHits: 2,
    coastFrames: 3,
    ...options
  };
  for (const [key, range] of [['rangeGateM', TRACKER_LIMITS.rangeGateM], ['azimuthGateRad', TRACKER_LIMITS.azimuthGateRad], ['cartesianGateM', TRACKER_LIMITS.cartesianGateM]]) {
    if (!finite(p[key], ...range)) fail('Tracker ' + key + ' outside published limits');
  }
  if (!Number.isSafeInteger(p.confirmHits) || !finite(p.confirmHits, ...TRACKER_LIMITS.confirmHits)) fail('Tracker confirmHits outside published limits');
  if (!Number.isSafeInteger(p.coastFrames) || !finite(p.coastFrames, ...TRACKER_LIMITS.coastFrames)) fail('Tracker coastFrames outside published limits');

  let tracks = [];
  let nextTrackId = 1;
  let frames = 0;
  let lastTimeMs = null;
  let fixIntervalS = 0;

  /** Declare the fix interval (seconds) used for constant-velocity prediction.
   * The caller derives it from its own frame cadence; the tracker never reads
   * a clock. */
  function setFixInterval(intervalS) {
    if (!finite(intervalS, ...TRACKER_LIMITS.fixIntervalS)) fail('Tracker fixIntervalS outside published limits');
    fixIntervalS = intervalS;
  }

  function snapshotTracks() {
    return tracks.map(t => ({
      trackId: t.trackId,
      confirmed: t.confirmed,
      x: t.x,
      z: t.z,
      rangeM: t.rangeM,
      azimuthRad: t.azimuthRad,
      velocityXmps: t.vx,
      velocityZmps: t.vz,
      hits: t.hits,
      misses: t.misses,
      lastTimeMs: t.lastTimeMs,
      objectIds: [...t.objectIds],
      kinds: [...t.kinds]
    }));
  }

  function update(frame) {
    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) fail('Tracker frame must be an object');
    if (!Number.isSafeInteger(frame.timeMs) || frame.timeMs < 0) fail('Tracker frame time must be a non-negative integer');
    if (lastTimeMs !== null && frame.timeMs < lastTimeMs) fail('Tracker frames must be time-ordered');
    if (!Array.isArray(frame.detections) || frame.detections.length > TRACKER_LIMITS.detectionsPerFrame) fail('Invalid detection list');
    frames += 1;
    if (frames > TRACKER_LIMITS.frames) fail('Tracker frame limit exceeded');
    lastTimeMs = frame.timeMs;

    // 1. Constant-velocity prediction of every live track.
    for (const t of tracks) {
      t.px = t.x + t.vx * fixIntervalS;
      t.pz = t.z + t.vz * fixIntervalS;
    }

    // 2. Convert detections to the ego-frame Cartesian plane and validate.
    const measurements = frame.detections.map((d, index) => {
      if (!d || !finite(d.rangeM, 0, 1000) || !finite(d.azimuthRad, -Math.PI, Math.PI)) fail('Invalid detection at index ' + index);
      const cart = toCartesian(d);
      return {
        index,
        rangeM: d.rangeM,
        azimuthRad: d.azimuthRad,
        x: cart.x,
        z: cart.z,
        radialClosingMps: Number.isFinite(d.radialClosingMps) ? d.radialClosingMps : null,
        objectId: typeof d.objectId === 'string' && d.objectId.length <= 64 ? d.objectId : null,
        kind: typeof d.kind === 'string' && d.kind.length <= 32 ? d.kind : null,
        matchedTrack: null
      };
    });

    // 3. Gated candidate pairs, deterministic greedy assignment. Candidate
    //    ordering (cost, trackId, detection index) resolves ties identically
    //    on every host.
    const candidates = [];
    for (const t of tracks) {
      for (const m of measurements) {
        const distance = Math.hypot(m.x - t.px, m.z - t.pz);
        if (distance > p.cartesianGateM) continue;
        if (Math.abs(m.rangeM - t.rangeM) > p.rangeGateM) continue;
        if (Math.abs(m.azimuthRad - t.azimuthRad) > p.azimuthGateRad) continue;
        candidates.push({cost: distance, trackId: t.trackId, detIndex: m.index});
      }
    }
    candidates.sort((a, b) => a.cost - b.cost || a.trackId - b.trackId || a.detIndex - b.detIndex);
    const takenTracks = new Set();
    const takenDets = new Set();
    for (const c of candidates) {
      if (takenTracks.has(c.trackId) || takenDets.has(c.detIndex)) continue;
      takenTracks.add(c.trackId);
      takenDets.add(c.detIndex);
      const t = tracks.find(tr => tr.trackId === c.trackId);
      const m = measurements[c.detIndex];
      m.matchedTrack = t.trackId;
      t.hits += 1;
      t.misses = 0;
      if (fixIntervalS > 0) {
        t.vx = (m.x - t.x) / fixIntervalS;
        t.vz = (m.z - t.z) / fixIntervalS;
      }
      t.x = m.x;
      t.z = m.z;
      t.rangeM = m.rangeM;
      t.azimuthRad = m.azimuthRad;
      t.lastTimeMs = frame.timeMs;
      if (m.objectId && !t.objectIds.includes(m.objectId)) t.objectIds.push(m.objectId);
      if (m.kind && !t.kinds.includes(m.kind)) t.kinds.push(m.kind);
    }

    // 4. Unmatched detections spawn tentative tracks (up to the live limit).
    for (const m of measurements) {
      if (m.matchedTrack !== null) continue;
      if (tracks.length >= TRACKER_LIMITS.maxTracks) fail('Tracker live-track limit exceeded; refuse rather than evict silently');
      tracks.push({
        trackId: 'track-' + nextTrackId++,
        confirmed: false,
        x: m.x, z: m.z, rangeM: m.rangeM, azimuthRad: m.azimuthRad,
        vx: 0, vz: 0,
        hits: 1, misses: 0,
        lastTimeMs: frame.timeMs,
        objectIds: m.objectId ? [m.objectId] : [],
        kinds: m.kind ? [m.kind] : []
      });
    }

    // 5. Coast and lifecycle: confirm on hit count, delete past coast frames.
    for (const t of tracks) {
      if (takenTracks.has(t.trackId)) continue;
      t.misses += 1;
    }
    for (const t of tracks) t.confirmed = t.confirmed || t.hits >= p.confirmHits;
    tracks = tracks.filter(t => t.misses <= p.coastFrames);

    return {
      timeMs: frame.timeMs,
      tracks: snapshotTracks(),
      assigned: measurements.filter(m => m.matchedTrack !== null).length,
      unassigned: measurements.filter(m => m.matchedTrack === null).length
    };
  }

  function snapshot() {
    return JSON.parse(JSON.stringify({
      schema: TRACKER_SCHEMA,
      sourceKind: 'simulated',
      frames,
      fixIntervalS,
      params: {...p},
      tracks: snapshotTracks(),
      limitations: [
        'Greedy gated assignment over simulated detections; not a Hungarian/JPDAP or Bayes filter',
        'Constant-velocity prediction over a caller-declared fix interval; no maneuver model',
        'Track confidence is hit/miss bookkeeping, not a physical perception-quality claim'
      ]
    }));
  }

  return Object.freeze({schema: TRACKER_SCHEMA, update, setFixInterval, snapshot});
}