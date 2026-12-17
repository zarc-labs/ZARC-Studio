/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Demo D live-run tests (mission §54): seven legs over the admitted
// diagnostics stack plus the D-03 workspace binding. Every panel must bind to
// real diagnostic state through the admitted view module; refusals are tested,
// never weakened. Deterministic: repeated runs are byte-identical.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEMO_D_LIVE_SCHEMA,runDemoDLive} from '../tools/demo-d-live.mjs';
import {runDemoD} from '../tools/demo-d.mjs';
import {buildDemoDWorkspaceModel,renderDemoDWorkspace} from '../lab/demo-diagnostics-view.mjs';

const live=()=>runDemoDLive();
// The live report records only bounded digests of the bundle; rebuild the
// full bundle from the admitted run for view-refusal tests.
const bundle=()=>runDemoD().artifacts.diagnosticResults;

test('all seven §54 legs pass live with honest SIMULATED/VIRTUAL_ONLY labels',()=>{
 const report=live();
 assert.equal(report.schema,DEMO_D_LIVE_SCHEMA);
 assert.equal(report.informationClass,'SIMULATED');
 assert.equal(report.isolationLabel,'VIRTUAL_ONLY');
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.overall,'PASS');
 assert.equal(report.legs.length,7);
 const byMission=Object.fromEntries(report.legs.map(entry=>[entry.mission,entry]));
 assert.deepEqual(Object.keys(byMission).sort(),['S54-01','S54-02','S54-03','S54-04','S54-05','S54-06','S54-07']);
 for(const entry of report.legs){
  assert.equal(entry.status,'PASS',entry.mission+' must pass');
  assert.equal(entry.informationClass,'SIMULATED');
 }
 // D-03: the visibility leg carries the workspace layout report.
 assert.ok(byMission['S54-03'].evidence.workspaceLayout);
 assert.equal(byMission['S54-03'].evidence.workspaceLayout.schema,'zarc-studio.demo-d-workspace/1');
 assert.equal(byMission['S54-03'].evidence.workspaceLayout.dtcEntries,1);
 assert.ok(byMission['S54-03'].evidence.workspaceLayout.observedFaultTreeNodes>=1);
 // S54-06: the result bundle is generated and class-validated.
 assert.equal(byMission['S54-06'].evidence.bundle_schema,'zarc-studio.diagnostic-results/1');
 assert.match(byMission['S54-06'].evidence.bundle_sha256,/^[a-f0-9]{64}$/);
});

test('workspace panels bind to real diagnostic state, not cosmetic placeholders',()=>{
 const report=live();
 const {panels}=report.workspace;
 assert.equal(report.workspace.origin,'SYNTHETIC');
 assert.equal(report.workspace.acceptance,'NOT RUN');
 // fault tree: real evaluated layout with an observed symptom node.
 assert.ok(panels.faultTree.nodes.some(node=>node.state==='observed'));
 assert.ok(panels.faultTree.nodes.every(node=>['unexamined','suspected','confirmed','ruled-out','observed'].includes(node.state)));
 // The known upstream layout limitation is declared, not papered over.
 assert.match(panels.faultTree.limitation,/source-only edge/);
 // DTC panel: the real raised code with occurrence counters as recorded.
 assert.equal(panels.dtc.entries.length,1);
 assert.equal(panels.dtc.entries[0].code,'P01A0');
 assert.ok(panels.dtc.entries[0].occurrences.testFailedCounter>=1);
 // The final snapshot is taken after the DTC-clear step, which honestly
 // wipes the freeze frame; the panel reports Unavailable rather than
 // resurrecting an invented frame (the capture is still in the entry history).
 assert.equal(panels.dtc.entries[0].freezeFrame,null);
 assert.ok(panels.dtc.entries[0].history>=1);
 // injection panel: the real injected fault, hard-labelled VIRTUAL_ONLY.
 assert.equal(panels.injection.kind,'logic-fault');
 assert.equal(panels.injection.severity,1);
 assert.equal(panels.injection.isolationLabel,'VIRTUAL_ONLY');
 // recovery panel: verified recovery with simulated-step measurements only.
 assert.equal(panels.recovery.verified,true);
 assert.match(panels.recovery.measured.note,/not physical timings/);
 assert.equal(panels.recovery.health[0].state,'HEALTHY'); // after recovery and clear
 // defined state: returned with no active faults.
 assert.equal(panels.definedState.activeFaults,0);
 assert.ok(panels.definedState.definedState.length>=1);
 // every panel declares its admitted source binding.
 assert.equal(report.workspace.bindings.length,5);
 for(const binding of report.workspace.bindings)assert.equal(binding.bound,true);
});

test('the view refuses malformed or non-simulated state instead of inventing panels',()=>{
 const report=live();
 const base={schema:DEMO_D_LIVE_SCHEMA,informationClass:'SIMULATED',isolationLabel:'VIRTUAL_ONLY',acceptance:'NOT RUN',
  legs:report.legs,artifacts:{faultTreeLayout:report.artifacts.faultTreeLayout,diagnosticResults:bundle()}};
 assert.throws(()=>buildDemoDWorkspaceModel({...base,informationClass:'LIVE'}),/simulated/i);
 assert.throws(()=>buildDemoDWorkspaceModel({...base,acceptance:'PASS'}),/NOT RUN/);
 assert.throws(()=>buildDemoDWorkspaceModel({...base,legs:base.legs.slice(0,6)}),/seven/);
 assert.throws(()=>buildDemoDWorkspaceModel({...base,artifacts:{...base.artifacts,faultTreeLayout:null}}),/fault-tree layout required/);
 const brokenTree=structuredClone(report.artifacts.faultTreeLayout);
 brokenTree.nodes[0].state='invented-state';
 assert.throws(()=>buildDemoDWorkspaceModel({...base,artifacts:{...base.artifacts,faultTreeLayout:brokenTree}}),/admitted states/);
});

test('the DOM renderer writes text only and refuses without an owner document',()=>{
 const report=live();
 const model=buildDemoDWorkspaceModel({schema:DEMO_D_LIVE_SCHEMA,informationClass:report.informationClass,
  isolationLabel:report.isolationLabel,acceptance:report.acceptance,legs:report.legs,
  artifacts:{faultTreeLayout:report.artifacts.faultTreeLayout,diagnosticResults:bundle()}});
 assert.throws(()=>renderDemoDWorkspace({},model),/owner document/);
 const doc={createElement(tag){return {tag,textContent:'',children:[],append(...items){this.children.push(...items);}};}};
 const root={ownerDocument:doc,replaceChildren(...nodes){this.children=nodes;}};
 renderDemoDWorkspace(root,model);
 const all=node=>[node,...(node.children??[]).flatMap(all)];
 const nodes=all(root);
 assert.ok(nodes.some(node=>node.tag==='td'&&node.textContent==='P01A0'));
 assert.ok(nodes.some(node=>node.textContent==='VIRTUAL_ONLY'));
 assert.ok(nodes.some(node=>typeof node.textContent==='string'&&node.textContent.includes('acceptance NOT RUN')));
 assert.ok(!nodes.some(node=>node.tag==='script'||node.tag==='img')); // text only, no invented pixels
 assert.ok(!nodes.some(node=>node.innerHTML!==undefined));
});

test('repeated live runs are byte-identical (deterministic evidence)',()=>{
 assert.equal(JSON.stringify(live()),JSON.stringify(live()));
});