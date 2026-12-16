// SPDX-License-Identifier: MIT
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
export const PTPMessageType = Object.freeze({SYNC: 0x0, FOLLOW_UP: 0x1, DELAY_REQ: 0xB, DELAY_RESP: 0xC});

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
}