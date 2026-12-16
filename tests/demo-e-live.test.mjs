// WS4 Demo E live harness: all 14 legs execute on the merged stacks (the two
// former refusals now genuinely run), the twelve retained legs keep the admitted
// w3-demo-e behaviour, the media leg labels its capture surface truthfully
// (INJECTED-STUB until a real browser capture runs), and repeated runs are
// byte-identical.
import test from 'node:test';
import assert from 'node:assert/strict';
import {runDemoELive,DEMO_E_LIVE_SCHEMA} from '../tools/demo-e-live.mjs';
import {runDemoE} from '../tools/w3-demo-e.mjs';

const IDS=Array.from({length:14},(_,i)=>'S55-'+String(i+1).padStart(2,'0'));
const RETAINED=IDS.filter(id=>!['S55-05','S55-11','S55-13'].includes(id));

test('Demo E live runs all 14 legs with no refusals',async()=>{
 const report=await runDemoELive();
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
 const {steps}=await runDemoELive();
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
 const {steps}=await runDemoELive();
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

test('S55-13 labels the capture surface truthfully until a real browser capture runs',async()=>{
 const {steps}=await runDemoELive();
 const leg=steps.find(s=>s.id==='S55-13');
 const capture=leg.evidence.browserCapture;
 // Default runs never attempt capture; the admitted stub encoder run stands.
 assert.equal(capture.enabled,false);
 assert.equal(capture.attempted,false);
 assert.equal(capture.surface,'INJECTED-STUB');
 assert.equal(capture.reason!==undefined,true,'an unavailable/not-requested capture must carry a named reason');
 if(!capture.available)assert.match(capture.reason,/Playwright|Chromium/);
 // The admitted base evidence is preserved underneath the live augmentation.
 assert.equal(leg.evidence.png.surface,'INJECTED-STUB');
 assert.equal(leg.evidence.video.surface,'INJECTED-STUB');
 assert.match(leg.note,/no real rendered pixels are claimed here|BROWSER-PLAYWRIGHT/);
 assert.match(leg.note,/browser-capture/);
});

test('the twelve retained legs keep the admitted w3-demo-e behaviour exactly',async()=>{
 const base=runDemoE();
 const live=await runDemoELive();
 const baseById=Object.fromEntries(base.steps.map(s=>[s.id,s]));
 for(const id of RETAINED){
  assert.deepEqual(live.steps.find(s=>s.id===id),baseById[id],id+' must be unchanged');
 }
});

test('Demo E live is deterministic: repeated runs are byte-identical',async()=>{
 const first=await runDemoELive();
 const second=await runDemoELive();
 assert.equal(JSON.stringify(first),JSON.stringify(second));
});