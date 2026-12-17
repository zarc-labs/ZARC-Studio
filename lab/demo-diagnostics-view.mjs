/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// WS3 Demo D diagnostics workspace view (mission §54, D-03 gap). Pure view
// layer: no Node built-ins, no engineering state of its own. The panels bind
// to REAL diagnostic state produced by the admitted diagnostics modules —
// fault-tree layout, DTC memory snapshot, virtual injection/recovery reports —
// consumed through admitted edges only (the diagnostics layer stays
// import-isolated; this module adds no transport, device or host surface).
//
// No cosmetic controls: every panel value is derived from, and validated
// against, the diagnostic state it renders; a panel that cannot be bound to
// real state refuses rather than inventing a placeholder.

import {NODE_STATES} from '../diagnostics/fault-tree.mjs';
import {validateDtcCode} from '../diagnostics/dtc.mjs';
import {FAULT_KINDS,ISOLATION_LABEL} from '../diagnostics/injection.mjs';

const fail=message=>{throw new TypeError(message);};
const require=(ok,message)=>{if(!ok)fail(message);};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);

// Validate the Demo D live report shape this view binds to. Refuses anything
// that is not the deterministic simulated Demo D artifact contract.
function validateDemoDReport(report){
 require(plain(report)&&report.schema==='zarc-studio.demo-d-live/1','Demo D live report required');
 require(report.informationClass==='SIMULATED'&&report.isolationLabel===ISOLATION_LABEL,'Demo D report must stay simulated and VIRTUAL_ONLY');
 require(report.acceptance==='NOT RUN','acceptance must read NOT RUN');
 require(Array.isArray(report.legs)&&report.legs.length===7,'seven §54 legs required');
 const artifacts=report.artifacts;
 require(plain(artifacts)&&plain(artifacts.diagnosticResults),'diagnostic result bundle required');
 require(artifacts.diagnosticResults.schema==='zarc-studio.diagnostic-results/1','diagnostic bundle schema required');
 require(plain(artifacts.faultTreeLayout)&&Array.isArray(artifacts.faultTreeLayout.nodes),'fault-tree layout required');
 return report;
}

// faultTreeLayout is the rendering contract (levels + edges + deterministic
// bottom-up states). Every node state must be an admitted NODE_STATES value.
// Known upstream limitation recorded honestly, not papered over: this base's
// layout projection emits source-only edges (the child target is not
// serialized by faultTreeLayout), so targets are rendered when present and
// the gap is declared rather than invented.
function faultTreePanel(layout){
 require(plain(layout)&&layout.schema==='zarc-studio.fault-tree-layout/1','fault-tree layout contract required');
 require(Array.isArray(layout.levels)&&layout.levels.length>=1&&layout.levels.length<=8,'fault-tree depth bound violated');
 for(const node of layout.nodes){
  require(plain(node)&&typeof node.id==='string','fault-tree node identity required');
  require(NODE_STATES.includes(node.state),'fault-tree node state outside the admitted states: '+String(node.state));
 }
 for(const edge of layout.edges){
  require(plain(edge)&&typeof edge.from==='string','fault-tree edge source identity required');
  require(edge.to===undefined||typeof edge.to==='string','fault-tree edge target must be a string when present');
 }
 const unresolvedEdges=layout.edges.filter(edge=>edge.to===undefined).length;
 return Object.freeze({
  panel:'fault-tree',title:'Fault tree (root cause → branches → symptoms)',
  treeId:layout.treeId??null,levels:layout.levels.length,
  nodes:layout.nodes.map(node=>Object.freeze({id:node.id,kind:node.kind??null,label:node.label??null,state:node.state,depth:node.depth??null})),
  edges:layout.edges.map(edge=>Object.freeze({from:edge.from,to:edge.to??null})),
  observedCount:layout.nodes.filter(node=>node.state==='observed').length,
  limitation:unresolvedEdges>0?`Layout projection emits ${unresolvedEdges} source-only edge(s) without serialized targets on this base; targets are not invented.`:null,
  note:'States are deterministic bottom-up propagation results inside the virtual environment; synthetic-labelled.',
 });
}

// DTC panel over the real DTC memory snapshot: codes validated through the
// admitted DTC module, occurrence counters and first-occurrence freeze frames
// exactly as the memory recorded them (never invented).
function dtcPanel(faultMemory){
 require(plain(faultMemory)&&faultMemory.schema==='zarc-studio.dtc-memory/1','DTC memory snapshot required');
 const entries=faultMemory.entries.map(entry=>{
  require(plain(entry)&&validateDtcCode(entry.code),'DTC entry code outside the admitted code shape');
  require(plain(entry.occurrences),'DTC occurrence counters required');
  return Object.freeze({
   code:entry.code,label:entry.label??null,
   statusMask:entry.statusMask,statusInterpretation:entry.statusInterpretation??null,
   occurrences:entry.occurrences,
   firstSeenTimeMs:entry.firstSeenTimeMs,lastSeenTimeMs:entry.lastSeenTimeMs,
   freezeFrame:entry.freezeFrame===null?null:Object.freeze({captured:true,timeMs:entry.freezeFrameTimeMs,samples:entry.freezeFrame}),
   history:entry.history.length,
  });
 });
 return Object.freeze({
  panel:'dtc',title:'DTC memory (occurrence counters + first-occurrence freeze frames)',
  entries,informationClass:faultMemory.informationClass,acceptance:'NOT RUN',
  note:'Virtual DTC memory; occurrence counters and status bits are simulated, not measured.',
 });
}

// Injection panel bound to the real injected-fault leg evidence.
function injectionPanel(legs){
 const leg=legs.find(entry=>entry.mission==='S54-01');
 require(plain(leg)&&plain(leg.evidence),'injection leg evidence required');
 require(FAULT_KINDS.includes(leg.evidence.kind),'injected fault kind outside the admitted kinds: '+String(leg.evidence.kind));
 require(leg.evidence.isolationLabel===ISOLATION_LABEL,'injection must stay hard-labelled VIRTUAL_ONLY');
 require(typeof leg.evidence.severity==='number'&&leg.evidence.severity>0&&leg.evidence.severity<=1,'injection severity bound violated');
 return Object.freeze({
  panel:'injection',title:'Controlled fault injection (VIRTUAL_ONLY)',
  faultId:leg.evidence.faultId,kind:leg.evidence.kind,severity:leg.evidence.severity,
  isolationLabel:leg.evidence.isolationLabel,status:leg.status,
  note:'A controlled virtual fault; no physical hardware, no external ECU.',
 });
}

// Recovery panel bound to the real recovery verification report: measured
// steps/latencies are simulation steps, never network or physical delays.
function recoveryPanel(sections){
 const recovery=sections.recoveryVerification;
 require(plain(recovery)&&recovery.schema==='zarc-studio.recovery-verification/1','recovery verification report required');
 require(typeof recovery.verified==='boolean','recovery verification result required');
 const health=sections.health;
 require(plain(health)&&health.schema==='zarc-studio.ecu-health-report/1','ECU health report required');
 return Object.freeze({
  panel:'recovery',title:'Recovery verification (simulated steps — never physical delay)',
  verified:recovery.verified,
  measured:recovery.measured,
  faults:recovery.faults.map(entry=>Object.freeze({faultId:entry.faultId,kind:entry.kind,detectionLatencySteps:entry.detectionLatencySteps,detectionLatencyMs:entry.detectionLatencyMs,recoveryLatencySteps:entry.recoveryLatencySteps})),
  perChannel:recovery.perChannel.map(entry=>Object.freeze({channelId:entry.channelId,expectedNominal:entry.expectedNominal,tolerance:entry.tolerance,observedValue:entry.observedValue,quality:entry.quality,withinDefinedState:entry.withinDefinedState})),
  health:health.ecus.map(ecu=>Object.freeze({ecuId:ecu.ecuId,label:ecu.label,state:ecu.state,activeFaults:[...ecu.activeFaults]})),
  isolationLabel:recovery.isolationLabel,
  note:'"Latency" values are simulated steps inside the deterministic virtual environment; never network delay.',
 });
}

// Defined-state panel bound to the real defined-state contract.
function definedStatePanel(sections){
 const environment=sections.environment;
 require(plain(environment)&&Array.isArray(environment.definedState),'defined-state contract required');
 return Object.freeze({
  panel:'defined-state',title:'Return to defined state',
  definedState:environment.definedState.map(entry=>Object.freeze({channelId:entry.channelId,nominal:entry.nominal,tolerance:entry.tolerance})),
  activeFaults:environment.activeFaults.length,
  note:'The virtual environment returns to its defined state after fault clear and recovery verification.',
 });
}

// Build the deterministic diagnostics workspace model over the live Demo D
// state. Every panel refuses rather than inventing values.
export function buildDemoDWorkspaceModel(report){
 validateDemoDReport(report);
 const sections=report.artifacts.diagnosticResults.sections;
 const panels=Object.freeze({
  faultTree:faultTreePanel(report.artifacts.faultTreeLayout),
  dtc:dtcPanel(report.artifacts.diagnosticResults.sections.faultMemory),
  injection:injectionPanel(report.legs),
  recovery:recoveryPanel(sections),
  definedState:definedStatePanel(sections),
 });
 return Object.freeze({
  schema:'zarc-studio.demo-d-workspace/1',
  origin:'SYNTHETIC',informationClass:'SIMULATED',isolationLabel:ISOLATION_LABEL,acceptance:'NOT RUN',
  environmentId:report.artifacts.diagnosticResults.environmentId,
  panels,
  bindings:Object.freeze([
   Object.freeze({panel:'faultTree',source:'diagnostics/fault-tree.mjs faultTreeLayout',bound:true}),
   Object.freeze({panel:'dtc',source:'diagnostics/dtc.mjs memory snapshot',bound:true}),
   Object.freeze({panel:'injection',source:'diagnostics/injection.mjs injection record',bound:true}),
   Object.freeze({panel:'recovery',source:'diagnostics/injection.mjs recovery verification + ECU health',bound:true}),
   Object.freeze({panel:'definedState',source:'diagnostics/injection.mjs defined-state contract',bound:true}),
  ]),
 });
}

// DOM renderer over the workspace model (same ownerDocument pattern as the
// admitted diagnostics view). Text only — no innerHTML, no invented pixels.
export function renderDemoDWorkspace(root,model){
 require(plain(model)&&model.schema==='zarc-studio.demo-d-workspace/1','workspace model required');
 const doc=root?.ownerDocument;
 require(plain(doc)&&typeof doc.createElement==='function','an owner document is required');
 const element=(tag,value)=>{const node=doc.createElement(tag);if(value!==undefined)node.textContent=String(value);return node;};
 const section=(panel,headers,rows,note)=>{
  const part=element('section'),table=element('table'),head=element('thead'),body=element('tbody'),row=element('tr');
  part.append(element('h2',panel.title));
  for(const header of headers)row.append(element('th',header));
  head.append(row);
  for(const values of rows){const tr=element('tr');for(const value of values)tr.append(element('td',value));body.append(tr);}
  if(!rows.length)part.append(element('p','No records in this workspace.'));
  table.append(head,body);part.append(table);
  if(note)part.append(element('p',note));
  return part;
 };
 const children=[element('h1','Demo D diagnostics workspace'),
  element('p',`${model.origin} · ${model.informationClass} · isolation ${model.isolationLabel} · acceptance ${model.acceptance}`),
  section(model.panels.faultTree,['Node','Kind','Depth','State'],model.panels.faultTree.nodes.map(node=>[node.id,node.kind??'—',node.depth??'—',node.state]),model.panels.faultTree.note)];
 if(model.panels.faultTree.limitation)children[children.length-1].append(element('p',model.panels.faultTree.limitation));
 children.push(
  section(model.panels.dtc,['Code','Label','Status interpretation','Occurrences (testFailed)','Freeze frame'],
   model.panels.dtc.entries.map(entry=>[entry.code,entry.label??'—',entry.statusInterpretation??'—',entry.occurrences.testFailedCounter,entry.freezeFrame===null?'Unavailable':'captured']),model.panels.dtc.note),
  section(model.panels.injection,['Fault','Kind','Severity','Isolation'],[[model.panels.injection.faultId,model.panels.injection.kind,String(model.panels.injection.severity),model.panels.injection.isolationLabel]],model.panels.injection.note),
  section(model.panels.recovery,['Channel','Expected nominal','Tolerance','Observed','Within defined state'],
   model.panels.recovery.perChannel.map(entry=>[entry.channelId,String(entry.expectedNominal),String(entry.tolerance),entry.observedValue===null?'Unavailable':String(entry.observedValue),entry.withinDefinedState?'yes':'no']),model.panels.recovery.note),
  section(model.panels.definedState,['Channel','Nominal','Tolerance','Active faults'],
   model.panels.definedState.definedState.map(entry=>[entry.channelId,String(entry.nominal),String(entry.tolerance),String(model.panels.definedState.activeFaults)]),model.panels.definedState.note));
 root.replaceChildren(...children);
 return model;
}