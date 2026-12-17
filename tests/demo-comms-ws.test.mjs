/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* WS2 demo comms: WebSocket RFC 6455 transport tests — from-scratch server
   frame codec, native client exchange and raw masked client phase over real
   loopback TCP sockets. Every record is loopback-labelled; no network or
   physical claims. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  BASIS, ISOLATION, TRANSPORT_LABEL, SCHEMA, MAX_FRAME_BYTES, WS_OPCODES,
  encodeWsFrame, decodeWsFrame, encodeClosePayload, runDemoWsExchange
} from '../lab/demo-comms-ws.mjs';

test('frame codec round-trips unmasked and masked frames', () => {
  const payload = new TextEncoder().encode('zarc demo ws2');
  const plain = encodeWsFrame({opcode: WS_OPCODES.TEXT, payload});
  const decodedPlain = decodeWsFrame(plain, {requireMask: false});
  assert.equal(decodedPlain.opcode, WS_OPCODES.TEXT);
  assert.equal(new TextDecoder().decode(decodedPlain.payload), 'zarc demo ws2');
  const maskKey = new Uint8Array([0x01, 0x02, 0x03, 0x04]);
  const masked = encodeWsFrame({opcode: WS_OPCODES.BINARY, payload, mask: maskKey});
  const decodedMasked = decodeWsFrame(masked);
  assert.deepEqual([...decodedMasked.payload], [...payload]);
  // Mask bit set on the wire.
  assert.equal(masked[1] & 0x80, 0x80);
});

test('binary frame round-trips through encode/decode at max size', () => {
  const payload = new Uint8Array(MAX_FRAME_BYTES);
  for (let i = 0; i < payload.length; i++) payload[i] = i % 251;
  const frame = encodeWsFrame({opcode: WS_OPCODES.BINARY, payload});
  const decoded = decodeWsFrame(frame, {requireMask: false});
  assert.equal(decoded.payload.length, MAX_FRAME_BYTES);
  assert.deepEqual([...decoded.payload.slice(0, 32)], [...payload.slice(0, 32)]);
});

test('close payload carries a big-endian status code', () => {
  const close = encodeClosePayload(1000, 'bye');
  assert.equal(close[0], 0x03);
  assert.equal(close[1], 0xe8); // 1000
  assert.equal(new TextDecoder().decode(close.subarray(2)), 'bye');
});

test('native + raw client exchange echoes payloads and completes the close handshake', async () => {
  const text = JSON.stringify({scenario: 'acc-leading-deceleration', seed: 20261216});
  const binary = new TextEncoder().encode(text);
  const result = await runDemoWsExchange({payloads: {text, binary}});
  assert.equal(result.schema, SCHEMA);
  assert.equal(result.basis, BASIS);
  assert.equal(result.isolation, ISOLATION);
  assert.equal(result.label, TRANSPORT_LABEL);
  assert.equal(result.phase1NativeClient.textEchoVerified, true);
  assert.equal(result.phase1NativeClient.binaryEchoVerified, true);
  assert.equal(result.phase1NativeClient.closeCode, 1000);
  assert.equal(result.phase1NativeClient.closeHandshakeVerified, true);
  assert.equal(result.phase2RawClient.handshakeVerified, true);
  assert.equal(result.phase2RawClient.pingPongVerified, true);
  assert.equal(result.phase2RawClient.textEchoVerified, true);
  assert.equal(result.phase2RawClient.closeHandshakeVerified, true);
  assert.equal(result.acceptance, 'NOT RUN');
});

test('exchange digests are deterministic across repeated runs', async () => {
  const payloads = {text: 'determinism probe', binary: new Uint8Array([1, 2, 3, 4])};
  const a = await runDemoWsExchange({payloads});
  const b = await runDemoWsExchange({payloads});
  assert.equal(a.serverEventDigestSha256, b.serverEventDigestSha256);
  assert.equal(a.phase1NativeClient.textPayloadSha256, b.phase1NativeClient.textPayloadSha256);
  assert.equal(a.phase1NativeClient.binaryPayloadSha256, b.phase1NativeClient.binaryPayloadSha256);
  assert.equal(a.serverEvents, b.serverEvents);
});