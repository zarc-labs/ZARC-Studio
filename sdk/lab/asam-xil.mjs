/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Owner decision 3 (docs/governance/owner-decisions-2026-12-17.md): SIM-031 is
   unblocked at DRAFT level. This module implements a draft-level virtual ASAM
   XIL-style test-equipment surface: bus measurement access over the bounded
   core Bus and deterministic acquisition triggers, exercised against the
   virtual bench (caller-supplied logical time, no wall clock). It is NOT an
   ASAM XIL implementation: no licensed tooling, no version pin, no conformance
   claim, and no real test-equipment transport exists. Unsupported equipment
   classes are refused with stated reasons. */
import { Bus, MAX_QUEUE } from '../core/bus.mjs';

export const XIL_SCHEMA = 'zarc-studio.virtual-xil-surface/1';
export const XIL_LIMITS = Object.freeze({
  channels: 16, samplesPerChannel: 1024, acquisitionLimit: 256,
  topicSuffixLength: 64,
});

const check = (ok, message) => { if (!ok) throw new TypeError('Virtual XIL surface: ' + message); };
const copy = value => JSON.parse(JSON.stringify(value));
const ident = value => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9._-]{0,63}$/.test(value);
const finite = (value, lo, hi) => typeof value === 'number' && Number.isFinite(value) && value >= lo && value <= hi;

// XIL-like equipment abstraction over the publicly documented structure:
// measurement channels with acquisition triggers. Only the virtual bench
// equipment classes below are admitted; everything else is refused honestly.
export const ADMITTED_EQUIPMENT = Object.freeze(['bus-measurement']);
export const REFUSED_EQUIPMENT = Object.freeze({
  oscilloscope: 'NOT_SUPPORTED in this virtual environment: no waveform digitiser transport exists',
  'can-interface': 'NOT_SUPPORTED here: physical CAN adapters belong to the excluded hardware tasks',
  'power-supply': 'NOT_SUPPORTED here: no supply hardware or driver exists',
  dmm: 'NOT_SUPPORTED here: no digital-multimeter transport exists',
});

/* A virtual bench publishes deterministic logical-time samples; the surface
   connects measurement channels to it through bounded bus topics. */
export function createVirtualXilSurface({ bench } = {}) {
  check(bench && typeof bench === 'object', 'A virtual bench with a deterministic step function is required');
  check(typeof bench.step === 'function', 'The virtual bench must expose a deterministic step function');
  const bus = new Bus({ queueLimit: MAX_QUEUE });
  const channels = new Map();

  const ensureTopic = channelId => {
    check(channelId.length <= XIL_LIMITS.topicSuffixLength, 'Channel id too long for a bus topic');
    return `xil.virtual.${channelId}`;
  };

  return Object.freeze({
    schema: XIL_SCHEMA,
    /* Open a bounded measurement channel. Unsupported equipment classes are
       refused with a stated reason (acceptance: a refusal is recorded). */
    openChannel({ id, equipment = 'bus-measurement' }) {
      check(ident(id), 'Invalid channel id');
      check(channels.size < XIL_LIMITS.channels, 'Channel budget exhausted');
      check(!channels.has(id), 'Channel already open: ' + id);
      if (Object.hasOwn(REFUSED_EQUIPMENT, equipment)) throw new TypeError('Virtual XIL surface: ' + REFUSED_EQUIPMENT[equipment]);
      check(ADMITTED_EQUIPMENT.includes(equipment), 'Unsupported equipment class: ' + String(equipment));
      const topic = ensureTopic(id);
      channels.set(id, { id, equipment, topic, samples: [], trigger: null, acquisitions: 0 });
      return copy({ id, equipment, topic, basis: 'VIRTUAL_BENCH_ONLY' });
    },
    closeChannel(id) {
      check(channels.has(id), 'Unknown channel: ' + String(id));
      channels.delete(id);
      return true;
    },
    /* Publish one deterministic logical-time sample into a channel's queue. */
    publishMeasurement({ id, timeMs, value }) {
      const channel = channels.get(id);
      check(channel, 'Unknown channel: ' + String(id));
      check(finite(timeMs, 0, Number.MAX_SAFE_INTEGER), 'Sample time must be non-negative logical milliseconds');
      check(finite(value, -1e9, 1e9), 'Sample value outside the virtual range');
      check(channel.samples.length < XIL_LIMITS.samplesPerChannel, 'Channel sample budget exhausted');
      channel.samples.push({ timeMs, value });
      bus.publish(channel.topic, { timeMs, value });
      return channel.samples.length;
    },
    /* Configure a bounded acquisition trigger for a channel. */
    configureAcquisition({ id, trigger }) {
      const channel = channels.get(id);
      check(channel, 'Unknown channel: ' + String(id));
      check(trigger && typeof trigger === 'object', 'Invalid trigger');
      const { kind = 'always', threshold = null, limit = 32 } = trigger;
      check(['always', 'above', 'below'].includes(kind), 'Unsupported trigger kind: ' + String(kind));
      check(Number.isSafeInteger(limit) && limit >= 1 && limit <= XIL_LIMITS.acquisitionLimit, 'Acquisition limit must be 1-' + XIL_LIMITS.acquisitionLimit);
      check(kind === 'always' ? threshold === null : finite(threshold, -1e9, 1e9), 'Threshold required for above/below triggers');
      channel.trigger = { kind, threshold, limit };
      return copy(channel.trigger);
    },
    /* Acquire: drain the bounded bus and collect samples satisfying the
       configured trigger up to the limit. Deterministic; no wall clock. */
    acquire({ id, stepBench = true }) {
      const channel = channels.get(id);
      check(channel, 'Unknown channel: ' + String(id));
      check(channel.trigger, 'No acquisition trigger configured for channel ' + id);
      if (stepBench) bench.step(); // advance the deterministic virtual bench once per acquisition
      const processed = bus.drain();
      const matches = sample => channel.trigger.kind === 'always' || (channel.trigger.kind === 'above' ? sample.value > channel.trigger.threshold : sample.value < channel.trigger.threshold);
      const captured = [];
      let truncated = false;
      for (const sample of channel.samples) {
        if (captured.length >= channel.trigger.limit) { truncated = true; break; }
        if (matches(sample)) captured.push(copy(sample));
      }
      channel.acquisitions += 1;
      return copy({ schema: 'zarc-studio.virtual-xil-acquisition/1', channel: id, trigger: copy(channel.trigger), captured, truncated, busDelivered: processed, basis: 'VIRTUAL_BENCH_ONLY', conformance: 'NONE' });
    },
    describe() {
      return copy({
        schema: XIL_SCHEMA, basis: 'VIRTUAL_BENCH_ONLY',
        channels: [...channels.keys()],
        admittedEquipment: [...ADMITTED_EQUIPMENT],
        refusedEquipment: Object.entries(REFUSED_EQUIPMENT).map(([equipment, reason]) => ({ equipment, reason })),
        conformance: 'NONE — draft-level virtual surface per owner decision 3; no ASAM XIL licence, version pin or conformance claim',
        acceptance: 'NOT RUN',
      });
    },
  });
}

/* Honest applicability record for the standards-applicability register. */
export function describeAsamXilSurface() {
  return copy({
    schema: 'zarc-studio.asam-xil-applicability/1',
    register: 'STD-024',
    draftLevel: true,
    conformance: 'NONE — no ASAM XIL conformance, certification or licence claim is made',
    implementation: ['lab/asam-xil.mjs'],
    structure: 'Test-equipment abstraction (measurement channels, acquisition triggers) over the bounded core Bus and a deterministic virtual bench, documented from the public XIL specification structure only.',
    limitations: [
      'No ASAM licence, version pin, provider selection or independent test-provider fixtures exist.',
      'Only the virtual bus-measurement equipment class is admitted; all other classes are refused.',
      'Formal conformance and independent certification remain NOT_ASSESSED.',
    ],
    refusedEquipment: Object.entries(REFUSED_EQUIPMENT).map(([equipment, reason]) => ({ equipment, reason })),
    acceptance: 'NOT RUN',
  });
}