// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {createPresentationLatch} from './analysis.mjs';
import {mountGenesisNativeCapture} from './genesis-native-capture.mjs';
import {nativeRoleObservation,nativeMeasurementHierarchy} from '../lab/native-twin-observations.mjs';
/* New native execution view. Direct use of the trusted host protocol, no old UI. */
import {IPC} from '../core/contracts.mjs';
import {createRuntimeClient,runtimeControls} from '../ui/runtime-client.mjs';
import {createP01NativeProject,parseP01DemandSchedule} from '../lab/project.mjs';
import {runtimeMeasurementViews} from '../lab/measurement.mjs';
import {inspectArchitecture} from '../lab/architecture-model.mjs';
import {describeRuntimeCapabilities,runtimeResourceEvidence,createRuntimeReportView,filterRuntimeReportRows,inspectRuntimeMemorySummary,MAX_RUNTIME_MEMORY_BYTES,runtimeReportSeries,runtimeReportReplay,runtimeSeriesPlot,createProvisionalP01Series,inspectVirtualDeploymentObservation,compareVirtualDeploymentObservations,MAX_DEPLOYMENT_OBSERVATION_BYTES,inspectHostDomainObservations,MAX_HOST_DOMAIN_OBSERVATION_BYTES,inspectHostWorkloadEvidence,hostWorkloadPage,MAX_HOST_TIMING_EVIDENCE_BYTES,compareRuntimeReportViews,inspectDiagnosticClockEvidence,MAX_DIAGNOSTIC_CLOCK_EVIDENCE_BYTES,inspectHostProcessorEvidence,MAX_HOST_PROCESSOR_EVIDENCE_BYTES} from './runtime-observation.mjs';
/* The 3D renderer is loaded on the first native-twin open instead of statically.
   A static edge here pulled the whole Babylon subgraph into the first-load
   closure even though the twin starts closed; its one call site is already an
   async handler that awaits makeRenderer, so deferring the module changes only
   when the bytes arrive, not what happens. The binding deliberately keeps the
   name `makeRenderer`: the twin composition-root slice is extracted from this
   file and executed with an injected makeRenderer by
   tests/native-twin-topology.test.mjs and tests/measurement.test.mjs, so the
   identifier — not the module — is the seam those fixtures depend on. */
const makeRenderer=async(...arguments_)=>(await import('../lab/renderer.mjs')).makeRenderer(...arguments_);
export function mountNativeRuntime($,notify,download,openMeasurement,t,nativeArchitecture){
 const client=createRuntimeClient();let profile=null,descriptor=null,snapshot=null,active=null,busy=false,polling=false,timer=null,lastReport=null,epoch=0,recoveries=[],measurements=[],measuredOperation=null;
 const status=text=>{if($('nativeStatus').textContent!==text)$('nativeStatus').textContent=text;};
 const measurementTree=document.createElement('section');measurementTree.setAttribute('aria-label','Admitted measurement hierarchy');$('nativeMeasurement').closest('.view-tools').after(measurementTree);
 const element=(tag,content='')=>{const n=document.createElement(tag);n.textContent=content;return n;};
 const clockChoice=element('select'),sourceChoice=element('select'),timeChoice=element('select'),measurementDetail=element('pre'),measurementScope=element('p');
 measurementScope.setAttribute('role','status');
 const labelled=(title,control)=>{const label=element('label',title);label.append(control);return label;};
 const measurementControls=element('div');measurementControls.className='view-tools';
 measurementControls.append(labelled('Clock domain',clockChoice),labelled('Source identity',sourceChoice),labelled('Retained time (ms)',timeChoice));
 measurementTree.append(element('h2','Native measurement hierarchy'),measurementScope,measurementControls,measurementDetail);
 let hierarchy=null,hierarchyClocks=[];
 function clearMeasurementHierarchy(message='UNAVAILABLE — no admitted completed native measurement run.'){
  hierarchy=null;hierarchyClocks=[];measurementScope.textContent=message;
  for(const control of [clockChoice,sourceChoice,timeChoice]){control.replaceChildren();control.disabled=true;}
  measurementDetail.textContent='';
 }
 function renderMeasurementHierarchy(){
  if(!hierarchy)return;
  const c=hierarchyClocks.find(c=>c.id===clockChoice.value),source=c?.sources.find(s=>s.id===sourceChoice.value);
  if(!c||!source){measurementDetail.textContent='Unavailable clock/source';return;}
  if(timeChoice.value===''){measurementDetail.textContent=JSON.stringify({identity:hierarchy.identity(),provenance:hierarchy.provenance(),clockId:c.id,source,observations:'UNAVAILABLE'},null,2);return;}
  measurementDetail.textContent=JSON.stringify({identity:hierarchy.identity(),provenance:hierarchy.provenance(),...hierarchy.at(c.id,Number(timeChoice.value),source.id)},null,2);
 }
 function chooseMeasurementClock(){
  const c=hierarchyClocks.find(c=>c.id===clockChoice.value);
  sourceChoice.replaceChildren(...(c?.sources??[]).map(s=>new Option(s.id,s.id)));
  timeChoice.replaceChildren(new Option('No retained sample selected',''),...(c?.times??[]).map(t=>new Option(String(t),String(t))));
  if(c?.times.length)timeChoice.value=String(c.times.at(-1));
  sourceChoice.disabled=!c?.sources.length;timeChoice.disabled=!c?.times.length;renderMeasurementHierarchy();
 }
 function chooseMeasurementRun(){
  const run=measurements[Number($('nativeMeasurement').value)];
  clearMeasurementHierarchy();
  if(!run)return;
  try{
   hierarchy=nativeMeasurementHierarchy(run.record);hierarchyClocks=hierarchy.inventory();
   const identity=hierarchy.identity();measurementScope.textContent=identity.providerId+' · '+identity.mode+' · '+identity.sessionId+' · retained host-admitted measurement; no physical allocation, source authentication or cross-clock synchronization inferred.';
   clockChoice.replaceChildren(...hierarchyClocks.map(c=>new Option(c.id,c.id)));clockChoice.disabled=!hierarchyClocks.length;chooseMeasurementClock();
  }catch(e){clearMeasurementHierarchy('Measurement hierarchy unavailable: '+e.message);}
 }
 clockChoice.onchange=chooseMeasurementClock;sourceChoice.onchange=renderMeasurementHierarchy;timeChoice.onchange=renderMeasurementHierarchy;
 $('nativeMeasurement').onchange=chooseMeasurementRun;
 clearMeasurementHierarchy();
 let reportView=null,memoryEpoch=0,reportSeries=[],livePrefix=null,liveVisible=false;const nativeDisplay=createPresentationLatch();
 const livePanel=document.createElement('details'),liveTitle=document.createElement('summary'),liveHint=document.createElement('p'),liveLabel=document.createElement('label'),liveSelect=document.createElement('select'),liveState=document.createElement('p'),livePlot=document.createElement('div'),liveValues=document.createElement('p');
 liveTitle.textContent='Live P01 application-grant charts';
 liveHint.textContent='Provisional observations only; no physical ECU resource measurements or sealed evidence. Missing observations hide the plot.';
 liveLabel.textContent=t('observedSeries') + ' ';liveLabel.append(liveSelect);liveState.setAttribute('role','status');
 const liveHold=element('button','Freeze native chart display'),liveHoldStatus=element('p','Live native chart display.'),liveTable=element('div');liveHold.type='button';liveHold.id='nativeLiveHold';liveHoldStatus.lang='en';liveHold.textContent=t('a11yFreezeNative');liveHold.setAttribute('aria-pressed','false');liveHold.disabled=true;liveHoldStatus.setAttribute('role','status');liveTable.className='table-wrap';liveTable.tabIndex=0;liveTable.setAttribute('role','region');liveTable.setAttribute('aria-label','Exact displayed native grant samples');livePanel.append(liveTitle,liveHint,liveLabel,liveHold,liveHoldStatus,liveState,livePlot,liveValues,liveTable);$('nativeDiagnostics').after(livePanel);
 function hideLivePlot(reason='UNAVAILABLE — no provisional native grant capture.',reset=false){
  if(reset){livePrefix=null;liveSelect.replaceChildren();}
  nativeDisplay.invalidate();liveHold.disabled=true;liveHold.setAttribute('aria-pressed','false');liveHoldStatus.textContent='No live chart available.';liveTable.replaceChildren();
  liveVisible=false;liveSelect.disabled=true;livePlot.replaceChildren();liveValues.textContent='';liveState.textContent=reason;
 }
 function renderLivePlot(){
  if(!liveVisible||!livePrefix)return;
  const shown=nativeDisplay.read(livePrefix),s=shown.series.find(x=>x.key===liveSelect.value);
  if(!s)return;
  const plot=runtimeSeriesPlot(s,shown.frames.length);
  const label=s.component+' / '+s.field+' · '+plot.xLabel+' · '+plot.points.length+' provisional discrete points; no physical timing or interpolation.';
  liveValues.textContent=label+' · '+plot.points.map(p=>p.timeMs+' ms: '+p.value).join(' · ');
  const table=element('table'),caption=element('caption',label);table.append(caption);const head=table.createTHead().insertRow();for(const name of ['Application time (ms)','Value']){const th=element('th',name);th.scope='col';head.append(th);}const body=table.createTBody();for(const point of plot.points){const row=body.insertRow();row.insertCell().textContent=String(point.timeMs);row.insertCell().textContent=String(point.value);}liveTable.replaceChildren(table);livePlot.replaceChildren();if(!plot.points.length)return;
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 320 120');svg.setAttribute('width','100%');svg.setAttribute('height','180');svg.setAttribute('role','img');svg.setAttribute('aria-label',label);
  for(const p of plot.points){const dot=document.createElementNS(ns,'circle'),title=document.createElementNS(ns,'title');
   dot.setAttribute('cx',String(p.x));dot.setAttribute('cy',String(p.y));dot.setAttribute('r','4');dot.setAttribute('fill','currentColor');
   title.textContent=p.timeMs+' ms: '+p.value;dot.append(title);svg.append(dot);}
  livePlot.append(svg);
 }
 function updateLivePlot(identity,live){
  const next=createProvisionalP01Series(identity,live,livePrefix),chosen=liveSelect.value;
  livePrefix=next;liveVisible=true;
  const presented=nativeDisplay.read(next),keys=presented.series.map(s=>s.key);if(JSON.stringify([...liveSelect.options].map(o=>o.value))!==JSON.stringify(keys))liveSelect.replaceChildren(...presented.series.map(s=>new Option(s.component+' / '+s.field,s.key)));
  if(presented.series.some(s=>s.key===chosen))liveSelect.value=chosen;
  liveSelect.disabled=false;liveHold.disabled=false;
  const message='PROVISIONAL_NATIVE_CAPTURE · '+next.frames.length+'/'+next.requestedGrants+' application grants · freshness relative to ECU clock UNAVAILABLE · acceptance NOT RUN.';if(liveState.textContent!==message)liveState.textContent=message;
  if(!nativeDisplay.paused())renderLivePlot();
 }
 liveHold.onclick=()=>{if(!liveVisible||!livePrefix)return;if(nativeDisplay.paused())nativeDisplay.resume();else nativeDisplay.pause(livePrefix);const frozen=nativeDisplay.paused(),shown=nativeDisplay.read(livePrefix);liveHold.setAttribute('aria-pressed',String(frozen));liveHoldStatus.textContent=frozen?'Chart frozen at '+shown.frames.length+' admitted grants. Host observation and execution continue.':'Live native chart display.';renderLivePlot();};liveSelect.onchange=renderLivePlot;hideLivePlot();
 const deploymentPanel=document.createElement('details'),deploymentTitle=document.createElement('summary'),deploymentHint=document.createElement('p'),deploymentFile=document.createElement('input'),deploymentPin=document.createElement('input'),deploymentFileLabel=document.createElement('label'),deploymentPinLabel=document.createElement('label'),deploymentRead=document.createElement('button'),deploymentClear=document.createElement('button'),deploymentState=document.createElement('p'),deploymentValues=document.createElement('pre'),deploymentCompare=document.createElement('pre');
 deploymentTitle.textContent='Offline virtual deployment status';
 deploymentHint.textContent='Inspect ZARC virtual-deployment-observation/1 JSON with an independently obtained record SHA-256. No live session association, runtime identity or activation authority.';
 deploymentFile.type='file';deploymentFile.accept='.json,application/json';deploymentPin.type='text';deploymentPin.maxLength=64;deploymentPin.autocomplete='off';deploymentPin.spellcheck=false;
 deploymentFileLabel.textContent='Deployment snapshot ';deploymentFileLabel.append(deploymentFile);deploymentPinLabel.textContent=t('expectedRecordDigest') + ' ';deploymentPinLabel.append(deploymentPin);
 deploymentRead.type=deploymentClear.type='button';deploymentRead.textContent='Inspect deployment snapshot';deploymentClear.textContent='Clear snapshots';deploymentState.setAttribute('role','status');
 deploymentPanel.append(deploymentTitle,deploymentHint,deploymentFileLabel,deploymentPinLabel,deploymentRead,deploymentClear,deploymentState,deploymentValues,deploymentCompare);
 $('nativeMemoryState').closest('details').after(deploymentPanel);
 let deploymentEpoch=0,previousDeployment=null;
 function clearDeploymentView(){
  deploymentEpoch++;previousDeployment=null;deploymentFile.value='';deploymentPin.value='';deploymentRead.disabled=false;deploymentState.textContent='UNAVAILABLE — no independently pinned deployment observation inspected.';deploymentValues.textContent='';deploymentCompare.textContent='';
 }
 deploymentClear.onclick=clearDeploymentView;
 deploymentRead.onclick=async()=>{
  const attempt=++deploymentEpoch,file=deploymentFile.files?.[0],pin=deploymentPin.value.trim();
  deploymentRead.disabled=true;deploymentState.textContent='Inspecting supplied snapshot.';deploymentValues.textContent='';deploymentCompare.textContent='';
  try{
   if(!file||file.size<1||file.size>MAX_DEPLOYMENT_OBSERVATION_BYTES)throw Error('Select a bounded deployment observation JSON file');
   const view=await inspectVirtualDeploymentObservation(await file.text(),pin);
   if(attempt!==deploymentEpoch)return;
   const r=view.record;
   deploymentState.textContent=view.interpretation+' · '+r.phase+' · sequence '+r.sequence+' · observed runtime digest UNAVAILABLE · acceptance NOT RUN.';
   deploymentValues.textContent=JSON.stringify({...r,record_sha256:view.recordSha256},null,2);
   if(previousDeployment){
    try{deploymentCompare.textContent=JSON.stringify(compareVirtualDeploymentObservations(previousDeployment,view),null,2);}
    catch(e){deploymentCompare.textContent='Comparison UNAVAILABLE — '+e.message;}
   }
   previousDeployment=view;
  }catch(e){if(attempt===deploymentEpoch){deploymentState.textContent='UNAVAILABLE — '+e.message;previousDeployment=null;}}
  finally{if(attempt===deploymentEpoch)deploymentRead.disabled=false;}
 };
 clearDeploymentView();
 const domainPanel=document.createElement('details'),domainTitle=document.createElement('summary'),domainHint=document.createElement('p'),domainFile=document.createElement('input'),domainPin=document.createElement('input'),domainRead=document.createElement('button'),domainClear=document.createElement('button'),domainState=document.createElement('p'),domainRows=document.createElement('tbody');
 domainTitle.textContent='Offline host network and energy evidence';domainHint.textContent='Import ZARC host-domain-observations/1 with an independent record SHA-256. Whole-interface and whole-power-domain counters only; no ECU or process attribution.';
 domainFile.type='file';domainFile.accept='.json,application/json';domainPin.type='text';domainPin.maxLength=64;domainPin.autocomplete='off';domainPin.spellcheck=false;
 const domainFileLabel=document.createElement('label'),domainPinLabel=document.createElement('label');domainFileLabel.textContent='Host domain evidence ';domainFileLabel.append(domainFile);domainPinLabel.textContent=t('expectedRecordDigest') + ' ';domainPinLabel.append(domainPin);
 domainRead.type=domainClear.type='button';domainRead.textContent='Inspect host domains';domainClear.textContent='Clear host domain evidence';domainState.setAttribute('role','status');
 const domainTable=document.createElement('table'),domainHead=document.createElement('thead'),domainHeader=document.createElement('tr');
 domainTable.setAttribute('aria-label','Host domain observations');
 for(const name of ['Domain','Selection','Scope','Status','Metric','Value or reason']){const th=document.createElement('th');th.scope='col';th.textContent=name;domainHeader.append(th);}
 domainHead.append(domainHeader);domainTable.append(domainHead,domainRows);
 domainPanel.append(domainTitle,domainHint,domainFileLabel,domainPinLabel,domainRead,domainClear,domainState,domainTable);deploymentPanel.after(domainPanel);
 let domainEpoch=0;
 function clearDomainView(){
  domainEpoch++;domainFile.value='';domainPin.value='';domainRead.disabled=false;domainRows.replaceChildren();domainState.textContent='UNAVAILABLE — no independently pinned host domain evidence inspected.';
 }
 domainClear.onclick=clearDomainView;
 domainRead.onclick=async()=>{
  const attempt=++domainEpoch,file=domainFile.files?.[0],pin=domainPin.value.trim();
  domainRead.disabled=true;domainRows.replaceChildren();domainState.textContent='Inspecting supplied host domain evidence.';
  try{
   if(!file||file.size<1||file.size>MAX_HOST_DOMAIN_OBSERVATION_BYTES)throw Error('Select a bounded host domain observation JSON file');
   const view=await inspectHostDomainObservations(await file.text(),pin);
   if(attempt!==domainEpoch)return;
   for(const row of view.rows){
    for(const [metric,value] of row.values?Object.entries(row.values):[['UNAVAILABLE',row.reason]]){
     const tr=document.createElement('tr');
     for(const cell of [row.kind,row.selection??'UNAVAILABLE',row.scope,row.status,metric,value]){const td=document.createElement('td');td.textContent=String(cell);tr.append(td);}
     domainRows.append(tr);
    }
   }
   const r=view.record;domainState.textContent=view.interpretation+' · workload '+r.workload_id+' '+r.workload_result+' · declared source '+r.declared_source_commit+' · configuration '+r.declared_configuration_sha256+' · record '+view.recordSha256+' · acceptance NOT RUN.';
  }catch(e){if(attempt===domainEpoch){domainRows.replaceChildren();domainState.textContent='UNAVAILABLE — '+e.message;}}
  finally{if(attempt===domainEpoch)domainRead.disabled=false;}
 };
 clearDomainView();
 const timingPanel=document.createElement('details'),timingTitle=document.createElement('summary'),timingHint=document.createElement('p'),timingFile=document.createElement('input'),timingPin=document.createElement('input'),timingRead=document.createElement('button'),timingClear=document.createElement('button'),timingState=document.createElement('p'),timingSummary=document.createElement('pre'),timingRows=document.createElement('tbody');
 timingTitle.textContent='Offline host workload timing and deadline evidence';timingHint.textContent='Inspect ZARC portable host-resource-evidence/1 JSON using an independent record SHA-256. These candidate host deadlines do not establish ECU deadlines or physical timing.';
 timingFile.type='file';timingFile.accept='.json,application/json';timingPin.type='text';timingPin.maxLength=64;timingPin.autocomplete='off';timingPin.spellcheck=false;
 const timingFileLabel=document.createElement('label'),timingPinLabel=document.createElement('label');timingFileLabel.textContent='Host timing evidence ';timingFileLabel.append(timingFile);timingPinLabel.textContent=t('expectedRecordDigest') + ' ';timingPinLabel.append(timingPin);
 timingRead.type=timingClear.type='button';timingRead.textContent='Inspect host timing';timingClear.textContent='Clear host timing evidence';timingState.setAttribute('role','status');
 const timingTable=document.createElement('table'),timingHead=document.createElement('thead'),timingHeader=document.createElement('tr');
 timingTable.setAttribute('aria-label','Host workload timing samples');
 for(const name of ['Sample','Release (ns)','Completion (ns)','Elapsed (ns)','Candidate deadline','Outcome','Error','Elapsed relative to deadline']){const th=document.createElement('th');th.scope='col';th.textContent=name;timingHeader.append(th);}
 timingHead.append(timingHeader);timingTable.append(timingHead,timingRows);
 const timingPrev=document.createElement('button'),timingNext=document.createElement('button'),timingPageState=document.createElement('span'),timingMisses=document.createElement('input'),timingMissesLabel=document.createElement('label');
 timingPrev.type=timingNext.type='button';timingPrev.textContent='Previous 100';timingNext.textContent='Next 100';timingMisses.type='checkbox';timingMissesLabel.append(timingMisses,document.createTextNode(' Deadline misses only'));timingPageState.setAttribute('role','status');
 timingPanel.append(timingTitle,timingHint,timingFileLabel,timingPinLabel,timingRead,timingClear,timingState,timingSummary,timingMissesLabel,timingPrev,timingNext,timingPageState,timingTable);domainPanel.after(timingPanel);
 let timingEpoch=0,timingView=null,timingPage=0;
 function renderTimingPage(){
  timingRows.replaceChildren();timingMisses.disabled=!timingView;
  if(!timingView){timingPrev.disabled=timingNext.disabled=true;timingPageState.textContent='No samples.';return;}
  const p=hostWorkloadPage(timingView,timingPage,{missesOnly:timingMisses.checked});
  timingPrev.disabled=p.page===0;timingNext.disabled=p.page+1>=p.pages;timingPageState.textContent='Page '+(p.page+1)+' / '+p.pages+' · '+p.total+' selected samples';
  const deadline=timingView.record.candidate_deadline_ns;
  for(const s of p.rows){
   const tr=document.createElement('tr');
   for(const value of [s.index,s.release_ns,s.completion_ns,s.elapsed_ns,s.deadline_missed?'MISSED':'WITHIN CANDIDATE',s.outcome,s.error_type??'—']){const td=document.createElement('td');td.textContent=String(value);tr.append(td);}
   const td=document.createElement('td'),m=document.createElement('meter');m.min=0;m.max=1;m.value=Math.min(1,s.elapsed_ns/deadline);m.setAttribute('aria-label','Elapsed relative to host candidate deadline; capped at 100 percent');td.append(m,document.createTextNode(' '+(100*s.elapsed_ns/deadline).toFixed(1)+'%'));tr.append(td);timingRows.append(tr);
  }
 }
 timingPrev.onclick=()=>{timingPage--;renderTimingPage();};timingNext.onclick=()=>{timingPage++;renderTimingPage();};timingMisses.onchange=()=>{timingPage=0;renderTimingPage();};
 function clearTimingView(){
  timingEpoch++;timingView=null;timingPage=0;timingMisses.checked=false;timingFile.value='';timingPin.value='';timingRead.disabled=false;timingSummary.textContent='';timingState.textContent='UNAVAILABLE — no independently pinned host timing evidence inspected.';renderTimingPage();
 }
 timingClear.onclick=clearTimingView;
 timingRead.onclick=async()=>{
  const attempt=++timingEpoch,file=timingFile.files?.[0],pin=timingPin.value.trim();
  timingRead.disabled=true;timingView=null;timingPage=0;timingSummary.textContent='';renderTimingPage();timingState.textContent='Inspecting supplied host timing evidence.';
  try{
   if(!file||file.size<1||file.size>MAX_HOST_TIMING_EVIDENCE_BYTES)throw Error('Select a bounded portable host timing JSON file');
   const view=await inspectHostWorkloadEvidence(await file.text(),pin);
   if(attempt!==timingEpoch)return;
   timingView=view;const r=view.record;timingState.textContent=view.interpretation+' · '+r.workload_id+' · '+r.host_result+' · acceptance NOT RUN.';
   timingSummary.textContent=JSON.stringify({record_sha256:view.recordSha256,declared_source_commit:r.declared_source_commit,declared_configuration_sha256:r.declared_configuration_sha256,candidate_deadline_ns:r.candidate_deadline_ns,requested_samples:r.requested_samples,recorded_samples:r.recorded_samples,completed_samples:r.completed_samples,failed_samples:r.failed_samples,unexecuted_samples:r.unexecuted_samples,deadline_misses:r.deadline_misses,wall_elapsed_ns:r.wall_elapsed_ns,process_cpu_ns:r.process_cpu_ns,peak_traced_python_bytes:r.peak_traced_python_bytes,process_lifetime_peak_rss_bytes:r.process_lifetime_peak_rss_bytes??'UNAVAILABLE',process_storage_delta_bytes:r.process_storage_delta_bytes??'UNAVAILABLE',nearest_rank_elapsed_percentiles_including_failed_samples:view.summary,unavailable:r.unavailable},null,2);renderTimingPage();
  }catch(e){if(attempt===timingEpoch){timingView=null;timingSummary.textContent='';renderTimingPage();timingState.textContent='UNAVAILABLE — '+e.message;}}
  finally{if(attempt===timingEpoch)timingRead.disabled=false;}
 };
 clearTimingView();
 const diagPanel=document.createElement('details'),diagTitle=document.createElement('summary'),diagHint=document.createElement('p'),diagFile=document.createElement('input'),diagPin=document.createElement('input'),diagRead=document.createElement('button'),diagClear=document.createElement('button'),diagState=document.createElement('p'),diagSelect=document.createElement('select'),diagGroupState=document.createElement('p'),diagRows=document.createElement('tbody');
 diagTitle.textContent='Offline diagnostic metadata and clock correlation';diagHint.textContent='Inspect ZARC diagnostic-collection-evidence/1 using an independent record SHA-256. No raw application log content, live association or authenticated calibration.';
 diagFile.type='file';diagFile.accept='.json,application/json';diagPin.type='text';diagPin.maxLength=64;diagPin.autocomplete='off';diagPin.spellcheck=false;
 const diagFileLabel=document.createElement('label'),diagPinLabel=document.createElement('label'),diagSelectLabel=document.createElement('label');
 diagFileLabel.textContent='Diagnostic evidence ';diagFileLabel.append(diagFile);diagPinLabel.textContent=t('expectedRecordDigest') + ' ';diagPinLabel.append(diagPin);diagSelectLabel.textContent='Correlation group ';diagSelectLabel.append(diagSelect);
 diagRead.type=diagClear.type='button';diagRead.textContent='Inspect diagnostic evidence';diagClear.textContent='Clear diagnostic evidence';diagState.setAttribute('role','status');diagGroupState.setAttribute('role','status');
 const diagTable=document.createElement('table'),diagHead=document.createElement('thead'),diagHeader=document.createElement('tr');diagTable.setAttribute('aria-label','Diagnostic source observations and conditional reference intervals');
 for(const name of ['Source','Epoch','Local time (ms)','Quality','Declared clock state','Reported loss','Reference domain / epoch','Reference interval (ms)','Build SHA-256','Configuration SHA-256','Capture SHA-256']){const th=document.createElement('th');th.scope='col';th.textContent=name;diagHeader.append(th);}
 diagHead.append(diagHeader);diagTable.append(diagHead,diagRows);const diagTableWrap=document.createElement('div');diagTableWrap.className='table-wrap';diagTableWrap.tabIndex=0;diagTableWrap.setAttribute('role','region');diagTableWrap.setAttribute('aria-label','Diagnostic correlation table');diagTableWrap.append(diagTable);
 diagPanel.append(diagTitle,diagHint,diagFileLabel,diagPinLabel,diagRead,diagClear,diagState,diagSelectLabel,diagGroupState,diagTableWrap);timingPanel.after(diagPanel);
 let diagEpoch=0,diagView=null;
 function renderDiagnosticGroup(){
  diagRows.replaceChildren();diagSelect.disabled=!diagView;
  const g=diagView?.groups[Number(diagSelect.value)];
  if(!g){diagGroupState.textContent='UNAVAILABLE — no correlation group.';return;}
  diagGroupState.textContent='Reference consistency: '+g.referenceConsistency+' · complete declared order: '+(g.orderVerified?'CONDITIONAL ON SUPPLIED EVIDENCE':'NOT ESTABLISHED')+' · precedence: '+(g.precedence.length?g.precedence.map(p=>p.join(' before ')).join('; '):'UNAVAILABLE')+' · calibration NOT VERIFIED.';
  for(const x of g.rows){
   const row=x.record,tr=document.createElement('tr');
   for(const v of [x.source,row?.epoch??'UNAVAILABLE',row?.monotonic_timestamp_ms??'UNAVAILABLE',row?.quality??'MISSING',row?.clock_synchronization??'UNAVAILABLE',x.loss??'UNKNOWN',x.reference?x.reference.domain+' / '+x.reference.epoch:'UNAVAILABLE',x.interval?x.interval.join(' … '):'UNAVAILABLE',row?.build_sha256??'UNAVAILABLE',row?.configuration_sha256??'UNAVAILABLE',x.captureSha256??'UNAVAILABLE']){
    const td=document.createElement('td');td.textContent=String(v);tr.append(td);}
   diagRows.append(tr);
  }
 }
 function clearDiagnosticEvidence(){diagEpoch++;diagView=null;diagFile.value='';diagPin.value='';diagRead.disabled=false;diagSelect.replaceChildren();diagState.textContent='UNAVAILABLE — no independently pinned diagnostic evidence inspected.';renderDiagnosticGroup();}
 diagClear.onclick=clearDiagnosticEvidence;diagSelect.onchange=renderDiagnosticGroup;
 diagRead.onclick=async()=>{
  const attempt=++diagEpoch,file=diagFile.files?.[0],pin=diagPin.value.trim();
  diagRead.disabled=true;diagView=null;diagSelect.replaceChildren();renderDiagnosticGroup();diagState.textContent='Inspecting supplied metadata.';
  try{
   if(!file||file.size<1||file.size>MAX_DIAGNOSTIC_CLOCK_EVIDENCE_BYTES)throw Error('Select a bounded diagnostic evidence JSON file');
   const view=await inspectDiagnosticClockEvidence(await file.text(),pin);
   if(attempt!==diagEpoch)return;
   diagView=view;diagSelect.replaceChildren(...view.groups.map((g,i)=>new Option(g.id,String(i))));diagState.textContent=view.interpretation+' · '+view.groups.length+' correlation groups · record '+view.recordSha256+' · acceptance NOT RUN.';renderDiagnosticGroup();
  }catch(e){if(attempt===diagEpoch){diagView=null;diagState.textContent='UNAVAILABLE — '+e.message;renderDiagnosticGroup();}}
  finally{if(attempt===diagEpoch)diagRead.disabled=false;}
 };
 clearDiagnosticEvidence();
 const processorPanel=document.createElement('details'),processorTitle=document.createElement('summary'),processorHint=document.createElement('p'),processorFile=document.createElement('input'),processorPin=document.createElement('input'),processorRead=document.createElement('button'),processorClear=document.createElement('button'),processorState=document.createElement('p'),processorSummary=document.createElement('pre');
 processorTitle.textContent='Offline host core, thread and thermal evidence';processorHint.textContent='Inspect ZARC host-processor-observations/1 with an independent record SHA-256. Host counters only, not physical ECU utilization or calibrated temperature.';
 processorFile.type='file';processorFile.accept='.json,application/json';processorPin.type='text';processorPin.maxLength=64;processorPin.autocomplete='off';processorPin.spellcheck=false;
 const processorFileLabel=document.createElement('label'),processorPinLabel=document.createElement('label');processorFileLabel.textContent='Host processor evidence ';processorFileLabel.append(processorFile);processorPinLabel.textContent=t('expectedRecordDigest') + ' ';processorPinLabel.append(processorPin);
 processorRead.type=processorClear.type='button';processorRead.textContent='Inspect host processors';processorClear.textContent='Clear processor evidence';processorState.setAttribute('role','status');
 function processorTable(label,headers){
  const table=document.createElement('table'),head=document.createElement('thead'),header=document.createElement('tr'),rows=document.createElement('tbody'),wrap=document.createElement('div');
  table.setAttribute('aria-label',label);
  for(const name of headers){const th=document.createElement('th');th.scope='col';th.textContent=name;header.append(th);}
  head.append(header);table.append(head,rows);wrap.className='table-wrap';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',label);wrap.append(table);return {wrap,rows};
 }
 const coreTable=processorTable('Selected host core accounting',['Host core','Status','Active ticks','Total ticks','Active fraction','Reason']);
 const thermalTable=processorTable('Selected host thermal point samples',['Zone','Status','Sensor type','Before (millidegrees C)','After (millidegrees C)','Reason']);
 processorPanel.append(processorTitle,processorHint,processorFileLabel,processorPinLabel,processorRead,processorClear,processorState,processorSummary,coreTable.wrap,thermalTable.wrap);diagPanel.after(processorPanel);
 let processorEpoch=0;
 function clearProcessorEvidence(){processorEpoch++;processorFile.value='';processorPin.value='';processorRead.disabled=false;processorSummary.textContent='';coreTable.rows.replaceChildren();thermalTable.rows.replaceChildren();processorState.textContent='UNAVAILABLE — no independently pinned processor evidence inspected.';}
 processorClear.onclick=clearProcessorEvidence;
 processorRead.onclick=async()=>{
  const attempt=++processorEpoch,file=processorFile.files?.[0],pin=processorPin.value.trim();
  processorRead.disabled=true;processorSummary.textContent='';coreTable.rows.replaceChildren();thermalTable.rows.replaceChildren();processorState.textContent='Inspecting supplied host processor evidence.';
  const cell=(tr,v)=>{const td=document.createElement('td');td.textContent=String(v??'UNAVAILABLE');tr.append(td);return td;};
  try{
   if(!file||file.size<1||file.size>MAX_HOST_PROCESSOR_EVIDENCE_BYTES)throw Error('Select a bounded host processor evidence JSON file');
   const v=await inspectHostProcessorEvidence(await file.text(),pin);if(attempt!==processorEpoch)return;
   for(const c of v.cores){
    const tr=document.createElement('tr');for(const x of [c.core,c.status,c.activeTicks,c.totalTicks])cell(tr,x);
    const td=cell(tr,c.activeFraction===null?'UNAVAILABLE':'');
    if(c.activeFraction!==null){const meter=document.createElement('meter');meter.min=0;meter.max=1;meter.value=c.activeFraction;meter.setAttribute('aria-label','Whole host core active accounting fraction');td.append(meter,document.createTextNode(' '+(100*c.activeFraction).toFixed(2)+'%'));}
    cell(tr,c.reason??'—');coreTable.rows.append(tr);
   }
   for(const x of v.thermals){const tr=document.createElement('tr');for(const value of [x.zone,x.status,x.type,x.beforeMilliC,x.afterMilliC,x.reason??'—'])cell(tr,value);thermalTable.rows.append(tr);}
   const r=v.record;processorState.textContent=v.interpretation+' · '+r.workload_id+' · '+r.workload_result+' · acceptance NOT RUN.';
   processorSummary.textContent=JSON.stringify({record_sha256:v.recordSha256,declared_source_commit:r.declared_source_commit,declared_configuration_sha256:r.declared_configuration_sha256,clock:r.clock,before_window_ns:r.before_window_ns,workload_window_ns:r.workload_window_ns,after_window_ns:r.after_window_ns,...v.summary,calibration:r.calibration,counter_continuity:r.counter_continuity,target_attribution:r.target_attribution},null,2);
  }catch(e){if(attempt===processorEpoch){processorSummary.textContent='';coreTable.rows.replaceChildren();thermalTable.rows.replaceChildren();processorState.textContent='UNAVAILABLE — '+e.message;}}
  finally{if(attempt===processorEpoch)processorRead.disabled=false;}
 };
 clearProcessorEvidence();
 const genesisCapture=mountGenesisNativeCapture(processorPanel,download);
 function clearMemoryView(){
  memoryEpoch++;$('nativeMemoryFile').value='';$('nativeMemoryPin').value='';$('nativeMemoryRows').replaceChildren();
  $('nativeMemoryState').textContent='UNAVAILABLE — '+t('offlineMemoryEvidence')+' · '+t('memorySummaryJson')+' + SHA-256 — '+t('inspectMemorySummary')+'.';$('nativeMemoryOpen').disabled=false;
 }
 $('nativeMemoryClear').onclick=clearMemoryView;
 $('nativeMemoryOpen').onclick=async()=>{
  const attempt=++memoryEpoch,file=$('nativeMemoryFile').files?.[0],pin=$('nativeMemoryPin').value.trim();
  $('nativeMemoryRows').replaceChildren();$('nativeMemoryOpen').disabled=true;$('nativeMemoryState').textContent='Inspecting supplied evidence; no live memory claim.';
  try{
   if(!file||file.size<1||file.size>MAX_RUNTIME_MEMORY_BYTES)throw Error('Select a bounded ZARC memory summary JSON file');
   const view=await inspectRuntimeMemorySummary(await file.text(),pin);
   if(attempt!==memoryEpoch)return;
   const r=view.record,root=$('nativeMemoryRows');
   for(const row of r.rows){
    const tr=document.createElement('tr');
    for(const value of [row.region_id,row.kind,row.allocated_bytes,row.observed_peak_bytes??'UNAVAILABLE',row.sample_count,
     row.first_sample_ms===null?'UNAVAILABLE':row.first_sample_ms+'–'+row.last_sample_ms+' ms',row.sampling_window_complete?'Reported complete':'Incomplete',row.result]){
     const td=document.createElement('td');td.textContent=String(value);tr.append(td);
    }
    const td=document.createElement('td');
    if(row.observed_peak_bytes===null)td.textContent='UNAVAILABLE';
    else{
     const ratio=row.observed_peak_bytes/row.allocated_bytes,meter=document.createElement('meter');
     meter.min=0;meter.max=1;meter.value=Math.min(1,ratio);meter.setAttribute('aria-label',row.region_id+' sampled peak relative to allocated bytes');
     td.append(meter,document.createTextNode(' '+(ratio*100).toFixed(1)+'%'));
    }
    tr.append(td);root.append(tr);
   }
   $('nativeMemoryState').textContent=view.interpretation+' · '+r.result+' · clock '+r.clock_id+' · source '+r.source_commit+' · image SHA-256 '+r.image_sha256+' · allocation SHA-256 '+r.allocation_sha256+' · record SHA-256 '+view.recordSha256+' · acceptance NOT RUN';
  }catch(e){if(attempt===memoryEpoch)$('nativeMemoryState').textContent='UNAVAILABLE — '+e.message;}
  finally{if(attempt===memoryEpoch)$('nativeMemoryOpen').disabled=false;}
 };
 function renderReportPlot(position){
  const root=$('nativeObservationPlot');root.replaceChildren();
  const series=reportSeries.find(s=>s.key===$('nativeObservationSeries').value);
  if(!series){$('nativeObservationPlotStatus').textContent='UNAVAILABLE — no numeric or boolean observation series.';return;}
  const plot=runtimeSeriesPlot(series,position);
  $('nativeObservationPlotStatus').textContent=series.component+' / '+series.field+' · '+plot.xLabel+' · '+plot.points.length+' retained points · range '+(plot.min===null?'UNAVAILABLE':plot.min+' to '+plot.max)+' · discrete observations only; no interpolation.';
  if(!plot.points.length)return;
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 320 120');svg.setAttribute('width','100%');svg.setAttribute('height','180');svg.setAttribute('role','img');svg.setAttribute('aria-label',$('nativeObservationPlotStatus').textContent);
  for(const p of plot.points){
   const dot=document.createElementNS(ns,'circle'),title=document.createElementNS(ns,'title');
   dot.setAttribute('cx',String(p.x));dot.setAttribute('cy',String(p.y));dot.setAttribute('r','4');dot.setAttribute('fill','currentColor');
   title.textContent='Ordinal '+p.ordinal+' · '+(p.timeMs===null?'Source time UNAVAILABLE':p.timeMs+' ms')+' · '+p.value;
   dot.append(title);svg.append(dot);
  }
  root.append(svg);
 }
 const comparePanel=document.createElement('details'),compareTitle=document.createElement('summary'),compareHint=document.createElement('p'),compareSet=document.createElement('button'),compareClear=document.createElement('button'),compareExport=document.createElement('button'),compareChanges=document.createElement('input'),compareChangesLabel=document.createElement('label'),compareState=document.createElement('p'),compareRows=document.createElement('tbody');
 compareTitle.textContent='Retained runtime session comparison';compareHint.textContent='Select a completed report as baseline, then run the same provider again. Comparison pairs report ordinals and component/observation/clock labels, not synchronized time. Baseline clears on profile, project or connection changes.';
 compareSet.type=compareClear.type=compareExport.type='button';compareSet.textContent='Use current report as baseline';compareClear.textContent=t('clearBaseline');compareExport.textContent=t('exportComparison');compareChanges.type='checkbox';compareChanges.checked=true;compareChangesLabel.append(compareChanges,document.createTextNode(' Show changed or missing values only'));compareState.setAttribute('role','status');
 const compareTable=document.createElement('table'),compareHead=document.createElement('thead'),compareHeader=document.createElement('tr');compareTable.setAttribute('aria-label','Retained runtime session comparison');
 for(const name of ['Ordinal','Component','Observation','Clock label','Baseline source time','Current source time','Status','Baseline values','Current values','Changed fields']){const th=document.createElement('th');th.scope='col';th.textContent=name;compareHeader.append(th);}
 compareHead.append(compareHeader);compareTable.append(compareHead,compareRows);
 comparePanel.append(compareTitle,compareHint,compareSet,compareClear,compareExport,compareChangesLabel,compareState,compareTable);$('nativeObservationRows').closest('details').after(comparePanel);
 let comparisonBaseline=null,comparisonResult=null;
 function renderComparison(){
  compareRows.replaceChildren();compareSet.disabled=!reportView?.rows.length;compareClear.disabled=!comparisonBaseline;compareExport.disabled=!comparisonResult;compareChanges.disabled=!comparisonResult;
  if(!comparisonBaseline){compareState.textContent='UNAVAILABLE — select a completed report as baseline.';return;}
  if(!comparisonResult){compareState.textContent='Baseline '+comparisonBaseline.identity.sessionId+' retained. Run the same provider again to compare.';return;}
  const rows=comparisonResult.rows.filter(r=>!compareChanges.checked||r.status!=='SAME_VALUES');
  compareState.textContent=comparisonResult.interpretation+' · '+rows.length+'/'+comparisonResult.rows.length+' rows · baseline '+comparisonResult.baseline.identity.sessionId+' · current '+comparisonResult.current.identity.sessionId+' · '+JSON.stringify(comparisonResult.counts);
  for(const r of rows){
   const tr=document.createElement('tr');
   for(const v of [r.ordinal,r.component,r.kind,r.clock??'UNAVAILABLE',r.beforeTimeMs===null?'UNAVAILABLE':r.beforeTimeMs+' ms',r.afterTimeMs===null?'UNAVAILABLE':r.afterTimeMs+' ms',r.status,r.beforeValues===null?'UNAVAILABLE':JSON.stringify(r.beforeValues),r.afterValues===null?'UNAVAILABLE':JSON.stringify(r.afterValues),r.changedFields.join(', ')]){
    const td=document.createElement('td');td.textContent=String(v);tr.append(td);}
   compareRows.append(tr);
  }
 }
 function updateComparison(){
  comparisonResult=null;
  if(comparisonBaseline&&reportView&&comparisonBaseline.identity.sessionId!==reportView.identity.sessionId){
   try{comparisonResult=compareRuntimeReportViews(comparisonBaseline,reportView);}
   catch(e){renderComparison();compareState.textContent='Comparison UNAVAILABLE — '+e.message;return;}
  }
  renderComparison();
 }
 function clearComparison(){comparisonBaseline=null;comparisonResult=null;compareChanges.checked=true;renderComparison();}
 compareSet.onclick=()=>{if(reportView?.rows.length){comparisonBaseline=createRuntimeReportView(reportView.identity,reportView.report,reportView.providerVersion);updateComparison();}};
 compareClear.onclick=clearComparison;compareChanges.onchange=renderComparison;compareExport.onclick=()=>{if(comparisonResult)download('zarc-runtime-session-comparison.json',JSON.stringify(comparisonResult,null,2));};
 function renderReportRows(){
  const root=$('nativeObservationRows');root.replaceChildren();
  $('nativeObservationExport').disabled=!reportView;
  $('nativeObservationComponent').disabled=!reportView?.rows.length;
  $('nativeObservationQuery').disabled=!reportView?.rows.length;
  $('nativeObservationReplay').disabled=!reportView?.rows.length;
  $('nativeObservationSeries').disabled=!reportSeries.length;
  const position=Number($('nativeObservationReplay').value);
  renderReportPlot(position);
  if(!reportView){$('nativeObservationState').textContent='UNAVAILABLE — no admitted completed observation report.';$('nativeObservationPosition').textContent='0 / 0';return;}
  const replay=runtimeReportReplay(reportView,position);
  $('nativeObservationPosition').textContent=position+' / '+replay.length+' report frames (historical)';
  const rows=filterRuntimeReportRows(replay,{component:$('nativeObservationComponent').value,query:$('nativeObservationQuery').value});
  $('nativeObservationState').textContent=reportView.interpretation+' · '+rows.length+' / '+reportView.rows.length+' rows · '+(reportView.omissionReason??'')+' · clock mapping UNAVAILABLE';
  for(const row of rows){
   const tr=document.createElement('tr');
   for(const v of [row.ordinal,row.component,row.kind,row.clock??'UNAVAILABLE',row.timeMs===null?'UNAVAILABLE':row.timeMs+' ms',row.quality,JSON.stringify(row.values)]){
    const td=document.createElement('td');td.textContent=String(v);tr.append(td);
   }
   root.append(tr);
  }
 }
 function setReportView(view=null){
  reportView=view;$('nativeObservationComponent').replaceChildren(new Option('All components',''),...[...new Set(view?.rows.map(r=>r.component)??[])].sort().map(v=>new Option(v,v)));
  $('nativeObservationQuery').value='';
  reportSeries=view?runtimeReportSeries(view):[];
  $('nativeObservationSeries').replaceChildren(...reportSeries.map(s=>new Option(s.component+' / '+s.field+' · '+(s.clock??'ordinal only'),s.key)));
  const length=view?.report.frames?.length??0;$('nativeObservationReplay').max=String(length);$('nativeObservationReplay').value=String(length);
  renderReportRows();updateComparison();
 }
 $('nativeObservationComponent').onchange=renderReportRows;
 $('nativeObservationQuery').oninput=renderReportRows;
 $('nativeObservationReplay').oninput=renderReportRows;
 $('nativeObservationSeries').onchange=renderReportRows;
 $('nativeObservationExport').onclick=()=>{if(reportView)download('zarc-runtime-session-report.json',JSON.stringify(reportView,null,2));};
 function renderResourceEvidence(report=null){$('nativeResourceSummary').textContent=runtimeResourceEvidence(profile,report);}
 let twinRenderer=null,twinFrames=[],twinEpoch=0,twinOpening=false,twinProvisional=false,twinRequested=0;
 const rolePanel=document.createElement('section');rolePanel.setAttribute('aria-label','Native role and signal hierarchy');$('nativeTwinValues').after(rolePanel);let roleSelection='';
 function renderRoleHierarchy(timeMs){const focused=rolePanel.contains(document.activeElement)?document.activeElement?.dataset.nativeRole:null;rolePanel.replaceChildren();const admitted=measurements.find(m=>m.run==='p01');if(twinProvisional||!admitted){rolePanel.textContent='Role-level hierarchy unavailable until a completed admitted P01 measurement is present.';return;}const v=nativeRoleObservation(admitted.record,timeMs);const header=document.createElement('p');header.textContent='P01 host scope / native ECU role / signal · '+v.classification;rolePanel.append(header);for(const role of v.roles){const b=document.createElement('button');b.type='button';b.textContent=role.id;b.dataset.nativeRole=role.id;b.setAttribute('aria-pressed',String(role.id===roleSelection));b.onclick=()=>{roleSelection=role.id;renderTwin();};rolePanel.append(b);}const selected=v.roles.find(x=>x.id===roleSelection);const detail=document.createElement('pre');detail.textContent=JSON.stringify({role:selected,identity:v.identity,provenance:v.provenance,clockDomain:v.clockDomain,timeMs:v.timeMs},null,2);rolePanel.append(detail);if(focused)[...rolePanel.querySelectorAll('button[data-native-role]')].find(b=>b.dataset.nativeRole===focused)?.focus({preventScroll:true});}
 const P01_GRANT_ROLES=Object.freeze(['front','rear','body','power','hpc']);let twinModel=null,twinStructure='';
 /* Twin structure is the loaded project architecture admitted through the same inspection the
    Architecture page uses: ECU set, anchor positions, declared links and hosted services come from
    the project. Retained host frames only carry application-grant values. There is no fallback
    topology: without an admissible architecture the 3D view stays closed and says so. */
 function refreshTwinStructure(){
  let report=null,note='';
  try{
   const snapshot=nativeArchitecture?.();
   if(!snapshot)note='3D structure UNAVAILABLE — no project architecture is loaded, so the twin stays closed instead of showing a stand-in topology.';
   else{report=inspectArchitecture(snapshot);note='3D structure from loaded project '+snapshot.name+' · '+snapshot.architecture+' · '+report.ecus.length+' ECUs, '+report.links.length+' declared links, '+report.services.length+' services.';}
  }catch(e){report=null;note='3D structure UNAVAILABLE — the loaded project architecture is not admissible: '+e.message;}
  twinModel=report;twinStructure=note;return report;
 }
 function twinAnchor(){return twinModel?.ecus.some(e=>e.id===roleSelection)?roleSelection:twinModel?.ecus[0]?.id??null;}
 // The admitted renderer keys grant indication on the five P01 protocol roles, so the binary
 // indication applies only when the loaded architecture declares exactly those ECUs. Any other
 // topology keeps the frame values and reports the indication as unavailable.
 function indicateTwinGrants(frame){
  if(!twinRenderer||!twinModel)return false;
  if(twinModel.ecus.length!==P01_GRANT_ROLES.length||!P01_GRANT_ROLES.every(id=>twinModel.ecus.some(e=>e.id===id)))return false;
  twinRenderer.indicateNativeGrant({front:frame.front_output,rear:frame.rear_output,body:frame.body_demand,power:frame.power_demand,hpc:Number(frame.hpc_bits!==0)});return true;
 }
 function closeTwinRenderer(){twinEpoch++;twinOpening=false;twinRenderer?.dispose();twinRenderer=null;$('nativeTwinCanvas').hidden=true;$('nativeTwinStats').textContent='No renderer measurements.';$('nativeTwinClose').disabled=true;$('nativeTwinOpen').disabled=!twinFrames.length||!twinModel;}
 function clearTwin(){twinFrames=[];twinProvisional=false;twinRequested=0;rolePanel.replaceChildren();roleSelection='';closeTwinRenderer();$('nativeTwinPanel').hidden=true;$('nativeTwinFrame').disabled=true;$('nativeTwinValues').replaceChildren();$('nativeTwinState').textContent='No admitted native observations.';}
 function renderTwin(){const f=twinFrames[Number($('nativeTwinFrame').value)-1];if(!f)return;const root=$('nativeTwinValues');root.replaceChildren();for(const [label,value] of [['Grant',f.sequence+' / '+twinRequested],['Application logical time',f.logical_ms+' ms'],['Front ADC / output',f.front_adc+' / '+f.front_output],['Rear ADC / output',f.rear_adc+' / '+f.rear_output],['Body demand',f.body_demand],['Power demand',f.power_demand],['HPC output mask',f.hpc_bits]]){const box=document.createElement('div'),a=document.createElement('small'),b=document.createElement('strong');box.className='metric';a.textContent=label;b.textContent=String(value);box.append(a,b);root.append(box);}refreshTwinStructure();const structure=document.createElement('p');structure.className='hint';structure.textContent=twinStructure;root.append(structure);if(!twinModel){closeTwinRenderer();renderRoleHierarchy(f.logical_ms);return;}twinRenderer?.sync(twinModel,twinAnchor());if(twinRenderer&&!indicateTwinGrants(f)){const gap=document.createElement('p');gap.className='hint';gap.textContent='Application-grant indication UNAVAILABLE — the loaded architecture does not declare the five P01 roles '+P01_GRANT_ROLES.join(', ')+'; the retained frame values above are unchanged.';root.append(gap);}renderRoleHierarchy(f.logical_ms);}
 function showTwin(frames,{provisional=false,requested=frames?.length??0}={}){const binary=v=>v===0||v===1,integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;try{if(!Array.isArray(frames)||frames.length<1||frames.length>32||!integer(requested,frames.length,32)||!frames.every((f,i)=>f.sequence===i+1&&f.logical_ms===(i+1)*1000&&integer(f.front_adc,0,65535)&&integer(f.rear_adc,0,65535)&&[f.front_output,f.rear_output,f.body_demand,f.power_demand].every(binary)&&f.hpc_bits===(f.front_output|(f.rear_output<<1))))throw Error('Native twin observations do not match the admitted indication fields.');const follow=!twinFrames.length||($('nativeTwinFollow').checked&&Number($('nativeTwinFrame').value)===twinFrames.length);twinFrames=frames.map(f=>({...f}));twinProvisional=provisional;twinRequested=requested;$('nativeTwinPanel').hidden=false;$('nativeTwinFrame').max=String(frames.length);$('nativeTwinFrame').disabled=false;if(follow||Number($('nativeTwinFrame').value)>frames.length)$('nativeTwinFrame').value=String(frames.length);$('nativeTwinState').textContent=(provisional?'Provisional native capture':'Completed admitted native batch')+' · '+frames.length+' / '+requested+' application grants · acceptance NOT RUN';$('nativeTwinOpen').disabled=Boolean(twinRenderer)||twinOpening||!refreshTwinStructure();renderTwin();}catch(e){clearTwin();notify(e.message);}}
 $('nativeTwinFollow').onchange=()=>{if($('nativeTwinFollow').checked&&twinFrames.length){$('nativeTwinFrame').value=String(twinFrames.length);renderTwin();}};$('nativeTwinFrame').oninput=()=>{try{renderTwin();}catch(e){notify(e.message);}};
 $('nativeTwinOpen').onclick=async()=>{if(!twinFrames.length||twinRenderer||twinOpening||!refreshTwinStructure())return;const attempt=++twinEpoch;twinOpening=true;$('nativeTwinOpen').disabled=true;$('nativeTwinCanvas').hidden=false;let candidate=null;try{candidate=await makeRenderer($('nativeTwinCanvas'),id=>{roleSelection=id;renderTwin();},()=>{if(attempt===twinEpoch&&twinRenderer)$('nativeTwinStats').textContent=JSON.stringify(twinRenderer.stats(),null,2);},{authoredGeometry:true});if(attempt!==twinEpoch){candidate.dispose();return;}candidate.setFlows(false);candidate.sync(twinModel,twinAnchor());candidate.motion(null);candidate.setView('xray');twinRenderer=candidate;$('nativeTwinStats').textContent=JSON.stringify(candidate.stats(),null,2);$('nativeTwinClose').disabled=false;renderTwin();}catch(e){candidate?.dispose();if(attempt===twinEpoch){twinRenderer=null;$('nativeTwinCanvas').hidden=true;$('nativeTwinOpen').disabled=false;notify('Native 3D unavailable; retained values remain: '+e.message);}}finally{if(attempt===twinEpoch)twinOpening=false;}};
 $('nativeTwinClose').onclick=closeTwinRenderer;
 function clearMeasurements({preserveComparison=false}={}){if(!preserveComparison)clearComparison();clearProcessorEvidence();clearDiagnosticEvidence();clearTimingView();clearDomainView();clearDeploymentView();hideLivePlot(undefined,true);clearMeasurementHierarchy();clearMemoryView();setReportView();renderResourceEvidence();clearTwin();$('nativeDiagnostics').textContent='';measurements=[];measuredOperation=null;$('nativeMeasurement').replaceChildren();}
 function controls(){const c=runtimeControls(descriptor,profile,snapshot,Boolean(active),busy||polling);
  genesisCapture.describeHost(profile,descriptor,c);
  $('nativeConnect').disabled=Boolean(active)||busy||polling;$('nativeToken').disabled=$('nativeConnect').disabled;$('nativeDisconnect').disabled=!client.session||busy||polling;
  $('nativeProfile').disabled=!client.session||Boolean(active)||busy||polling;
  $('nativeRun').disabled=!c.run.enabled;$('nativeRun').title=c.run.reason??'';
  $('nativeStop').disabled=!c.stop.enabled;$('nativeStop').title=c.stop.reason??'';
  $('nativeRetry').disabled=!active||busy||polling;$('nativeExport').disabled=!lastReport;
  $('nativeStimulus').disabled=!c.run.enabled||!descriptor?.capabilities.includes('batch-stimulus');const blocked=!client.session||Boolean(active)||busy||polling;$('nativeRecoverList').disabled=blocked;$('nativeRecovery').disabled=blocked||!recoveries.length;$('nativeReattach').disabled=blocked||!recoveries.length;$('nativeP01Select').disabled=blocked||!client.session?.projectSwitch;$('nativeMeasurement').disabled=!measurements.length;$('nativeMeasurementOpen').disabled=!measurements.length;}
 async function select(){const attempt=++epoch;profile=client.session?.profiles.find(x=>x.id===$('nativeProfile').value)??null;descriptor=null;snapshot=null;lastReport=null;clearMeasurements();$('nativeReport').textContent='No result.';$('nativeCapability').textContent='Provider capabilities UNAVAILABLE';controls();if(!profile)return;
  try{const {provider}=await client.invoke(IPC.PROVIDER_CAPABILITIES,{providerId:profile.id});if(attempt!==epoch)return;if(provider.id!==profile.id)throw Error(t('providerMismatch'));const description=describeRuntimeCapabilities(profile,provider);descriptor=provider;$('nativeCapability').textContent=description;}
  catch(e){if(attempt===epoch)status(e.message);}finally{controls();}}
 $('nativeConnect').onclick=async()=>{if(active||busy||polling)return;busy=true;descriptor=null;profile=null;lastReport=null;snapshot=null;recoveries=[];$('nativeRecovery').replaceChildren();$('nativeCapability').textContent='Provider capabilities UNAVAILABLE';$('nativeReport').textContent='No result.';clearMeasurements();controls();document.dispatchEvent(new Event('zarc-native-capture-clear'));document.dispatchEvent(new Event('zarc-native-live-clear'));const token=$('nativeToken').value;$('nativeToken').value='';
  try{const s=await client.connect(token);$('nativeIdentity').textContent='Host project '+s.scope.projectId+' · generation '+s.scope.sessionGeneration;$('nativeProfile').replaceChildren(...s.profiles.map(p=>new Option(p.id+' · '+p.mode,p.id)));await select();status('Authorized local host connected.');}
  catch(e){client.disconnect();$('nativeProfile').replaceChildren();$('nativeIdentity').textContent=t('notConnected');status(e.message);}finally{busy=false;controls();}};
 $('nativeDisconnect').onclick=async()=>{
  if(!client.session||busy||polling)return;
  if(active&&!confirm('Disconnect this view without cancelling execution? Reconnect and use Find retained operations to recover it. Local observations will be cleared.'))return;
  busy=true;controls();const op=active;let cleanupFailed=false;
  if(timer!==null){clearTimeout(timer);timer=null;}
  try{if(op?.subscription)await client.invoke(IPC.UNSUBSCRIBE_OPERATION,{subscription:op.subscription});}
  catch{cleanupFailed=true;}
  finally{
   epoch++;document.dispatchEvent(new Event('zarc-native-capture-clear'));document.dispatchEvent(new Event('zarc-native-live-clear'));client.disconnect();active=null;profile=null;descriptor=null;snapshot=null;lastReport=null;recoveries=[];
   clearMeasurements();$('nativeRecovery').replaceChildren();$('nativeProfile').replaceChildren();
   $('nativeToken').value='';$('nativeIdentity').textContent=t('notConnected');$('nativeCapability').textContent='Provider capabilities UNAVAILABLE';
   $('nativeReport').textContent='No result in this view.';
   status('Disconnected locally. No cancellation requested. '+(cleanupFailed?'Host subscription removal unconfirmed. ':'')+(op?'Reconnect and recover the retained operation.':''));
   busy=false;controls();
  }
 };
 $('nativeProfile').onchange=()=>{if(!active&&!busy)select();};
 async function poll(){if(!active||polling)return;polling=true;controls();const op=active;
  try{if(!op.subscription)op.subscription=(await client.invoke(IPC.SUBSCRIBE_OPERATION,{operationId:op.id})).subscription;
   const value=await client.observe(op.subscription,op.id,op.profileId);if(active!==op)return;snapshot=value;
   $('nativeDiagnostics').textContent=value.operation.diagnostics.map(d=>d.code+': '+d.message).join(' · ');if(value.live){
    document.dispatchEvent(new CustomEvent('zarc-native-live',{detail:{live:value.live,operationId:value.operation.id}}));
    const {workspaceId,projectId,sessionGeneration,id}=value.operation;
    try{updateLivePlot({version:1,workspaceId,projectId,sessionGeneration,sessionId:id,providerId:descriptor.id,mode:profile.mode},value.live);}
    catch(e){hideLivePlot('UNAVAILABLE — invalid provisional observation: '+e.message);}
    showTwin(value.live.frames,{provisional:true,requested:value.live.requestedGrants});
   }else{document.dispatchEvent(new Event('zarc-native-live-clear'));if(livePrefix)hideLivePlot(value.report?'Completed report available in retained inspector.':'UNAVAILABLE — no provisional capture in latest response.',Boolean(value.report)||value.operation.status!=='running'||value.cancelRequested);}
   if(!value.live&&twinProvisional&&!value.report){if(value.operation.status!=='running'||value.cancelRequested)clearTwin();else $('nativeTwinState').textContent='Last provisional frame only · fresh observation unavailable · acceptance NOT RUN';}
   status(value.operation.status+' · '+(value.cleanupPending?'cleanup/execution pending':'settled')+(value.progress?' · '+value.progress.observedGrants+'/'+value.progress.requestedGrants+' provisional grants':''));
   if(value.report){document.dispatchEvent(new Event('zarc-native-live-clear'));if(value.report.profile==='p01-native')document.dispatchEvent(new CustomEvent('zarc-native-capture',{detail:{report:value.report,operationId:value.operation.id}}));try{renderResourceEvidence(value.report);}catch(e){renderResourceEvidence();notify('Resource evidence projection unavailable: '+e.message);}lastReport=value.report;$('nativeReport').textContent=JSON.stringify(value.report,null,2);if(measuredOperation!==value.operation.id){measuredOperation=value.operation.id;try{const {workspaceId,projectId,sessionGeneration,id}=value.operation;const identity={version:1,workspaceId,projectId,sessionGeneration,sessionId:id,providerId:descriptor.id,mode:profile.mode};try{setReportView(createRuntimeReportView(identity,value.report,descriptor.version));}catch(e){setReportView();notify('Structured native report unavailable: '+e.message);}measurements=runtimeMeasurementViews(identity,value.report,descriptor.version);$('nativeMeasurement').replaceChildren(...measurements.map((m,i)=>new Option(m.run,String(i))));chooseMeasurementRun();if(value.report.profile==='p01-native'&&measurements.some(m=>m.run==='p01'))showTwin(value.report.frames);else clearTwin();}catch(e){clearMeasurementHierarchy();clearTwin();notify('Native measurement unavailable: '+e.message+'; raw summary retained.');}}}
   if(value.cleanupPending||['queued','running'].includes(value.operation.status))timer=setTimeout(()=>{timer=null;poll();},300);
   else{try{await client.invoke(IPC.UNSUBSCRIBE_OPERATION,{subscription:op.subscription});}catch(e){notify('Terminal result retained; subscription cleanup failed: '+e.message);}active=null;}
  }catch(e){document.dispatchEvent(new Event('zarc-native-live-clear'));if(livePrefix)hideLivePlot('UNAVAILABLE — observation interrupted; retry required.');if(twinProvisional)$('nativeTwinState').textContent='Observation interrupted · last provisional frame only · acceptance NOT RUN';status('Observation interrupted: '+e.message+' · retry; no synthetic fallback.');}finally{polling=false;controls();}}
 $('nativeRun').onclick=async()=>{if(!runtimeControls(descriptor,profile,snapshot,Boolean(active),busy||polling).run.enabled)return;document.dispatchEvent(new Event('zarc-native-capture-clear'));document.dispatchEvent(new Event('zarc-native-live-clear'));busy=true;lastReport=null;snapshot=null;clearMeasurements({preserveComparison:true});controls();$('nativeReport').textContent='Awaiting actual provider result.';
  try{const input={providerId:profile.id};if(descriptor.capabilities.includes('batch-stimulus'))input.value=Number($('nativeStimulus').value);const {operation}=await client.invoke(IPC.START_OPERATION,{kind:'runtime.run',input});active={id:operation.id,profileId:profile.id,subscription:null};snapshot={operation,cleanupPending:true,cancelRequested:false,report:null};status('Host admitted operation '+operation.id);}
  catch(e){status(e.message);$('nativeReport').textContent='No result.';}finally{busy=false;controls();if(active)poll();}};
 $('nativeStop').onclick=async()=>{if(!active||!runtimeControls(descriptor,profile,snapshot,true,busy||polling).stop.enabled)return;busy=true;controls();try{const {operation,outcome}=await client.invoke(IPC.CANCEL_OPERATION,{operationId:active.id});snapshot={...snapshot,operation,cancelRequested:outcome.reason==='cancellation-requested'||snapshot.cancelRequested};status(outcome.reason);}catch(e){status(e.message);}finally{busy=false;controls();if(timer===null)poll();}};
 $('nativeRetry').onclick=()=>{if(timer!==null){clearTimeout(timer);timer=null;}poll();};
 $('nativeExport').onclick=()=>{if(lastReport)download('zarc-native-observation.json',JSON.stringify(lastReport,null,2));};
 $('nativeRecoverList').onclick=async()=>{if(!client.session||active||busy||polling)return;busy=true;controls();try{recoveries=await client.recoverable();$('nativeRecovery').replaceChildren(...recoveries.map(r=>new Option(r.operationId+' · '+r.status,r.operationId)));status(recoveries.length+' retained operations in current host session.');}catch(e){recoveries=[];status(e.message);}finally{busy=false;controls();}};
 $('nativeReattach').onclick=async()=>{if(!client.session||active||busy||polling||!recoveries.some(r=>r.operationId===$('nativeRecovery').value))return;if(!confirm(t('confirmReattach')))return;busy=true;controls();try{const v=await client.recoverOperation($('nativeRecovery').value);$('nativeProfile').value=v.profileId;await select();if(!descriptor||profile?.id!==v.profileId)throw Error('Recovered provider is not admitted');active={id:v.operationId,profileId:v.profileId,subscription:v.subscription};status('Reattached to retained host operation.');}catch(e){status(e.message);}finally{busy=false;controls();if(active)poll();}};
 $('nativeP01Export').onclick=()=>{try{const p=createP01NativeProject({name:$('nativeP01Name').value,sourceRevision:$('nativeP01Revision').value.trim(),scenario:parseP01DemandSchedule($('nativeP01Demands').value)});download('zarc-p01-native-project.json',JSON.stringify(p,null,2));status('Exported P01 candidate; upstream admission and execution NOT RUN.');}catch(e){status(e.message);}};
 $('nativeP01Select').onclick=async()=>{if(!client.session?.projectSwitch||active||busy||polling)return;busy=true;controls();try{const s=await client.switchProject({name:$('nativeP01Name').value,sourceRevision:$('nativeP01Revision').value.trim(),demands:$('nativeP01Demands').value});$('nativeIdentity').textContent='Host project '+s.scope.projectId+' · generation '+s.scope.sessionGeneration;$('nativeProfile').replaceChildren(...s.profiles.map(p=>new Option(p.id+' · '+p.mode,p.id)));recoveries=[];$('nativeRecovery').replaceChildren();await select();status('Native project selected; no operation started.');}catch(e){status(e.message+' · reconnect if selection interrupted.');}finally{busy=false;controls();}};
 $('nativeMeasurementOpen').onclick=()=>{const m=measurements[Number($('nativeMeasurement').value)];if(m)openMeasurement(m.record);};
 clearMemoryView();setReportView();renderResourceEvidence();controls();return {refreshLocale(){liveHold.textContent=t('a11yFreezeNative');if(!client.session)$('nativeIdentity').textContent=t('notConnected');},close(){genesisCapture.close();clearProcessorEvidence();processorPanel.remove();clearDiagnosticEvidence();diagPanel.remove();clearComparison();comparePanel.remove();clearTimingView();timingPanel.remove();clearDomainView();domainPanel.remove();clearDeploymentView();deploymentPanel.remove();hideLivePlot(undefined,true);livePanel.remove();clearMeasurementHierarchy();clearMemoryView();epoch++;active=null;clearTwin();if(timer!==null){clearTimeout(timer);timer=null;}client.disconnect();}};
}