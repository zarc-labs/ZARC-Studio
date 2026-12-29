#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto';
import { readFile, lstat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const SCHEMA = 'zarc.virtual-communication-demo/1';
const cases = [
  ['value-17', 0, 17, 1], ['value-83', 0, 83, 2],
  ['repeat', 0, 83, 2], ['incompatible-version', 1, 12, 3],
  ['receiver-offline', 2, 42, 3], ['receiver-restarted', 0, 42, 3]
];
const insist = (condition, message) => { if (!condition) throw new Error(message); };
const pin = (value, n) => typeof value === 'string' && new RegExp('^[a-f0-9]{' + n + '}$').test(value);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

/** Inspect a bounded producer report. A matching digest does not prove authenticity. */
export function reviewVirtualCommunication(bytes, expectedSha256, expectedCommit) {
  insist(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= 65536, 'Report size refused');
  insist(pin(expectedSha256, 64) && hash(bytes) === expectedSha256, 'Report digest mismatch');
  insist(pin(expectedCommit, 40), 'Exact source commit required');
  const report = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  insist(report?.schema === SCHEMA && report.source_commit === expectedCommit &&
    report.result === 'PASS_SCOPED' && report.transport === 'TCP_LOOPBACK' &&
    report.execution === 'LOCAL_PROCESSES' && report.target_firmware === 'NOT RUN' &&
    report.physical_hardware === 'NOT RUN' && report.acceptance === 'NOT RUN',
    'Unexpected scope or source identity');
  insist(pin(report.bridge_sha256, 64) &&
    pin(report.source_sha256?.['src/runtime/core/src/core.c'], 64) &&
    pin(report.source_sha256?.['src/runtime/core/include/zarc/core.h'], 64) &&
    pin(report.source_sha256?.['demo_bridge.c'], 64), 'Missing source identities');
  insist(Array.isArray(report.records) && report.records.length === cases.length, 'Incomplete campaign');
  const rows = cases.map(([name, status, value, id], index) => {
    const record = report.records[index];
    insist(record?.case === name && record.status === status &&
      Number.isSafeInteger(record.host_roundtrip_ns) && record.host_roundtrip_ns >= 0 &&
      typeof record.request_hex === 'string' && /^[a-f0-9]{40}$/.test(record.request_hex) &&
      typeof record.reply_hex === 'string' && /^[a-f0-9]{42}$/.test(record.reply_hex),
      'Invalid record: ' + name);
    const request = Buffer.from(record.request_hex, 'hex');
    const reply = Buffer.from(record.reply_hex, 'hex');
    insist(request[0] === (name === 'incompatible-version' ? 2 : 1) &&
      request[1] === 1 && request[2] === value && request[3] === 0 &&
      request.readUInt32LE(4) === 1 && request.readUInt32LE(8) === id &&
      request.readUInt32LE(12) === 1000 && request.readUInt32LE(16) === 1 &&
      reply[0] === status &&
      (status === 0 ? reply.subarray(1).equals(request) : reply.subarray(1).equals(Buffer.alloc(20))),
      'Frame mismatch: ' + name);
    return { name, status: ['DELIVERED', 'REFUSED', 'UNAVAILABLE'][status],
      value, hostRoundtripNs: record.host_roundtrip_ns };
  });
  return { schema: 'zarc-studio.virtual-communication-review/1', sourceCommit: expectedCommit,
    reportSha256: expectedSha256, scope: 'HOST_PROCESS_TCP_LOOPBACK', rows,
    targetFirmware: 'NOT RUN', physicalHardware: 'NOT RUN', acceptance: 'NOT RUN',
    authenticity: 'NOT VERIFIED' };
}

/** Recheck the selected topology and every directed host-process delivery. */
export function reviewTopologyCommunication(bytes, expectedSha256, commit, topologyBytes, topologySha256) {
  insist(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= 1048576 &&
    pin(expectedSha256, 64) && hash(bytes) === expectedSha256 && pin(commit, 40),
    'Invalid report identity');
  insist(Buffer.isBuffer(topologyBytes) && topologyBytes.length > 0 && topologyBytes.length <= 262144 &&
    pin(topologySha256, 64) && hash(topologyBytes) === topologySha256, 'Invalid topology identity');
  const decode = b => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b));
  const report = decode(bytes), topology = decode(topologyBytes);
  insist(report?.schema === 'zarc.topology-communication/1' && report.source_commit === commit &&
    report.topology_sha256 === topologySha256 && report.result === 'PASS_SCOPED' &&
    report.scope === 'HOST_PROCESS_TCP_LOOPBACK' && report.target_communication === 'NOT RUN' &&
    report.physical_hardware === 'NOT RUN' && report.acceptance === 'NOT RUN' &&
    topology?.schema === 'zarc.studio-portable-topology/1' && topology.source_commit === commit &&
    report.architecture === topology.architecture, 'Scope or revision mismatch');
  insist(Array.isArray(topology.nodes) && topology.nodes.length <= 16 &&
    topology.nodes.every(n => typeof n.id === 'string' && typeof n.enabled === 'boolean') &&
    new Set(topology.nodes.map(n => n.id)).size === topology.nodes.length &&
    Array.isArray(topology.links) && topology.links.length <= 512, 'Invalid topology inventory');
  const nodes = topology.nodes.filter(n => n.enabled).map(n => n.id).sort();
  insist(nodes.length >= 2 && nodes.length <= 16, 'Invalid enabled ECU count');
  const graph = new Map(nodes.map(n => [n, new Set()]));
  const all = new Set(topology.nodes.map(n => n.id));
  for (const link of topology.links) {
    insist(all.has(link.from) && all.has(link.to) && link.from !== link.to &&
      ['network', 'power'].includes(link.kind), 'Invalid link');
    if (link.kind === 'network' && graph.has(link.from) && graph.has(link.to)) {
      graph.get(link.from).add(link.to);
      graph.get(link.to).add(link.from);
    }
  }
  const expected = new Map();
  for (const start of nodes) {
    const paths = new Map([[start, [start]]]), queue = [start];
    for (const current of queue) for (const next of [...graph.get(current)].sort()) {
      if (!paths.has(next)) { paths.set(next, [...paths.get(current), next]); queue.push(next); }
    }
    insist(paths.size === nodes.length, 'Disconnected topology');
    for (const dest of nodes) if (dest !== start) expected.set(start + '\\0' + dest, paths.get(dest));
  }
  insist(Array.isArray(report.host_images) && report.host_images.length === nodes.length &&
    report.host_images.every((image, i) => image.ecu === nodes[i] && pin(image.sha256, 64) &&
      pin(image.composition_sha256, 64) && /^ecu-[0-9]{2}\/runtime\.(so|dll)$/.test(image.host_library)),
    'Invalid host image inventory');
  insist(Array.isArray(report.target_images) && (report.target_images.length === 0 ||
    report.target_images.length === nodes.length && report.target_images.every((image, i) =>
      image.ecu === nodes[i] && pin(image.elf_sha256, 64) &&
      image.linkage === 'ZARC_SYMBOLS_PRESENT' && image.emulation === 'PASS_SCOPED')),
    'Invalid target inventory');
  insist(Array.isArray(report.records) && report.records.length === expected.size, 'Incomplete route coverage');
  const seen = new Set();
  const rows = report.records.map((r, i) => {
    const key = r.source + '\\0' + r.destination;
    const path = expected.get(key);
    insist(path && !seen.has(key) && JSON.stringify(path) === JSON.stringify(r.path) &&
      r.sequence === i + 1 && r.value === ((i + 1) * 17) % 101 &&
      Number.isSafeInteger(r.host_roundtrip_ns) && r.host_roundtrip_ns >= 0 &&
      typeof r.request_hex === 'string' && /^[a-f0-9]{40}$/.test(r.request_hex) &&
      typeof r.reply_hex === 'string' && /^[a-f0-9]{42}$/.test(r.reply_hex), 'Invalid route observation');
    const wire = Buffer.from(r.request_hex, 'hex');
    insist(wire[0] === 1 && wire[1] === 1 && wire[2] === r.value && wire[3] === 0 &&
      wire.readUInt32LE(4) === 1 && wire.readUInt32LE(8) === r.sequence &&
      wire.readUInt32LE(12) === 1000 && wire.readUInt32LE(16) === 1 &&
      r.reply_hex === '00' + r.request_hex, 'Route payload mismatch');
    seen.add(key);
    return { source: r.source, destination: r.destination, hops: path.length - 1,
      value: r.value, hostRoundtripNs: r.host_roundtrip_ns };
  });
  return { schema: 'zarc-studio.topology-communication-review/1', sourceCommit: commit,
    topologySha256, reportSha256: expectedSha256, architecture: report.architecture,
    scope: report.scope, rows, hostImages: report.host_images.length,
    emulatedTargetImages: report.target_images.length, targetCommunication: 'NOT RUN',
    physicalHardware: 'NOT RUN', acceptance: 'NOT RUN', authenticity: 'NOT VERIFIED' };
}


/** Verify the scoped Zephyr/Renode campaign inventory and per-ECU route observations. */
export function reviewTargetCommunication(bytes, expectedSha256, commit, topologyBytes, topologySha256) {
  insist(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= 1048576 &&
    pin(expectedSha256, 64) && hash(bytes) === expectedSha256 && pin(commit, 40),
    'Invalid report identity');
  insist(Buffer.isBuffer(topologyBytes) && topologyBytes.length > 0 && topologyBytes.length <= 262144 &&
    pin(topologySha256, 64) && hash(topologyBytes) === topologySha256, 'Invalid topology identity');
  const decode = b => JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b));
  const report = decode(bytes), topology = decode(topologyBytes);
  insist(report?.schema === 'zarc.target-topology-communication/1' && report.source_commit === commit &&
    report.topology_sha256 === topologySha256 && report.result === 'PASS_SCOPED' &&
    report.scope === 'ZEPHYR_RENODE_UDP_VIRTUAL_ETHERNET' &&
    report.zephyr_commit === '413b789deb391d3a37d06b463288a5fe765ee57e' &&
    report.signal_semantics === 'SYNTHETIC_ZARC_VALUE' &&
    report.physical_hardware === 'NOT RUN' && report.acceptance === 'NOT RUN' &&
    topology?.schema === 'zarc.studio-portable-topology/1' && topology.source_commit === commit &&
    report.architecture === topology.architecture, 'Scope or revision mismatch');
  insist(Array.isArray(topology.nodes) && topology.nodes.length <= 16 &&
    topology.nodes.every(n => typeof n.id === 'string' && typeof n.enabled === 'boolean') &&
    new Set(topology.nodes.map(n => n.id)).size === topology.nodes.length &&
    Array.isArray(topology.links) && topology.links.length <= 512, 'Invalid topology inventory');
  const nodes = topology.nodes.filter(n => n.enabled).map(n => n.id).sort();
  insist(nodes.length >= 2 && nodes.length <= 16, 'Invalid enabled ECU count');
  const graph = new Map(nodes.map(n => [n, new Set()]));
  const all = new Set(topology.nodes.map(n => n.id));
  for (const link of topology.links) {
    insist(all.has(link.from) && all.has(link.to) && link.from !== link.to &&
      ['network', 'power'].includes(link.kind), 'Invalid link');
    if (link.kind === 'network' && graph.has(link.from) && graph.has(link.to)) {
      graph.get(link.from).add(link.to);
      graph.get(link.to).add(link.from);
    }
  }
  const expected = nodes.map(() => []);
  for (let src = 0; src < nodes.length; src++) {
    const start = nodes[src], paths = new Map([[start, [start]]]), queue = [start];
    for (const current of queue) for (const next of [...graph.get(current)].sort()) {
      if (!paths.has(next)) { paths.set(next, [...paths.get(current), next]); queue.push(next); }
    }
    insist(paths.size === nodes.length, 'Disconnected topology');
    for (let dst = 0; dst < nodes.length; dst++) {
      if (src === dst) continue;
      const path = paths.get(nodes[dst]);
      path.forEach((name, position) => expected[nodes.indexOf(name)].push([
        position === 0 ? 'SEND' : position === path.length - 1 ? 'RECEIVE' : 'FORWARD',
        src, dst, (src * 17 + dst * 7) % 101
      ]));
    }
  }
  insist(Array.isArray(report.images) && report.images.length === nodes.length &&
    report.images.every((image, i) => image.ecu === nodes[i] &&
      image.elf === 'ecu-' + String(i).padStart(2, '0') + '/build/zephyr/zephyr.elf' &&
      pin(image.sha256, 64) && pin(image.uart_sha256, 64) && pin(image.composition_sha256, 64)),
    'Invalid target image inventory');
  insist(Array.isArray(report.observations) && report.observations.length === nodes.length,
    'Incomplete ECU observations');
  const canonical = rows => rows.map(row => JSON.stringify(row)).sort();
  const rows = report.observations.map((observation, i) => {
    insist(observation.ecu === nodes[i] && Array.isArray(observation.events) &&
      JSON.stringify(canonical(observation.events)) === JSON.stringify(canonical(expected[i])),
      'Target route evidence mismatch');
    return { ecu: nodes[i], events: observation.events.length, imageSha256: report.images[i].sha256,
      uartSha256: report.images[i].uart_sha256 };
  });
  return { schema: 'zarc-studio.target-topology-communication-review/1', sourceCommit: commit,
    topologySha256, reportSha256: expectedSha256, architecture: report.architecture,
    scope: report.scope, rows, signalSemantics: 'SYNTHETIC_ZARC_VALUE',
    physicalHardware: 'NOT RUN', acceptance: 'NOT RUN', authenticity: 'NOT VERIFIED' };
}

async function main() {
  const [file, sha, commit, topology, topologySha, ...extra] = process.argv.slice(2);
  insist(file && sha && commit && extra.length === 0 && Boolean(topology) === Boolean(topologySha),
    'Usage: node tools/virtual-communication-review.mjs report.json SHA256 ZARC_COMMIT [topology.json TOPOLOGY_SHA256]');
  const stat = await lstat(file);
  insist(stat.isFile() && stat.size <= 1048576, 'Regular bounded report required');
  const bytes = await readFile(file);
  if (topology) {
    const t = await lstat(topology);
    insist(t.isFile() && t.size <= 262144, 'Regular bounded topology required');
  }
  const result = topology
    ? (JSON.parse(bytes.toString('utf8')).schema === 'zarc.target-topology-communication/1'
      ? reviewTargetCommunication(bytes, sha, commit, await readFile(topology), topologySha)
      : reviewTopologyCommunication(bytes, sha, commit, await readFile(topology), topologySha))
    : reviewVirtualCommunication(bytes, sha, commit);
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
