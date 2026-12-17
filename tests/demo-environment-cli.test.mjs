// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WS1/demo-orchestrator CLI tests: the headless runner must exit 0 only on an
// overall PASS run, write the deterministic report artifact, regenerate it
// byte-identically, and record honest refusals for the Linux-only bridge
// transport instead of faking a run. Since the demo-orchestrator integration
// ONE CLI process genuinely drives all five demos: --demo=a keeps the /1
// kernel artifact; --demo=b|c|d|e|all run the sibling runners' exported live
// runs in-process and emit the /2 aggregate wrapping their full reports.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArguments,DEMO_ENVIRONMENT_AGGREGATE_SCHEMA,DEMO_ORDER} from '../tools/demo-environment.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const CLI=join(ROOT,'tools','demo-environment.mjs');

const runCli=(args)=>spawnSync(process.execPath,[CLI,...args],{cwd:ROOT,encoding:'utf8',timeout:300000});
// The Demo E section loads the admitted Babylon.js build, which writes its own
// version banner to stdout; the CLI summary JSON always starts at the first
// '{' on its own, so parse from there instead of assuming a clean stdout.
const parseSummary=(stdout)=>JSON.parse(stdout.slice(stdout.indexOf('{')));

test('argument parsing admits exactly the documented flags',()=>{
 assert.deepEqual(parseArguments([]),{demo:'a',out:null,seed:7,transport:'loopback',help:false});
 assert.equal(parseArguments(['--demo=all']).demo,'all');
 assert.equal(parseArguments(['--seed','42']).seed,42);
 assert.equal(parseArguments(['--transport','bridge']).transport,'bridge');
 assert.throws(()=>parseArguments(['--demo=z']),/Unknown demo/);
 assert.throws(()=>parseArguments(['--transport','wireless']),/Unknown transport/);
 assert.throws(()=>parseArguments(['--seed','nan']),/uint32/);
 assert.throws(()=>parseArguments(['--nope']),/Unknown argument/);
});

test('the full Demo A run exits 0 and writes a 20-leg PASS report',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ws1-demo-a-'));
 try{
  const out=join(dir,'report.json');
  const result=runCli(['--demo=a','--out',out]);
  assert.equal(result.status,0,result.stderr);
  const summary=parseSummary(result.stdout);
  assert.equal(summary.schema,'zarc-studio.demo-environment-report/1');
  assert.equal(summary.demo,'a');
  assert.equal(summary.overall,'PASS');
  assert.equal(summary.legs,20);
  assert.equal(summary.passed,17);
  assert.equal(summary.partial,3);
  assert.equal(summary.refusals,2);
  assert.equal(summary.seed,7);
  const written=readFileSync(out,'utf8');
  assert.equal(written.endsWith('}\n'),true,'the artifact ends with a newline');
  const report=JSON.parse(written);
  assert.equal(report.acceptance,'NOT RUN');
  assert.equal(report.informationClass,'SIMULATED');
  const digest=createHash('sha256').update(written).digest('hex');
  assert.equal(digest,summary.reportSha256,'the summary hash matches the written artifact bytes');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('two CLI runs regenerate the report byte-identically (SHA-256 match)',()=>{
 const dir=mkdtempSync(join(tmpdir(),'ws1-demo-a-det-'));
 try{
  const first=runCli(['--demo=a','--out',join(dir,'r1.json')]);
  const second=runCli(['--demo=a','--out',join(dir,'r2.json')]);
  assert.equal(first.status,0,first.stderr);
  assert.equal(second.status,0,second.stderr);
  const a=parseSummary(first.stdout),b=parseSummary(second.stdout);
  assert.equal(a.reportSha256,b.reportSha256,'the written artifact hash is identical across runs');
  assert.equal(readFileSync(join(dir,'r1.json'),'utf8'),readFileSync(join(dir,'r2.json'),'utf8'));
 }finally{rmSync(dir,{recursive:true,force:true});}
});

// RETARGETED (demo-orchestrator integration): the sibling demos are no longer
// refused here — the ONE orchestrator genuinely drives them in-process. The
// honest-refusal contract is preserved where it still applies (bridge transport
// below) and for the Demo B orchestrator-consumption dependency (recorded, not
// faked). These tests now pin the new behaviour: each per-demo flag runs its
// demo and exits 0 with the /2 aggregate wrapping the sibling's own report.
test('per-demo flags genuinely drive the sibling demos with honest tallies',()=>{
 const expected={b:{schema:'zarc-studio.demo-b-live-report/1',legs:12,passed:12},
  c:{schema:'zarc-studio.demo-c-live/1',legs:13,passed:13},
  d:{schema:'zarc-studio.demo-d-live/1',legs:7,passed:7},
  e:{schema:'zarc-studio.demo-e-live-report/1',legs:14,passed:14}};
 for(const demo of ['b','c','d','e']){
  const result=runCli(['--demo='+demo]);
  assert.equal(result.status,0,'demo '+demo+' must genuinely run, not be refused');
  const summary=parseSummary(result.stdout);
  assert.equal(summary.schema,DEMO_ENVIRONMENT_AGGREGATE_SCHEMA);
  assert.equal(summary.mode,'single');
  assert.deepEqual(summary.demos,[demo]);
  assert.equal(summary.overall,'PASS',demo+' must pass');
  const section=summary.perDemo[demo];
  assert.equal(section.schema,expected[demo].schema);
  assert.equal(section.legs,expected[demo].legs,demo+' leg count');
  assert.equal(section.passed,expected[demo].passed,demo+' passed legs');
  assert.match(section.reportContentSha256,/^[\da-f]{64}$/);
  if(demo==='b'){
   // Issue #694 fix: Demo B legs B-02/B-06/B-12 consume the ONE live
   // orchestrator session, so the former ws1-consumption refusal is retired
   // and the embedded report records status CONSUMED with no remaining deps.
   assert.equal(summary.refusals,0,'the resolved Demo B consumption leaves no aggregate refusal');
  }
 }
});

test('the bridge transport is refused with its Linux/CI reason',()=>{
 const result=runCli(['--transport=bridge']);
 assert.equal(result.status,1);
 const refusal=parseSummary(result.stdout);
 assert.equal(refusal.overall,'REFUSED');
 assert.equal(refusal.refusals[0].id,'transport-bridge');
 assert.match(refusal.refusals[0].reason,/Linux/);
});

// RETARGETED (demo-orchestrator integration + issue #694 fix): --demo=all no
// longer runs only Demo A with sibling refusals — it drives all five demos in
// ONE process in the blueprint demo order and emits the /2 aggregate. The
// refusal count drops from 6 (2 kernel + 4 sibling refusals) to 1 (the bridge
// transport refusal) and the Demo B orchestrator-consumption refusal is retired
// because Demo B legs B-02/B-06/B-12 now genuinely consume the read-only kernel
// session; the kernel's own honest refusals stay embedded in the Demo A section.
test('--demo=all drives all five demos in one process under schema /2',()=>{
 const dir=mkdtempSync(join(tmpdir(),'demo-orch-all-'));
 try{
  const out=join(dir,'r.json');
  const result=runCli(['--demo=all','--out',out]);
  assert.equal(result.status,0,result.stderr);
  const summary=parseSummary(result.stdout);
  assert.equal(summary.schema,DEMO_ENVIRONMENT_AGGREGATE_SCHEMA);
  assert.equal(summary.mode,'all');
  assert.deepEqual(summary.demos,[...DEMO_ORDER]);
  assert.equal(summary.overall,'PASS');
  for(const demo of DEMO_ORDER)assert.equal(summary.perDemo[demo].overall,'PASS',demo);
  assert.equal(summary.perDemo.a.legs,20);
  assert.equal(summary.perDemo.a.passed,17);
  assert.equal(summary.refusals,0,'the resolved Demo B kernel-session consumption leaves no aggregate refusal');
  const report=JSON.parse(readFileSync(out,'utf8'));
  assert.equal(report.schema,DEMO_ENVIRONMENT_AGGREGATE_SCHEMA);
  assert.equal(report.acceptance,'NOT RUN');
  assert.equal(report.informationClass,'SIMULATED');
  assert.equal(report.basis,'simulated');
  assert.deepEqual(report.demoOrder,[...DEMO_ORDER]);
  assert.deepEqual(report.kernelBuildOrder,['project','twin','physics','sensor','adas','comm','measurement','diagnostics','runtime']);
  // Every embedded report keeps its own committed schema.
  assert.equal(report.reports.a.schema,'zarc-studio.demo-environment-report/1');
  assert.equal(report.reports.b.schema,'zarc-studio.demo-b-live-report/1');
  assert.equal(report.reports.c.schema,'zarc-studio.demo-c-live/1');
  assert.equal(report.reports.d.schema,'zarc-studio.demo-d-live/1');
  assert.equal(report.reports.e.schema,'zarc-studio.demo-e-live-report/1');
  // The honest boundaries survive the aggregation.
  assert.equal(report.reports.c.evidence_class,'FIXTURE');
  assert.equal(report.reports.c.real_interop,false);
  assert.equal(report.reports.b.classification,'SIMULATION_ONLY');
  assert.equal(report.reports.e.informationClass,'SIMULATED');
  assert.equal(report.reports.a.acceptance,'NOT RUN');
  // Issue #694 fix: the Demo B orchestrator-consumption refusal is retired —
  // legs B-02/B-06/B-12 genuinely consume the read-only kernel session and the
  // embedded Demo B report records status CONSUMED with no remaining deps.
  assert.equal(report.refusals.find(r=>r.id==='ws1-consumption-b'),undefined,'the resolved consumption leaves no stale refusal');
  assert.equal(report.reports.b.ws1Integration.status,'CONSUMED');
  assert.equal(report.reports.b.ws1Integration.recordedNotFaked,true);
  assert.deepEqual(report.reports.b.ws1Integration.remainingDependencies,[]);
  assert.equal(report.reports.b.demoB.execution.mode,'kernel-session','Demo B evidence executes over the kernel session');
  const digest=createHash('sha256').update(readFileSync(out)).digest('hex');
  assert.equal(digest,summary.reportSha256,'the summary hash matches the written artifact bytes');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

// RETARGETED (issue #695 fix): Demo E's DEFAULT media leg now attempts the
// genuine browser capture, whose real-pixel artifact record (PNG/WebM digests
// from encoder timing) is run-specific — the same class of ephemeral content
// Demo B strips from committed PTP evidence. The determinism guarantee is
// therefore scoped to everything EXCEPT the genuine-capture record, which is
// stripped from both runs before comparison; the raw artifact hashes are
// reported, not asserted equal.
test('two --demo=all runs regenerate the aggregate byte-identically apart from the run-specific genuine browser-capture record',()=>{
 const dir=mkdtempSync(join(tmpdir(),'demo-orch-det-'));
 try{
  const first=runCli(['--demo=all','--out',join(dir,'r1.json')]);
  const second=runCli(['--demo=all','--out',join(dir,'r2.json')]);
  assert.equal(first.status,0,first.stderr);
  assert.equal(second.status,0,second.stderr);
  const a=parseSummary(first.stdout),b=parseSummary(second.stdout);
  const strip=text=>{
   const report=JSON.parse(text);
   const step=report.reports?.e?.steps?.find(s=>s.id==='S55-13');
   if(step&&step.evidence&&step.evidence.genuineCapture)step.evidence.genuineCapture='RUN-SPECIFIC-STRIPPED';
   // The per-demo content digest for Demo E covers the genuine-capture record
   // too, so it is run-specific in exactly the same way; normalise it (its
   // shape is asserted below, not its value).
   if(report.perDemo?.e&&step)report.perDemo.e.reportContentSha256='RUN-SPECIFIC-STRIPPED';
   return JSON.stringify(report);
  };
  assert.equal(strip(readFileSync(join(dir,'r1.json'),'utf8')),strip(readFileSync(join(dir,'r2.json'),'utf8')),'the deterministic aggregate content is identical across runs');
  assert.match(a.perDemo?.e?.reportContentSha256??'',/[0-9a-f]{64}/,'the run-specific Demo E digest is still a sha-256');
  assert.match(b.perDemo?.e?.reportContentSha256??'',/[0-9a-f]{64}/,'the run-specific Demo E digest is still a sha-256');
  assert.equal(a.reportSha256.length,64);
  assert.equal(b.reportSha256.length,64);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('--help exits 0 without running the environment',()=>{
 const result=runCli(['--help']);
 assert.equal(result.status,0);
 assert.match(result.stdout,/Usage: node tools\/demo-environment.mjs/);
});