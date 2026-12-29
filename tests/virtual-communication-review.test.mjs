// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { reviewVirtualCommunication, reviewTopologyCommunication, reviewTargetCommunication } from '../tools/virtual-communication-review.mjs';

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

test('selected topology review rejects missing or altered directed deliveries', () => {
  const topology = { schema: 'zarc.studio-portable-topology/1', source_commit: commit,
    architecture: 'zonal', nodes: [{ id: 'a', enabled: true }, { id: 'b', enabled: true }],
    links: [{ from: 'a', to: 'b', kind: 'network' }] };
  const topologyBytes = Buffer.from(JSON.stringify(topology));
  const topologySha = hash(topologyBytes);
  const records = [['a', 'b'], ['b', 'a']].map(([source, destination], i) => {
    const wire = Buffer.alloc(20);
    wire[0] = 1; wire[1] = 1; wire[2] = ((i + 1) * 17) % 101;
    wire.writeUInt32LE(1, 4); wire.writeUInt32LE(i + 1, 8);
    wire.writeUInt32LE(1000, 12); wire.writeUInt32LE(1, 16);
    return { sequence: i + 1, source, destination, path: [source, destination],
      value: wire[2], request_hex: wire.toString('hex'), reply_hex: '00' + wire.toString('hex'),
      host_roundtrip_ns: 20 };
  });
  const report = { schema: 'zarc.topology-communication/1', source_commit: commit,
    topology_sha256: topologySha, architecture: 'zonal', result: 'PASS_SCOPED',
    scope: 'HOST_PROCESS_TCP_LOOPBACK', target_communication: 'NOT RUN',
    physical_hardware: 'NOT RUN', acceptance: 'NOT RUN', target_images: [],
    host_images: ['a', 'b'].map((ecu, i) => ({ ecu, sha256: digest, composition_sha256: digest,
      host_library: 'ecu-0' + i + '/runtime.so' })), records };
  const inspect = () => {
    const bytes = Buffer.from(JSON.stringify(report));
    return reviewTopologyCommunication(bytes, hash(bytes), commit, topologyBytes, topologySha);
  };
  assert.equal(inspect().rows.length, 2);
  records[1].path = ['a', 'b'];
  assert.throws(inspect, /observation/);
  records.pop();
  assert.throws(inspect, /coverage/);
});

test('target review requires all directed sends, forwards and receives', () => {
  const names = ['a', 'b', 'c'];
  const topology = { schema: 'zarc.studio-portable-topology/1', source_commit: commit,
    architecture: 'zonal', nodes: names.map(id => ({ id, enabled: true })),
    links: [{ from: 'a', to: 'b', kind: 'network' }, { from: 'b', to: 'c', kind: 'network' }] };
  const topologyBytes = Buffer.from(JSON.stringify(topology)), topologySha = hash(topologyBytes);
  const observations = names.map(ecu => ({ ecu, events: [] }));
  for (let src = 0; src < 3; src++) for (let dst = 0; dst < 3; dst++) {
    if (src === dst) continue;
    const value = (src * 17 + dst * 7) % 101;
    observations[src].events.push(['SEND', src, dst, value]);
    if (Math.abs(src - dst) === 2) observations[1].events.push(['FORWARD', src, dst, value]);
    observations[dst].events.push(['RECEIVE', src, dst, value]);
  }
  const report = { schema: 'zarc.target-topology-communication/1', source_commit: commit,
    topology_sha256: topologySha, architecture: 'zonal',
    zephyr_commit: '413b789deb391d3a37d06b463288a5fe765ee57e',
    scope: 'ZEPHYR_RENODE_UDP_VIRTUAL_ETHERNET', result: 'PASS_SCOPED',
    signal_semantics: 'SYNTHETIC_ZARC_VALUE', physical_hardware: 'NOT RUN', acceptance: 'NOT RUN',
    images: names.map((ecu, i) => ({ ecu, elf: 'ecu-0' + i + '/build/zephyr/zephyr.elf',
      sha256: digest, uart_sha256: digest, composition_sha256: digest })), observations };
  const inspect = () => {
    const bytes = Buffer.from(JSON.stringify(report));
    return reviewTargetCommunication(bytes, hash(bytes), commit, topologyBytes, topologySha);
  };
  assert.equal(inspect().rows.length, 3);
  observations[1].events.pop();
  assert.throws(inspect, /route evidence/);
  report.scope = 'PHYSICAL';
  assert.throws(inspect, /scope/i);
});
