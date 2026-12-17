/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runDemoD} from '../tools/demo-d.mjs';
import {loadDiagnosticHistory} from '../tools/w2-file-store.mjs';

test('Demo D runs end-to-end and every step passes',()=>{
 const report=runDemoD();
 assert.equal(report.schema,'zarc-studio.demo-d-report/1');
 assert.equal(report.informationClass,'SIMULATED');
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.isolationLabel,'VIRTUAL_ONLY');
 assert.equal(report.overall,'PASS');
 const steps=Object.fromEntries(report.steps.map(s=>[s.step,s.result]));
 for(const step of ['baseline-observed','fault-injected','condition-detected','fault-visible-in-workspace','measurements-recorded','recovery-evaluated','environment-returned-to-defined-state']){
  assert.equal(steps[step],'PASS','step '+step+' must pass');
  assert.equal(report.steps.find(s=>s.step===step).informationClass,'SIMULATED');
 }
});

test('Demo D artifacts carry honest provenance and real evidence',()=>{
 const report=runDemoD();
 const {recording,triggerWindow,thresholdCrossings,statistics,faultTreeLayout,diagnosticResults}=report.artifacts;
 assert.equal(recording.schema,'zarc-studio.measurement-recording/1');
 assert.equal(recording.identity.mode,'synthetic');
 assert.ok(recording.events.length>20);
 assert.equal(triggerWindow.state,'completed');
 assert.ok(triggerWindow.triggerSequence!==null);
 assert.ok(thresholdCrossings.crossings.length>=1);
 assert.equal(statistics.max,97.5); // the injected fault value, observed
 assert.ok(faultTreeLayout.nodes.some(n=>n.state==='observed'));
 assert.equal(diagnosticResults.schema,'zarc-studio.diagnostic-results/1');
 assert.equal(diagnosticResults.sections.faultMemory.entries.length,1);
 assert.equal(diagnosticResults.sections.recoveryVerification.verified,true);
 assert.equal(diagnosticResults.sections.health.ecus[0].state,'HEALTHY'); // after recovery
 assert.match(recording.provenance.origin,/simulated/i);
});

test('Demo D persists an append-only diagnostic history when given a file',()=>{
 const root=mkdtempSync(join(tmpdir(),'w2-demo-d-'));
 try{
  const historyFile=join(root,'demo-d-history.jsonl');
  const report=runDemoD({historyFile});
  assert.equal(report.artifacts.history.persisted,true);
  const persisted=loadDiagnosticHistory(historyFile,{historyId:'demo-d-history'});
  assert.ok(persisted.entries.length>=4);
  const kinds=persisted.entries.map(e=>e.kind);
  assert.ok(kinds.includes('fault-injected'));
  assert.ok(kinds.includes('fault-detected'));
  assert.ok(kinds.includes('fault-cleared'));
  assert.ok(persisted.entries.every(e=>e.informationClass==='SIMULATED'));
  const lines=readFileSync(historyFile,'utf8').trim().split('\n');
  assert.equal(lines.length,persisted.entries.length);
 }finally{rmSync(root,{recursive:true,force:true});}
});