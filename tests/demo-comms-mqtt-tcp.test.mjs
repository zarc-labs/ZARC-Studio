/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* WS2 demo comms: MQTT transport tests — packet-level MQTT 3.1.1 subset over
   a real TCP broker: varint remaining length, CONNECT/CONNACK, PUBLISH QoS0/1,
   SUBSCRIBE/SUBACK, PINGREQ. Simulated payloads; no conformance claim. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  BASIS, ISOLATION, TRANSPORT_LABEL, SCHEMA, MQTT_TYPES,
  encodeRemainingLength, decodeRemainingLength, encodeConnect, encodePublish,
  encodeSubscribe, encodePing, decodePacket, runMqttTcpExchange
} from '../lab/demo-comms-mqtt-tcp.mjs';

test('remaining-length varint round-trips across boundaries', () => {
  for (const value of [0, 1, 127, 128, 16383, 16384, 2097151]) {
    const encoded = encodeRemainingLength(value);
    assert.equal(decodeRemainingLength(encoded, 0).value, value);
  }
  assert.deepEqual([...encodeRemainingLength(0)], [0x00]);
  assert.deepEqual([...encodeRemainingLength(127)], [0x7f]);
  assert.deepEqual([...encodeRemainingLength(128)], [0x80, 0x01]);
});

test('packet encoders produce decodable wire packets', () => {
  const connect = encodeConnect({clientId: 'zarc-test'});
  const decodedConnect = decodePacket(connect);
  assert.equal(decodedConnect.type, MQTT_TYPES.CONNECT);
  const publish = encodePublish({topic: 'zarc/demo-b/sensor/radar', payload: new Uint8Array([9, 8, 7]), qos: 1, packetId: 7});
  const decodedPublish = decodePacket(publish);
  assert.equal(decodedPublish.type, MQTT_TYPES.PUBLISH);
  const subscribe = encodeSubscribe({packetId: 1, filter: 'zarc/demo-b/sensor/+', qos: 0});
  assert.equal(decodePacket(subscribe).type, MQTT_TYPES.SUBSCRIBE);
  assert.equal(decodePacket(encodePing(MQTT_TYPES.PINGREQ)).type, MQTT_TYPES.PINGREQ);
});

test('publisher/subscriber exchange delivers QoS0 and QoS1 payloads over TCP', async () => {
  const payload = new TextEncoder().encode('zarc demo ws2 mqtt sensor payload');
  const result = await runMqttTcpExchange({payload});
  assert.equal(result.schema, SCHEMA);
  assert.equal(result.label, TRANSPORT_LABEL);
  assert.equal(result.basis, BASIS);
  assert.equal(result.isolation, ISOLATION);
  assert.equal(result.deliveryVerified, true);
  assert.equal(result.publisherQos1PubackVerified, true);
  assert.equal(result.pingResponseVerified, true);
  assert.deepEqual(result.qosLevels, [0, 1]);
  assert.deepEqual(result.deliveredTopics, ['zarc/demo-b/sensor/radar', 'zarc/demo-b/sensor/lidar']);
  assert.equal(result.payloadBytes, payload.length);
  assert.equal(result.acceptance, 'NOT RUN');
});

test('broker event digest is deterministic across repeated exchanges', async () => {
  const payload = new TextEncoder().encode('determinism probe');
  const a = await runMqttTcpExchange({payload});
  const b = await runMqttTcpExchange({payload});
  assert.equal(a.brokerEventDigestSha256, b.brokerEventDigestSha256);
  assert.equal(a.brokerEvents, b.brokerEvents);
  assert.equal(a.payloadSha256, b.payloadSha256);
});