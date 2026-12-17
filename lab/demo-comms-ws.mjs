// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WebSocket transport for the integrated demo environment (mission §C, workstream
// WS2): a native globalThis.WebSocket client plus a from-scratch RFC 6455 server
// over node:http upgrade (frame masking, opcode handling, close handshake,
// ping/pong). Real loopback TCP sockets on 127.0.0.1 only; every payload is
// simulated sensor-derived data. No physical, remote or network-measurement
// claims. Bounded demo subset: single-frame messages up to MAX_FRAME_BYTES.
import {createServer} from 'node:http';
import {connect} from 'node:net';
import {createHash} from 'node:crypto';
import {expect, CODES} from '../core/errors.mjs';

export const BASIS = 'simulated';
export const ISOLATION = 'VIRTUAL-ONLY';
export const TRANSPORT_LABEL = 'loopback-real-sockets';
export const SCHEMA = 'zarc-studio.demo-comms-ws/1';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
export const MAX_FRAME_BYTES = 65536;

export const WS_OPCODES = Object.freeze({CONTINUATION: 0x0, TEXT: 0x1, BINARY: 0x2, CLOSE: 0x8, PING: 0x9, PONG: 0xA});

const sha = value => createHash('sha256').update(value).digest('hex');

/** RFC 6455 §5.2 frame encoder. Client frames MUST be masked; server frames are not. */
export function encodeWsFrame({opcode = WS_OPCODES.TEXT, payload = new Uint8Array(0), mask = false, fin = true} = {}) {
  expect(Number.isInteger(opcode) && opcode >= 0 && opcode <= 0xF, CODES.INVALID_INPUT, 'Invalid opcode');
  const bytes = payload instanceof Uint8Array ? payload : new TextEncoder().encode(String(payload));
  expect(bytes.length <= MAX_FRAME_BYTES, CODES.INVALID_INPUT, 'Payload exceeds the bounded frame limit');
  const length = bytes.length;
  let lengthBytes = [];
  let lengthField = length;
  if (length < 126) lengthField = length;
  else if (length < 65536) { lengthField = 126; lengthBytes = [(length >>> 8) & 0xFF, length & 0xFF]; }
  else { lengthField = 127; lengthBytes = [0, 0, 0, 0, (length >>> 24) & 0xFF, (length >>> 16) & 0xFF, (length >>> 8) & 0xFF, length & 0xFF]; }
  const out = [(fin ? 0x80 : 0) | opcode];
  out.push(mask ? 0x80 | lengthField : lengthField, ...lengthBytes);
  if (mask) {
    // Deterministic mask key: the demo fixture never derives keys from entropy.
    const maskKey = new Uint8Array(4);
    for (let i = 0; i < 4; i++) maskKey[i] = (0x5A + i * 0x11 + length) & 0xFF;
    out.push(...maskKey);
    for (let i = 0; i < length; i++) out.push(bytes[i] ^ maskKey[i % 4]);
  } else {
    out.push(...bytes);
  }
  return new Uint8Array(out);
}

/** RFC 6455 §5.2 frame decoder. Client-to-server frames MUST be masked. */
export function decodeWsFrame(buffer, {offset = 0, requireMask = true} = {}) {
  expect(buffer && typeof buffer.subarray === 'function', CODES.INVALID_INPUT, 'Invalid frame buffer');
  let cursor = offset;
  const take = n => {
    expect(cursor + n <= buffer.length, CODES.INVALID_INPUT, 'Truncated WebSocket frame');
    const slice = Buffer.from(buffer.subarray(cursor, cursor + n));
    cursor += n;
    return slice;
  };
  const byte0 = take(1)[0], byte1 = take(1)[0];
  const fin = (byte0 & 0x40) !== 0;
  const opcode = byte0 & 0x0F;
  const masked = (byte1 & 0x80) !== 0;
  expect(!requireMask || masked, CODES.INVALID_INPUT, 'Client frame must be masked (RFC 6455 §5.1)');
  let length = byte1 & 0x7F;
  if (length === 126) length = take(2).readUInt16BE(0);
  else if (length === 127) {
    const high = take(4).readUInt32BE(0);
    expect(high === 0, CODES.INVALID_INPUT, 'Frame length exceeds 32 bits');
    length = take(4).readUInt32BE(0);
  }
  expect(length <= MAX_FRAME_BYTES, CODES.INVALID_INPUT, 'Payload exceeds the bounded frame limit');
  let maskKey = null;
  if (masked) maskKey = take(4);
  const payload = Buffer.from(take(length));
  if (maskKey) for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i % 4];
  return {fin, opcode, payload, nextOffset: cursor};
}

/** RFC 6455 §5.3 close payload: status code + optional reason. */
export function encodeClosePayload(code = 1000, reason = '') {
  const reasonBytes = new TextEncoder().encode(reason);
  expect(reasonBytes.length <= 123, CODES.INVALID_INPUT, 'Close reason exceeds 123 bytes');
  const out = Buffer.alloc(2 + reasonBytes.length);
  out.writeUInt16BE(code, 0);
  Buffer.from(reasonBytes).copy(out, 2);
  return new Uint8Array(out);
}

const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error('WebSocket exchange timeout: ' + label)), ms);
    timer.unref?.();
  })
]);

/**
 * From-scratch RFC 6455 server over node:http upgrade. Bounded demo subset:
 * single-frame text/binary echo, ping→pong, close handshake, masked client
 * frames enforced. Every exchange is logged with digests, never payload bodies.
 */
export function createDemoWsServer({path = '/demo'} = {}) {
  expect(typeof path === 'string' && path.startsWith('/') && path.length <= 128, CODES.INVALID_INPUT, 'Invalid upgrade path');
  const events = [];
  let sequence = 0;
  const log = event => { events.push(Object.freeze({schema: SCHEMA, sequence: sequence++, ...event})); };

  const server = createServer((req, res) => {
    res.writeHead(426, {'Content-Type': 'text/plain'});
    res.end('WebSocket upgrade required');
  });

  server.on('upgrade', (req, socket) => {
    let url;
    try { url = new URL(req.url, 'http://127.0.0.1'); } catch { url = null; }
    const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
    const key = req.headers['sec-websocket-key'];
    if (!url || url.pathname !== path || upgradeHeader !== 'websocket' || typeof key !== 'string' || !key) {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      return;
    }
    const accept = createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
    let buffer = Buffer.alloc(0);
    let closed = false;
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        let frame;
        try { frame = decodeWsFrame(buffer, {requireMask: true}); }
        catch (error) {
          // Incomplete frames wait for more data; malformed frames destroy the socket.
          if (String(error.message).includes('Truncated')) break;
          socket.destroy();
          return;
        }
        buffer = Buffer.from(buffer.subarray(frame.nextOffset));
        if (frame.opcode === WS_OPCODES.CLOSE) {
          if (!closed) {
            closed = true;
            const code = frame.payload.length >= 2 ? frame.payload.readUInt16BE(0) : 1005;
            log({event: 'close', code, peerClose: true});
            socket.write(encodeWsFrame({opcode: WS_OPCODES.CLOSE, payload: encodeClosePayload(1000)}));
            socket.end();
          }
          return;
        }
        if (frame.opcode === WS_OPCODES.PING) {
          log({event: 'ping', length: frame.payload.length, payloadSha256: sha(frame.payload)});
          socket.write(encodeWsFrame({opcode: WS_OPCODES.PONG, payload: frame.payload}));
          continue;
        }
        if (frame.opcode === WS_OPCODES.TEXT || frame.opcode === WS_OPCODES.BINARY) {
          log({event: 'message', opcode: frame.opcode, length: frame.payload.length, payloadSha256: sha(frame.payload)});
          socket.write(encodeWsFrame({opcode: frame.opcode, payload: frame.payload}));
          continue;
        }
        socket.destroy();
        return;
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

  return Object.freeze({
    get path() { return path; },
    listen,
    close,
    log: () => events.map(e => ({...e})),
    port: () => server.address()?.port ?? null
  });
}

/**
 * Native-client wrapper around globalThis.WebSocket (Node 22+ global).
 * Promise-shaped send/receive/close for the bounded demo exchange.
 */
export function connectDemoWsClient(url, {timeoutMs = 5000} = {}) {
  expect(typeof url === 'string' && url.startsWith('ws://127.0.0.1:'), CODES.INVALID_INPUT, 'WebSocket client is loopback-only in the demo subset');
  expect(Number.isSafeInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30000, CODES.INVALID_INPUT, 'Invalid timeout');
  const NativeWebSocket = globalThis.WebSocket;
  expect(typeof NativeWebSocket === 'function', CODES.INVALID_INPUT, 'Native globalThis.WebSocket client unavailable on this Node runtime');
  const messages = [];
  let settleOpen, settleClose, settleFail;
  const opened = new Promise((res, rej) => { settleOpen = res; settleFail = rej; });
  const closed = new Promise(res => { settleClose = res; });
  const ws = new NativeWebSocket(url);
  ws.onopen = () => settleOpen();
  ws.onmessage = event => { messages.push({data: event.data, type: typeof event.data}); };
  ws.onclose = event => settleClose({code: event.code, reason: event.reason ?? ''});
  ws.onerror = () => settleFail(new Error('WebSocket client error'));
  const send = data => withTimeout(new Promise((resolve, reject) => {
    try { ws.send(data); resolve(); } catch (error) { reject(error); }
  }), timeoutMs, 'send');
  const nextMessage = (index = messages.length) => withTimeout(new Promise(resolve => {
    const emit = message => {
      if (message.data && typeof message.data.arrayBuffer === 'function') {
        // Native clients deliver binary frames as Blob by default; normalise to bytes.
        message.data.arrayBuffer().then(ab => resolve({data: new Uint8Array(ab), type: 'bytes'})).catch(() => resolve(message));
      } else resolve(message);
    };
    const poll = () => {
      if (messages.length > index) emit(messages[index]);
      else { const t = setTimeout(poll, 5); t.unref?.(); }
    };
    poll();
  }), timeoutMs, 'message');
  const closeSocket = code => { try { ws.close(code); } catch { /* already closed */ } return closed; };
  return Object.freeze({
    send,
    nextMessage,
    close: closeSocket,
    open: opened,
    closed,
    messageCount: () => messages.length
  });
}

/**
 * Deterministic loopback exchange over the real stack:
 * phase 1 — native globalThis.WebSocket client (text + binary echo, close handshake);
 * phase 2 — raw socket client performing the RFC 6455 handshake by hand
 *           (masked ping→pong, masked text echo, masked close→close echo).
 * Returns digests and counts only; payload bodies never leave this module.
 */
/**
 * Bounded retry wrapper for transient loopback handshake races (undici native
 * client occasionally observes a closed socket during the upgrade handshake).
 * Retries only handshake races; every other failure surfaces immediately.
 * Digests are unaffected: retried exchanges log identical server events.
 */
export async function runDemoWsExchange({payloads, timeoutMs = 5000, attempts = 3} = {}) {
  expect(Number.isSafeInteger(attempts) && attempts >= 1 && attempts <= 5, CODES.INVALID_INPUT, 'Invalid attempt count');
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await runDemoWsExchangeOnce({payloads, timeoutMs});
    } catch (error) {
      lastError = error;
      const message = String(error.message);
      const transient = message.includes('WebSocket client error') || message.includes('WebSocket upgrade refused');
      if (!transient || attempt === attempts) throw error;
    }
  }
  throw lastError;
}

async function runDemoWsExchangeOnce({payloads, timeoutMs = 5000} = {}) {
  expect(payloads && typeof payloads === 'object', CODES.INVALID_INPUT, 'Invalid exchange payloads');
  const textPayload = String(payloads.text ?? '');
  const binaryPayload = payloads.binary instanceof Uint8Array ? payloads.binary : new Uint8Array(0);
  const server = createDemoWsServer();
  const port = await server.listen();
  try {
    // Phase 1: native client.
    const client = connectDemoWsClient(`ws://127.0.0.1:${port}/demo`, {timeoutMs});
    await client.open;
    await client.send(textPayload);
    const echoedText = await client.nextMessage();
    await client.send(binaryPayload);
    const echoedBinary = await client.nextMessage(1);
    const echoTextOk = typeof echoedText.data === 'string' && echoedText.data === textPayload;
    const closeResult = await client.close(1000);
    // Phase 2: raw RFC 6455 client (handshake + masked control frames).
    const rawResult = await runRawClientPhase(port, timeoutMs);
    const serverLog = server.log();
    const echoedBytes = echoedBinary.data instanceof Uint8Array ? echoedBinary.data : new Uint8Array(0);
    const binaryIdentical = echoedBytes.length === binaryPayload.length && echoedBytes.every((b, i) => b === binaryPayload[i]);
    return Object.freeze({
      schema: SCHEMA,
      transport: 'websocket-rfc6455',
      label: TRANSPORT_LABEL,
      basis: BASIS,
      isolation: ISOLATION,
      phase1NativeClient: Object.freeze({
        textEchoVerified: echoTextOk,
        binaryEchoVerified: binaryIdentical,
        textPayloadSha256: sha(textPayload),
        binaryPayloadSha256: sha(binaryPayload),
        closeCode: closeResult.code,
        closeHandshakeVerified: closeResult.code === 1000
      }),
      phase2RawClient: rawResult,
      serverEvents: serverLog.length,
      serverEventDigestSha256: sha(JSON.stringify(serverLog.map(({sequence, event, opcode, length, code}) => ({sequence, event, opcode, length, code})))),
      acceptance: 'NOT RUN',
      note: 'Real loopback TCP sockets on 127.0.0.1; simulated payloads; no network-measurement or physical claims.'
    });
  } finally {
    await server.close();
  }
}

/** Raw socket phase: manual HTTP upgrade, masked ping/pong, masked text echo, close handshake. */
async function runRawClientPhase(port, timeoutMs) {
  return withTimeout(new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1');
    let buffer = Buffer.alloc(0);
    let upgraded = false;
    let pings = 0, pongs = 0, echoes = 0, closeEchoed = false;
    const key = 'dGhlIHNhbXBsZSBub25jZQ==';
    const finish = () => {
      socket.destroy();
      resolve(Object.freeze({
        handshakeVerified: upgraded,
        pingPongVerified: pings > 0 && pongs >= pings,
        textEchoVerified: echoes > 0,
        closeHandshakeVerified: closeEchoed,
        pongs, echoes
      }));
    };
    const timer = setTimeout(() => { socket.destroy(); reject(new Error('Raw WebSocket phase timeout')); }, timeoutMs);
    timer.unref?.();
    socket.on('error', reject);
    socket.on('connect', () => {
      socket.write('GET /demo HTTP/1.1\r\nHost: 127.0.0.1\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ' + key + '\r\nSec-WebSocket-Version: 13\r\n\r\n');
    });
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      if (!upgraded) {
        const end = buffer.indexOf('\r\n\r\n');
        if (end < 0) return;
        const head = buffer.subarray(0, end).toString('latin1').toLowerCase();
        upgraded = head.includes('101') && head.includes('sec-websocket-accept');
        buffer = Buffer.from(buffer.subarray(end + 4));
        if (!upgraded) { clearTimeout(timer); reject(new Error('WebSocket upgrade refused')); return; }
        pings++;
        socket.write(encodeWsFrame({opcode: WS_OPCODES.PING, payload: new Uint8Array([1, 2, 3, 4]), mask: true}));
        socket.write(encodeWsFrame({opcode: WS_OPCODES.TEXT, payload: new TextEncoder().encode('raw-phase'), mask: true}));
      }
      for (;;) {
        let frame;
        try { frame = decodeWsFrame(buffer, {requireMask: false}); } catch { return; }
        buffer = Buffer.from(buffer.subarray(frame.nextOffset));
        if (frame.opcode === WS_OPCODES.PONG) { pongs++; continue; }
        if (frame.opcode === WS_OPCODES.TEXT) { echoes++; continue; }
        if (frame.opcode === WS_OPCODES.CLOSE) {
          closeEchoed = true;
          socket.write(encodeWsFrame({opcode: WS_OPCODES.CLOSE, payload: encodeClosePayload(1000)}));
          clearTimeout(timer);
          finish();
          return;
        }
      }
    });
    socket.on('close', () => { if (upgraded) { clearTimeout(timer); finish(); } });
    // Send the close frame once the echo is confirmed.
    const closeTimer = setInterval(() => {
      if (echoes > 0) {
        clearInterval(closeTimer);
        socket.write(encodeWsFrame({opcode: WS_OPCODES.CLOSE, payload: encodeClosePayload(1000), mask: true}));
      }
    }, 10);
    closeTimer.unref?.();
  }), timeoutMs, 'raw phase');
}