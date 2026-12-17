// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WS1 core-environment kernel tests: the orchestrator must execute the fixed
// build order over the admitted stacks, emit the 20 Demo A legs with honest
// statuses, and produce a byte-identical deterministic report. No wall-clock,
// no network, no pixel or acceptance claims — everything here is SIMULATED.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createDemoEnvironment,DEMO_ENVIRONMENT_REPORT_SCHEMA,DEMO_A_SCENARIO,BUILD_ORDER,DEMO_A_LEGS} from '../lab/demo-environment-core.mjs';
import {loadContractPackage} from '../contracts/contract-package.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
// The CLI hands the kernel the vendored contract package (S51-08 integrity
// record); the kernel-level tests mirror that admission so the full 20-leg
// contract can be asserted, while the REFUSED path is tested separately.
const contractPackage=await loadContractPackage({readFile:relative=>readFileSync(resolve(ROOT,relative))});
const runOnce=async()=>createDemoEnvironment({seed:7,contractPackage}).run();

test('the report schema, scenario and frozen build order are exactly as declared',async()=>{
 assert.equal(DEMO_ENVIRONMENT_REPORT_SCHEMA,'zarc-studio.demo-environment-report/1');
 assert.match(DEMO_A_SCENARIO,/Reference demonstration A/);
 assert.deepEqual([...BUILD_ORDER],['project','twin','physics','sensor','adas','comm','measurement','diagnostics','runtime']);
 assert.equal(DEMO_A_LEGS.length,20,'mission §51 declares exactly 20 legs');
 assert.deepEqual(DEMO_A_LEGS.map(l=>l.id),Array.from({length:20},(_,i)=>'S51-'+String(i+1).padStart(2,'0')));
 const kernel=createDemoEnvironment({seed:7});
 assert.equal(kernel.schema,DEMO_ENVIRONMENT_REPORT_SCHEMA);
 assert.throws(()=>createDemoEnvironment({seed:7,stepMs:50}),/100 ms logical step/);
 assert.throws(()=>createDemoEnvironment({seed:-1}),/uint32/);
});

test('a full run is overall PASS with 17 PASS + 3 honest PARTIAL legs and no FAIL',async()=>{
 const report=await runOnce();
 assert.equal(report.schema,DEMO_ENVIRONMENT_REPORT_SCHEMA);
 assert.equal(report.demo,'a');
 assert.equal(report.overall,'PASS');
 assert.equal(report.legs.length,20);
 const byStatus=Object.fromEntries(['PASS','PARTIAL','FAIL','REFUSED'].map(s=>[s,report.legs.filter(l=>l.status===s).length]));
 assert.deepEqual(byStatus,{PASS:17,PARTIAL:3,FAIL:0,REFUSED:0});
 const partials=report.legs.filter(l=>l.status==='PARTIAL').map(l=>l.id).sort();
 assert.deepEqual(partials,['S51-02','S51-10','S51-12'],'the capped legs are exactly the procedural-geometry, fixture-runtime and dynamics-level claims');
 assert.equal(report.refusals.length,2);
 const refusalIds=report.refusals.map(r=>r.id).sort();
 assert.deepEqual(refusalIds,['S51-09-bit-level','S51-10-bridge']);
 for(const leg of report.legs)assert.equal(leg.informationClass,'SIMULATED',leg.id);
});

test('the report carries the mandatory honesty fields',async()=>{
 const report=await runOnce();
 assert.equal(report.informationClass,'SIMULATED');
 assert.equal(report.basis,'simulated');
 assert.equal(report.acceptance,'NOT RUN');
 assert.match(report.clock.source,/wall time is never a source/);
 assert.deepEqual(report.buildOrder,BUILD_ORDER);
 assert.equal(report.stages.length,9);
 for(const stage of report.stages){
  assert.notEqual(stage.status,'PENDING','every stage reaches a terminal status: '+stage.stage);
  assert.ok(['PASS','PARTIAL'].includes(stage.status),stage.stage+': '+stage.status);
 }
 assert.match(report.interpretation,/not physical qualification/);
 assert.match(report.interpretation,/FIXTURE/);
});

test('two kernels with the same seed produce byte-identical reports',async()=>{
 const a=await runOnce();
 const b=await runOnce();
 assert.equal(JSON.stringify(a),JSON.stringify(b),'the deterministic environment regenerates byte-identically');
});

test('S51-10 runs the loopback FIXTURE session through RUNNING to a completed terminal state',async()=>{
 const report=await runOnce();
 const leg=report.legs.find(l=>l.id==='S51-10');
 assert.equal(leg.status,'PARTIAL');
 assert.equal(leg.evidence.session.evidence_class,'FIXTURE');
 assert.equal(leg.evidence.session.real_interop,false);
 assert.equal(leg.evidence.session.acceptance,'NOT RUN');
 const trace=leg.evidence.session.stateTrace;
 assert.ok(trace.some(t=>t.from==='DEPLOYED'&&t.to==='RUNNING'),'the state trace passes through RUNNING');
 assert.ok(trace.some(t=>t.from==='CONFIGURED'&&t.to==='DEPLOYED'));
 assert.equal(leg.evidence.session.state,'STOPPED','the fixture run completes its lifecycle');
 assert.equal(leg.evidence.terminal,'COMPLETED','the loopback transport reports a completed terminal state');
 for(const artifact of leg.evidence.generatedArtifacts){
  assert.equal(artifact.execution,'NOT RUN','generated code is never claimed executed');
  assert.equal(artifact.acceptance,'NOT RUN');
 }
 assert.match(report.refusals.find(r=>r.id==='S51-10-bridge').reason,/Linux/);
});

test('S51-08 records an honest REFUSED leg when no contract package is supplied',async()=>{
 const report=await createDemoEnvironment({seed:7}).run();
 const leg=report.legs.find(l=>l.id==='S51-08');
 assert.equal(leg.status,'REFUSED','the gap is recorded, never silently skipped');
 assert.equal(report.overall,'PASS_WITH_RECORDED_REFUSALS');
 assert.ok(report.refusals.some(r=>r.id==='S51-08'));
 // With the real contract package the same leg passes (asserted in the full run).
 assert.equal(contractPackage.digests&&Object.keys(contractPackage.digests).length>0,true);
});

test('S51-18 round-trips project, architecture snapshot, twin dataset and twin byte-exactly',async()=>{
 const report=await runOnce();
 const leg=report.legs.find(l=>l.id==='S51-18');
 assert.equal(leg.status,'PASS');
 assert.equal(leg.evidence.projectByteIdenticalRoundTrip,true);
 assert.equal(leg.evidence.datasetRoundTrip,true,'the twin dataset re-serializes byte-identically after reopen');
 assert.equal(leg.evidence.engineClosed,true);
 assert.ok(leg.evidence.architectureSnapshotReopened);
});

test('S51-19/S51-20 replay a fresh independent session with exactly-zero deltas',async()=>{
 const report=await runOnce();
 const repeat=report.legs.find(l=>l.id==='S51-19');
 const repro=report.legs.find(l=>l.id==='S51-20');
 assert.equal(repeat.status,'PASS');
 assert.equal(repro.status,'PASS');
 assert.equal(repeat.evidence.freshProviderIdentity,true,'run B has a fresh session identity');
 assert.equal(repro.evidence.maxSignalDelta,0,'the environment contains no stochastic element');
 assert.equal(repro.evidence.payloadByteIdentical,true);
 assert.equal(repro.evidence.replayFrameByteIdentical,true);
 assert.notEqual(report.session.runA.id,report.session.runB.id,'run B is a fresh session identity');
});

test('the trace rides one synthetic clock and ends where the measurement session ended',async()=>{
 const report=await runOnce();
 assert.equal(report.clock.stepMs,100);
 assert.equal(report.clock.elapsedMs,report.trace.length*100);
 assert.ok(report.trace.length>0);
 const first=report.trace[0];
 const last=report.trace.at(-1);
 assert.equal(first.timeMs,100,'the first sample follows the first 100 ms tick');
 assert.equal(last.timeMs,report.clock.elapsedMs);
 for(let i=1;i<report.trace.length;i++)assert.equal(report.trace[i].timeMs-report.trace[i-1].timeMs,100);
});