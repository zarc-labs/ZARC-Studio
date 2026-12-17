/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Deterministic pseudo-random helpers shared by the W2-ENVIRONMENT modules.
   Every generator and scheduler derives its stream from an explicit integer
   seed so environment and weather products are byte-reproducible. These are
   educational fixtures; the streams are not cryptographically secure and are
   never a claim of physical randomness. */

/* FNV-1a style string hash folded to uint32. Stable across platforms. */
export function hashSeedText(text) {
  if (typeof text !== 'string' || !text.length) throw new Error('Seed text must be a non-empty string');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i) & 0xff;
    hash = Math.imul(hash, 0x01000193) >>> 0;
    hash ^= text.charCodeAt(i) >>> 8;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function admitSeed(seed) {
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Seed must be an integer in [0, 4294967295]');
  return seed;
}

/* mulberry32: small, fast, fully deterministic for a given uint32 seed. */
export function createSeededRandom(seed) {
  let state = admitSeed(seed) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    seed: () => state,
    next,
    range: (low, high) => low + (high - low) * next(),
    integer: (low, high) => low + Math.floor(next() * (high - low + 1)),
    pick: list => list[Math.floor(next() * list.length)]
  };
}

/* Integer-lattice hash for value noise. Deterministic for identical inputs;
   avoids any dependence on Math.random or platform float behaviour. */
export function latticeHash(seed, ix, iy) {
  let h = (seed >>> 0) ^ Math.imul(ix | 0, 0x27d4eb2d) ^ Math.imul(iy | 0, 0x85ebca77);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}