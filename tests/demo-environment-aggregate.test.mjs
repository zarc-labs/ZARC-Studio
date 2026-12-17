/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Demo-orchestrator aggregate evidence pin (mission §51–§55 in ONE integrated
   environment). These tests pin the COMMITTED aggregate evidence file and its
   evidence/README.md entry statically — they never re-execute the demos, so
   they are host-independent (Demo C's OAIF/ZARC-peer status is host-dependent
   and is deliberately asserted only as a recorded status, never re-derived).
   A future evidence refresh must update the pinned digests deliberately
   (historical pin + reviewed successor), never to silence a failure. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const EVIDENCE_PATH='evidence/demo-environment-all-20261216.json';
// R3b refresh (2026-12-16): Demo C OAIF consumption refreshed from
// SKIPPED-EXPLICIT (no checkout at assessment time) to CONSUMED against the
// verified sibling checkout C:/workspace/OAIF @ f91799e (11/11 artifacts,
// 83 rows). Demo A project bytes drifted with the merged main base. The
// historical aggregate digest is preserved via Git history and the README —
// reviewed successor, never used to silence a failure.
const COMMITTED_AGGREGATE_SHA256='c96273f1e01e10ce6f2746cae0681dd97d7198a5d6f85eb5b039c817c3fd7005';
const HISTORICAL_AGGREGATE_SHA256='df8122ee0a37fc6c726e1330df06ec6ed3802a1a2b8b43eff422dc81c6ec2c18';
const COMMITTED_DEMO_B_SHA256='fef11ac8604325b4a31d0c4f70eef340b376cee9f945fe0296aa321fb64b4e51';
// Historical Demo B digest before the ws1Integration correction; preserved via
// Git history (the corrected record supersedes it — reviewed successor).
const HISTORICAL_DEMO_B_SHA256='26ea9777c9fadc78678ee87880628f50817d7ec37a4943e8923d4fe0ba19289d';
const sha256=path=>createHash('sha256').update(readFileSync(new URL('../'+path,import.meta.url))).digest('hex');

const report=JSON.parse(readFileSync(new URL('../'+EVIDENCE_PATH,import.meta.url),'utf8'));

test('the committed aggregate evidence file is digest-pinned',()=>{
 assert.equal(sha256(EVIDENCE_PATH),COMMITTED_AGGREGATE_SHA256,
  'the committed aggregate artifact must match its pinned digest; a legitimate refresh updates this pin deliberately');
});

test('the aggregate carries schema /2, one process, all five demos in blueprint order',()=>{
 assert.equal(report.schema,'zarc-studio.demo-environment-report/2');
 assert.equal(report.mode,'all');
 assert.equal(report.overall,'PASS');
 assert.deepEqual(report.demoOrder,['a','b','c','d','e']);
 assert.deepEqual(report.kernelBuildOrder,['project','twin','physics','sensor','adas','comm','measurement','diagnostics','runtime']);
 assert.deepEqual(Object.keys(report.reports),['a','b','c','d','e']);
 // Each embedded demo report keeps its own committed schema.
 assert.equal(report.reports.a.schema,'zarc-studio.demo-environment-report/1');
 assert.equal(report.reports.b.schema,'zarc-studio.demo-b-live-report/1');
 assert.equal(report.reports.c.schema,'zarc-studio.demo-c-live/1');
 assert.equal(report.reports.d.schema,'zarc-studio.demo-d-live/1');
 assert.equal(report.reports.e.schema,'zarc-studio.demo-e-live-report/1');
 // Per-demo tallies: A 20 legs (17 PASS + 3 honest PARTIAL), B 12, C 13, D 7, E 14.
 assert.equal(report.perDemo.a.tally.total,20);
 assert.equal(report.perDemo.a.tally.pass,17);
 assert.equal(report.perDemo.a.tally.partial,3);
 assert.equal(report.perDemo.a.tally.fail,0);
 assert.equal(report.perDemo.b.tally.total,12);
 assert.equal(report.perDemo.b.tally.pass,12);
 assert.equal(report.perDemo.c.tally.total,13);
 assert.equal(report.perDemo.c.tally.pass,13);
 assert.equal(report.perDemo.d.tally.total,7);
 assert.equal(report.perDemo.d.tally.pass,7);
 assert.equal(report.perDemo.e.tally.total,14);
 assert.equal(report.perDemo.e.tally.pass,14);
 for(const demo of ['a','b','c','d','e'])assert.equal(report.perDemo[demo].overall,'PASS',demo);
});

test('the aggregate preserves every honest boundary of the embedded runs',()=>{
 assert.equal(report.informationClass,'SIMULATED');
 assert.equal(report.basis,'simulated');
 assert.equal(report.acceptance,'NOT RUN');
 // Demo A kernel: fixture-class runtime session + recorded refusals embedded.
 assert.equal(report.reports.a.acceptance,'NOT RUN');
 assert.equal(report.reports.a.refusals.length,2);
 assert.deepEqual(report.reports.a.refusals.map(r=>r.id).sort(),['S51-09-bit-level','S51-10-bridge']);
 // Demo B: SIMULATION_ONLY campaign, real loopback transports verified,
 // gRPC/DDS/FIBEX refusals preserved inside the feasibility record.
 assert.equal(report.reports.b.classification,'SIMULATION_ONLY');
 assert.equal(report.reports.b.transports.allVerified,true);
 const refused=report.reports.b.protocolFeasibility.refusals.map(r=>r.protocol);
 for(const protocol of ['gRPC','DDS'])assert.ok(refused.includes(protocol),protocol+' refusal preserved');
 assert.ok(refused.some(p=>p.startsWith('FIBEX')),'FIBEX refusal preserved');
 // Demo C: loopback FIXTURE, real_interop false, bridge NOT-RUN with reason.
 assert.equal(report.reports.c.evidence_class,'FIXTURE');
 assert.equal(report.reports.c.real_interop,false);
 assert.equal(report.reports.c.acceptance,'NOT RUN');
 assert.equal(report.reports.c.bridge.status,'NOT-RUN');
 assert.match(report.reports.c.bridge.reason,/Linux/);
 // Demo D: synthetic clock, VIRTUAL_ONLY isolation, acceptance NOT RUN.
 assert.equal(report.reports.d.informationClass,'SIMULATED');
 assert.equal(report.reports.d.acceptance,'NOT RUN');
 // Demo E: simulated cockpit, acceptance NOT RUN, capture surface honestly labelled.
 assert.equal(report.reports.e.informationClass,'SIMULATED');
 assert.equal(report.reports.e.acceptance,'NOT RUN');
 assert.match(report.reports.e.interpretation,/not rendered-image quality claims/);
});

test('the Demo B orchestrator-consumption dependency is recorded, never faked',()=>{
 const refusal=report.refusals.find(r=>r.id==='ws1-consumption-b');
 assert.ok(refusal,'the aggregate top level records the Demo B dependency');
 assert.match(refusal.reason,/no read-only session API/);
 const ws1=report.reports.b.ws1Integration;
 assert.equal(ws1.status,'PENDING_WS1');
 assert.equal(ws1.recordedNotFaked,true);
 assert.deepEqual(ws1.blueprintLegsRequiringOrchestrator.length,3);
 assert.ok(ws1.remainingDependencies.length>=3,
  'the precise remaining dependencies (core API, injection seam, actor model) are recorded');
 // The stale "core is not on this branch" claim is gone from the committed record.
 assert.doesNotMatch(ws1.reason,/is not on this branch/);
});

test('the evidence README pins the current digests and preserves the historical Demo B pin',()=>{
 const readme=readFileSync(new URL('../evidence/README.md',import.meta.url),'utf8');
 assert.ok(readme.includes(COMMITTED_AGGREGATE_SHA256),'the README records the aggregate digest');
 assert.ok(readme.includes(HISTORICAL_AGGREGATE_SHA256),'the README preserves the historical aggregate digest (R3b OAIF-consumption refresh)');
 assert.ok(readme.includes(COMMITTED_DEMO_B_SHA256),'the README records the corrected Demo B digest');
 assert.ok(readme.includes(HISTORICAL_DEMO_B_SHA256),'the historical Demo B digest stays recorded (Git history preserves the prior blob)');
 assert.equal(sha256('evidence/demo-b-live-20261216.json'),COMMITTED_DEMO_B_SHA256,'Demo B evidence matches its corrected pin');
});