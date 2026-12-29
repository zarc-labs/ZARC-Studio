// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { reviewVirtualCommunication } from '../tools/virtual-communication-review.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const commit = 'a'.repeat(40);
const digest = 'b'.repeat(64);
function fixture() {
  const cases = [
    ['value-17', 0, '010111000100000001000000e803000001000000'],
    ['value-83', 0, '010153000100000002000000e803000001000000'],
    ['repeat', 0, '010153000100000002000000e803000001000000'],
    ['incompatible-version', 1, '02010c000100000003000000e803000001000000'],
    ['receiver-offline', 2, '01012a000100000003000000e803000001000000'],
    ['receiver-restarted', 0, '01012a000100000003000000e803000001000000']
  ];
  return { schema: 'zarc.virtual-communication-demo/1', source_commit: commit,
    source_sha256: { 'src/runtime/core/src/core.c': digest,
      'src/runtime/core/include/zarc/core.h': digest, 'demo_bridge.c': digest },
    bridge_sha256: digest, transport: 'TCP_LOOPBACK', execution: 'LOCAL_PROCESSES',
    result: 'PASS_SCOPED', target_firmware: 'NOT RUN', physical_hardware: 'NOT RUN',
    acceptance: 'NOT RUN', records: cases.map(([name, status, wire]) => ({
      case: name, status, request_hex: wire, reply_hex: status === 0 ? '00' + wire :
        status.toString(16).padStart(2, '0') + '00'.repeat(20), host_roundtrip_ns: 42
    })) };
}
function review(value) {
  const bytes = Buffer.from(JSON.stringify(value));
  return reviewVirtualCommunication(bytes, hash(bytes), commit);
}
test('bounded report projects six scoped observations', () => {
  const result = review(fixture());
  assert.equal(result.rows.length, 6);
  assert.equal(result.rows[4].status, 'UNAVAILABLE');
  assert.equal(result.acceptance, 'NOT RUN');
});
test('rejects wrong pins, altered frames and unsupported claims', () => {
  const value = fixture();
  const bytes = Buffer.from(JSON.stringify(value));
  assert.throws(() => reviewVirtualCommunication(bytes, digest, commit), /digest/);
  assert.throws(() => reviewVirtualCommunication(bytes, hash(bytes), 'c'.repeat(40)), /identity/);
  value.records[0].reply_hex = '00' + '00'.repeat(20);
  assert.throws(() => review(value), /Frame/);
  const unsupported = fixture();
  unsupported.target_firmware = 'PASS_SCOPED';
  assert.throws(() => review(unsupported), /scope/);
  const incomplete = fixture();
  incomplete.records.pop();
  assert.throws(() => review(incomplete), /Incomplete/);
});
