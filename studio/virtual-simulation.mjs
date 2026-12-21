/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Virtual simulation composition surface.
//
// Brings engines that previously had no production consumer into the shipped
// Studio graph:
//   ../lab/scenario-document.mjs + ../lab/scenario-simulation.mjs  deterministic scenario run
//   ../lab/simulation-fidelity.mjs                                 declarative dynamics + fault confinement + fault application
//   ../lab/simulation-reference.mjs                                 confined reference engine an applied fault steps (live, not replay)
//   ./scenario-editor.mjs                                          editor panel adapter
//
// REACHABILITY (measured 2026-12-21): LIVE. studio/app.mjs imports
// mountVirtualSimulation and desktop/main.mjs serves this module, so the browser
// graph walk in tests/desktop-static-allowlist.test.mjs reaches it. Re-derive with
// `node --test tests/desktop-static-allowlist.test.mjs`.
//
// HONESTY: every output is SIMULATED and VIRTUAL-ONLY. Honesty prose is taken from
// the engines that own it — report.classification, report.limitations,
// dynamicsCatalog().interpretation, the fault decision interpretation — rather than
// restated here, so no UI literal can soften a limitation. No physical
// qualification, acceptance, conformance or certification claim is made or implied.
//
// REFERENCE_SCENARIO_FIXTURE is an inlined copy of
// examples/scenarios/w2-urban-intersection.json so the browser needs no new served
// asset. tests/virtual-simulation.test.mjs pins deep equality against the committed
// example, so the copy cannot drift silently.
import {runScenario} from '../lab/scenario-simulation.mjs';
import {evaluateDynamics,dynamicsCatalog,validateFaultInjection,FAULT_CONTEXTS,applyFaultInjection} from '../lab/simulation-fidelity.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {createScenarioEditorPanel} from './scenario-editor.mjs';

export const VIRTUAL_SIMULATION_SCHEMA='zarc-studio.virtual-simulation-panel/1';
export const VIRTUAL_SIMULATION_LABELS=Object.freeze({informationClass:'SIMULATED',basis:'simulated',acceptance:'NOT RUN',virtualOnly:true,sourceKind:'simulated'});
export const REFERENCE_FAULT_DECLARATION='{"schema":"zarc-studio.fault-injection/1","target":"speed-sensor","kind":"stale","durationTicks":10}';
export const REFERENCE_SCENARIO_FIXTURE=`{
  "schema": "zarc-studio.scenario/1",
  "version": 1,
  "id": "w2-urban-intersection",
  "name": "W2 reference: urban intersection crossing with signal compliance",
  "description": "Deterministic kinematic reference scenario: an ego vehicle passes a signalised intersection while a pedestrian crossing yields to the red phase. Simulated fixture, not physical behaviour.",
  "seed": 11,
  "durationMs": 12000,
  "parameters": {
    "crossingDone": { "default": 0, "min": 0, "max": 1 }
  },
  "world": {
    "roads": [
      {
        "id": "main",
        "lengthM": 60,
        "lanes": [
          { "id": "lane-0", "index": 0, "direction": "positive", "speedLimitMps": 13.9, "widthM": 3.5 },
          { "id": "lane-1", "index": 1, "direction": "negative", "speedLimitMps": 13.9, "widthM": 3.5 }
        ],
        "geometry": { "points": [[0, 0, 0], [30, 30, 0], [60, 60, 0]] },
        "signals": [
          {
            "id": "light1",
            "type": "traffic-light",
            "s": 30,
            "schedule": [
              { "fromMs": 0, "state": "red" },
              { "fromMs": 5000, "state": "green" }
            ]
          }
        ],
        "compatibility": { "source": "authored-reference" }
      }
    ]
  },
  "actors": [
    {
      "id": "ego",
      "kind": "vehicle",
      "controller": {
        "type": "trajectory",
        "waypoints": [
          { "tMs": 0, "x": 0, "y": 0 },
          { "tMs": 9000, "x": 30, "y": 0 },
          { "tMs": 12000, "x": 60, "y": 0 }
        ],
        "speedMps": 5
      },
      "spawn": { "x": 0, "y": 0, "heading": 0 },
      "roadId": "main",
      "laneId": "lane-0"
    },
    {
      "id": "ped",
      "kind": "pedestrian",
      "controller": { "type": "crossing", "target": [30, 4], "speedMps": 1.5, "yieldToSignals": true },
      "spawn": { "x": 30, "y": -4, "heading": 1.5708 }
    }
  ],
  "trafficRules": { "speedLimits": true, "signalCompliance": true, "minHeadwayM": 1.0 },
  "triggers": [
    { "id": "t-red", "kind": "signal-state", "signalId": "main:light1", "state": "red", "once": true },
    { "id": "t-arrive", "kind": "actor-arrived", "actorId": "ped", "x": 30, "y": 4, "radiusM": 0.5, "once": true }
  ],
  "events": [
    { "id": "e-red", "triggerId": "t-red", "actions": [] },
    { "id": "e-arrive", "triggerId": "t-arrive", "actions": [{ "kind": "set-parameter", "name": "crossingDone", "value": 1 }] },
    { "id": "e-mid", "atMs": 6000, "actions": [] }
  ],
  "termination": { "atMs": 12000 },
  "expectedOutcomes": [
    { "id": "o1", "statement": "The pedestrian completes the crossing without entering the carriageway during the red phase.", "criterionId": "c-sig" },
    { "id": "o2", "statement": "The ego vehicle clears the intersection within the scenario duration.", "criterionId": "c-ego" }
  ],
  "passFailCriteria": [
    { "id": "c-sig", "metric": "signal-violations", "operator": "<=", "value": 0, "unit": "count" },
    { "id": "c-arr", "metric": "arrival-time-ms", "actorId": "ped", "operator": "<=", "value": 10000, "unit": "ms" },
    { "id": "c-coll", "metric": "collisions", "operator": "<=", "value": 0, "unit": "count" },
    { "id": "c-ego", "metric": "final-x", "actorId": "ego", "operator": ">=", "value": 25, "unit": "m" }
  ]
}`;

// DOM-free description of what this surface exposes, so a test can assert the
// composition without a browser.
export function describeVirtualSimulationSurface(){
 const catalog=dynamicsCatalog();
 return Object.freeze({
  schema:VIRTUAL_SIMULATION_SCHEMA,
  labels:VIRTUAL_SIMULATION_LABELS,
  sections:Object.freeze(['scenario','fidelity','fault']),
  scenarioEngine:'lab/scenario-simulation.mjs',
  fidelityEngine:'lab/simulation-fidelity.mjs',
  editorPanel:'studio/scenario-editor.mjs',
  dynamics:Object.freeze(catalog.models.map(entry=>Object.freeze({id:entry.id,model:entry.model,unit:entry.unit,fidelity:entry.fidelity,parameters:Object.freeze(Object.keys(entry.parameters)),inputs:Object.freeze(Object.keys(entry.inputs))}))),
  faultContexts:Object.freeze([...FAULT_CONTEXTS]),
  interpretation:catalog.interpretation,
  limitations:catalog.limitations});
}

function element(owner,tag,attrs,text){
 const node=owner.createElement(tag);
 for(const key of Object.keys(attrs))node.setAttribute(key,String(attrs[key]));
 if(text!==undefined)node.textContent=text;
 return node;
}
function labelled(owner,tag,attrs,text){
 const label=owner.createElement('label');
 const span=owner.createElement('span');
 span.textContent=text;
 const control=element(owner,tag,attrs);
 label.appendChild(span);
 label.appendChild(control);
 return {label,control};
}
function numericRows(owner,spec,dataset){
 const rows=[];
 for(const key of Object.keys(spec)){
  const limit=spec[key];
  const label=owner.createElement('label');
  const span=owner.createElement('span');
  span.textContent=String(key);
  const control=owner.createElement('input');
  control.setAttribute('type','number');
  control.setAttribute('min',String(limit.min));
  control.setAttribute('max',String(limit.max));
  control.setAttribute('step','any');
  // The default is assigned to .value, not only to the value attribute: a browser
  // reflects the attribute into .value, but a DOM stand-in does not, so an attribute
  // alone would leave the engine reading 0 for every parameter.
  control.setAttribute('value',String((Number(limit.min)+Number(limit.max))/2));
  control.value=String((Number(limit.min)+Number(limit.max))/2);
  control.setAttribute('data-vsim-'+dataset,String(key));
  const unit=owner.createElement('span');
  unit.textContent=String(limit.unit);
  label.appendChild(span);
  label.appendChild(control);
  label.appendChild(unit);
  rows.push({key,control,label});
 }
 return rows;
}
function readRows(rows){
 const out={};
 for(const row of rows)out[row.key]=Number(row.control.value);
 return out;
}

export function mountVirtualSimulation(target,{ownerDocument}={}){
 const owner=ownerDocument??target?.ownerDocument;
 if(!owner||typeof owner.createElement!=='function')throw new Error('Virtual simulation panel requires a DOM-like owner');
 if(!target||typeof target.appendChild!=='function')throw new Error('Virtual simulation panel requires a DOM-like target');
 const catalog=dynamicsCatalog();
 const wrap=element(owner,'div',{'data-virtual-simulation':VIRTUAL_SIMULATION_SCHEMA});

 const scenarioSection=element(owner,'section',{'data-vsim-section':'scenario'});
 scenarioSection.appendChild(element(owner,'h3',{},'SCENARIO RUN'));
 const editorHost=element(owner,'div',{'data-vsim-editor':''});
 scenarioSection.appendChild(editorHost);
 const runStatus=element(owner,'p',{role:'status','data-vsim':'scenario-status'},'NOT RUN');
 scenarioSection.appendChild(runStatus);
 const runReport=element(owner,'pre',{tabindex:'0',lang:'en','data-vsim':'scenario-report'},'NOT RUN');
 scenarioSection.appendChild(runReport);
 const limitationList=element(owner,'ul',{'data-vsim':'limitations'});
 scenarioSection.appendChild(limitationList);

 const fidelitySection=element(owner,'section',{'data-vsim-section':'fidelity'});
 fidelitySection.appendChild(element(owner,'h3',{},'DYNAMICS'));
 const modelPicker=labelled(owner,'select',{'data-vsim':'dynamics-model'},'DYNAMICS');
 for(const entry of catalog.models)modelPicker.control.appendChild(element(owner,'option',{value:entry.id},entry.id+' / '+entry.model));
 // Selection is set explicitly, not left to the browser's implicit first-option choice.
 modelPicker.control.value=catalog.models[0].id;
 fidelitySection.appendChild(modelPicker.label);
 const parameterHost=element(owner,'div',{'data-vsim':'parameters'});
 fidelitySection.appendChild(parameterHost);
 const inputHost=element(owner,'div',{'data-vsim':'inputs'});
 fidelitySection.appendChild(inputHost);
 const evaluateButton=element(owner,'button',{type:'button','data-vsim':'evaluate'},'Evaluate');
 fidelitySection.appendChild(evaluateButton);
 const fidelityStatus=element(owner,'p',{role:'status','data-vsim':'fidelity-status'},'NOT RUN');
 fidelitySection.appendChild(fidelityStatus);
 const fidelityResult=element(owner,'pre',{tabindex:'0',lang:'en','data-vsim':'fidelity-result'},'NOT RUN');
 fidelitySection.appendChild(fidelityResult);
 const fidelityLimits=element(owner,'ul',{'data-vsim':'fidelity-limitations'});
 for(const limitation of catalog.limitations)fidelityLimits.appendChild(element(owner,'li',{},String(limitation)));
 fidelitySection.appendChild(fidelityLimits);

 const faultSection=element(owner,'section',{'data-vsim-section':'fault'});
 faultSection.appendChild(element(owner,'h3',{},'FAULT DECLARATION'));
 const contextPicker=labelled(owner,'select',{'data-vsim':'fault-context'},'CONFINEMENT');
 for(const context of FAULT_CONTEXTS)contextPicker.control.appendChild(element(owner,'option',{value:context},String(context)));
 // Defaults to the confined context, the fail-safe direction: it cannot grant isolated-fixture privilege.
 contextPicker.control.value=FAULT_CONTEXTS[0];
 faultSection.appendChild(contextPicker.label);
 const faultEditor=element(owner,'textarea',{rows:'6',spellcheck:'false','data-vsim':'fault-json'});
 faultEditor.value=REFERENCE_FAULT_DECLARATION;
 faultSection.appendChild(faultEditor);
 const faultButton=element(owner,'button',{type:'button','data-vsim':'validate-fault'},'Validate');
 faultSection.appendChild(faultButton);
 const faultStatus=element(owner,'p',{role:'status','data-vsim':'fault-status'},'NOT RUN');
 faultSection.appendChild(faultStatus);
 const faultResult=element(owner,'pre',{tabindex:'0',lang:'en','data-vsim':'fault-result'},'NOT RUN');
 faultSection.appendChild(faultResult);

 wrap.appendChild(scenarioSection);
 wrap.appendChild(fidelitySection);
 wrap.appendChild(faultSection);

 const renderRun=report=>{
  const verdict=report.verdict??{status:'NOT RUN',results:[]};
  const lines=[
   'SCENARIO ID: '+String(report.scenarioId),
   'SEED: '+String(report.seed),
   'SCHEMA: '+String(report.schema),
   'SOURCE KIND: '+String(report.sourceKind),
   'CLASSIFICATION: '+String(report.classification),
   'VERDICT: '+String(verdict.status),
   'TERMINATED: '+String(report.terminated),
   'TERMINATION REASON: '+String(report.terminationReason??'NONE'),
   'ACTUAL TIME MS: '+String(report.actualTimeMs),
   'PLANNED DURATION MS: '+String(report.plannedDurationMs),
   'ENGINE STEPS: '+String(report.engineSteps),
   'STEP LIMIT HIT: '+String(report.hitStepLimit),
   'EVENTS: '+String(report.events.length),
   'VIOLATIONS: '+String(report.violations.length)];
  const criteria=verdict.results.map(result=>[String(result.id),String(result.metric),String(result.operator),String(result.value),'->',String(result.status),'(',String(result.actual),String(result.unit),')'].join(' '));
  runReport.textContent=lines.concat(criteria).join('\n');
  limitationList.textContent='';
  for(const limitation of report.limitations)limitationList.appendChild(element(owner,'li',{},String(limitation)));
  runStatus.textContent='RUN COMPLETE';
 };

 let parameterRows=[],inputRows=[];
 const rebuildFidelity=()=>{
  const entry=catalog.models.find(candidate=>candidate.id===modelPicker.control.value)??catalog.models[0];
  parameterHost.textContent='';
  inputHost.textContent='';
  parameterRows=numericRows(owner,entry.parameters,'parameter');
  inputRows=numericRows(owner,entry.inputs,'input');
  for(const row of parameterRows)parameterHost.appendChild(row.label);
  for(const row of inputRows)inputHost.appendChild(row.label);
  fidelityStatus.textContent='NOT RUN';
  fidelityResult.textContent='NOT RUN';
 };

 const panel=createScenarioEditorPanel(owner,{executor:document=>{const report=runScenario(document);renderRun(report);return report;}});
 editorHost.appendChild(panel.element);
 const fixture=JSON.parse(REFERENCE_SCENARIO_FIXTURE);
 panel.model.load(fixture);
 panel.refresh(panel.model.document);
 rebuildFidelity();

 const runCurrent=()=>{
  const report=runScenario(panel.model.document);
  renderRun(report);
  return report;
 };
 // Both evaluators take optional overrides so the same engine path can be driven
 // programmatically and from the panel; with no arguments they read the controls.
 const evaluateCurrent=(modelId=modelPicker.control.value,parameters=readRows(parameterRows),inputs=readRows(inputRows))=>{
  try{
   const result=evaluateDynamics(modelId,parameters,inputs);
   fidelityResult.textContent=JSON.stringify(result,null,2);
   fidelityStatus.textContent='ADMITTED';
   return result;
  }catch(error){
   fidelityResult.textContent='NOT RUN';
   fidelityStatus.textContent='REJECTED: '+String(error?.message??error);
   throw error;
  }
 };
 const validateCurrentFault=(declaration=JSON.parse(faultEditor.value),context=contextPicker.control.value)=>{
  try{
   const decision=validateFaultInjection(declaration,{context});
   faultResult.textContent=JSON.stringify(decision,null,2);
   faultStatus.textContent='ADMITTED';
   return decision;
  }catch(error){
   faultResult.textContent='NOT RUN';
   faultStatus.textContent='REJECTED: '+String(error?.message??error);
   throw error;
  }
 };
 // Fault application: the button admits the declaration through the unchanged gate,
 // then steps a live confined reference engine so the fault actually takes effect
 // (live single-process fixed-step, not replay). The status stays ADMITTED — the
 // gate's honest verdict — and the result carries the applied effect. Diagnostics
 // history recording is wired headlessly in tests, because diagnostics/history.mjs
 // is not on the browser server allowlist and desktop/ is out of scope.
 const FAULT_SENSOR_SIGNAL={'speed-sensor':'speedSensor','temperature-sensor':'temperatureSensor','voltage-sensor':'voltageSensor'};
 const describeFaultEffect=(decision,beforeModel,afterModel)=>{
  const hwBefore=beforeModel.hardware,hwAfter=afterModel.hardware;
  if(decision.kind==='stale'&&FAULT_SENSOR_SIGNAL[decision.target]){
   const id=FAULT_SENSOR_SIGNAL[decision.target];
   return {signal:id,qualityBefore:hwBefore.signals[id]?.quality??null,qualityAfter:hwAfter.signals[id]?.quality??null,valueAfter:hwAfter.signals[id]?.value??null};
  }
  if(decision.kind==='interruption')return {connection:decision.target,availabilityBefore:hwBefore.connections[decision.target]??null,availabilityAfter:hwAfter.connections[decision.target]??null};
  if(decision.kind==='shutdown')return {component:decision.target,availabilityBefore:hwBefore.availability[decision.target]??null,availabilityAfter:hwAfter.availability[decision.target]??null};
  return {activeFaultsAfter:hwAfter.faults??[]};
 };
 const applyCurrentFault=(declaration=JSON.parse(faultEditor.value),context=contextPicker.control.value)=>{
  try{
   const decision=validateFaultInjection(declaration,{context});
   const engine=createReferenceSimulation();
   engine.start();
   engine.step({});
   const beforeModel=engine.snapshot().model;
   const report=applyFaultInjection(declaration,{context,engine,ticks:1});
   const afterModel=engine.snapshot().model;
   engine.close();
   const effect=describeFaultEffect(decision,beforeModel,afterModel);
   faultResult.textContent=JSON.stringify({decision,effect,interpretation:report.interpretation,limitations:report.limitations},null,2);
   faultStatus.textContent='ADMITTED';
   return {decision,effect,report};
  }catch(error){
   faultResult.textContent='NOT RUN';
   faultStatus.textContent='REJECTED: '+String(error?.message??error);
   throw error;
  }
 };
 modelPicker.control.addEventListener('change',rebuildFidelity);
 evaluateButton.addEventListener('click',()=>{try{evaluateCurrent();}catch{}});
 faultButton.addEventListener('click',()=>{try{applyCurrentFault();}catch{}});

 return {element:wrap,labels:VIRTUAL_SIMULATION_LABELS,surface:describeVirtualSimulationSurface(),panel,
  runFixture:runCurrent,evaluateFidelity:evaluateCurrent,validateFault:validateCurrentFault,applyFault:applyCurrentFault};
}
