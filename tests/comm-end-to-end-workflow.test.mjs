// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S03-08 end-to-end comms workflow qualification: bus simulation ->
   measurement capture -> diagnostics session, asserted against the declared
   criteria W1-W5 in tools/comm-end-to-end-workflow.mjs. Simulated/virtual
   only; not a physical measurement and not product acceptance. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {runEndToEndCommsWorkflow,WORKFLOW_STAGES} from '../tools/comm-end-to-end-workflow.mjs';
import {validateDiagnosticResults} from '../diagnostics/export.mjs';
import {RESPONSE} from '../diagnostics/session.mjs';

test('W2 bus stage: a deterministic fully delivered frame set with a matching ASC trace',()=>{
 const {runLog}=runEndToEndCommsWorkflow();
 assert.deepEqual([...WORKFLOW_STAGES],['bus-simulation','measurement-capture','diagnostics-session']);
 assert.equal(runLog.bus.frames,15);
 assert.equal(runLog.bus.droppedForBusOff,0);
 assert.equal(runLog.bus.ascFrames,15);
});

test('W3 measurement stage: the injected comm-error degrades quality without dropping samples',()=>{
 const {artifacts,runLog}=runEndToEndCommsWorkflow();
 assert.equal(runLog.measurement.steps,6);
 assert.equal(runLog.measurement.dropped,0);
 assert.equal(runLog.measurement.speedQualityBefore,'valid');
 assert.equal(runLog.measurement.speedQualityAfter,'unavailable');
 assert.deepEqual(runLog.measurement.dtcRaised,[{code:'P0100',channelId:'speed',reason:'comm-unavailable'}]);
 const recording=JSON.parse(artifacts['measurement-recording.json']);
 assert.equal(recording.dropped,0);
 assert.equal(recording.catalog.length,2);
 assert.equal(recording.provenance.origin.includes('not physical measurement'),true);
 const csv=artifacts['measurement-recording.csv'];
 assert.ok(csv.length>0);
 assert.ok(csv.includes('speed'));
});

test('W4 diagnostics stage: state-machine admissions and a self-validating bundle',()=>{
 const {artifacts,runLog}=runEndToEndCommsWorkflow();
 assert.equal(runLog.diagnostics.finalState,'offline');
 assert.equal(runLog.diagnostics.kind,'extended');
 for(const r of runLog.diagnostics.responses)assert.equal(r.response,RESPONSE.positive);
 const bundle=validateDiagnosticResults(artifacts['diagnostics-bundle.json']);
 assert.equal(bundle.schema,'zarc-studio.diagnostic-results/1');
 assert.equal(bundle.informationClass,'SIMULATED');
 assert.equal(bundle.acceptance,'NOT RUN');
 assert.equal(bundle.sections.faultMemory.entries.length,1);
 assert.equal(bundle.sections.faultMemory.entries[0].code,'P0100');
 assert.equal(bundle.sections.environment.environmentId,'e2e-plant');
 assert.equal(runLog.diagnostics.faultMemoryEntries,1);
});

test('W5 determinism: repeated runs produce byte-identical artifacts',()=>{
 const first=runEndToEndCommsWorkflow();
 const second=runEndToEndCommsWorkflow();
 assert.deepEqual(first.digests,second.digests);
 for(const [name,text] of Object.entries(first.artifacts))assert.equal(text,second.artifacts[name]);
});

test('W1 run log carries the honest basis and limits of the demonstration',()=>{
 const {runLog}=runEndToEndCommsWorkflow();
 assert.equal(runLog.basis,'simulated');
 assert.equal(runLog.isolation,'VIRTUAL-ONLY');
 assert.equal(runLog.provenance,'DELEGATED_AGENT_EXECUTED_2026-12-21');
 assert.equal(runLog.limits.length,3);
 assert.ok(runLog.limits.some(l=>/not a CANoe-class integration claim/.test(l)));
});
