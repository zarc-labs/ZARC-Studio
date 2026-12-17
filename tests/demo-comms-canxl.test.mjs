/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* WS2 demo comms: CAN XL transport tests — the ABI record codec mirrors ZARC
   communication_canxl.py (struct =IBBHI, XLF bit, <=2048 B payload) and the
   exchange runs over the admitted in-process loopback transport. Every record
   is labelled simulated/loopback; no physical bus or timing claims. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  BASIS, ISOLATION, TRANSPORT_LABEL, SCHEMA, CANXL_HEADER_SIZE, CANXL_XLF,
  CANXL_MAX_DATA, CANXL_MAX_PRIORITY, encodeCanXlFrame, decodeCanXlFrame,
  runCanXlLoopbackExchange
} from '../lab/demo-comms-canxl.mjs';

test('encode/decode round-trips at the full ZARC exchange sizes', () => {
  for (const size of [1, 64, CANXL_MAX_DATA]) {
    const data = new Uint8Array(size);
    for (let i = 0; i < size; i++) data[i] = (i * 7) % 256;
    const encoded = encodeCanXlFrame({priority: 0x321, sdt: 0, acceptance: 0x1234, data});
    assert.equal(encoded.length, CANXL_HEADER_SIZE + size);
    const decoded = decodeCanXlFrame(encoded);
    assert.equal(decoded.priority, 0x321);
    assert.equal(decoded.sdt, 0);
    assert.equal(decoded.acceptance, 0x1234);
    assert.equal(decoded.data.length, size);
    assert.deepEqual([...decoded.data], [...data]);
  }
});

test('header layout matches the ZARC =IBBHI ABI record', () => {
  const data = new Uint8Array([0xab]);
  const encoded = encodeCanXlFrame({priority: 0x321, sdt: 2, acceptance: 0x12345678, data});
  const view = Buffer.from(encoded);
  assert.equal(view.readUInt32LE(0), 0x321); // priority
  assert.equal(view.readUInt8(4), CANXL_XLF); // XLF flag
  assert.equal(view.readUInt8(5), 2); // sdt
  assert.equal(view.readUInt16LE(6), 1); // length
  assert.equal(view.readUInt32LE(8), 0x12345678); // acceptance
  assert.deepEqual([...encoded.subarray(12)], [0xab]);
});

test('codec rejects invalid frames', () => {
  const data = new Uint8Array(4);
  const good = encodeCanXlFrame({priority: 0x10, sdt: 0, acceptance: 1, data});
  const brokenFlags = Buffer.from(good); brokenFlags[4] = 0x00; // XLF cleared
  assert.throws(() => decodeCanXlFrame(brokenFlags));
  const brokenPriority = Buffer.from(good); brokenPriority.writeUInt32LE(CANXL_MAX_PRIORITY + 1, 0);
  assert.throws(() => decodeCanXlFrame(brokenPriority));
  assert.throws(() => decodeCanXlFrame(new Uint8Array(5))); // truncated header
  assert.throws(() => encodeCanXlFrame({priority: 0x10, sdt: 0, acceptance: 1, data: new Uint8Array(CANXL_MAX_DATA + 1)}));
});

test('loopback exchange covers the payload size ladder and is deterministic', () => {
  const result = runCanXlLoopbackExchange({payloadSizes: [1, 64, CANXL_MAX_DATA], priority: 0x321, acceptance: 0x1234});
  assert.equal(result.schema, SCHEMA);
  assert.equal(result.label, TRANSPORT_LABEL);
  assert.equal(result.basis, BASIS);
  assert.equal(result.isolation, ISOLATION);
  assert.equal(result.physicalTiming, 'NOT ASSERTED');
  assert.equal(result.acceptance, 'NOT RUN');
  assert.equal(result.exchanges.length, 3);
  for (const exchange of result.exchanges) assert.equal(exchange.roundTripIdentical, true);
  const repeat = runCanXlLoopbackExchange({payloadSizes: [1, 64, CANXL_MAX_DATA], priority: 0x321, acceptance: 0x1234});
  assert.deepEqual(result.exchanges.map(x => x.recordSha256), repeat.exchanges.map(x => x.recordSha256));
  assert.equal(result.transportLogSha256, repeat.transportLogSha256);
});