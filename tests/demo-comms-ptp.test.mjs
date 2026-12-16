/* SPDX-License-Identifier: MIT */
/* WS2 demo comms: PTP-style time-sync transport tests — bounded two-way sync
   over real UDP datagrams with host-clock readings. Structure digests are
   deterministic (timestamps zeroed); live offset estimates are excluded from
   committed evidence. No hardware-timestamp or conformance claims. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  BASIS, ISOLATION, TRANSPORT_LABEL, SCHEMA, CLOCK_SOURCE, PTP_MESSAGE_SIZE,
  PTPMessageType, encodePtpMessage, decodePtpMessage, runPtpExchange
} from '../lab/demo-comms-ptp.mjs';

test('message codec round-trips a bounded 26-byte message', () => {
  const encoded = encodePtpMessage({messageType: PTPMessageType.SYNC, domain: 0, sequenceId: 42,
    originSeconds: 1000, originNanoseconds: 500});
  assert.equal(encoded.length, PTP_MESSAGE_SIZE);
  const decoded = decodePtpMessage(encoded);
  assert.equal(decoded.messageType, PTPMessageType.SYNC);
  assert.equal(decoded.sequenceId, 42);
  assert.equal(decoded.originSeconds, 1000);
  assert.equal(decoded.originNanoseconds, 500);
  assert.throws(() => decodePtpMessage(new Uint8Array(PTP_MESSAGE_SIZE - 1)));
});

test('two-way exchange completes every round over real UDP', async () => {
  const result = await runPtpExchange({rounds: 3, intervalMs: 5});
  assert.equal(result.schema, SCHEMA);
  assert.equal(result.label, TRANSPORT_LABEL);
  assert.equal(result.basis, BASIS);
  assert.equal(result.isolation, ISOLATION);
  assert.equal(result.clockSource, CLOCK_SOURCE);
  assert.equal(result.hardwareTimestamps, false);
  assert.match(result.conformanceClaim, /^NONE/);
  assert.equal(result.rounds, 3);
  assert.equal(result.exchanges.length, 3);
  for (const exchange of result.exchanges) {
    assert.equal(exchange.delayRespVerified, true);
    assert.match(exchange.estimateLabel, /host-clock/);
  }
  assert.equal(result.acceptance, 'NOT RUN');
});

test('structure digest is deterministic while live estimates are excluded', async () => {
  const a = await runPtpExchange({rounds: 2, intervalMs: 5});
  const b = await runPtpExchange({rounds: 2, intervalMs: 5});
  assert.equal(a.structureDigestSha256, b.structureDigestSha256);
  assert.match(a.structureDigestSha256, /^[\da-f]{64}$/);
  // Committed evidence must drop per-run estimates: only the structure digest
  // and verification flags may cross the determinism boundary.
  assert.equal(a.exchanges.every(e => typeof e.offsetEstimateNs === 'string'), true);
});