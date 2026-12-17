/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Reference demonstration E (mission §55): the headless cockpit campaign runs
// every admitted capability contract, records explicit refusals for the
// capabilities the main-branch stack does not contain, and is deterministic.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runDemoE} from '../tools/w3-demo-e.mjs';

const IDS=Array.from({length:14},(_,i)=>'S55-'+String(i+1).padStart(2,'0'));

test('Demo E executes every capability with honest status and recorded refusals',()=>{
 const report=runDemoE();
 assert.equal(report.schema,'zarc-studio.demo-e-report/1');
 assert.equal(report.informationClass,'SIMULATED');
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.overall,'PASS_WITH_RECORDED_REFUSALS');
 assert.deepEqual(report.steps.map(s=>s.id),IDS);
 for(const step of report.steps){
  assert.ok(['PASS','REFUSED'].includes(step.result),step.id+' result '+step.result);
  assert.equal(step.informationClass,'SIMULATED');
 }
 assert.deepEqual(report.refusals.map(r=>r.id),['S55-05','S55-11']);
 for(const refusal of report.refusals){
  assert.ok(refusal.reason.length>40,'refusal must name the missing stack');
 }
 assert.match(report.steps.find(s=>s.id==='S55-05').evidence.reason,/day\/night/i);
 assert.match(report.steps.find(s=>s.id==='S55-11').evidence.reason,/sensor coverage/i);
});

test('Demo E is deterministic: repeated runs are byte-identical',()=>{
 assert.equal(JSON.stringify(runDemoE()),JSON.stringify(runDemoE()));
});

test('Demo E synchronization and motion evidence is concrete',()=>{
 const report=runDemoE();
 const plots=report.steps.find(s=>s.id==='S55-12');
 assert.equal(plots.evidence.synchronizedWindow,true);
 assert.equal(plots.evidence.clockDomain,'simulation');
 assert.equal(plots.evidence.speed.start,plots.evidence.energy.start);
 const motion=report.steps.find(s=>s.id==='S55-07');
 assert.equal(motion.evidence.monotonic,true);
 assert.ok(motion.evidence.lastRotationRad>motion.evidence.firstRotationRad);
});

test('Demo E labels stub surfaces and caps photorealistic claims',()=>{
 const report=runDemoE();
 const exterior=report.steps.find(s=>s.id==='S55-01');
 assert.match(exterior.note,/procedural synthetic reference exterior/);
 const screenshot=report.steps.find(s=>s.id==='S55-13');
 assert.equal(screenshot.evidence.png.surface,'INJECTED-STUB');
 assert.equal(screenshot.evidence.video.surface,'INJECTED-STUB');
 assert.match(screenshot.note,/No real rendered pixels/);
 const lighting=report.steps.find(s=>s.id==='S55-03');
 assert.equal(lighting.evidence.cubeFaces,6);
 assert.match(lighting.note,/not part of the main-branch stack/);
});