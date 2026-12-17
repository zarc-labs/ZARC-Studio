// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Bounded time-synchronization transport for the integrated demo environment
// (mission §C / §28, workstream WS2): a PTP-style two-way time exchange over
// real UDP datagrams (node:dgram) on 127.0.0.1. HOST-CLOCK readings only —
// no PTP hardware-timestamp claims, no gPTP/802.1AS conformance claim, and no
// network-measurement claims. Deterministic packet structure; measured offsets
// are host-clock estimates that vary per run and are therefore never embedded
// in committed evidence (structure digests are embedded instead).
//
// Bounded message format (26 bytes, documented here):
//   u8 version(1) | u8 messageType | u16 domain | u32 seconds | u32 nanoseconds
//   (originTimestamp) | u16 sequenceId | i32 correctionField | u32 seconds2 |
//   u32 nanoseconds2 (receiveTimestamp)
// Message types: 0x0 SYNC, 0x1 FOLLOW_UP, 0xB DELAY_REQ, 0xC DELAY_RESP.
import {createSocket} from 'node:dgram';
import {createHash} from 'node:crypto';
import {expect, CODES} from '../core/errors.mjs';

export const BASIS = 'simulated';
export const ISOLATION = 'VIRTUAL-ONLY';
export const TRANSPORT_LABEL = 'host-clock-udp-loopback';
export const SCHEMA = 'zarc-studio.demo-comms-ptp/1';
export const CLOCK_SOURCE = 'host-clock';

export const PTP_MESSAGE_SIZE = 26;
export const PTP_VERSION = 1;
// Message-type values are this module's documented subset. The vocabulary names
// (SYNC / FOLLOW_UP / ANNOUNCE / DELAY_REQ / DELAY_RESP) follow IEEE 1588; the
// numeric values are NOT asserted to be IEEE 1588 wire values and no
// standards-conformance claim is made.
export const PTPMessageType = Object.freeze({SYNC: 0x0, FOLLOW_UP: 0x1, ANNOUNCE: 0x9, DELAY_REQ: 0xB, DELAY_RESP: 0xC});

const shaBytes = bytes => createHash('sha256').update(Buffer.from(bytes)).digest('hex');

/** Encode one bounded PTP-style message. */
export function encodePtpMessage({messageType, domain = 0, sequenceId = 0, correctionField = 0, originSeconds = 0, originNanoseconds = 0, receiveSeconds = 0, receiveNanoseconds = 0}) {
  expect(messageType === undefined || Object.values(PTPMessageType).includes(messageType), CODES.INVALID_INPUT, 'Invalid PTP message type');
  expect(Number.isSafeInteger(domain) && domain >= 0 && domain <= 255, CODES.INVALID_INPUT, 'Invalid PTP domain');
  expect(Number.isSafeInteger(sequenceId) && sequenceId >= 0 && sequenceId <= 0xFFFF, CODES.INVALID_INPUT, 'Invalid sequence id');
  const out = Buffer.alloc(PTP_MESSAGE_SIZE);
  out.writeUInt8(PTP_VERSION, 0);
  out.writeUInt8(messageType, 1);
  out.writeUInt16BE(domain, 2);
  out.writeUInt32BE(originSeconds >>> 0, 4);
  out.writeUInt32BE(originNanoseconds >>> 0, 8);
  out.writeUInt16BE(sequenceId, 12);
  out.writeInt32BE(correctionField | 0, 14);
  out.writeUInt32BE(receiveSeconds >>> 0, 18);
  out.writeUInt32BE(receiveNanoseconds >>> 0, 22);
  return new Uint8Array(out);
}

/** Decode one bounded PTP-style message. */
export function decodePtpMessage(raw) {
  const buffer = Buffer.from(raw ?? new Uint8Array(0));
  expect(buffer.length >= PTP_MESSAGE_SIZE, CODES.INVALID_INPUT, 'PTP message too short');
  const version = buffer.readUInt8(0);
  expect(version === PTP_VERSION, CODES.INVALID_INPUT, 'Unsupported PTP message version');
  return Object.freeze({
    version,
    messageType: buffer.readUInt8(1),
    domain: buffer.readUInt16BE(2),
    originSeconds: buffer.readUInt32BE(4),
    originNanoseconds: buffer.readUInt32BE(8),
    sequenceId: buffer.readUInt16BE(12),
    correctionField: buffer.readInt32BE(14),
    receiveSeconds: buffer.readUInt32BE(18),
    receiveNanoseconds: buffer.readUInt32BE(22)
  });
}

/** Host-clock reading as (seconds, nanoseconds) — explicitly the host clock. */
function hostClockReading() {
  const nowMs = Date.now();
  return {seconds: Math.floor(nowMs / 1000), nanoseconds: (nowMs % 1000) * 1e6, clockSource: CLOCK_SOURCE};
}

const delay = ms => new Promise(resolve => { const t = setTimeout(resolve, ms); t.unref?.(); });

const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error('PTP exchange timeout: ' + label)), ms);
    timer.unref?.();
  })
]);

/**
 * Deterministic bounded two-way exchange over real UDP: a grandmaster-style
 * endpoint answers DELAY_REQ with DELAY_RESP; the client runs SYNC + DELAY_REQ
 * rounds with a fixed interval. Returns packet-structure digests (timestamps
 * zeroed) plus host-clock offset estimates that are labelled and never
 * committed to evidence.
 */
export async function runPtpExchange({rounds = 4, intervalMs = 20, domain = 0, timeoutMs = 5000} = {}) {
  expect(Number.isSafeInteger(rounds) && rounds >= 1 && rounds <= 16, CODES.INVALID_INPUT, 'Invalid PTP round count');
  expect(Number.isSafeInteger(intervalMs) && intervalMs >= 1 && intervalMs <= 1000, CODES.INVALID_INPUT, 'Invalid PTP interval');
  expect(Number.isSafeInteger(domain) && domain >= 0 && domain <= 255, CODES.INVALID_INPUT, 'Invalid PTP domain');

  // Grandmaster-style endpoint: answers DELAY_REQ with DELAY_RESP carrying its
  // receive timestamp (host clock) and echoes the client's origin timestamp.
  const server = createSocket('udp4');
  const serverPort = await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.on('message', (msg, rinfo) => {
      let request;
      try { request = decodePtpMessage(Buffer.from(msg)); } catch { return; }
      if (request.messageType !== PTPMessageType.DELAY_REQ) return;
      const t3 = hostClockReading();
      const response = encodePtpMessage({
        messageType: PTPMessageType.DELAY_RESP,
        domain,
        sequenceId: request.sequenceId,
        originSeconds: request.originSeconds,
        originNanoseconds: request.originNanoseconds,
        receiveSeconds: t3.seconds,
        receiveNanoseconds: t3.nanoseconds
      });
      server.send(response, rinfo.port, rinfo.address);
    });
    server.bind(0, '127.0.0.1', () => resolve(server.address().port));
  });

  const client = createSocket('udp4');
  try {
    await new Promise((resolve, reject) => {
      client.once('error', reject);
      client.bind(0, '127.0.0.1', resolve);
    });
    const pending = new Map(); // sequenceId -> {resolve, t1}
    client.on('message', (msg) => {
      let response;
      try { response = decodePtpMessage(Buffer.from(msg)); } catch { return; }
      const entry = pending.get(response.sequenceId);
      if (entry) { entry.resolve(response); pending.delete(response.sequenceId); }
    });
    const exchanges = [];
    const structureDigests = [];
    for (let round = 0; round < rounds; round++) {
      const sequenceId = round + 1;
      // SYNC round: client records t1, sends SYNC with a fixed interval field.
      const t1 = hostClockReading();
      const sync = encodePtpMessage({messageType: PTPMessageType.SYNC, domain, sequenceId, originSeconds: t1.seconds, originNanoseconds: t1.nanoseconds});
      client.send(sync, serverPort, '127.0.0.1');
      // Two-way DELAY_REQ/DELAY_RESP round.
      const t3 = hostClockReading();
      const delayReq = encodePtpMessage({messageType: PTPMessageType.DELAY_REQ, domain, sequenceId, originSeconds: t3.seconds, originNanoseconds: t3.nanoseconds});
      const responsePromise = withTimeout(new Promise(resolve => {
        pending.set(sequenceId, {resolve, t1});
        client.send(delayReq, serverPort, '127.0.0.1');
      }), timeoutMs, 'delay_resp');
      const delayResp = await responsePromise;
      const t4 = hostClockReading();
      // Classic two-way estimates (host clock; labelled, never committed).
      const t1Ns = t1.seconds * 1e9 + t1.nanoseconds;
      const t3Ns = t3.seconds * 1e9 + t3.nanoseconds;
      const t2Ns = delayResp.originSeconds * 1e9 + delayResp.originNanoseconds;
      const t4Ns = t4.seconds * 1e9 + t4.nanoseconds;
      const offsetNs = ((t2Ns - t1Ns) + (t3Ns - t4Ns)) / 2;
      const delayNs = ((t2Ns - t1Ns) - (t3Ns - t4Ns));
      // Structure digest: identical bytes every run because timestamp fields are
      // zeroed; the real packet carries host-clock readings at run time.
      const structureSync = encodePtpMessage({messageType: PTPMessageType.SYNC, domain, sequenceId});
      const structureDelayReq = encodePtpMessage({messageType: PTPMessageType.DELAY_REQ, domain, sequenceId});
      const structureDelayResp = encodePtpMessage({messageType: PTPMessageType.DELAY_RESP, domain, sequenceId});
      structureDigests.push(shaBytes(new Uint8Array([...structureSync, ...structureDelayReq])) + ':' + shaBytes(structureDelayResp));
      exchanges.push(Object.freeze({
        round,
        sequenceId,
        intervalMs,
        offsetEstimateNs: String(Math.round(offsetNs)),
        delayEstimateNs: String(Math.round(delayNs)),
        estimateLabel: 'host-clock estimate; varies per run; not committed evidence; not a network measurement',
        delayRespVerified: delayResp.messageType === PTPMessageType.DELAY_RESP && delayResp.sequenceId === sequenceId
      }));
      if (round < rounds - 1) await delay(intervalMs);
    }
    return Object.freeze({
      schema: SCHEMA,
      transport: 'ptp-style-two-way-udp',
      label: TRANSPORT_LABEL,
      basis: BASIS,
      isolation: ISOLATION,
      clockSource: CLOCK_SOURCE,
      hardwareTimestamps: false,
      conformanceClaim: 'NONE — bounded PTP-style subset over real UDP datagrams; no gPTP/802.1AS claim',
      rounds,
      intervalMs,
      domain,
      exchanges: Object.freeze(exchanges),
      structureDigestSha256: shaBytes(new TextEncoder().encode(structureDigests.join('|'))),
      acceptance: 'NOT RUN',
      note: 'Real UDP loopback datagrams with host-clock readings; offset/delay estimates are labelled host-clock values excluded from committed evidence.'
    });
  } finally {
    client.close();
    server.close();
  }
}// ---------------------------------------------------------------------------
// IEEE 1588 vocabulary completion (mission §28, S28-14), bounded subset:
// Announce messages, two-step SYNC + FOLLOW_UP, a BMCA-lite best-master
// selection and a proportional-integral lock (servo) controller. Still
// host-clock UDP loopback: hardware timestamping stays BLOCKED-PHYSICAL and
// no gPTP/802.1AS or IEEE 1588 conformance is claimed.
// ---------------------------------------------------------------------------

export const PTP_LOCK_STATES = Object.freeze(['FREERUN', 'LOCKING', 'LOCKED', 'UNLOCKED']);

/** Bounded PTP-style lock (servo) controller: a proportional-integral filter
 * over per-round offset estimates. Pure and deterministic — identical offset
 * sequences produce identical corrections and state transitions. */
export function createPtpLockController({thresholdNs = 5000, holdRounds = 2, kp = 0.5, ki = 0.25, maxCorrectionNs = 5_000_000} = {}) {
  expect(Number.isSafeInteger(thresholdNs) && thresholdNs > 0, CODES.INVALID_INPUT, 'Invalid lock threshold');
  expect(Number.isSafeInteger(holdRounds) && holdRounds >= 1 && holdRounds <= 64, CODES.INVALID_INPUT, 'Invalid lock hold count');
  expect(typeof kp === 'number' && kp > 0 && kp <= 1, CODES.INVALID_INPUT, 'Invalid proportional gain');
  expect(typeof ki === 'number' && ki > 0 && ki <= 1, CODES.INVALID_INPUT, 'Invalid integral gain');
  expect(Number.isSafeInteger(maxCorrectionNs) && maxCorrectionNs > 0, CODES.INVALID_INPUT, 'Invalid correction bound');
  let state = 'FREERUN';
  let integralNs = 0;
  let correctionNs = 0;
  let withinCount = 0;
  const trace = [];
  return Object.freeze({
    get state() { return state; },
    get correctionNs() { return correctionNs; },
    step(offsetNs) {
      expect(Number.isFinite(offsetNs), CODES.INVALID_INPUT, 'Offset estimate must be finite');
      integralNs = Math.max(-maxCorrectionNs, Math.min(maxCorrectionNs, integralNs + ki * offsetNs));
      correctionNs = Math.max(-maxCorrectionNs, Math.min(maxCorrectionNs, Math.round(kp * offsetNs + integralNs)));
      const within = Math.abs(offsetNs) <= thresholdNs;
      withinCount = within ? withinCount + 1 : 0;
      if (state === 'LOCKED') {
        if (!within) { state = 'UNLOCKED'; withinCount = 0; }
      } else if (withinCount >= holdRounds) {
        state = 'LOCKED';
      } else if (withinCount >= 1) {
        state = 'LOCKING';
      }
      trace.push(Object.freeze({round: trace.length, offsetNs: String(Math.round(offsetNs)), correctionNs, state}));
      expect(trace.length <= 1024, CODES.LIMIT_EXCEEDED, 'Lock trace limit exceeded');
      return Object.freeze({offsetNs: String(Math.round(offsetNs)), correctionNs, state, withinThreshold: within});
    },
    trace: () => Object.freeze(trace.map(entry => ({...entry}))),
  });
}

/** BMCA-lite best-master selection over declared candidates (bounded subset of
 * the IEEE 1588 best-master clock algorithm: priority1, then clockClass, then
 * clock identity as a string tiebreak). Deterministic; no wire BMCA claim. */
export function selectBestGrandmaster(candidates) {
  expect(Array.isArray(candidates) && candidates.length >= 1 && candidates.length <= 16, CODES.INVALID_INPUT, 'Invalid candidate set');
  const normalized = candidates.map((candidate, index) => {
    expect(candidate && typeof candidate.clockIdentity === 'string' && candidate.clockIdentity.length > 0 && candidate.clockIdentity.length <= 64, CODES.INVALID_INPUT, 'Invalid clock identity');
    expect(Number.isSafeInteger(candidate.priority1) && candidate.priority1 >= 0 && candidate.priority1 <= 255, CODES.INVALID_INPUT, 'Invalid priority1');
    expect(Number.isSafeInteger(candidate.clockClass) && candidate.clockClass >= 0 && candidate.clockClass <= 255, CODES.INVALID_INPUT, 'Invalid clock class');
    return {...candidate, index};
  });
  const sorted = [...normalized].sort((a, b) =>
    a.priority1 - b.priority1 || a.clockClass - b.clockClass ||
    (a.clockIdentity < b.clockIdentity ? -1 : a.clockIdentity > b.clockIdentity ? 1 : a.index - b.index));
  return Object.freeze({schema: 'zarc-studio.ptp-bmca-lite/1', interpretation: 'bounded BMCA-lite selection; not a wire BMCA',
    selected: Object.freeze({clockIdentity: sorted[0].clockIdentity, priority1: sorted[0].priority1, clockClass: sorted[0].clockClass}),
    ranking: Object.freeze(sorted.map(c => Object.freeze({clockIdentity: c.clockIdentity, priority1: c.priority1, clockClass: c.clockClass})))});
}

/**
 * Two-step (SYNC + FOLLOW_UP) plus delay-measurement exchange in 1588
 * vocabulary over real UDP, with the lock controller serving the rounds.
 * All timestamps remain host-clock readings; offsets are labelled estimates
 * and are never committed to evidence.
 */
export async function runPtp1588Exchange({rounds = 4, intervalMs = 20, domain = 0, timeoutMs = 5000, lock = {}} = {}) {
  expect(Number.isSafeInteger(rounds) && rounds >= 1 && rounds <= 16, CODES.INVALID_INPUT, 'Invalid PTP round count');
  expect(Number.isSafeInteger(intervalMs) && intervalMs >= 1 && intervalMs <= 1000, CODES.INVALID_INPUT, 'Invalid PTP interval');
  expect(Number.isSafeInteger(domain) && domain >= 0 && domain <= 255, CODES.INVALID_INPUT, 'Invalid PTP domain');

  // Grandmaster-style endpoint: answers DELAY_REQ with DELAY_RESP and answers
  // SYNC with a two-step FOLLOW_UP carrying its precise host-clock origin.
  const server = createSocket('udp4');
  const serverPort = await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.on('message', (msg, rinfo) => {
      let request;
      try { request = decodePtpMessage(Buffer.from(msg)); } catch { return; }
      if (request.messageType === PTPMessageType.DELAY_REQ) {
        const t = hostClockReading();
        server.send(encodePtpMessage({messageType: PTPMessageType.DELAY_RESP, domain, sequenceId: request.sequenceId,
          originSeconds: request.originSeconds, originNanoseconds: request.originNanoseconds,
          receiveSeconds: t.seconds, receiveNanoseconds: t.nanoseconds}), rinfo.port, rinfo.address);
      } else if (request.messageType === PTPMessageType.SYNC) {
        // Two-step: the precise origin rides in the FOLLOW_UP, not the SYNC.
        const t = hostClockReading();
        server.send(encodePtpMessage({messageType: PTPMessageType.FOLLOW_UP, domain, sequenceId: request.sequenceId,
          originSeconds: t.seconds, originNanoseconds: t.nanoseconds}), rinfo.port, rinfo.address);
      }
    });
    server.bind(0, '127.0.0.1', () => resolve(server.address().port));
  });

  const client = createSocket('udp4');
  const servo = createPtpLockController(lock);
  try {
    await new Promise((resolve, reject) => { client.once('error', reject); client.bind(0, '127.0.0.1', resolve); });
    const pending = new Map();
    client.on('message', (msg) => {
      let response;
      try { response = decodePtpMessage(Buffer.from(msg)); } catch { return; }
      const entry = pending.get(response.sequenceId + ':' + response.messageType);
      if (entry) { entry.resolve(response); pending.delete(response.sequenceId + ':' + response.messageType); }
    });
    const sendAndWait = (bytes, key) => withTimeout(new Promise(resolve => {
      pending.set(key, {resolve});
      client.send(bytes, serverPort, '127.0.0.1');
    }), timeoutMs, key);

    // Announce phase: the grandmaster announces itself before any sync round.
    const announce = encodePtpMessage({messageType: PTPMessageType.ANNOUNCE, domain, sequenceId: 0});
    client.send(announce, serverPort, '127.0.0.1');
    const bmca = selectBestGrandmaster([{clockIdentity: 'zarc-demo-grandmaster', priority1: 128, clockClass: 248}]);

    const exchanges = [];
    const structureDigests = [];
    for (let round = 0; round < rounds; round++) {
      const sequenceId = round + 1;
      const t1 = hostClockReading();
      // Fire the SYNC; its precise origin arrives separately as FOLLOW_UP.
      client.send(encodePtpMessage({messageType: PTPMessageType.SYNC, domain, sequenceId, originSeconds: t1.seconds, originNanoseconds: t1.nanoseconds}), serverPort, '127.0.0.1');
      const followUp = await sendAndWait(encodePtpMessage({messageType: PTPMessageType.SYNC, domain, sequenceId}), sequenceId + ':' + PTPMessageType.FOLLOW_UP);
      expect(followUp.messageType === PTPMessageType.FOLLOW_UP, CODES.CONFLICT, 'Expected a FOLLOW_UP for the two-step SYNC');
      const t2 = hostClockReading();
      const t3 = hostClockReading();
      const delayResp = await sendAndWait(encodePtpMessage({messageType: PTPMessageType.DELAY_REQ, domain, sequenceId, originSeconds: t3.seconds, originNanoseconds: t3.nanoseconds}), sequenceId + ':' + PTPMessageType.DELAY_RESP);
      const t4 = hostClockReading();
      const t1Ns = t1.seconds * 1e9 + t1.nanoseconds;
      const t2Ns = t2.seconds * 1e9 + t2.nanoseconds;
      const t3Ns = t3.seconds * 1e9 + t3.nanoseconds;
      const t4Ns = t4.seconds * 1e9 + t4.nanoseconds;
      const followUpOriginNs = followUp.originSeconds * 1e9 + followUp.originNanoseconds;
      const serverProcessingNs = (delayResp.originSeconds * 1e9 + delayResp.originNanoseconds) - t3Ns;
      const delayNs = (t4Ns - t3Ns - serverProcessingNs) / 2;
      const offsetNs = (t2Ns - followUpOriginNs) - delayNs;
      const step = servo.step(offsetNs);
      structureDigests.push(shaBytes(encodePtpMessage({messageType: PTPMessageType.SYNC, domain, sequenceId})) + ':' +
        shaBytes(encodePtpMessage({messageType: PTPMessageType.FOLLOW_UP, domain, sequenceId})) + ':' +
        shaBytes(encodePtpMessage({messageType: PTPMessageType.DELAY_REQ, domain, sequenceId})));
      exchanges.push(Object.freeze({round, sequenceId, intervalMs,
        followUpVerified: followUp.messageType === PTPMessageType.FOLLOW_UP && followUp.sequenceId === sequenceId,
        delayRespVerified: delayResp.messageType === PTPMessageType.DELAY_RESP && delayResp.sequenceId === sequenceId,
        offsetEstimateNs: String(Math.round(offsetNs)), delayEstimateNs: String(Math.round(delayNs)),
        correctionNs: step.correctionNs, lockState: step.state,
        estimateLabel: 'host-clock estimate; varies per run; not committed evidence; not a network measurement'}));
      if (round < rounds - 1) await delay(intervalMs);
    }
    return Object.freeze({
      schema: 'zarc-studio.demo-comms-ptp-1588/1',
      transport: 'ptp-1588-vocabulary-two-step-udp',
      label: TRANSPORT_LABEL, basis: BASIS, isolation: ISOLATION, clockSource: CLOCK_SOURCE,
      hardwareTimestamps: false,
      conformanceClaim: 'NONE — bounded 1588 vocabulary (Announce/Sync/Follow_Up/Delay) over real UDP; no gPTP/802.1AS claim',
      rounds, intervalMs, domain,
      announce: Object.freeze({messageType: PTPMessageType.ANNOUNCE, bmca}),
      exchanges: Object.freeze(exchanges),
      lockState: servo.state,
      lockTrace: servo.trace(),
      structureDigestSha256: shaBytes(new TextEncoder().encode(structureDigests.join('|'))),
      acceptance: 'NOT RUN',
      note: 'Real UDP loopback with host-clock readings; lock state is a modelled servo outcome, not a physical synchronisation qualification.'
    });
  } finally {
    client.close();
    server.close();
  }
}