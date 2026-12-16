/* SPDX-License-Identifier: MIT */
/* WS2 demo comms: PTP-style time-sync transport tests — bounded two-way sync
   over real UDP datagrams with host-clock readings. Structure digests are
   deterministic (timestamps zeroed); live offset estimates are excluded from
   committed evidence. No hardware-timestamp or conformance claims. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  BASIS, ISOLATION, TRANSPORT_LABEL, SCHEMA, CLOCK_SOURCE, PTP_MESSAGE_SIZE,
  PTPMessageType, encodePtpMessage, decodePtpMessage, runPtpExchange,
  createPtpLockController, selectBestGrandmaster, runPtp1588Exchange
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
// --- W5 closure (mission §28, S28-14): IEEE 1588 vocabulary subset ---------

test('lock controller transitions FREERUN → LOCKING → LOCKED deterministically', () => {
  const servo = createPtpLockController({thresholdNs: 100, holdRounds: 2});
  assert.equal(servo.state, 'FREERUN');
  const first = servo.step(50);
  assert.equal(first.state, 'LOCKING');
  const second = servo.step(40);
  assert.equal(second.state, 'LOCKED');
  assert.equal(second.correctionNs, Math.round(0.5 * 40 + 0.25 * (50 + 40)));
  const out = servo.step(500);
  assert.equal(out.state, 'UNLOCKED');
  assert.equal(out.withinThreshold, false);
  // Identical input sequences produce identical traces.
  const a = createPtpLockController({thresholdNs: 100, holdRounds: 2});
  const b = createPtpLockController({thresholdNs: 100, holdRounds: 2});
  for (const value of [10, -20, 30, 5]) { a.step(value); b.step(value); }
  assert.deepEqual(a.trace(), b.trace());
});

test('BMCA-lite selects by priority1, then clockClass, then identity', () => {
  const bmca = selectBestGrandmaster([
    {clockIdentity: 'zzz', priority1: 128, clockClass: 6},
    {clockIdentity: 'aaa', priority1: 128, clockClass: 248},
    {clockIdentity: 'mmm', priority1: 100, clockClass: 248},
  ]);
  assert.equal(bmca.selected.clockIdentity, 'mmm');
  assert.deepEqual(bmca.ranking.map(c => c.clockIdentity), ['mmm', 'zzz', 'aaa']);
  assert.throws(() => selectBestGrandmaster([]), /Invalid candidate set/);
  assert.throws(() => selectBestGrandmaster([{clockIdentity: 'x', priority1: 300, clockClass: 6}]), /Invalid priority1/);
});

test('two-step 1588 exchange completes announce, sync/follow-up and delay rounds', async () => {
  const result = await runPtp1588Exchange({rounds: 3, intervalMs: 5, lock: {thresholdNs: 1e9, holdRounds: 1}});
  assert.equal(result.schema, 'zarc-studio.demo-comms-ptp-1588/1');
  assert.equal(result.hardwareTimestamps, false);
  assert.match(result.conformanceClaim, /^NONE/);
  assert.equal(result.announce.messageType, PTPMessageType.ANNOUNCE);
  assert.equal(result.announce.bmca.selected.clockIdentity, 'zarc-demo-grandmaster');
  assert.equal(result.exchanges.length, 3);
  for (const exchange of result.exchanges) {
    assert.equal(exchange.followUpVerified, true);
    assert.equal(exchange.delayRespVerified, true);
    assert.match(exchange.estimateLabel, /host-clock/);
  }
  assert.equal(result.lockTrace.length, 3);
  assert.ok(['FREERUN', 'LOCKING', 'LOCKED', 'UNLOCKED'].includes(result.lockState));
  assert.equal(result.acceptance, 'NOT RUN');
});
