/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual simulation composition surface. Exercises the wiring that brings
// lab/scenario-simulation.mjs, lab/simulation-fidelity.mjs and
// studio/scenario-editor.mjs into the shipped Studio graph, against a minimal
// stand-in document in the same shape as tests/w4-loading-states.test.mjs.
// No browser, no network, no Babylon: the engines are DOM-free and deterministic.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {validateScenarioDocument} from '../lab/scenario-document.mjs';
import {mountVirtualSimulation,describeVirtualSimulationSurface,VIRTUAL_SIMULATION_SCHEMA,VIRTUAL_SIMULATION_LABELS,REFERENCE_SCENARIO_FIXTURE,REFERENCE_FAULT_DECLARATION} from '../studio/virtual-simulation.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const read=path=>readFileSync(resolve(ROOT,path),'utf8');

// --- a minimal stand-in document, just enough for the composition under test ----------------
function fakeDocument(){
 const make=tag=>{
  const node={
   tag,attributes:{},children:[],textContent:'',value:'',listeners:{},parentElement:null,
   setAttribute(name,value){this.attributes[name]=String(value);},
   getAttribute(name){return this.attributes[name]??null;},
   appendChild(child){child.parentElement=this;this.children.push(child);return child;},
   addEventListener(type,fn){(this.listeners[type]??=[]).push(fn);},
   dispatch(type,event={}){for(const fn of this.listeners[type]??[])fn(event);},
   replaceChildren(){this.children=[];},
   querySelectorAll(){return [];},
  };
  return node;
 };
 return {createElement:make,appendChild(){}};
}
function walk(root){
 const out=[];
 const visit=node=>{out.push(node);for(const child of node.children??[])visit(child);};
 visit(root);
 return out;
}
function byAttribute(root,name,value){
 // An omitted value would match every node whose attribute is undefined, so a
 // two-argument call fails loudly instead of silently counting the whole tree.
 assert.equal(typeof value,'string','byAttribute needs an explicit value to match');
 return walk(root).filter(node=>node.attributes?.[name]===value);
}
function byText(root,text){return walk(root).filter(node=>node.textContent===text);}
function mount(){
 const doc=fakeDocument();
 return mountVirtualSimulation(doc.createElement('div'),{ownerDocument:doc});
}
const TIRE_PARAMETERS={corneringStiffness:50000,peakFriction:1,ratedLoad:4000};
const TIRE_INPUTS={slipAngle:0.1,verticalLoad:4000};

test('the surface description is deterministic and carries the honesty labels',()=>{
 const a=describeVirtualSimulationSurface(),b=describeVirtualSimulationSurface();
 assert.equal(JSON.stringify(a),JSON.stringify(b),'the description regenerates identically');
 assert.equal(a.schema,VIRTUAL_SIMULATION_SCHEMA);
 assert.equal(a.labels.acceptance,'NOT RUN');
 assert.equal(a.labels.virtualOnly,true);
 assert.equal(a.labels.informationClass,'SIMULATED');
 assert.deepEqual([...a.sections],['scenario','fidelity','fault']);
 assert.deepEqual(a.dynamics.map(entry=>entry.id),['tire','suspension','powertrain','energy','thermal']);
 assert.deepEqual([...a.faultContexts],['virtual-simulation','isolated-fixture']);
 assert.match(a.interpretation,/not physical qualification/i);
 assert.equal(a.limitations.length,3,'the catalog limitations are carried, not restated');
 assert.equal(VIRTUAL_SIMULATION_LABELS.acceptance,'NOT RUN');
});

test('the inlined reference fixture is faithful to the committed example',()=>{
 const inlined=JSON.parse(REFERENCE_SCENARIO_FIXTURE);
 const committed=JSON.parse(read('examples/scenarios/w2-urban-intersection.json'));
 assert.deepEqual(inlined,committed,'the inlined fixture drifted from examples/scenarios/w2-urban-intersection.json');
 assert.doesNotThrow(()=>validateScenarioDocument(inlined),'the fixture validates through the scenario document validator');
});

test('mount builds the three sections and loads the fixture into the editor',()=>{
 const handle=mount();
 assert.equal(handle.element.attributes['data-virtual-simulation'],VIRTUAL_SIMULATION_SCHEMA);
 for(const section of ['scenario','fidelity','fault'])
  assert.equal(byAttribute(handle.element,'data-vsim-section',section).length,1,section+' section is mounted once');
 const editor=byAttribute(handle.element,'data-scenario-editor','json')[0];
 assert.ok(editor,'the scenario editor panel is mounted');
 assert.equal(JSON.parse(editor.value).id,'w2-urban-intersection','the editor opens on the reference fixture');
 assert.equal(byAttribute(handle.element,'data-vsim','dynamics-model').length,1);
 assert.equal(byAttribute(handle.element,'data-vsim-parameter','corneringStiffness').length,1,'the default dynamics model exposes its published parameters');
 assert.equal(byAttribute(handle.element,'data-vsim-input','slipAngle').length,1,'the default dynamics model exposes its published inputs');
 assert.equal(byAttribute(handle.element,'data-vsim','fault-context').length,1);
 assert.equal(handle.labels.acceptance,'NOT RUN');
});

test('the mounted run produces a simulated report carrying the engine honesty labels',()=>{
 const handle=mount();
 const report=handle.runFixture();
 assert.equal(report.schema,'zarc-studio.scenario-run/1');
 assert.equal(report.sourceKind,'simulated');
 assert.match(report.classification,/NOT PHYSICAL SIMULATION/);
 assert.equal(report.scenarioId,'w2-urban-intersection');
 assert.ok(['PASS','FAIL','NOT RUN'].includes(report.verdict.status),'a verdict status is always present');
 assert.equal(report.limitations.length,3);
 const rendered=byAttribute(handle.element,'data-vsim','scenario-report')[0];
 assert.match(rendered.textContent,/CLASSIFICATION: DETERMINISTIC_KINEMATIC_SCENARIO_FIXTURE; NOT PHYSICAL SIMULATION/,'the engine owns the honesty label and the surface renders it verbatim');
 assert.match(rendered.textContent,/VERDICT: /);
 assert.match(rendered.textContent,/ENGINE STEPS: /);
 assert.equal(byAttribute(handle.element,'data-vsim','scenario-status')[0].textContent,'RUN COMPLETE');
 assert.equal(byAttribute(handle.element,'data-vsim','limitations').length,1);
});

test('the run is deterministic for the fixture seed',()=>{
 const handle=mount();
 const a=handle.runFixture(),b=handle.runFixture();
 assert.equal(JSON.stringify(a),JSON.stringify(b),'two runs of the same seeded fixture produce identical reports');
});

test('the panel Run button drives the same engine and updates the status',()=>{
 const handle=mount();
 const button=byText(handle.element,'Run (simulated)')[0];
 assert.ok(button,'the editor panel exposes its run button');
 button.dispatch('click');
 assert.equal(byAttribute(handle.element,'data-vsim','scenario-status')[0].textContent,'RUN COMPLETE');
});

test('evaluateFidelity returns a bounded declarative result and refuses out-of-range inputs',()=>{
 const handle=mount();
 const result=handle.evaluateFidelity('tire',TIRE_PARAMETERS,TIRE_INPUTS);
 assert.equal(result.schema,'zarc-studio.dynamics-result/1');
 assert.equal(result.fidelity,'declarative-educational');
 assert.equal(result.forceCapN,4000);
 assert.equal(result.saturated,true,'50000 N/rad * 0.1 rad = 5000 N exceeds the 4000 N friction cap, so the force saturates');
 assert.equal(byAttribute(handle.element,'data-vsim','fidelity-status')[0].textContent,'ADMITTED');
 assert.throws(()=>handle.evaluateFidelity('tire',TIRE_PARAMETERS,{...TIRE_INPUTS,slipAngle:0.5}),/Input outside published limits: slipAngle/);
 assert.throws(()=>handle.evaluateFidelity('not-a-model',{},{ }),/Unknown dynamics model/);
 assert.equal(byAttribute(handle.element,'data-vsim','fidelity-result')[0].textContent,'NOT RUN','a refused evaluation leaves no stale result on the surface');
});

test('validateFault confines the declaration and refuses a target outside the synthetic inventory',()=>{
 const handle=mount();
 const decision=handle.validateFault(JSON.parse(REFERENCE_FAULT_DECLARATION),'virtual-simulation');
 assert.equal(decision.schema,'zarc-studio.fault-injection-decision/1');
 assert.equal(decision.admitted,true);
 assert.equal(decision.confinement,'virtual-simulation');
 assert.equal(byAttribute(handle.element,'data-vsim','fault-status')[0].textContent,'ADMITTED');
 assert.throws(()=>handle.validateFault({...JSON.parse(REFERENCE_FAULT_DECLARATION),target:'host-bridge'},'virtual-simulation'),/outside the synthetic inventory/);
 assert.throws(()=>handle.validateFault(JSON.parse(REFERENCE_FAULT_DECLARATION),'not-a-context'),/declared confinement context/);
 assert.equal(byAttribute(handle.element,'data-vsim','fault-result')[0].textContent,'NOT RUN','a refused declaration leaves no stale decision on the surface');
});

test('mount refuses a target or owner that is not DOM-like',()=>{
 assert.throws(()=>mountVirtualSimulation({}),/DOM-like owner/);
 assert.throws(()=>mountVirtualSimulation({}, {ownerDocument:fakeDocument()}),/DOM-like target/);
});

test('the composition is wired into the shipped application graph',()=>{
 const app=read('studio/app.mjs');
 assert.ok(app.includes("'./virtual-simulation.mjs'"),'studio/app.mjs must import the composition surface');
 assert.ok(app.includes('mountVirtualSimulation('),'studio/app.mjs must mount it');
 assert.ok(read('index.html').includes('id="virtualSimulationMount"'),'the page must host the mount target');
 const routes=read('desktop/main.mjs');
 for(const name of ['virtual-simulation','scenario-editor'])
  assert.ok(routes.includes("'"+name+"'"),name+' must be on the workspace-server allowlist');
 for(const name of ['scenario-document','scenario-simulation','simulation-fidelity'])
  assert.ok(routes.includes("'"+name+"'"),name+' must be on the workspace-server allowlist');
});

test('a UI status never reuses the estate formal acceptance vocabulary',()=>{
 const source=read('studio/virtual-simulation.mjs');
 assert.ok(!source.includes("'ACCEPTED'"),'a UI status must not reuse the formal acceptance token; use ADMITTED for validator admission');
 const handle=mount();
 handle.runFixture();
 handle.evaluateFidelity('tire',TIRE_PARAMETERS,TIRE_INPUTS);
 const rendered=[byAttribute(handle.element,'data-vsim','scenario-report')[0].textContent,
  byAttribute(handle.element,'data-vsim','fidelity-result')[0].textContent].join('\n');
 for(const claim of [/QUALIFIED/,/CERTIFIED/,/CONFORMANCE/])
  assert.doesNotMatch(rendered,claim,'the composition must not assert '+claim);
});
