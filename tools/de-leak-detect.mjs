/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S47-02: leak-detection harness over repeated sessions of the bounded
   runtime structures (journals, stream windows, plugin hosts, lifecycle
   stores). Each session is created, exercised and released; heap usage is
   observed before and after the session batch on this host. Bounded capacities
   prevent unbounded growth by construction; this harness measures whether the
   observed heap stays flat within a declared per-session budget. Honest scope:
   heapUsed snapshots include GC noise; without --expose-gc no forced collection
   is claimed. No leak-freedom proof, no hardware claim. */
import { performance } from 'node:perf_hooks';
import { platform, release, arch, cpus, totalmem } from 'node:os';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createJournal, replayJournal } from '../lab/w3-reliability-runtime.mjs';
import { createStreamWindow, createMemoryLedger } from '../lab/w3-perf-stream.mjs';
import { createPluginHost, samplePluginManifestTexts } from '../lab/w3-plugin-host.mjs';
import { createExtensionLifecycleStore } from '../lab/extension-lifecycle.mjs';

export const LEAK_LIMITS = Object.freeze({ minSessions: 1, maxSessions: 200, sessionRecords: 512 });

// One bounded session: create the structures, exercise them to their declared
// capacities, release the references. Returns nothing; the harness observes heap.
function runSession(index) {
 const journal = createJournal({ limit: LEAK_LIMITS.sessionRecords });
 for (let i = 0; i < LEAK_LIMITS.sessionRecords; i++) journal.append({ step: i, value: (i * 31 + index) % 97 });
 replayJournal(journal.snapshot());
 const window = createStreamWindow({ capacity: 64, load: key => 'chunk:' + key });
 for (let i = 0; i < LEAK_LIMITS.sessionRecords; i++) window.touch('tile-' + (i % 128));
 const ledger = createMemoryLedger({ maxBytes: 65536, maxKeys: 32 });
 for (let i = 0; i < 32; i++) ledger.record('key-' + i, 1024);
 const host = createPluginHost({ grants: ['read-project'], trust: [{ publisher: 'fictional.example-labs', authorized: true, license: 'Apache-2.0' }] });
 host.discover(samplePluginManifestTexts());
 const lifecycle = createExtensionLifecycleStore();
 lifecycle.install({ apiVersion: 1, id: 'fictional.leak-' + index, version: '1.0.0', permissions: [], dependencies: [], capabilities: ['signal-definitions'],
  signals: [{ id: 's' + index, schemaVersion: 1, type: 'number', unit: '1' }] });
 // References drop here; nothing escapes the session.
 void journal; void window; void ledger; void host; void lifecycle;
}

export function runLeakDetection({ sessions = 20, maxGrowthPerSessionBytes = null } = {}) {
 if (!Number.isSafeInteger(sessions) || sessions < LEAK_LIMITS.minSessions || sessions > LEAK_LIMITS.maxSessions)
  throw Error('Invalid session count (bounded 1-200)');
 if (!(maxGrowthPerSessionBytes === null || Number.isSafeInteger(maxGrowthPerSessionBytes) && maxGrowthPerSessionBytes > 0))
  throw Error('Invalid per-session growth budget');
 if (typeof globalThis.gc === 'function') globalThis.gc();
 const before = process.memoryUsage();
 const sessionSamples = [];
 for (let index = 0; index < sessions; index++) {
  runSession(index);
  if (index % 10 === 9) { if (typeof globalThis.gc === 'function') globalThis.gc(); sessionSamples.push(process.memoryUsage().heapUsed); }
 }
 if (typeof globalThis.gc === 'function') globalThis.gc();
 const after = process.memoryUsage();
 const heapDeltaBytes = after.heapUsed - before.heapUsed;
 const perSessionBytes = heapDeltaBytes / sessions;
 const verdict = maxGrowthPerSessionBytes === null ? 'NOT SET' : perSessionBytes <= maxGrowthPerSessionBytes ? 'WITHIN' : 'EXCEEDED';
 return {
  schema: 'zarc.studio-w6-leak-detect/1', basis: 'measured-in-this-environment',
  host: { platform: platform(), release: release(), arch: arch(), nodeVersion: process.version, cpuModel: cpus()[0]?.model ?? null, totalMemoryBytes: totalmem() },
  forcedGcAvailable: typeof globalThis.gc === 'function',
  sessions, sessionRecords: LEAK_LIMITS.sessionRecords,
  heapBeforeBytes: before.heapUsed, heapAfterBytes: after.heapUsed,
  heapDeltaBytes, perSessionBytes,
  sessionSamplesBytes: sessionSamples,
  budget: { maxGrowthPerSessionBytes, verdict },
  caveat: 'heapUsed snapshots include GC timing noise; with no forced GC available the delta is an upper bound contaminated by allocation timing, not a leak measurement. Structural bounds (journal limits, LRU capacity, ledger budgets, host record caps) prevent unbounded growth by construction.',
 };
}

function main() {
 const args = process.argv.slice(2);
 const read = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? Number(args[i + 1]) : fallback; };
 const report = runLeakDetection({
  sessions: read('--sessions', 20),
  maxGrowthPerSessionBytes: args.includes('--budget') ? read('--budget', null) : null,
 });
 const text = JSON.stringify(report, null, 2) + '\n';
 const outIndex = args.indexOf('--out');
 if (outIndex >= 0 && args[outIndex + 1]) { writeFileSync(args[outIndex + 1], text); process.stdout.write('wrote ' + args[outIndex + 1] + '\n'); }
 else process.stdout.write(text);
 if (report.budget.verdict === 'EXCEEDED') process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
 try { main(); } catch (error) { process.stderr.write(String(error?.message ?? error) + '\n'); process.exitCode = 1; }
}