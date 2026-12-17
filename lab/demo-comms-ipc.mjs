// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// OS-level IPC transport for the integrated demo environment (mission §C,
// workstream WS2): real IPC via node:net — Windows named pipes
// (\\.\pipe\...) as the primary endpoint, Unix domain sockets where the host
// provides them. Length-prefixed message framing. Real OS IPC objects on the
// local host only; loopback semantics; simulated payloads; no cross-host or
// physical claims.
import {createServer, connect} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {unlinkSync, existsSync} from 'node:fs';
import {expect, CODES} from '../core/errors.mjs';

export const BASIS = 'simulated';
export const ISOLATION = 'VIRTUAL-ONLY';
export const TRANSPORT_LABEL = 'real-os-ipc-loopback';
export const SCHEMA = 'zarc-studio.demo-comms-ipc/1';
export const MAX_IPC_MESSAGE_BYTES = 65536;

/** Platform endpoint path: Windows named pipe primary; unix socket elsewhere. */
export function ipcEndpointPath({name = 'zarc-demo-ws2', platform = process.platform} = {}) {
  expect(typeof name === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(name), CODES.INVALID_INPUT, 'Invalid IPC endpoint name');
  if (platform === 'win32') return Object.freeze({kind: 'windows-named-pipe', path: '\\\\.\\pipe\\' + name});
  return Object.freeze({kind: 'unix-domain-socket', path: join(tmpdir(), name + '.sock')});
}

/** Encode one length-prefixed IPC message frame. */
export function encodeIpcMessage(payload) {
  const bytes = payload instanceof Uint8Array ? payload : new TextEncoder().encode(String(payload ?? ''));
  expect(bytes.length <= MAX_IPC_MESSAGE_BYTES, CODES.INVALID_INPUT, 'IPC message exceeds the bounded limit');
  const out = Buffer.alloc(4 + bytes.length);
  out.writeUInt32BE(bytes.length, 0);
  Buffer.from(bytes).copy(out, 4);
  return new Uint8Array(out);
}

/** Decode length-prefixed IPC message frames from a buffer; returns consumed offset. */
export function decodeIpcMessages(buffer, {offset = 0} = {}) {
  const messages = [];
  let cursor = offset;
  while (cursor + 4 <= buffer.length) {
    const length = buffer.readUInt32BE(cursor);
    expect(length <= MAX_IPC_MESSAGE_BYTES, CODES.INVALID_INPUT, 'IPC message exceeds the bounded limit');
    if (cursor + 4 + length > buffer.length) break;
    messages.push(new Uint8Array(buffer.subarray(cursor + 4, cursor + 4 + length)));
    cursor += 4 + length;
  }
  return {messages, nextOffset: cursor};
}

const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error('IPC exchange timeout: ' + label)), ms);
    timer.unref?.();
  })
]);

/**
 * Real IPC endpoint server on a named pipe (Windows) or unix domain socket.
 * Echoes every length-prefixed message back to its sender.
 */
export function createIpcServer({endpoint}) {
  expect(endpoint && typeof endpoint.path === 'string', CODES.INVALID_INPUT, 'Invalid IPC endpoint');
  if (endpoint.kind === 'unix-domain-socket' && existsSync(endpoint.path)) {
    try { unlinkSync(endpoint.path); } catch { /* stale socket; connect will fail loudly */ }
  }
  const events = [];
  let sequence = 0;
  const server = createServer(socket => {
    let buffer = Buffer.alloc(0);
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      const {messages, nextOffset} = decodeIpcMessages(buffer);
      if (nextOffset > 0) {
        buffer = Buffer.from(buffer.subarray(nextOffset));
        for (const message of messages) {
          events.push(Object.freeze({schema: SCHEMA, sequence: sequence++, event: 'message', length: message.length}));
          socket.write(encodeIpcMessage(message));
        }
      }
    });
    socket.on('error', () => socket.destroy());
  });
  const listen = () => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(endpoint.path, () => resolve(endpoint.path));
  });
  const close = () => new Promise(resolve => {
    server.closeAllConnections?.();
    server.close(() => {
      if (endpoint.kind === 'unix-domain-socket' && existsSync(endpoint.path)) {
        try { unlinkSync(endpoint.path); } catch { /* best effort */ }
      }
      resolve();
    });
  });
  return Object.freeze({listen, close, log: () => events.map(e => ({...e}))});
}

/** Connect a real IPC client to the endpoint. */
export function connectIpcClient({endpoint, timeoutMs = 5000} = {}) {
  expect(endpoint && typeof endpoint.path === 'string', CODES.INVALID_INPUT, 'Invalid IPC endpoint');
  expect(Number.isSafeInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30000, CODES.INVALID_INPUT, 'Invalid IPC timeout');
  const socket = connect(endpoint.path);
  const received = [];
  let buffer = Buffer.alloc(0);
  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    const {messages, nextOffset} = decodeIpcMessages(buffer);
    if (nextOffset > 0) {
      buffer = Buffer.from(buffer.subarray(nextOffset));
      received.push(...messages);
    }
  });
  socket.on('error', () => { /* surfaced through the exchange timeout */ });
  const send = payload => withTimeout(new Promise((resolve, reject) => {
    socket.write(encodeIpcMessage(payload), err => err ? reject(err) : resolve());
  }), timeoutMs, 'send');
  const nextMessage = (index = received.length) => withTimeout(new Promise(resolve => {
    const poll = () => {
      if (received.length > index) resolve(received[index]);
      else { const t = setTimeout(poll, 5); t.unref?.(); }
    };
    poll();
  }), timeoutMs, 'message');
  const close = () => new Promise(resolve => { socket.destroy(); resolve(); });
  return Object.freeze({send, nextMessage, close});
}

/**
 * Deterministic real-OS-IPC exchange: server endpoint + two clients; every
 * message round-trips through the OS IPC object (named pipe on Windows, unix
 * domain socket elsewhere) and is verified byte-identical.
 */
export async function runIpcExchange({messages, endpointName = 'zarc-demo-ws2', timeoutMs = 5000} = {}) {
  expect(Array.isArray(messages) && messages.length >= 1 && messages.length <= 16, CODES.INVALID_INPUT, 'Invalid IPC message batch');
  for (const message of messages) expect(message instanceof Uint8Array, CODES.INVALID_INPUT, 'IPC messages must be byte batches');
  const endpoint = ipcEndpointPath({name: endpointName});
  const server = createIpcServer({endpoint});
  await server.listen();
  try {
    const clientA = connectIpcClient({endpoint, timeoutMs});
    const clientB = connectIpcClient({endpoint, timeoutMs});
    const results = [];
    for (let i = 0; i < messages.length; i++) {
      await clientA.send(messages[i]);
      const echoed = await clientA.nextMessage(i);
      const identical = echoed.length === messages[i].length && echoed.every((b, j) => b === messages[i][j]);
      expect(identical, CODES.INTERNAL, 'IPC round-trip mismatch');
      // Relay proof: a second client sends through the same OS IPC object.
      if (i === 0) {
        await clientB.send(messages[0]);
        const echoedB = await clientB.nextMessage(0);
        expect(everyByte(echoedB, messages[0]), CODES.INTERNAL, 'IPC second-client round-trip mismatch');
        results.push({index: i, client: 'B', bytes: messages[i].length, identical: true});
      }
      results.push({index: i, client: 'A', bytes: messages[i].length, identical: true});
    }
    await clientA.close();
    await clientB.close();
    const serverLog = server.log();
    return Object.freeze({
      schema: SCHEMA,
      transport: 'node-net-ipc',
      endpointKind: endpoint.kind,
      label: TRANSPORT_LABEL,
      basis: BASIS,
      isolation: ISOLATION,
      messageCount: messages.length,
      results: Object.freeze(results),
      serverEvents: serverLog.length,
      acceptance: 'NOT RUN',
      note: 'Real OS-level IPC object on the local host (named pipe / unix domain socket); loopback semantics; simulated payloads.'
    });
  } finally {
    await server.close();
  }
}

const everyByte = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);