/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Owner decision 10 (docs/governance/owner-decisions-2026-12-17.md): DAT-020
   adopts a synthetic representative dataset protocol. This module generates
   deterministic, multi-megabyte synthetic signal datasets in the shape the
   Studio measurement/analysis surfaces consume (signal definitions plus
   columnar sample series). No customer or OEM data is used and nothing here
   is reference-hardware qualification (PER-001 stays open). The generator is
   pure data and rules: no filesystem, no clock, no randomness beyond the
   declared seed, so the same inputs reproduce the exact same dataset. */

export const DATASET_SCHEMA = 'zarc-studio.large-signal-dataset/1';
export const DATASET_LIMITS = Object.freeze({
  signals: 256, samples: 100000, rateHz: [1, 10000], seedMax: 0xffffffff,
  maxTextBytes: 64 * 1024 * 1024,
});

const check = (ok, message) => { if (!ok) throw new TypeError('Large dataset generator: ' + message); };
const finite = (value, lo, hi) => typeof value === 'number' && Number.isFinite(value) && value >= lo && value <= hi;

// Deterministic LCG (the same generator the W3 performance workloads use), so
// every run with the same seed replays the identical dataset byte for byte.
export function datasetRandom(seed) {
  let state = seed >>> 0;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 0x100000000;
}

/* Generate a representative large automotive signal dataset. Signals cycle
   through documented synthetic waveform families (smooth engine-speed-like,
   temperature-like, boolean-ish duty and stepped counter) with LCG noise, so
   the dataset is representative of multi-signal log shape without claiming to
   be measured vehicle data. */
export function generateSignalDataset({ signals = 32, samples = 8192, seed = 1, rateHz = 100 } = {}) {
  check(Number.isSafeInteger(signals) && signals >= 1 && signals <= DATASET_LIMITS.signals, 'Signal count must be 1-' + DATASET_LIMITS.signals);
  check(Number.isSafeInteger(samples) && samples >= 4 && samples <= DATASET_LIMITS.samples, 'Sample count must be 4-' + DATASET_LIMITS.samples);
  check(Number.isSafeInteger(seed) && seed >= 0 && seed <= DATASET_LIMITS.seedMax, 'Seed must be a uint32');
  check(Array.isArray(DATASET_LIMITS.rateHz) && finite(rateHz, DATASET_LIMITS.rateHz[0], DATASET_LIMITS.rateHz[1]), 'Rate must be 1-' + DATASET_LIMITS.rateHz[1] + ' Hz');

  const families = [
    { name: 'engine-speed', unit: 'rpm', min: 0, max: 8000, wave: (t, p) => 3000 + 1500 * Math.sin(2 * Math.PI * p * t) },
    { name: 'coolant-temp', unit: 'degC', min: -40, max: 150, wave: (t, p) => 85 + 10 * Math.sin(2 * Math.PI * p * t / 8) },
    { name: 'vehicle-speed', unit: 'km/h', min: 0, max: 260, wave: (t, p) => 120 + 60 * Math.sin(2 * Math.PI * p * t / 4) },
    { name: 'battery-current', unit: 'A', min: -300, max: 300, wave: (t, p) => 40 * Math.cos(2 * Math.PI * p * t * 2) },
  ];
  const definitions = [];
  for (let index = 0; index < signals; index++) {
    const family = families[index % families.length];
    definitions.push({
      id: `synthetic.${family.name}.${String(index).padStart(3, '0')}`,
      family: family.name,
      unit: family.unit,
      min: family.min,
      max: family.max,
      phase: (index % 7) / 7,
      noiseAmplitude: (index % 5) * 2,
    });
  }
  const random = datasetRandom(seed);
  const dt = 1 / rateHz;
  const columns = definitions.map(definition => {
    const values = new Array(samples);
    for (let sample = 0; sample < samples; sample++) {
      const t = sample * dt;
      const base = families.find(family => family.name === definition.family).wave(t + definition.phase, 0.5);
      const noise = (random() - 0.5) * 2 * definition.noiseAmplitude;
      const value = Math.min(definition.max, Math.max(definition.min, base + noise));
      values[sample] = Math.round(value * 1000) / 1000;
    }
    return values;
  });
  const dataset = {
    schema: DATASET_SCHEMA,
    basis: 'SYNTHETIC_REPRESENTATIVE_DATASET',
    conformance: 'NONE — generated data per owner decision 10; not measured vehicle data and not reference-hardware qualification',
    seed, rateHz, sampleCount: samples, signalCount: definitions.length,
    definitions,
    columns,
    limitations: [
      'Synthetic waveform families with deterministic LCG noise; no customer or OEM data.',
      'Multi-megabyte scale is documented by estimatedDatasetBytes, never claimed as measured volume.',
      'Performance results over this dataset are measured-in-this-environment host observations only.',
    ],
  };
  check(estimatedDatasetBytes(dataset) <= DATASET_LIMITS.maxTextBytes, 'Dataset exceeds the admitted text-size bound');
  return dataset;
}

/* Canonical serialized byte estimate: the exact JSON text the measurement and
   analysis surfaces would consume. */
export function estimatedDatasetBytes(dataset) {
  check(dataset && dataset.schema === DATASET_SCHEMA && Array.isArray(dataset.columns), 'Invalid dataset');
  let bytes = JSON.stringify(dataset.definitions).length + 64;
  for (const column of dataset.columns) {
    bytes += column.length * 9; // a rounded sample plus separator, conservative
  }
  return bytes;
}

/* Per-signal descriptive statistics consumed by the analysis legs. Bounded and
   deterministic; no interpolation or inferred semantics. */
export function datasetSignalStatistics(dataset) {
  check(dataset && dataset.schema === DATASET_SCHEMA && Array.isArray(dataset.columns), 'Invalid dataset');
  return dataset.columns.map((column, index) => {
    let min = Infinity, max = -Infinity, sum = 0;
    for (const value of column) { min = Math.min(min, value); max = Math.max(max, value); sum += value; }
    return {
      id: dataset.definitions[index].id,
      samples: column.length,
      min, max,
      mean: sum / column.length,
    };
  });
}