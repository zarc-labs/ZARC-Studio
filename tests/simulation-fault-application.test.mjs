/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Fault injection application (STU-SIM-007). Proves an admitted decision is
// applyable to a live confined engine step, that a refused fault never reaches
// the engine, that the application-boundary confinement guard fails closed, that
// each injection is recorded append-only in the diagnostics history, and that the
// shipped panel fault path surfaces the effect. The reference engine is a
// synthetic behavioural model driven single-process at a fixed step; nothing here
// is replay, co-simulation, physical, or a claim of validation or conformance.
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateFaultInjection,faultInjectionStepInput,applyFaultInjection} from '../lab/simulation-fidelity.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {createDiagnosticHistory} from '../diagnostics/history.mjs';
import {mountVirtualSimulation,REFERENCE_FAULT_DECLARATION} from '../studio/virtual-simulation.mjs';

const DECLARATION=JSON.parse(REFERENCE_FAULT_DECLARATION); // speed-sensor / stale / 10 ticks
const speedQuality=engine=>engine.snapshot().model.hardware.signals.speedSensor.quality;

// --- a minimal stand-in document, just enough for the panel under test ----------------------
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
function walk(root){const out=[];const visit=node=>{out.push(node);for(const child of node.children??[])visit(child);};visit(root);return out;}
function byAttribute(root,name,value){return walk(root).filter(node=>node.attributes?.[name]===value);}

// (a) an admitted decision transforms into the confined engine step input
test('an admitted fault decision transforms into the confined engine step input',()=>{
 const decision=validateFaultInjection(DECLARATION,{context:'virtual-simulation'});
 assert.deepEqual(faultInjectionStepInput(decision),{faults:[{target:'speed-sensor',kind:'stale',durationTicks:10}]});
});

// (a) a validated fault changes live engine output
test('a validated fault changes live engine output',()=>{
 const engine=createReferenceSimulation();
 engine.start();
 engine.step({});
 assert.equal(speedQuality(engine),'valid','baseline sensor is valid before injection');
 const report=applyFaultInjection(DECLARATION,{context:'virtual-simulation',engine,ticks:1});
 assert.equal(speedQuality(engine),'stale','the declared stale fault takes effect on the live engine');
 assert.equal(report.schema,'zarc-studio.fault-injection-application/1');
 assert.equal(report.decision.admitted,true);
 assert.equal(report.appliedInput.faults[0].target,'speed-sensor');
 engine.close();
});

// (b) an unvalidated / refused fault does NOT change engine output
test('a refused fault never reaches the engine',()=>{
 const engine=createReferenceSimulation();
 engine.start();
 engine.step({});
 const before=speedQuality(engine);
 assert.throws(()=>applyFaultInjection({...DECLARATION,target:'host-bridge'},{context:'virtual-simulation',engine}),/outside the synthetic inventory/);
 assert.equal(speedQuality(engine),before,'a refused fault leaves the live engine untouched');
 engine.close();
});

// (c) confinement refusal still fails closed through the unchanged gate
test('confinement refusal still fails closed through the unchanged gate',()=>{
 assert.throws(()=>validateFaultInjection({...DECLARATION,target:'network-bridge'},{context:'virtual-simulation'}),/outside the synthetic inventory/);
 assert.throws(()=>validateFaultInjection({...DECLARATION,target:'real-brake'},{context:'virtual-simulation'}),/outside the synthetic inventory/);
 assert.throws(()=>validateFaultInjection(DECLARATION,{context:'not-a-context'}),/declared confinement context/);
});

// THE load-bearing guard test: perturbing the closed-inventory clause of the
// application-boundary guard in faultInjectionStepInput turns THIS test red.
test('the application-boundary guard refuses a forged target outside the closed fixture inventory',()=>{
 // Hands the transform a decision object that never passed the gate. The guard
 // must refuse it and produce no engine input.
 assert.throws(()=>faultInjectionStepInput({schema:'zarc-studio.fault-injection-decision/1',admitted:true,context:'virtual-simulation',target:'gearbox',kind:'shutdown',durationTicks:1,confinement:'virtual-simulation'}),/outside the closed virtual fixture inventory/);
});

test('the application-boundary guard refuses host targets and non-admitted decisions',()=>{
 assert.throws(()=>faultInjectionStepInput({admitted:true,confinement:'virtual-simulation',target:'host-bridge',kind:'shutdown',durationTicks:1}),/outside the synthetic inventory/);
 assert.throws(()=>faultInjectionStepInput({admitted:true,confinement:'virtual-simulation',target:'network-bridge',kind:'interruption',durationTicks:1}),/outside the synthetic inventory/);
 assert.throws(()=>faultInjectionStepInput({admitted:false,confinement:'virtual-simulation',target:'speed-sensor',kind:'stale',durationTicks:1}),/not admitted/);
 assert.throws(()=>faultInjectionStepInput({admitted:true,confinement:'hardware-bridge',target:'speed-sensor',kind:'stale',durationTicks:1}),/declared confinement context/);
});

// each injection is recorded append-only in the diagnostics history
test('each injection is recorded append-only in the diagnostics history',()=>{
 const history=createDiagnosticHistory({historyId:'fault-application',capacity:8});
 const engine=createReferenceSimulation();
 engine.start();
 engine.step({});
 applyFaultInjection(DECLARATION,{context:'virtual-simulation',engine,ticks:1,history});
 const {entries,totalEntries,appendOnly}=history.exportAll();
 assert.equal(appendOnly,true,'the history is append-only');
 assert.equal(totalEntries,1);
 assert.equal(entries[0].kind,'fault-injected');
 assert.equal(entries[0].informationClass,'SIMULATED');
 assert.equal(entries[0].payload.target,'speed-sensor');
 assert.equal(entries[0].payload.kind,'stale');
 assert.equal(entries[0].payload.confinement,'virtual-simulation');
 engine.close();
});

// the shipped panel fault path applies the fault to a live engine and surfaces the effect
test('the panel fault path applies the declared fault to a live engine and surfaces the effect',()=>{
 const doc=fakeDocument();
 const handle=mountVirtualSimulation(doc.createElement('div'),{ownerDocument:doc});
 const status=byAttribute(handle.element,'data-vsim','fault-status')[0];
 const result=byAttribute(handle.element,'data-vsim','fault-result')[0];
 const outcome=handle.applyFault(DECLARATION,'virtual-simulation');
 assert.equal(outcome.effect.signal,'speedSensor');
 assert.equal(outcome.effect.qualityBefore,'valid');
 assert.equal(outcome.effect.qualityAfter,'stale','the panel surfaces the applied effect');
 assert.equal(status.textContent,'ADMITTED','the gate verdict stays honest');
 assert.match(result.textContent,/"qualityAfter": "stale"/,'the surface carries the applied effect');
 assert.throws(()=>handle.applyFault({...DECLARATION,target:'host-bridge'},'virtual-simulation'),/outside the synthetic inventory/);
 assert.match(status.textContent,/^REJECTED/,'a refused fault is marked REJECTED');
 assert.equal(result.textContent,'NOT RUN','a refused fault leaves no stale effect');
});
