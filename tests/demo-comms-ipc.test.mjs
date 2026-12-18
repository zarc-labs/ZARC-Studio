/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* WS2 demo comms: OS-level IPC transport tests — Windows named pipes (or unix
   domain sockets), length-prefixed message framing, two-client relay proof.
   Real loopback IPC objects; simulated payloads only. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  BASIS, ISOLATION, TRANSPORT_LABEL, SCHEMA, MAX_IPC_MESSAGE_BYTES,
  ipcEndpointPath, encodeIpcMessage, decodeIpcMessages, runIpcExchange
} from '../lab/demo-comms-ipc.mjs';

test('endpoint paths follow the host platform', () => {
  const win = ipcEndpointPath({name: 'probe', platform: 'win32'});
  assert.equal(win.kind, 'windows-named-pipe');
  assert.match(win.path, /^\\\\\.\\pipe\\/);
  const unix = ipcEndpointPath({name: 'probe', platform: 'linux'});
  assert.equal(unix.kind, 'unix-domain-socket');
  assert.match(unix.path, /probe\.sock$/);
  assert.throws(() => ipcEndpointPath({name: 'bad name!', platform: 'win32'}));
});

test('length-prefixed message framing round-trips batches', () => {
  const messages = [new Uint8Array([1, 2, 3]), new Uint8Array([4, 5])];
  const framed = Buffer.concat(messages.map(encodeIpcMessage));
  const decoded = decodeIpcMessages(framed);
  assert.equal(decoded.messages.length, 2);
  assert.deepEqual([...decoded.messages[0]], [1, 2, 3]);
  assert.deepEqual([...decoded.messages[1]], [4, 5]);
  assert.throws(() => encodeIpcMessage(new Uint8Array(MAX_IPC_MESSAGE_BYTES + 1)));
  // Partial buffer yields no complete messages instead of throwing.
  const partial = decodeIpcMessages(framed.subarray(0, 3));
  assert.equal(partial.messages.length, 0);
});

test('two clients relay through the same OS IPC object', async () => {
  const messages = [new TextEncoder().encode('zarc demo ws2 ipc message one'), new Uint8Array([0xde, 0xad])];
  const result = await runIpcExchange({messages});
  assert.equal(result.schema, SCHEMA);
  assert.equal(result.label, TRANSPORT_LABEL);
  assert.equal(result.basis, BASIS);
  assert.equal(result.isolation, ISOLATION);
  assert.equal(result.messageCount, 2);
  assert.ok(['windows-named-pipe', 'unix-domain-socket'].includes(result.endpointKind));
  assert.equal(result.results.every(r => r.identical), true);
  assert.equal(result.results.some(r => r.client === 'B'), true, 'second-client relay proof required');
  assert.equal(result.acceptance, 'NOT RUN');
});

test('automatic exchanges do not share endpoints during concurrent runs', async () => {
  const messages = [new Uint8Array([1, 2, 3])];
  const results = await Promise.all(Array.from({length: 4}, () => runIpcExchange({messages})));
  for (const result of results) {
    assert.equal(result.messageCount, 1);
    assert.ok(result.results.every(entry => entry.identical));
    assert.equal(result.acceptance, 'NOT RUN');
  }
});
