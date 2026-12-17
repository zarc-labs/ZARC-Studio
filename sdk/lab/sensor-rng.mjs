// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Deterministic per-sensor random streams for virtual sensor noise, dropout and
// fault simulation. Every stream is derived from the run seed plus a stable
// sensor identity, so the same seed and configuration always produce byte
// identical sensor output on every host. Simulation-only: these streams never
// represent measured noise statistics or a physical qualification.
import {CODES, expect} from '../core/errors.mjs';

const check = (condition, message) => expect(condition, CODES.INVALID_INPUT, message);

/** Stable 32-bit string hash (FNV-1a) used to bind a stream to its identity. */
export function hashStream(text) {
  check(typeof text === 'string' && text.length > 0 && text.length <= 256, 'Invalid stream identity');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Mulberry32 stream factory. createSensorRandom(seed, id) returns an isolated
 * deterministic stream; identical (seed, id) pairs always yield identical
 * sequences regardless of call order between sensors.
 */
export function createSensorRandom(seed, id) {
  check(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Seed must be uint32');
  let state = (seed ^ hashStream(String(id))) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = null;
  return {
    /** Uniform [0,1). */
    next,
    /** Uniform in [lo, hi). */
    range(lo, hi) { return lo + (hi - lo) * next(); },
    /** Integer in [lo, hi]. */
    integer(lo, hi) { return lo + Math.floor(next() * (hi - lo + 1)); },
    /** Standard normal via the deterministic Box-Muller transform. */
    gaussian(mean = 0, deviation = 1) {
      if (spare !== null) { const value = spare; spare = null; return mean + deviation * value; }
      let u = 0;
      while (u <= 1e-12) u = next();
      const v = next();
      const radius = Math.sqrt(-2 * Math.log(u));
      spare = radius * Math.sin(2 * Math.PI * v);
      return mean + deviation * (radius * Math.cos(2 * Math.PI * v));
    },
    /** True with probability p; used for dropout and fault injection. */
    chance(p) { return next() < p; }
  };
}