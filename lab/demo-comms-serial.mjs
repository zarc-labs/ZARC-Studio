// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Serial transport fixture for the integrated demo environment (mission §C,
// workstream WS2): a serial-over-TCP loopback fixture with genuine 8N1 framing
// (start bit 0, 8 data bits LSB-first, stop bit 1) and a deterministic baud
// timing model. FIXTURE-GRADE ONLY: this is never a physical serial port, never
// a UART, and carries no physical or measured-timing claims. The TCP leg is a
// real loopback socket on 127.0.0.1 used to move the framed bitstream.
import {createServer, connect} from 'node:net';
import {expect, CODES} from '../core/errors.mjs';

export const BASIS = 'simulated';
export const ISOLATION = 'VIRTUAL-ONLY';
export const TRANSPORT_LABEL = 'serial-over-tcp-fixture';
export const SCHEMA = 'zarc-studio.demo-comms-serial/1';

export const SERIAL_DATA_BITS = 8;
export const SERIAL_PARITY = 'none';
export const SERIAL_STOP_BITS = 1;
export const BITS_PER_BYTE_8N1 = SERIAL_STOP_BITS + SERIAL_DATA_BITS + 1; // start + 8 data + stop

const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error('Serial fixture timeout: ' + label)), ms);
    timer.unref?.();
  })
]);

/** Pack bytes into an 8N1 bitstream: per byte → [start=0, d0..d7 LSB-first, stop=1]. */
export function pack8N1(bytes) {
  expect(bytes instanceof Uint8Array, CODES.INVALID_INPUT, 'Serial payload must be bytes');
  expect(bytes.length >= 1 && bytes.length <= 4096, CODES.INVALID_INPUT, 'Serial payload size out of bounded range');
  const bits = new Uint8Array(bytes.length * BITS_PER_BYTE_8N1);
  for (let i = 0; i < bytes.length; i++) {
    const base = i * BITS_PER_BYTE_8N1;
    bits[base] = 0; // start bit
    for (let d = 0; d < SERIAL_DATA_BITS; d++) bits[base + 1 + d] = (bytes[i] >>> d) & 1; // LSB-first
    bits[base + BITS_PER_BYTE_8N1 - 1] = 1; // stop bit
  }
  return bits;
}

/** Unpack an 8N1 bitstream back to bytes, verifying every start/stop bit. */
export function unpack8N1(bits, byteCount) {
  expect(bits instanceof Uint8Array, CODES.INVALID_INPUT, 'Serial bitstream must be bytes');
  expect(Number.isInteger(byteCount) && byteCount >= 1, CODES.INVALID_INPUT, 'Invalid serial byte count');
  expect(bits.length === byteCount * BITS_PER_BYTE_8N1, CODES.INVALID_INPUT, 'Serial bitstream length mismatch');
  const out = new Uint8Array(byteCount);
  for (let i = 0; i < byteCount; i++) {
    const base = i * BITS_PER_BYTE_8N1;
    expect(bits[base] === 0, CODES.INVALID_INPUT, 'Serial start bit violation at byte ' + i);
    expect(bits[base + BITS_PER_BYTE_8N1 - 1] === 1, CODES.INVALID_INPUT, 'Serial stop bit violation at byte ' + i);
    let value = 0;
    for (let d = 0; d < SERIAL_DATA_BITS; d++) value |= bits[base + 1 + d] << d;
    out[i] = value;
  }
  return out;
}

/** Deterministic baud timing model: duration derived from the bit count only. */
export function baudTimingModel({baud = 115200, byteCount}) {
  expect(Number.isSafeInteger(baud) && baud >= 300 && baud <= 4000000, CODES.INVALID_INPUT, 'Invalid baud rate');
  expect(Number.isSafeInteger(byteCount) && byteCount >= 1 && byteCount <= 4096, CODES.INVALID_INPUT, 'Invalid serial byte count');
  const bitCount = byteCount * BITS_PER_BYTE_8N1;
  const durationNs = BigInt(bitCount) * 1_000_000_000n / BigInt(baud);
  return Object.freeze({
    baud,
    framing: '8N1',
    bitCount,
    durationNs: durationNs.toString(),
    durationMs: Number(durationNs) / 1e6,
    label: 'modeled-not-measured',
    note: 'Deterministic baud timing model; not a measured transfer time and not a physical UART claim.'
  });
}

/** Serialize a bitstream into whole bytes for TCP carriage (MSB-first padding). */
export function bitstreamToBytes(bits) {
  const byteCount = Math.ceil(bits.length / 8);
  const out = new Uint8Array(byteCount);
  for (let i = 0; i < bits.length; i++) if (bits[i]) out[i >>> 3] |= 0x80 >>> (i & 7);
  return out;
}

/** Recover the bitstream from its byte carriage using the declared bit count. */
export function bytesToBitstream(bytes, bitCount) {
  expect(Number.isSafeInteger(bitCount) && bitCount >= 1, CODES.INVALID_INPUT, 'Invalid bit count');
  const out = new Uint8Array(bitCount);
  for (let i = 0; i < bitCount; i++) out[i] = (bytes[i >>> 3] >>> (7 - (i & 7))) & 1;
  return out;
}

/**
 * Serial-over-TCP fixture endpoint: accepts a length-prefixed framed bitstream,
 * re-frames it with genuine 8N1 decoding, and echoes the re-framed bitstream
 * back with the same length prefix. Real loopback TCP; fixture semantics only.
 */
export function createSerialTcpFixture({timeoutMs = 5000} = {}) {
  expect(Number.isSafeInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30000, CODES.INVALID_INPUT, 'Invalid fixture timeout');
  const events = [];
  let sequence = 0;
  const server = createServer(socket => {
    let buffer = Buffer.alloc(0);
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        if (buffer.length < 4) break;
        const length = buffer.readUInt32BE(0);
        if (length > 65536) { socket.destroy(); return; }
        if (buffer.length < 4 + length) break;
        const payload = buffer.subarray(4, 4 + length);
        buffer = Buffer.from(buffer.subarray(4 + length));
        // Genuine 8N1 re-framing on the fixture endpoint.
        if (payload.length < 5) { socket.destroy(); return; }
        const bitCount = payload.readUInt32BE(0);
        if (bitCount % BITS_PER_BYTE_8N1 !== 0 || bitCount < BITS_PER_BYTE_8N1) { socket.destroy(); return; }
        let bytes;
        try {
          const bits = bytesToBitstream(new Uint8Array(payload.subarray(4)), bitCount);
          bytes = unpack8N1(bits, bitCount / BITS_PER_BYTE_8N1);
        } catch { socket.destroy(); return; }
        const reframed = bitstreamToBytes(pack8N1(bytes));
        const out = Buffer.alloc(4 + 4 + reframed.length);
        out.writeUInt32BE(reframed.length, 0);
        out.writeUInt32BE(bitCount, 4);
        Buffer.from(reframed).copy(out, 8);
        events.push(Object.freeze({schema: SCHEMA, sequence: sequence++, event: 'reframe-echo', byteCount: bytes.length, bitCount}));
        socket.write(out);
      }
    });
    socket.on('error', () => socket.destroy());
  });
  const listen = () => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
  const close = () => new Promise(resolve => {
    server.closeAllConnections?.();
    server.close(() => resolve());
  });
  return Object.freeze({listen, close, log: () => events.map(e => ({...e}))});
}

/**
 * Deterministic fixture exchange: pack bytes into an 8N1 bitstream, carry it
 * over the real loopback TCP fixture, re-frame at the endpoint, verify the
 * round-trip byte identity and the modeled baud timing.
 */
export async function runSerialFixtureExchange({payload, baud = 115200, timeoutMs = 5000} = {}) {
  const bytes = payload instanceof Uint8Array ? payload : new TextEncoder().encode(String(payload ?? ''));
  const fixture = createSerialTcpFixture({timeoutMs});
  const port = await fixture.listen();
  try {
    const bits = pack8N1(bytes);
    const carriage = bitstreamToBytes(bits);
    const request = Buffer.alloc(8 + carriage.length);
    request.writeUInt32BE(4 + carriage.length, 0);
    request.writeUInt32BE(bits.length, 4);
    Buffer.from(carriage).copy(request, 8);
    const response = await withTimeout(new Promise((resolve, reject) => {
      const socket = connect(port, '127.0.0.1');
      let buffer = Buffer.alloc(0);
      socket.on('error', reject);
      socket.on('connect', () => socket.write(request));
      socket.on('data', chunk => {
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length < 8) return;
        const length = buffer.readUInt32BE(0);
        if (buffer.length < 8 + length) return;
        const payloadBytes = new Uint8Array(buffer.subarray(8, 8 + length));
        const bitCount = buffer.readUInt32BE(4);
        socket.destroy();
        resolve({payloadBytes, bitCount});
      });
    }), timeoutMs, 'echo');
    const echoedBits = bytesToBitstream(response.payloadBytes, response.bitCount);
    const echoedBytes = unpack8N1(echoedBits, response.bitCount / BITS_PER_BYTE_8N1);
    const identical = echoedBytes.length === bytes.length && echoedBytes.every((b, i) => b === bytes[i]);
    expect(identical, CODES.INTERNAL, 'Serial fixture round-trip mismatch');
    const timing = baudTimingModel({baud, byteCount: bytes.length});
    return Object.freeze({
      schema: SCHEMA,
      transport: TRANSPORT_LABEL,
      label: TRANSPORT_LABEL,
      basis: BASIS,
      isolation: ISOLATION,
      fixtureGrade: true,
      physicalPort: false,
      framing: '8N1',
      parity: SERIAL_PARITY,
      byteCount: bytes.length,
      bitCount: bits.length,
      roundTripIdentical: identical,
      timingModel: timing,
      fixtureEvents: fixture.log().length,
      acceptance: 'NOT RUN',
      note: 'Fixture-grade serial emulation over a real loopback TCP socket; never a physical port; timing is modeled, not measured.'
    });
  } finally {
    await fixture.close();
  }
}