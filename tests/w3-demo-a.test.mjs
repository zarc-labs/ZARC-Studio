/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Reference demonstration A (mission §51): the headless campaign executes the
// full scripted journey, reports honestly on every leg, and is deterministic —
// two independent runs produce byte-identical reports.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runDemoA} from '../tools/w3-demo-a.mjs';

const IDS=Array.from({length:20},(_,i)=>'S51-'+String(i+1).padStart(2,'0'));

test('Demo A executes all twenty legs with honest simulated status',async()=>{
 const report=await runDemoA();
 assert.equal(report.schema,'zarc-studio.demo-a-report/1');
 assert.equal(report.informationClass,'SIMULATED');
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.overall,'PASS');
 assert.deepEqual(report.steps.map(s=>s.id),IDS);
 for(const step of report.steps){
  assert.equal(step.result,'PASS',step.id+' did not pass: '+JSON.stringify(step.evidence));
  assert.equal(step.informationClass,'SIMULATED');
  assert.ok(step.evidence&&Object.keys(step.evidence).length>0,step.id+' lacks evidence');
  assert.ok(step.note,step.id+' lacks an honesty note');
 }
 assert.match(report.interpretation,/no acceptance or qualification claims/);
});

test('Demo A is deterministic: repeated runs are byte-identical',async()=>{
 const a=JSON.stringify(await runDemoA());
 const b=JSON.stringify(await runDemoA());
 assert.equal(a,b);
});

test('Demo A reproducibility leg reports exact-equality evidence',async()=>{
 const report=await runDemoA();
 const leg=report.steps.find(s=>s.id==='S51-20');
 assert.equal(leg.evidence.maxSignalDelta,0);
 assert.equal(leg.evidence.payloadByteIdentical,true);
 assert.equal(leg.evidence.replayFrameByteIdentical,true);
 assert.match(leg.evidence.documentedTolerance,/exact equality/);
 const battery=report.steps.find(s=>s.id==='S51-15');
 assert.ok(battery.evidence.initialSoc>battery.evidence.finalSocPct,'discharge should reduce state of charge');
});

test('Demo A caps the photorealistic claim at the admitted reference geometry',async()=>{
 const report=await runDemoA();
 const leg=report.steps.find(s=>s.id==='S51-02');
 assert.match(leg.note,/not a photorealistic scan/);
 assert.ok(leg.evidence.glbSha256&&/^[a-f0-9]{64}$/.test(leg.evidence.glbSha256));
 const zarc=report.steps.find(s=>s.id==='S51-08');
 assert.equal(zarc.evidence.integrityPackage,'zarc.interfaces/schemas');
 assert.ok(zarc.evidence.publishedFiles>0);
});