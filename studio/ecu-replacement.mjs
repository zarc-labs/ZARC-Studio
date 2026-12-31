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
 ['requirements','loadTrace','Review verification scope and requirement-to-evidence links'],
 ['architecture','tradeoffExport','Review declared resource implications'],
 ['verification','scenarioExport','Export demonstration evidence'],
 ['architecture','ecuReplace','Restore the original configuration']
].map(([page,control,task])=>({page,control,task}));

// Read-only cross-repository reference pointers. These are related requirement objectives,
// not completed allocations or an assertion that the synthetic run meets their acceptance criteria.
export function genesisTraceReferences(){
 return {
  acceptance:'NOT RUN',classification:'Reference pointers only; no external campaign executed',
  master:{repository:'zarc-labs/zarc-master-srs',revision:'58d7211f4fac69c8f00433996f58965bda67f315',
   requirements:'registers/master.csv',applicability:'registers/genesis-classification.csv',
   related:[
    {id:'ZRS-SIM-001',scope:'genesis-mandatory',relation:'Identical logical input and comparison; seed, replay and full acceptance not established'},
    {id:'ZRS-SIM-003',scope:'genesis-mandatory',relation:'Synthetic provider limitations; independent measured capabilities not established'},
    {id:'ZRS-OAIF-201',scope:'genesis-mandatory',relation:'Inspection of explicit consumer format pin only'},
    {id:'ZRS-EVI-025',scope:'genesis-mandatory',relation:'Missing required verification blocks acceptance'},
    {id:'ZRS-EVI-208',scope:'genesis-mandatory',relation:'Unresolved evidence must remain disclosed'},
    {id:'ZRS-ADO-019',scope:'hardware-dependent',relation:'Illustrative supplier substitution; published-contract and independent-integrator acceptance not established'},
    {id:'ZRS-ADO-010',scope:'not-applicable-to-initial-supported-release',relation:'Future independent supplier integration objective'},
    {id:'ZRS-SIM-004',scope:'external-qualification-dependent',relation:'The same synthetic provider runs both scenarios here; not independent provider replacement'}
   ].map(row=>({...row,requirementStatus:'DRAFT',evidence:'NOT RUN'}))},
  oaif:{repository:'zarc-labs/OAIF',revision:'1ed6caec127aca21dd067b72f6b59b539bdf06ff',
   declaration:'edition6/genesis-zonal.json',format:'oaif/6.0.0',blob:'83e8a3d5bf16ad705ac4ff8dd81f36a819704eb9',
   studioConsumerPin:'docs/oaif-6.0.0-release-pin.json',studioConsumerRevision:'154a7585881b06a0e45547a9b7536eec277e62d3',
   studioConsumerFormat:'oaif/3.0.0',normativeCutover:'NOT AUTHORIZED'},
  verifier:{repository:'zarc-labs/OAIF-verification',revision:'97aeb11c7831c779ea85cf0e5fe7920b7a56be6f',
   historicalCampaign:'verification-runs/oaif-6.0.1-release/1114e5a2ac7ad6d445b9a4d613cb460302673de8/verification-summary.md',
   scope:'Historical OAIF 6.0.1 run, not the Studio consumer pin or the candidate declaration',execution:'NOT RUN in this synthetic guide'},
  zarc:{repository:'zarc-labs/ZARC',revision:'3892706850379f6778a637a692e417006647ab05',
   studioNativeProviderPin:'runtime/native-host-revision.txt',execution:'NOT RUN in this synthetic guide',
   referenceScenarioRevision:'9ca24174634273b834cedcc80b5ae5afad784e16',referenceScenario:'src/engineering/simulation/genesis_reference_scenario.py',
   scenarioLink:'Source pointer only; not the native pin or an execution record'},
  studio:{requirementRegister:'requirements/register.json',trace:'requirements/trace.json',
   declaredTestCorpus:'evidence/test-manifest.json',referenceTests:['tests/genesis-zonal-reference.test.mjs','tests/ecu-replacement.test.mjs'],
   execution:'Synthetic reference observation only; test execution not implied by this report'}
 };
}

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
 const plan=planEcuReplacement(p,target,type);
 const evidence=demoReplacementEvidence(configuration,kind);
 if(!evidence.contracts.compatible)throw Error('Synthetic interface obligations are incompatible');
 return {...plan,evidence};
}
// Illustrative signal contracts for the reference model. These are not normative OAIF artifacts.
// Bounds are demonstration assumptions in the units declared by the reference services.
const DEMO_CONTRACT_FIELDS=Object.freeze({
 speed:{unit:'m/s',min:0,max:100,meaning:'vehicle.speed'},
 acceleration:{unit:'m/s²',min:-20,max:20,meaning:'vehicle.acceleration'},
 steering:{unit:'ratio',min:-1,max:1,meaning:'vehicle.steering'},
 brake:{unit:'ratio',min:0,max:1,meaning:'vehicle.brake'},
 energy:{unit:'kWh',min:0,max:1000,meaning:'battery.energy'},
 position:{unit:'m',min:-1000000,max:1000000,meaning:'vehicle.position'},
 obstacle_front_left:{unit:'m',min:0,max:250,meaning:'vehicle.frontLeft.obstacleDistance'},
 obstacle_front_right:{unit:'m',min:0,max:250,meaning:'vehicle.frontRight.obstacleDistance'},
 headlight_left:{unit:'ratio',min:0,max:1,meaning:'vehicle.frontLeft.headlight'},
 headlight_right:{unit:'ratio',min:0,max:1,meaning:'vehicle.frontRight.headlight'},
 wheel_speed_rear_left:{unit:'m/s',min:0,max:150,meaning:'vehicle.rearLeft.wheelSpeed'},
 wheel_speed_rear_right:{unit:'m/s',min:0,max:150,meaning:'vehicle.rearRight.wheelSpeed'},
 rear_light_left:{unit:'ratio',min:0,max:1,meaning:'vehicle.rearLeft.light'},
 rear_light_right:{unit:'ratio',min:0,max:1,meaning:'vehicle.rearRight.light'},
 cabin_temperature:{unit:'degC',min:-50,max:100,meaning:'vehicle.cabin.temperature'},
 door_position:{unit:'ratio',min:0,max:1,meaning:'vehicle.cabin.doorPosition'},
 seat_occupancy:{unit:'ratio',min:0,max:1,meaning:'vehicle.cabin.seatOccupancy'},
 vehicle_health:{unit:'ratio',min:0,max:1,meaning:'vehicle.health'}
});
export function demoConsumerContracts(configuration,ecuId){
 validate(configuration);
 if(!configuration.ecus.some(e=>e.id===ecuId))throw Error('Unknown logical ECU');
 return configuration.services.filter(s=>s.ecu===ecuId).map(s=>{
  const field=DEMO_CONTRACT_FIELDS[s.signal];
  if(!field||field.unit!==s.unit)throw Error('No admitted synthetic contract for '+s.signal);
  return {service:s.id,signal:s.signal,version:s.version,type:'number',required:true,...field};
 });
}
export function compareDemoContracts(required,provided){
 if(!Array.isArray(required)||!Array.isArray(provided))throw Error('Contract lists are required');
 const findings=[];
 for(const r of required){
  const p=provided.find(x=>x.signal===r.signal);
  const issue=(field,expected,actual)=>findings.push({signal:r.signal,field,expected,actual});
  if(!p){if(r.required)issue('presence','required','missing');continue;}
  for(const field of ['meaning','type','unit'])if(p[field]!==r[field])issue(field,r[field],p[field]??null);
  if(p.version!==r.version)issue('version',r.version,p.version??null);
  if(!Number.isFinite(p.min)||!Number.isFinite(p.max)||p.min>r.min||p.max<r.max)
   issue('range',[r.min,r.max],[p.min??null,p.max??null]);
 }
 return {compatible:findings.length===0,findings,scope:'Synthetic reference contracts only'};
}
export function demoSupplierContracts(kind){
 if(!['insufficient','alternate'].includes(kind))throw Error('Unknown demonstration candidate');
 // The fictional suppliers declare the same signal interface. CPU budgets differ.
 return Object.entries(DEMO_CONTRACT_FIELDS).map(([signal,field])=>({
  signal,version:'1.0.0',type:'number',required:true,...field
 }));
}
export function demoReplacementEvidence(configuration,kind){
 const target=demoTarget(configuration);
 const required=demoConsumerContracts(configuration,target);
 const provided=demoSupplierContracts(kind);
 const contracts=compareDemoContracts(required,provided);
 const services=configuration.services.filter(s=>s.ecu===target);
 const affected=new Set(services.map(s=>s.id));
 let changed=true;
 while(changed){changed=false;for(const s of configuration.services)
  if(!affected.has(s.id)&&s.requires.some(id=>affected.has(id))){affected.add(s.id);changed=true;}}
 const declaration=SUPPLIER_FIXTURE.ecuTypes.find(x=>x.id===kind);
 const allocatedCpu=services.reduce((sum,s)=>sum+s.cpu,0);
 return {target,contracts,required,provided,resources:{allocatedCpu,declaredCpu:declaration.cpu,
  declaredCost:declaration.cost,sufficient:declaration.cpu>=allocatedCpu},affectedServices:[...affected].sort(),
  affectedSignals:configuration.services.filter(s=>affected.has(s.id)).map(s=>s.signal),
  links:configuration.links.filter(l=>l.from===target||l.to===target),
  scope:'SYNTHETIC_TOPOLOGY_CONTRACTS'};
}
export function runDemoReference(configuration){
 const result=scenario(new Project(configuration),INPUTS);
 return {provider:result.provider,steps:result.record.frames.length,final:result.final,
  inputSequence:structuredClone(INPUTS),
  observations:result.record.frames.map(frame=>frame.map(({id,unit,value,quality,timestampMs})=>({id,unit,value,quality,timestampMs}))),
  validSamples:result.record.frames.flat().filter(s=>s.quality==='valid').length,
  unavailableSamples:result.record.frames.flat().filter(s=>s.quality!=='valid').length};
}
export function compareDemoRuns(before,after){
 if(!before||!after||before.steps!==after.steps||
  JSON.stringify(before.inputSequence)!==JSON.stringify(after.inputSequence)||before.provider!==after.provider)
  throw Error('Matching completed reference runs are required');
 const rows=Object.keys(before.final).map(key=>({key,before:before.final[key],after:after.final[key],
  delta:after.final[key]-before.final[key]}));
 const differences=[];
 for(let i=0;i<before.observations.length;i++){
  const a=before.observations[i],b=after.observations[i];
  for(const sample of a){
   const other=b.find(x=>x.id===sample.id);
   if(!other||other.unit!==sample.unit||other.quality!==sample.quality||
    other.timestampMs!==sample.timestampMs||
    (typeof sample.value==='number'?typeof other.value!=='number'||Math.abs(other.value-sample.value)>1e-9:other.value!==sample.value))
    differences.push({step:i,signal:sample.id,before:sample,after:other??null});
  }
  for(const sample of b)if(!a.some(x=>x.id===sample.id))differences.push({step:i,signal:sample.id,before:null,after:sample});
 }
 return {rows,differences,match:differences.length===0&&rows.every(r=>Number.isFinite(r.delta)&&Math.abs(r.delta)<=1e-9),
  scope:'Reference-model signals and final state only; no physical or OAIF qualification'};
}
