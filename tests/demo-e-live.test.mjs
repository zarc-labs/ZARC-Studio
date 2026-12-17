// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// WS4 Demo E live harness: all 14 legs execute on the merged stacks (the two
// former refusals now genuinely run), the twelve retained legs keep the admitted
// w3-demo-e behaviour, and the media leg labels its capture surface truthfully.
// RETARGETED for issue #695: the DEFAULT media leg now runs the genuine browser
// capture (BROWSER-PLAYWRIGHT label, real PNG/WebM artifacts) whenever the
// admitted Playwright/Chromium tooling is provisioned; the headless stub surface
// remains only as the explicitly labelled INJECTED-STUB contract test /
// fallback. The determinism test therefore runs in explicit contract-test mode
// (fully headless and deterministic); the genuine-capture artifact record is
// run-specific real-pixel evidence (runSpecific:true) and is excluded from the
// byte-identity scope — the same honesty scoping already applied to Demo B's
// stripped host-clock PTP estimates in the CLI aggregate test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {runDemoELive,DEMO_E_LIVE_SCHEMA} from '../tools/demo-e-live.mjs';
import {runDemoE} from '../tools/w3-demo-e.mjs';

const IDS=Array.from({length:14},(_,i)=>'S55-'+String(i+1).padStart(2,'0'));
const RETAINED=IDS.filter(id=>!['S55-05','S55-11','S55-13'].includes(id));

test('Demo E live runs all 14 legs with no refusals',async()=>{
 const report=await runDemoELive({browserCapture:false});
 assert.equal(report.schema,DEMO_E_LIVE_SCHEMA);
 assert.equal(report.baseSchema,'zarc-studio.demo-e-report/1');
 assert.equal(report.informationClass,'SIMULATED');
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.overall,'PASS');
 assert.deepEqual(report.steps.map(s=>s.id),IDS);
 for(const step of report.steps){
  assert.equal(step.result,'PASS',step.id+' must pass');
  assert.equal(step.informationClass,'SIMULATED');
 }
 assert.deepEqual(report.refusals,[]);
});

test('S55-05 executes the day/night bridge across all seven phases with engine read-back',async()=>{
 const {steps}=await runDemoELive({browserCapture:false});
 const leg=steps.find(s=>s.id==='S55-05');
 assert.equal(leg.evidence.allSevenPhasesCovered,true);
 assert.deepEqual(leg.evidence.phasesMissing,[]);
 assert.equal(leg.evidence.phasesCovered.length,7);
 assert.equal(leg.evidence.samples,97);
 assert.equal(leg.evidence.engineProbe.available,true);
 assert.equal(leg.evidence.engineProbe.engineVersion,'7.54.3');
 const applied=Object.fromEntries(leg.evidence.engineProbe.applied.map(a=>[a.phase,a]));
 assert.equal(applied.night.status,'applied');
 assert.equal(applied.day.status,'applied');
 assert.ok(applied.day.iblReadback>applied.night.iblReadback);
 assert.match(leg.note,/no photorealism, no GI, no ray tracing/);
 assert.equal(leg.evidence.honesty.informationClass,'SIMULATED');
});

test('S55-11 derives coverage from the live sensor suite behind the provenance gate',async()=>{
 const {steps}=await runDemoELive({browserCapture:false});
 const leg=steps.find(s=>s.id==='S55-11');
 assert.equal(leg.evidence.provenanceGate.passed,true);
 assert.equal(leg.evidence.boundary.classification,'SIMULATION_ONLY');
 assert.equal(leg.evidence.shapeCounts.frustum,2);
 assert.equal(leg.evidence.shapeCounts.cone,2);
 assert.equal(leg.evidence.shapeCounts['cylinder-sweep'],1);
 assert.equal(leg.evidence.sensors.length,5);
 assert.ok(leg.evidence.totalPoints>0);
 assert.match(leg.note,/no footprint is invented/);
});

// Issue #695 retarget: the media leg must LABEL truthfully in every mode.
// Contract-test mode is asserted explicitly; the DEFAULT (auto) run asserts a
// truthful label in whichever branch this host produces — a genuine
// BROWSER-PLAYWRIGHT capture with verified artifacts, or the explicitly
// labelled INJECTED-STUB fallback carrying a named reason.
test('S55-13 labels the capture surface truthfully in explicit contract-test mode',async()=>{
 const {steps}=await runDemoELive({browserCapture:false});
 const leg=steps.find(s=>s.id==='S55-13');
 const capture=leg.evidence.browserCapture;
 assert.equal(capture.enabled,false);
 assert.equal(capture.mode,'contract-test');
 assert.equal(capture.attempted,false);
 assert.equal(capture.surface,'INJECTED-STUB');
 assert.match(capture.reason,/contract-test/);
 assert.equal(leg.evidence.genuineCapture,null);
 // The admitted base evidence is preserved underneath the live augmentation.
 assert.equal(leg.evidence.png.surface,'INJECTED-STUB');
 assert.equal(leg.evidence.video.surface,'INJECTED-STUB');
 assert.match(leg.note,/BROWSER-PLAYWRIGHT|INJECTED-STUB/);
 assert.match(leg.note,/browser capture/);
});

test('S55-13 default (auto) mode labels a genuine capture or an honestly named stub fallback',async()=>{
 const {steps}=await runDemoELive();
 const leg=steps.find(s=>s.id==='S55-13');
 const capture=leg.evidence.browserCapture;
 assert.equal(capture.enabled,true);
 assert.equal(capture.mode,'auto');
 if(capture.surface==='BROWSER-PLAYWRIGHT'){
  // A genuine capture ran: the record must carry verified real artifacts.
  const genuine=leg.evidence.genuineCapture;
  assert.notEqual(genuine,null);
  assert.equal(genuine.surface,'BROWSER-PLAYWRIGHT');
  assert.equal(genuine.runSpecific,true);
  assert.match(genuine.pixelClaim,/^NONE/);
  assert.equal(genuine.screenshot.magicVerified,true);
  assert.ok(genuine.screenshot.width>0&&genuine.screenshot.height>0);
  assert.ok(genuine.screenshot.bytes>0&&genuine.screenshot.sha256.length===64);
  assert.equal(genuine.video.magicVerified,true);
  assert.equal(genuine.video.container,'webm');
  assert.ok(genuine.video.bytes>0&&genuine.video.sha256.length===64);
  assert.ok(genuine.video.captureWindowMs>0);
  assert.ok(genuine.video.renderedFramesDuringCaptureWindow>=0);
  assert.ok(existsSync(genuine.screenshot.path),'the recorded PNG artifact must exist on disk');
  assert.ok(existsSync(genuine.video.path),'the recorded WebM artifact must exist on disk');
  assert.match(leg.note,/BROWSER-PLAYWRIGHT/);
 }else{
  // Stub fallback: the surface stays explicitly labelled with a named reason.
  assert.equal(capture.surface,'INJECTED-STUB');
  assert.equal(leg.evidence.genuineCapture,null);
  assert.equal(typeof capture.reason,'string','a stub fallback must carry a named reason');
  if(!capture.available)assert.match(capture.reason,/Playwright|Chromium/);
  else assert.match(capture.reason,/attempted and failed/);
  assert.match(leg.note,/INJECTED-STUB/);
 }
 assert.equal(leg.evidence.png.surface,'INJECTED-STUB');
 assert.equal(leg.evidence.video.surface,'INJECTED-STUB');
});

test('the twelve retained legs keep the admitted w3-demo-e behaviour exactly',async()=>{
 const base=runDemoE();
 const live=await runDemoELive({browserCapture:false});
 const baseById=Object.fromEntries(base.steps.map(s=>[s.id,s]));
 for(const id of RETAINED){
  assert.deepEqual(live.steps.find(s=>s.id===id),baseById[id],id+' must be unchanged');
 }
});

// Byte-identity is asserted in explicit contract-test mode: that mode is fully
// headless and deterministic. The DEFAULT auto mode additionally produces the
// run-specific genuine-capture record (real pixel digests, host renderer
// string, wall-clock capture window) which is excluded from byte-identity by
// the honesty scoping above — asserting byte-identity over genuine capture
// records would be a false determinism claim.
test('Demo E live is deterministic in contract-test mode: repeated runs are byte-identical',async()=>{
 const first=await runDemoELive({browserCapture:false});
 const second=await runDemoELive({browserCapture:false});
 assert.equal(JSON.stringify(first),JSON.stringify(second));
});