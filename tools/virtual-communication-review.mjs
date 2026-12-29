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

async function main() {
  const [file, sha, commit, ...extra] = process.argv.slice(2);
  insist(file && sha && commit && extra.length === 0,
    'Usage: node tools/virtual-communication-review.mjs report.json SHA256 ZARC_COMMIT');
  const stat = await lstat(file);
  insist(stat.isFile() && stat.size <= 65536, 'Regular bounded report required');
  const bytes = await readFile(file);
  console.log(JSON.stringify(reviewVirtualCommunication(bytes, sha, commit), null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
