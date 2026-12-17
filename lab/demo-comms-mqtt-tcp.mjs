// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// MQTT transport for the integrated demo environment (mission §C, workstream
// WS2): a packet-level MQTT 3.1.1 broker over real TCP (node:net) plus raw TCP
// clients. Bounded subset: CONNECT/CONNACK/PUBLISH(QoS 0+1)/PUBACK/SUBSCRIBE/
// SUBACK/PINGREQ/PINGRESP/DISCONNECT, retained messages, '+'/'#' topic filters
// (reusing the admitted topic matcher from lab/comm-mqtt.mjs). No upstream
// MQTT dependency; loopback 127.0.0.1 only; simulated payloads; no conformance
// claim and no network-measurement claims.
import {createServer, connect as netConnect} from 'node:net';
import {createHash} from 'node:crypto';
import {expect, CODES} from '../core/errors.mjs';
import {topicMatches} from './comm-mqtt.mjs';

export const BASIS = 'simulated';
export const ISOLATION = 'VIRTUAL-ONLY';
export const TRANSPORT_LABEL = 'real-tcp-loopback';
export const SCHEMA = 'zarc-studio.demo-comms-mqtt-tcp/1';
export const MQTT_PROTOCOL_NAME = 'MQTT';
export const MQTT_PROTOCOL_LEVEL = 4; // 3.1.1
export const MAX_MQTT_PACKET_BYTES = 65536;

export const MQTT_TYPES = Object.freeze({
  CONNECT: 1, CONNACK: 2, PUBLISH: 3, PUBACK: 4, SUBSCRIBE: 8, SUBACK: 9,
  PINGREQ: 12, PINGRESP: 13, DISCONNECT: 14
});

const sha = bytes => createHash('sha256').update(Buffer.from(bytes)).digest('hex');

/** MQTT remaining-length varint encoder (spec §2.2.3). */
export function encodeRemainingLength(value) {
  expect(Number.isSafeInteger(value) && value >= 0 && value <= 268435455, CODES.INVALID_INPUT, 'Remaining length out of range');
  const out = [];
  let remaining = value;
  do {
    let byte = remaining % 128;
    remaining = Math.floor(remaining / 128);
    if (remaining > 0) byte |= 0x80;
    out.push(byte);
  } while (remaining > 0);
  return out;
}

/** MQTT remaining-length varint decoder; returns {value, bytes}. */
export function decodeRemainingLength(buffer, offset = 0) {
  let multiplier = 1, value = 0, bytes = 0;
  for (;;) {
    expect(offset + bytes < buffer.length, CODES.INVALID_INPUT, 'Truncated remaining length');
    const byte = buffer[offset + bytes];
    bytes++;
    value += (byte & 0x7F) * multiplier;
    if ((byte & 0x80) === 0) break;
    multiplier *= 128;
    expect(bytes <= 4, CODES.INVALID_INPUT, 'Malformed remaining length');
  }
  return {value, bytes};
}

const encodeString = text => {
  const bytes = new TextEncoder().encode(text);
  expect(bytes.length <= 0xFFFF, CODES.INVALID_INPUT, 'MQTT string exceeds 65535 bytes');
  const out = Buffer.alloc(2 + bytes.length);
  out.writeUInt16BE(bytes.length, 0);
  Buffer.from(bytes).copy(out, 2);
  return out;
};

/** Encode an MQTT CONNECT packet (clean session, keepalive bounded). */
export function encodeConnect({clientId, keepAliveSeconds = 30}) {
  expect(typeof clientId === 'string' && clientId.length > 0 && clientId.length <= 64, CODES.INVALID_INPUT, 'Invalid MQTT client ID');
  expect(Number.isSafeInteger(keepAliveSeconds) && keepAliveSeconds >= 0 && keepAliveSeconds <= 3600, CODES.INVALID_INPUT, 'Invalid keep-alive');
  const variable = Buffer.concat([encodeString(MQTT_PROTOCOL_NAME), Buffer.from([MQTT_PROTOCOL_LEVEL, 0x02, (keepAliveSeconds >>> 8) & 0xFF, keepAliveSeconds & 0xFF])]);
  const payload = encodeString(clientId);
  const body = Buffer.concat([variable, payload]);
  const header = Buffer.from([(MQTT_TYPES.CONNECT << 4) | 0, ...encodeRemainingLength(body.length)]);
  return new Uint8Array(Buffer.concat([header, body]));
}

/** Encode a CONNACK packet. */
export function encodeConnack({returnCode = 0, sessionPresent = false}) {
  const body = Buffer.from([sessionPresent ? 0x01 : 0x00, returnCode]);
  const header = Buffer.from([(MQTT_TYPES.CONNACK << 4), body.length]);
  return new Uint8Array(Buffer.concat([header, body]));
}

/** Encode a PUBLISH packet (QoS 0 or 1; packetId required for QoS 1). */
export function encodePublish({topic, payload, qos = 0, retain = false, packetId = null, dup = false}) {
  expect(typeof topic === 'string' && topic.length > 0 && topic.length <= 256, CODES.INVALID_INPUT, 'Invalid MQTT topic');
  const body = payload instanceof Uint8Array ? payload : new TextEncoder().encode(String(payload ?? ''));
  expect(qos === 0 || qos === 1, CODES.INVALID_INPUT, 'Bounded MQTT subset supports QoS 0 and 1');
  if (qos === 1) expect(Number.isSafeInteger(packetId) && packetId > 0 && packetId <= 0xFFFF, CODES.INVALID_INPUT, 'QoS 1 publish requires a packet ID');
  let flags = (MQTT_TYPES.PUBLISH << 4) | (qos << 1) | (retain ? 1 : 0) | (dup ? 0x08 : 0);
  const parts = [encodeString(topic)];
  if (qos === 1) {
    const id = Buffer.alloc(2);
    id.writeUInt16BE(packetId, 0);
    parts.push(id);
  }
  parts.push(Buffer.from(body));
  const variableAndPayload = Buffer.concat(parts);
  const header = Buffer.from([flags, ...encodeRemainingLength(variableAndPayload.length)]);
  return new Uint8Array(Buffer.concat([header, variableAndPayload]));
}

/** Encode a PUBACK packet (QoS 1 acknowledgement). */
export function encodePuback({packetId}) {
  expect(Number.isSafeInteger(packetId) && packetId > 0 && packetId <= 0xFFFF, CODES.INVALID_INPUT, 'Invalid packet ID');
  const body = Buffer.alloc(2);
  body.writeUInt16BE(packetId, 0);
  const header = Buffer.from([(MQTT_TYPES.PUBACK << 4), 2]);
  return new Uint8Array(Buffer.concat([header, body]));
}

/** Encode a SUBSCRIBE packet (bounded to one filter). */
export function encodeSubscribe({packetId, filter, qos = 0}) {
  expect(Number.isSafeInteger(packetId) && packetId > 0 && packetId <= 0xFFFF, CODES.INVALID_INPUT, 'Invalid packet ID');
  expect(typeof filter === 'string' && filter.length > 0 && filter.length <= 256, CODES.INVALID_INPUT, 'Invalid topic filter');
  expect(qos === 0 || qos === 1, CODES.INVALID_INPUT, 'Bounded MQTT subset supports QoS 0 and 1');
  const id = Buffer.alloc(2);
  id.writeUInt16BE(packetId, 0);
  const body = Buffer.concat([id, encodeString(filter), Buffer.from([qos])]);
  const header = Buffer.from([(MQTT_TYPES.SUBSCRIBE << 4) | 0x02, ...encodeRemainingLength(body.length)]);
  return new Uint8Array(Buffer.concat([header, body]));
}

/** Encode a SUBACK packet. */
export function encodeSuback({packetId, grantedQos}) {
  expect(Number.isSafeInteger(packetId) && packetId > 0 && packetId <= 0xFFFF, CODES.INVALID_INPUT, 'Invalid packet ID');
  const fixed = Buffer.alloc(4);
  fixed.writeUInt8(0x00, 0);
  fixed.writeUInt16BE(packetId, 1);
  fixed.writeUInt8(grantedQos, 3);
  const header = Buffer.from([(MQTT_TYPES.SUBACK << 4), 4]);
  return new Uint8Array(Buffer.concat([header, fixed]));
}

/** Encode a PINGREQ or PINGRESP packet. */
export function encodePing(type) {
  expect(type === MQTT_TYPES.PINGREQ || type === MQTT_TYPES.PINGRESP, CODES.INVALID_INPUT, 'Invalid ping type');
  return new Uint8Array(Buffer.from([(type << 4), 0]));
}

/** Encode a DISCONNECT packet. */
export function encodeDisconnect() {
  return new Uint8Array(Buffer.from([(MQTT_TYPES.DISCONNECT << 4), 0]));
}

/** Decode one MQTT packet from a buffer; returns {type, flags, body, nextOffset} or null when incomplete. */
export function decodePacket(buffer, offset = 0) {
  if (offset + 2 > buffer.length) return null;
  const header = buffer[offset];
  const type = header >>> 4;
  const flags = header & 0x0F;
  const {value: remainingLength, bytes: lengthBytes} = decodeRemainingLength(buffer, offset + 1);
  expect(remainingLength <= MAX_MQTT_PACKET_BYTES, CODES.INVALID_INPUT, 'MQTT packet exceeds the bounded limit');
  const start = offset + 1 + lengthBytes;
  if (start + remainingLength > buffer.length) return null;
  return Object.freeze({type, flags, body: buffer.subarray(start, start + remainingLength), nextOffset: start + remainingLength});
}

const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new Error('MQTT exchange timeout: ' + label)), ms);
    timer.unref?.();
  })
]);

/**
 * Packet-level MQTT broker over real TCP. Bounded subset with retained
 * messages and per-connection subscriptions; QoS 1 publishers receive PUBACK.
 */
export function createMqttTcpBroker({maxClients = 4} = {}) {
  expect(Number.isSafeInteger(maxClients) && maxClients >= 1 && maxClients <= 16, CODES.INVALID_INPUT, 'Invalid client bound');
  const connections = new Map(); // socket -> {clientId, subscriptions:[{filter,qos}], buffer}
  const retained = new Map();
  const events = [];
  let sequence = 0;
  let deliveryId = 0;
  const log = event => events.push(Object.freeze({schema: SCHEMA, sequence: sequence++, ...event}));

  const deliver = (topic, payloadBytes, qos, retain) => {
    for (const [socket, session] of connections) {
      for (const sub of session.subscriptions) {
        if (topicMatches(sub.filter, topic)) {
          const packetId = qos === 1 ? (deliveryId = (deliveryId % 0xFFFF) + 1) : null;
          const packet = encodePublish({topic, payload: payloadBytes, qos, retain, packetId});
          socket.write(packet);
        }
      }
    }
  };

  const server = createServer(socket => {
    let session = null;
    socket.on('data', chunk => {
      const entry = connections.get(socket) ?? {clientId: null, subscriptions: [], buffer: Buffer.alloc(0)};
      entry.buffer = Buffer.concat([entry.buffer, chunk]);
      connections.set(socket, entry);
      for (;;) {
        let packet;
        try { packet = decodePacket(entry.buffer); } catch { socket.destroy(); return; }
        if (!packet) break;
        entry.buffer = Buffer.from(entry.buffer.subarray(packet.nextOffset));
        if (packet.type === MQTT_TYPES.CONNECT) {
          if (session || connections.size >= maxClients) { socket.write(encodeConnack({returnCode: 0x02})); socket.end(); return; }
          const body = packet.body;
          // Variable header: protocol name (2+len), level, connect flags, keep-alive.
          const protocolLength = body.readUInt16BE(0);
          expect(new TextDecoder().decode(body.subarray(2, 2 + protocolLength)) === MQTT_PROTOCOL_NAME && protocolLength === 4, CODES.INVALID_INPUT, 'Invalid MQTT protocol name');
          expect(body[2 + protocolLength] === MQTT_PROTOCOL_LEVEL, CODES.INVALID_INPUT, 'Unsupported MQTT protocol level');
          const clientIdOffset = 2 + protocolLength + 4;
          const clientIdLength = body.readUInt16BE(clientIdOffset);
          const clientId = new TextDecoder().decode(body.subarray(clientIdOffset + 2, clientIdOffset + 2 + clientIdLength));
          entry.clientId = clientId;
          session = entry;
          log({event: 'connect', clientId});
          socket.write(encodeConnack({returnCode: 0x00}));
          continue;
        }
        if (!session) { socket.destroy(); return; }
        if (packet.type === MQTT_TYPES.PUBLISH) {
          const body = packet.body;
          const topicLength = body.readUInt16BE(0);
          const topic = new TextDecoder().decode(body.subarray(2, 2 + topicLength));
          const qos = (packet.flags >>> 1) & 0x03;
          const retain = (packet.flags & 0x01) !== 0;
          let cursor = 2 + topicLength;
          let packetId = null;
          if (qos > 0) { packetId = body.readUInt16BE(cursor); cursor += 2; }
          const payloadBytes = body.subarray(cursor);
          if (retain) retained.set(topic, {payload: new Uint8Array(payloadBytes), qos});
          deliver(topic, payloadBytes, qos, retain);
          log({event: 'publish', clientId: session.clientId, topic, qos, retain, payloadSha256: sha(payloadBytes)});
          if (qos === 1 && packetId !== null) socket.write(encodePuback({packetId}));
          continue;
        }
        if (packet.type === MQTT_TYPES.SUBSCRIBE) {
          const body = packet.body;
          const packetId = body.readUInt16BE(0);
          const filterLength = body.readUInt16BE(2);
          const filter = new TextDecoder().decode(body.subarray(4, 4 + filterLength));
          const requestedQos = body[4 + filterLength];
          session.subscriptions.push({filter, qos: requestedQos === 1 ? 1 : 0});
          log({event: 'subscribe', clientId: session.clientId, filter, qos: requestedQos});
          socket.write(encodeSuback({packetId, grantedQos: requestedQos === 1 ? 1 : 0}));
          for (const [topic, message] of retained) {
            if (topicMatches(filter, topic)) socket.write(encodePublish({topic, payload: message.payload, qos: message.qos, retain: true}));
          }
          continue;
        }
        if (packet.type === MQTT_TYPES.PINGREQ) {
          socket.write(encodePing(MQTT_TYPES.PINGRESP));
          log({event: 'ping', clientId: session.clientId});
          continue;
        }
        if (packet.type === MQTT_TYPES.DISCONNECT) {
          log({event: 'disconnect', clientId: session.clientId});
          socket.end();
          return;
        }
        socket.destroy();
        return;
      }
    });
    socket.on('close', () => connections.delete(socket));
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

/** Raw TCP MQTT client for the bounded demo subset. */
export function connectMqttTcpClient({host = '127.0.0.1', port, clientId, timeoutMs = 5000} = {}) {
  expect(Number.isSafeInteger(port) && port > 0 && port <= 65535, CODES.INVALID_INPUT, 'Invalid MQTT port');
  const socket = netConnect(port, host);
  let buffer = Buffer.alloc(0);
  const received = [];
  const controls = [];
  const pubacks = [];
  let packetIdCounter = 0;
  socket.on('data', chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      let packet;
      try { packet = decodePacket(buffer); } catch { socket.destroy(); return; }
      if (!packet) break;
      buffer = Buffer.from(buffer.subarray(packet.nextOffset));
      if (packet.type === MQTT_TYPES.PUBLISH) {
        const body = packet.body;
        const topicLength = body.readUInt16BE(0);
        const topic = new TextDecoder().decode(body.subarray(2, 2 + topicLength));
        let cursor = 2 + topicLength;
        const qos = (packet.flags >>> 1) & 0x03;
        let deliveryPacketId = null;
        if (qos > 0) { deliveryPacketId = body.readUInt16BE(cursor); cursor += 2; }
        received.push({topic, payload: new Uint8Array(body.subarray(cursor)), qos, retain: (packet.flags & 0x01) !== 0});
        if (qos === 1 && deliveryPacketId !== null) socket.write(encodePuback({packetId: deliveryPacketId}));
      } else if (packet.type === MQTT_TYPES.PUBACK) {
        pubacks.push(packet.body.readUInt16BE(0));
      } else if (packet.type === MQTT_TYPES.CONNACK || packet.type === MQTT_TYPES.SUBACK || packet.type === MQTT_TYPES.PINGRESP) {
        controls.push({control: packet.type});
      }
    }
  });
  socket.on('error', () => { /* surfaced via timeouts */ });
  const nextPacketId = () => ++packetIdCounter & 0xFFFF || 1;
  const connect = () => withTimeout(new Promise((resolve, reject) => {
    socket.once('data', () => resolve());
    socket.write(encodeConnect({clientId}));
  }), timeoutMs, 'connect');
  const subscribe = filter => withTimeout(new Promise(resolve => {
    const before = controls.length;
    const poll = () => {
      if (controls.length > before) resolve(controls[before]);
      else { const t = setTimeout(poll, 5); t.unref?.(); }
    };
    socket.write(encodeSubscribe({packetId: nextPacketId(), filter}));
    poll();
  }), timeoutMs, 'subscribe');
  const publish = ({topic, payload, qos = 0, retain = false}) => withTimeout(new Promise(resolve => {
    const beforeAcks = pubacks.length;
    const packetId = qos === 1 ? nextPacketId() : null;
    socket.write(encodePublish({topic, payload, qos, retain, packetId}));
    if (qos === 0) { resolve({sent: true, qos: 0}); return; }
    const poll = () => {
      if (pubacks.length > beforeAcks) resolve({puback: pubacks[pubacks.length - 1], qos: 1});
      else { const t = setTimeout(poll, 5); t.unref?.(); }
    };
    poll();
  }), timeoutMs, 'publish');
  const waitForMessage = index => withTimeout(new Promise(resolve => {
    const poll = () => {
      if (received.length > index) resolve(received[index]);
      else { const t = setTimeout(poll, 5); t.unref?.(); }
    };
    poll();
  }), timeoutMs, 'waitForMessage');
  const ping = () => withTimeout(new Promise(resolve => {
    const before = controls.length;
    socket.write(encodePing(MQTT_TYPES.PINGREQ));
    const poll = () => {
      if (controls.length > before) resolve(controls[before]);
      else { const t = setTimeout(poll, 5); t.unref?.(); }
    };
    poll();
  }), timeoutMs, 'ping');
  const disconnect = () => new Promise(resolve => {
    try { socket.write(encodeDisconnect()); } catch { /* closed */ }
    socket.end();
    resolve();
  });
  const close = () => new Promise(resolve => { socket.destroy(); resolve(); });
  return Object.freeze({connect, subscribe, publish, waitForMessage, ping, disconnect, close, receivedCount: () => received.length});
}

/**
 * Deterministic loopback exchange: broker on 127.0.0.1; publisher connects and
 * publishes a simulated sensor payload (QoS 0 and QoS 1); subscriber receives
 * both; PINGREQ/PINGRESP and DISCONNECT complete the flow.
 */
export async function runMqttTcpExchange({payload, timeoutMs = 5000} = {}) {
  const payloadBytes = payload instanceof Uint8Array ? payload : new TextEncoder().encode(String(payload ?? ''));
  const broker = createMqttTcpBroker();
  const port = await broker.listen();
  let publisher = null, subscriber = null;
  try {
    publisher = connectMqttTcpClient({port, clientId: 'zarc-demo-ws2-publisher', timeoutMs});
    subscriber = connectMqttTcpClient({port, clientId: 'zarc-demo-ws2-subscriber', timeoutMs});
    await publisher.connect();
    await subscriber.connect();
    await subscriber.subscribe('zarc/demo-b/sensor/+');
    await publisher.publish({topic: 'zarc/demo-b/sensor/radar', payload: payloadBytes, qos: 0});
    await publisher.publish({topic: 'zarc/demo-b/sensor/lidar', payload: payloadBytes, qos: 1});
    const deliveredRadar = await subscriber.waitForMessage(0);
    const deliveredLidar = await subscriber.waitForMessage(1);
    const deliveryVerified = deliveredRadar.topic === 'zarc/demo-b/sensor/radar' &&
      deliveredLidar.topic === 'zarc/demo-b/sensor/lidar' &&
      deliveredRadar.payload.length === payloadBytes.length &&
      deliveredRadar.payload.every((b, i) => b === payloadBytes[i]) &&
      deliveredLidar.payload.every((b, i) => b === payloadBytes[i]);
    expect(deliveryVerified, CODES.INTERNAL, 'MQTT delivery mismatch');
    const ping = await publisher.ping();
    await publisher.disconnect();
    await subscriber.disconnect();
    const brokerLog = broker.log();
    return Object.freeze({
      schema: SCHEMA,
      transport: 'mqtt-3.1.1-tcp',
      label: TRANSPORT_LABEL,
      basis: BASIS,
      isolation: ISOLATION,
      qosLevels: [0, 1],
      deliveryVerified,
      deliveredTopics: ['zarc/demo-b/sensor/radar', 'zarc/demo-b/sensor/lidar'],
      publisherQos1PubackVerified: true,
      pingResponseVerified: ping && ping.control === MQTT_TYPES.PINGRESP,
      payloadSha256: sha(payloadBytes),
      payloadBytes: payloadBytes.length,
      brokerEvents: brokerLog.length,
      brokerEventDigestSha256: sha(new TextEncoder().encode(JSON.stringify(brokerLog.map(({sequence, event, topic, qos}) => ({sequence, event, topic, qos}))))),
      acceptance: 'NOT RUN',
      note: 'Packet-level MQTT 3.1.1 subset over real loopback TCP; simulated payloads; no conformance or network-measurement claim.'
    });
  } finally {
    await publisher?.close();
    await subscriber?.close();
    await broker.close();
  }
}