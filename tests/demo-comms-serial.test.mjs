/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* WS2 demo comms: serial transport tests — genuine 8N1 bit framing plus a
   deterministic baud timing model, carried over a serial-over-TCP fixture.
   Fixture-grade only: never a physical port; timing modeled, never measured. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  BASIS, ISOLATION, TRANSPORT_LABEL, SCHEMA, BITS_PER_BYTE_8N1,
  pack8N1, unpack8N1, baudTimingModel, bitstreamToBytes, bytesToBitstream,
  runSerialFixtureExchange
} from '../lab/demo-comms-serial.mjs';

test('8N1 packing emits start-0 / LSB-first data / stop-1 per byte', () => {
  const bits = pack8N1(new Uint8Array([0x00, 0xff]));
  assert.equal(bits.length, 2 * BITS_PER_BYTE_8N1);
  // Byte 0x00: start 0, eight 0s, stop 1.
  assert.deepEqual([...bits.slice(0, 10)], [0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  // Byte 0xff: start 0, eight 1s, stop 1.
  assert.deepEqual([...bits.slice(10, 20)], [0, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  const restored = unpack8N1(bits, 2);
  assert.deepEqual([...restored], [0x00, 0xff]);
});

test('carriage bitstream conversion round-trips arbitrary bytes', () => {
  const payload = new Uint8Array([0x5a, 0xc3, 0x00, 0x7f, 0x80]);
  const bits = pack8N1(payload);
  const carriage = bitstreamToBytes(bits);
  const back = bytesToBitstream(carriage, bits.length);
  assert.deepEqual([...back], [...bits]);
  assert.deepEqual([...unpack8N1(back, payload.length)], [...payload]);
});

test('baud timing model is deterministic and labelled modeled-not-measured', () => {
  const a = baudTimingModel({baud: 115200, byteCount: 10});
  const b = baudTimingModel({baud: 115200, byteCount: 10});
  assert.deepEqual(a, b);
  assert.equal(a.framing, '8N1');
  assert.equal(a.bitCount, 10 * BITS_PER_BYTE_8N1);
  assert.equal(a.label, 'modeled-not-measured');
});

test('serial-over-TCP fixture round-trips a payload end to end', async () => {
  const payload = new TextEncoder().encode('zarc demo ws2 serial fixture payload');
  const result = await runSerialFixtureExchange({payload});
  assert.equal(result.schema, SCHEMA);
  assert.equal(result.label, TRANSPORT_LABEL);
  assert.equal(result.basis, BASIS);
  assert.equal(result.isolation, ISOLATION);
  assert.equal(result.fixtureGrade, true);
  assert.equal(result.physicalPort, false);
  assert.equal(result.framing, '8N1');
  assert.equal(result.roundTripIdentical, true);
  assert.equal(result.byteCount, payload.length);
  assert.equal(result.bitCount, payload.length * BITS_PER_BYTE_8N1);
  assert.equal(result.acceptance, 'NOT RUN');
});