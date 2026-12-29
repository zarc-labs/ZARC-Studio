// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Declared virtual replacement only; preserve logical topology and validate before commit.
import {validate,Project,scenario} from '../lab/domain.mjs';
export function replacementTypes(configuration){
  validate(configuration);
  const types=[{id:'reference',name:'Reference virtual controller',cpu:20,cost:120,source:'built-in reference'}];
  for(const p of configuration.packages)for(const e of p.ecuTypes??[]){
    types.push({id:JSON.stringify([p.id,p.version,e.id]),name:e.name,cpu:e.cpu,cost:e.cost,source:p.id+' @ '+p.version+' / '+e.id});
  }
  return types;
}
export function planEcuReplacement(configuration,id,typeId){
  const types=replacementTypes(configuration),type=types.find(t=>t.id===typeId);
  if(!type)throw Error('Unknown or no longer installed declared ECU type');
  const current=configuration.ecus.find(e=>e.id===id);
  if(!current)throw Error('Unknown logical ECU');
  const next=JSON.parse(JSON.stringify(configuration));
  const replacement=next.ecus.find(e=>e.id===id);
  // Declarative type records specify name, CPU and illustrative cost only.
  // Never infer additional capabilities or change configured enabled state.
  Object.assign(replacement,{name:type.name,cpu:type.cpu,cost:type.cost});
  validate(next);
  const services=configuration.services.filter(s=>s.ecu===id);
  return {candidate:next,summary:{ecu:id,source:type.source,oldName:current.name,newName:type.name,oldCpu:current.cpu,newCpu:type.cpu,oldCost:current.cost,newCost:type.cost,allocatedCpu:services.reduce((n,s)=>n+s.cpu,0),services:services.map(s=>s.id),signals:services.map(s=>s.signal),enabled:current.enabled}};
}

// Guided demonstration catalog and deterministic reference checks.
// SPDX-License-Identifier: Apache-2.0
// Guides refer to existing Studio workspaces. Status describes the guided scope.
const guide=(id,title,customers,value,scope,...routes)=>({id,title,customers,value,scope,routes:routes.map(([page,control,task])=>({page,control,task}))});
export const DEMOS=[
 guide('01','Complete software-defined EV','OEMs, integrators','Inspect a shared vehicle configuration.','Synthetic reference',
  ['vehicle','vehicleViewport','Inspect the virtual vehicle'],['architecture','architectureGraph','Inspect controller connections'],['simulation','simRun','Run the reference simulation'],['verification','scenarioRun','Execute a synthetic scenario']),
 guide('02','Digital-twin cockpit','OEMs, design teams','Navigate the vehicle and its engineering overlays.','Reference geometry',
  ['vehicle','vehicleViewport','Inspect the 3D reference'],['vehicle','sceneCreate','Review scene editing'],['vehicle','captureImage','Review image export']),
 guide('03','OAIF interface review','Software suppliers, architects','Inspect contract evidence and admitted mappings.','Artifact review requires supplied OAIF records',
  ['measurement','oaifReviewLoad','Inspect a supplied OAIF review'],['architecture','mappingExport','Inspect mapping review'],['verification','scenarioRun','Run local scenario checks']),
 guide('04','Multi-node runtime','Platform vendors, Tier 1','Inspect configured services and available execution providers.','Native execution requires an authorized host',
  ['architecture','architectureGraph','Inspect configured nodes'],['simulation','nativeConnect','Inspect native provider connection'],['simulation','simRun','Run the synthetic reference']),
 guide('05','Multi-vendor ECU replacement','OEMs, Tier 1, Tier 2','Compare virtual controller budgets and repeat a deterministic scenario.','Guided synthetic replacement'),
 guide('06','Software service replacement','Software suppliers','Review service placement and dependencies before reassignment.','Allocation review',
  ['architecture','serviceChoice','Choose a service'],['architecture','applyServiceAllocation','Review allocation preview'],['verification','scenarioRun','Check the changed configuration']),
 guide('07','Architecture transformation','OEM architects','Compare declared architecture alternatives.','Reference comparison',
  ['architecture','referenceArchitectureChoice','Choose an architecture reference'],['architecture','referenceArchitectureReviewExport','Review semantic comparison'],['architecture','tradeoffExport','Export illustrative trade-offs']),
 guide('08','Hardware platform comparison','Silicon vendors','Inspect virtual targets and their admission boundaries.','Provider-dependent',
  ['hardware','virtualEcuRefresh','Inspect virtual hardware inventory'],['simulation','nativeConnect','Check native provider availability'],['simulation','nativeObservationExport','Inspect observed execution export']),
 guide('09','Cross-middleware interoperability','Middleware vendors','Review declared mappings and supported observations.','Mapping review; native communication depends on providers',
  ['architecture','mappingExport','Inspect mapping review'],['simulation','w2MixedConnect','Inspect supported virtual connection'],['simulation','w2MixedTick','Review fixed-step controls']),
 guide('10','Cross-protocol signals','Tool vendors, Tier 2','Inspect admitted signal mappings and recorded messages.','Declared or recorded data',
  ['architecture','dbcExport','Inspect normalized DBC export'],['architecture','mappingExport','Inspect mapping results'],['measurement','communicationReview','Review loaded communication records']),
 guide('11','Software development lifecycle','Developers','Review source, diagnostics and admitted toolchain execution.','Native build requires authorized provider',
  ['software','sourceNew','Create a local source document'],['software','compilerParse','Inspect compiler profile diagnostics'],['software','devConnect','Check development provider'],['software','devRun','Run an admitted operation']),
 guide('12','Update and rollback','OEMs, software vendors','Review versioned configuration changes and restoration.','Local configuration rollback; OTA unavailable without an admitted provider',
  ['architecture','architectureSnapshotExport','Export a reference snapshot'],['architecture','architectureSnapshotApply','Review a supplied snapshot'],['project','revisionHistoryCapture','Retain a configuration checkpoint']),
 guide('13','ADAS virtual validation','ADAS teams','Inspect scenario inputs, assertions and limitations.','Educational simulation only',
  ['simulation','simProfileExport','Inspect reference inputs'],['verification','scenarioRun','Run the available synthetic scenario'],['verification','scenarioExport','Export completed results']),
 guide('14','ECU failure and recovery','Validation teams','Inspect availability and diagnostic consequences of a virtual failure.','Virtual configuration and diagnostics',
  ['architecture','ecuToggle','Review selected ECU impact'],['diagnostics','diagReadHealth','Inspect diagnostic health'],['simulation','simStep','Inspect a reference step']),
 guide('15','Measurement and replay','Test engineers','Inspect recorded signals and compare admitted measurements.','Requires a capture for replay',
  ['simulation','capture','Review reference recording controls'],['measurement','inspectCapture','Inspect the reference capture'],['measurement','compareRuns','Compare admitted runs']),
 guide('16','Virtual calibration','Calibration engineers','Review bounded offline parameter edits.','Offline dataset required',
  ['measurement','calibrationApply','Inspect calibration editing'],['measurement','calibrationDifference','Compare against original'],['measurement','calibrationExport','Export the dataset']),
 guide('17','Requirement-to-evidence trace','Quality teams','Inspect trace links and evidence gaps.','Controlled register or local draft',
  ['requirements','loadTrace','Load the controlled register'],['requirements','draftCoverageRefresh','Review observed coverage'],['requirements','traceExport','Export trace records']),
 guide('18','OEM supplier artifact exchange','OEMs, suppliers','Exchange admitted project artifacts with provenance.','Local file exchange',
  ['project','artifactInventoryRefresh','Inspect artifact inventory'],['project','artifactInventoryExport','Export selected artifacts'],['project','portableSessionExport','Review portable session export']),
 guide('19','Black-box supplier integration','Suppliers, IP owners','Inspect declarative package admission boundaries.','Declarative metadata only; IP isolation is unqualified',
  ['architecture','vendorPackageOpen','Review declarative package import'],['architecture','ecuReplace','Review virtual ECU replacement'],['project','artifactInventoryRefresh','Inspect exchange inventory']),
 guide('20','Cost and resource trade-offs','Executives, architects','Compare explicit illustrative assumptions.','Estimated values',
  ['architecture','referenceArchitectureChoice','Select a reference architecture'],['architecture','tradeoffExport','Review cost and resource comparison'],['architecture','referenceArchitectureReviewExport','Export reference differences']),
 guide('21','Semiconductor comparison','Silicon vendors','Compare virtual target declarations and measured provider evidence.','Declarations and execution are separate',
  ['hardware','virtualEcuRefresh','Inspect virtual ECU targets'],['simulation','nativeP01Export','Inspect native target project export'],['simulation','nativeObservationExport','Export observed execution if present']),
 guide('22','Third-party tool integration','Tool vendors','Inspect admitted artifact and development tool boundaries.','Provider-dependent',
  ['software','devConnect','Inspect development provider'],['measurement','oaifReviewLoad','Inspect supplied review evidence'],['project','workflowRefresh','Review integration readiness']),
 guide('23','Vendor extensions','Platform vendors','Inspect local declarative extension admission and removal.','Declarative only; executable plugins unavailable',
  ['architecture','vendorPackageOpen','Review package admission'],['architecture','mappingExport','Inspect declared mapping'],['project','artifactInventoryRefresh','Review retained artifacts']),
 guide('24','Compatibility and regression','Test engineers','Execute and compare deterministic virtual checks.','Synthetic verification',
  ['verification','scenarioRun','Execute a scenario'],['verification','scenarioRegressionCompare','Compare admitted runs'],['verification','scenarioRegressionExport','Export comparison evidence']),
 guide('25','Offline engineering','All audiences','Inspect local operation and export reproducible records.','Local reference tools; external providers unavailable offline',
  ['vehicle','vehicleViewport','Inspect local vehicle view'],['simulation','simStep','Advance the local reference'],['project','workspaceExport','Export the workspace'])
];
const DEMO_OUTCOMES=["Inspect the reference vehicle, topology and scenario result.","Inspect reference geometry and export availability.","Identify admitted interface evidence and unsupported mappings.","Observe the selected provider and its execution boundary.","Reject the under-budget candidate, accept the alternative and restore the original.","Review service allocation and run the local scenario.","Compare declared reference architectures and assumptions.","Identify virtual targets and available native observations.","Review mapping and connection evidence separately.","Inspect normalized definitions and recorded messages.","Review source diagnostics and authorized build availability.","Review a restorable configuration snapshot.","Review synthetic scenario results and their fidelity limits.","Inspect the impact of a virtual ECU change and diagnostic state.","Inspect captured samples and compare admitted recordings.","Review a local calibration edit and its original values.","Inspect trace coverage and unverified links.","Review the local artifact inventory and export scope.","Inspect declarative supplier metadata and its visibility boundary.","Compare illustrative costs and resource assumptions.","Review declared targets and observed execution evidence.","Review tool connections and admission boundaries.","Inspect declarative extension admission and limitations.","Compare completed synthetic runs with matching inputs.","Exercise local reference controls and export a workspace."];
for(const d of DEMOS){d.expected=DEMO_OUTCOMES[Number(d.id)-1];d.initial='Active project or Genesis reference';d.providers='Local Studio tools; external providers require authorization';}
export const FLAGSHIP=[
 ['vehicle','vehicleViewport','Open the Genesis digital twin'],
 ['architecture','architectureGraph','Inspect the E/E architecture'],
 ['architecture','ecuReplacementType','Select the reference virtual ECU'],
 ['architecture','mappingExport','Inspect declared interface mappings'],
 ['simulation','simRun','Observe synthetic runtime communication'],
 ['architecture','ecuReplacementType','Open the supplier alternatives'],
 ['architecture','ecuReplacementType','Compare candidate resource budgets'],
 ['architecture','ecuReplace','Preview an incompatible candidate'],
 ['architecture','ecuReplace','Review the refusal reason'],
 ['architecture','ecuReplace','Select the compatible candidate'],
 ['architecture','ecuReplace','Review resources and dependencies'],
 ['architecture','ecuReplace','Preview affected services and signals'],
 ['architecture','ecuReplace','Apply the virtual replacement'],
 ['simulation','simStep','Run the identical deterministic scenario'],
 ['measurement','inspectCapture','Inspect reference signal observations'],
 ['verification','scenarioRegressionCompare','Compare before and after results'],
 ['verification','scenarioRun','Review verification scope'],
 ['architecture','tradeoffExport','Review declared resource implications'],
 ['verification','scenarioExport','Export demonstration evidence'],
 ['architecture','ecuReplace','Restore the original configuration']
].map(([page,control,task])=>({page,control,task}));

// SPDX-License-Identifier: Apache-2.0
// Demonstration-only declarations. All changes pass the native project validator.

export const SUPPLIER_FIXTURE=Object.freeze({
 apiVersion:1,id:'demo.genesis.supplier',version:'1.0.0',permissions:[],dependencies:[],
 capabilities:['signal-definitions'],signals:[],license:'Synthetic demonstration',
 ecuTypes:[{id:'insufficient',name:'Borealis virtual controller',cpu:0,cost:90},
           {id:'alternate',name:'Delta virtual controller',cpu:48,cost:135}]
});
export const INPUTS=Object.freeze(Array.from({length:50},(_,i)=>Object.freeze({
 throttle:i<35?.55:0,brake:i<35?0:.35,steering:0,friction:1
})));
export function demoTarget(p){
 return p.ecus.find(e=>e.id==='front-left'&&p.services.some(s=>s.ecu===e.id&&s.cpu>0))?.id
  ??p.services.find(s=>s.cpu>0)?.ecu??null;
}
export function planDemoReplacement(configuration,kind){
 if(!['insufficient','alternate'].includes(kind))throw Error('Unknown demonstration candidate');
 const p=structuredClone(configuration),target=demoTarget(p);
 if(!target)throw Error('No allocated virtual ECU is available');
 const existing=p.packages.find(x=>x.id===SUPPLIER_FIXTURE.id);
 if(existing&&JSON.stringify(existing)!==JSON.stringify(SUPPLIER_FIXTURE))throw Error('Demonstration package identity conflicts with this project');
 if(!existing)p.packages.push(structuredClone(SUPPLIER_FIXTURE));
 const type=JSON.stringify([SUPPLIER_FIXTURE.id,SUPPLIER_FIXTURE.version,kind]);
 return planEcuReplacement(p,target,type);
}
export function runDemoReference(configuration){
 const result=scenario(new Project(configuration),INPUTS);
 return {provider:result.provider,steps:result.record.frames.length,final:result.final,
  validSamples:result.record.frames.flat().filter(s=>s.quality==='valid').length,
  unavailableSamples:result.record.frames.flat().filter(s=>s.quality!=='valid').length};
}
export function compareDemoRuns(before,after){
 if(!before||!after||before.steps!==after.steps)throw Error('Matching completed reference runs are required');
 const rows=Object.keys(before.final).map(key=>({key,before:before.final[key],after:after.final[key],
  delta:after.final[key]-before.final[key]}));
 return {rows,match:rows.every(r=>Number.isFinite(r.delta)&&Math.abs(r.delta)<=1e-9),
  scope:'Final reference-model state only; no physical or OAIF qualification'};
}
