// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Clean-sheet application composition. Existing engineering services are reused directly. */
import {Project,ecu,availability} from '../lab/domain.mjs';
import {createProject,createGenesisProject,parseProject,serializeProject,MAX_PROJECT_BYTES,createProjectWorkspace,createWorkspaceRecovery,MAX_WORKSPACE_BYTES,exportArchitectureSnapshot,parseArchitectureSnapshot,stageArchitectureRestore,resolveArchitectureRestore,MAX_ARCHITECTURE_SNAPSHOT_BYTES,describeUnsavedSessionState,workspaceScopeStatement} from '../lab/project.mjs';
import {createVehicleGeometry,encodeReferenceGlb} from '../lab/vehicle-geometry.mjs';
import {assetLimits} from '../lab/gltf.mjs';
import {processLocalAsset} from '../lab/asset-worker-client.mjs';
import {createReferenceSimulation,REFERENCE_DESCRIPTOR} from '../lab/simulation-reference.mjs';
import {inspectArchitecture,editConnection,buildVariantMatrix,compareArchitectureTradeoffs,compareArchitecture,componentDependencyView,filterDeclaredLinks,referenceArchitectureReview} from '../lab/architecture-model.mjs';
import {createReferenceMeasurement,importMeasurementJSON,importMeasurementCSV,exportMeasurementJSON,exportMeasurementCSV,signalSeries,signalKey,playback,importP01Campaign,MAX_P01_CAMPAIGN_BYTES,importVendorMeasurement,exportTriggerWindowJSON} from '../lab/measurement.mjs';
import {findSource,bindCompilerDiagnostics,previewReplacement,sourceLanguage,sourceSymbols,sourceCompletions,formatSourceWhitespace} from '../core/source-workbench.mjs';
import {createMeasurementCursor,validateCalibration,editCalibration,calibrationTable,measurementCadence,measurementSpectrum,deriveMeasurement,compareCalibration,deriveMeasurementExpression} from '../lab/measurement-analysis.mjs';
import {measurementStatistics,compareRuns} from '../lab/measurement.mjs';
import {renderMeasurementViews} from '../lab/instruments.mjs';
import {parseDatasetText,buildReviewModel} from '../diagnostics/view.mjs';
import {createDiagnosticSession} from '../diagnostics/session.mjs';
import {createVirtualDiagnosticEnvironment} from '../diagnostics/injection.mjs';
import {buildTrace,filterRows,exportCsv} from '../requirements/trace-model.mjs';
import {mountNativeRuntime} from './runtime.mjs';
import {mountSceneEditor} from './scene-editor.mjs';
import {mountProjectServices} from './project-services.mjs';
import {mountDraft} from './requirements.mjs';
import {decorateIcons} from './icons.mjs';
import {mountDevelopment} from './development.mjs';
import {mountEngineering} from './engineering.mjs';
import {mountTwin} from './digital-twin.mjs';
import {mountMeasurementTools} from './measurement-tools.mjs';
import {mountAssistant} from './assistant-workspace.mjs';
import {admitMetadataChange} from '../core/assistant-context.mjs';
import {rankSearch,declaredResources,anchorSeparation,boundedPlot,validateViewpoint,expandScenario,validateLayout,overlayRows,accessibleSamplePage,accessibleCamera,createPlotAxis,projectPlotSegments,createRetainedSeriesCache,createPresentationLatch,appendMediaCue,mediaCompanionText,validateScenarioAssertions,evaluateScenarioAssertions,inspectScenarioInput,hasScratch,describeEcuImpact,componentMatches,describeAllocation,sameDock,comparisonSummaryFor,lineSpans} from './analysis.mjs';
import {admitScenarioRun,compareScenarioRuns,buildScenarioRegressionPackage,verifyScenarioRegressionPackage,MAX_REGRESSION_PACKAGE_BYTES} from './scenario-regression.mjs';

import {createI18n,bindLocale,languages} from './i18n.mjs';
import {mountVirtualWindow} from './virtual-window.mjs';
import {workspacePreset} from './workspace-presets.mjs';
import {mountW2UxCompletion,readUnitPreferences,convertDistance,DISTANCE_UNITS} from './w2-ux-completion.mjs';
import {mountCockpit} from './w3-ux-cockpit.mjs';
import {classifyEmptyState,buildEmptyState,createBusyIndicator,createBusyMonitor,DEFAULT_ANNOUNCE_AFTER_MS} from './w4-loading-states.mjs';
import {perspectiveLayout as w3uxPerspectiveLayout} from '../lab/w3-ux-perspectives.mjs';
import {replacementTypes,planEcuReplacement,DEMOS,FLAGSHIP,demoTarget,planDemoReplacement,runDemoReference,compareDemoRuns,demoReplacementEvidence,genesisTraceReferences} from './ecu-replacement.mjs';
import {planServiceAllocation} from './service-allocation.mjs';
import {createNestedDock,initialNestedDock} from './nested-docking.mjs';
import {createScratchRecovery,summarizeScratchCheckpoint,validateScratchCheckpoint} from './scratch-recovery.mjs';
import {importDraftJSON} from '../requirements/draft-model.mjs';
import {parse as parsePortableTwin} from '../lab/digital-twin.mjs';
import {createLayoutRecovery,readNamedLayouts,NAMED_LAYOUTS_KEY} from './layout-recovery.mjs';
let languageStorage;try{languageStorage=globalThis.localStorage;}catch{}
const i18n=createI18n({storage:languageStorage,preferredLanguages:navigator.languages??[navigator.language]});
const t=(key,params)=>i18n.t(key,params);
const displayLocale=()=>{const value=document.getElementById('numberLocale')?.value;return value==='system'?null:value==='interface'||!value?i18n.locale:value;};
const displayNumber=(value,options={})=>i18n.number(value,options,displayLocale());
const displayUnit=(value,unit,options={})=>i18n.unit(value,unit,options,displayLocale());
const $=id=>document.getElementById(id);
// Keep keyboard traversal inside the active modal; native dialog inertness alone can
// allow Tab to move to browser chrome at the boundary. Re-evaluate dynamic controls.
document.addEventListener('keydown',event=>{
 if(event.key!=='Tab'||event.defaultPrevented)return;
 const dialog=document.querySelector('dialog:modal');if(!dialog)return;
 const stops=[...dialog.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex],[contenteditable="true"]')].filter(el=>el.tabIndex>=0&&!el.matches(':disabled')&&!el.closest('[hidden],[inert]')&&el.getClientRects().length&&getComputedStyle(el).visibility==='visible');
 const first=stops[0],last=stops.at(-1),active=document.activeElement;
 if(!first){event.preventDefault();dialog.focus();return;}
 if(!dialog.contains(active)||(!event.shiftKey&&active===last)||(event.shiftKey&&active===first)){
  event.preventDefault();(event.shiftKey?last:first).focus();
 }
});
const pageLabel=id=>t(id);

const text=(tag,value,cls)=>{const n=document.createElement(tag);n.textContent=String(value??'');if(cls)n.className=cls;return n;};
const button=(label,action)=>{const b=text('button',label);b.type='button';b.onclick=()=>guard(action);return b;};
let cockpitBridge=null;
let corpusDocumentPromise=null;
const notify=(message,level='info')=>{const n=$('notice'),value=String(message);if(n.textContent!==value)n.textContent=value;pushToast(value,level);if(cockpitBridge)cockpitBridge.notify(value,level);};
/* S2-19 (PRD-092): #notice lives in the <footer> at the end of a 3,133px document (measured box y=3123
   against a 1,080px viewport at 1920x1080, inView:false), so a guard() failure — a malformed project
   import, a rejected save — was written ~2,000px below the fold and never seen. #notice stays the
   persistent log; every message is additionally mirrored into a fixed, in-viewport region. Errors use
   role="alert" (assertive) and stay until dismissed; other levels carry role="status" and expire. The
   region holds at most four toasts so a failing loop cannot fill the screen. */
const TOAST_TTL={info:6000,success:6000,warning:9000,error:0};
const MAX_TOASTS=4;
function pushToast(message,level){
 const region=$('actionFeedback');if(!region)return;
 const toast=document.createElement('div');
 toast.className='toast';toast.dataset.level=level;
 toast.setAttribute('role',level==='error'?'alert':'status');
 const text=document.createElement('span');text.className='toast-message';text.textContent=message;
 const dismiss=document.createElement('button');dismiss.type='button';dismiss.className='toast-dismiss';
 dismiss.textContent=t('notificationsDismiss');dismiss.setAttribute('aria-label',t('notificationsDismiss'));
 const remove=()=>{toast.remove();if(!region.children.length)region.hidden=true;};
 dismiss.onclick=remove;
 toast.append(text,dismiss);region.append(toast);region.hidden=false;
 while(region.children.length>MAX_TOASTS)region.firstElementChild?.remove();
 const ttl=Object.hasOwn(TOAST_TTL,level)?TOAST_TTL[level]:TOAST_TTL.info;
 if(ttl)setTimeout(()=>{if(toast.isConnected)remove();},ttl);
}
// D-20: every guarded action is an outstanding operation. The monitor counts them and the
// indicator only speaks once the oldest has been running past the announcement threshold, so
// the trivial handlers below cannot flash a status line on every click. No percentage and no
// completion claim is made anywhere: the shell knows how long it has waited and nothing else.
const busyMonitor=createBusyMonitor({announceAfterMs:DEFAULT_ANNOUNCE_AFTER_MS,now:()=>Date.now()});
let busyIndicator=null;
const guard=async fn=>{const release=busyMonitor.begin();try{await fn();}catch(e){notify(e?.message??String(e),'error');}finally{release();}};
function emptyStateCopy(){return{loading:t('emptyStateLoading'),'no-data':t('emptyStateNoData'),filtered:t('emptyStateFiltered'),failed:t('emptyStateFailed')};}
/* PRD-276/376: a next action must be one the application itself can take, and it must be localized.
   The label is read from the live control (data-i18n-bound nodes re-localize for free, the S2-043
   borrow pattern), falling back to the catalog key the control's own label span already uses — file
   inputs carry no textContent, their caption lives on a sibling span. No new catalog keys are added
   here; every phrase is a key the thirteen locales already ship. */
function actionLabel(id,key){const own=$(id)?String($(id).textContent??'').trim():'';if(own)return own;const phrase=t(key);return phrase==='['+key+']'?key:phrase;}
/* PRD-276/376: index.html ships the first-paint status literals; the shell may rewrite them once state is
   known. applyEmptyStateGuidance replaces a region's shipped shorthand with "what this region is — the
   control that fills it" ONLY while the node still holds that exact shorthand, so a live status from a
   real render is never clobbered and the guidance goes dormant if a later binding owns the node. Every
   sentence part is an existing catalog key or the live control label (the thirteen locales already ship
   them); the glue is punctuation, so the i18n-lint prose ratchet does not move. Triggers are matcher
   regexes, not copy. */
const emptyStateGuidance=[
 [/^\s*Not loaded\.\s*$/,'traceStatus',()=>t('quickTraceHelp')+' — '+t('loadTrace')+'. '],
 [/^\s*History not inspected\.\s*$/,'revisionHistoryStatus',()=>t('reviewHistory')+' — '+actionLabel('revisionHistoryCapture','revisionHistoryCapture')+'. '],
 [/^\s*Interface disconnected\.\s*$/,'w2MixedStatus',()=>actionLabel('w2MixedConnect','w2MixedConnect')+' · '+actionLabel('w2MixedTick','w2MixedTick')+'. '],
 [/^\s*No dataset loaded\.\s*$/,'diagnosticStatus',()=>t('helpDiagnostics')+' — '+t('importDataset')+'. '],
 [/^\s*No retained diagnostic reviews\.\s*$/,'diagnosticInventoryStatus',()=>t('helpDiagnostics')+' — '+t('importDataset')+'. '],
 [/^\s*No component trace reviewed\.\s*$/,'diagnosticTraceStatus',()=>actionLabel('diagnosticTraceRefresh','diagnosticTraceRefresh')+' — '+t('helpDiagnostics')+'. '],
 [/^\s*No comparison retained\.\s*$/,'diagnosticCompareStatus',()=>t('importComparison')+' — '+actionLabel('diagnosticCompare','diagnosticCompare')+'. '],
 [/^\s*No virtual session started\.\s*$/,'diagSessionStatus',()=>actionLabel('diagReadHealth','diagReadHealth')+' — '+t('helpDiagnostics')+'. ']
];
const guidanceText=id=>{const entry=emptyStateGuidance.find(x=>x[1]===id);return entry?String(entry[2]()??''):'';};
function applyEmptyStateGuidance(){for(const [re,id,build] of emptyStateGuidance){const node=$(id);if(!node)continue;if(!re.test(String(node.textContent??'')))continue;const next=String(build()??'').trim();if(next)node.textContent=next;}}
/* S2-019 (wave 8): the verdict-shaped statuses above are replaced because a first-paint shorthand is
   not a live verdict. These three are different: a real render writes the SAME words ("NOT RUN" after a
   cancelled run, "Build status not observed." from the build monitor), so rewriting the node could erase
   a live status. The shell therefore leaves the verdict untouched and inserts an adjacent hint paragraph
   naming the region's cause and the control that clears it. Idempotent — one hint per region — and the
   hint is removed as soon as the region no longer holds the shorthand, so a live status never keeps a
   stale hint. Both halves are an existing catalog key or the live control's own caption; the glue is
   punctuation, so no catalog key is added and no prose ratchet moves. */
const statusHints=[
 {region:'scenarioStatus',shorthand:/^\s*NOT RUN\s*$/,cause:()=>t('helpScenario'),action:()=>actionLabel('scenarioRun','executeScenario')},
 {region:'sweepStatus',shorthand:/^\s*NOT RUN\s*$/,cause:()=>t('referenceSweep'),action:()=>actionLabel('sweepRun','runSweep')},
 {region:'buildLifecycleStatus',shorthand:/^\s*Build status not observed\.\s*$/,cause:()=>t('servicesBuildUnavailable'),action:()=>actionLabel('buildRefresh','refreshStatus')}
];
/* The same treatment for the workspaces the wave-8 re-measure found still reading as a bare verdict at
   first paint (a11y-strict.mjs on the unmodified tip). Their cause is the region's own live caption — the
   localized summary/heading the shell already renders — so no new catalog key and no new prose: the
   sentence is "what this region is — the control that fills it", exactly the pattern the eight PRD-276
   triggers use. A hint is only inserted while the region holds the exact shorthand it was written for. */
const statusRegionHints=[
 ['recordingInfo',/^\s*No recording loaded\.\s*$/,'measurementOpen','importRecording'],
 ['measurementViewStatus',/^\s*No recording loaded\.\s*$/,'measurementOpen','importRecording'],
 ['measurementCatalogStatus',/^\s*No recording catalog loaded\.\s*$/,'measurementOpen','importRecording'],
 ['comparisonStatus',/^\s*No comparison loaded\.\s*$/,'measurementOpen','importRecording'],
 ['recordedSampleStatus',/^\s*No retained samples\.\s*$/,'measurementOpen','importRecording'],
 ['annotationStatus',/^\s*No recording loaded\.\s*$/,'measurementOpen','importRecording'],
 ['communicationStatus',/^\s*No recording reviewed\.\s*$/,'measurementOpen','importRecording'],
 ['draftStorageStatus',/^\s*No slot loaded\.\s*$/,'draftImport','importDraft'],
 ['safetyStatus',/^\s*No safety review loaded\.\s*$/,'safetyOpen','importReview'],
].map(([region,shorthand,control,key])=>({region,shorthand,cause:()=>regionCaption($(region)),action:()=>actionLabel(control,key)}));
for(const entry of statusRegionHints)statusHints.push(entry);
const hintSentence=parts=>parts.map(part=>String(part??'').trim().replace(/[.\s]+$/,'')).filter(Boolean).join(' — ')+'.';
/* The region's own caption, read live: every summary/heading here is a data-i18n-bound node, so this is
   the localized words the user sees, not new prose invented in the shell. */
function regionCaption(root){for(let n=root;n;n=n.parentElement){const caption=n.querySelector?.('summary,h2,h3,h4');const text=caption?String(caption.innerText??caption.textContent??'').trim():'';if(text)return text;if(n.matches?.('[data-page]'))break;}return '';}
function applyStatusGuidance(){for(const entry of statusHints){const region=$(entry.region);if(!region)continue;const holds=entry.shorthand.test(String(region.textContent??''));const existing=region.parentElement?.querySelector('[data-status-hint-for="'+entry.region+'"]');if(!holds){existing?.remove();continue;}if(existing)continue;const sentence=hintSentence([entry.cause(),entry.action()]);if(!sentence)continue;const hint=document.createElement('p');hint.className='hint';hint.dataset.statusHintFor=entry.region;hint.textContent=sentence;region.insertAdjacentElement('afterend',hint);}}
/* S2-019: an empty table has to say which control fills it. The map is keyed by the table host the
   render writes into, and each entry names the live control (or the precondition phrase) that produces
   those rows. The hint sentence always goes in; the button only while that control is actually enabled,
   because a dead control in an empty state is worse than none — the same reason buildEmptyState ignores
   an incomplete action. */
const tableGuidance={
 dbcRows:{control:'dbcOpen',key:'importDbc'},
 vendorPackages:{control:'vendorPackageOpen',key:'installDefinition'},
 communicationRows:{control:'measurementOpen',key:'importRecording'},
 communicationEvents:{control:'measurementOpen',key:'importRecording'},
 annotationRows:{control:'annotationImport',key:'importAnnotations',else:{control:'measurementOpen',key:'importRecording'}},
 draftRows:{control:'draftImport',key:'importDraft'},
 draftComments:{control:'addComment',key:'addLocalComment'},
 safetyRows:{control:'safetyOpen',key:'importReview'},
 selectedElectricalLinks:{phrase:'selectEcu'},
 selectedNetworkLinks:{phrase:'selectEcu'},
 softwareDependencyRows:{phrase:'selectEcu'},
};
function tableGuidanceFor(root){const entry=root?.id?tableGuidance[root.id]:null;if(!entry)return null;const chosen=entry.control&&$(entry.control)?entry:entry.else&&$(entry.else.control)?entry.else:null;if(!chosen)return entry.phrase?{phrase:entry.phrase}:null;const node=$(chosen.control);return {phrase:entry.phrase,control:chosen.control,key:chosen.key,enabled:!node.disabled};}
/* S2-019: enrich the block a table just rendered for an empty row set. table() itself is left byte
   identical to the shape tests/w4-loading-states.test.mjs pins, so the guidance is applied to the block
   after it is appended, and only while its message still holds the shipped "no records" copy — a filtered
   or failed verdict keeps its own words. The cause half is the region's own live caption, the action half
   is the live caption of the control that produces those rows; the button is added only when that control
   is enabled, so the empty state never offers a dead control. */
function guideTableEmpty(root){const block=root.querySelector(':scope > .empty-state[data-empty-state="no-data"]');if(!block||block.dataset.tableGuided)return;const message=block.querySelector('.empty-state-message');if(!message)return;if(message.textContent.trim()!==String(t('emptyStateNoData')).trim())return;const guide=tableGuidanceFor(root);if(!guide)return;block.dataset.tableGuided='1';const caption=guide.control?actionLabel(guide.control,guide.key):t(guide.phrase);const sentence=hintSentence([regionCaption(root),caption]);if(sentence){const line=document.createElement('p');line.className='hint';line.textContent=sentence;block.append(line);}if(guide.control&&guide.enabled){const control=document.createElement('button');control.type='button';control.className='empty-state-action';control.textContent=caption;control.onclick=()=>$(guide.control).click();block.append(control);}}
function emptyStateBlock(kind,action=null){
 const block=buildEmptyState({doc:document,kind,copy:emptyStateCopy(),action}).block;
 // buildEmptyState renders a control only for a retryable kind, and neither a filter miss nor an
 // untouched region is a retry, so a caller's recovery affordance would never appear. It is
 // appended here instead (PRD-276: an empty region must offer the action that fills it).
 if((kind==='filtered'||kind==='no-data')&&action&&typeof action.label==='string'&&action.label.length&&typeof action.run==='function'){
  const control=document.createElement('button');
  control.type='button';control.className='empty-state-action';control.textContent=action.label;
  control.onclick=()=>action.run();block.append(control);
 }
 return block;
}
// Scene editor (W1-SCENE): every edit routes through mutate(), so scene
// changes are transactional, undoable, workspace-persisted and digest-bound.
let sceneEditor=null;
sceneEditor=mountSceneEditor({getProject:()=>project,mutate,notify,getRenderer:()=>renderer,t});
const json=value=>JSON.stringify(value,null,2);
function download(name,data,type='application/json'){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
let tablePages=new WeakMap(),tableVirtualModes=new WeakSet(),tableVirtualViews=new WeakMap(),tableSortState=new WeakMap();
// S2-20 (PRD-270): table() is the generator behind the great majority of the Studio's data tables
// (ECU budgets, dependency edges, requirement records, signal catalogues). It labelled only the
// scroll wrapper, so the <table> itself had no accessible name, and every header cell was a bare
// <th>, so no column could be ordered from the keyboard. A column is offered sorting only when every
// cell in it is a primitive; a column holding Node values (buttons, checkboxes) has no defined order.
const columnSortable=(rows,index)=>rows.every(row=>!(row?.[index] instanceof Node)&&(row?.[index]===null||row?.[index]===undefined||typeof row[index]!=='object'));
// PRD-090 slice 1: sortCellValue/sortRows were moved to studio/analysis.mjs and put back. Tests
// next-studio.test.mjs:286-289 pin this comparator's text, including its inline i18n.locale read,
// inside studio/app.mjs, so relocating it would require rewriting an existing assertion. Left here.
const sortCellValue=value=>{
 if(value===null||value===undefined)return{key:'',text:''};
 if(typeof value==='number')return Number.isFinite(value)?{key:value,text:String(value)}:{key:Number.NEGATIVE_INFINITY,text:String(value)};
 return{key:'',text:String(value)};
};
function sortRows(rows,index,direction){
 const factor=direction==='descending'?-1:1;
 return rows.map((row,order)=>({row,order})).sort((a,b)=>{
  const x=sortCellValue(a.row[index]),y=sortCellValue(b.row[index]);
  if(typeof x.key==='number'&&typeof y.key==='number'&&x.key!==y.key)return (x.key<y.key?-1:1)*factor;
  const byText=String(x.text).localeCompare(String(y.text),i18n.locale,{numeric:true,sensitivity:'base'});
  return byText!==0?byText*factor:(a.order-b.order);
 }).map(entry=>entry.row);
}
function table(root,headers,rows,emptyContext){
 const previous=document.activeElement,restore=previous===root.firstElementChild&&previous?.classList.contains('table-wrap'),scroll=restore?[previous.scrollLeft,previous.scrollTop]:null,pagingFocus=root.contains(previous)?previous.matches('[data-table-previous]')?'[data-table-previous]':previous.matches('[data-table-next]')?'[data-table-next]':previous.matches('[data-table-sort]')?'[data-table-sort="'+previous.dataset.tableSort+'"]':null:null;
 const oldVirtual=tableVirtualViews.get(root),eligible=rows.length>200&&rows.every(row=>row.every(value=>!(value instanceof Node)));
 if(!eligible)tableVirtualModes.delete(root);
 if(eligible&&tableVirtualModes.has(root)){
  const initial=oldVirtual?.firstIndex??(tablePages.get(root)??0)*200,wasFocused=oldVirtual?.viewport===previous;
  const mode=button('Return to paginated table',()=>{tablePages.set(root,Math.floor(view.firstIndex/200));tableVirtualModes.delete(root);table(root,headers,rows);root.firstElementChild?.focus({preventScroll:true});});
  const view=mountVirtualWindow({count:rows.length,read:(start,length)=>rows.slice(start,start+length),renderRow:row=>{const n=text('div','','wp09-virtual-grid');n.style.gridTemplateColumns='repeat('+headers.length+',minmax(0,1fr))';for(const val of row){const cell=text('span',val??i18n.t('unavailable'));cell.title=cell.textContent;n.append(cell);}return n;},label:headers.join(', ')+' continuous preview',columns:headers,initialIndex:initial,translate:t});
  tableVirtualViews.set(root,view);root.replaceChildren(mode,view.root);view.refresh();if(wasFocused)view.viewport.focus({preventScroll:true});return;
 }
 tableVirtualViews.delete(root);
 const wrap=document.createElement('div');wrap.className='table-wrap';wrap.tabIndex=0;wrap.setAttribute('role','region');
 const tableLabel=(root.previousElementSibling?.matches('h2,h3')?root.previousElementSibling.textContent:headers.join(', '))+' table';
 wrap.setAttribute('aria-label',tableLabel);
 // S2-20 (PRD-270): the accessible name belongs on the table, not only on the scroll wrapper.
 // A previous sort is kept across re-renders of the same region, and dropped when the column stops
 // being sortable or the row set no longer has that column.
 const active=headers.length?tableSortState.get(root):null;
 const sortIndex=active&&active.index<headers.length&&columnSortable(rows,active.index)?active.index:null;
 const ordered=sortIndex===null?rows:sortRows(rows,sortIndex,active.direction);
 const window=accessibleSamplePage(ordered,tablePages.get(root)??0,200);tablePages.set(root,window.page);
 const grid=document.createElement('table'),head=grid.createTHead(),r=head.insertRow();
 // createCaption keeps the caption in the table's required first position; append() would follow thead.
 const captionNode=grid.createCaption();captionNode.className='table-caption';captionNode.textContent=tableLabel;
 for(const [index,h] of headers.entries()){
  const cell=text('th',h);cell.scope='col';
  if(!columnSortable(rows,index)){r.append(cell);continue;}
  // Real button inside the header cell, so the ordering is reachable by keyboard and announced
  // with its state; aria-sort reports the column's direction and 'none' for every other column.
  cell.replaceChildren();
  const control=document.createElement('button');control.type='button';control.className='table-sort';
  control.append(text('span',h,'table-sort-label'));
  const mark=text('span',sortIndex===index?(active.direction==='descending'?'↓':'↑'):'↕','table-sort-mark');mark.setAttribute('aria-hidden','true');
  control.append(mark);
  /* Each key is passed to t() as a literal, never as a computed expression: the repo's unused-key gate
   (tests/i18n.test.mjs) recognises only the literal form, so a nested ternary inside one call leaves
   sortColumn/sortAscending/sortDescending registered as dead catalog entries. */
  const help=sortIndex!==index?t('sortColumn',{column:h}):active.direction==='descending'?t('sortDescending'):t('sortAscending');
  control.title=help;control.setAttribute('aria-label',help);control.dataset.tableSort=String(index);
  control.onclick=()=>guard(()=>{
   const next=sortIndex===index?(active.direction==='descending'?'ascending':'descending'):'ascending';
   tableSortState.set(root,{index,direction:next});
   tablePages.set(root,0);
   table(root,headers,rows,emptyContext);
   root.querySelector('[data-table-sort="'+index+'"]')?.focus({preventScroll:true});
  });
  if(sortIndex===index)cell.setAttribute('aria-sort',active.direction);else cell.setAttribute('aria-sort','none');
  cell.append(control);r.append(cell);
 }
 const body=grid.createTBody();for(const row of window.rows){const tr=body.insertRow();for(const val of row){const cell=tr.insertCell();if(val instanceof Node)cell.append(val);else cell.textContent=String(val??i18n.t('unavailable'));}}
 wrap.append(grid);root.replaceChildren(wrap);
 if(window.count>200){
  const nav=text('div','','view-tools'),status=text('p','Rows '+(window.start+1)+'–'+window.end+' of '+window.count,'hint');status.setAttribute('role','status');
  const move=delta=>{tablePages.set(root,window.page+delta);table(root,headers,rows);const target=root.querySelector(delta<0?'[data-table-previous]':'[data-table-next]');(target?.disabled?root.firstElementChild:target)?.focus({preventScroll:true});};
  const before=button(t('a11yPreviousRows'),()=>move(-1)),after=button(t('a11yNextRows'),()=>move(1));before.lang=after.lang=i18n.locale;before.dataset.tablePrevious='';after.dataset.tableNext='';before.disabled=!window.hasPrevious;after.disabled=!window.hasNext;nav.append(before,after);root.append(status,nav);
  if(eligible)nav.append(button('Continuous scroll preview',()=>{tableVirtualModes.add(root);table(root,headers,rows);tableVirtualViews.get(root)?.viewport.focus({preventScroll:true});}));
 }
 if(restore){wrap.focus({preventScroll:true});wrap.scrollLeft=scroll[0];wrap.scrollTop=scroll[1];}else if(pagingFocus){const target=root.querySelector(pagingFocus);(target&&!target.disabled?target:wrap).focus({preventScroll:true});}
 // D-20: an empty result set used to append one bare hint paragraph below a header-only table
 // skeleton, and always said "no matching records" whether or not anything had been filtered.
 // The cause is now named: a caller that knows how many records existed before filtering may
 // pass {total} and get the filtered verdict; every other caller gets an honest no-data state.
 if(!rows.length){const kind=classifyEmptyState({visible:0,total:emptyContext?.total??null,phase:emptyContext?.phase??'ready'});root.append(emptyStateBlock(kind,emptyContext?.action??null));} guideTableEmpty(root);
}
function opts(id,rows){const s=$(id),old=s.value;const same=s.options.length===rows.length&&rows.every(([v,l],i)=>s.options[i].value===v&&s.options[i].text===l);if(!same){s.replaceChildren(...rows.map(([value,label])=>new Option(label,value)));if(rows.some(([v])=>v===old))s.value=old;}s.disabled=!rows.length;}
const pages=['vehicle','architecture','hardware','software','simulation','measurement','diagnostics','requirements','verification','project','assistant'];
let assistant=null;
let page='vehicle',openPages=['vehicle'],secondaryPage=null;let draggedTab=null;
let graphicsStartup=null,shellReady=false,appClosed=false,pendingAssembly=null,graphicsFailed=false;
// The render-status display state belongs here, with the rest of the graphics state, and not beside the
// functions that read it: the module's top-level init chain further down calls refreshLanguage(), which
// reaches paintRenderState(), before those definitions are ever evaluated. A binding declared after that
// chain is still in its temporal dead zone when the first page render reads it, which threw
// "Cannot access 'graphicsUnavailable' before initialization" at page load on 2026-12-25.
const RENDER_TIER_KEYS={'software-minimum':'qualitySoftware','standard-engineering':'qualityEngineering','ultra-photorealistic':'qualityUltra','offline-cinematic':'qualityCinematic'};
let rendererStatus=null,graphicsUnavailable=false;
const nestedDock=createNestedDock({deck:$('pageDeck'),label:pageLabel,translate:t,onChange:()=>{syncNestedDock();renderPages();}});
function syncNestedDock(){page=nestedDock.active;openPages=nestedDock.tabs();secondaryPage=null;if(requestedWorkspace)history.replaceState(null,'','#workspace='+page);}
const visiblePage=id=>nestedDock.enabled?nestedDock.visible(id):page===id||secondaryPage===id;
/* WP11-4 (mandate §6, S2-007 follow-up): an off-screen panel must not sit in the parse-time eager
   payload. index.html is pinned to hint exactly the static-import closure of the three entry scripts
   (tests/first-load-preload-hints.test.mjs:49), so a hint can only leave when the static edge leaves:
   the panel module is fetched by a literal dynamic import at mount time, on the pattern the shell
   already uses for the renderer at the `await import('../lab/renderer.mjs')` inside ensureGraphics().
   The specifier stays literal because that is what the trusted-host allowlist walk follows
   (tests/desktop-static-allowlist.test.mjs:33 matches import('literal')), so the surface keeps its
   served route and stays reachable. A queued mount fires the first time its page becomes visible —
   every visibility change goes through renderPages() — and an idle pass covers the surface before any
   user reaches it, so deferring the fetch never defers a wired control: functionality cannot regress
   into an unreachable panel. Both are memoised per host, so a mount runs exactly once. */
const lazyPanels=new Map();
let lazyPassScheduled=false;
function queueLazyPanel(page,hostId,load){lazyPanels.set(hostId,{page,load});scheduleLazyPass();}
function scheduleLazyPass(){
 if(lazyPassScheduled)return;
 lazyPassScheduled=true;
 const run=()=>{lazyPassScheduled=false;flushLazyPanels(true);};
 if(typeof requestIdleCallback==='function')requestIdleCallback(run,{timeout:4000});else setTimeout(run,4000);
}
function flushLazyPanels(all){
 for(const [hostId,panel] of [...lazyPanels]){
  if(!all&&!visiblePage(panel.page))continue;
  lazyPanels.delete(hostId);
  guard(panel.load);
 }
}
function mountPanelWhenSeen(page,hostId,load){queueLazyPanel(page,hostId,load);flushLazyPanels(false);}
$('nestedDockToggle').onclick=()=>guard(()=>{if(nestedDock.enabled){nestedDock.disable();secondaryPage=null;}else{nestedDock.enable(initialNestedDock({tabs:openPages,page,secondary:secondaryPage,direction:$('splitDirection').value,ratio:Number($('splitRatio').value)}),page);syncNestedDock();}renderPages();});
function renderTabs(){const root=$('workspaceTabs'),focused=root.contains(document.activeElement)?document.activeElement.id:null;root.replaceChildren(...openPages.map(id=>{const tab=button(pageLabel(id),()=>{navigate(id);$('tab-'+id)?.focus();});tab.id='tab-'+id;tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(page===id));tab.setAttribute('aria-controls','panel-'+id);tab.tabIndex=page===id?0:-1;tab.draggable=true;tab.addEventListener('dragstart',e=>{draggedTab=id;e.dataTransfer.setData('text/plain',id);e.dataTransfer.effectAllowed='move';});tab.addEventListener('dragend',()=>{draggedTab=null;});tab.addEventListener('dragover',e=>{if(draggedTab&&draggedTab!==id)e.preventDefault();});tab.addEventListener('drop',e=>{if(!draggedTab||!openPages.includes(draggedTab)||draggedTab===id)return;e.preventDefault();const moving=draggedTab;draggedTab=null;openPages=openPages.filter(x=>x!==moving);openPages.splice(openPages.indexOf(id),0,moving);renderTabs();});if(secondaryPage===id){tab.classList.add('secondary-tab');tab.setAttribute('aria-description','Also visible in split workspace');}tab.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const n=openPages.indexOf(id),next=e.key==='Home'?0:e.key==='End'?openPages.length-1:(n+(e.key==='ArrowRight'?1:-1)*(i18n.direction==='rtl'?-1:1)+openPages.length)%openPages.length;const nextId=openPages[next];navigate(nextId);$('tab-'+nextId)?.focus();});return tab;}));const n=openPages.indexOf(page);$('tabEarlier').disabled=n<=0;$('tabLater').disabled=n<0||n===openPages.length-1;$('tabClose').disabled=openPages.length<=1;$('tabClose').setAttribute('aria-label',t('closeTab',{name:pageLabel(page)}));if(focused)($(focused)??$('tab-'+page))?.focus({preventScroll:true});syncTabStripAffordances();}
function moveActiveTab(delta){const n=openPages.indexOf(page),target=n+delta;if(n<0||target<0||target>=openPages.length)return;[openPages[n],openPages[target]]=[openPages[target],openPages[n]];renderTabs();$('tab-'+page)?.focus();notify(t('a11yTabMoved',{position:i18n.number(target+1),count:i18n.number(openPages.length)}));}
$('tabEarlier').onclick=()=>moveActiveTab(-1);$('tabLater').onclick=()=>moveActiveTab(1);
$('tabClose').onclick=()=>{if(openPages.length<=1)return;const n=openPages.indexOf(page);openPages.splice(n,1);page=openPages[Math.min(n,openPages.length-1)];if(secondaryPage===page)secondaryPage=null;renderPages();$('tab-'+page)?.focus();notify(t('a11yTabClosed'));};
let requiresChipSeed=0;
// PRD-268 (S2-018): a fresh load shows a wall of disabled controls (measurement 39 of 50,
// verification 19 of 28) styled only by button:disabled{opacity:.55;cursor:not-allowed}, with no
// reason attached anywhere. Controls that declare data-requires now carry their precondition as
// title + aria-describedby, and one visible chip per control group names the prerequisite. The
// wording states what is missing; nothing here enables a control whose precondition is unsatisfied.
function explainDisabledControls(){
 const groups=new Map();
 for(const control of document.querySelectorAll('button[data-requires]')){
  const requirement=control.getAttribute('data-requires').trim();
  if(!requirement)continue;
  const group=control.closest('.view-tools')||control.parentElement;
  if(!group)continue;
  if(!groups.has(group))groups.set(group,{requirements:new Set(),controls:new Map()});
  const entry=groups.get(group);
  entry.requirements.add(requirement);
  entry.controls.set(control,requirement);
 }
 for(const [group,entry] of groups){
  const gated=[...entry.controls.keys()].filter(control=>control.disabled);
  const chip=group.querySelector(':scope > .requires-chip');
  if(!gated.length){
   chip?.remove();
   for(const control of entry.controls.keys()){control.removeAttribute('title');control.removeAttribute('aria-describedby');}
   continue;
  }
  if(chip)chip.textContent='Requires: '+[...entry.requirements].join(' · ');
  else{
   const created=text('small','Requires: '+[...entry.requirements].join(' · '));
   created.className='requires-chip';created.lang='en';created.id='requires-'+(requiresChipSeed+=1);
   group.prepend(created);
  }
  const chipId=(chip||group.querySelector(':scope > .requires-chip')).id;
  for(const [control,requirement] of entry.controls){
   if(!control.disabled){control.removeAttribute('title');control.removeAttribute('aria-describedby');continue;}
   control.title='Requires: '+requirement;
   const described=control.getAttribute('aria-describedby');
   if(!described)control.setAttribute('aria-describedby',chipId);
   else if(!described.split(' ').includes(chipId))control.setAttribute('aria-describedby',described+' '+chipId);
  }
 }
}
// PRD-275: the explorer rail holds the project-level component inventory, selected hierarchy and
// project overview, which are the same on every workspace, so one static "Vehicle explorer" label
// mis-named it on the other ten. The rail body is not re-scoped per workspace, so the label states
// its real scope instead of claiming a workspace it does not serve; the vehicle workspace keeps the
// vehicle-scoped name. Runs from renderPages because bindLocale rewrites every [data-i18n] node on
// a language change and this must be re-applied after it.
function syncExplorerIdentity(){const heading=$('explorerHeading');if(heading)heading.textContent=page==='vehicle'?t('vehicleExplorer'):t('componentExplorerShared');}
/* S2-33 (PRD-094): #workspaceTabs is a scroll container, so with every workspace open the tabs past
   the first sit outside its box with only a thin thumb as affordance. Expose real controls instead:
   two direction buttons that page the strip and a select that activates any open tab. All three stay
   hidden while nothing is clipped, so a short strip is unchanged. */
function syncTabStripAffordances(){
 const root=$('workspaceTabs');if(!root)return;
 const clipped=root.scrollWidth>root.clientWidth+1;
 root.dataset.clipped=String(clipped);
 for(const id of ['tabsScrollBack','tabsScrollForward','tabOverflow'])$(id).hidden=!clipped;
 if(!clipped)return;
 $('tabOverflow').replaceChildren(...openPages.map(id=>{const option=document.createElement('option');option.value=id;option.textContent=pageLabel(id);return option;}));
 $('tabOverflow').value=page;
 $('tabsScrollBack').disabled=root.scrollLeft<=1;
 $('tabsScrollForward').disabled=root.scrollLeft+root.clientWidth>=root.scrollWidth-1;
}
const scrollTabStrip=direction=>{const root=$('workspaceTabs');root.scrollBy({left:direction*Math.max(120,Math.round(root.clientWidth*0.8))});syncTabStripAffordances();};
$('tabsScrollBack').onclick=()=>scrollTabStrip(-1);
$('tabsScrollForward').onclick=()=>scrollTabStrip(1);
$('tabOverflow').onchange=event=>{const target=event.target.value;if(!openPages.includes(target))return;navigate(target);$('tab-'+target)?.focus({preventScroll:true});};
$('workspaceTabs').addEventListener('scroll',()=>syncTabStripAffordances(),{passive:true});
/* The rail's scroll region must end where the viewport ends. Its cap used a literal chrome allowance
   (PRD-361: `calc(100vh - 132px)`) while the topbar, toolbar, tab strip and breadcrumb measure ~249px
   at 1440x900, so 117px of rail sat below the fold until the page was scrolled. Derive the allowance
   from the live layout instead: `.shell` is never sticky, so its document offset is the rail's static
   top, and that sum is invariant under scrolling. */
const syncRailScrollRegion=()=>{const shell=document.querySelector('.shell');if(!shell||!$('nav'))return;document.documentElement.style.setProperty('--rail-chrome',Math.ceil(shell.getBoundingClientRect().top+globalThis.scrollY)+'px');};
window.addEventListener('resize',()=>{syncTabStripAffordances();syncRailScrollRegion();});
/* That derivation is only true for the layout it measured, and it used to run only at boot and on resize.
   The topbar and toolbar both receive text after the first render (#projectMeta, #breadcrumb, the
   notification badge), and a line that wraps afterwards leaves the cap short by exactly that line — measured
   2026-12-28 in pilot 52226495327, where two legs reported --rail-chrome 249px against a rail box beginning
   at y=271.25px, while the preceding run reported y=248.84375 in both. Two re-derivations close it:
   renderProject() calls the sync on the paint path that writes the top chrome, so the common case needs no
   animation frame, and watchRailChrome() catches a chrome writer outside that path. The observer alone is
   not provable here — ResizeObserver callbacks were measured not to be delivered at all under
   `chrome --headless --dump-dom` — so the paint-path call carries the claim locally and the pilot leg
   carries it hosted. The observed elements do not read --rail-chrome, so the write cannot feed the observer,
   and the typeof guard keeps the Node DOM stubs on the boot path they already take. */
const watchRailChrome=()=>{
 const shell=document.querySelector('.shell');
 if(!shell||typeof ResizeObserver!=='function'||!document.body)return;
 const above=[];for(const node of [...(document.body.children||[])]){if(node===shell)break;above.push(node);}
 if(!above.length)return;
 const observer=new ResizeObserver(()=>syncRailScrollRegion());
 for(const node of above){if(typeof node.getBoundingClientRect==='function')observer.observe(node);}
};
watchRailChrome();
/* S#875 (benchmark T2, STU-UX-005) — every view states its provenance class as TEXT. Until now the only
   on-screen disclosure was the single toolbar `.mode-label`, so a viewer scrolling into the measurement or
   verification workspace saw no class at all; docs/standalone-provenance.json is the authoring surface,
   index.html declares each view's class from it, and this renders that declaration beside the caption it
   describes (tests/standalone-provenance.test.mjs pins markup against ledger in both directions). Chips
   reuse the `.mode-label` badge surface that tests/design-tokens.test.mjs pins at >=12px, so a second
   badge style cannot fork away from the tokenised one. The words are the ledger's own vocabulary
   (SYNTHETIC, RECORDED, CANDIDATE …) and stay untranslated, marked lang="en" the way the shipped
   English-only status regions are; the limits sentence rides as the accessible description.
   The lookup is guarded because several Node suites import this module against a minimal DOM stub, and an
   unguarded querySelectorAll would abort boot before performance.mark('studio-interactive-ready'). */
const renderProvenanceChips=()=>{
 const hosts=(typeof document.querySelectorAll==='function'&&document.querySelectorAll('[data-provenance]'))||[];
 for(const host of hosts){
  if(!host||typeof host.getAttribute!=='function'||host.getAttribute('data-provenance-chip'))continue;
  const cls=String(host.getAttribute('data-provenance')||'').trim();if(!cls)continue;
  const qual=String(host.getAttribute('data-provenance-qualification')||'').trim();
  const title=typeof host.querySelector==='function'?host.querySelector('h1'):null;
  /* A page section carries its limits sentence on its OWN <h1>, because the 400-character window that
     tests/next-studio.test.mjs:150 walks from the section tag to the heading cannot hold it on the section
     attribute. Read the heading too: a chip that shows a class with no bounds is the disclosure the entry
     exists to prevent. */
  const headingLimits=title&&typeof title.getAttribute==='function'?String(title.getAttribute('data-provenance-limits')||''):'';
  const limits=(String(host.getAttribute('data-provenance-limits')||'')||headingLimits).trim();
  const chip=document.createElement('span');
  chip.className='mode-label prov-chip';
  chip.setAttribute('lang','en');
  chip.textContent=qual?cls+' · '+qual:cls;
  if(limits){chip.title=limits;chip.setAttribute('aria-label','Data provenance '+cls+(qual?', qualification '+qual:'')+'. '+limits);}
  const view=host.getAttribute('data-page')||(typeof host.closest==='function'&&host.closest('[data-page]')?.getAttribute('data-page'));
  if(view)chip.setAttribute('data-provenance-view',view);
  chip.setAttribute('data-provenance-scope',host.hasAttribute?.('data-page')?'page':'region');
  chip.setAttribute('data-provenance-host',host.id||view||'');
  if(title&&title.parentNode){title.parentNode.insertBefore(chip,title.nextSibling);host.setAttribute('data-provenance-chip','heading');continue;}
  if(!host.parentNode)continue;
  const heading=host.previousElementSibling;
  if(heading&&/^(?:H[1-4]|SUMMARY|LEGEND)$/.test(String(heading.tagName||heading.tag||'').toUpperCase())&&typeof heading.appendChild==='function'){heading.appendChild(chip);host.setAttribute('data-provenance-chip','panel-heading');continue;}
  host.parentNode.insertBefore(chip,host);
  host.setAttribute('data-provenance-chip','adjacent');
 }
};
/* PRD-095: each workspace is a long single-column scroll with no way to reach a named section except
   scrolling. Build a visible section index from the LIVE headings of each shown panel, so sections created
   at runtime by the render functions are indexed too. Anchors are real <a href="#id"> controls, so they are
   keyboard-reachable and appear in the browser's own in-page find; the nav takes its accessible name from
   its own visible title instead of duplicating it in aria-label. Rebuilt from renderPages(), which
   refreshLanguage() already calls, so the entries follow the active locale without new copy. */
function paintPageIndex(section){
 const existing=section.querySelector(':scope > .page-index');if(existing)existing.remove();
 /* the named groups of these workspaces are headings, fieldset legends and details summaries; the audit's
  Requirements page carries one heading but several legend/summary groups, so all three are indexed.
  Headings inside a generated table describe a column, not a section, so they stay out of the index. */
 const heads=[...section.querySelectorAll('h2,h3,legend,details>summary')].filter(h=>!h.closest('.page-index')&&!h.closest('table')&&!h.closest('dialog'));
 if(heads.length<2)return;
 const page=section.dataset.page,taken=new Set();
 for(const h of heads){
  let id=h.id;
  if(!id){
   id='sec-'+page+'-'+(h.textContent||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48)||'sec-'+page;
   for(let n=2;document.getElementById(id)||taken.has(id);n++)id='sec-'+page+'-'+(h.textContent||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48)+'-'+n;
   h.id=id;
  }
  taken.add(id);h.classList.add('index-target');
  /* an anchor only moves focus if the target is focusable; -1 keeps it out of the tab order */
  if(!/^(SUMMARY|A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(h.tagName))h.tabIndex=-1;
 }
 const nav=document.createElement('nav');nav.className='page-index';
 const titleId='page-index-title-'+page;
 const title=document.createElement('p');title.className='page-index-title';title.id=titleId;title.textContent=t('sectionIndex');
 const list=document.createElement('ul');
 for(const h of heads){
  const a=document.createElement('a');a.href='#'+h.id;a.textContent=(h.textContent||'').replace(/\s+/g,' ').trim();
  const li=document.createElement('li');li.append(a);list.append(li);
 }
 nav.setAttribute('aria-labelledby',titleId);
 nav.append(title,list);
 section.insertAdjacentElement('afterbegin',nav);
}
function renderPages(){syncExplorerIdentity();applyEmptyStateGuidance();applyStatusGuidance();flushLazyPanels(false);const previousPanel=document.activeElement?.closest('[data-page]');document.title=t('studioTitle',{name:pageLabel(page)});if(secondaryPage===page)secondaryPage=null;renderBreadcrumb();for(const p of document.querySelectorAll('[data-page]')){p.id='panel-'+p.dataset.page;const secondary=!nestedDock.enabled&&secondaryPage===p.dataset.page;p.setAttribute('role',secondary?'region':'tabpanel');p.setAttribute('aria-label',secondary?pageLabel(p.dataset.page)+' · '+t('secondaryPerspective'):pageLabel(p.dataset.page));if(!nestedDock.enabled){if(!secondary&&openPages.includes(p.dataset.page))p.setAttribute('aria-labelledby','tab-'+p.dataset.page);else p.removeAttribute('aria-labelledby');}p.hidden=!visiblePage(p.dataset.page);p.classList.toggle('secondary-page',secondaryPage===p.dataset.page);p.classList.toggle('primary-page',page===p.dataset.page);if(!p.hidden)paintPageIndex(p);else p.querySelector(':scope > .page-index')?.remove();}$('nestedDockToggle').setAttribute('aria-pressed',String(nestedDock.enabled));$('nestedDockToggle').textContent=t(nestedDock.enabled?'a11yDockDisable':'a11yDockEnable');$('nestedDockToggle').parentElement.classList.toggle('nested-dock-enabled',nestedDock.enabled);$('pageDeck').classList.toggle('split',!nestedDock.enabled&&Boolean(secondaryPage));$('pageDeck').classList.toggle('split-vertical',$('splitDirection').value==='vertical');$('pageDeck').style.setProperty('--split-primary',$('splitRatio').value+'%');$('splitDirection').disabled=$('splitRatio').disabled=!secondaryPage;opts('splitPage',[['',t('off')],...pages.filter(id=>id!==page).map(id=>[id,pageLabel(id)])]);$('splitPage').value=secondaryPage??'';if(nestedDock.enabled)nestedDock.render();else renderTabs();for(const b of $('nav').children){if(b.dataset.pageId===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');} explainDisabledControls();refreshNextStep();
 if(visiblePage('measurement'))drawRecorded();else stopReplay();if(visiblePage('project'))engineering.refresh();if(visiblePage('hardware'))renderTelemetry();if(shellReady&&visiblePage('vehicle')&&!$('vehicleViewport').hidden)ensureGraphics();if(previousPanel&&!visiblePage(previousPanel.dataset.page)&&!document.querySelector('dialog[open]'))($(nestedDock.enabled?'nested-tab-'+page:'tab-'+page)??$('workbench')).focus({preventScroll:true});requestAnimationFrame(()=>globalThis.dispatchEvent(new Event('resize')));}
const requestedWorkspace=pages.includes(location.hash.slice(11))&&location.hash.startsWith('#workspace=')?location.hash.slice(11):null;
let presentationSnapshot=null;
function navigate(id){if(!pages.includes(id))return;if(presentationSnapshot&&id!=='vehicle')leavePresentation();if(nestedDock.enabled){nestedDock.navigate(id);syncNestedDock();renderPages();$('nested-tab-'+id)?.focus({preventScroll:true});return;}if(id===secondaryPage)secondaryPage=page;page=id;if(!openPages.includes(id))openPages.push(id);if(requestedWorkspace)history.replaceState(null,'','#workspace='+id);renderPages();$('workbench').focus({preventScroll:true});}
$('splitPage').onchange=()=>{const id=$('splitPage').value;secondaryPage=id&&id!==page?id:null;if(secondaryPage&&!openPages.includes(secondaryPage))openPages.push(secondaryPage);renderPages();};
for(const id of ['splitDirection','splitRatio'])$(id).onchange=renderPages;$('splitDrop').addEventListener('dragover',e=>{if(draggedTab&&draggedTab!==page)e.preventDefault();});$('splitDrop').addEventListener('drop',e=>{if(!draggedTab||draggedTab===page||!openPages.includes(draggedTab))return;e.preventDefault();secondaryPage=draggedTab;draggedTab=null;renderPages();});
// Contextual help is read-only and reuses admitted workspace labels and guidance.
const quickHelp=Object.freeze({
 vehicle:['quickVehicleHelp','a11yTextMode','engineeringOverlay'],
 architecture:['architectureComponentSelection','networkLinks','servicePlacement','architectureSnapshotReview'],
 hardware:['declaredAllocation','observedSignals','observedHardware'],
 software:['newDocument','searchAllDocuments','authorizedNativeDevelopment'],
 simulation:['quickSimulationHelp','helpSyntheticStimulus','helpNativeHost'],
 measurement:['helpRecording','helpComparison','helpCalibration'],
 diagnostics:['helpDiagnostics','fullRetainedReview','exportReview'],
 requirements:['helpControlled','helpDraft','reviewHistory'],
 verification:['helpScenario','finalAssertions','scenarioRegression'],
 project:['helpPortableConfiguration','helpOpenConfigurations','helpRecovery'],
 assistant:[]
});
function renderQuickContext(){
 $('quickContextTitle').textContent=pageLabel(page);
 const root=$('quickContextList');
 root.dataset.helpPage=page;
 const items=quickHelp[page].map(key=>text('li',t(key)));
 // The assistant workspace routes its guidance through the shared catalog.
 if(page==='assistant'){
  items.push(text('li',t('assistantQuickDisabled')),text('li',t('assistantQuickPreview')),text('li',t('assistantQuickReview')));
 }
 /* Genesis L7 first-run coherence: Quick start was six independent jumps and the guided multi-workspace
    journey lived behind a separate top-bar button, so nothing joined them. Point the picker at the guide
    that already walks vehicle -> architecture -> simulation -> measurement -> verification and back, and
    borrow the label the shipped control owns instead of introducing unreviewed copy. The action drives the
    real button, so it cannot offer a flow the app cannot complete; the step count and provenance word come
    from the route table and the workspace markup respectively. */
 const demoTrigger=$('demoCenterOpen');
 if(demoTrigger){
  const li=document.createElement('li');li.className='quick-guided';
  const b=document.createElement('button');b.type='button';b.lang='en';
  b.textContent=String(demoTrigger.textContent??'').trim()||'Demo Center';
  b.append(document.createTextNode(' · Genesis journey · '+FLAGSHIP.length+' steps · '+guideQuickPages().length+' workspaces'));
  b.title='Opens the guided demonstration center on the flagship Genesis journey. All data in this flow is declared synthetic unless a workspace states otherwise.';
  b.onclick=()=>{$('quickDialog').close();demoTrigger.click();};
  li.append(b);items.push(li);
 }
 root.replaceChildren(...items);
}
function guideQuickPages(){const seen=[];for(const r of FLAGSHIP)if(!seen.includes(r.page))seen.push(r.page);return seen}
$('quickStart').onclick=()=>{renderQuickContext();$('quickDialog').showModal();};$('quickClose').onclick=()=>$('quickDialog').close();for(const [id,target] of [['quickVehicle','vehicle'],['quickSimulation','simulation'],['quickMeasure','measurement'],['quickNative','simulation'],['quickTrace','requirements']])$(id).onclick=()=>{$('quickDialog').close();navigate(target);if(id==='quickNative')$('nativeToken').focus();};$('quickCreate').onclick=()=>{$('quickDialog').close();$('newProject').click();};
/* S2-043: the Quick start picker used to be the end of onboarding — choosing a journey navigated and
   then left the user at the disabled-control wall with no next action. This strip states the next
   action from the actual session state (no stored project, unsaved edits, no trace loaded, no
   recording) and performs it by driving the real control, so it can never offer a step the app
   cannot complete. The label is copied from that control, so every locale shows the string the
   control already owns and no new English-only copy is introduced; only the "Next" prefix and the
   workspace name are markup, both bound to existing catalog keys. On a first visit the strip points
   at Quick start itself, which is the automatic prompt the finding asked for without putting a
   modal between the user and the workbench. */
const nextStepSeenKey='zarc.next.onboarding-seen.v1';
const nextStepRules=[
 {seen:()=>{try{return !localStorage.getItem(nextStepSeenKey);}catch{return false}},target:'quickStart'},
 {seen:()=>projectIds.length===0,target:'newProject'},
 {seen:()=>dirty,target:'saveProject'},
 {seen:()=>page==='requirements'&&!trace,target:'loadTrace'},
 {seen:()=>(page==='simulation'||page==='vehicle')&&!recording&&!capturing,target:'capture'},
 {seen:()=>page==='diagnostics'&&!diagnosticModel,target:'diagnosticOpen'},
 {seen:()=>page==='measurement'&&!recording,target:'measurementOpen'},
 {seen:()=>page==='verification'&&!scenarioReport,target:'scenarioRun'}
];
const nextStepFileCaptions={diagnosticOpen:'importDataset',measurementOpen:'importRecording'};
function refreshNextStep(){
 const strip=$('nextStep'),scope=$('nextStepScope'),action=$('nextStepAction');
 if(!strip||!scope||!action)return;
 const rule=nextStepRules.find(r=>{try{return r.seen();}catch{return false}});
 const target=rule?$(rule.target):null;
 if(!rule||!target){strip.hidden=true;return;}
 strip.hidden=false;
 scope.textContent='· '+pageLabel(page);
 // File inputs carry no textContent of their own (the caption lives on a sibling span), so their
 // strip label comes from the catalog key that span already binds; every other target borrows the
 // live, already-localized control text.
 action.textContent=rule.target==='quickStart'?t('getStarted'):(String(target.textContent??'').trim()||(nextStepFileCaptions[rule.target]?t(nextStepFileCaptions[rule.target]):rule.target));
 action.dataset.nextTarget=rule.target;
 action.disabled=rule.target!=='quickStart'&&target.disabled===true;
}
$('nextStepAction').onclick=()=>{
 const id=$('nextStepAction').dataset.nextTarget,control=id==='quickStart'?$('quickStart'):$(id);
 if(!control||control.disabled)return;
 control.click();
};
$('quickDialog').addEventListener('close',()=>{try{localStorage.setItem(nextStepSeenKey,'seen');}catch{}refreshNextStep();});
$('nav').append(...pages.map(id=>{const b=button(pageLabel(id),()=>navigate(id));b.dataset.pageId=id;return b;}));decorateIcons();
function renderBreadcrumb(){$('breadcrumb').textContent=project.snapshot().name+' / '+pageLabel(page);}
function commands(){const p=project.snapshot(),q=$('commandQuery').value,filter=$('commandFilter').value,owner=projectId,revision=generation,entries=[...pages.map(id=>({label:t('openPage',{name:pageLabel(id)}),detail:t('workspace'),group:'workspace',run:()=>navigate(id)})),...[
 ['newProject','newProject'],['exportProject','saveProject'],['toggleExplorer','toggleExplorer'],['toggleInspector','toggleInspector'],['toggleMonitor','toggleMonitor'],['displaySettings','settings'],['quickStart','quickStart'],['runPause','simRun'],['stopReference','simStop']].map(([key,id])=>({label:t(key),detail:t('command'),group:'command',run:()=>$(id).click()})),
 ...p.ecus.map(e=>({label:e.name,detail:'ECU · '+e.id,group:'ecu',run:()=>{navigate('vehicle');pick(e.id)}})),
 ...p.services.map(s=>({label:s.name,detail:'Service · '+s.id+' · '+s.signal+' · '+s.unit,group:'service',run:()=>{navigate('architecture');pick(s.ecu);$('serviceChoice').value=s.id;renderAllocationPreview();}})),
 ...sourceDocs.map((d,i)=>({label:d.name,detail:'Local source document',group:'source',run:()=>{navigate('software');switchSource(i)}})),
 ...(recording?.catalog??[]).map(d=>({label:d.localId,detail:'Recorded signal · '+d.sourceId+' · '+d.clockDomain+' · '+d.unit,group:'signal',run:()=>{navigate('measurement');$('recordedSignal').value=signalKey(d);drawRecorded()}})),
 ...(trace?.rows??[]).map(row=>({label:row.id,detail:'Controlled requirement · '+row.statement,group:'requirement',run:()=>{navigate('requirements');$('traceFilter').value=row.id;renderTrace()}}))];
 const scoped=filter==='all'?(q.trim()?entries:entries.filter(e=>e.group==='workspace'||e.group==='command')):entries.filter(e=>e.group===filter);
 const matches=rankSearch(scoped,q,60),groupLabels={workspace:'workspace',command:'command',ecu:'ecuNameId',service:'service',source:'sourceDocumentName',signal:'signal',requirement:'requirement'},paletteNodes=[];let paletteGroup=null;
 for(const e of matches){
  if(e.group!==paletteGroup){paletteGroup=e.group;const heading=text('span',groupLabels[e.group]?t(groupLabels[e.group]):e.group);heading.className='command-group';heading.setAttribute('role','presentation');heading.setAttribute('aria-hidden','true');paletteNodes.push(heading);}
  const b=button('',()=>{if(projectId!==owner||generation!==revision){commands();$('commandQuery').focus();throw Error(t('documentChanged'));}$('commandDialog').close();e.run()});
  // A bare <strong>+<small> pair concatenates without a separator, which is what made the first
  // "ecu" hit read "zonal controller 1ECU · ecu-0" as one run. The kind now leads with a visible
  // separator; the group heading stays aria-hidden because every option already names its kind.
  b.dataset.commandGroup=e.group;b.setAttribute('role','option');b.setAttribute('aria-selected','false');b.append(text('strong',e.label),text('small','· '+e.detail.slice(0,180)));paletteNodes.push(b);
 }
 const paletteOptions=paletteNodes.filter(node=>node.tagName==='BUTTON');
 // One tab stop for the whole result list (roving tabindex): tabbing past the filter enters the list
 // once instead of walking every row before it reaches the Close button behind them.
 for(const [index,option] of paletteOptions.entries())option.tabIndex=index===0?0:-1;
 $('commandList').replaceChildren(...(paletteOptions.length?paletteNodes:[text('p',t('noResults'))]));
 if(!paletteOptions.length)$('commandList').firstElementChild?.setAttribute('role','presentation');
 $('commandCount').textContent=i18n.plural('results',matches.length);}
$('commands').onclick=()=>{$('commandQuery').value='';$('commandFilter').value='all';commands();$('commandDialog').showModal();$('commandQuery').focus();};
$('commandFilter').onchange=commands;$('commandQuery').oninput=commands;$('commandQuery').onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();$('commandList').querySelector('button')?.focus();}else if(e.key==='Enter'){e.preventDefault();$('commandList').querySelector('button')?.click();}};$('commandClose').onclick=()=>$('commandDialog').close();
$('commandList').addEventListener('keydown',event=>{
 if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.isComposing||!['ArrowDown','ArrowUp','Home','End','Enter'].includes(event.key))return;
 const buttons=[...$('commandList').querySelectorAll('button')],index=buttons.indexOf(document.activeElement);
 // Focus can now rest on the list container itself, which is the single tab stop for the results.
 if(index<0){if(!buttons.length)return;event.preventDefault();if(event.key==='Enter'){buttons[0].click();return;}(event.key==='ArrowUp'?buttons[buttons.length-1]:buttons[0]).focus();return;}
 event.preventDefault();
 if(event.key==='ArrowUp'&&index===0){$('commandQuery').focus();return;}
 if(event.key==='Enter'){buttons[index].click();return;}
 const target=event.key==='Home'?0:event.key==='End'?buttons.length-1:event.key==='ArrowUp'?index-1:Math.min(buttons.length-1,index+1);
 buttons[target]?.focus();
});
// Roving tabindex: exactly one option stays in the sequential tab order, and it is the one focused.
$('commandList').addEventListener('focusin',event=>{if(event.target?.tagName!=='BUTTON')return;for(const option of $('commandList').querySelectorAll('button')){option.tabIndex=option===event.target?0:-1;option.setAttribute('aria-selected',String(option===event.target));}});
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.altKey&&!e.shiftKey&&!e.isComposing&&!document.querySelector('dialog[open]')){e.preventDefault();$('commands').click();}});
$('focus').onclick=()=>{if(presentationSnapshot)leavePresentation();const v=document.body.classList.toggle('focus');$('focus').setAttribute('aria-pressed',String(v));globalThis.dispatchEvent(new Event('resize'));};
function leavePresentation(){
 const previous=presentationSnapshot;
 presentationSnapshot=null;
 if(previous){
  restoreLayout(previous.layout);
  if(previous.focus){document.body.classList.add('focus');$('focus').setAttribute('aria-pressed','true');}
 }else{
  document.body.classList.remove('presentation');$('presentation').setAttribute('aria-pressed','false');
 }
 $('presentation').focus({preventScroll:true});globalThis.dispatchEvent(new Event('resize'));
}
$('presentation').onclick=()=>guard(()=>{
 if(document.body.classList.contains('presentation')){leavePresentation();return;}
 // Presentation is temporary. Keep the existing layout, including nested docking.
 presentationSnapshot={layout:layoutSnapshot(),focus:document.body.classList.contains('focus')};
 if(nestedDock.enabled)nestedDock.disable();secondaryPage=null;navigate('vehicle');
 document.body.classList.remove('focus');$('focus').setAttribute('aria-pressed','false');
 document.body.classList.add('presentation');$('presentation').setAttribute('aria-pressed','true');
 $('twinTextMode').focus({preventScroll:true});globalThis.dispatchEvent(new Event('resize'));
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('presentation')&&!document.querySelector('dialog[open]'))$('presentation').click();});
let panelState={explorer:true,inspector:true,monitor:true};
/* Named layouts are read through studio/layout-recovery.mjs so a refusal is a COUNTED refusal rather
 than a dropped entry: the boot path used to end in `catch{}`, which left the surviving list as the
 only thing persistLayouts could write back, so the next save deleted entries nobody had ever shown.
 The refusals are reported in the status line and the user is asked before they are overwritten. */
const namedLayoutRead=readNamedLayouts(localStorage.getItem(NAMED_LAYOUTS_KEY),validateLayout);
let namedLayouts=namedLayoutRead.layouts,layoutRefusals=namedLayoutRead.refusals;
function applyPanelState(){for(const key of ['explorer','inspector']){document.body.classList.toggle('hide-'+key,!panelState[key]);$('toggle'+key[0].toUpperCase()+key.slice(1)).setAttribute('aria-pressed',String(panelState[key]));}$('monitorContent').hidden=!panelState.monitor;$('toggleMonitor').setAttribute('aria-expanded',String(panelState.monitor));$('toggleMonitor').textContent=panelState.monitor?t('collapse'):t('expand');document.body.classList.toggle('hide-monitor',!panelState.monitor);}
for(const key of ['explorer','inspector','monitor'])$('toggle'+key[0].toUpperCase()+key.slice(1)).onclick=()=>{panelState[key]=!panelState[key];applyDisplay();globalThis.dispatchEvent(new Event('resize'));};
function bindSplitter(id,inputId,axis,side){const handle=$(id),input=$(inputId);let start=null;const move=value=>{input.value=String(Math.max(Number(input.min),Math.min(Number(input.max),Math.round(value))));applyDisplay();globalThis.dispatchEvent(new Event('resize'));};handle.addEventListener('pointerdown',e=>{if(e.button!==0)return;start={pointer:e.pointerId,position:axis==='x'?e.clientX:e.clientY,value:Number(input.value),direction:side()};handle.setPointerCapture(e.pointerId);handle.focus({preventScroll:true});e.preventDefault();});handle.addEventListener('pointermove',e=>{if(start?.pointer===e.pointerId)move(start.value+((axis==='x'?e.clientX:e.clientY)-start.position)*start.direction);});handle.addEventListener('pointerup',()=>{start=null;});for(const name of ['pointercancel','lostpointercapture'])handle.addEventListener(name,()=>{if(start){const prior=start.value;start=null;move(prior);}});handle.addEventListener('keydown',e=>{if(e.key==='Escape'&&start){e.preventDefault();const prior=start.value;start=null;move(prior);return;}const step=e.shiftKey?30:10;const delta=axis==='x'?(e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0):(e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0);if(!delta&&!['Home','End'].includes(e.key))return;e.preventDefault();move(e.key==='Home'?Number(input.min):e.key==='End'?Number(input.max):Number(input.value)+delta*side());});}
bindSplitter('leftSplitter','explorerWidth','x',()=>($('panelArrangement').value==='reverse'?-1:1)*(i18n.direction==='rtl'?-1:1));bindSplitter('rightSplitter','inspectorWidth','x',()=>($('panelArrangement').value==='reverse'?1:-1)*(i18n.direction==='rtl'?-1:1));bindSplitter('dockSplitter','monitorHeight','y',()=>-1);
$('resetLayout').onclick=()=>{panelState={explorer:true,inspector:true,monitor:true};$('explorerWidth').value='210';$('inspectorWidth').value='248';$('monitorHeight').value='150';$('panelArrangement').value='standard';applyDisplay();globalThis.dispatchEvent(new Event('resize'));};
$('settings').onclick=()=>$('settingsDialog').showModal();
function layoutSnapshot(){if(presentationSnapshot)return validateLayout(presentationSnapshot.layout);return validateLayout({version:1,page,secondary:secondaryPage,tabs:openPages,splitDirection:$('splitDirection').value,splitRatio:Number($('splitRatio').value),explorer:Number($('explorerWidth').value),inspector:Number($('inspectorWidth').value),monitorHeight:Number($('monitorHeight').value),arrangement:$('panelArrangement').value,panels:panelState,...(nestedDock.enabled?{nested:nestedDock.snapshot()}:{} )});}
const currentLayoutRecovery=createLayoutRecovery({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)},validateLayout);
let layoutRetentionTimer=null,reviewedLayoutBytes=null;
function currentLayoutControls(message){
 const focused=document.activeElement,ids=['layoutRemember','layoutPause','layoutReview','layoutResume','layoutForget'],status=$('currentLayoutStatus');
 try{const enabled=currentLayoutRecovery.enabled(),raw=currentLayoutRecovery.retained(),retained=raw!==null;
 if(enabled||raw!==reviewedLayoutBytes){reviewedLayoutBytes=null;$('currentLayoutPreview').textContent='';$('currentLayoutPreview').hidden=true;}
 $('layoutRemember').disabled=enabled||retained;$('layoutPause').disabled=!enabled;$('layoutReview').disabled=enabled||!retained;$('layoutResume').disabled=enabled||!retained||reviewedLayoutBytes===null;$('layoutForget').disabled=!retained;
 const state=message??(enabled?'Current layout retention on.':retained?'Retention paused or unavailable in this session. Review and resume, or forget the retained layout. A valid retained layout is restored on the next launch.':'Current layout retention off.');if(status.textContent!==state)status.textContent=state;
 if(ids.includes(focused?.id)&&focused.disabled&&$('settingsDialog').open){const target=ids.map($).find(n=>!n.disabled);(target??$('settingsClose')).focus({preventScroll:true});}
 }catch(e){reviewedLayoutBytes=null;$('currentLayoutPreview').hidden=true;$('currentLayoutPreview').textContent='';for(const id of ids)$(id).disabled=true;status.textContent='Local layout retention unavailable.';if(ids.includes(focused?.id)&&$('settingsDialog').open)$('settingsClose').focus({preventScroll:true});}
}
function stopLayoutTimer(){if(layoutRetentionTimer!==null){clearInterval(layoutRetentionTimer);layoutRetentionTimer=null;}}
function checkpointLayout(){if(!currentLayoutRecovery.enabled())return;try{currentLayoutRecovery.save(layoutSnapshot());}catch(e){stopLayoutTimer();currentLayoutControls('Layout retention stopped: '+e.message);}}
function startLayoutTimer(){stopLayoutTimer();layoutRetentionTimer=setInterval(checkpointLayout,2000);}
function resumeCurrentLayout(){try{const saved=currentLayoutRecovery.resume();if(saved){restoreLayout(saved);startLayoutTimer();currentLayoutControls('Retained current layout restored.');}else currentLayoutControls();}catch(e){currentLayoutRecovery.stop();stopLayoutTimer();currentLayoutControls('Retained layout not restored: '+e.message);}}
$('layoutRemember').onclick=()=>guard(()=>{try{currentLayoutRecovery.enable(layoutSnapshot());startLayoutTimer();}finally{currentLayoutControls();}});
$('layoutPause').onclick=()=>{checkpointLayout();currentLayoutRecovery.stop();stopLayoutTimer();currentLayoutControls();};
$('layoutReview').onclick=()=>guard(()=>{try{const raw=currentLayoutRecovery.retained(),layout=currentLayoutRecovery.inspect(raw);reviewedLayoutBytes=raw;$('currentLayoutPreview').textContent=json(layout);$('currentLayoutPreview').hidden=false;currentLayoutControls('Review the retained presentation settings. Resume replaces the current layout, not engineering data.');$('currentLayoutPreview').focus({preventScroll:true});}catch(e){reviewedLayoutBytes=null;currentLayoutControls('Review refused: '+e.message);}});
$('layoutResume').onclick=()=>guard(()=>{try{if(reviewedLayoutBytes===null)throw Error('Review the retained layout first');const saved=currentLayoutRecovery.resume(reviewedLayoutBytes);if(!saved)throw Error('No retained layout');restoreLayout(saved);startLayoutTimer();currentLayoutControls('Reviewed layout restored; retention resumed.');}catch(e){currentLayoutRecovery.stop();stopLayoutTimer();reviewedLayoutBytes=null;currentLayoutControls('Resume refused: '+e.message);}});
$('layoutForget').onclick=()=>guard(()=>{try{const raw=currentLayoutRecovery.retained();if(raw!==null&&confirm('Forget the retained current layout and stop automatic layout restoration?')){currentLayoutRecovery.forget(raw);stopLayoutTimer();}currentLayoutControls();}catch(e){if(!currentLayoutRecovery.enabled())stopLayoutTimer();currentLayoutControls('Forget refused: '+e.message);}});

function refreshLayouts(){
 opts('layoutPreset',namedLayouts.map((v,i)=>[String(i),v.name]));
 $('layoutLoad').disabled=$('layoutRemove').disabled=!namedLayouts.length;
 // The refusal count is disclosed in machine-readable form and in the console, not in a new
 // status sentence: tests/i18n-split-parity.test.mjs pins the catalog at 1220 keys per locale
 // with a byte ceiling that may only shrink, so a localized sentence for this is an owner decision
 // rather than a free addition. What is not optional is that the refusals stay invisible: they are
 // counted here, carried on the element as a queryable attribute, and named one per console line.
 $('layoutStatus').dataset.layoutRefusals=String(layoutRefusals.length);
 for(const row of layoutRefusals)console.warn('zarc-layout-refused',JSON.stringify({index:row.index,name:row.name,reason:row.reason}));
 $('layoutStatus').textContent=namedLayouts.length+' named layouts · local display preferences only';
}
function persistLayouts(next){
 // This write replaces the WHOLE store, so anything it leaves out is deleted. Before this line the
 // only thing that could be written was the list boot had kept, which turned a schema-stale or
 // corrupt entry into data loss on the next unrelated save. Two rules follow. An entry the reader
 // refused but kept bytes for is re-serialised verbatim: a layout this validator rejects is still
 // the operator's own data, and it is offered again to a future validator rather than discarded by
 // the present one. And when the store as a whole could not be parsed, the write is REFUSED rather
 // than performed, because there is nothing to merge the new list into. The reason codes come from
 // readNamedLayouts; the message prefix is the single literal this function already used, so no new
 // bare prose is added to a module whose budget is pinned by tests/i18n-lint.test.mjs.
 const blocked=layoutRefusals.find(row=>row.index===null);
 const carried=layoutRefusals.filter(row=>row.index!==null).map(row=>row.raw);
 try{
  if(blocked)throw Error(blocked.reason);
  localStorage.setItem(NAMED_LAYOUTS_KEY,json([...next,...carried]));
 }catch(e){throw Error('Cannot save local layout: '+e.message);}
 namedLayouts=next;layoutRefusals=readNamedLayouts(localStorage.getItem(NAMED_LAYOUTS_KEY),validateLayout).refusals;refreshLayouts();}
function restoreLayout(raw){const v=validateLayout(raw);presentationSnapshot=null;nestedDock.disable();page=v.page;secondaryPage=v.secondary;openPages=v.tabs.slice();if(requestedWorkspace)history.replaceState(null,'','#workspace='+page);if(v.nested){nestedDock.enable(v.nested,v.page);syncNestedDock();}$('splitDirection').value=v.splitDirection;$('splitRatio').value=v.splitRatio;panelState={...v.panels};$('explorerWidth').value=v.explorer;$('inspectorWidth').value=v.inspector;$('monitorHeight').value=v.monitorHeight;$('panelArrangement').value=v.arrangement;document.body.classList.remove('focus','presentation');$('focus').setAttribute('aria-pressed','false');$('presentation').setAttribute('aria-pressed','false');applyDisplay();renderPages();globalThis.dispatchEvent(new Event('resize'));}
let appliedRolePreset=null;
function refreshRolePresetStatus(){const select=$('roleWorkspacePreset');const option=[...select.options].find(o=>o.value===appliedRolePreset);$('rolePresetStatus').textContent=option?t('rolePresetApplied',{name:option.textContent}):'';}
$('applyRoleWorkspacePreset').onclick=()=>guard(()=>{const select=$('roleWorkspacePreset');restoreLayout(workspacePreset(select.value));if(requestedWorkspace)history.replaceState(null,'','#workspace='+page);appliedRolePreset=select.value;refreshRolePresetStatus();});
$('layoutSave').onclick=()=>guard(()=>{const name=$('layoutName').value.trim();if(!name||name.length>60)throw Error(t('layoutNameRequired'));const existing=namedLayouts.findIndex(v=>v.name===name),next=namedLayouts.slice();if(existing<0){if(next.length>=20)throw Error(t('layoutLimit'));next.push({name,layout:layoutSnapshot()});}else{if(!confirm(t('replaceLayout',{name:'\u2068'+name+'\u2069'})))return;next[existing]={name,layout:layoutSnapshot()};}persistLayouts(next);$('layoutPreset').value=String(next.findIndex(v=>v.name===name));});
$('layoutLoad').onclick=()=>guard(()=>{const item=namedLayouts[Number($('layoutPreset').value)];if(item){restoreLayout(item.layout);$('layoutStatus').textContent='Restored '+item.name+' · current project retained.';}});
$('layoutRemove').onclick=()=>guard(()=>{const i=Number($('layoutPreset').value);if(namedLayouts[i]&&confirm(t('removeLayout',{name:'\u2068'+namedLayouts[i].name+'\u2069'})))persistLayouts(namedLayouts.filter((_,index)=>index!==i));});
$('layoutExport').onclick=()=>guard(()=>download('zarc-workspace-layout.json',json(layoutSnapshot())));
onFile('layoutImport',100000,data=>{restoreLayout(JSON.parse(data));$('layoutStatus').textContent=t('layoutImported');});
$('settingsClose').onclick=()=>$('settingsDialog').close();
function applyDisplay(){document.documentElement.dataset.theme=$('theme').value;document.documentElement.style.fontSize=87.5*Number($('textScale').value)/100+'%';renderer?.setReducedMotion($('motion').checked);renderer?.setIdleRendering($('idleRendering').checked);if($('motion').checked){$('orbitCamera').setAttribute('aria-pressed','false');$('orbitCamera').textContent=t('orbitPreview');}document.documentElement.dataset.motion=$('motion').checked?'reduced':'system';document.documentElement.dataset.density=$('density').value;document.documentElement.style.setProperty('--explorer-width',$('explorerWidth').value+'px');document.documentElement.style.setProperty('--inspector-width',$('inspectorWidth').value+'px');document.documentElement.style.setProperty('--monitor-height',$('monitorHeight').value+'px');document.documentElement.dataset.arrangement=$('panelArrangement').value;for(const [id,input] of [['leftSplitter','explorerWidth'],['rightSplitter','inspectorWidth'],['dockSplitter','monitorHeight']])$(id).setAttribute('aria-valuenow',$(input).value);applyPanelState();renderer?.setFlows($('flows').checked&&!$('motion').checked&&!matchMedia('(prefers-reduced-motion: reduce)').matches);try{localStorage.setItem('zarc.next.display.v1',json({theme:$('theme').value,textScale:$('textScale').value,numberLocale:$('numberLocale').value,speedUnit:$('speedUnit').value,motion:$('motion').checked,idleRendering:$('idleRendering').checked,density:$('density').value,explorer:Number($('explorerWidth').value),inspector:Number($('inspectorWidth').value),monitorHeight:Number($('monitorHeight').value),arrangement:$('panelArrangement').value,panels:panelState}));}catch{}}
for(const id of ['theme','motion','idleRendering','density','explorerWidth','inspectorWidth','monitorHeight','panelArrangement','textScale','numberLocale','speedUnit'])$(id).onchange=()=>{applyDisplay();renderTelemetry();globalThis.dispatchEvent(new Event('resize'));};
try{const p=JSON.parse(localStorage.getItem('zarc.next.display.v1')||'null');if(p&&['dark','light','contrast','system'].includes(p.theme))$('theme').value=p.theme;$('motion').checked=p?.motion===true;$('idleRendering').checked=p?.idleRendering!==false;for(const id of ['textScale','numberLocale','speedUnit'])if([...$(id).options].some(o=>o.value===p?.[id]))$(id).value=p[id];if(p?.density==='compact')$('density').value='compact';if(Number.isFinite(p?.explorer)&&p.explorer>=160&&p.explorer<=340)$('explorerWidth').value=p.explorer;if(Number.isFinite(p?.inspector)&&p.inspector>=200&&p.inspector<=380)$('inspectorWidth').value=p.inspector;if(Number.isFinite(p?.monitorHeight)&&p.monitorHeight>=100&&p.monitorHeight<=360)$('monitorHeight').value=p.monitorHeight;if(p?.arrangement==='reverse')$('panelArrangement').value='reverse';for(const k of Object.keys(panelState))if(typeof p?.panels?.[k]==='boolean')panelState[k]=p.panels[k];}catch{}

let project=new Project(createProject({name:'Reference EV',kind:'EV',architecture:'zonal'})),projectId=crypto.randomUUID(),workspaceId=crypto.randomUUID(),generation=0,dirty=true;
let workspace=createProjectWorkspace(),projectIds=[projectId],savedIds=new Set(),workspaceDirty=true;workspace.add(serializeProject(project.snapshot()));const projectArtifacts=new Map();let architectureRestoreStage=null;let notesDirty=false,captureDirty=false,calibrationDirty=false;
const recovery=createWorkspaceRecovery({getItem:key=>localStorage.getItem('next.'+key),setItem:(key,value)=>localStorage.setItem('next.'+key,value),removeItem:key=>localStorage.removeItem('next.'+key)});
const scratchRecovery=createScratchRecovery({getItem:k=>localStorage.getItem(k),setItem:(k,v)=>localStorage.setItem(k,v),removeItem:k=>localStorage.removeItem(k)},data=>{const w=createProjectWorkspace();w.restore(data);return w.active()?w.list().length:0;});
function scratchSnapshot(){commitSource();return {version:1,workspace:workspace.exportText(),projects:projectIds.map(id=>{const a=id===projectId?{sourceDocs,sourceActive,notes:$('notes').value,notesDirty}:projectArtifacts.get(id);return a?.sourceDocs?{documents:a.sourceDocs,active:a.sourceActive,notes:a.notes??'',notesDirty:Boolean(a.notesDirty)}:null;})};}
function scratchControls(message){const focused=document.activeElement;try{const enabled=scratchRecovery.enabled(),retained=scratchRecovery.retained()!==null;$('scratchEnable').disabled=enabled||retained;$('scratchCheckpoint').disabled=$('scratchStop').disabled=!enabled;$('scratchRestore').disabled=$('scratchDiscard').disabled=enabled||!retained;const state=message??(enabled?'Scratch checkpoint capture enabled.':retained?'Retained scratch checkpoint available.':'Scratch recovery off.');if($('scratchStatus').textContent!==state)$('scratchStatus').textContent=state;if(focused?.disabled&&focused.id?.startsWith('scratch')&&!$('scratchReview').open){const target=enabled?$('scratchCheckpoint'):retained?$('scratchRestore'):$('scratchEnable');target.focus({preventScroll:true});}}catch(e){for(const id of ['scratchEnable','scratchCheckpoint','scratchStop','scratchRestore','scratchDiscard'])$(id).disabled=true;$('scratchStatus').textContent='Scratch recovery unavailable.';}}
function checkpointScratch(){if(!scratchRecovery.enabled())return;try{scratchRecovery.save(scratchSnapshot());}catch(e){scratchRecovery.stop();scratchControls('Scratch capture stopped: '+e.message);}}
$('scratchEnable').onclick=()=>guard(()=>{if(!confirm('Retain configurations, local source text and notes in plaintext browser storage? Do not include passwords, secrets or restricted source. Other artifact types are not retained.'))return;try{scratchRecovery.enable(scratchSnapshot());}finally{scratchControls();}});
$('scratchCheckpoint').onclick=()=>{checkpointScratch();if(scratchRecovery.enabled())scratchControls('Scratch checkpoint retained.');};
$('scratchStop').onclick=()=>{checkpointScratch();scratchRecovery.stop();scratchControls();};
$('scratchDiscard').onclick=()=>guard(()=>{const raw=scratchRecovery.retained();if(raw!==null&&confirm('Permanently remove the retained local scratch checkpoint?'))scratchRecovery.discard(raw);scratchControls();});
let scratchCandidate=null;
$('scratchRestore').onclick=()=>guard(()=>{const raw=scratchRecovery.retained();if(raw===null)return;const saved=scratchRecovery.restore(raw),w=createProjectWorkspace();w.restore(saved.workspace);scratchCandidate={raw,owner:projectId,revision:generation};const rows=summarizeScratchCheckpoint(saved,w.list());table($('scratchReviewRows'),[t('project'),t('vehicle'),t('architecture'),'Source documents','Modified documents','Notes characters','Notes modified'],rows.map(p=>[p.name,p.kind,p.architecture,p.documents,p.dirtyDocuments,p.notesCharacters,p.notesDirty?'Yes':'No']));$('scratchReviewError').textContent='';$('scratchReview').showModal();$('scratchReviewCancel').focus();});
$('scratchReviewCancel').onclick=()=>$('scratchReview').close();
$('scratchReview').addEventListener('close',()=>{
 scratchCandidate=null;$('scratchReviewRows').replaceChildren();$('scratchReviewError').textContent='';
 const dialog=$('scratchReview'),target=$('scratchRestore'),focused=document.activeElement;
 // The native dialog already restores its opener. Do not steal focus if the
 // operator has moved to another control before the queued close event runs.
 if(!focused||focused===document.body||dialog.contains(focused)||(focused===target&&target.disabled))
  (target.disabled?$('workbench'):target).focus({preventScroll:true});
});
$('scratchReviewAccept').onclick=()=>{try{if(!scratchCandidate||scratchCandidate.owner!==projectId||scratchCandidate.revision!==generation)throw Error('Configuration changed during review; reopen the checkpoint.');const saved=scratchRecovery.restore(scratchCandidate.raw),w=createProjectWorkspace();w.restore(saved.workspace);if(!activateWorkspace(w,w.list().map(()=>crypto.randomUUID()),{retainCurrent:false,replaceAll:true,recoveredScratch:saved.projects})){ $('scratchReviewError').textContent='Restore declined; current configuration remains unchanged.';return;}scratchControls('Checkpoint restored; capture remains off. Review and export recovered work.');$('scratchReview').close();}catch(e){$('scratchReviewError').textContent=e.message;}};

let additionalEcus=[],detached=null,detachedLast=0,video=null,assetProvenance=null;let selected=project.snapshot().ecus[0]?.id??null,renderer=null,engine=createReferenceSimulation(project,{vehicleModel:'si-motion/1'}),observation=engine.snapshot(),timer=null,capture=null,capturing=false,lastCapture=null,trend=[],recording=null,trace=null,scenarioReport=null,sourceDirty=false,fileEpoch=0,assetBusy=false,hdriBusy=false;
let w2ux=null,w2UnitPrefs=readUnitPreferences((()=>{try{return localStorage;}catch{return null;}})());
// Intended: the latch is authoritative for displayed telemetry (#metrics, #hudSpeed, #livePlot, twin motion); `observation` is authoritative for execution (#simClock, #w2TimelineScrub) and keeps advancing while frozen.
const referenceDisplay=createPresentationLatch();
const liveReference=()=>({observation,trend});
const displayedReference=()=>referenceDisplay.read(liveReference());
function referenceDisplayControls(){const frozen=referenceDisplay.paused(),control=$('holdReferenceDisplay'),status=$('referenceDisplayState');control.setAttribute('aria-pressed',String(frozen));const message=frozen?t('a11yReferenceFrozen',{time:displayNumber(displayedReference().observation.clock.elapsedMs)}):t('a11yReferenceLive');if(status.textContent!==message)status.textContent=message;}
function toggleReferenceDisplay(){if(referenceDisplay.paused())referenceDisplay.resume();else referenceDisplay.pause(liveReference());$('liveSampleTable').replaceChildren();$('liveTableStatus').textContent='Display mode changed. Request a new sample table.';referenceDisplayControls();renderTelemetry();refreshDetached(true);}
$('holdReferenceDisplay').onclick=()=>guard(toggleReferenceDisplay);
$('ecuForm').querySelector('h3').textContent='Host ECU properties';
const twinInspector=text('section','');twinInspector.setAttribute('aria-label','Digital twin component inspector');$('selectedInfo').after(twinInspector);
const twinGraph=text('section','');twinGraph.setAttribute('aria-label','Engineering component relationships');$('architectureGraph').after(twinGraph);
const twin=mountTwin({graphRoot:twinGraph,root:$('engineeringHierarchy'),inspector:twinInspector,pick:id=>pick(id,true),download,guard,projectIdentity:()=>projectId,referenceLifecycle:inspectTwinLifecycle,changeReferenceLifecycle:changeTwinLifecycle,referenceObservation:inspectTwinObservation,openVehicle:()=>navigate('vehicle'),openTrace:async link=>{if(!trace)await $('loadTrace').onclick();if(!trace||trace.version!==link.revision)throw Error('Link revision does not match the loaded Studio register');const rows=trace.rows.filter(r=>link.kind==='requirement'?r.id===link.id:link.kind==='verification'?r.verificationId===link.id:r.evidenceInputs.includes(link.id));if(rows.length!==1)throw Error('Link unavailable or ambiguous in the controlled Studio register');navigate('requirements');$('traceFilter').value=rows[0].id;renderTrace();},visualize:spec=>{if(spec&&graphicsFailed)throw Error('3D unavailable; hierarchy remains available');if(spec)setWalkthrough(false);pendingAssembly=spec;renderer?.setEngineeringAssembly(spec);if(spec)$('twinModeLegend').textContent=spec.imported?'USER-SUPPLIED GEOMETRY · normalized display, not verified physical CAD or runtime evidence':'SCHEMATIC REFERENCE ASSEMBLY · not actual CAD or runtime evidence';else renderTwinOverlay(project.snapshot());}});
function stop(){if(timer!==null){clearInterval(timer);timer=null;}if(['running','paused'].includes(engine.status))observation=engine.stop();renderTelemetry();}
function finishCapture(){if(capturing&&capture){lastCapture=capture.export();captureDirty=true;if(capture.triggerWindow){capture.finishTrigger();lastTrigger=capture.triggerWindow();triggerDirty=true;}capturing=false;capture=null;}}
function resetModel(candidate=createReferenceSimulation(project,{vehicleModel:'si-motion/1'})){clearWorkflowReview();clearArtifactInventoryView();clearIntegratedReport();clearDiagnosticTrace();$('simCheckpointStatus').textContent='Reference session changed; previous checkpoint not attached.';clearVirtualEcuInventory();engineering.configurationChanged();development.invalidate();cancelScenario('Configuration changed');stop();finishCapture();engine.close();engine=candidate;observation=engine.snapshot();trend=[];referenceDisplay.invalidate();referenceDisplayControls();$('liveSampleTable').replaceChildren();$('liveTableStatus').textContent='Reference changed. Request a new sample table.';generation++;renderScenarioProfiles();draft.configurationChanged();assistant?.refreshScope();triggerCatalogGeneration=null;scenarioReport=null;scenarioBaseline=null;$('scenarioAssertionRows').replaceChildren();resetScenarioRegression();clearScenarioPackageReview();$('scenarioStatus').textContent='NOT RUN for current configuration';$('scenarioProgress').value=0;$('scenarioExport').disabled=true;$('scenarioResult').textContent='NOT RUN for current configuration';renderTelemetry();}
function mutate(fn,revert=()=>project.undo()){if(scenarioJob)throw Error('Cancel or finish the running synthetic scenario before editing configuration.');if(capturing||video||assetBusy)throw Error(t('finishRecordingEdit'));if(engine.status==='running')throw Error(t('pauseSimulationEdit'));fn();let next;try{next=createReferenceSimulation(project,{vehicleModel:'si-motion/1'});workspace.replace(serializeProject(project.snapshot()));}catch(e){next?.close();revert();throw Error('Configuration refused: '+e.message);}dirty=true;savedIds.delete(projectId);workspaceDirty=true;resetModel(next);renderProject();persistRecovery();}
let viewpoints=[],lastTrigger=null,triggerDirty=false,triggerCatalogGeneration=null,scenarioJob=null,scenarioDirty=false,scenarioAssertionsDirty=false,scenarioBaseline=null,scenarioRegression=null;
let scenarioProfiles=[],scenarioProfilesDirty=false,evidenceReferences=[],evidenceReferencesDirty=false,inspectedScenarioPackage=null,evidenceEpoch=0,integratedReport=null,integratedReportEpoch=0;
const defaultScenario='[{"steps":50,"throttle":0.65,"friction":1},{"steps":50,"brake":0.7,"friction":1}]';
function currentArtifacts(){commitSource();return {simulationInputs:readSimulationControls(),twin:twin.snapshot(),measurementTools:measurementTools.snapshot(),additionalEcus:additionalEcus.slice(),engineering:engineering.snapshot(),viewpoints:structuredClone(viewpoints),lastTrigger,triggerDirty,scenarioDefinition:$('scenarioDefinition').value,scenarioAssertions:$('scenarioAssertions').value,scenarioAssertionsDirty,scenarioDirty,scenarioProfiles:structuredClone(scenarioProfiles),scenarioProfilesDirty,evidenceReferences:structuredClone(evidenceReferences),evidenceReferencesDirty,sourceDocs:structuredClone(sourceDocs),sourceActive,sourceName:$('sourceName').value,sourceText:$('sourceText').value,sourceDirty,notes:$('notes').value,notesDirty,draft:draft.snapshot(),lastCapture,captureDirty,recording,comparison,calibration,calibrationOriginal,calibrationDirty,diagnosticModel,diagnosticInventory:structuredClone(diagnosticInventory)};}
let artifactInventory=null;
function collectArtifactInventory(){
 const a=currentArtifacts(),p=project.snapshot(),rows=[];
 const add=(id,label,payload,count)=>{if(payload!==null&&payload!==undefined)rows.push({id,label,payload,count});};
 add('configuration','Portable configuration',JSON.parse(serializeProject(p)),1);
 add('source','Scratch source documents',a.sourceDocs,a.sourceDocs.length);
 add('notes','Scratch notes',a.notes,a.notes.length);
 add('requirements','Local requirement draft',a.draft.draft,a.draft.draft.records.length);
 add('scenarios','Scenario profile definitions',a.scenarioProfiles.map(x=>x.profile),a.scenarioProfiles.length);
 add('evidence','Evidence reference metadata',a.evidenceReferences,a.evidenceReferences.length);
 add('diagnostics','Offline diagnostic reviews',a.diagnosticInventory.map(x=>x.review),a.diagnosticInventory.length);
 add('measurement','Admitted historical recording',a.recording,a.recording?.events.length??0);
 add('twin','Imported twin document',a.twin.imported,a.twin.imported?.nodes.length??0);
 return rows;
}
function clearArtifactInventoryView(){
 artifactInventory=null;$('artifactInventoryRows').replaceChildren();$('artifactInventoryExport').disabled=true;$('artifactInventoryStatus').textContent='Refresh inventory for the active project.';
}
$('artifactInventoryRefresh').onclick=()=>guard(()=>{
 clearArtifactInventoryView();const rows=collectArtifactInventory(),owner=projectId,stamp=JSON.stringify(rows);
 artifactInventory={owner,stamp,rows};
 table($('artifactInventoryRows'),['Artifact','Records / characters','Select'],rows.map(r=>{
  const check=document.createElement('input');check.type='checkbox';check.value=r.id;check.setAttribute('aria-label','Include '+r.label);return [r.label,r.count,check];
 }));
 $('artifactInventoryStatus').textContent=rows.length+' available artifact categories · explicit selection required.';
 $('artifactInventoryExport').disabled=false;
});
$('artifactInventoryExport').onclick=()=>guard(()=>{
 const a=artifactInventory;if(!a||a.owner!==projectId||a.stamp!==JSON.stringify(collectArtifactInventory())){clearArtifactInventoryView();throw Error('Artifact inventory changed; refresh.');}
 const ids=new Set([...$('artifactInventoryRows').querySelectorAll('input:checked')].map(e=>e.value)),selected=a.rows.filter(r=>ids.has(r.id));
 if(!selected.length)throw Error('Select at least one artifact.');
 const payload=json({schema:'zarc.studio.selected-artifacts/1',scope:'LOCAL_PLAINTEXT_EXPORT',artifacts:selected.map(({id,payload})=>({id,payload})),acceptance:'NOT RUN'});
 if(new TextEncoder().encode(payload).length>32000000)throw Error('Selected artifact export exceeds 32 MB; choose fewer artifacts.');
 if(confirm('Export selected local artifacts as plaintext? Source, notes and observations may contain confidential information.'))download('zarc-selected-project-artifacts.json',payload);
});
const PORTABLE_SESSION_LIMIT=32000000;
let portableSessionCandidate=null;
function inspectScratchWorkspace(raw){const w=createProjectWorkspace();w.restore(raw);return w.active()?w.list().length:0;}
function portableDiagnostic(review){
 if(!review)return null;
 return buildReviewModel(parseDatasetText(JSON.stringify({schema:'zarc-studio.synthetic-diagnostics/1',origin:review.origin,datasetId:review.datasetId,ecus:review.inventory,definitions:review.definitions,faults:review.faults.map(f=>({id:f.id,ecu:f.ecu,code:f.code,state:f.state,freezeFrame:f.freezeFrame})),messages:review.messages})));
}
function portableEvidenceReference(e){
 if(!e||!['LOCAL_SYNTHETIC_RUN','INSPECTED_REGRESSION_REVIEW'].includes(e.kind)||!/^[a-f0-9]{64}$/.test(e.sha256??'')||!/^[a-f0-9]{64}$/.test(e.configurationSha256??'')||!Number.isSafeInteger(e.bytes)||e.bytes<1||e.bytes>72000000)throw Error('Invalid portable evidence digest reference.');
 return {kind:e.kind,sha256:e.sha256,bytes:e.bytes,configurationSha256:e.configurationSha256,encoding:'UTF-8 serialized local JSON record, not original imported bytes',authentication:'NOT VERIFIED',acceptance:'NOT RUN'};
}
function portableSessionDocument(){
 const scratch=validateScratchCheckpoint(scratchSnapshot(),inspectScratchWorkspace),active=currentArtifacts();
 return {schema:'zarc.studio.portable-session/1',scratch,artifacts:projectIds.map(id=>{
  const a=id===projectId?active:projectArtifacts.get(id);
  return {draft:a?.draft?.draft??null,scenarioProfiles:(a?.scenarioProfiles??[]).map(x=>x.profile),evidenceReferences:(a?.evidenceReferences??[]).map(portableEvidenceReference),diagnosticReviews:(a?.diagnosticInventory??[]).map(x=>x.review),recording:a?.recording??null,twin:a?.twin?.imported??null};
 })};
}
function admitPortableSession(raw){
 const value=JSON.parse(raw);
 const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(',');
 if(!exact(value,['schema','scratch','artifacts'])||value.schema!=='zarc.studio.portable-session/1')throw Error('Unsupported portable session.');
 const scratch=validateScratchCheckpoint(value.scratch,inspectScratchWorkspace),w=createProjectWorkspace();w.restore(scratch.workspace);
 if(!Array.isArray(value.artifacts)||value.artifacts.length!==scratch.projects.length)throw Error('Session artifact count differs from configuration count.');
 const artifacts=value.artifacts.map((a,i)=>{
  if(!exact(a,['draft','scenarioProfiles','evidenceReferences','diagnosticReviews','recording','twin'])||!Array.isArray(a.scenarioProfiles)||a.scenarioProfiles.length>16||!Array.isArray(a.evidenceReferences)||a.evidenceReferences.length>32||!Array.isArray(a.diagnosticReviews)||a.diagnosticReviews.length>5)throw Error('Invalid session artifact fields or limits.');
  const local=scratch.projects[i],docs=local?.documents;
  if(docs&&new Set(docs.map(d=>d.name)).size!==docs.length)throw Error('Duplicate scratch document names.');
  if(docs?.some(d=>!d.name.trim()||/[\\/]/.test(d.name)||/[\u0000-\u001f\u007f]/.test(d.name)||d.name==='.'||d.name==='..'))throw Error('Invalid scratch document name.');
  const draftValue=a.draft===null?null:importDraftJSON(JSON.stringify(a.draft));
  const profiles=a.scenarioProfiles.map(profile=>({id:crypto.randomUUID(),profile:validateScenarioProfile(profile),exported:false}));
  const refs=a.evidenceReferences.map(e=>({id:crypto.randomUUID(),...portableEvidenceReference(e),configurationMatchesAtRetention:null,provenance:{integrity:'IMPORTED_REFERENCE_ONLY',execution:'NOT VERIFIED'}}));
  const diagnostics=a.diagnosticReviews.map(review=>({id:crypto.randomUUID(),review:portableDiagnostic(review)}));
  if(diagnostics.some(e=>!e.review))throw Error('Missing diagnostic review.');
  const source=local?{sourceDocs:docs,sourceActive:local.active,sourceName:docs[local.active].name,sourceText:docs[local.active].text,sourceDirty:true,notes:local.notes,notesDirty:true}:{};
  return {...source,draft:draftValue?{draft:draftValue,dirty:true}:null,scenarioProfiles:profiles,scenarioProfilesDirty:profiles.length>0,evidenceReferences:refs,evidenceReferencesDirty:refs.length>0,diagnosticInventory:diagnostics,diagnosticModel:diagnostics[0]?.review??null,recording:a.recording===null?null:importMeasurementJSON(JSON.stringify(a.recording)),twin:a.twin===null?null:{imported:parsePortableTwin(JSON.stringify(a.twin)).document(),dirty:true}};
 });
 return {w,artifacts};
}
function clearPortableSession(message='No session inspected.'){
 portableSessionCandidate=null;$('portableSessionRows').replaceChildren();$('portableSessionApply').disabled=$('portableSessionCancel').disabled=true;$('portableSessionStatus').textContent=message;
}
$('portableSessionExport').onclick=()=>guard(()=>{
 const value=portableSessionDocument(),raw=json(value);
 if(new TextEncoder().encode(raw).length>PORTABLE_SESSION_LIMIT)throw Error('Portable session exceeds 32 MB; export individual artifacts instead.');
 if(confirm('Export all supported open-project records as plaintext? Source, notes and observations may contain confidential information. Unsupported artifacts and active operations are excluded.'))download('zarc-portable-session.json',raw);
});
onFile('portableSessionImport',PORTABLE_SESSION_LIMIT,data=>{
 clearPortableSession();if(new TextEncoder().encode(data).length>PORTABLE_SESSION_LIMIT)throw Error('Session exceeds 32 MB.');
 const next=admitPortableSession(data);
 portableSessionCandidate={...next,owner:projectId,revision:generation,before:JSON.stringify(portableSessionDocument())};
 table($('portableSessionRows'),[t('project'),'Source documents',t('requirements'),'Scenario profiles','Evidence references','Diagnostic reviews','Recording','Twin'],next.w.list().map((p,i)=>{const a=next.artifacts[i];return [p.name,a.sourceDocs?.length??0,a.draft?.draft.records.length??0,a.scenarioProfiles.length,a.evidenceReferences.length,a.diagnosticInventory.length,a.recording?'Present':'None',a.twin?'Present':'None'];}));
 $('portableSessionStatus').textContent='Validated supported portable records. Restore replaces current open projects; unsupported state is excluded.';
 $('portableSessionApply').disabled=$('portableSessionCancel').disabled=false;
});
$('portableSessionCancel').onclick=()=>clearPortableSession();
$('portableSessionApply').onclick=()=>guard(()=>{
 const c=portableSessionCandidate;
 if(!c||c.owner!==projectId||c.revision!==generation||c.before!==JSON.stringify(portableSessionDocument()))throw Error('Current session changed; reopen the session preview.');
 if(!confirm('Replace all open configurations and local artifacts with this inspected session? Export any required current work first. No native storage write or active process restoration.'))return;
 if(activateWorkspace(c.w,c.w.list().map(()=>crypto.randomUUID()),{retainCurrent:false,replaceAll:true,recoveredArtifacts:c.artifacts})){clearPortableSession('Portable session restored. Imported records require review; acceptance NOT RUN.');}
});
/* Session state that workspace storage does not retain. The categories, wording and
   order come from the single declaration in lab/project.mjs; each flag below is a
   change the running application genuinely observes, never an assumed one.
   SESSION_LOSS_KEYS is the set whose loss an explicit close or switch can cause, and
   is exactly the coverage the unload guard has always had. */
const SESSION_LOSS_KEYS=Object.freeze(['projectConfiguration','scratchSourceDocuments','projectNotes','otherProjectScratch','signalCaptures','triggerWindows','calibrationDocuments','scenarioDefinitions','measurementToolState','requirementsDrafts','engineeringAnnotations','twinWorkingModel','mediaRecordings','activeOperations']);
function layoutRetained(){try{return currentLayoutRecovery.enabled()||namedLayouts.length>0}catch{return false}}
function sessionStateFlags(){commitSource();let otherScratch=false;for(const [id,a] of projectArtifacts.entries())if(id!==projectId&&hasScratch(a)){otherScratch=true;break;}
 return {projectConfiguration:dirty||workspaceDirty,scratchSourceDocuments:sourceDirty||sourceDocs.some(d=>d.dirty),projectNotes:notesDirty,otherProjectScratch:otherScratch,
  measurementRecordings:Boolean(recording),signalCaptures:captureDirty,triggerWindows:triggerDirty,calibrationDocuments:calibrationDirty,
  scenarioDefinitions:scenarioDirty||scenarioAssertionsDirty||scenarioProfilesDirty||evidenceReferencesDirty,measurementToolState:measurementTools.dirty(),requirementsDrafts:draft.dirty(),
  engineeringAnnotations:engineering.dirty(),twinWorkingModel:twin.dirty(),viewpoints:viewpoints.length>0,mediaRecordings:Boolean(video),
  activeOperations:Boolean(scenarioJob)||capturing||development.active()||engineering.active(),presentationLayout:!layoutRetained()};}
function unsavedSessionState({forLoss=false}={}){const flags=sessionStateFlags();return describeUnsavedSessionState(Object.keys(flags).filter(key=>flags[key]&&(!forLoss||SESSION_LOSS_KEYS.includes(key))))}
function hasUnsavedSessionState(){return unsavedSessionState({forLoss:true}).keys.length>0}
function sessionRiskNotice(){const state=unsavedSessionState({forLoss:true});return state.keys.length?'At risk in this session: '+state.labels.join(', ')+'.':'Nothing unsaved is at risk in this session.'}
function renderSessionStateWarning(){
 const warning=$('sessionScopeWarning'),message=unsavedSessionState().message;
 if(warning.textContent!==message)warning.textContent=message;
 const scope=$('persistenceScope'),statement=workspaceScopeStatement();
 if(scope.textContent!==statement)scope.textContent=statement;
}
function restoreArtifacts(a){clearWorkflowReview();clearPortableSession();clearArtifactInventoryView();clearIntegratedReport();restoreSimulationControls(a?.simulationInputs);tablePages=new WeakMap();tableVirtualModes=new WeakSet();tableVirtualViews=new WeakMap();clearInspectedGeometry();$('mediaDescription').value='';clearMediaCompanion();twin.restore(a?.twin);stopVideo();renderer?.cancelAsset();if(['local-hdri','bundled-studio'].includes(renderer?.stats().environmentMode)||hdriBusy){try{renderer.setEnvironment('ldr');$('environmentMode').value='ldr';}catch{}}$('hdriSource').value='';$('hdriLicense').value='';$('hdriAttribution').value='';assetProvenance=null;$('assetSource').value='';$('assetLicense').value='';$('assetAttribution').value='';renderAssetProvenance();additionalEcus=a?.additionalEcus??[];lastTrigger=a?.lastTrigger??null;triggerDirty=a?.triggerDirty??false;scenarioDirty=a?.scenarioDirty??false;scenarioProfiles=structuredClone(a?.scenarioProfiles??[]);scenarioProfilesDirty=a?.scenarioProfilesDirty===true;evidenceEpoch++;evidenceReferences=structuredClone(a?.evidenceReferences??[]);evidenceReferencesDirty=a?.evidenceReferencesDirty===true;inspectedScenarioPackage=null;renderEvidenceReferences();renderScenarioProfiles();$('scenarioDefinition').value=a?.scenarioDefinition??defaultScenario;$('scenarioAssertions').value=a?.scenarioAssertions??'[]';clearScenarioFieldError('scenarioAssertions');clearScenarioFieldError('scenarioDefinition');scenarioAssertionsDirty=a?.scenarioAssertionsDirty??false;$('scenario').value='acceleration';$('triggerEnabled').checked=false;triggerCatalogGeneration=null;viewpoints=a?.viewpoints??[];refreshViewpoints();$('anchorResult').textContent='No distance calculated.';if(renderer){renderer.setSection('off',0);renderer.setGroup('');renderer.setOrbit(false);setWalkthrough(false);$('sectionAxis').value='off';$('geometryGroup').value='';$('orbitCamera').setAttribute('aria-pressed','false');$('orbitCamera').textContent=t('orbitPreview');}sourceDirty=a?.sourceDirty??false;sourceDocs=a?.sourceDocs?structuredClone(a.sourceDocs):[{name:a?.sourceName??'main.c',text:a?.sourceText??'',dirty:a?.sourceDirty??false}];sourceActive=a?.sourceActive??0;notesDirty=a?.notesDirty??false;captureDirty=a?.captureDirty??false;calibrationDirty=a?.calibrationDirty??false;$('sourceName').value=a?.sourceName??'main.c';$('sourceText').value=a?.sourceText??'';$('notes').value=a?.notes??'';$('sourceResults').textContent='';$('compilerLog').value='';$('compilerResult').textContent='';clearCompilerNavigation();invalidateSourceTools();sourcePosition();renderSourceDocs();draft.restore(a?.draft);lastCapture=a?.lastCapture??null;comparison=a?.comparison??null;calibration=a?.calibration??null;calibrationOriginal=a?.calibrationOriginal??null;advancedResult=null;$('advancedResult').textContent='No analysis.';$('advancedExport').disabled=true;
 measurementTools.restore(null,null);recording=null;resetMeasurementCatalog();recordedSeries.clear();cursorQuery=null;clearSamplePages();opts('overlaySignal',[]);$('overlaySummary').replaceChildren();$('histogramRows').replaceChildren();clearEventReplay();clearCampaign();seriesCache=null;analysisKey=null;statsCache=null;analysisResult=null;windowRange=null;opts('recordedSignal',[]);$('recordedRows').replaceChildren();opts('derivedSignal',[]);replayIndex=0;replayControls();$('cursorResult').replaceChildren();$('signalStats').replaceChildren();$('recordingInfo').textContent='No recording loaded in this project.';clearMeasurementViews();for(const id of ['measurementExport','measurementJson','analysisExport','applyWindow','resetWindow','cursorA','cursorB'])$(id).disabled=true;chart($('recordedPlot'),[]);resetComparison();if(a?.recording){installRecording(a.recording);measurementTools.restore(a.recording,a.measurementTools);if(visiblePage('measurement'))drawRecorded();}
 opts('calibrationParam',(calibration?.parameters??[]).map(p=>[p.id,p.id+' ('+p.unit+')']));$('calibrationExport').disabled=!calibration;$('calibrationRows').replaceChildren();$('calibrationStatus').textContent='No calibration dataset.';renderCalibration();
 engineering.restore(a?.engineering);development.invalidate();diagnosticModel=a?.diagnosticModel??null;diagnosticInventory=Array.isArray(a?.diagnosticInventory)?structuredClone(a.diagnosticInventory):diagnosticModel?[{id:crypto.randomUUID(),review:diagnosticModel}]:[];diagSession=null;diagEnvironment=null;$('diagSessionResult').textContent='No request issued.';renderDiagnosticSession();renderDiagnostics();stopReplay();renderer?.clearAsset();$('assetInfo').textContent='Reference geometry. No measured vehicle model.';}
function ensureTransition({stored=false}={}){if(scenarioJob)throw Error('Cancel or finish the running synthetic scenario before switching projects.');if(capturing||video)throw Error(t('stopRecordingSwitch'));if(draft.busy())throw Error('Finish the local requirements storage request first.');if(assetBusy)throw Error(t('waitAsset'));if(development.active())throw Error('Finish or explicitly close the native development operation before switching.');if(!stored&&projectServices.busy())throw Error('Finish the current storage or build request before switching.');if(['running','paused'].includes(engine.status)&&!confirm(t('confirmSwitch')))return false;return true;}
function activateWorkspace(next,ids,{stored=false,retainCurrent=true,replaceAll=false,removeId=null,recoveredScratch=null,recoveredArtifacts=null}={}){if(!ensureTransition({stored}))return false;const selectedIndex=next.selected(),config=next.active();if(!config)throw Error('A workspace must contain an active project.');const candidate=new Project(config),nextEngine=createReferenceSimulation(candidate,{vehicleModel:'si-motion/1'});
 if(retainCurrent)projectArtifacts.set(projectId,currentArtifacts());else projectArtifacts.delete(projectId);
 if(replaceAll){projectArtifacts.clear();savedIds.clear();workspaceId=crypto.randomUUID();if(recoveredArtifacts)for(const [i,a] of recoveredArtifacts.entries())projectArtifacts.set(ids[i],a);if(recoveredScratch)for(const [i,a] of recoveredScratch.entries()){if(a){const d=a.documents[a.active];projectArtifacts.set(ids[i],{sourceDocs:a.documents,sourceActive:a.active,sourceName:d.name,sourceText:d.text,sourceDirty:d.dirty,notes:a.notes,notesDirty:a.notesDirty});}}}
 if(removeId){projectArtifacts.delete(removeId);savedIds.delete(removeId);}
 stop();fileEpoch++;if(!stored)projectServices.invalidate();workspace=next;projectIds=ids;project=candidate;projectId=ids[selectedIndex];if(stored)savedIds.add(projectId);dirty=!savedIds.has(projectId);workspaceDirty=true;selected=config.ecus[0]?.id??null;restoreArtifacts(projectArtifacts.get(projectId));resetModel(nextEngine);renderProject();persistRecovery();return true;}
function workspaceClone(){const w=createProjectWorkspace();w.restore(workspace.exportText());return w;}
function switchProject(next,{stored=false}={}){const w=workspaceClone(),ids=projectIds.slice();if(stored){if(hasScratch(currentArtifacts())&&!confirm(t('confirmReplaceProject')+' '+sessionRiskNotice()))throw Error('Stored project replacement declined.');w.replace(serializeProject(next));const old=projectId;ids[w.selected()]=crypto.randomUUID();return activateWorkspace(w,ids,{stored:true,retainCurrent:false,removeId:old});}w.add(serializeProject(next));ids.push(crypto.randomUUID());return activateWorkspace(w,ids);}
function selectProject(index){if(index===workspace.selected())return true;const w=workspaceClone();w.select(index);return activateWorkspace(w,projectIds.slice());}
function renderWorkspace(){const list=workspace.list();opts('activeProject',list.map(p=>[String(p.index),p.name+' · '+p.kind]));$('activeProject').value=String(workspace.selected());$('projectClose').disabled=list.length<=1;table($('workspaceList'),[t('project'),t('vehicle'),t('architecture'),'State'],list.map(p=>[p.index===workspace.selected()?p.name:button(p.name,()=>selectProject(p.index)),p.kind,p.architecture,(p.index===workspace.selected()?'Active · ':'')+(savedIds.has(projectIds[p.index])?'Configuration retained':'Not exported')]));}
function recoveryControls(message){try{const enabled=recovery.enabled(),retained=recovery.retained()!==null;$('recoveryEnable').disabled=enabled||retained;$('recoveryStop').disabled=!enabled;$('recoveryRestore').disabled=enabled||!retained;$('recoveryDiscard').disabled=enabled||!retained;$('recoveryStatus').textContent=message??(enabled?'Recovery on · configurations only.':retained?t('helpRecovery')+' — '+actionLabel('recoveryRestore','restoreRetainedCopy')+'. ':t('helpRecovery')+' — '+actionLabel('recoveryEnable','enableRecovery')+'. ');}catch(e){for(const id of ['recoveryEnable','recoveryStop','recoveryRestore','recoveryDiscard'])$(id).disabled=true;$('recoveryStatus').textContent='Local recovery unavailable: '+e.message;}}
function persistRecovery(){try{if(recovery.enabled())recovery.save(workspace.exportText());recoveryControls();}catch(e){recoveryControls('Recovery stopped: '+e.message);}checkpointScratch();}
const REVISION_HISTORY_KEY='zarc.studio.configuration-history/1',REVISION_HISTORY_LIMIT=2000000;
let revisionHistoryRaw=null,revisionHistoryRows=[],revisionHistoryInspected=false,revisionHistoryBusy=false;
function readRevisionHistory(){
 const raw=localStorage.getItem(REVISION_HISTORY_KEY);if(raw===null)return {raw,rows:[]};
 if(raw.length>REVISION_HISTORY_LIMIT||new TextEncoder().encode(raw).length>REVISION_HISTORY_LIMIT)throw Error('Retained history exceeds limit.');
 const v=JSON.parse(raw);
 if(!v||Object.keys(v).sort().join(',')!=='revisions,schema'||v.schema!=='zarc.studio.configuration-history/1'||!Array.isArray(v.revisions)||v.revisions.length>5)throw Error('Invalid retained revision history.');
 const seen=new Set(),rows=v.revisions.map(r=>{
  if(!r||Object.keys(r).sort().join(',')!=='capturedAt,sha256,workspace'||typeof r.capturedAt!=='string'||r.capturedAt.length>32||!Number.isFinite(Date.parse(r.capturedAt))||typeof r.workspace!=='string'||!/^[a-f0-9]{64}$/.test(r.sha256??'')||seen.has(r.sha256))throw Error('Invalid or duplicate revision metadata.');
  const w=createProjectWorkspace();w.restore(r.workspace);if(!w.active()||w.exportText()!==r.workspace)throw Error('Invalid canonical checkpoint workspace.');
  seen.add(r.sha256);return r;
 });
 return {raw,rows};
}
function renderRevisionHistory(){
 const select=$('revisionHistorySelect'),prior=select.value;
 select.replaceChildren(...revisionHistoryRows.map(r=>new Option(r.capturedAt+' · '+r.sha256.slice(0,12),r.sha256)));
 if(revisionHistoryRows.some(r=>r.sha256===prior))select.value=prior;
 for(const id of ['revisionHistorySelect','revisionHistoryRestore','revisionHistoryExport','revisionHistoryRemove'])$(id).disabled=revisionHistoryBusy||!revisionHistoryInspected||!revisionHistoryRows.length;
 $('revisionHistoryCapture').disabled=revisionHistoryBusy;$('revisionHistoryRefresh').disabled=revisionHistoryBusy;
}
function inspectRevisionHistory(){
 revisionHistoryInspected=false;revisionHistoryRows=[];revisionHistoryRaw=null;renderRevisionHistory();
 const {raw,rows}=readRevisionHistory();revisionHistoryRaw=raw;revisionHistoryRows=rows;revisionHistoryInspected=true;renderRevisionHistory();
 $('revisionHistoryStatus').textContent=(rows.length?rows.length+' / 5 retained configuration checkpoints. Digests checked before use.':'No checkpoint retained yet · '+actionLabel('revisionHistoryCapture','revisionHistoryCapture')+' · '+t('reviewHistory'));
}
function commitRevisionHistory(expected,rows){
 if(rows.length>5)throw Error('History is full; remove a checkpoint explicitly.');
 const raw=rows.length?JSON.stringify({schema:'zarc.studio.configuration-history/1',revisions:rows}):null;
 if(raw!==null&&new TextEncoder().encode(raw).length>REVISION_HISTORY_LIMIT)throw Error('History exceeds 2 MB; export and remove a checkpoint.');
 if(localStorage.getItem(REVISION_HISTORY_KEY)!==expected)throw Error('History changed elsewhere; inspect again before writing.');
 if(raw===null)localStorage.removeItem(REVISION_HISTORY_KEY);else localStorage.setItem(REVISION_HISTORY_KEY,raw);
 inspectRevisionHistory();
}
const historyAction=fn=>()=>guard(async()=>{
 if(revisionHistoryBusy)return;revisionHistoryBusy=true;renderRevisionHistory();
 try{await fn();}finally{revisionHistoryBusy=false;renderRevisionHistory();}
});
$('revisionHistoryRefresh').onclick=historyAction(inspectRevisionHistory);
$('revisionHistoryCapture').onclick=historyAction(async()=>{
 const submitted=workspace.exportText(),owner=workspaceId,revision=generation,{raw,rows}=readRevisionHistory();
 const digest=await evidenceDigest(submitted);
 if(owner!==workspaceId||revision!==generation||submitted!==workspace.exportText())throw Error('Open configuration collection changed; capture again.');
 if(rows.some(r=>r.sha256===digest.sha256)){inspectRevisionHistory();$('revisionHistoryStatus').textContent='Exact configuration checkpoint already retained.';return;}
 if(!confirm('Retain this configuration collection in plaintext local browser storage? No scratch source, notes or observations are included.'))return;
 commitRevisionHistory(raw,[...rows,{capturedAt:new Date().toISOString(),sha256:digest.sha256,workspace:submitted}]);
});
async function checkedHistorySelection(){
 const key=$('revisionHistorySelect').value,expected=revisionHistoryRaw;
 const current=readRevisionHistory();if(!revisionHistoryInspected||current.raw!==expected)throw Error('History changed; inspect again.');
 const row=current.rows.find(r=>r.sha256===key);if(!row)throw Error('Select a retained checkpoint.');
 if((await evidenceDigest(row.workspace)).sha256!==row.sha256||localStorage.getItem(REVISION_HISTORY_KEY)!==expected||$('revisionHistorySelect').value!==key)throw Error('Checkpoint digest mismatch or selection changed.');
 return {row,expected,rows:current.rows};
}
$('revisionHistoryRestore').onclick=historyAction(async()=>{
 const owner=workspaceId,revision=generation,before=workspace.exportText(),{row}=await checkedHistorySelection();
 if(owner!==workspaceId||revision!==generation||before!==workspace.exportText())throw Error('Current workspace changed; reopen checkpoint.');
 if(!confirm('Restore the selected configuration checkpoint into the open workspace? Current local scratch and unsupported session artifacts are not included. Export required work first.'))return;
 if(installWorkspace(row.workspace))$('revisionHistoryStatus').textContent='Checkpoint configuration restored; no disk write. Scratch artifacts are not restored.';
});
$('revisionHistoryExport').onclick=historyAction(async()=>{const {row}=await checkedHistorySelection();download('zarc-workspace-'+row.sha256.slice(0,12)+'.json',row.workspace);});
$('revisionHistoryRemove').onclick=historyAction(async()=>{
 const {row,expected,rows}=await checkedHistorySelection();
 if(confirm('Remove this retained local configuration checkpoint? Export first if needed.'))commitRevisionHistory(expected,rows.filter(r=>r.sha256!==row.sha256));
});
function installWorkspace(data){const w=createProjectWorkspace();w.restore(data);if(!w.active())throw Error('Imported workspace has no active project.');if((workspaceDirty||hasScratch(currentArtifacts())||[...projectArtifacts.values()].some(hasScratch))&&!confirm('Replace open configurations and local scratch work? '+sessionRiskNotice()+' Export any work you need first.'))return false;return activateWorkspace(w,w.list().map(()=>crypto.randomUUID()),{retainCurrent:false,replaceAll:true});}
$('activeProject').onchange=()=>guard(()=>{try{selectProject(Number($('activeProject').value));}finally{$('activeProject').value=String(workspace.selected());}});
$('workspaceExport').onclick=()=>guard(()=>{download('zarc-workspace.json',workspace.exportText());savedIds=new Set(projectIds);workspaceDirty=false;dirty=false;renderProject();notify('Workspace configurations exported; scratch documents are separate.');});
$('projectClose').onclick=()=>guard(()=>{if(workspace.list().length<=1)return;const id=projectId;if((dirty||hasScratch(currentArtifacts()))&&!confirm(t('confirmCloseProject')+' '+sessionRiskNotice()))return;const w=workspaceClone(),ids=projectIds.slice();ids.splice(w.selected(),1);w.close();activateWorkspace(w,ids,{retainCurrent:false,removeId:id});});
$('recoveryEnable').onclick=()=>guard(()=>{if(!confirm(t('confirmRecovery')))return;recovery.enable(workspace.exportText());recoveryControls();});
$('recoveryStop').onclick=()=>guard(()=>{recovery.stop();recoveryControls();});
$('recoveryRestore').onclick=()=>guard(()=>{const retained=recovery.retained();if(retained!==null)installWorkspace(recovery.restore(retained));recoveryControls();});
$('recoveryDiscard').onclick=()=>guard(()=>{const retained=recovery.retained();if(retained!==null&&confirm(t('confirmDeleteRecovery')))recovery.discard(retained);recoveryControls();});
let graphPage=0,graphProject=null,graphKey=null;
function renderGraph(p,{followSelection=false}={}){if(graphProject!==projectId){graphProject=projectId;graphPage=0;graphKey=null;followSelection=true;}if(followSelection){const i=p.ecus.findIndex(e=>e.id===selected);if(i>=0)graphPage=Math.floor(i/32);}const window=accessibleSamplePage(p.ecus,graphPage,32);graphPage=window.page;const root=$('architectureGraph'),layer=$('architectureGraphLayer').value,links=filterDeclaredLinks(p.links,layer),key=JSON.stringify([projectId,graphPage,layer,p.ecus.map(e=>[e.id,e.name,e.enabled]),links]);$('architectureGraphStatus').textContent=links.length+' declared '+(layer==='power'?'electrical':layer==='network'?'network':'network/electrical')+' connections; selected layer only.';if(key===graphKey&&root.querySelector('svg')){for(const g of root.querySelectorAll('[data-ecu-id]')){const active=g.dataset.ecuId===selected;g.classList.toggle('selected',active);g.setAttribute('aria-pressed',String(active));}return;}const ns='http://www.w3.org/2000/svg',node=(name,attrs={})=>{const el=document.createElementNS(ns,name);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;};const shown=window.rows,cols=Math.min(4,Math.max(1,shown.length)),rows=Math.ceil(shown.length/cols),width=cols*144+20,height=Math.max(100,rows*90+18),svg=node('svg',{viewBox:'0 0 '+width+' '+height,role:'group','aria-label':'Declared connections and ECU selection'}),positions=new Map(shown.map((e,i)=>[e.id,[82+i%cols*144,48+Math.floor(i/cols)*90]]));let crossing=0;for(const l of links){const a=positions.get(l.from),b=positions.get(l.to);if(Boolean(a)!==Boolean(b))crossing++;if(a&&b)svg.append(node('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],class:'edge'+(l.kind==='power'?' power':'')}));}for(const e of shown){const [x,y]=positions.get(e.id),g=node('g',{class:'node'+(e.id===selected?' selected':'')+(!e.enabled?' disabled':''),tabindex:0,role:'button','data-ecu-id':e.id,'aria-label':e.name+' · '+e.id+' · '+(e.enabled?'Enabled':'Disabled'),'aria-pressed':String(e.id===selected)});g.append(node('rect',{x:x-63,y:y-23,width:126,height:46,rx:9}));const label=node('text',{x,y:y-2,'text-anchor':'middle'});label.textContent=e.name.length>19?e.name.slice(0,17)+'…':e.name;const id=node('text',{x,y:y+13,'text-anchor':'middle'});id.textContent=e.id.length>18?e.id.slice(0,16)+'…':e.id;g.append(label,id);g.addEventListener('click',()=>pick(e.id));g.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();pick(e.id);}});svg.append(g);}root.replaceChildren(svg);graphKey=key;if(window.count>32){const nav=text('div','','view-tools'),status=text('p',(window.start+1)+'–'+window.end+' of '+window.count+' ECUs · '+crossing+' links to other graph pages. Complete connections remain in the table.','hint');status.setAttribute('role','status');const move=delta=>{graphPage+=delta;renderGraph(project.snapshot());const target=root.querySelector(delta<0?'[data-graph-previous]':'[data-graph-next]');(target?.disabled?root.querySelector('[data-ecu-id]'):target)?.focus();};const previous=button('Previous graph page',()=>move(-1)),next=button('Next graph page',()=>move(1));previous.dataset.graphPrevious='';next.dataset.graphNext='';previous.disabled=!window.hasPrevious;next.disabled=!window.hasNext;nav.append(previous,next);root.append(status,nav);}}
$('architectureGraphLayer').onchange=()=>renderGraph(project.snapshot());
function inspectTwinLifecycle(scope,host){
 if(scope?.datasetId!==projectId||scope.revision!==String(generation))throw Error('Reference hierarchy changed; refresh selection.');
 const p=project.snapshot(),e=p.ecus.find(x=>x.id===host);
 if(!e)throw Error('Virtual ECU no longer in configuration.');
 const available=availability(p),services=p.services.filter(s=>s.ecu===host);
 return {host:e.id,name:e.name,enabled:e.enabled,configuration:serializeProject(p),services:services.map(s=>({id:s.id,name:s.name,available:available[s.id]===true})),scope:'DECLARED_SYNTHETIC_CONFIGURATION'};
}
function inspectTwinObservation(scope,host,nodeId){
 const state=inspectTwinLifecycle(scope,host),r=recording,key=$('recordedSignal').value,time=Number($('cursorA').value);
 if(!r||!key||$('cursorA').disabled||!Number.isSafeInteger(time)||time<0)throw Error('Open a matching reference recording and select a signal and cursor A time in Measurement Studio.');
 if(r.identity.mode!=='synthetic'||r.identity.providerId!==REFERENCE_DESCRIPTOR.id||r.identity.workspaceId!==workspaceId||r.identity.projectId!==projectId||r.identity.sessionGeneration!==generation)throw Error('Recording is not bound to this exact synthetic project session. No historical-to-current mapping inferred.');
 const p=project.snapshot(),series=signalSeries(r,key),d=series.definition;
 const candidates=p.services.filter(s=>s.ecu===host&&s.signal===d.localId&&s.unit===d.unit);
 if(d.namespace!=='zarc.reference'||d.sourceId!==host||d.clockDomain!=='simulation'||candidates.length!==1)throw Error('Selected recording signal does not match an exact declared service on this virtual host.');
 const service=candidates[0],serviceNode='service:'+encodeURIComponent(service.id),ecuNode='ecu:'+encodeURIComponent(host);
 if(![ecuNode,serviceNode,serviceNode+'/signal',serviceNode+'/interface'].includes(nodeId))throw Error('No declared direct signal relationship for this component; select its virtual ECU or matching service.');
 const points=series.points.filter(point=>point.timestamp.timeMs===time);
 if(points.length!==1)throw Error(points.length?'Multiple retained observations at cursor time; choose an unambiguous exact timestamp.':'No retained observation at cursor A; no interpolation or last-value inference.');
 const point=points[0];
 return {schema:'zarc.studio.twin-retained-observation/1',scope:'LOCAL_SYNTHETIC_HISTORICAL_OBSERVATION',component:{datasetId:scope.datasetId,revision:scope.revision,id:nodeId,host:state.host,service:service.id},identity:series.identity,provenance:series.provenance,definition:d,observation:{sequence:point.sequence,timestamp:point.timestamp,quality:point.quality,value:point.quality==='valid'?point.value:null},binding:'Exact declared host, service signal, unit and session identity; retained timestamp only',sourceAuthentication:'NOT VERIFIED',acceptance:'NOT RUN'};
}
function changeTwinLifecycle(scope,expected){
 const observed=inspectTwinLifecycle(scope,expected.host);
 if(observed.configuration!==expected.configuration||observed.enabled!==expected.enabled)throw Error('Virtual configuration changed; refresh before editing.');
 if(engine.status==='running'||capturing||scenarioJob||video||assetBusy)throw Error('Pause or stop the reference session and finish active recording/scenario before editing.');
 const impact=observed.enabled?describeEcuImpact(project.preview(observed.host)):'Declared dependency availability will be recomputed.';
 if(!confirm((observed.enabled?'Disable ':'Enable ')+observed.name+' in the local virtual configuration? '+impact+' The educational reference session will reset.'))return;
 mutate(()=>observed.enabled?project.remove(observed.host):project.restore(observed.host));
}
function selectedEcu(){return project.snapshot().ecus.find(e=>e.id===selected);}
let shareEngineeringSelection=()=>{};
function pick(id,fromTwin=false){const ecu=project.snapshot().ecus.find(e=>e.id===id);if(!ecu)return;const active=document.activeElement,root=active?.closest('#componentList,#architectureGraph,#architectureComponents');if(!fromTwin)twin.focusHost(id);selected=id;const graphIndex=project.snapshot().ecus.findIndex(e=>e.id===id);if(graphIndex>=0)graphPage=Math.floor(graphIndex/32);renderProject();if(root){const replacement=[...root.querySelectorAll('[data-ecu-id]')].find(e=>e.dataset.ecuId===id);replacement?.focus();}shareEngineeringSelection(id);notify('Selected '+ecu.name+' · '+id+' · '+(ecu.enabled?'Enabled':'Disabled'));}
let dependencyPage=0,dependencyScope=null,dependencyRows=[];
function renderDependencyGraph(){
 const root=$('softwareDependencyGraph'),window=accessibleSamplePage(dependencyRows,dependencyPage,6);dependencyPage=window.page;
 const status=$('softwareDependencyStatus'),message=window.count?(window.start+1)+'–'+window.end+' of '+window.count+' declared software dependency edges. Prerequisite → dependent.':'No software dependency edges for the selected ECU.';if(status.textContent!==message)status.textContent=message;
 $('softwareDependencyPrevious').disabled=!window.hasPrevious;$('softwareDependencyNext').disabled=!window.hasNext;
 if(!window.count){root.replaceChildren();return;}
 const ns='http://www.w3.org/2000/svg',node=(name,attrs={})=>{const el=document.createElementNS(ns,name);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;};
 const svg=node('svg',{viewBox:'0 0 760 '+(window.rows.length*58+12),'aria-hidden':'true',focusable:'false'});
 const short=(value,limit)=>value.length>limit?value.slice(0,limit-1)+'…':value;
 function label(value,x,y,extra={}){const t=node('text',{x,y,fill:'currentColor','font-size':12,'text-anchor':'middle',...extra});t.textContent=value;return t;}
 for(const [i,d] of window.rows.entries()){
  const y=30+i*58,g=node('g');const title=node('title');title.textContent=d.fromService+' ('+d.fromEcu+') → '+d.toService+' ('+d.toEcu+') · '+d.network;g.append(title);
  for(const [x,service,host] of [[125,d.fromService,d.fromEcu],[635,d.toService,d.toEcu]]){
   g.append(node('rect',{x:x-112,y:y-21,width:224,height:42,rx:6,fill:'var(--raised)',stroke:'var(--line)'}),label(short(service,29),x,y-3),label(short(host,29),x,y+12,{'font-size':10}));
  }
  g.append(node('line',{x1:238,y1:y,x2:521,y2:y,stroke:'currentColor','stroke-width':1.5}),node('path',{d:'M 521 '+y+' l -9 -5 v 10 z',fill:'currentColor'}),label(d.network,380,y-5,{'font-size':11}));
  svg.append(g);
 }
 root.replaceChildren(svg);
}
function renderComponentDependencyView(report){
 const view=componentDependencyView(report,selected),scope=JSON.stringify([projectId,selected,view.software]);
 if(scope!==dependencyScope){dependencyScope=scope;dependencyPage=0;}
 dependencyRows=view.software;
 $('componentDependencyTitle').textContent=view.component?view.component.name+' · '+view.component.id+' · '+(view.component.enabled?'Configured enabled':'Configured disabled'):'No ECU selected.';
 const linkRows=rows=>rows.map(l=>[l.from,l.to,l.endpointsEnabled?'Both enabled':'Disabled endpoint']);
 table($('selectedNetworkLinks'),['Endpoint A','Endpoint B','Configured state'],linkRows(view.network));
 table($('selectedElectricalLinks'),['Endpoint A','Endpoint B','Configured state'],linkRows(view.electrical));
 table($('softwareDependencyRows'),['Prerequisite service','Prerequisite ECU','Dependent service','Dependent ECU','Declared path state'],view.software.map(d=>[d.fromService,d.fromEcu,d.toService,d.toEcu,d.network]));
 renderDependencyGraph();
}
for(const [id,delta] of [['softwareDependencyPrevious',-1],['softwareDependencyNext',1]])$(id).onclick=()=>{dependencyPage+=delta;renderDependencyGraph();if($(id).disabled)$(delta<0?'softwareDependencyNext':'softwareDependencyPrevious').focus();};

function renderProject(){refreshNextStep();assistant?.refreshScope();w2ux?.refresh();const p=project.snapshot(),av=availability(p),e=p.ecus.find(x=>x.id===selected);if(!e)selected=p.ecus[0]?.id??null;const current=p.ecus.find(x=>x.id===selected);
 renderWorkspace();renderBreadcrumb();$('projectTitle').textContent=p.name;$('hudProject').textContent=p.name;$('hudSelection').textContent=current?.name??'No component selected';$('projectMeta').textContent=p.kind+' · '+p.architecture+' · synthetic configuration';$('dirtyState').textContent=dirty?'Configuration not exported':'Configuration retained or exported';renderSessionStateWarning();
 $('renameProject').value=p.name;$('projectJson').textContent=serializeProject(p);$('summary').replaceChildren(...Object.entries(project.compare()).map(([k,v])=>text('p',k+': '+v)));
 renderComponentList();
 $('selectedInfo').replaceChildren(...(current?[text('strong',current.name),text('p',current.id,'hint'),text('p',current.enabled?'Configured enabled':'Configured disabled'),...p.services.filter(s=>s.ecu===selected).map(s=>text('p',s.name+' · '+s.version+' · '+(av[s.id]?'available':'unavailable'),'hint'))]:[text('p','No component selected.')]));
 $('ecuForm').hidden=!current;$('ecuToggle').disabled=!current;$('isolateSelected').disabled=!current||!renderer;$('inspectSelectedHardware').disabled=!current;$('ecuToggle').textContent=current?.enabled?t('disableEcu'):t('restoreEcu');const impactText=current?.enabled?describeEcuImpact(project.preview(current.id)):'';if($('selectedImpact').textContent!==impactText)$('selectedImpact').textContent=impactText;
 opts('ecuReplacementType',replacementTypes(p).map(v=>[v.id,v.name+' · '+v.source]));$('ecuReplacementType').disabled=!current;$('ecuReplace').disabled=!current;
 if(current){$('ecuName').value=current.name;$('ecuCpu').value=current.cpu;['ecuX','ecuY','ecuZ'].forEach((id,i)=>{$(id).value=current.xyz[i];});}
 twin.refresh(p,projectId,generation,selected);
 const ecus=p.ecus.map(x=>[x.id,x.name]);for(const id of ['linkFrom','linkTo','hostChoice','anchorA','anchorB'])opts(id,ecus);opts('serviceChoice',p.services.map(x=>[x.id,x.name]));renderAllocationPreview();
 renderGraph(p);$('architectureComponents').replaceChildren(...p.ecus.map(x=>{const b=button(x.name+' · '+x.id+' · '+(x.enabled?'Enabled':'Disabled'),()=>pick(x.id));b.dataset.ecuId=x.id;b.setAttribute('aria-pressed',String(x.id===selected));return b;}));
 table($('connectionList'),[t('from'),t('to'),t('type'),'Action'],p.links.map(l=>[l.from,l.to,l.kind,button(t('remove'),()=>mutate(()=>editConnection(project,{action:'remove',...l})))]));
 table($('serviceList'),[t('service'),'Host',t('signal'),'Availability'],p.services.map(s=>[s.name,s.ecu,s.signal+' ('+s.unit+')',av[s.id]?'Available':'Unavailable']));
 const architectureInspection=inspectArchitecture(p);$('architectureReport').textContent=json(architectureInspection);renderComponentDependencyView(architectureInspection);refreshArchitectureSnapshot(p);renderTradeoff(p);renderReferenceArchitectureReview(p);table($('variantRows'),['Template','ECUs','Links','Declared CPU','Allocated CPU','Illustrative cost'],buildVariantMatrix(p.kind).map(v=>[button(v.architecture,()=>{const name=p.name+' '+v.architecture+' variant';if(name.length>100)throw Error('Use a shorter active project name before creating a variant.');switchProject(createProject({name,kind:p.kind,architecture:v.architecture}));}),v.ecus,v.networkLinks,v.declaredCpu,v.allocatedCpu,v.illustrativeCost]));
 table($('hardwareTable'),['ECU','Declared CPU','Allocated CPU','Configured state'],p.ecus.map(x=>[button(x.name,()=>pick(x.id)),x.cpu,p.services.filter(s=>s.ecu===x.id).reduce((n,s)=>n+s.cpu,0),x.enabled?'Enabled':'Disabled']));
 renderResources(p);renderVendorPackages(p);renderer?.sync(p,selected);renderTwinOverlay(p);refreshGeometryGroups();refreshDetached(true);if(twin.assemblyActive())$('twinModeLegend').textContent=pendingAssembly?.imported?'USER-SUPPLIED GEOMETRY · normalized display, not verified physical CAD or runtime evidence':'SCHEMATIC REFERENCE ASSEMBLY · not actual CAD or runtime evidence';
 sceneEditor?.refresh();syncRailScrollRegion();}
// Component search covers the declared inspector property values (identity,
// CPU, placement, enabled state and hosted service properties), not just the
// component name/id (mission §38).
function componentButton(x){const b=button(x.name+' · '+(x.enabled?'Enabled':'Disabled'),()=>pick(x.id));b.dataset.ecuId=x.id;b.setAttribute('aria-pressed',String(x.id===selected));return b;}
// D-20: the explorer used to call replaceChildren() with zero arguments when the search matched
// nothing, which left #componentList completely blank with no explanation at all. The list now
// always says what happened, and a filtered-out inventory offers to clear the filter.
function renderComponentList(){
 const p=project.snapshot(),q=$('componentSearch').value.toLowerCase(),visible=p.ecus.filter(x=>componentMatches(p,x,q)),list=$('componentList');
 list.replaceChildren(...visible.map(componentButton));
 if(visible.length)return;
 const kind=classifyEmptyState({visible:0,total:p.ecus.length});
 list.append(emptyStateBlock(kind,kind==='filtered'?{label:t('emptyStateClearFilter'),run:()=>{$('componentSearch').value='';renderComponentList();}}:kind==='no-data'?{label:t('newProject'),run:()=>$('newProject').click()}:null));
}
$('componentSearch').oninput=()=>renderComponentList();
$('newProject').onclick=()=>$('newDialog').showModal();$('newGenesis').onclick=()=>guard(()=>{if(switchProject(createGenesisProject())){$('newDialog').close();notify('Genesis architecture created. Deployment and native execution are not yet observed.');}});$('newCancel').onclick=()=>$('newDialog').close();$('newForm').onsubmit=e=>{e.preventDefault();guard(()=>{if(switchProject(createProject({name:$('newName').value,kind:$('newKind').value,architecture:$('newArchitecture').value})))$('newDialog').close();});};
async function readFile(file,limit){if(!file||file.size>limit)throw Error('No file or file exceeds import limit.');return file.text();}
function onFile(id,limit,handler){$(id).onchange=()=>{const file=$(id).files[0];$(id).value='';if(!file)return;const epoch=++fileEpoch;guard(async()=>{const data=await readFile(file,limit);if(epoch!==fileEpoch)return;await handler(data,file);});};}
onFile('openProject',MAX_PROJECT_BYTES,data=>switchProject(parseProject(data)));
onFile('workspaceOpen',MAX_WORKSPACE_BYTES,installWorkspace);
function clearArchitectureSnapshot(message='No snapshot staged.'){const focused=document.activeElement;architectureRestoreStage=null;$('architectureSnapshotPreview').textContent='';$('architectureSnapshotStatus').textContent=message;$('architectureSnapshotApply').disabled=$('architectureSnapshotClear').disabled=true;if(['architectureSnapshotApply','architectureSnapshotClear','architectureSnapshotPreview'].includes(focused?.id))$('architectureSnapshotOpen').focus({preventScroll:true});}
function refreshArchitectureSnapshot(p){if(architectureRestoreStage&&(architectureRestoreStage.projectId!==projectId||architectureRestoreStage.before!==serializeProject(p)))clearArchitectureSnapshot('Configuration or project changed. Import and review again.');}
$('architectureSnapshotExport').onclick=()=>guard(()=>download('zarc-architecture-snapshot.json',exportArchitectureSnapshot(project.snapshot())));
$('architectureSnapshotClear').onclick=()=>clearArchitectureSnapshot();
onFile('architectureSnapshotOpen',MAX_ARCHITECTURE_SNAPSHOT_BYTES,data=>{clearArchitectureSnapshot();const before=project.snapshot(),after=parseArchitectureSnapshot(data),stage=stageArchitectureRestore(before,after,projectId);const preview={classification:'Configuration-only comparison; not physical or runtime evidence',graph:compareArchitecture(before,after),parametersChanged:JSON.stringify(before.parameters)!==JSON.stringify(after.parameters),packagesChanged:JSON.stringify(before.packages)!==JSON.stringify(after.packages),candidate:after};$('architectureSnapshotPreview').textContent=json(preview);architectureRestoreStage=stage;$('architectureSnapshotStatus').textContent='Snapshot staged. Review candidate and differences before restoring.';$('architectureSnapshotApply').disabled=$('architectureSnapshotClear').disabled=false;$('architectureSnapshotPreview').focus({preventScroll:true});});
$('architectureSnapshotApply').onclick=()=>guard(()=>{const stage=architectureRestoreStage,after=resolveArchitectureRestore(stage,project.snapshot(),projectId);if(!confirm('Restore the reviewed virtual configuration? Existing configuration will be replaced; undo is available. Reference simulation resets; scratch remains separate.'))return;mutate(()=>project.load(after));clearArchitectureSnapshot('Reviewed snapshot restored. Undo or redo is available.');});
$('saveProject').onclick=()=>guard(()=>{download('zarc-project.json',serializeProject(project.snapshot()));dirty=false;savedIds.add(projectId);if(projectIds.length===1)workspaceDirty=false;renderProject();notify('Configuration exported; retain the downloaded file.');});
$('undo').onclick=()=>guard(()=>mutate(()=>{if(!project.undo())throw Error(t('nothingUndo'));},()=>project.redo()));
$('redo').onclick=()=>guard(()=>mutate(()=>{if(!project.redo())throw Error(t('nothingRedo'));},()=>project.undo()));
$('applyName').onclick=()=>guard(()=>mutate(()=>project.edit(p=>{p.name=$('renameProject').value.trim();})));
$('ecuForm').onsubmit=e=>{e.preventDefault();guard(()=>mutate(()=>project.edit(p=>{const x=p.ecus.find(e=>e.id===selected);if(!x)throw Error(t('selectEcu'));x.name=$('ecuName').value.trim();x.cpu=Number($('ecuCpu').value);x.xyz=['ecuX','ecuY','ecuZ'].map(id=>Number($(id).value));})));};
$('ecuToggle').onclick=()=>guard(()=>{const e=selectedEcu();if(!e)return;if(e.enabled){const impact=project.preview(e.id);const impactText=describeEcuImpact(impact);$('selectedImpact').textContent=impactText;if(!confirm('Disable '+e.name+'? '+impactText))return;mutate(()=>project.remove(e.id));}else mutate(()=>project.restore(e.id));});
$('ecuAdd').onclick=()=>guard(()=>mutate(()=>{const id='ecu-'+crypto.randomUUID();project.add(ecu(id,'New virtual ECU',0,0,20));selected=id;}));
$('ecuReplace').onclick=()=>guard(()=>{const id=selected,type=$('ecuReplacementType').value,plan=planEcuReplacement(project.snapshot(),id,type),s=plan.summary;const message='Replace virtual ECU '+s.ecu+' with '+s.newName+' ('+s.source+')? CPU budget '+s.oldCpu+' → '+s.newCpu+'; allocated '+s.allocatedCpu+'. Illustrative cost '+s.oldCost+' → '+s.newCost+'. Retain identity, position, enabled state, services and links. Services: '+(s.services.join(', ')||'none')+'. Signals: '+(s.signals.join(', ')||'none')+'.';if(!confirm(message))return;mutate(()=>project.load(plan.candidate));notify('Virtual replacement applied to '+id+'; no physical action.');});
let referenceReviewRows=[];
function renderSelectedReferenceReview(){
 const chosen=referenceReviewRows.find(r=>r.architecture===$('referenceArchitectureChoice').value);
 $('referenceArchitectureDetail').textContent=chosen?json({scope:'DECLARED REFERENCE CONFIGURATION ONLY',placementChanges:chosen.placementChanges,differences:chosen.comparison,reference:chosen.reference}):'No reference selected.';
}
function renderReferenceArchitectureReview(p){
 referenceReviewRows=referenceArchitectureReview(p);
 opts('referenceArchitectureChoice',referenceReviewRows.map(r=>[r.architecture,r.architecture]));
 table($('referenceArchitectureSemantics'),[t('architecture'),'ECUs',t('networkLinks'),'Power links','Same-host dependencies','Cross-host dependencies','Unreachable dependencies','Changed service placements'],referenceReviewRows.map(r=>[r.architecture,r.ecus,r.networkLinks,r.powerLinks,r.sameHostDependencies,r.crossHostDependencies,r.unreachableDependencies,r.placementChanges.join(', ')||'None']));
 renderSelectedReferenceReview();
}
$('referenceArchitectureChoice').onchange=renderSelectedReferenceReview;
$('referenceArchitectureReviewExport').onclick=()=>guard(()=>download('zarc-reference-architecture-review.json',json({scope:'DECLARED REFERENCE CONFIGURATION ONLY',active:inspectArchitecture(project.snapshot()),references:referenceArchitectureReview(project.snapshot())})));
function tradeoffReport(p){
 const assumptions={},invalid=[];for(const [key,id] of [['routeMultiplier','tradeoffRoute'],['wireCostPerM','tradeoffWireCost'],['enabledEcuWatts','tradeoffPower'],['durationHours','tradeoffDuration']]){const field=$(id),valid=field.validity.valid;if(valid)field.removeAttribute('aria-invalid');else field.setAttribute('aria-invalid','true');if(!valid)invalid.push(field.labels[0].textContent.trim()+': '+field.validationMessage);assumptions[key]=field.value===''?null:Number(field.value);}if(invalid.length)throw Error(invalid.join(' · '));
 return compareArchitectureTradeoffs(p,assumptions);
}
function renderTradeoff(p){
 const root=$('tradeoffRows'),status=$('tradeoffStatus'),exportButton=$('tradeoffExport');try{
 const rows=tradeoffReport(p),fmt=v=>v===null?'Unknown':displayNumber(v,{maximumFractionDigits:4}),fmtDist=v=>v===null?'Unknown':displayNumber(convertDistance(v,w2UnitPrefs.distance),{maximumFractionDigits:4});
 table(root,[t('configuration'),'Configured / enabled ECUs','Services','Declared / allocated CPU','Network / power links','Anchor network / power ('+DISTANCE_UNITS[w2UnitPrefs.distance].symbol+')','Estimated wire ('+DISTANCE_UNITS[w2UnitPrefs.distance].symbol+')','ECU cost units','Wire cost units','Total cost units','Assumed ECU power (W)','Assumed ECU energy (kWh)'],rows.map((r,i)=>[i===0?'Active: '+r.name:r.architecture,r.configuredEcus+' / '+r.enabledEcus,r.services,fmt(r.declaredCpu)+' / '+fmt(r.allocatedCpu),r.networkLinks+' / '+r.powerLinks,fmtDist(r.anchorNetworkM)+' / '+fmtDist(r.anchorPowerM),fmtDist(r.estimatedWireM),fmt(r.ecuCost),fmt(r.wireCost),fmt(r.totalIllustrativeCost),fmt(r.enabledPowerW),fmt(r.energyKWh)]));
 const bom=rows[0].bom;table($('tradeoffBomRows'),['ECU ID','Declared name','Quantity','Configured state','Illustrative cost units'],bom.map(e=>[e.id,e.name,e.quantity,e.enabled?'Enabled':'Disabled',fmt(e.declaredCost)]));
 const message='Declared comparison only; blank assumptions remain unknown. Export includes configured ECU inventory and assumptions.';if(status.textContent!==message)status.textContent=message;exportButton.disabled=false;
 }catch(error){root.replaceChildren();$('tradeoffBomRows').replaceChildren();if(status.textContent!==error.message)status.textContent=error.message;exportButton.disabled=true;}
}
$('tradeoffForm').onsubmit=e=>{e.preventDefault();renderTradeoff(project.snapshot());};
for(const id of ['tradeoffRoute','tradeoffWireCost','tradeoffPower','tradeoffDuration'])$(id).oninput=()=>renderTradeoff(project.snapshot());
$('tradeoffExport').onclick=()=>guard(()=>download('zarc-architecture-tradeoffs.json',json(tradeoffReport(project.snapshot()))));
$('linkForm').onsubmit=e=>{e.preventDefault();guard(()=>mutate(()=>editConnection(project,{action:'add',from:$('linkFrom').value,to:$('linkTo').value,kind:$('linkKind').value})));};
let allocationSafetyReview=null;
function currentAllocationPlan(){return planServiceAllocation(project.snapshot(),$('serviceChoice').value,$('hostChoice').value,{safetyReview:allocationSafetyReview});}
function renderAllocationPreview(){let message,valid=false;try{message=describeAllocation(currentAllocationPlan());valid=true;}catch(error){message=error.message;}const status=$('allocationPreview');if(status.textContent!==message)status.textContent=message;$('applyServiceAllocation').disabled=!valid;}
for(const id of ['serviceChoice','hostChoice'])$(id).onchange=renderAllocationPreview;
$('assignForm').onsubmit=e=>{e.preventDefault();guard(()=>{const plan=currentAllocationPlan();if(!confirm('Apply virtual service allocation? '+describeAllocation(plan)))return;mutate(()=>project.load(plan.candidate));});};
$('notes').oninput=()=>{notesDirty=true;};$('notesExport').onclick=()=>{download('zarc-notes.txt',$('notes').value,'text/plain');notesDirty=false;};

function renderVendorPackages(p){table($('vendorPackages'),['Definition','Version','Signals','Action'],p.packages.map(m=>[m.id,m.version,m.signals.length,button(t('remove'),()=>{if(confirm('Remove declarative definition '+m.id+' from this configuration?'))mutate(()=>project.uninstall(m.id));})]));}
onFile('vendorPackageOpen',1000000,data=>{const definition=JSON.parse(data);mutate(()=>project.install(definition));notify('Validated declarative signal definition installed.');});
onFile('vendorRecordingOpen',8000000,data=>{const record=JSON.parse(data),p=project.snapshot();const session=importVendorMeasurement(p.packages,record,{version:1,workspaceId,projectId,sessionGeneration:generation,sessionId:crypto.randomUUID(),providerId:record.packageId,mode:'recorded'});installRecording(session.export());navigate('measurement');});
function renderResources(p){const root=$('resourceBars');root.replaceChildren(...declaredResources(p).map(v=>{const box=text('div','','resource-row'),meter=document.createElement('progress');meter.max=Math.max(1,v.budget,v.allocated);meter.value=v.allocated;meter.setAttribute('aria-label',v.name+' allocated declared CPU budget');box.append(text('strong',v.name),meter,text('span',v.allocated+' / '+v.budget+' · '+(v.ratio===null?'no positive budget':(v.ratio*100).toFixed(1)+'% allocated')+(v.remaining<0?' · exceeds declared budget':'')));return box;}));}
function chart(canvas,points,cursors=[],range=null,prepared=null){if(canvas.offsetWidth===0)return;const dpr=Math.min(2,globalThis.devicePixelRatio||1),w=canvas.clientWidth,h=canvas.clientHeight;if(w<44||h<36)return;const rw=Math.floor(w*dpr),rh=Math.floor(h*dpr);if(canvas.width!==rw)canvas.width=rw;if(canvas.height!==rh)canvas.height=rh;const c=canvas.getContext('2d');if(!c)return;c.setTransform(dpr,0,0,dpr,0,0);c.font='10px sans-serif';c.fillStyle='#0a1422';c.fillRect(0,0,w,h);const pad=32,budget=Math.max(8,Math.min(4000,Math.floor(w*2))),plot=prepared?prepared.plot(budget):boundedPlot(points,budget);c.strokeStyle='#31465e';c.lineWidth=1;for(let i=0;i<4;i++){const y=12+i*(h-35)/3;c.beginPath();c.moveTo(pad,y);c.lineTo(w-10,y);c.stroke();}
 if(!plot.validCount){c.fillStyle='#b4c6d9';c.fillText(t('noValidSamples'),pad,h/2);return;}const lo=plot.lo,hi=plot.hi,t0=range?.[0]??plot.start,t1=range?.[1]??plot.end;const timeAxis=createPlotAxis(t0,t1),valueAxis=createPlotAxis(lo,hi),width=w-pad-10,height=h-35,x=u=>pad+u*width,y=v=>h-23-v*height;
 c.strokeStyle='#22d3ee';c.fillStyle='#22d3ee';c.lineWidth=2;const segments=projectPlotSegments(plot.points,timeAxis,valueAxis);c.beginPath();for(const segment of segments){if(segment.length<2)continue;c.moveTo(x(segment[0].x),y(segment[0].y));for(let i=1;i<segment.length;i++)c.lineTo(x(segment[i].x),y(segment[i].y));}c.stroke();
 // Single retained observations between gaps must be visible without inventing interpolation.
 for(const segment of segments){if(segment.length!==1)continue;c.beginPath();c.arc(x(segment[0].x),y(segment[0].y),3,0,Math.PI*2);c.fill();}
 for(const [i,t] of cursors.entries()){const u=timeAxis(t);if(u===null)continue;const at=x(u);c.strokeStyle=i===0?'#fbbf24':'#a78bfa';c.beginPath();c.moveTo(at,12);c.lineTo(at,h-23);c.stroke();c.fillStyle=c.strokeStyle;c.fillText(i===0?'A':'B',at+3,18);}c.fillStyle='#b4c6d9';c.font='11px system-ui';c.fillText(displayNumber(hi,{maximumSignificantDigits:3,useGrouping:false}),2,12);c.fillText(displayNumber(lo,{maximumSignificantDigits:3,useGrouping:false}),2,h-23);c.fillText(displayUnit(t0/1000,'second',{maximumFractionDigits:1,minimumFractionDigits:1,useGrouping:false}),pad,h-5);c.fillText(displayUnit(t1/1000,'second',{maximumFractionDigits:1,minimumFractionDigits:1,useGrouping:false}),Math.max(pad,w-48),h-5);}
function livePlot(){const canvas=$('livePlot');if(!canvas.offsetWidth)return;const key=$('liveSignal').value;chart(canvas,displayedReference().trend.map(f=>{const s=f.find(x=>x.id===key);return {time:s?.timestampMs,value:s?.quality==='valid'?s.value:null};}));}
let metricNodes=new Map(),metricKey='';
function renderTelemetry(){const shown=displayedReference(),model=shown.observation.model,samples=model.projectSamples;opts('liveSignal',samples.map(s=>[s.id,s.id+' ('+s.unit+')']));const signature=json(samples.map(s=>[s.id,s.unit]));if(signature!==metricKey){metricKey=signature;metricNodes.clear();$('metrics').replaceChildren(...samples.map(s=>{const n=text('div','','metric'),value=text('strong','');n.append(text('small',s.id),value);metricNodes.set(s.id,value);return n;}));}for(const s of samples){const value=s.quality==='valid'&&Number.isFinite(s.value)?displayNumber(s.value,{minimumFractionDigits:2,maximumFractionDigits:2})+' '+s.unit:s.quality;const node=metricNodes.get(s.id);if(node&&node.textContent!==value)node.textContent=value;}const speed=samples.find(s=>s.id==='speed'),unit=$('speedUnit').value;const displayedSpeed=speed?.quality==='valid'?displayUnit(speed.value*(unit==='mph'?2.236936:unit==='ms'?1:3.6),unit==='mph'?'mile-per-hour':unit==='ms'?'meter-per-second':'kilometer-per-hour',{maximumFractionDigits:1,minimumFractionDigits:1})+' · '+t('synthetic'):t('speedUnavailable');$('hudSpeed').textContent=displayedSpeed+(referenceDisplay.paused()?' · '+t('frozenAt',{time:displayUnit(shown.observation.clock.elapsedMs,'millisecond')}):'');$('simClock').textContent=t('logicalTime',{value:displayNumber(observation.clock.elapsedMs/1000,{maximumFractionDigits:1,minimumFractionDigits:1})});w2ux?.refreshTimeline(observation.clock.ticks);const status=engine.status+' · '+model.metadata.fidelity;if($('simulationStatus').textContent!==status)$('simulationStatus').textContent=status;$('simRun').textContent=engine.status==='running'?t('pauseReference'):t('runReference');$('simRun').disabled=!['ready','running','paused','stopped'].includes(engine.status);$('simStop').disabled=!['running','paused'].includes(engine.status);$('simStep').disabled=!['ready','paused','stopped'].includes(engine.status);$('capture').textContent=capturing?t('stopRecording'):t('record');$('capture').disabled=!capturing&&observation.clock.ticks!==0;$('capture').title=$('capture').disabled?t('recordResetHint'):'';renderTrigger();$('captureExport').disabled=!lastCapture&&!capturing;$('inspectCapture').disabled=!lastCapture&&!capturing;if(visiblePage('hardware')){const hardware=[...model.hardwareSamples,...model.peripheralSamples];table($('observedHardwareSignals'),[t('signal'),'Source','Value','Quality','Source time (ms)'],hardware.map(s=>[s.id,s.source,s.quality==='valid'?String(s.value)+' '+s.unit:'Unavailable',s.quality,s.timestampMs]));$('hardwareObserved').textContent=json({hardware:model.hardware,peripherals:model.peripherals});}renderer?.motion(model.vehicle);livePlot();refreshDetached();}
function clearVirtualEcuInventory(){
 $('virtualEcuRows').replaceChildren();$('virtualEcuStatus').textContent='Configuration changed; refresh virtual ECU inventory.';
}
function renderVirtualEcuInventory(){
 const p=project.snapshot(),configuration=serializeProject(p),owner=projectId,available=availability(p);
 const rows=p.ecus.map(e=>{
  const assigned=p.services.filter(s=>s.ecu===e.id),active=assigned.filter(s=>available[s.id]).length;
  return [e.name,e.id,e.enabled?'Declared enabled':'Declared disabled',assigned.length,active,button(e.enabled?'Disable virtual ECU':'Enable virtual ECU',()=>guard(()=>{
   if(owner!==projectId||serializeProject(project.snapshot())!==configuration)throw Error('Virtual ECU inventory changed; refresh.');
   if(engine.status==='running'||capturing||scenarioJob||video||assetBusy)throw Error('Pause or stop the reference session and finish active recording/scenario before editing.');
   const impact=e.enabled?describeEcuImpact(project.preview(e.id)):'Declared dependency availability will be recomputed.';
   if(!confirm((e.enabled?'Disable ':'Enable ')+e.name+' in the local virtual configuration? '+impact+' The reference session will reset.'))return;
   mutate(()=>e.enabled?project.remove(e.id):project.restore(e.id));renderVirtualEcuInventory();
  }))];
 });
 table($('virtualEcuRows'),['Virtual ECU','Identifier','Declared state','Assigned services','Available services','Configuration action'],rows);
 $('virtualEcuStatus').textContent=p.ecus.length+' virtual ECUs · '+p.ecus.filter(e=>e.enabled).length+' declared enabled · no physical health or execution evidence.';
}
$('virtualEcuRefresh').onclick=()=>guard(renderVirtualEcuInventory);
const simulationControlDefaults=Object.freeze({throttle:'40',brake:'0',steering:'0',friction:'1',virtualSwitch:false,virtualButton:false,virtualSupply:true,virtualAnalog:'0',virtualPwm:'0',virtualAmbient:'20',virtualCharge:'0'});
function readSimulationControls(){
 return Object.fromEntries(Object.entries(simulationControlDefaults).map(([id,value])=>[id,typeof value==='boolean'?$(id).checked:$(id).value]));
}
function validateSimulationControls(values){
 const keys=Object.keys(simulationControlDefaults);
 if(!values||typeof values!=='object'||Array.isArray(values)||Object.keys(values).length!==keys.length||!keys.every(k=>Object.hasOwn(values,k)))throw Error('Invalid synthetic input profile fields.');
 for(const [id,value] of Object.entries(values)){
  const field=$(id),initial=simulationControlDefaults[id];
  if(typeof initial==='boolean'){if(typeof value!=='boolean')throw Error('Invalid logical input '+id);continue;}
  if(typeof value!=='string'||value.length>32||!value.trim()||!Number.isFinite(Number(value)))throw Error('Invalid numeric input '+id);
  if(id==='friction'){if(![...field.options].some(o=>o.value===value))throw Error('Unknown surface profile.');continue;}
  if(Number(value)<Number(field.min)||Number(value)>Number(field.max))throw Error('Input outside bounds: '+id);
  if(['throttle','brake','steering','virtualPwm'].includes(id)&&!Number.isSafeInteger(Number(value)))throw Error('Integer input required: '+id);
 }
 return values;
}
function restoreSimulationControls(values=simulationControlDefaults){
 for(const [id,initial] of Object.entries(simulationControlDefaults)){
  const value=values?.[id];if(typeof initial==='boolean')$(id).checked=typeof value==='boolean'?value:initial;else $(id).value=typeof value==='string'?value:initial;
 }
 $('simProfileStatus').textContent='Local inputs restored for current project; simulation not started.';
}
function allowSimulationProfileChange(){
 if(engine.status==='running'||capturing||scenarioJob)throw Error('Pause or stop the reference session and finish any capture/scenario before replacing inputs.');
}
$('simProfileExport').onclick=()=>guard(()=>{
 const values=validateSimulationControls(readSimulationControls());
 download('zarc-synthetic-input-profile.json',json({schema:'zarc.studio.synthetic-input-profile/1',scope:'LOCAL_SYNTHETIC_REFERENCE',inputs:values}),'application/json');
 $('simProfileStatus').textContent='Exported input profile; no execution requested.';
});
$('simProfileDefaults').onclick=()=>guard(()=>{allowSimulationProfileChange();if(confirm('Restore default local reference inputs?'))restoreSimulationControls();});
onFile('simProfileImport',16000,data=>{
 allowSimulationProfileChange();const v=JSON.parse(data);
 if(!v||Object.keys(v).sort().join(',')!=='inputs,schema,scope'||v.schema!=='zarc.studio.synthetic-input-profile/1'||v.scope!=='LOCAL_SYNTHETIC_REFERENCE')throw Error('Unsupported synthetic input profile.');
 const values=validateSimulationControls(v.inputs);
 if(confirm('Replace local synthetic reference inputs? No simulation will start.'))restoreSimulationControls(values);
});
function requireCheckpointIdle(){
 if(!['ready','paused','stopped','failed'].includes(engine.status)||capturing||scenarioJob||video||assetBusy)throw Error('Pause or stop the reference session and finish active recording/scenario before checkpoint operations.');
}
$('simCheckpointExport').onclick=()=>guard(()=>{
 requireCheckpointIdle();
 if(engine.status==='failed')throw Error('Failed reference session cannot be checkpointed; reset first.');
 const checkpoint=engine.checkpoint(),configuration=serializeProject(project.snapshot());
 const payload={schema:'zarc.studio.reference-checkpoint/1',scope:'LOCAL_SYNTHETIC_REFERENCE',configuration,checkpoint};
 const serialized=json(payload);
 if(new TextEncoder().encode(serialized).length>3000000)throw Error('Checkpoint exchange exceeds 3 MB.');
 download('zarc-reference-checkpoint.json',serialized,'application/json');
 $('simCheckpointStatus').textContent='Exported '+checkpoint.ticks+' logical ticks; input-history checkpoint, not a verification result.';
});
onFile('simCheckpointImport',3000000,data=>{
 requireCheckpointIdle();const v=JSON.parse(data),configuration=serializeProject(project.snapshot());
 if(!v||Object.keys(v).sort().join(',')!=='checkpoint,configuration,schema,scope'||v.schema!=='zarc.studio.reference-checkpoint/1'||v.scope!=='LOCAL_SYNTHETIC_REFERENCE'||v.configuration!==configuration||!v.checkpoint)throw Error('Checkpoint does not match the exact current synthetic configuration.');
 if(!confirm('Replace the current reference session with the imported synthetic checkpoint? The restored session will be paused. Existing retained recordings are not replaced.'))return;
 const candidate=createReferenceSimulation(project,{vehicleModel:'si-motion/1'});
 let restored;
 try{restored=candidate.restore(v.checkpoint);}catch(error){candidate.close();throw error;}
 resetModel(candidate);
 $('simCheckpointStatus').textContent='Restored '+restored.clock.ticks+' logical ticks into a paused synthetic reference session. Historical display trend starts empty; acceptance NOT RUN.';
});
function input(){return {throttle:Number($('throttle').value)/100,brake:Number($('brake').value)/100,steering:Number($('steering').value)/100,friction:Number($('friction').value),switch:Number($('virtualSwitch').checked),button:Number($('virtualButton').checked),powerEnabled:Number($('virtualSupply').checked),analogV:Number($('virtualAnalog').value),pwm:Number($('virtualPwm').value),ambientC:Number($('virtualAmbient').value),charge:Number($('virtualCharge').value)};}
function accept(next){observation=next;trend.push(next.model.projectSamples);if(trend.length>240)trend.shift();if(capturing){try{capture.appendSnapshot(next);}catch(e){finishCapture();notify('Recording stopped: '+e.message);}}renderTelemetry();}
function tick(){try{accept(engine.step(input()));}catch(e){stop();notify(e.message);}}
$('simRun').onclick=()=>guard(()=>{if(engine.status==='running'){clearInterval(timer);timer=null;observation=engine.pause();}else{observation=engine.status==='paused'?engine.resume():engine.start();timer=setInterval(tick,100);}renderTelemetry();});
$('simStop').onclick=()=>guard(stop);$('simStep').onclick=()=>guard(()=>{if(engine.status==='stopped'){engine.start();engine.pause();}accept(engine.singleStep(input()));});
$('simReset').onclick=()=>guard(()=>{$('simCheckpointStatus').textContent='Reference reset; checkpoint not attached.';cancelScenario('Reference reset');stop();finishCapture();observation=engine.reset();trend=[];referenceDisplay.invalidate();referenceDisplayControls();$('liveSampleTable').replaceChildren();$('liveTableStatus').textContent='Reference reset. Request a new sample table.';generation++;clearScenarioPackageReview();assistant?.refreshScope();triggerCatalogGeneration=null;renderTelemetry();});
$('liveSignal').onchange=()=>{livePlot();$('liveSampleTable').replaceChildren();$('liveTableStatus').textContent='Signal changed. Request a new sample table.';};$('liveTableRefresh').onclick=()=>{const key=$('liveSignal').value,rows=displayedReference().trend.map(frame=>frame.find(s=>s.id===key)).filter(Boolean);table($('liveSampleTable'),['Time (ms)',t('signal'),'Value','Unit','Quality'],rows.map(s=>[s.timestampMs,s.id,s.quality==='valid'&&Number.isFinite(s.value)?s.value:'Unavailable',s.unit,s.quality]));$('liveTableStatus').textContent='Snapshot of '+rows.length+' retained samples for '+key+(referenceDisplay.paused()?'; frozen display snapshot.':'; refresh for new observations.');};
function referenceIdentity(){return {version:1,workspaceId,projectId,sessionGeneration:generation,sessionId:crypto.randomUUID(),providerId:REFERENCE_DESCRIPTOR.id,mode:'synthetic'};}
function readTriggerProfile(){
 const pre=Number($('triggerPre').value),post=Number($('triggerPost').value),threshold=Number($('triggerThreshold').value),signal=$('triggerSignal').value,operator=$('triggerOperator').value;
 if(!['triggerPre','triggerPost','triggerThreshold'].every(id=>$(id).value.trim())||!Number.isInteger(pre)||!Number.isInteger(post)||pre<0||post<0||pre>500||post>500||!Number.isFinite(threshold)||!signal||!['rising','falling','at-or-above','at-or-below'].includes(operator))throw Error('Invalid bounded trigger profile.');
 return {enabled:$('triggerEnabled').checked,signal,operator,threshold,pre,post};
}
function requireTriggerProfileReady(){
 if(observation.clock.ticks!==0||capturing||engine.status==='running'||scenarioJob)throw Error('Stop or reset the reference session at logical time zero before changing trigger profiles.');
}
$('triggerProfileExport').onclick=()=>guard(()=>{
 requireTriggerProfileReady();const profile=readTriggerProfile();
 download('zarc-reference-trigger-profile.json',json({schema:'zarc.studio.reference-trigger-profile/1',scope:'LOCAL_SYNTHETIC_REFERENCE',profile}),'application/json');
 $('triggerProfileStatus').textContent='Exported trigger configuration; no recording started.';
});
onFile('triggerProfileImport',16000,data=>{
 requireTriggerProfileReady();const v=JSON.parse(data),p=v?.profile;
 if(!v||Object.keys(v).sort().join(',')!=='profile,schema,scope'||v.schema!=='zarc.studio.reference-trigger-profile/1'||v.scope!=='LOCAL_SYNTHETIC_REFERENCE'||!p||Object.keys(p).sort().join(',')!=='enabled,operator,post,pre,signal,threshold'||typeof p.enabled!=='boolean'||typeof p.signal!=='string'||!Array.from($('triggerSignal').options).some(o=>o.value===p.signal)||!['rising','falling','at-or-above','at-or-below'].includes(p.operator)||!Number.isFinite(p.threshold)||![p.pre,p.post].every(n=>Number.isInteger(n)&&n>=0&&n<=500))throw Error('Invalid profile or unavailable synthetic signal.');
 if(!confirm('Replace the current synthetic trigger configuration? No recording will start.'))return;
 $('triggerEnabled').checked=p.enabled;$('triggerSignal').value=p.signal;$('triggerOperator').value=p.operator;$('triggerThreshold').value=String(p.threshold);$('triggerPre').value=String(p.pre);$('triggerPost').value=String(p.post);
 $('triggerProfileStatus').textContent='Imported trigger configuration; press Record explicitly to arm.';
});
function renderTrigger(){const ready=observation.clock.ticks===0&&!capturing;
 $('triggerProfileExport').disabled=$('triggerProfileImport').disabled=!ready||engine.status==='running'||Boolean(scenarioJob);if(ready&&triggerCatalogGeneration!==generation){const catalog=createReferenceMeasurement(referenceIdentity(),engine.snapshot()).export().catalog;opts('triggerSignal',catalog.filter(d=>['number','integer'].includes(d.type)).map(d=>[signalKey(d),d.localId+' · '+d.sourceId+' ('+d.unit+')']));const speed=catalog.find(d=>d.localId==='speed');if(speed)$('triggerSignal').value=signalKey(speed);triggerCatalogGeneration=generation;}for(const id of ['triggerEnabled','triggerSignal','triggerOperator','triggerThreshold','triggerPre','triggerPost'])$(id).disabled=!ready;
 const retained=capturing&&capture?.triggerWindow?capture.triggerWindow():lastTrigger;$('triggerStatus').textContent=retained?retained.state+' · '+retained.events.length+' retained events · '+retained.postCount+' post-trigger events · synthetic only':ready?'Ready to configure trigger at logical time zero.':'Reset simulation to arm a new trigger.';$('triggerExport').disabled=capturing||!lastTrigger;}
$('capture').onclick=()=>guard(()=>{if(capturing)finishCapture();else{if(observation.clock.ticks!==0)throw Error('Reset reference simulation before recording');if(captureDirty&&lastCapture&&!confirm('Replace the previous unexported reference capture?'))return;let triggerCapture=null;if($('triggerEnabled').checked){if(triggerDirty&&!confirm('Replace unexported trigger window when the new recording stops?'))return;const p=readTriggerProfile();triggerCapture={trigger:{signalKey:p.signal,operator:p.operator,threshold:p.threshold},preEvents:p.pre,postEvents:p.post};}
 capture=createReferenceMeasurement(referenceIdentity(),engine.snapshot(),{triggerCapture});capturing=true;}renderTelemetry();});
$('triggerExport').onclick=()=>guard(()=>{if(lastTrigger&&!capturing){download('zarc-reference-trigger.json',exportTriggerWindowJSON(lastTrigger));triggerDirty=false;}});
$('captureExport').onclick=()=>guard(()=>{const r=capturing?capture.export():lastCapture;if(r){download('zarc-reference-recording.json',exportMeasurementJSON(r));if(!capturing)captureDirty=false;}});
function validateScenarioProfile(profile){
 if(!profile||typeof profile!=='object'||Array.isArray(profile)||Object.keys(profile).sort().join(',')!=='assertions,configuration,name,schema,segments'||profile.schema!=='zarc.studio.synthetic-scenario-profile/1'||typeof profile.name!=='string'||!profile.name.trim()||profile.name.length>100||/[\u0000-\u001f\u007f]/.test(profile.name)||typeof profile.configuration!=='string'||new TextEncoder().encode(profile.configuration).length>MAX_PROJECT_BYTES)throw Error('Invalid synthetic scenario profile.');
 const configuration=serializeProject(parseProject(profile.configuration));if(configuration!==profile.configuration)throw Error('Profile configuration is not canonical.');
 expandScenario(profile.segments);const assertions=validateScenarioAssertions(profile.assertions);
 return {...profile,assertions};
}
function selectedScenarioProfile(){return scenarioProfiles.find(p=>p.id===$('scenarioProfileSelect').value);}
function renderScenarioProfiles(){
 const select=$('scenarioProfileSelect'),prior=select.value,configuration=serializeProject(project.snapshot());
 select.replaceChildren(...scenarioProfiles.map(p=>new Option(p.profile.name+(p.profile.configuration===configuration?'':' · other configuration'),p.id)));
 if(scenarioProfiles.some(p=>p.id===prior))select.value=prior;
 const entry=selectedScenarioProfile(),busy=Boolean(scenarioJob);
 select.disabled=busy||!scenarioProfiles.length;
 $('scenarioProfileLoad').disabled=busy||!entry||entry.profile.configuration!==configuration;
 $('scenarioProfileRemove').disabled=$('scenarioProfileExport').disabled=busy||!entry;
 $('scenarioProfileSave').disabled=busy||scenarioProfiles.length>=16;$('scenarioProfileImport').disabled=busy||scenarioProfiles.length>=16;
 $('scenarioProfileStatus').textContent=scenarioProfiles.length+' / 16 retained profiles · '+(scenarioProfilesDirty?'unexported library changes · ':'')+'definitions only; no execution or acceptance inferred.';
}
function retainScenarioProfile(profile){
 if(scenarioJob||scenarioProfiles.length>=16)throw Error('Finish the running scenario or remove a retained profile first.');
 const checked=validateScenarioProfile(profile);
 if(scenarioProfiles.some(e=>JSON.stringify(e.profile)===JSON.stringify(checked)))throw Error('Identical profile already retained.');
 const entry={id:crypto.randomUUID(),profile:checked,exported:false};scenarioProfiles.push(entry);scenarioProfilesDirty=true;renderScenarioProfiles();$('scenarioProfileSelect').value=entry.id;renderScenarioProfiles();
}
$('scenarioProfileSelect').onchange=renderScenarioProfiles;
$('scenarioProfileSave').onclick=()=>guard(()=>retainScenarioProfile({schema:'zarc.studio.synthetic-scenario-profile/1',name:$('scenarioProfileName').value.trim(),configuration:serializeProject(project.snapshot()),segments:scenarioSegments(),assertions:checkedScenarioField('scenarioAssertions',validateScenarioAssertions)}));
$('scenarioProfileLoad').onclick=()=>guard(()=>{
 const entry=selectedScenarioProfile();if(scenarioJob||!entry||entry.profile.configuration!==serializeProject(project.snapshot()))throw Error('Select a profile for the exact current configuration.');
 if((scenarioDirty||scenarioAssertionsDirty)&&!confirm('Replace the unexported scenario definition and assertions?'))return;
 $('scenario').value='custom';$('scenarioDefinition').value=json(entry.profile.segments);$('scenarioAssertions').value=json(entry.profile.assertions);scenarioDirty=true;scenarioAssertionsDirty=true;clearScenarioFieldError('scenarioDefinition');clearScenarioFieldError('scenarioAssertions');
 $('scenarioProfileStatus').textContent='Loaded '+entry.profile.name+' · execute explicitly when ready.';
});
$('scenarioProfileRemove').onclick=()=>guard(()=>{
 const entry=selectedScenarioProfile();if(scenarioJob||!entry)return;if(!confirm('Remove this retained profile? The active scenario editor is unchanged.'))return;scenarioProfiles=scenarioProfiles.filter(e=>e!==entry);scenarioProfilesDirty=scenarioProfiles.some(e=>!e.exported);renderScenarioProfiles();
});
$('scenarioProfileExport').onclick=()=>guard(()=>{
 const entry=selectedScenarioProfile();if(scenarioJob||!entry)return;download('zarc-scenario-profile-'+entry.id.slice(0,8)+'.json',json(entry.profile));entry.exported=true;scenarioProfilesDirty=scenarioProfiles.some(e=>!e.exported);renderScenarioProfiles();
});
onFile('scenarioProfileImport',2000000,data=>retainScenarioProfile(JSON.parse(data)));
function scenarioSegments(){const kind=$('scenario').value;if(kind==='custom')return checkedScenarioField('scenarioDefinition',value=>{expandScenario(value);return value;});if(kind==='brake')return [{steps:50,throttle:.65,friction:1},{steps:50,brake:.7,friction:1}];return [{steps:100,throttle:.65,steering:kind==='wet'?.4:0,friction:kind==='wet'?.3:1}];}
function checkedScenarioField(id,validator){const field=$(id),error=$(id+'Error'),result=inspectScenarioInput(field.value,validator);if(result.valid){field.removeAttribute('aria-invalid');error.textContent='';return result.value;}field.setAttribute('aria-invalid','true');error.textContent=result.message;const section=field.closest('details');if(section)section.open=true;field.focus();throw Error((field.labels[0]?.textContent.trim()??id)+': '+result.message);}
function clearScenarioFieldError(id){$(id).removeAttribute('aria-invalid');$(id+'Error').textContent='';}
function scenarioControls(){renderEvidenceReferences();renderScenarioProfiles();if(!scenarioReport)$('scenarioAssertionRows').replaceChildren();$('scenarioAssertions').disabled=Boolean(scenarioJob);$('scenarioRun').disabled=Boolean(scenarioJob);$('scenarioCancel').disabled=!scenarioJob;$('scenarioExport').disabled=!scenarioReport;resetScenarioRegression();}
function cancelScenario(reason='Cancelled by operator'){if(!scenarioJob)return;scenarioJob.worker.terminate();scenarioJob=null;scenarioReport=null;$('scenarioStatus').textContent=reason+' · acceptance NOT RUN';$('scenarioResult').textContent='NOT RUN: '+reason;$('scenarioProgress').value=0;scenarioControls();}
$('scenarioRun').onclick=()=>guard(()=>{if(scenarioJob)return;const segments=scenarioSegments(),total=expandScenario(segments).length,p=project.snapshot(),kind=$('scenario').value,id=crypto.randomUUID(),assertions=checkedScenarioField('scenarioAssertions',validateScenarioAssertions);scenarioReport=null;const worker=new Worker(new URL('./scenario-worker.mjs',import.meta.url),{type:'module'}),job={worker,id,projectId,generation};scenarioJob=job;scenarioControls();$('scenarioProgress').max=total;$('scenarioProgress').value=0;$('scenarioStatus').textContent='Synthetic worker running';$('scenarioResult').textContent='Awaiting actual worker result';
 const fail=message=>{if(scenarioJob!==job)return;cancelScenario('Scenario failed: '+message);$('scenarioResult').textContent='NOT RUN to completion: '+message;};
 worker.onmessage=event=>{if(scenarioJob!==job||projectId!==job.projectId||generation!==job.generation||event.data?.id!==id)return;const m=event.data;if(m.kind==='progress'&&Number.isInteger(m.completed)&&m.completed>=0&&m.completed<=total&&m.total===total){$('scenarioProgress').value=m.completed;return;}if(m.kind==='error'){fail(m.message);return;}if(m.kind!=='result'||m.output?.final?.clock?.elapsedMs!==total*100||!Array.isArray(m.output.frames)){fail('Invalid worker result');return;}let assertionReview;try{assertionReview=evaluateScenarioAssertions(assertions,m.output,total);}catch(e){fail(e.message);return;}worker.terminate();scenarioJob=null;scenarioReport={classification:'Synthetic internal candidate; not formal verification',runId:id,project:p,scenario:kind,segments,assertionReview,output:m.output};$('scenarioResult').textContent=json({classification:scenarioReport.classification,final:m.output.final.model.vehicle,frames:m.output.frames.length,dropped:m.output.dropped,assertionReview});table($('scenarioAssertionRows'),['Test ID','Field','Unit','Minimum','Maximum','Actual','Result'],assertionReview.results.map(r=>[r.testId,r.field,r.unit,r.min,r.max,r.actual??'Unavailable',r.status]));cockpitBridge?.recordTestRun({source:'scenario',scenario:kind,results:assertionReview.results});$('scenarioProgress').value=total;$('scenarioStatus').textContent='Completed '+total+' logical steps · assertions '+assertionReview.status+' · acceptance NOT RUN';scenarioControls();};worker.onerror=e=>fail(e.message||'Worker unavailable');worker.postMessage({kind:'synthetic-scenario',id,project:p,segments});});
$('scenarioCancel').onclick=()=>cancelScenario();$('scenarioExport').onclick=()=>{if(scenarioReport)download('zarc-scenario.json',json(scenarioReport));};
$('scenarioDefinition').oninput=()=>{scenarioDirty=true;$('scenario').value='custom';clearScenarioFieldError('scenarioDefinition');};
let scenarioPackageReviewEpoch=0;
function renderEvidenceReferences(){
 const select=$('evidenceReferenceSelect'),prior=select.value;
 select.replaceChildren(...evidenceReferences.map(e=>new Option(e.kind+' · '+e.sha256.slice(0,12),e.id)));
 if(evidenceReferences.some(e=>e.id===prior))select.value=prior;
 const selected=evidenceReferences.find(e=>e.id===select.value);
 $('evidenceReferenceDetails').textContent=selected?json(selected):'';
 $('evidenceRetainRun').disabled=!scenarioReport||Boolean(scenarioJob)||evidenceReferences.length>=32;
 $('evidenceRetainPackage').disabled=!inspectedScenarioPackage||evidenceReferences.length>=32;
 $('evidenceReferenceSelect').disabled=$('evidenceReferenceRemove').disabled=$('evidenceReferenceExport').disabled=!evidenceReferences.length;
 $('evidenceReferenceStatus').textContent=evidenceReferences.length+' / 32 metadata references · '+(evidenceReferencesDirty?'unexported changes · ':'')+'original records must be retained separately.';
}
async function evidenceDigest(value){
 const bytes=new TextEncoder().encode(value);
 if(bytes.length>MAX_REGRESSION_PACKAGE_BYTES)throw Error('Evidence digest input exceeds exchange limit.');
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 return {bytes:bytes.length,sha256:Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')};
}
async function retainEvidenceReference(kind){
 const owner=projectId,epoch=evidenceEpoch,configuration=serializeProject(project.snapshot()),revision=generation;
 const source=kind==='LOCAL_SYNTHETIC_RUN'?scenarioReport:inspectedScenarioPackage;
 if(!source||evidenceReferences.length>=32||kind==='LOCAL_SYNTHETIC_RUN'&&scenarioJob)throw Error('No eligible source or reference capacity.');
 let content,sourceConfiguration,provenance;
 if(kind==='LOCAL_SYNTHETIC_RUN'){
  admitScenarioRun(source);content=json(source);sourceConfiguration=serializeProject(source.project);
  provenance={runId:source.runId,assertions:source.assertionReview.status,retainedFrames:source.output.frames.length,droppedFrames:source.output.dropped,integrity:'LOCAL_RECORD_DIGEST_ONLY',execution:'LOCALLY_REPORTED_SYNTHETIC_RUN'};
 }else{
  content=json(source.review);sourceConfiguration=source.configuration;
  provenance={manifest:source.review.manifest,comparison:source.review.comparison.status,integrity:source.review.integrity,execution:'NOT VERIFIED'};
 }
 const digest=await evidenceDigest(content),configDigest=await evidenceDigest(sourceConfiguration);
 if(owner!==projectId||epoch!==evidenceEpoch||revision!==generation||configuration!==serializeProject(project.snapshot())||(kind==='LOCAL_SYNTHETIC_RUN'?scenarioReport:inspectedScenarioPackage)!==source||evidenceReferences.length>=32)throw Error('Project or evidence selection changed during digest.');
 if(evidenceReferences.some(e=>e.kind===kind&&e.sha256===digest.sha256))throw Error('Identical reference already retained.');
 evidenceReferences.push({id:crypto.randomUUID(),kind,...digest,configurationSha256:configDigest.sha256,configurationMatchesAtRetention:sourceConfiguration===configuration,encoding:'UTF-8 serialized local JSON record, not original imported bytes',provenance,authentication:'NOT VERIFIED',acceptance:'NOT RUN'});
 evidenceReferencesDirty=true;renderEvidenceReferences();$('evidenceReferenceSelect').value=evidenceReferences.at(-1).id;renderEvidenceReferences();
}
$('evidenceRetainRun').onclick=()=>guard(()=>retainEvidenceReference('LOCAL_SYNTHETIC_RUN'));
$('evidenceRetainPackage').onclick=()=>guard(()=>retainEvidenceReference('INSPECTED_REGRESSION_REVIEW'));
$('evidenceReferenceSelect').onchange=renderEvidenceReferences;
$('evidenceReferenceRemove').onclick=()=>guard(()=>{
 const id=$('evidenceReferenceSelect').value;if(!id||!confirm('Remove this local reference only? Original evidence is unchanged.'))return;
 evidenceEpoch++;evidenceReferences=evidenceReferences.filter(e=>e.id!==id);evidenceReferencesDirty=true;renderEvidenceReferences();
});
$('evidenceReferenceExport').onclick=()=>guard(()=>{
 if(!evidenceReferences.length)return;
 download('zarc-verification-reference-inventory.json',json({schema:'zarc.studio.verification-reference-inventory/1',scope:'LOCAL_METADATA_ONLY',references:evidenceReferences,acceptance:'NOT RUN'}));
 evidenceReferencesDirty=false;renderEvidenceReferences();
});
function clearScenarioPackageReview(){
 scenarioPackageReviewEpoch++;inspectedScenarioPackage=null;renderEvidenceReferences();$('scenarioPackageReview').replaceChildren();$('scenarioPackageStatus').textContent='No evidence package verified.';
}
$('scenarioPackageClear').onclick=clearScenarioPackageReview;
onFile('scenarioPackageOpen',MAX_REGRESSION_PACKAGE_BYTES,async data=>{
 clearScenarioPackageReview();const epoch=scenarioPackageReviewEpoch,owner=projectId,revision=generation,requestEpoch=fileEpoch;
 const current=()=>{if(epoch!==scenarioPackageReviewEpoch||owner!==projectId||revision!==generation)return false;if(requestEpoch!==fileEpoch){clearScenarioPackageReview();$('scenarioPackageStatus').textContent='Inspection superseded by a newer file operation.';return false;}return true;};
 $('scenarioPackageStatus').textContent='Checking embedded UTF-8 hashes and recomputing comparison.';
 try{
  const pkg=JSON.parse(data),review=await verifyScenarioRegressionPackage(pkg);if(!current())return;
  inspectedScenarioPackage={review,configuration:serializeProject(JSON.parse(pkg.files['current.json']).project)};renderEvidenceReferences();
  table($('scenarioPackageReview'),['Embedded record','Bytes','SHA-256'],review.manifest.map(r=>[r.name,r.bytes,r.sha256]));
  $('scenarioPackageStatus').textContent='Embedded content VERIFIED · recomputed comparison '+review.comparison.status+' · authenticity NOT VERIFIED · execution NOT VERIFIED · acceptance NOT RUN.';
 }catch(error){if(!current())return;$('scenarioPackageStatus').textContent='Package refused: '+error.message;throw error;}
});
function resetScenarioRegression(){
 scenarioRegression=null;$('scenarioRegressionRows').replaceChildren();$('scenarioRegressionExport').disabled=true;
 $('scenarioRegressionCompare').disabled=!scenarioBaseline||!scenarioReport||Boolean(scenarioJob);
 $('scenarioRegressionClear').disabled=!scenarioBaseline;
 $('scenarioRegressionStatus').textContent=scenarioBaseline?'Baseline '+scenarioBaseline.runId+' retained for this configuration. Compare after a distinct completed run.':'No regression baseline loaded.';
}
onFile('scenarioBaselineOpen',16000000,data=>{const parsed=JSON.parse(data);admitScenarioRun(parsed);scenarioBaseline=parsed;resetScenarioRegression();});
$('scenarioRegressionClear').onclick=()=>{scenarioBaseline=null;resetScenarioRegression();};
$('scenarioRegressionCompare').onclick=()=>guard(()=>{
 resetScenarioRegression();try{
 const r=compareScenarioRuns(scenarioBaseline,scenarioReport);scenarioRegression={baseline:scenarioBaseline,current:scenarioReport,result:r};
 table($('scenarioRegressionRows'),['Field','Unit','Baseline','Current','Delta','Result'],r.rows.map(x=>[x.field,x.unit,x.baseline??'Unavailable',x.current??'Unavailable',x.delta??'Unavailable',x.status]));
 $('scenarioRegressionStatus').textContent=r.status+' · retained frames '+(r.retainedFramesMatch?'match':'differ')+' · final snapshot '+(r.finalSnapshotMatch?'matches':'differs')+' · '+r.droppedFrames+' dropped frames not compared · acceptance NOT RUN';
 $('scenarioRegressionExport').disabled=false;
 }catch(e){$('scenarioRegressionStatus').textContent='Comparison refused: '+e.message;throw e;}
});
$('scenarioRegressionExport').onclick=()=>guard(async()=>{
 const selection=scenarioRegression;if(!selection)return;const pkg=await buildScenarioRegressionPackage(selection.baseline,selection.current);
 if(scenarioRegression!==selection)return;download('zarc-synthetic-regression-package.json',json(pkg));
});
$('scenarioAssertions').oninput=()=>{scenarioAssertionsDirty=true;clearScenarioFieldError('scenarioAssertions');};
$('scenarioAssertionsExport').onclick=()=>guard(()=>{download('zarc-scenario-assertions.json',json(checkedScenarioField('scenarioAssertions',validateScenarioAssertions)));scenarioAssertionsDirty=false;});
onFile('scenarioAssertionsImport',100000,data=>{if(scenarioJob)throw Error('Finish the running scenario first');const checked=validateScenarioAssertions(JSON.parse(data));if(!confirm('Replace the current scenario assertions?'))return;$('scenarioAssertions').value=json(checked);clearScenarioFieldError('scenarioAssertions');scenarioAssertionsDirty=false;});
onFile('scenarioImport',100000,data=>{const parsed=JSON.parse(data);expandScenario(parsed);if(scenarioDirty&&!confirm('Replace unexported scenario definition?'))return;$('scenarioDefinition').value=json(parsed);clearScenarioFieldError('scenarioDefinition');$('scenario').value='custom';scenarioDirty=false;});
$('scenarioDefinitionExport').onclick=()=>guard(()=>{const segments=scenarioSegments();expandScenario(segments);download('zarc-scenario-definition.json',json(segments));if($('scenario').value==='custom')scenarioDirty=false;});
let comparison=null,comparisonResult=null,calibration=null,calibrationOriginal=null,advancedResult=null,analysisResult=null,windowRange=null,analysisKey=null,seriesCache=null,statsCache=null,cursorQuery=null;
const recordedSeries=createRetainedSeriesCache(signalSeries,2);
function resetComparison(){clearComparisonReview();$('comparisonAligned').checked=false;$('compareRuns').disabled=!recording||!comparison;$('comparisonStatus').textContent=comparison?'Comparison loaded; confirm origins before comparing.':'No comparison loaded.';}
function installRecording(next){measurementTools.install(next);clearSamplePages();stopReplay();advancedResult=null;$('advancedResult').textContent='No analysis.';$('advancedExport').disabled=true;recording=next;resetMeasurementCatalog();recordedSeries.clear();cursorQuery=null;engineering.recordingChanged();opts('overlaySignal',[['','Off'],...next.catalog.map(d=>[signalKey(d),d.localId+' / '+d.clockDomain+' ('+d.unit+')'])]);$('overlaySignal').value='';installEventReplay(next);opts('derivedSignal',next.catalog.map(d=>[signalKey(d),d.localId+' / '+d.sourceId+' ('+d.unit+')']));analysisKey=null;seriesCache=null;statsCache=null;windowRange=null;analysisResult=null;resetComparison();opts('recordedSignal',next.catalog.map(d=>[signalKey(d),d.localId+' / '+d.sourceId+' ('+d.unit+')']));for(const id of ['measurementExport','measurementJson'])$(id).disabled=false;setupMeasurementViews(next);drawRecorded();}
function filteredMeasurementCatalog(){
 const clock=$('measurementCatalogClock').value,query=$('measurementCatalogQuery').value.trim().toLowerCase();
 return (recording?.catalog??[]).filter(d=>(!clock||d.clockDomain===clock)&&(!query||[d.localId,d.sourceId,d.clockDomain,d.unit,d.type].some(v=>String(v??'').toLowerCase().includes(query))));
}
function renderMeasurementCatalog(){
 const rows=filteredMeasurementCatalog(),owner=recording;
 table($('measurementCatalogRows'),[t('signal'),'Source',t('clockDomain'),'Unit',t('type'),'Action'],rows.slice(0,500).map(d=>[d.localId,d.sourceId,d.clockDomain,d.unit,d.type,button('Inspect signal',()=>guard(()=>{
  if(recording!==owner||!recording.catalog.some(x=>signalKey(x)===signalKey(d)))throw Error('Recording changed; refresh catalog.');
  stopReplay();$('recordedSignal').value=signalKey(d);drawRecorded();
 }))]));
 $('measurementCatalogStatus').textContent=recording?rows.length+' matching retained signal definitions · first 500 displayed · clock domains remain independent.':'No recording catalog loaded.';
 $('measurementCatalogExport').disabled=!recording;
}
function resetMeasurementCatalog(){
 $('measurementCatalogQuery').value='';
 const select=$('measurementCatalogClock');select.replaceChildren(new Option('All clocks',''),...[...new Set((recording?.catalog??[]).map(d=>d.clockDomain))].sort().map(d=>new Option(d,d)));
 renderMeasurementCatalog();
}
$('measurementCatalogClock').onchange=()=>guard(renderMeasurementCatalog);
$('measurementCatalogQuery').oninput=()=>guard(renderMeasurementCatalog);
$('measurementCatalogExport').onclick=()=>guard(()=>{
 if(!recording)throw Error('Open an admitted recording.');
 download('zarc-retained-signal-catalog.json',json({schema:'zarc.studio.retained-signal-catalog/1',identity:recording.identity,provenance:recording.provenance,clockFilter:$('measurementCatalogClock').value,query:$('measurementCatalogQuery').value.trim(),catalog:filteredMeasurementCatalog(),acceptance:'NOT RUN'}),'application/json');
});
function metric(label,value){const n=text('div','','metric');n.append(text('small',label),text('strong',value));return n;}
let replayTimer=null,replayIndex=0;
function stopReplay(){if(replayTimer!==null){clearInterval(replayTimer);replayTimer=null;}$('replayPlay').textContent=t('playRetained');}
function replayControls(){const count=seriesCache?.points.length??0;for(const id of ['replayPlay','replayPrev','replayNext','replayPosition','replayFirst','replayLast'])$(id).disabled=!count;$('replayPosition').max=String(Math.max(0,count-1));$('replayPosition').value=String(replayIndex);$('replayStatus').textContent=count?'Sample '+(replayIndex+1)+' / '+count+' · retained sequence; display playback, not source execution.':'No retained samples.';}
function moveReplay(index){if(!seriesCache?.points.length)return;replayIndex=Math.max(0,Math.min(seriesCache.points.length-1,index));$('cursorA').value=String(seriesCache.points[replayIndex].timestamp.timeMs);replayControls();drawRecorded();}
$('replayPrev').onclick=()=>guard(()=>{stopReplay();moveReplay(replayIndex-1);});$('replayNext').onclick=()=>guard(()=>{stopReplay();moveReplay(replayIndex+1);});$('replayPosition').oninput=()=>guard(()=>{stopReplay();moveReplay(Number($('replayPosition').value));});function selectedReplayRange(){
 const points=seriesCache?.points??[];
 if(!points.length)throw Error('No retained samples available.');
 if($('replayRange').value==='all')return {first:0,last:points.length-1};
 if(!windowRange||$('replayRange').value!=='window')throw Error('Choose a valid analysis window.');
 let first=-1,last=-1;
 for(let i=0;i<points.length;i++){const ms=points[i].timestamp.timeMs;if(ms>=windowRange[0]&&ms<=windowRange[1]){if(first<0)first=i;last=i;}}
 if(first<0)throw Error('No retained samples in the selected window.');
 return {first,last};
}
for(const id of ['replayInterval','replayRange'])$(id).onchange=()=>{stopReplay();};
$('replayFirst').onclick=()=>guard(()=>{stopReplay();moveReplay(selectedReplayRange().first);});
$('replayLast').onclick=()=>guard(()=>{stopReplay();moveReplay(selectedReplayRange().last);});
$('replayPlay').onclick=()=>guard(()=>{
 if(replayTimer!==null){stopReplay();return;}
 if(!seriesCache?.points.length)return;
 const {first,last}=selectedReplayRange(),interval=Number($('replayInterval').value),owner=recording,series=seriesCache,windowKey=JSON.stringify(windowRange),range=$('replayRange').value;
 if(![250,500,1000].includes(interval))throw Error('Unsupported display interval.');
 if(replayIndex<first||replayIndex>=last)moveReplay(first);
 if(first===last)return;
 $('replayPlay').textContent=t('pausePlayback');
 replayTimer=setInterval(()=>{try{
  if(!visiblePage('measurement')||recording!==owner||seriesCache!==series||$('replayRange').value!==range||Number($('replayInterval').value)!==interval||(range==='window'&&JSON.stringify(windowRange)!==windowKey)||replayIndex>=last){stopReplay();return;}
  moveReplay(replayIndex+1);if(replayIndex>=last)stopReplay();
 }catch(e){stopReplay();notify(e.message);}},interval);
});
let eventReplay=null,eventRecording=null,campaign=null,campaignEpoch=0;
function clearEventReplay(){eventReplay=null;eventRecording=null;opts('eventClock',[]);$('eventPosition').value='0';$('eventPosition').max='0';for(const id of ['eventFirst','eventPrevious','eventNext','eventLast','eventPosition'])$(id).disabled=true;$('eventRetention').textContent='No recording.';$('eventSignals').replaceChildren();$('eventRows').replaceChildren();}
function installEventReplay(r){eventRecording=r;eventReplay=playback(r);opts('eventClock',[...new Set([...r.catalog.map(d=>d.clockDomain),...r.events.map(e=>e.timestamp.clockDomain)])].sort().map(d=>[d,d]));$('eventPosition').max=String(eventReplay.length);renderEventReplay();}
function renderEventReplay(){if(!eventReplay||!$('eventClock').value)return;const pos=eventReplay.position,domain=$('eventClock').value;const now=eventReplay.clockTime(domain),v=eventReplay.inspect({clockDomain:domain,nowMs:now,eventLimit:256});$('eventPosition').value=String(pos);$('eventPosition').disabled=!eventReplay.length;$('eventFirst').disabled=$('eventPrevious').disabled=pos===0;$('eventNext').disabled=$('eventLast').disabled=pos===eventReplay.length;$('eventRetention').textContent=pos+' / '+v.length+' retained events consumed · evicted events: '+v.dropped+' · evicted signal samples: '+v.droppedSignals+' · '+domain+' · '+now+' ms';table($('eventSignals'),[t('signal'),'Source','Value','Quality','Time (ms)','Sequence'],v.rows.map(x=>[x.definition.localId,x.definition.sourceId,x.quality==='valid'?x.value+' '+x.definition.unit:null,x.quality,x.timestamp?.timeMs,x.sequence]));table($('eventRows'),['Sequence','Time (ms)',t('type'),'Observation'],v.events.slice(-256).map(e=>[e.sequence,e.timestamp.timeMs,e.type,json(e.payload)]));}
function moveEvent(pos){if(!eventReplay)return;eventReplay.seek(pos);renderEventReplay();}
$('eventClock').onchange=()=>guard(renderEventReplay);$('eventPosition').oninput=()=>guard(()=>moveEvent(Number($('eventPosition').value)));$('eventFirst').onclick=()=>guard(()=>moveEvent(0));$('eventPrevious').onclick=()=>guard(()=>moveEvent(eventReplay.position-1));$('eventNext').onclick=()=>guard(()=>moveEvent(eventReplay.position+1));$('eventLast').onclick=()=>guard(()=>moveEvent(eventReplay.length));
function clearCampaign(){campaign=null;campaignEpoch++;$('campaignFrame').disabled=true;$('campaignNodes').replaceChildren();$('campaignEvidence').textContent='';$('campaignStatus').textContent='No campaign admitted.';}
function drawCampaign(){if(!campaign)return;const frame=campaign.frames[Number($('campaignFrame').value)-1];if(!frame)return;const o=frame.outputs;$('campaignStatus').textContent='Historical grant '+frame.sequence+' / '+campaign.frames.length+' · '+frame.end_ms+' logical ms · acceptance NOT RUN';$('campaignNodes').replaceChildren(...['front','rear'].map(role=>metric(role.toUpperCase()+' · ADC / output',o[role].adc+' / '+o[role].output)),...['body','power'].map(role=>metric(role.toUpperCase()+' demand',o[role].demand)),metric('HPC output mask',o.hpc.bits));$('campaignEvidence').textContent=json({sourceRevision:campaign.sourceRevision,artifactSha256:campaign.artifactSha256,projectSha256:campaign.projectSha256,quality:campaign.quality,sourceAuthentication:campaign.sourceAuthentication,rawCaptureVerification:campaign.rawCaptureVerification,acceptance:campaign.acceptance,frame});}
for(const id of ['campaignFile','campaignDigest','campaignRevision'])$(id).addEventListener(id==='campaignFile'?'change':'input',clearCampaign);
$('campaignImport').onclick=()=>guard(async()=>{clearCampaign();const attempt=campaignEpoch,f=$('campaignFile').files[0],expectedSha256=$('campaignDigest').value.trim(),expectedSourceRevision=$('campaignRevision').value.trim();if(!f||f.size>MAX_P01_CAMPAIGN_BYTES)throw Error('Choose a bounded local campaign report.');const next=await importP01Campaign(new Uint8Array(await f.arrayBuffer()),{expectedSha256,expectedSourceRevision});if(attempt!==campaignEpoch)return;campaign=next;$('campaignFrame').max=String(next.frames.length);$('campaignFrame').value='1';$('campaignFrame').disabled=false;drawCampaign();});
$('campaignFrame').oninput=()=>guard(drawCampaign);
let recordedSamplePage=0,overlaySamplePage=0,recordedSampleKey='',overlaySampleKey='';
function showSamplePage(root,status,previous,next,points,index,definition){const p=accessibleSamplePage(points,index);table($(root),['Source time (ms)','Quality','Value','Unit'],p.rows.map(s=>[s.timestamp.timeMs,s.quality,s.value,definition.unit]));$(previous).disabled=!p.hasPrevious;$(next).disabled=!p.hasNext;const message=p.count?t('a11ySampleRange',{start:i18n.number(p.start+1),end:i18n.number(p.end),count:i18n.number(p.count),signal:definition.localId}):t('a11yNoSamples');if($(status).textContent!==message)$(status).textContent=message;return p.page;}
for(const [id,delta] of [['recordedPrev',-1],['recordedNext',1],['overlayPrev',-1],['overlayNext',1]])$(id).onclick=()=>guard(()=>{if(id.startsWith('recorded'))recordedSamplePage+=delta;else overlaySamplePage+=delta;drawRecorded();if($(id).disabled){const other=id.endsWith('Prev')?id.replace('Prev','Next'):id.replace('Next','Prev');if(!$(other).disabled)$(other).focus();}});
function clearSamplePages(){recordedSamplePage=overlaySamplePage=0;recordedSampleKey=overlaySampleKey='';for(const id of ['recordedPrev','recordedNext','overlayPrev','overlayNext'])$(id).disabled=true;$('recordedSampleStatus').textContent='No retained samples.';$('overlaySampleStatus').textContent='No comparison samples.';$('overlaySampleTable').replaceChildren();}
function drawRecorded(){const key=$('recordedSignal').value;if(!recording||!key)return;
 if(analysisKey!==key||!seriesCache){stopReplay();replayIndex=0;analysisKey=key;seriesCache=recordedSeries.get(recording,key);statsCache=['number','integer'].includes(seriesCache.definition.type)?measurementStatistics(recording,key):null;const pts=seriesCache.points,first=pts[0]?.timestamp.timeMs??0,last=pts.at(-1)?.timestamp.timeMs??first;windowRange=[first,last];$('windowStart').value=first;$('windowEnd').value=last;for(const [id,v] of [['cursorA',first],['cursorB',last]]){const el=$(id);el.min=first;el.max=last;el.value=v;el.disabled=!pts.length;}resetComparison();replayControls();}
 const s=seriesCache,prepared=s.plotWindow(windowRange),points=prepared.retained,a=Number($('cursorA').value),b=Number($('cursorB').value);
 const plotted=prepared.points;chart($('recordedPlot'),plotted,[a,b],windowRange,prepared);measurementTools.render(windowRange,s.definition.clockDomain,[a,b]);if($('histogramRows').offsetWidth){const h=prepared.histogram();table($('histogramRows'),['Lower ('+s.definition.unit+')','Upper','Count'],h.bins.map(b=>[b.lower.toPrecision(4),b.upper.toPrecision(4),b.count]));}renderOverlay(s,a,b);
 const pageKey=JSON.stringify([key,windowRange]);if(pageKey!==recordedSampleKey){recordedSampleKey=pageKey;recordedSamplePage=0;}recordedSamplePage=showSamplePage('recordedRows','recordedSampleStatus','recordedPrev','recordedNext',points,recordedSamplePage,s.definition);
 $('recordingInfo').textContent='Historical · '+s.identity.mode+' · '+s.definition.clockDomain+' · '+s.definition.unit+' · '+points.length+' of '+s.points.length+' retained samples (accessible pages of up to 200).';
 cursorQuery??=createMeasurementCursor(recording);const ca=cursorQuery(s.definition.clockDomain,a,[key]),cb=cursorQuery(s.definition.clockDomain,b,[key]),av=ca.signals[0],bv=cb.signals[0],fmt=x=>x.quality==='valid'?String(x.value)+' '+s.definition.unit:x.quality,delta=av.quality==='valid'&&bv.quality==='valid'&&typeof av.value==='number'&&typeof bv.value==='number'&&Number.isFinite(bv.value-av.value)?bv.value-av.value:null;
 $('cursorResult').replaceChildren(metric('A · '+a+' ms',fmt(av)),metric('B · '+b+' ms',fmt(bv)),metric('Δt (B − A)',String(b-a)+' ms'),metric('Δ value',delta===null?'Unavailable':delta.toPrecision(5)+' '+s.definition.unit));
 const windowStats=statsCache?prepared.statistics():null;
 const statsMetrics=(label,stats)=>[metric(label+' valid / retained samples',stats.validSamples+' / '+stats.retainedSamples),...['min','max','mean','rms','populationStdDev'].map(k=>metric(label+' '+k,stats[k]===null?'Unavailable':stats[k].toPrecision(5)+' '+s.definition.unit))];
 $('signalStats').replaceChildren(...(statsCache?[...statsMetrics('Full recording',statsCache),...statsMetrics('Selected window',windowStats)]:[metric('Statistics','Non-numeric signal')]));
 analysisResult={classification:'Retained observation analysis; not qualification',window:windowRange.slice(),cursorA:ca,cursorB:cb,statisticsFullRecording:statsCache,statisticsSelectedWindow:windowStats};
 for(const id of ['applyWindow','resetWindow','analysisExport'])$(id).disabled=false;
}
// Mission §30 measurement view surfaces: bounded read-only views over the
// retained recording (multi-axis, oscilloscope, digital, numeric, gauge).
function redrawMeasurementViews(){
 const host=$('measurementViews'),status=$('measurementViewStatus');
 if(!recording){host.replaceChildren();status.textContent=t('noRecording');return;}
 const view=$('measurementView').value,primary=$('recordedSignal').value;
 const keys=[...$('measurementViewSignals').selectedOptions].map(o=>o.value);
 if(!keys.length&&primary)keys.push(primary);
 const definition=recording.catalog.find(d=>signalKey(d)===(primary||keys[0]))??recording.catalog[0];
 const clockDomain=definition?.clockDomain??'simulation';
 let nowMs=0;
 for(let i=recording.events.length-1;i>=0;i--){const e=recording.events[i];if(e.timestamp?.clockDomain===clockDomain&&Number.isFinite(e.timestamp.timeMs)){nowMs=e.timestamp.timeMs;break;}}
 // The view models refuse selections they cannot honour (e.g. multi-axis over
 // a boolean signal). A refusal is a status-line fact, never a crash: this
 // runs unguarded inside installRecording, where a throw would strand the
 // workspace on the previous page.
 let result;
 try{
  result=renderMeasurementViews(host,recording,{view,clockDomain,keys:keys.slice(0,8),key:primary||keys[0]||null,windowMs:10000,nowMs,connected:true});
 }catch(e){
  host.replaceChildren();
  status.textContent='View refused: '+(e?.message??String(e))+'. Choose a signal this view admits; the recording stays retained.';
  return;
 }
 status.textContent=result.status;
}
function setupMeasurementViews(next){
 const select=$('measurementViewSignals');
 select.replaceChildren(...next.catalog.map(d=>{const o=document.createElement('option');o.value=signalKey(d);o.textContent=d.localId+' / '+d.sourceId+' ('+d.unit+')';return o;}));
 // Default the view selection to the first numeric signal so the default
 // multi-axis surface renders instead of opening on a refusal.
 const firstNumeric=next.catalog.find(d=>d.type==='number'||d.type==='integer');
 if(firstNumeric)select.value=signalKey(firstNumeric);
 select.disabled=false;$('measurementViewApply').disabled=false;
 redrawMeasurementViews();
}
function clearMeasurementViews(){
 $('measurementViews').replaceChildren();
 const select=$('measurementViewSignals');select.replaceChildren();select.disabled=true;
 $('measurementViewApply').disabled=true;$('measurementViewStatus').textContent=t('noRecording');
}
function renderOverlay(s,a,b){if(!$('overlayPlot').offsetWidth)return;const key=$('overlaySignal').value;const clear=()=>{$('overlaySampleTable').replaceChildren();$('overlayPrev').disabled=$('overlayNext').disabled=true;$('overlaySampleStatus').textContent='No comparison samples.';overlaySampleKey='';};if(!key){$('overlaySummary').textContent='No comparison selected.';chart($('overlayPlot'),[]);clear();return;}const o=recordedSeries.get(recording,key);if(o.definition.clockDomain!==s.definition.clockDomain){$('overlaySummary').textContent='Different source clock domains — comparison refused.';chart($('overlayPlot'),[]);clear();return;}const prepared=o.plotWindow(windowRange),retained=prepared.retained,points=prepared.points;chart($('overlayPlot'),points,[a,b],windowRange,prepared);const pageKey=JSON.stringify([key,windowRange]);if(pageKey!==overlaySampleKey){overlaySampleKey=pageKey;overlaySamplePage=0;}overlaySamplePage=showSamplePage('overlaySampleTable','overlaySampleStatus','overlayPrev','overlayNext',retained,overlaySamplePage,o.definition);const p=prepared.plot();$('overlaySummary').textContent=o.definition.localId+' · '+o.definition.unit+' · '+o.definition.clockDomain+' · '+p.validCount+' valid samples; independent vertical scale.';}
$('overlaySignal').onchange=()=>guard(drawRecorded);for(const d of $('overlayPlot').closest('details')?[ $('overlayPlot').closest('details') ]:[])d.addEventListener('toggle',()=>{if(d.open)guard(drawRecorded);});
function resetWindow(){analysisKey=null;drawRecorded();}
$('applyWindow').onclick=()=>guard(()=>{if(!seriesCache)return;const a=Number($('windowStart').value),b=Number($('windowEnd').value);if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<0||b<a)throw Error('Use an ordered, nonnegative integer time window.');stopReplay();windowRange=[a,b];drawRecorded();});
$('resetWindow').onclick=()=>guard(resetWindow);
for(const id of ['cursorA','cursorB'])$(id).onchange=()=>guard(drawRecorded);
onFile('measurementOpen',16000000,(data,file)=>installRecording(file.name.toLowerCase().endsWith('.csv')?importMeasurementCSV(data):importMeasurementJSON(data)));
$('recordedSignal').onchange=()=>guard(()=>{drawRecorded();redrawMeasurementViews();});
$('measurementView').onchange=()=>guard(redrawMeasurementViews);
$('measurementViewApply').onclick=()=>guard(redrawMeasurementViews);
$('measurementExport').onclick=()=>guard(()=>{if(recording)download('zarc-measurement.csv',exportMeasurementCSV(recording),'text/csv');});
$('measurementJson').onclick=()=>guard(()=>{if(recording)download('zarc-measurement.json',exportMeasurementJSON(recording));});
$('inspectCapture').onclick=()=>guard(()=>{const r=capturing?capture.export():lastCapture;if(r){installRecording(r);navigate('measurement');}});
$('analysisExport').onclick=()=>{if(analysisResult)download('zarc-measurement-analysis.json',json(analysisResult));};
onFile('comparisonOpen',16000000,(data,file)=>{comparison=file.name.toLowerCase().endsWith('.csv')?importMeasurementCSV(data):importMeasurementJSON(data);resetComparison();});
let comparisonPage=0;
function clearComparisonReview(){
 comparisonResult=null;comparisonPage=0;$('comparisonExport').disabled=true;$('comparisonRows').replaceChildren();$('comparisonSummary').textContent='';$('comparisonPageStatus').textContent='No comparison rows.';
 for(const id of ['comparisonFilter','comparisonPrev','comparisonNext'])$(id).disabled=true;
}
// PRD-090 seam (slice 1): comparisonSummaryFor moved verbatim to studio/analysis.mjs. It reads only
// its argument and the machine marker 'NOT RUN', so it is reachable from a Node test there.
function renderComparisonReview(){
 if(!comparisonResult)return;
 const filter=$('comparisonFilter').value,rows=comparisonResult.rows.filter(r=>filter==='all'||(filter==='matched'?Number.isFinite(r.delta):!Number.isFinite(r.delta)));
 comparisonPage=Math.max(0,Math.min(comparisonPage,Math.ceil(rows.length/200)-1));const start=comparisonPage*200;
 table($('comparisonRows'),['Source time (ms)','Left','Right','Delta'],rows.slice(start,start+200).map(r=>[r.timeMs,r.left?.quality==='valid'?r.left.value:r.left?.quality??'Missing',r.right?.quality==='valid'?r.right.value:r.right?.quality??'Missing',r.delta]));
 $('comparisonPageStatus').textContent=rows.length?(start+1)+'–'+Math.min(start+200,rows.length)+' of '+rows.length+' exact timestamps':'No matching timestamps.';
 $('comparisonPrev').disabled=comparisonPage===0;$('comparisonNext').disabled=start+200>=rows.length;$('comparisonFilter').disabled=false;
}
$('compareRuns').onclick=()=>guard(()=>{
 clearComparisonReview();if(!recording||!comparison)return;
 try{comparisonResult=compareRuns(recording,comparison,$('recordedSignal').value,{aligned:$('comparisonAligned').checked});}catch(e){$('comparisonStatus').textContent=e.message;throw e;}
 $('comparisonSummary').textContent=json(comparisonSummaryFor(comparisonResult));$('comparisonFilter').value='all';renderComparisonReview();
 $('comparisonStatus').textContent=comparisonResult.rows.length+' exact timestamp rows. '+comparisonResult.alignment;$('comparisonExport').disabled=false;
});
$('comparisonFilter').onchange=()=>guard(()=>{comparisonPage=0;renderComparisonReview();});
$('comparisonPrev').onclick=()=>guard(()=>{comparisonPage--;renderComparisonReview();});
$('comparisonNext').onclick=()=>guard(()=>{comparisonPage++;renderComparisonReview();});
$('comparisonAligned').onchange=()=>{clearComparisonReview();$('comparisonStatus').textContent='Alignment confirmation changed; compare again.';};
$('comparisonExport').onclick=()=>{if(comparisonResult)download('zarc-comparison.json',json({...comparisonResult,summary:comparisonSummaryFor(comparisonResult)}));};
function renderCalibration(){if(!calibration){$('calibrationApply').disabled=true;$('calibrationDifference').disabled=true;return;}const id=$('calibrationParam').value,p=calibration.parameters.find(p=>p.id===id);$('calibrationStatus').textContent=calibration.datasetId+' · revision '+calibration.revision+' · local offline document';$('calibrationRows').replaceChildren();$('calibrationApply').disabled=!p;$('calibrationDifference').disabled=!calibrationOriginal;if(!p)return;$('calibrationIndex').max=String(p.values.length-1);const model=calibrationTable(calibration,id),rows=model.rows.flatMap(r=>r.cells.map(c=>[c.index,r.coordinate??'Scalar',c.coordinate??'—',c.value,button('Edit',()=>{const v=prompt('New value ('+p.unit+'), '+p.min+' to '+p.max,c.value);if(v===null)return;if(!v.trim())throw Error(t('numericRequired'));calibration=editCalibration(calibration,id,c.index,Number(v));calibrationDirty=true;renderCalibration();})]));table($('calibrationRows'),['Index','Axis 1','Axis 2','Value ('+p.unit+')','Action'],rows.slice(0,256));if(rows.length>256)$('calibrationRows').append(text('p','First 256 cells displayed. Export retains all values.','hint'));}
onFile('calibrationOpen',8000000,data=>{if(calibrationDirty&&!confirm('Replace unexported calibration changes?'))return;calibration=validateCalibration(JSON.parse(data));calibrationOriginal=structuredClone(calibration);calibrationDirty=false;$('calibrationDiffResult').textContent='';opts('calibrationParam',calibration.parameters.map(p=>[p.id,p.id+' ('+p.unit+')']));$('calibrationExport').disabled=false;renderCalibration();});
function advanced(fn){return ()=>guard(()=>{advancedResult=null;$('advancedExport').disabled=true;if(!recording||!$('recordedSignal').value)throw Error(t('openRecordingFirst'));advancedResult=fn();$('advancedResult').textContent=json(advancedResult);$('advancedExport').disabled=false;});}
 $('cadenceCheck').onclick=advanced(()=>measurementCadence(recording,$('recordedSignal').value,Number($('cadencePeriod').value)));
 $('frequencyCheck').onclick=advanced(()=>measurementSpectrum(recording,$('recordedSignal').value));
 $('deriveCheck').onclick=advanced(()=>deriveMeasurement(recording,$('recordedSignal').value,$('derivedSignal').value,$('derivedOperator').value));
 $('deriveExpressionCheck').onclick=advanced(()=>deriveMeasurementExpression(recording,$('recordedSignal').value,$('derivedSignal').value,JSON.parse($('derivedExpression').value)));
 $('advancedExport').onclick=()=>{if(advancedResult)download('zarc-advanced-analysis.json',json(advancedResult));};
 $('calibrationApply').onclick=()=>guard(()=>{if(!calibration||!$('calibrationValue').value.trim())throw Error(t('finiteCalibration'));calibration=editCalibration(calibration,$('calibrationParam').value,Number($('calibrationIndex').value),Number($('calibrationValue').value));calibrationDirty=true;renderCalibration();});
 $('calibrationDifference').onclick=()=>guard(()=>{$('calibrationDiffResult').textContent=json(compareCalibration(calibrationOriginal,calibration));});
 $('calibrationParam').onchange=()=>guard(renderCalibration);$('calibrationExport').onclick=()=>{if(calibration){download('zarc-calibration.json',json(calibration));calibrationDirty=false;}};
let diagnosticModel=null,diagnosticInventory=[],diagnosticTrace=null;
// Mission §32: the virtual UDS-style session state machine (diagnostics/
// session.mjs) visualised as a studio surface. The target is the virtual
// diagnostic environment over the project's declared ECUs; nothing physical,
// no transport and no external ECU programming is involved.
let diagSession=null,diagEnvironment=null;
function ensureDiagnosticSession(){
 if(diagSession)return diagSession;
 const ecus=project.snapshot().ecus.map(e=>({id:e.id,label:e.name}));
 if(!ecus.length)throw Error('The active project declares no ECUs; open a project with a virtual ECU inventory first.');
 const channels=ecus.map((e,index)=>({id:'ch-'+index,ecuId:e.id,unit:['m/s','kWh','%'][index%3],nominal:[10,1,80][index%3],tolerance:2,dtcCode:['100001','200002','300003'][index%3]}));
 diagEnvironment=createVirtualDiagnosticEnvironment({environmentId:'studio-diag-'+projectId,ecus,channels});
 // The session only ever sees the closed diagnostic target surface
 // (listFaultMemory/clearFaultMemory/health); handing it the whole environment
 // would be refused by the session model's exact-shape check, so the control
 // must pass diagnosticTarget() like tools/demo-d.mjs does.
 diagSession=createDiagnosticSession({sessionId:'studio-session',target:diagEnvironment.diagnosticTarget(),informationClass:'SIMULATED'});
 return diagSession;
}
function renderDiagnosticSession(){
 const status=$('diagSessionStatus');
 if(!diagSession){status.textContent=guidanceText('diagSessionStatus');return;}
 status.textContent='Session '+diagSession.state+' · kind '+diagSession.kind+' · '+diagSession.requestLog.length+' logged requests · SIMULATED, acceptance NOT RUN';
 const log=$('diagSessionLog');log.replaceChildren();
 const entries=diagSession.requestLog.slice(-25);
 if(entries.length)table(log,['Sequence',t('service'),'Declared clock (ms)'],entries.map(e=>[String(e.request.sequence),e.request.service,String(e.request.timeMs)]));
 else log.append(text('p','No requests logged yet.','hint'));
}
function diagnosticRequest(service,params){
 let session;
 // A refused session creation must never read as a silent no-op: the status
 // line carries the refusal reason as well as the guard notice.
 try{session=ensureDiagnosticSession();}
 catch(e){$('diagSessionStatus').textContent='Virtual session not started: '+(e?.message??String(e));throw e;}
 const timeMs=Number($('diagSessionClock').value);
 if(!Number.isSafeInteger(timeMs)||timeMs<0)throw Error('The declared session clock must be a non-negative integer number of milliseconds.');
 const response=session.request(service,params,timeMs);
 $('diagSessionResult').textContent=json(response);
 renderDiagnosticSession();
}
$('diagSessionStart').onclick=()=>guard(()=>diagnosticRequest('session-control',{action:'start'}));
$('diagSessionStop').onclick=()=>guard(()=>diagnosticRequest('session-control',{action:'stop'}));
$('diagSessionKindSet').onclick=()=>guard(()=>diagnosticRequest('session-control',{action:'set-kind',kind:$('diagSessionKind').value}));
$('diagReadFaults').onclick=()=>guard(()=>diagnosticRequest('read-fault-memory',null));
$('diagClearFaults').onclick=()=>guard(()=>diagnosticRequest('clear-fault-memory',null));
$('diagReadHealth').onclick=()=>guard(()=>diagnosticRequest('read-ecu-health',null));
$('diagInspectState').onclick=()=>guard(()=>diagnosticRequest('inspect-service-state',null));
function clearIntegratedReport(message='No integrated report prepared.'){
 integratedReportEpoch++;integratedReport=null;$('integratedReportExport').disabled=true;$('integratedReportDetails').textContent='';$('integratedReportStatus').textContent=message;
}
let workflowReview=null;
function clearWorkflowReview(){
 workflowReview=null;$('workflowRows').replaceChildren();$('workflowNext').disabled=$('workflowExport').disabled=true;$('workflowStatus').textContent='Refresh readiness for the current project.';
}
function workflowSnapshot(){
 const p=project.snapshot(),configuration=serializeProject(p),d=draft.snapshot().draft;
 commitSource();
 const activeOperations=Boolean(scenarioJob||capturing||assetBusy||video||development.active()||engineering.active()||draft.busy()||projectServices.busy()||engine.status==='running');
 const scenarioMatches=Boolean(scenarioReport&&serializeProject(scenarioReport.project)===configuration);
 const rows=[
  {id:'configuration',page:'architecture',stage:'Architecture and configuration',state:p.ecus.length&&p.services.length?'DECLARED':'NEEDS_REVIEW',ready:Boolean(p.ecus.length&&p.services.length),detail:p.ecus.length+' ECUs; '+p.services.length+' declared services'},
  {id:'requirements',page:'requirements',stage:'Local requirements and traceability',state:d.records.length?'RECORDS_PRESENT':'NOT PREPARED',ready:d.records.length>0,detail:d.records.length+' draft records; '+d.records.filter(r=>!r.links.length).length+' without declared links'},
  {id:'source',page:'software',stage:'Source and build preparation',state:sourceDocs.some(x=>x.text.trim())?'LOCAL_SOURCE_PRESENT':'NOT PREPARED',ready:sourceDocs.some(x=>x.text.trim()),detail:sourceDocs.length+' scratch documents; host build not assessed'},
  {id:'simulation',page:'simulation',stage:'Synthetic scenario review',state:scenarioMatches?'LOCAL_RESULT_PRESENT':'NO CURRENT RESULT',ready:scenarioMatches,detail:scenarioMatches?'Recorded assertions: '+scenarioReport.assertionReview.status:'Prepare a bounded scenario and execute explicitly'},
  {id:'measurement',page:'measurement',stage:'Historical measurement review',state:recording?'RECORDING_PRESENT':'NOT PREPARED',ready:Boolean(recording),detail:recording?recording.events.length+' retained events; origin and configuration association require review':'No recording loaded'},
  {id:'diagnostics',page:'diagnostics',stage:'Offline diagnostic review',state:diagnosticInventory.length?'RECORDS_PRESENT':'NOT PREPARED',ready:diagnosticInventory.length>0,detail:diagnosticInventory.length+' offline reviews; physical health unknown'},
  {id:'evidence',page:'verification',stage:'Verification evidence review',state:evidenceReferences.length?'REFERENCES_PRESENT':'NOT PREPARED',ready:evidenceReferences.length>0,detail:evidenceReferences.length+' digest references; acceptance not established'},
  {id:'report',page:'project',stage:'Project report and export',state:integratedReport?'REPORT_PREPARED':'NOT PREPARED',ready:Boolean(integratedReport&&integratedReport.stamp===JSON.stringify(collectIntegratedSummary())),detail:'Review and export supported artifacts explicitly'}
 ];
 return {configuration,activeOperations,rows};
}
function checkedWorkflow(){
 if(!workflowReview||workflowReview.owner!==projectId||workflowReview.generation!==generation||workflowReview.stamp!==JSON.stringify(workflowSnapshot())){
  clearWorkflowReview();throw Error('Project or workflow readiness changed; refresh the checklist.');
 }
 return workflowReview;
}
$('workflowRefresh').onclick=()=>guard(()=>{
 clearWorkflowReview();const data=workflowSnapshot();
 workflowReview={owner:projectId,generation,stamp:JSON.stringify(data),data};
 table($('workflowRows'),['Stage','Recorded state','Review detail',t('menuWorkspace')],data.rows.map(r=>[r.stage,r.state,r.detail,button('Open',()=>{checkedWorkflow();navigate(r.page);})]));
 $('workflowNext').disabled=data.activeOperations||data.rows.every(r=>r.ready);
 $('workflowExport').disabled=false;
 $('workflowStatus').textContent=data.rows.filter(r=>r.ready).length+' / '+data.rows.length+' local readiness indicators present · '+(data.activeOperations?'active operation; next stage recommendation paused · ':'')+'not implementation coverage or qualification.';
});
$('workflowNext').onclick=()=>guard(()=>{
 const review=checkedWorkflow(),next=review.data.rows.find(r=>!r.ready);
 if(review.data.activeOperations||!next)throw Error('Finish active operations or review the recorded stages first.');
 navigate(next.page);notify('Review stage: '+next.stage+'. No operation started.');
});
$('workflowExport').onclick=()=>guard(async()=>{
 const review=checkedWorkflow(),digest=await evidenceDigest(review.data.configuration);
 if(checkedWorkflow()!==review)throw Error('Workflow snapshot changed.');
 download('zarc-engineering-workflow-readiness.json',json({schema:'zarc.studio.engineering-workflow-readiness/1',configurationSha256:digest.sha256,activeOperations:review.data.activeOperations,stages:review.data.rows,scope:'LOCAL_RECORD_PRESENCE_ONLY',acceptance:'NOT RUN'}));
});
function collectIntegratedSummary(){
 commitSource();
 const p=project.snapshot(),configuration=serializeProject(p),d=draft.snapshot().draft,twinState=twin.snapshot(),available=availability(p);
 const requirementKinds={},linkKinds={};
 for(const r of d.records){requirementKinds[r.kind]=(requirementKinds[r.kind]??0)+1;for(const link of r.links)linkKinds[link.kind]=(linkKinds[link.kind]??0)+1;}
 return {configuration,summary:{
  project:{name:p.name,kind:p.kind,architecture:p.architecture,ecus:p.ecus.length,declaredEnabledEcus:p.ecus.filter(e=>e.enabled).length,services:p.services.length,declaredAvailableServices:p.services.filter(s=>available[s.id]===true).length,links:p.links.length},
  source:{scratchDocuments:sourceDocs.length,modifiedDocuments:sourceDocs.filter(x=>x.dirty).length,hostBuildVerification:'NOT ASSESSED'},
  requirements:{revision:d.revision,state:d.state,recordCount:d.records.length,recordKinds:requirementKinds,declaredLinkCounts:linkKinds,recordsWithNoDeclaredLinks:d.records.filter(r=>!r.links.length).length,controlledBaselineAcceptance:'NOT ASSESSED'},
  simulation:{referenceStatus:engine.status,logicalTicks:observation.clock.ticks,retainedProfiles:scenarioProfiles.length,profilesMatchingConfiguration:scenarioProfiles.filter(e=>e.profile.configuration===configuration).length,scenarioOperation:scenarioJob?'RUNNING':'NOT RUNNING',latestScenario:scenarioReport?{runId:scenarioReport.runId,assertions:scenarioReport.assertionReview.status,retainedFrames:scenarioReport.output.frames.length,droppedFrames:scenarioReport.output.dropped,configurationMatches:serializeProject(scenarioReport.project)===configuration}:null},
  measurement:recording?{identity:recording.identity,provenance:recording.provenance,signals:recording.catalog.length,retainedEvents:recording.events.length,evictedEvents:recording.dropped,clockDomains:[...new Set(recording.catalog.map(x=>x.clockDomain))].sort()}:null,
  twin:{importedDataset:twinState.imported?{datasetId:twinState.imported.datasetId,revision:twinState.imported.revision,components:twinState.imported.nodes.length,relationships:twinState.imported.edges.length}:null,inspectionBookmarks:twinState.inspectionBookmarks?.length??0,physicalGeometryVerification:'NOT ASSESSED'},
  diagnostics:{retainedReviews:diagnosticInventory.map(e=>({datasetId:e.review.datasetId,origin:e.review.origin,inventory:e.review.inventory.length,faults:e.review.faults.length,communicationRecords:e.review.messages.length})),activeDataset:diagnosticModel?.datasetId??null,physicalHealth:'UNKNOWN'},
  evidence:{referenceCount:evidenceReferences.length,references:evidenceReferences.map(e=>({kind:e.kind,sha256:e.sha256,bytes:e.bytes,configurationSha256:e.configurationSha256,authentication:e.authentication,acceptance:e.acceptance}))},
  scope:'DECLARED_CONFIGURATION_AND_LOCAL_REVIEW_SUMMARIES',acceptance:'NOT RUN'
 }};
}
$('integratedReportRefresh').onclick=()=>guard(async()=>{
 clearIntegratedReport();const attempt=integratedReportEpoch,owner=projectId,revision=generation,snapshot=collectIntegratedSummary(),stamp=JSON.stringify(snapshot);
 $('integratedReportStatus').textContent='Preparing configuration-bound report.';
 const digest=await evidenceDigest(snapshot.configuration);
 if(attempt!==integratedReportEpoch||owner!==projectId||revision!==generation||stamp!==JSON.stringify(collectIntegratedSummary()))throw Error('Project or review summaries changed while preparing report; refresh.');
 const report={schema:'zarc.studio.integrated-engineering-report/1',configurationSha256:digest.sha256,configurationBytes:digest.bytes,configurationEncoding:'UTF-8 canonical portable configuration',...snapshot.summary,limitations:['Summary only; no source text, raw observations, original evidence files or credentials included.','Declared links and recorded assertions are not independent verification.','Native builds, deployment, physical qualification and controlled baseline approval not assessed.']};
 integratedReport={owner,revision,stamp,report};
 $('integratedReportDetails').textContent=json(report);$('integratedReportStatus').textContent='Prepared local engineering report · '+digest.sha256.slice(0,12)+' · acceptance NOT RUN.';
 $('integratedReportExport').disabled=false;
});
$('integratedReportExport').onclick=()=>guard(()=>{
 const r=integratedReport;if(!r||r.owner!==projectId||r.revision!==generation||r.stamp!==JSON.stringify(collectIntegratedSummary())){clearIntegratedReport('Report stale; prepare a new snapshot.');throw Error('Project report changed; refresh before exporting.');}
 download('zarc-integrated-engineering-report.json',json(r.report));
});
function clearDiagnosticTrace(){
 diagnosticTrace=null;$('diagnosticTraceRows').replaceChildren();$('diagnosticTraceExport').disabled=true;$('diagnosticTraceRefresh').disabled=!diagnosticModel;$('diagnosticTraceStatus').textContent='Review current offline dataset and declared project identifiers.';
}
function currentDiagnosticTrace(){
 return diagnosticTrace&&diagnosticTrace.owner===projectId&&diagnosticTrace.review===diagnosticModel&&diagnosticTrace.configuration===serializeProject(project.snapshot());
}
$('diagnosticTraceRefresh').onclick=()=>guard(()=>{
 clearDiagnosticTrace();if(!diagnosticModel)throw Error('Open an offline diagnostic review.');
 const p=project.snapshot(),configuration=serializeProject(p),review=diagnosticModel,owner=projectId;
 const rows=review.inventory.map(e=>{
  const matches=p.ecus.filter(c=>c.id===e.id);
  return {diagnosticId:e.id,diagnosticLabel:e.label,component:matches.length===1?{id:matches[0].id,name:matches[0].name}:null,match:matches.length===1?'EXACT_DECLARED_IDENTIFIER':'UNRESOLVED',faultReferences:review.faults.filter(f=>f.ecu===e.id).map(f=>f.id),communicationRecords:review.messages.filter(m=>m.ecu===e.id).length};
 });
 diagnosticTrace={owner,configuration,review,rows};
 table($('diagnosticTraceRows'),['Diagnostic ECU','Declared component','Fault references','Communication records','Navigation'],rows.map(r=>[r.diagnosticId,r.component?.name??'Unresolved',r.faultReferences.join(', ')||'None',r.communicationRecords,r.component?button('Inspect declared ECU',()=>{
  if(!currentDiagnosticTrace())throw Error('Project or diagnostic review changed; refresh trace.');
  if(confirm('Inspect the virtual ECU with the same declared identifier? This is not a verified physical mapping.')){pick(r.component.id);navigate('vehicle');}
 }):'No exact match']));
 $('diagnosticTraceStatus').textContent=rows.filter(r=>r.component).length+' / '+rows.length+' exact identifier candidates; source authentication and physical identity NOT VERIFIED.';
 $('diagnosticTraceExport').disabled=false;
});
$('diagnosticTraceExport').onclick=()=>guard(()=>{
 if(!currentDiagnosticTrace()){clearDiagnosticTrace();throw Error('Trace is stale; refresh before export.');}
 const d=diagnosticTrace;
 download('zarc-diagnostic-component-trace.json',json({schema:'zarc.studio.diagnostic-component-trace/1',scope:'DECLARED_IDENTIFIER_CANDIDATES',projectId:d.owner,configuration:JSON.parse(d.configuration),datasetId:d.review.datasetId,origin:d.review.origin,rows:d.rows,acceptance:'NOT RUN'}));
});
let diagnosticComparison=null;
function resetDiagnosticComparison(){
 diagnosticComparison=null;$('diagnosticCompareRows').replaceChildren();$('diagnosticCompareExport').disabled=true;
 const targets=diagnosticInventory.filter(e=>JSON.stringify(e.review)!==JSON.stringify(diagnosticModel));
 $('diagnosticCompareTarget').replaceChildren(...targets.map(e=>new Option(e.review.datasetId+' · '+e.id.slice(0,8),e.id)));
 $('diagnosticCompareTarget').disabled=$('diagnosticCompare').disabled=!diagnosticModel||!targets.length;
 $('diagnosticCompareStatus').textContent=guidanceText('diagnosticCompareStatus');
}
$('diagnosticCompareTarget').onchange=()=>{diagnosticComparison=null;$('diagnosticCompareRows').replaceChildren();$('diagnosticCompareExport').disabled=true;$('diagnosticCompareStatus').textContent='Selection changed; compare again.';};
$('diagnosticCompare').onclick=()=>guard(()=>{
 const left=diagnosticModel,entry=diagnosticInventory.find(e=>e.id===$('diagnosticCompareTarget').value),right=entry?.review;
 if(!left||!right||left.origin!=='SYNTHETIC'||right.origin!=='SYNTHETIC'||JSON.stringify(left)===JSON.stringify(right))throw Error('Select two distinct synthetic offline reviews.');
 const changes=[];
 for(const [section,key] of [['inventory','id'],['definitions','code'],['faults','id'],['freezeFrames','faultId'],['messages','sequence']]){
  const a=new Map(left[section].map(r=>[r[key],r])),b=new Map(right[section].map(r=>[r[key],r]));
  for(const id of new Set([...a.keys(),...b.keys()])){
   const before=a.get(id)??null,after=b.get(id)??null;
   if(JSON.stringify(before)!==JSON.stringify(after))changes.push({section,id,kind:before===null?'ONLY_COMPARISON':after===null?'ONLY_OPEN':'DIFFERENT',before,after});
  }
 }
 const report={schema:'zarc.studio.diagnostic-record-comparison/1',scope:'SYNTHETIC_OFFLINE_RECORD_DIFFERENCES',left:left.datasetId,right:right.datasetId,summary:Object.fromEntries(['inventory','definitions','faults','freezeFrames','messages'].map(k=>[k,changes.filter(c=>c.section===k).length])),changes,limitations:'Record keys and message sequence positions only; no common clock, causal relationship or physical state inferred.',acceptance:'NOT RUN'};
 diagnosticComparison={left,right,entryId:entry.id,owner:projectId,report};
 table($('diagnosticCompareRows'),[t('section'),'Record key','Difference','Open review','Comparison review'],changes.map(c=>[c.section,c.id,c.kind,JSON.stringify(c.before),JSON.stringify(c.after)]));
 $('diagnosticCompareStatus').textContent=changes.length+' different records · documentary comparison only · acceptance NOT RUN.';
 $('diagnosticCompareExport').disabled=false;
});
$('diagnosticCompareExport').onclick=()=>guard(()=>{
 const c=diagnosticComparison;if(!c||c.owner!==projectId||c.left!==diagnosticModel||!diagnosticInventory.some(e=>e.id===c.entryId&&e.review===c.right))throw Error('Comparison is stale; compare again.');
 download('zarc-diagnostic-record-comparison.json',json(c.report));
});
function renderDiagnosticInventory(){
 const select=$('diagnosticInventory'),prior=select.value;
 select.replaceChildren(...diagnosticInventory.map(entry=>new Option(entry.review.datasetId+' · '+entry.review.origin,entry.id)));
 const active=diagnosticInventory.find(entry=>entry.review===diagnosticModel||JSON.stringify(entry.review)===JSON.stringify(diagnosticModel));
 select.value=diagnosticInventory.some(e=>e.id===prior)?prior:active?.id??diagnosticInventory[0]?.id??'';
 for(const id of ['diagnosticInventory','diagnosticSelect','diagnosticRemove','diagnosticInventoryExport'])$(id).disabled=!diagnosticInventory.length;
 $('diagnosticInventoryStatus').textContent=diagnosticInventory.length?'All '+diagnosticInventory.length+' / 5 retained offline reviews · no provider connection or physical health inference.':'No retained diagnostic reviews · '+t('importDataset')+' · '+t('helpDiagnostics');
}
$('diagnosticSelect').onclick=()=>guard(()=>{
 const entry=diagnosticInventory.find(e=>e.id===$('diagnosticInventory').value);if(!entry)throw Error('Select a retained review.');
 diagnosticModel=entry.review;$('diagnosticFilter').value='';renderDiagnostics();
});
$('diagnosticRemove').onclick=()=>guard(()=>{
 const entry=diagnosticInventory.find(e=>e.id===$('diagnosticInventory').value);if(!entry)return;
 if(!confirm('Remove this retained local diagnostic review? Export first if needed. No source dataset or host record will be changed.'))return;
 const wasActive=JSON.stringify(diagnosticModel)===JSON.stringify(entry.review);
 diagnosticInventory=diagnosticInventory.filter(e=>e.id!==entry.id);
 if(wasActive)diagnosticModel=diagnosticInventory[0]?.review??null;
 renderDiagnostics();
});
$('diagnosticInventoryExport').onclick=()=>guard(()=>{
 if(!diagnosticInventory.length)return;
 download('zarc-project-diagnostic-inventory.json',json({schema:'zarc.studio.diagnostic-inventory/1',scope:'LOCAL_OFFLINE_OBSERVATION_REVIEWS',reviews:diagnosticInventory.map(e=>e.review),acceptance:'NOT RUN'}),'application/json');
});
function renderDiagnostics(){clearDiagnosticTrace();renderDiagnosticInventory();resetDiagnosticComparison();const root=$('diagnosticResult');root.replaceChildren();$('diagnosticCards').replaceChildren();$('diagnosticExport').disabled=!diagnosticModel;$('diagnosticRaw').textContent=diagnosticModel?json(diagnosticModel):'';if(!diagnosticModel){$('diagnosticStatus').textContent=t('helpDiagnostics')+' — '+t('importDataset')+'. ';return;}const d=diagnosticModel,q=$('diagnosticFilter').value.trim().toLowerCase(),matches=x=>!q||JSON.stringify(x).toLowerCase().includes(q);$('diagnosticStatus').textContent=d.datasetId+' · '+d.origin+' · acceptance '+d.acceptance+' · no physical health inference';$('diagnosticCards').append(metric('ECUs',d.inventory.length),metric('Fault records',d.faults.length),metric('Communication records',d.messages.length),metric('Dataset session',d.session.state));const sections=[['ECU inventory',['Identifier','Label','State'],d.inventory.filter(matches).map(x=>[x.id,x.label,x.state])],['Faults',['ID','ECU','Code','State','Description'],d.faults.filter(matches).map(x=>[x.id,x.ecu,x.code,x.state,x.description??'Unknown code'])],['Freeze frames',['Fault','Availability','Samples'],d.freezeFrames.filter(matches).map(x=>[x.faultId,x.availability,x.samples===null?'Unavailable':x.samples.map(s=>s.name+': '+s.value+' '+s.unit).join('; ')])],['Communication history',['Sequence','Source time (ms)','ECU','Observation'],d.messages.filter(matches).map(x=>[x.sequence,x.timeMs,x.ecu,x.label])]];for(const [title,headers,rows] of sections){const part=text('section','');part.append(text('h2',title));const body=text('div','');table(body,headers,rows.slice(0,500));part.append(body);if(rows.length>500)part.append(text('p','First 500 matching records; export retains all.','hint'));root.append(part);}}
onFile('diagnosticOpen',2000000,data=>{
 const next=buildReviewModel(parseDatasetText(data)),existing=diagnosticInventory.find(e=>JSON.stringify(e.review)===JSON.stringify(next));
 if(existing){diagnosticModel=existing.review;renderDiagnostics();return;}
 if(diagnosticInventory.length>=5)throw Error('Diagnostic inventory limit reached. Export and remove a retained review before importing.');
 diagnosticInventory.push({id:crypto.randomUUID(),review:next});diagnosticModel=next;renderDiagnostics();
});$('diagnosticFilter').oninput=()=>guard(renderDiagnostics);$('diagnosticExport').onclick=()=>{if(diagnosticModel)download('zarc-diagnostic-review.json',json(diagnosticModel));};
let sourceDocs=[{name:'main.c',text:'',dirty:false}],sourceActive=0,assistantSourceEpoch=0;
const compilerProfiles=new Map();
function readCompilerProfile(){
 const value={schema:'zarc.studio.fixed-compiler-profile/1',compiler:$('compilerProfileTool').value,variant:$('compilerProfileVariant').value};
 if(!['gcc','clang'].includes(value.compiler)||!['debug','release'].includes(value.variant))throw Error('Unsupported fixed compiler profile.');
 return value;
}
function renderCompilerProfile(){
 const profile=compilerProfiles.get(projectId)??{compiler:'gcc',variant:'debug'};
 $('compilerProfileTool').value=profile.compiler;$('compilerProfileVariant').value=profile.variant;
 $('compilerProfileStatus').textContent=profile.compiler+' · '+profile.variant+' · fixed C11 fixture planning only; build NOT RUN.';
}
function rememberCompilerProfile(){compilerProfiles.set(projectId,readCompilerProfile());renderCompilerProfile();}
for(const id of ['compilerProfileTool','compilerProfileVariant'])$(id).onchange=()=>guard(rememberCompilerProfile);
$('compilerProfileExport').onclick=()=>guard(()=>{
 const profile=readCompilerProfile();download('zarc-fixed-compiler-profile.json',json(profile),'application/json');
});
$('compilerProfileImport').onchange=event=>{
 const file=event.target.files?.[0];event.target.value='';if(!file)return;
 const owner=projectId,revision=generation,before=JSON.stringify(readCompilerProfile());
 void guard(async()=>{
  if(file.size<1||file.size>2048)throw Error('Compiler profile exceeds size limit.');
  const bytes=await file.arrayBuffer();if(bytes.byteLength!==file.size)throw Error('Profile changed during read.');
  const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!=='compiler,schema,variant'||v.schema!=='zarc.studio.fixed-compiler-profile/1'||!['gcc','clang'].includes(v.compiler)||!['debug','release'].includes(v.variant))throw Error('Unsupported fixed compiler profile.');
  if(appClosed||projectId!==owner||generation!==revision||JSON.stringify(readCompilerProfile())!==before)throw Error('Project or profile changed during import.');
  compilerProfiles.set(owner,{...v});renderCompilerProfile();
 });
};
function commitSource(){sourceDocs[sourceActive]={name:$('sourceName').value,text:$('sourceText').value,dirty:sourceDirty};}
function renderSourceDocs(){renderCompilerProfile();opts('sourceDocuments',sourceDocs.map((d,i)=>[String(i),(d.dirty?'● ':'')+d.name]));$('sourceDocuments').value=String(sourceActive);$('sourceClose').disabled=sourceDocs.length<=1;}
function switchSource(i){if(!Number.isInteger(i)||i<0||i>=sourceDocs.length)throw Error(t('unknownDocument'));commitSource();assistantSourceEpoch++;sourceActive=i;const d=sourceDocs[i];$('sourceName').value=d.name;$('sourceText').value=d.text;sourceDirty=d.dirty;invalidateSourceTools();sourcePosition();renderSourceDocs();}
function addSource(name,value,dirty=false){commitSource();if(sourceDocs.length>=32)throw Error('At most 32 scratch documents per project');if(!name||name.length>100||/[\\/]/.test(name))throw Error('Use a simple document name');const existing=sourceDocs.findIndex(d=>d.name===name);if(existing>=0){if(sourceDocs[existing].text||sourceDocs[existing].dirty)throw Error(t('uniqueDocument'));assistantSourceEpoch++;sourceDocs[existing]={name,text:value,dirty};sourceActive=existing;$('sourceName').value=name;$('sourceText').value=value;sourceDirty=dirty;invalidateSourceTools();sourcePosition();renderSourceDocs();return;}sourceDocs.push({name,text:value,dirty});switchSource(sourceDocs.length-1);}
onFile('sourceOpen',1000000,(data,file)=>addSource(file.name,data));
$('sourceNew').onclick=()=>guard(()=>{const name=prompt('New scratch document name','source.c');if(name!==null)addSource(name.trim(),'',true);});
$('sourceDocuments').onchange=()=>guard(()=>switchSource(Number($('sourceDocuments').value)));
$('sourceClose').onclick=()=>guard(()=>{if(sourceDocs.length<=1)return;commitSource();if(sourceDirty&&!confirm(t('confirmDiscardDocument')))return;assistantSourceEpoch++;sourceDocs.splice(sourceActive,1);sourceActive=Math.min(sourceActive,sourceDocs.length-1);const d=sourceDocs[sourceActive];$('sourceName').value=d.name;$('sourceText').value=d.text;sourceDirty=d.dirty;invalidateSourceTools();sourcePosition();renderSourceDocs();});
$('sourceText').oninput=()=>{sourceDirty=true;commitSource();renderSourceDocs();};$('sourceName').oninput=()=>{assistantSourceEpoch++;sourceDirty=true;commitSource();renderSourceDocs();};
$('sourceSave').onclick=()=>guard(()=>{const name=$('sourceName').value.trim();if(!name||/[\\/]/.test(name)||sourceDocs.some((d,i)=>i!==sourceActive&&d.name===name))throw Error('Use a unique simple filename.');download(name,$('sourceText').value,'text/plain');$('sourceName').value=name;sourceDirty=false;commitSource();renderSourceDocs();});
$('sourceSearchAll').onclick=()=>guard(()=>{
 commitSource();
 const owner=projectId,query=$('sourceFind').value,root=$('sourceMatches'),rows=[];
 // A failed new search must not leave actionable results from the previous search.
 tablePages.delete(root);root.replaceChildren();
 for(const [i,d] of sourceDocs.entries()){
  const {name,text:source}=d;
  for(const h of findSource(source,query)){
   if(rows.length>=5000)throw Error(t('searchLimit'));
   rows.push([name,h.start,button('Open match',()=>{
    commitSource();
    const current=sourceDocs[i];
    if(projectId!==owner||!current||current.name!==name||current.text!==source)throw Error(t('documentChanged'));
    switchSource(i);$('sourceText').focus();$('sourceText').setSelectionRange(h.start,h.end);sourcePosition();
   })]);
  }
 }
 table(root,['Document','Offset','Action'],rows);
 notify(rows.length+' matches across open documents.');
});
$('sourceExportAll').onclick=()=>guard(()=>{commitSource();const names=sourceDocs.map(d=>d.name.trim());if(names.some(n=>!n||/[\\/]/.test(n))||new Set(names).size!==names.length)throw Error('Resolve invalid or duplicate names before export.');download('zarc-scratch-source.json',json({schema:'zarc-studio.scratch-source/1',documents:sourceDocs.map((d,i)=>({name:names[i],text:d.text}))}));sourceDocs=sourceDocs.map(d=>({...d,dirty:false}));sourceDirty=false;renderSourceDocs();});
$('sourceImportAll').onchange=event=>{
 const file=event.target.files?.[0];event.target.value='';if(!file)return;
 const owner=projectId,revision=generation,sourceEpoch=assistantSourceEpoch;
 commitSource();const before=JSON.stringify(sourceDocs),active=sourceActive;
 void guard(async()=>{
  if(!Number.isSafeInteger(file.size)||file.size<1||file.size>3000000)throw Error('Document bundle outside permitted size.');
  const bytes=await file.arrayBuffer();if(bytes.byteLength!==file.size||bytes.byteLength>3000000)throw Error('Document bundle changed while reading.');
  const v=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
  if(!exact(v,['schema','documents'])||v.schema!=='zarc-studio.scratch-source/1'||!Array.isArray(v.documents)||v.documents.length<1||v.documents.length>32)throw Error('Invalid source bundle.');
  const names=new Set();let total=0;const encoder=new TextEncoder();
  const next=v.documents.map(d=>{
   if(!exact(d,['name','text'])||typeof d.name!=='string'||!d.name.trim()||d.name!==d.name.trim()||d.name.length>100||/[\\/]/.test(d.name)||/[\u0000-\u001f\u007f]/.test(d.name)||d.name==='.'||d.name==='..'||names.has(d.name)||typeof d.text!=='string'||d.text.length>1000000)throw Error('Invalid or duplicate document name or text.');
   const size=encoder.encode(d.text).length;if(size>1000000||(total+=size)>2000000)throw Error('Source bundle exceeds text budget.');
   names.add(d.name);return {name:d.name,text:d.text,dirty:true};
  });
  const fresh=()=>{commitSource();return !appClosed&&projectId===owner&&generation===revision&&assistantSourceEpoch===sourceEpoch&&sourceActive===active&&JSON.stringify(sourceDocs)===before&&!development.active();};
  if(!fresh())throw Error('Active project or local documents changed during import.');
  if(!confirm('Replace the active project scratch documents with '+next.length+' imported documents? Export local edits first. Other projects and host files are unchanged.'))return;
  if(!fresh())throw Error('Local documents changed before import.');
  assistantSourceEpoch++;sourceDocs=next;sourceActive=0;
  $('sourceName').value=next[0].name;$('sourceText').value=next[0].text;sourceDirty=true;
  invalidateSourceTools();sourcePosition();renderSourceDocs();checkpointScratch();
  notify('Imported '+next.length+' scratch documents into this project only.');
 });
};
let searchIndex=-1,replacePreview=null,outline=[],outlineSource=null,suggestions=[],suggestionSource=null;
function invalidateSourceTools(){clearWorkspaceSymbols();replacePreview=null;$('sourceApply').disabled=true;outline=[];outlineSource=null;opts('sourceSymbols',[]);$('sourceJump').disabled=true;suggestions=[];suggestionSource=null;opts('sourceSuggestions',[]);$('sourceInsert').disabled=true;searchIndex=-1;}
function sourcePosition(){const field=$('sourceText'),lines=field.value.slice(0,field.selectionStart).split('\n');$('sourcePosition').textContent=t('sourcePosition',{line:displayNumber(lines.length,{useGrouping:false}),column:displayNumber(lines.at(-1).length+1,{useGrouping:false}),language:sourceLanguage($('sourceName').value)});}
$('sourceText').addEventListener('input',()=>{invalidateSourceTools();sourcePosition();});$('sourceName').addEventListener('input',invalidateSourceTools);for(const event of ['keyup','click','select'])$('sourceText').addEventListener(event,sourcePosition);
// PRD-090 seam (slice 1): the CRLF-aware line index itself moved to studio/analysis.mjs as the pure
// `lineSpans`. The 1 MB navigation bound and its message stay here with the editor that owns them,
// because studio/analysis.mjs sits exactly on its i18n-lint prose ratchet (measured 45 of 45) and a
// moved sentence would force a ceiling raise. Kept as a function declaration so the hoisting the
// handlers below relied on is unchanged.
function sourceLineSpans(value){
 if(value.length>1000000)throw Error('Source exceeds the navigation size limit.');
 return lineSpans(value);
}
$('sourceGoPosition').onclick=()=>guard(()=>{
 const field=$('sourceText'),rows=sourceLineSpans(field.value),line=Number($('sourceGoLine').value),column=Number($('sourceGoColumn').value);
 if(!Number.isSafeInteger(line)||line<1||line>rows.length||!Number.isSafeInteger(column)||column<1||column>rows[line-1].end-rows[line-1].start+1)throw Error('Line or column outside this document.');
 const offset=rows[line-1].start+column-1;field.focus();field.setSelectionRange(offset,offset);sourcePosition();
});
$('sourceSelectLine').onclick=()=>guard(()=>{
 const field=$('sourceText'),rows=sourceLineSpans(field.value),position=field.selectionStart;
 const row=rows.find((r,i)=>position<(rows[i+1]?.start??field.value.length+1));
 if(!row)throw Error('Source position unavailable.');
 field.focus();field.setSelectionRange(row.start,row.end);sourcePosition();
});
$('sourceFind').oninput=()=>{searchIndex=-1;replacePreview=null;$('sourceApply').disabled=true;};$('sourceReplace').oninput=()=>{replacePreview=null;$('sourceApply').disabled=true;};
function searchMove(direction){const field=$('sourceText'),hits=findSource(field.value,$('sourceFind').value);if(!hits.length){$('sourceResults').textContent='0 matches';searchIndex=-1;return;}searchIndex=searchIndex<0?(direction<0?hits.length-1:0):(searchIndex+direction+hits.length)%hits.length;$('sourceResults').textContent=hits.length+' matches · '+(searchIndex+1)+' of '+hits.length;field.focus();field.setSelectionRange(hits[searchIndex].start,hits[searchIndex].end);sourcePosition();}
$('sourceSearch').onclick=()=>guard(()=>{searchIndex=-1;searchMove(1);});$('sourcePrev').onclick=()=>guard(()=>searchMove(-1));$('sourceNext').onclick=()=>guard(()=>searchMove(1));
$('sourcePreview').onclick=()=>guard(()=>{const before=$('sourceText').value,needle=$('sourceFind').value,replacement=$('sourceReplace').value,after=previewReplacement(before,needle,replacement);replacePreview={before,needle,replacement,after};$('sourceApply').disabled=!after.count;$('sourceResults').textContent=after.count+' replacements proposed. Preview (first 2000 characters):\n'+after.text.slice(0,2000);});
$('sourceApply').onclick=()=>guard(()=>{const p=replacePreview;if(!p||$('sourceText').value!==p.before||$('sourceFind').value!==p.needle||$('sourceReplace').value!==p.replacement)throw Error('Source or query changed; create a fresh preview.');if(!confirm('Apply '+p.after.count+' replacements to this local copy?'))return;$('sourceText').value=p.after.text;$('sourceText').dispatchEvent(new Event('input'));$('sourceResults').textContent='Applied to local copy.';});
$('sourceFormat').onclick=()=>guard(()=>{const field=$('sourceText'),next=formatSourceWhitespace(field.value);if(next!==field.value){field.value=next;field.dispatchEvent(new Event('input'));}notify('Trailing horizontal whitespace trimmed; no language-aware formatting claimed.');});
$('sourceOutline').onclick=()=>guard(()=>{outlineSource={name:$('sourceName').value,text:$('sourceText').value};outline=sourceSymbols(outlineSource.text,sourceLanguage(outlineSource.name));opts('sourceSymbols',outline.map((s,i)=>[String(i),s.kind+' '+s.name]));$('sourceJump').disabled=!outline.length;$('sourceResults').textContent=outline.length+' approximate lexical declarations; not a language-server index.';});
$('sourceJump').onclick=()=>guard(()=>{const s=outline[Number($('sourceSymbols').value)];if(!s||outlineSource?.name!==$('sourceName').value||outlineSource?.text!==$('sourceText').value)throw Error('Refresh outline.');$('sourceText').focus();$('sourceText').setSelectionRange(s.start,s.end);sourcePosition();});
function clearWorkspaceSymbols(){
 $('workspaceSymbolRows').replaceChildren();$('workspaceSymbolStatus').textContent='Index current open documents to navigate symbols.';
}
$('workspaceSymbolQuery').addEventListener('input',clearWorkspaceSymbols);
$('workspaceSymbolIndex').onclick=()=>guard(()=>{
 clearWorkspaceSymbols();commitSource();
 const owner=projectId,revision=generation,docs=structuredClone(sourceDocs),filter=$('workspaceSymbolQuery').value.trim().toLowerCase(),rows=[];
 const encoder=new TextEncoder();let total=0;
 for(const d of docs){if((total+=encoder.encode(d.text).length)>2000000)throw Error('Open document index exceeds source budget.');}
 for(const [index,d] of docs.entries()){
  for(const sym of sourceSymbols(d.text,sourceLanguage(d.name))){
   if(filter&&!sym.name.toLowerCase().includes(filter)&&!d.name.toLowerCase().includes(filter))continue;
   if(rows.length>=5000)throw Error('Too many matching declarations; narrow the filter.');
   const line=d.text.slice(0,sym.start).split('\n').length;
   rows.push([sym.name,sym.kind,d.name,line,button('Open symbol',()=>{
    commitSource();const current=sourceDocs[index];
    if(projectId!==owner||generation!==revision||!current||current.name!==d.name||current.text!==d.text||$('workspaceSymbolQuery').value.trim().toLowerCase()!==filter)throw Error('Source index is stale; rebuild it.');
    switchSource(index);const field=$('sourceText');field.focus();field.setSelectionRange(sym.start,sym.end);sourcePosition();
   })]);
  }
 }
 table($('workspaceSymbolRows'),[t('symbol'),t('kind'),'Document','Line','Action'],rows.slice(0,500));
 $('workspaceSymbolStatus').textContent=rows.length+' approximate declarations · first 500 displayed · no semantic resolution.';
});
function suggestSource(atCursor){
 const field=$('sourceText'),name=$('sourceName').value,start=field.selectionStart,end=field.selectionEnd;
 suggestions=[];suggestionSource=null;opts('sourceSuggestions',[]);$('sourceInsert').disabled=true;
 const token=field.value.slice(0,start).match(/[A-Za-z_$][\w$]*$/)?.[0]??'';
 if(atCursor){
  const prefix=start===end?token:field.value.slice(start,end);
  if(!/^[A-Za-z_$][\w$]{0,99}$/.test(prefix))throw Error('Place the cursor after an identifier prefix or select one identifier.');
  $('sourcePrefix').value=prefix;
 }
 const prefix=$('sourcePrefix').value;
 if(!/^[A-Za-z_$][\w$]{0,99}$/.test(prefix))throw Error('Enter a valid identifier prefix.');
 const replaceStart=start===end&&token===prefix?start-prefix.length:start;
 suggestionSource={owner:projectId,revision:generation,index:sourceActive,name,text:field.value,start,end,prefix,replaceStart};
 suggestions=sourceCompletions(field.value,sourceLanguage(name),prefix);
 opts('sourceSuggestions',suggestions.map((value,i)=>[String(i),value]));
 $('sourceInsert').disabled=!suggestions.length;$('sourceResults').textContent=suggestions.length+' lexical suggestions; local text only, not a language-server edit.';
}
$('sourceComplete').onclick=()=>guard(()=>suggestSource(false));
$('sourceCompleteAtCursor').onclick=()=>guard(()=>suggestSource(true));
$('sourcePrefix').addEventListener('input',()=>{suggestions=[];suggestionSource=null;opts('sourceSuggestions',[]);$('sourceInsert').disabled=true;});
$('sourceInsert').onclick=()=>guard(()=>{
 const f=$('sourceText'),s=suggestionSource,value=suggestions[Number($('sourceSuggestions').value)];
 if(!s||!value||s.owner!==projectId||s.revision!==generation||s.index!==sourceActive||s.text!==f.value||s.name!==$('sourceName').value||s.prefix!==$('sourcePrefix').value||f.selectionStart!==s.start||f.selectionEnd!==s.end)throw Error('Source or cursor changed; refresh completion suggestions.');
 f.setRangeText(value,s.replaceStart,s.end,'end');f.dispatchEvent(new Event('input'));f.focus();
});
function clearCompilerNavigation(){
 $('compilerNavigation').replaceChildren();$('compilerNavigationStatus').textContent='Inspect the current log to navigate local documents.';
}
$('compilerLog').addEventListener('input',clearCompilerNavigation);
$('compilerParse').onclick=()=>guard(()=>{
 clearCompilerNavigation();commitSource();
 const owner=projectId,revision=generation,log=$('compilerLog').value,docs=structuredClone(sourceDocs),rows=bindCompilerDiagnostics(docs,log);
 $('compilerResult').textContent=json(rows);
 const displayed=rows.slice(0,500).map(row=>[row.severity,row.file,row.line,row.column??'—',row.message,row.binding==='line-only'?button('Open line',()=>{
  commitSource();
  const current=sourceDocs[row.documentIndex],original=docs[row.documentIndex];
  if(projectId!==owner||generation!==revision||$('compilerLog').value!==log||!current||current.name!==original.name||current.text!==original.text)throw Error('Document or compiler log changed; inspect diagnostics again.');
  switchSource(row.documentIndex);const field=$('sourceText');field.focus();field.setSelectionRange(row.start,row.end);sourcePosition();
 }):row.binding]);
 table($('compilerNavigation'),['Severity','Document','Line','Reported column','Message','Local navigation'],displayed);
 $('compilerNavigationStatus').textContent=rows.length+' parsed diagnostics · '+rows.filter(r=>r.binding==='line-only').length+' exact-name local line matches · first 500 displayed. Imported log provenance is unverified; columns are not mapped.';
});
let tracePage=0;
// PRD-276: the trace "Inspect" dialog rendered json(r) as its only content, so every internal key
// (verificationId, directTestSelectors, evidenceInputs) and boolean state token arrived un-labelled.
// The record keeps a human field list for the keys the trace model declares (requirements/
// trace-model.mjs exportCsv) and the complete JSON moves behind an explicit disclosure. English
// labels match the dialog's declared d.lang='en'. Keys absent from a row are skipped, never invented.
const TRACE_FIELDS=[['id','Identifier'],['domain','Domain'],['statement','Statement'],['acceptance','Acceptance'],['verificationId','Verification link'],['method','Method'],['status','Recorded state'],['recordedEvidence','Recorded evidence'],['tracePresent','Trace present'],['evidencePresent','Evidence present'],['featureIds','Feature links'],['featureUpstreamIds','Upstream feature links'],['directUpstreamIds','Direct upstream links'],['tests','Tests'],['docs','Documents'],['evidenceInputs','Evidence inputs'],['directSourcePaths','Source paths'],['directTestSelectors','Test selectors'],['gaps','Gaps'],['integrity','Integrity']];
function traceFieldList(row){const dl=document.createElement('dl');for(const [key,name] of TRACE_FIELDS){if(!Object.hasOwn(row,key))continue;const value=row[key];const shown=Array.isArray(value)?value.length?value.join(' · '):'None':value===null?'None':String(value);dl.append(text('dt',name),text('dd',shown));}return dl;}
function renderTrace(){
 if(!trace){const st=$('traceStatus');if(st)st.textContent=guidanceText('traceStatus')||st.textContent;return;}const rows=filterRows(trace.rows,{query:$('traceFilter').value}),window=accessibleSamplePage(rows,tracePage,100);tracePage=window.page;
 const status=$('traceStatus'),message=rows.length+' of '+trace.rows.length+' controlled rows · '+trace.traceStatus+' · upstream '+trace.upstreamApproval+' · evidence integrity not independently checked';if(status.textContent!==message)status.textContent=message;
 const range=$('tracePageStatus'),rangeMessage=window.count?'Rows '+(window.start+1)+'–'+window.end+' of '+window.count:'No matching controlled rows.';if(range.textContent!==rangeMessage)range.textContent=rangeMessage;$('tracePrevious').disabled=!window.hasPrevious;$('traceNext').disabled=!window.hasNext;$('tracePageControls').hidden=false;
 const focused=document.activeElement,focusId=$('traceRows').contains(focused)?focused.dataset.traceId:null;
 table($('traceRows'),['ID',t('statement'),'Recorded state','Details'],window.rows.map(r=>{const inspect=button('Inspect',()=>{const d=document.createElement('dialog'),pre=text('pre',json(r)),close=button(t('close'),()=>d.close());const heading=text('h2',r.id);heading.id='traceDialogTitle';d.setAttribute('aria-labelledby',heading.id);d.lang='en';pre.tabIndex=0;pre.setAttribute('role','region');pre.setAttribute('aria-label','Complete controlled record '+r.id);close.lang=i18n.locale;const raw=document.createElement('details');raw.append(text('summary','Show raw record'),pre);d.append(heading,traceFieldList(r),raw,close);d.onclose=()=>{d.remove();const replacement=[...$('traceRows').querySelectorAll('[data-trace-id]')].find(b=>b.dataset.traceId===r.id);(replacement??$('traceFilter')).focus({preventScroll:true});};document.body.append(d);d.showModal();close.focus();});inspect.dataset.traceId=r.id;inspect.setAttribute('aria-label','Inspect '+r.id);return [r.id,r.statement,r.status,inspect];}));
 if(focusId){const replacement=[...$('traceRows').querySelectorAll('[data-trace-id]')].find(b=>b.dataset.traceId===focusId);(replacement??$('traceRows').firstElementChild??$('traceFilter')).focus({preventScroll:true});}
}
for(const [id,delta] of [['tracePrevious',-1],['traceNext',1]])$(id).onclick=()=>{tracePage+=delta;renderTrace();if($(id).disabled){const alternative=$(delta<0?'traceNext':'tracePrevious');(alternative.disabled?$('traceFilter'):alternative).focus({preventScroll:true});}};
$('loadTrace').onclick=()=>guard(async()=>{$('loadTrace').disabled=true;try{const files=await Promise.all(['register','trace','evidence','features','upstream-baseline'].map(async name=>{const response=await fetch('requirements/'+name+'.json');if(!response.ok)throw Error('Register unavailable: '+name);return response.json();}));trace=buildTrace(...files);tracePage=0;$('traceExport').disabled=false;renderTrace();}finally{$('loadTrace').disabled=false;}});
$('traceFilter').oninput=()=>{tracePage=0;guard(renderTrace);};$('traceExport').onclick=()=>guard(()=>{if(trace)download('zarc-trace.csv',exportCsv(filterRows(trace.rows,{query:$('traceFilter').value})),'text/csv');});$('traceNavigate').onclick=()=>navigate('requirements');

const projectServices=mountProjectServices($,{t,snapshot:()=>serializeProject(project.snapshot()),workspaceSnapshot:()=>workspace.exportText(),markWorkspaceSaved:submitted=>{if(workspace.exportText()===submitted){savedIds=new Set(projectIds);workspaceDirty=false;dirty=false;renderProject();}},install:next=>{if(!switchProject(next,{stored:true}))throw Error('Stored project replacement declined.');},canReplace:()=>!capturing&&!assetBusy&&!video&&!scenarioJob&&!draft.busy()&&!engineering.active()&&!development.active()&&engine.status!=='running',markSaved:submitted=>{if(serializeProject(project.snapshot())===submitted){dirty=false;savedIds.add(projectId);if(projectIds.length===1)workspaceDirty=false;renderProject();}},notify,download,applySelection:id=>{if(project.snapshot().ecus.some(e=>e.id===id)&&selected!==id){selected=id;renderProject();}}});
shareEngineeringSelection=projectServices.share;
const native=mountNativeRuntime($,notify,download,next=>{installRecording(next);navigate('measurement');},t,()=>project.snapshot());
const draft=mountDraft($,{t,notify,download,table,button,projectScope:()=>({id:projectId,configuration:serializeProject(project.snapshot())}),sourceDocuments:()=>{commitSource();return structuredClone(sourceDocs);}});const development=mountDevelopment($,notify,download,{t,identity:()=>projectId+':'+generation,documents:()=>{commitSource();return structuredClone(sourceDocs);},navigate:(index,expected,start,end)=>{commitSource();const doc=sourceDocs[index];if(!doc||doc.name!==expected.name||doc.text!==expected.text)throw Error('Local document changed.');switchSource(index);const field=$('sourceText');field.focus();field.setSelectionRange(start,end);sourcePosition();},replace:docs=>{assistantSourceEpoch++;sourceDocs=structuredClone(docs);const d=sourceDocs[sourceActive];$('sourceName').value=d.name;$('sourceText').value=d.text;sourceDirty=d.dirty;invalidateSourceTools();sourcePosition();renderSourceDocs();}});
const measurementTools=mountMeasurementTools($,{table,button,guard,download,onFile,chart,notify,redraw:drawRecorded,applyRange:range=>{stopReplay();windowRange=range.slice();$('windowStart').value=range[0];$('windowEnd').value=range[1];drawRecorded();},t,displayNumber});
const engineering=mountEngineering($,{onSafetyChange:value=>{allocationSafetyReview=value;renderAllocationPreview();},snapshot:()=>project.snapshot(),projectIdentity:()=>projectId+':'+generation,configurationText:()=>serializeProject(project.snapshot()),draft:()=>draft.snapshot().draft,recording:()=>recording,segments:scenarioSegments,onFile,guard,download,table,notify,t,displayDate:(value,options)=>i18n.date(value,options)});
// The OAIF 6.0.0 zonal lab lives inside a collapsed <details> on the Architecture page, which is
// hidden at boot (the boot page is `vehicle`, studio/app.mjs:302), so it is a deferred surface:
// WP11-4 queues the mount and the module fetch instead of a static import edge in the eager closure.
// It reads only the digest-pinned carrier and the vendored bytes; it holds no fixture and decides
// nothing of its own. A missing container leaves the surface unmounted rather than throwing, so the
// rest of the page still boots.
queueLazyPanel('architecture','oaif5ZonalLab',async()=>{const {mountOaif5ZonalLab}=await import('./oaif5-zonal-lab.mjs');return mountOaif5ZonalLab($('oaif5ZonalLab'));});
function refreshViewpoints(){opts('savedView',viewpoints.map((v,i)=>[String(i),v.name]));$('saveView').disabled=!renderer;$('loadView').disabled=!renderer||!viewpoints.length;$('removeView').disabled=!viewpoints.length;}
$('isolateSelected').onclick=()=>guard(()=>{if(!renderer||!selected)throw Error('Select an ECU and initialize the viewport');navigate('vehicle');$('vehicleView').value='isolated';renderer.setView('isolated');});$('inspectSelectedHardware').onclick=()=>navigate('hardware');
function renderTwinOverlay(p){const rows=overlayRows(p,availability(p));additionalEcus=additionalEcus.filter(id=>p.ecus.some(e=>e.id===id));const root=$('multiEcu');const prior=[...root.options].map(o=>o.value);if(JSON.stringify(prior)!==JSON.stringify(p.ecus.map(e=>e.id)))root.replaceChildren(...p.ecus.map(e=>new Option(e.name+' · '+e.id,e.id)));for(const o of root.options)o.selected=additionalEcus.includes(o.value);renderer?.setSelection(additionalEcus);const mode=$('vehicleView').value;$('twinModeLegend').textContent=({power:'Declared power links only; no power-flow measurement.',allocation:'Declared budget ratio: green <50%, cyan 50–79%, amber 80–100%, red >100%, dark no positive budget. Selected anchors highlighted amber. Not CPU utilization.',services:'Configured service availability: green all, amber mixed, red none, dark no services or disabled. Selected anchors highlighted amber. Not deployment or runtime health.',network:'Configured links and illustrative flow animation; no measured traffic.',xray:'Illustrative transparent reference with configured engineering anchors.',solid:'Exterior reference geometry, not an OEM model.',wireframe:'Reference mesh edges; not certified CAD topology.',transparent:'Transparent illustrative geometry; no physical material calibration.',photorealistic:'Photorealistic candidate stack: real-time rasterizer approximation, not certified photoreal imagery.',exploded:'Illustrative exploded view, not assembly instructions.',isolated:'Configured selection only.'})[mode]??'';table($('twinOverlay'),['ECU','Enabled',t('declaredAllocation'),'Services available / total','Power links'],rows.map(x=>[x.name,x.enabled?'Enabled':'Disabled',x.allocated+' / '+x.budget,x.available+' / '+x.services,x.powerLinks]));$('focusEcu').disabled=!renderer||!selected;}
$('multiApply').onclick=()=>guard(()=>{additionalEcus=[...$('multiEcu').selectedOptions].map(o=>o.value);renderTwinOverlay(project.snapshot());});$('multiClear').onclick=()=>guard(()=>{additionalEcus=[];renderTwinOverlay(project.snapshot());});$('focusEcu').onclick=()=>guard(()=>renderer?.focusEcu(selected));
function closeDetached(){if(detached){try{detached.win.close();}catch{}detached=null;}$('detachMonitor').textContent=t('detachMonitor');}
function refreshDetached(force=false){if(!detached)return;const now=performance.now();if(!force&&now-detachedLast<250)return;detachedLast=now;try{if(detached.win.closed){detached=null;$('detachMonitor').textContent=t('detachMonitor');return;}const p=project.snapshot();const d=detached.win.document;d.documentElement.lang=i18n.locale;d.documentElement.dir=i18n.direction;d.title='ZARC Studio — '+t('observationMonitor');detached.title.textContent=p.name+' / '+t('observationMonitor');detached.hint.textContent=t('monitorReadOnly');detached.close.textContent=t('returnMain');const shown=displayedReference().observation;detached.source.textContent=t('monitorSource',{time:displayUnit(shown.clock.elapsedMs,'millisecond'),state:engine.status});detached.hold.setAttribute('aria-pressed',String(referenceDisplay.paused()));detached.hold.textContent=t('a11yFreezeReference');const displayMessage=referenceDisplay.paused()?t('a11yReferenceFrozen',{time:displayNumber(shown.clock.elapsedMs)}):t('a11yReferenceLive');if(detached.displayStatus.textContent!==displayMessage)detached.displayStatus.textContent=displayMessage;detached.body.replaceChildren(...shown.model.projectSamples.map(s=>{const row=detached.win.document.createElement('p');row.textContent=s.id+' — '+(s.quality==='valid'?displayNumber(s.value)+' '+s.unit:s.quality);return row;}));}catch{detached=null;$('detachMonitor').textContent=t('detachMonitor');}}
$('detachMonitor').onclick=()=>guard(()=>{if(detached&&!detached.win.closed){closeDetached();return;}const win=window.open('about:blank','','popup,width=700,height=540');if(!win)throw Error(t('popupBlocked'));try{const d=win.document;d.documentElement.lang=i18n.locale;d.documentElement.dir=i18n.direction;d.title='ZARC Studio — '+t('observationMonitor');const link=d.createElement('link');link.rel='stylesheet';link.href=new URL('studio/style.css',location.href).href;d.head.append(link);const main=d.createElement('main'),title=d.createElement('h1'),source=d.createElement('p'),body=d.createElement('div'),hint=d.createElement('p');main.className='detached-dashboard';hint.textContent=t('monitorReadOnly');const close=d.createElement('button');close.type='button';close.textContent=t('returnMain');close.onclick=()=>{closeDetached();window.focus();$('detachMonitor').focus();};const hold=d.createElement('button'),displayStatus=d.createElement('p');hold.type='button';hold.textContent=t('a11yFreezeReference');hold.setAttribute('aria-pressed',String(referenceDisplay.paused()));hold.onclick=()=>guard(toggleReferenceDisplay);displayStatus.setAttribute('role','status');main.append(title,source,hint,hold,displayStatus,close,body);d.body.append(main);detached={win,title,source,body,hint,close,hold,displayStatus};$('detachMonitor').textContent=t('closeDetached');refreshDetached(true);win.focus();close.focus();}catch(e){win.close();throw e;}});
function stopVideo(){if(video?.recorder.state==='recording')video.recorder.stop();}
function setWalkthrough(enabled){
 renderer?.setWalkthrough(enabled);$('walkthrough').checked=enabled;$('walkControls').hidden=!enabled;$('projection').disabled=enabled||!renderer;
 if(enabled){$('projection').value='perspective';$('orbitCamera').setAttribute('aria-pressed','false');$('orbitCamera').textContent=t('orbitPreview');}
}
$('walkthrough').onchange=()=>guard(()=>setWalkthrough($('walkthrough').checked));
$('walkStep').onclick=()=>guard(()=>{renderer?.walk($('walkAction').value);$('walkStep').focus();notify('Walkthrough step applied: '+$('walkAction').selectedOptions[0].textContent);});
$('vehicleCanvas').addEventListener('keydown',e=>{if(!$('walkthrough').checked||e.altKey||e.ctrlKey||e.metaKey)return;const action={w:'forward',s:'back',a:'left',d:'right',q:'down',e:'up',arrowleft:'yawLeft',arrowright:'yawRight',arrowup:'pitchUp',arrowdown:'pitchDown'}[e.key.toLowerCase()];if(action){e.preventDefault();guard(()=>renderer?.walk(action));}});
$('ambientOcclusion').onchange=()=>guard(()=>{$('aoStatus').textContent=renderer?.setAmbientOcclusion($('ambientOcclusion').checked)??'unavailable';});
$('videoStart').onclick=()=>guard(()=>{
 requireAssetDeclaration();if(video||!renderer||typeof MediaRecorder==='undefined')throw Error('Video capture unavailable');
 const canvas=$('vehicleCanvas');if(!canvas.clientWidth||!canvas.clientHeight)throw Error('Open the visible viewport before recording');
 const description=mediaDescription('video'),activeRenderer=renderer,size=activeRenderer.beginVideo(Number($('videoResolution').value)),chunks=[];let recorder,stream,capture;
 try{capture=activeRenderer.openVideoCapture();stream=capture.stream;recorder=new MediaRecorder(stream,{videoBitsPerSecond:size.bitrate});}catch(e){for(const track of stream?.getTracks()??[])track.stop();activeRenderer.endVideo();throw e;}
 const job={recorder,stream,chunks,bytes:0,timer:null,project:projectId,failed:false,finished:false,descriptionTimer:null,description,states:[],cues:[],started:performance.now()};const sample=()=>{if(job.project!==projectId||job.finished)return;if(job.states.length<32)job.states.push({elapsedMs:Math.round(performance.now()-job.started),...mediaState()});};
 try{sample();video=job;activeRenderer.setContinuous(true);}catch(e){job.failed=true;finish();throw e;}
 function finish(){if(job.finished)return;job.finished=true;clearTimeout(job.timer);clearInterval(job.descriptionTimer);for(const track of stream.getTracks())track.stop();try{activeRenderer.setContinuous(false);activeRenderer.endVideo();}catch{}if(video===job)video=null;mediaCueControls();graphicsControls();}
 recorder.ondataavailable=e=>{if(e.data.size){job.bytes+=e.data.size;if(job.bytes<=64000000)chunks.push(e.data);else if(recorder.state==='recording')recorder.stop();}};
 recorder.onerror=()=>{job.failed=true;finish();$('videoStatus').textContent='Browser video recording failed.';};
 recorder.onstop=()=>{try{if(capture.error||capture.frames===0)job.failed=true;sample();}catch(e){job.failed=true;notify(e.message);}finally{finish();}if(!job.failed&&job.project===projectId&&chunks.length&&job.bytes<=64000000){const blob=new Blob(chunks,{type:recorder.mimeType||'video/webm'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='zarc-reference-'+size.width+'x'+size.height+'.'+(blob.type.includes('mp4')?'mp4':'webm');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);retainMediaCompanion({...job.description,filename:a.download,states:job.states,cues:job.cues,elapsedTimeBasis:'browser monotonic elapsed milliseconds; not frame timestamps'});$('videoStatus').textContent='Renderer video exported. Review and separately download its text companion. Encoder dimensions and frame rate not independently verified.';}else $('videoStatus').textContent='Video not exported: failed, project changed, no data or size limit exceeded.';};
 try{recorder.start(500);}catch(e){finish();throw e;}job.timer=setTimeout(stopVideo,30000);job.descriptionTimer=setInterval(()=>{try{sample();}catch(e){job.failed=true;stopVideo();notify(e.message);}},1000);mediaCueControls();$('videoStatus').textContent='Recording '+size.width+' × '+size.height+' renderer · requested 30 FPS · maximum 30 seconds / 64 MB';graphicsControls();
});
$('videoStop').onclick=()=>guard(stopVideo);
let renderedDetail=null,inspectedGeometry=null,assetTextEpoch=0,assetTextJob=null;
function renderInspectedGeometry(){const item=inspectedGeometry;$('assetTextClear').disabled=!item&&!assetTextJob;$('assetTextDownload').disabled=!item;for(const id of ['assetTextSummary','assetTextMeshes','assetTextAnchors'])$(id).replaceChildren();if(!item)return;const m=item.description;$('assetTextSummary').append(text('p',m.title+' · '+m.revision+' · '+m.meshes.length+' mesh primitives · '+m.triangles+' triangles · source units '+m.declaredSourceUnits+' · bounds in metres '+json(m.boundsMetres)),text('p','SHA-256 '+item.sha256+' · user supplied; physical accuracy and licence not verified.'));table($('assetTextMeshes'),['Mesh','Vertices','Triangles','Bounds (m)','Material','Wheel'],m.meshes.map(x=>[x.name,x.vertices,x.triangles,json(x.boundsMetres),x.material?json(x.material):'Default glTF material',x.wheel?json(x.wheel):'Not declared']));table($('assetTextAnchors'),['Declared ECU anchor','Position (m)'],m.anchors.map(x=>[x.ecuId,json(x.xyz)]));}
function clearInspectedGeometry(){assetTextEpoch++;assetTextJob?.abort();assetTextJob=null;inspectedGeometry=null;$('assetTextStatus').textContent='No geometry inspected.';renderInspectedGeometry();}
$('assetTextClear').onclick=clearInspectedGeometry;$('assetTextDownload').onclick=()=>guard(()=>{if(inspectedGeometry)download('zarc-inspected-geometry.json',json(inspectedGeometry));});
$('assetTextFile').onchange=()=>{const f=$('assetTextFile').files[0];$('assetTextFile').value='';if(!f)return;assetTextJob?.abort();const controller=new AbortController();assetTextJob=controller;const epoch=++assetTextEpoch,owner=projectId;guard(async()=>{inspectedGeometry=null;renderInspectedGeometry();$('assetTextStatus').textContent='Inspecting local geometry.';try{if(f.size>assetLimits.bytes)throw Error('Asset exceeds the admitted size limit');const bytes=new Uint8Array(await f.arrayBuffer());if(epoch!==assetTextEpoch||owner!==projectId)return;if(bytes.byteLength!==f.size)throw Error('Asset length changed');const {value:description,sha256,decodedSha256,compression,decodedBytes,execution:assetProcessing}=await processLocalAsset(bytes,{signal:controller.signal,describeOnly:true});if(epoch!==assetTextEpoch||owner!==projectId)return;inspectedGeometry={schema:'zarc-studio.inspected-geometry/1',file:f.name,sha256,decodedSha256,compression,decodedBytes,description,assetProcessing};w2ux?.registerAsset({kind:'inspected-geometry',name:f.name,provenance:{file:f.name,sha256,bytes:decodedBytes??null,classification:'INSPECTED_GEOMETRY',licenseVerified:false}});renderInspectedGeometry();$('assetTextStatus').textContent='Inspection complete: '+description.meshes.length+' mesh primitives; no visual model changed.';}catch(e){if(epoch===assetTextEpoch&&owner===projectId){$('assetTextStatus').textContent='Inspection failed: '+e.message;throw e;}}finally{if(assetTextJob===controller){assetTextJob=null;$('assetTextClear').disabled=!inspectedGeometry;}}});};
let referenceTextInventory=null;
function textGeometryInventory(){const kind=project.snapshot().kind;if(referenceTextInventory?.kind!==kind){const geometry=createVehicleGeometry(kind,{detail:'low'});referenceTextInventory={kind,rows:geometry.components.map(p=>({id:p.id,name:p.name,group:p.group,material:p.role,triangles:p.indices.length/3,referencePosition:p.transform.translation}))};}return referenceTextInventory.rows;}
function refreshGeometryGroups(){const inventory=renderer?.geometryInventory()??textGeometryInventory();table($('geometryInventory'),[t('referenceComponent'),'Group','Material','Triangles'],inventory.map(x=>[x.name,x.group,x.material,x.triangles]));opts('geometryGroup',[['','All groups'],...(renderer?.groups()??[]).map(v=>[v,v])]);$('geometryGroup').value=renderer?.groupSelection()??'';$('geometryGroup').disabled=!renderer||renderer.groups().length===0;const selection=renderer?.componentSelection()??{id:'',isolated:false};opts('geometryComponent',[['','All components'],...inventory.map(p=>[p.id,p.name])]);$('geometryComponent').value=selection.id;$('geometryComponent').disabled=!renderer||!inventory.length;$('isolateComponent').checked=selection.isolated;$('isolateComponent').disabled=!selection.id;}
function graphicsControls(){const hidden=$('vehicleViewport').hidden;$('cameraRead').disabled=$('cameraApply').disabled=!renderer;$('focusEcu').disabled=$('isolateSelected').disabled=!renderer||!selected;$('videoStart').disabled=hidden||!renderer||typeof MediaRecorder==='undefined'||typeof $('vehicleCanvas').captureStream!=='function'||!!video;$('videoStop').disabled=!video;$('videoResolution').disabled=!!video||!renderer;$('hdriFile').disabled=hdriBusy||!renderer;for(const id of ['projection','sectionAxis','sectionOffset','geometryGroup','studioLighting','environmentMode','walkthrough','ambientOcclusion','exposure','orbitCamera','captureImage','graphicsReport','probeWebGPU'])$(id).disabled=!renderer||hidden&&['orbitCamera','captureImage','walkthrough'].includes(id);$('fullVehicle').disabled=hidden;$('projection').disabled=!renderer||$('walkthrough').checked;refreshViewpoints();refreshGeometryGroups();}
const cameraFields=['cameraAlpha','cameraBeta','cameraRadius','cameraX','cameraY','cameraZ'];
function readCamera(){if(!renderer)throw Error('Renderer unavailable');const v=renderer.viewpoint();[v.alpha,v.beta,v.radius,...v.target].forEach((n,i)=>{$(cameraFields[i]).value=String(n);$(cameraFields[i]).removeAttribute('aria-invalid');});$('cameraStatus').textContent='Current camera values read.';return v;}
$('cameraRead').onclick=()=>guard(readCamera);$('cameraApply').onclick=()=>guard(()=>{if(!renderer)throw Error('Renderer unavailable');for(const id of cameraFields){const input=$(id);if(!input.checkValidity()){input.setAttribute('aria-invalid','true');input.reportValidity();input.focus();$('cameraStatus').textContent='Correct '+input.labels[0].textContent+': '+input.validationMessage;return;}input.removeAttribute('aria-invalid');}try{renderer.setOrbit(false);$('orbitCamera').setAttribute('aria-pressed','false');$('orbitCamera').textContent=t('orbitPreview');renderer.restoreViewpoint(accessibleCamera(cameraFields.map(id=>$(id).valueAsNumber),$('projection').value));readCamera();$('cameraStatus').textContent='Camera values applied.';}catch(e){$('cameraStatus').textContent=e.message;throw e;}});
$('twinTextMode').onclick=()=>{const enabled=$('twinTextMode').getAttribute('aria-pressed')!=='true';$('twinTextMode').setAttribute('aria-pressed',String(enabled));$('vehicleViewport').hidden=enabled;$('twinTextStatus').textContent=enabled?'Text-focused workspace. Engineering tables and controls remain available; enable the viewport for image or video capture.':'Visual viewport enabled.';if(enabled){stopVideo();if($('walkthrough').checked)setWalkthrough(false);renderer?.setOrbit(false);$('orbitCamera').setAttribute('aria-pressed','false');$('orbitCamera').textContent=t('orbitPreview');}graphicsControls();if(!enabled&&visiblePage('vehicle'))ensureGraphics();globalThis.dispatchEvent(new Event('resize'));};
function vehicleDescription(){const p=project.snapshot();return {classification:'Declared synthetic engineering configuration; not an image, physical measurement or imported geometry analysis',project:p,selectedEcu:selected,additionalEcus:additionalEcus.slice(),referenceGeometry:textGeometryInventory(),view:{mode:$('vehicleView').value,camera:renderer?.viewpoint()??null,sectionAxis:$('sectionAxis').value,sectionOffset:Number($('sectionOffset').value),geometryGroup:$('geometryGroup').value,geometryComponent:$('geometryComponent').value},importedAsset:assetProvenance,inspectedAsset:inspectedGeometry,overlays:overlayRows(p,availability(p))};}
$('twinTextExport').onclick=()=>guard(()=>download('zarc-vehicle-engineering-description.json',json(vehicleDescription())));
function mediaState(){return {logicalTimeMs:displayedReference().observation.clock.elapsedMs,executionLogicalTimeMs:observation.clock.elapsedMs,referenceDisplayFrozen:referenceDisplay.paused(),simulation:engine.status,selectedEcu:selected,additionalEcus:additionalEcus.slice(),view:$('vehicleView').value,camera:renderer?.viewpoint()??null,sectionAxis:$('sectionAxis').value,sectionOffset:Number($('sectionOffset').value),geometryGroup:$('geometryGroup').value,geometryComponent:$('geometryComponent').value,assembly:twin.assemblyActive(),speed:$('hudSpeed').textContent};}
let retainedMediaCompanion=null;
function mediaCueControls(){const active=video?.recorder.state==='recording';$('mediaCueText').disabled=$('mediaCueAdd').disabled=!active;$('mediaCueStatus').textContent=active?video.cues.length+' timed descriptions recorded.':'No active recording.';if(!active)$('mediaCueText').value='';}
$('mediaCueAdd').onclick=()=>guard(()=>{if(!video||video.recorder.state!=='recording'||video.project!==projectId)throw Error('No current recording');video.cues=appendMediaCue(video.cues,Math.round(performance.now()-video.started),$('mediaCueText').value);$('mediaCueText').value='';mediaCueControls();$('mediaCueText').focus();});
function renderMediaCompanion(){const item=retainedMediaCompanion;for(const id of ['mediaReviewDescription','mediaReviewApply','mediaTranscriptDownload','mediaMetadataDownload'])$(id).disabled=!item;$('mediaReviewDescription').value=item?.operatorDescription??'';$('mediaTranscript').value=item?mediaCompanionText(item):'';$('mediaCompanionStatus').textContent=item?('Retained companion for '+item.filename+'. '+(item.operatorDescription?'Operator description supplied; adequacy not independently verified.':'Operator description missing; visual information may be incomplete.')+(item.kind==='video'?' '+(item.cues?.length??0)+' timed operator descriptions.':'')):'No media companion retained in this project.';}
function retainMediaCompanion(item){retainedMediaCompanion=item;renderMediaCompanion();}
function clearMediaCompanion(){retainedMediaCompanion=null;renderMediaCompanion();mediaCueControls();}
$('mediaReviewApply').onclick=()=>guard(()=>{if(!retainedMediaCompanion)return;retainedMediaCompanion={...retainedMediaCompanion,operatorDescription:$('mediaReviewDescription').value.trim()};renderMediaCompanion();});
$('mediaTranscriptDownload').onclick=()=>guard(()=>{if(retainedMediaCompanion)download(retainedMediaCompanion.filename+'-description.txt',mediaCompanionText(retainedMediaCompanion),'text/plain;charset=utf-8');});
$('mediaMetadataDownload').onclick=()=>guard(()=>{if(retainedMediaCompanion)download(retainedMediaCompanion.filename+'-description.json',json(retainedMediaCompanion));});
function mediaDescription(kind){return {schema:'zarc-studio.media-description/1',kind,classification:'Engineering state and operator-supplied description; not a complete visual transcript or verified accessibility equivalent',audio:'none for canvas-only capture',operatorDescription:$('mediaDescription').value.trim(),engineering:vehicleDescription(),state:mediaState()};}
$('projection').onchange=()=>guard(()=>renderer?.setProjection($('projection').value));for(const id of ['sectionAxis','sectionOffset'])$(id).onchange=()=>guard(()=>renderer?.setSection($('sectionAxis').value,Number($('sectionOffset').value)));$('geometryGroup').onchange=()=>guard(()=>{renderer?.setGroup($('geometryGroup').value);refreshGeometryGroups();});for(const id of ['geometryComponent','isolateComponent'])$(id).onchange=()=>guard(()=>{if(!renderer)return;const id=$('geometryComponent').value;if(id&&['network','isolated'].includes($('vehicleView').value)){$('vehicleView').value='solid';renderer.setView('solid');renderTwinOverlay(project.snapshot());}renderer.setComponent(id,$('isolateComponent').checked);$('geometryGroup').value='';refreshGeometryGroups();});$('exposure').oninput=()=>guard(()=>renderer?.setExposure(Number($('exposure').value)));
$('saveView').onclick=()=>guard(()=>{if(!renderer)throw Error('Renderer unavailable');const name=$('viewName').value.trim();if(!name||viewpoints.some(v=>v.name===name)||viewpoints.length>=24)throw Error('Use a unique view name; limit 24');viewpoints.push({name,view:validateViewpoint(renderer.viewpoint()),mode:$('vehicleView').value,axis:$('sectionAxis').value,offset:Number($('sectionOffset').value),group:$('geometryGroup').value,exposure:Number($('exposure').value)});refreshViewpoints();$('savedView').value=String(viewpoints.length-1);});
$('loadView').onclick=()=>guard(()=>{const v=viewpoints[Number($('savedView').value)];if(!renderer||!v)return;setWalkthrough(false);renderer.restoreViewpoint(v.view);$('projection').value=v.view.projection;$('vehicleView').value=v.mode;renderer.setView(v.mode);$('sectionAxis').value=v.axis;$('sectionOffset').value=v.offset;renderer.setSection(v.axis,v.offset);$('geometryGroup').value=renderer.groups().includes(v.group)?v.group:'';renderer.setGroup($('geometryGroup').value);refreshGeometryGroups();$('exposure').value=v.exposure;renderer.setExposure(v.exposure);});
$('removeView').onclick=()=>guard(()=>{if(viewpoints.length){viewpoints.splice(Number($('savedView').value),1);refreshViewpoints();}});
$('measureAnchors').onclick=()=>guard(()=>{const d=anchorSeparation(project.snapshot(),$('anchorA').value,$('anchorB').value);$('anchorResult').textContent=d.distance.toFixed(3)+' m · configured anchor separation; not measured physical distance.';});
$('orbitCamera').onclick=()=>guard(()=>{if(!renderer)return;const next=$('orbitCamera').getAttribute('aria-pressed')!=='true';renderer.setOrbit(next);$('orbitCamera').setAttribute('aria-pressed',String(next));$('orbitCamera').textContent=next?t('stopOrbit'):t('orbitPreview');});
$('fullVehicle').onclick=()=>guard(async()=>{if(document.fullscreenElement){await document.exitFullscreen();return;}const pane=$('vehicleCanvas').closest('.viewport');if(!pane?.requestFullscreen)throw Error('Fullscreen unavailable');await pane.requestFullscreen();});
$('exitVehicleFullscreen').onclick=()=>guard(()=>document.exitFullscreen());let vehicleWasFullscreen=false;document.addEventListener('fullscreenchange',()=>{const active=document.fullscreenElement===$('vehicleViewport');$('exitVehicleFullscreen').hidden=!active;if(active)$('exitVehicleFullscreen').focus();else if(vehicleWasFullscreen&&$('fullVehicle').getClientRects().length)$('fullVehicle').focus();vehicleWasFullscreen=active;});
$('captureImage').onclick=()=>guard(async()=>{requireAssetDeclaration();if(!renderer)return;const owner=projectId,revision=generation;$('captureImage').disabled=true;try{const description=mediaDescription('image'),data=await renderer.captureImage(Number($('imageResolution').value));if(owner!==projectId||revision!==generation||appClosed)throw Error('Project changed during image capture; export discarded.');const a=document.createElement('a');a.href=data;a.download='zarc-reference-vehicle.png';a.click();retainMediaCompanion({...description,filename:a.download});notify('Renderer image exported. Review and separately download its text companion.');}finally{$('captureImage').disabled=!renderer||$('vehicleViewport').hidden;}});
$('probeWebGPU').onclick=()=>guard(async()=>{if(!renderer)return;$('probeWebGPU').disabled=true;try{const result=await renderer.probeWebGPU();$('webGPUStatus').textContent=result.state+' · '+result.activeBackend+' active · '+result.webGPUStartup;}finally{$('probeWebGPU').disabled=!renderer;}});
$('graphicsReport').onclick=()=>guard(()=>{if(renderer)download('zarc-viewport-statistics.json',json({classification:'Current viewport measurements; not a benchmark pass',project:project.snapshot().name,stats:renderer.stats()}));});
$('vehicleView').onchange=()=>guard(()=>{renderer?.setView($('vehicleView').value);renderTwinOverlay(project.snapshot());});$('camera').onchange=()=>guard(()=>{renderer?.setCamera($('camera').value);if($('camera').value==='interior'){$('projection').value='perspective';setWalkthrough(true);}});$('studioLighting').onchange=()=>guard(()=>renderer?.setLighting($('studioLighting').value));$('environmentMode').onchange=()=>guard(async()=>{if(!renderer)return;const choice=$('environmentMode').value,epoch=fileEpoch;if(hdriBusy)throw Error('Lighting import already active');hdriBusy=true;$('hdriFile').disabled=true;$('environmentMode').disabled=true;try{if(choice==='photo'){ $('environmentStatus').textContent='Loading verified local studio HDRI';await renderer.loadBundledEnvironment();}else renderer.setEnvironment(choice);if(epoch===fileEpoch)renderAssetProvenance();}catch(e){if(epoch===fileEpoch){const mode=renderer.stats().environmentMode;$('environmentMode').value=mode==='bundled-studio'?'photo':mode==='local-hdri'?'local':mode==='procedural-hdr'?'hdr':'ldr';throw e;}}finally{hdriBusy=false;$('hdriFile').disabled=!renderer;$('environmentMode').disabled=!renderer;$('environmentStatus').textContent=renderer?.stats().environmentMode??'none';}});
$('hdriFile').onchange=()=>{const file=$('hdriFile').files[0];$('hdriFile').value='';if(!file)return;guard(async()=>{if(!renderer||hdriBusy)throw Error('HDRI import unavailable or already active');const epoch=fileEpoch;hdriBusy=true;$('hdriFile').disabled=true;$('environmentMode').disabled=true;$('environmentStatus').textContent='Reading local HDRI';try{await renderer.loadEnvironment(file,{source:$('hdriSource').value.trim(),license:$('hdriLicense').value.trim(),attribution:$('hdriAttribution').value.trim()||null});if(fileEpoch===epoch){$('environmentMode').value='local';renderAssetProvenance();}}finally{hdriBusy=false;$('hdriFile').disabled=!renderer;$('environmentMode').disabled=!renderer;$('environmentStatus').textContent=renderer?.stats().environmentMode??'none';}});};$('quality').onchange=()=>renderer?.quality($('quality').value);$('flows').onchange=applyDisplay;
function referenceAssetProvenance(){return {classification:'REPOSITORY_AUTHORED_ILLUSTRATIVE',geometry:'lab/vehicle-geometry.mjs',materials:'lab/renderer.mjs',license:'Repository LICENSE (Apache-2.0)',externalModel:false,physicalAccuracy:'NOT ASSERTED'};}
function visualProvenance(){return {...(assetProvenance??referenceAssetProvenance()),environment:renderer?.environmentProvenance()??{classification:'REPOSITORY_AUTHORED_ILLUSTRATIVE',mode:renderer?.stats().environmentMode??'none',license:'Repository LICENSE (Apache-2.0)'}};}
function renderAssetProvenance(){$('assetDeclare').disabled=!assetProvenance||assetBusy;$('assetProvenanceState').textContent=json(visualProvenance());}
function requireAssetDeclaration(){if(assetBusy||hdriBusy)throw Error('Finish importing the asset before exporting media.');if(assetProvenance&&(!assetProvenance.source||!assetProvenance.license))throw Error('Declare the imported asset source and licence before exporting visual media.');}
$('assetDeclare').onclick=()=>guard(()=>{if(!assetProvenance||assetBusy)return;const source=$('assetSource').value.trim(),license=$('assetLicense').value.trim();if(!source||!license)throw Error('Enter both source and licence or permission.');assetProvenance={...assetProvenance,source,license,attribution:$('assetAttribution').value.trim()||null};renderAssetProvenance();});$('assetProvenanceExport').onclick=()=>guard(()=>download('zarc-asset-provenance.json',json(visualProvenance())));
$('referenceGlbExport').onclick=()=>guard(async()=>{const kind=project.snapshot().kind,bytes=encodeReferenceGlb(kind),name='zarc-'+kind.toLowerCase()+'-authored-high';const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');const url=URL.createObjectURL(new Blob([bytes],{type:'model/gltf-binary'})),a=document.createElement('a');a.href=url;a.download=name+'.glb';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);download(name+'.provenance.json',json({...referenceAssetProvenance(),file:name+'.glb',bytes:bytes.length,sha256:digest,detail:'high',kind,attribution:'ZARC Studio repository-authored reference geometry'}));});
$('assetCancel').onclick=()=>guard(()=>renderer?.cancelAsset());
$('asset').onchange=()=>{
 const f=$('asset').files[0];$('asset').value='';if(!f)return;
 guard(async()=>{
  if(!renderer||assetBusy)throw Error('Renderer unavailable or asset import in progress.');
  const epoch=fileEpoch,source=assetProvenance?null:$('assetSource').value.trim()||null,license=assetProvenance?null:$('assetLicense').value.trim()||null,attribution=assetProvenance?null:$('assetAttribution').value.trim()||null;
  assetBusy=true;$('assetClear').disabled=true;$('assetCancel').disabled=false;$('assetProgress').hidden=false;renderAssetProvenance();
  try{
   const model=await renderer.loadAsset(f,{onProgress:(stage,fraction)=>{
    if(fileEpoch!==epoch)return;
    $('assetInfo').textContent='Local asset import: '+stage;
    if(fraction===null)$('assetProgress').removeAttribute('value');else $('assetProgress').value=fraction;
   }});
   if(fileEpoch!==epoch)return;
   assetProvenance={classification:'USER_SUPPLIED_UNVERIFIED',file:f.name,bytes:f.size,sha256:model.sha256,decodedSha256:model.decodedSha256,compression:model.compression,decodedBytes:model.decodedBytes,title:model.title,revision:model.revision,source,license,attribution,licenseVerified:false,physicalAccuracy:'NOT ASSERTED',description:model.description};
   $('assetSource').value=source??'';$('assetLicense').value=license??'';$('assetAttribution').value=attribution??'';
   w2ux?.registerAsset({kind:'imported-asset',name:f.name,provenance:{file:f.name,bytes:f.size,sha256:model.sha256,decodedSha256:model.decodedSha256,license:license??null,source:source??null,classification:'USER_SUPPLIED_UNVERIFIED',licenseVerified:false}});
   refreshGeometryGroups();$('assetInfo').textContent='Imported visual asset: '+f.name+' · engineering anchors unchanged; illustrative only.';
  }catch(e){
   if(fileEpoch!==epoch)return;
   renderer.clearAsset();assetProvenance=null;$('assetSource').value='';$('assetLicense').value='';$('assetAttribution').value='';$('geometryGroup').value='';
   $('assetInfo').textContent=e.name==='AbortError'?'Asset import cancelled; reference geometry restored.':'Asset import failed; reference geometry restored.';
   refreshGeometryGroups();if(e.name!=='AbortError')throw e;
  }finally{
   assetBusy=false;$('assetClear').disabled=!renderer;$('assetCancel').disabled=true;$('assetProgress').hidden=true;$('assetProgress').value=0;renderAssetProvenance();
  }
 });
};
$('assetClear').onclick=()=>guard(()=>{if(assetBusy)return;renderer?.clearAsset();assetProvenance=null;$('assetSource').value='';$('assetLicense').value='';$('assetAttribution').value='';$('geometryGroup').value='';renderAssetProvenance();refreshGeometryGroups();$('assetInfo').textContent='Reference geometry. No measured vehicle model.';});
let drawFrame=null;function schedulePlots(){if(drawFrame!==null)return;drawFrame=requestAnimationFrame(()=>{drawFrame=null;livePlot();if(visiblePage('measurement'))guard(drawRecorded);});}
new ResizeObserver(schedulePlots).observe($('livePlot'));
window.addEventListener('resize',schedulePlots);
window.addEventListener('beforeunload',event=>{if(hasUnsavedSessionState()){event.preventDefault();event.returnValue='';}});
const scratchTimer=setInterval(checkpointScratch,5000);
/* Keep the footer warning current from the same flags the unload guard reads.
   Bubble phase only, so the handler that changed state has already run, and one
   refresh per animation frame regardless of how many events arrive. */
let sessionStateFrame=null;
function refreshSessionState(){if(sessionStateFrame!==null)return;sessionStateFrame=requestAnimationFrame(()=>{sessionStateFrame=null;try{renderSessionStateWarning();}catch(error){$('sessionScopeWarning').textContent='Session state scope unavailable: '+error.message;}});}
for(const eventType of ['input','change','click'])document.addEventListener(eventType,refreshSessionState);
const nativeDock=globalThis.zarcNativeDock;let nativeDockTimer=null,dockBusy=false,dockPolling=false;
function dockQuiet(){return !capturing&&!video&&!assetBusy&&!hdriBusy&&!development.active()&&!engineering.active()&&!draft.busy()&&!['running','paused'].includes(engine.status);}
function dockNoScratch(){const a=currentArtifacts();return !hasScratch(a)&&!a.sourceDocs.some(d=>d.text||d.name!=='main.c')&&!a.notes&&!a.recording&&!a.lastCapture&&!a.comparison&&!a.calibration&&!a.lastTrigger&&!a.diagnosticModel&&!a.additionalEcus.length&&!a.viewpoints.length;}
async function requestDock(mode){
 if(!nativeDock||dockBusy||dockPolling)throw Error('Native docking unavailable or busy');
 const binding=projectServices.dockBinding(),perspective=page,layout=json(layoutSnapshot()),identity=projectId;
 if(!binding||!dockQuiet())throw Error('Load or save the current shared project and stop active work before docking.');
 if(mode==='detach'&&openPages.length<2)throw Error('Keep at least one source tab open.');
 if(mode==='reattach'&&(openPages.length!==1||workspace.list().length!==1||!dockNoScratch()))throw Error('Reattach a single-tab, single-project window without local scratch; export or retain local work first.');
 dockBusy=true;try{
  const result=await nativeDock[mode](perspective,binding.sha256,binding.index);
  if(result?.version!==1||result.status!=='accepted'){notify('Dock transfer not completed; source retained.');return;}
  if(identity!==projectId||layout!==json(layoutSnapshot())||!sameDock(binding,projectServices.dockBinding())||!dockQuiet()){notify('Destination opened; source changed during transfer and remains open.');return;}
  if(mode==='detach'){if(nestedDock.enabled)nestedDock.closeTab(perspective);else $('tabClose').onclick();notify('Saved perspective detached; local scratch remains in this window.');}
  else if(dockNoScratch())await nativeDock.close(result.ticket);else notify('Local scratch changed; source remains open.');
 }finally{dockBusy=false;}
}
function startNativeDock(){
 if(!nativeDock)return;
 const initialId=projectId,initialText=serializeProject(project.snapshot());
 const stillFresh=()=>projectId===initialId&&serializeProject(project.snapshot())===initialText&&workspace.list().length===1&&dockQuiet()&&dockNoScratch();
 $('nativeDetachTab').hidden=$('nativeReattachTab').hidden=false;
 $('nativeDetachTab').onclick=()=>guard(()=>requestDock('detach'));$('nativeReattachTab').onclick=()=>guard(()=>requestDock('reattach'));
 const poll=async()=>{if(dockPolling||dockBusy||appClosed)return;dockPolling=true;let offer=null,accepted=false;try{
   const response=await nativeDock.take();offer=response?.offer;if(!offer)return;
   if(response.version!==1||!['detach','reattach'].includes(offer.mode)||!pages.includes(offer.page)||typeof offer.ticket!=='string')throw Error('Invalid dock offer');
   if(offer.mode==='detach'&&!sameDock(projectServices.dockBinding(),offer))await projectServices.adoptDock(offer,stillFresh);
   if(!sameDock(projectServices.dockBinding(),offer)||!dockQuiet())throw Error('Destination is not bound to the same saved project');
   if(offer.mode==='reattach'&&!confirm('Accept the '+pageLabel(offer.page)+' perspective in this saved-project window?'))return;
   navigate(offer.page);accepted=true;
  }catch(e){notify('Dock offer refused: '+e.message);}finally{if(offer)try{await nativeDock.ack(offer.ticket,accepted);}catch(e){notify('Dock acknowledgement unavailable: '+e.message);}dockPolling=false;}};
 nativeDockTimer=setInterval(()=>void poll(),500);void poll();
}
window.addEventListener('pagehide',event=>{if(!event.persisted){checkpointScratch();checkpointLayout();stopLayoutTimer();clearInterval(scratchTimer);if(nativeDockTimer!==null)clearInterval(nativeDockTimer);appClosed=true;assetTextJob?.abort();if(timer!==null)clearInterval(timer);stopReplay();cancelScenario('Page closed');stopVideo();renderer?.dispose();engine.close();native.close();projectServices.close();development.close();engineering.close();assistant?.close();stopVideo();closeDetached();}});
const languageSelect=$('interfaceLanguage');
languageSelect.replaceChildren(new Option(t('auto'),'auto'),...Object.entries(languages).map(([code,name])=>{const option=new Option(name,code);option.lang=code;return option;}));
languageSelect.value=i18n.preference;
function refreshLanguage(){bindLocale(document,i18n);paintRenderState();referenceDisplayControls();refreshRolePresetStatus();languageSelect.options[0].text=t('auto');for(const b of $('nav').children)b.textContent=pageLabel(b.dataset.pageId);decorateIcons();applyPanelState();renderPages();renderTelemetry();measurementTools.refreshLocale();sourcePosition();$('ecuToggle').textContent=selectedEcu()?.enabled?t('disableEcu'):t('restoreEcu');$('orbitCamera').textContent=$('orbitCamera').getAttribute('aria-pressed')==='true'?t('stopOrbit'):t('orbitPreview');$('replayPlay').textContent=t(replayTimer===null?'playRetained':'pausePlayback');$('detachMonitor').textContent=t(detached&&!detached.win.closed?'closeDetached':'detachMonitor');refreshDetached(true);native.refreshLocale();if(visiblePage('measurement'))guard(drawRecorded);if($('commandDialog').open)commands();cockpitBridge?.refresh();}
languageSelect.onchange=()=>{const saved=i18n.setPreference(languageSelect.value);$('languageStatus').textContent=saved?'':t('preferenceFailed');};
i18n.subscribe(refreshLanguage);
let assistantMetadataUndo=null;
 const assistantScope=()=>workspaceId+':'+projectId+':'+generation;
 const configText=()=>serializeProject(project.snapshot());
 const configCanApply=(p,mode='metadata')=>{try{if(p.target!=='config'||p.before!==configText())return false;if(mode==='metadata')return Boolean(admitMetadataChange(p.before,p.after,parseProject));if(mode!=='candidate')return false;const candidate=parseProject(p.after),w=workspaceClone();w.add(serializeProject(candidate));return true;}catch{return false;}};
 const configCanRollback=()=>Boolean(assistantMetadataUndo&&assistantMetadataUndo.scope===assistantScope()&&assistantMetadataUndo.after===configText()&&(assistantMetadataUndo.mode!=='candidate'||projectIds.includes(assistantMetadataUndo.parentId)));
 function assistantSourceId(){return 'source:selection:'+assistantSourceEpoch;}

 try{assistant=mountAssistant($('assistantWorkspace'),{
  t,formatDate:value=>i18n.date(value,{dateStyle:'medium',timeStyle:'medium'}),
  scope:()=>workspaceId+':'+projectId+':'+generation,
  notes:{read:()=>$('notes').value,write:value=>{$('notes').value=value;notesDirty=true;}},
  source:{read:id=>assistantSourceId()===id?$('sourceText').value:null,write:(id,value)=>{if(assistantSourceId()!==id)throw Error('Select the same scratch source document.');$('sourceText').value=value;sourceDirty=true;commitSource();invalidateSourceTools();sourcePosition();renderSourceDocs();}},
  configuration:{validate:p=>{if(p.target!=='config')return false;try{parseProject(p.before);parseProject(p.after);return true;}catch{return false;}},canApply:configCanApply,apply:(p,mode)=>{if(!configCanApply(p,mode)||development.active()||projectServices.busy())throw Error('Configuration changed or engineering operation active.');const before=configText();if(mode==='metadata'){const next=admitMetadataChange(before,p.after,parseProject);mutate(()=>project.load(next));assistantMetadataUndo={mode,scope:assistantScope(),before,after:configText()};}else{const parentId=projectId,next=parseProject(p.after);if(!switchProject(next))throw Error('Candidate creation declined.');assistantMetadataUndo={mode,scope:assistantScope(),parentId,after:configText(),scratch:JSON.stringify(currentArtifacts())};}},canRollback:configCanRollback,rollback:()=>{if(!configCanRollback()||development.active()||projectServices.busy())throw Error('Configuration rollback stale or engineering operation active.');const u=assistantMetadataUndo;if(u.mode==='candidate'){if(JSON.stringify(currentArtifacts())!==u.scratch||savedIds.has(projectId))throw Error('Candidate contains retained work; close it manually after review.');const id=projectId,w=workspaceClone(),ids=projectIds.slice();ids.splice(w.selected(),1);w.close();w.select(ids.indexOf(u.parentId));if(!activateWorkspace(w,ids,{retainCurrent:false,removeId:id}))throw Error('Candidate removal declined.');}else{const previous=parseProject(u.before);mutate(()=>project.load(previous));}assistantMetadataUndo=null;}},
  getContext:kinds=>{const revision=workspaceId+':'+projectId+':'+generation,items=[];
   const add=(id,kind,label,content)=>{if(content!==undefined&&content!==null)items.push({id,kind,label,revision,text:String(content)});};
   if(kinds.includes('configuration'))add('config','configuration','Active declared configuration',serializeProject(project.snapshot()));
   if(kinds.includes('requirement')){if(!trace)throw Error('Load controlled trace in Requirements first.');const rows=filterRows(trace.rows,{query:$('traceFilter').value});if(rows.length>8)throw Error('Filter controlled trace to eight or fewer matching rows before preparing.');for(const r of rows)add('req:'+r.id,'requirement',r.id+' (loaded controlled trace; integrity not independently checked)',JSON.stringify(r));}
   if(kinds.includes('source'))add(assistantSourceId(),'source','Active scratch source: '+$('sourceName').value,$('sourceText').value);
   if(kinds.includes('diagnostic'))add('compiler-log','diagnostic','User-entered compiler log (unverified)',$('compilerLog').value);
   if(kinds.includes('measurement')){const key=$('recordedSignal').value;if(!recording||!key)throw Error('Open an admitted measurement recording and select a signal first.');const series=signalSeries(recording,key),range=windowRange??[series.points[0]?.timestamp.timeMs??0,series.points.at(-1)?.timestamp.timeMs??0];const pts=series.points.filter(p=>p.timestamp.timeMs>=range[0]&&p.timestamp.timeMs<=range[1]);const sample=pts.slice(0,64);const statistics=['number','integer'].includes(series.definition.type)?measurementStatistics(recording,key):null;add('recording-signal','measurement','Selected historical signal; declared provenance',JSON.stringify({identity:series.identity,provenance:series.provenance,definition:series.definition,window:range,retainedWindowSamples:pts.length,omittedWindowSamples:pts.length-sample.length,selection:'first up to 64 actual retained observations in selected window; statistics cover full retained signal',samples:sample,statistics,acceptance:'NOT RUN'}));}
   if(kinds.includes('simulation')){if(!scenarioReport)throw Error('Run a synthetic scenario first.');add('scenario-summary','simulation','Actual completed synthetic scenario summary (not independent evidence)',JSON.stringify({classification:scenarioReport.classification,scenario:scenarioReport.scenario,segments:scenarioReport.segments,final:scenarioReport.output.final.model.vehicle,frames:scenarioReport.output.frames.length,dropped:scenarioReport.output.dropped,acceptance:'NOT RUN'}));}
   if(kinds.includes('notes'))add('scratch-notes','notes','Active project scratch notes',$('notes').value);
   return items;}
 });}catch{$('assistantWorkspace').textContent='Optional assistant unavailable. Other engineering workspaces remain available.';}
// S2-007 (boot order, measured in the fixw3/studio.ux lane and again on main): the boot statement
// below reaches paintRenderState() through refreshLanguage(), and that function reads both bindings.
// Declaring them after the boot statement made the module throw a TDZ ReferenceError while booting,
// so performance.mark('studio-interactive-ready') and every top-level step after it never ran.
// Both lanes repaired the same defect; the shipped site is the graphics-state group at line 218
// (bdbfc223), which keeps the bindings with the state they describe, so the pair is not re-declared
// here. tests/studio-boot-order.test.mjs is the tripwire that holds the order.
graphicsControls();renderAssetProvenance();scenarioControls();refreshLayouts();applyDisplay();renderProject();renderSourceDocs();renderTelemetry();recoveryControls();scratchControls();if(requestedWorkspace)navigate(requestedWorkspace);else renderPages();refreshLanguage();renderProvenanceChips();syncRailScrollRegion();performance.mark('studio-interactive-ready');
// The admitted 3D engine is loaded from the installed dependency, never a remote CDN. This is the
// single source of the runtime path: tools/graphics-dependency.mjs --check binds it to the declared
// dependency in package.json/package-lock.json, so the string below cannot drift unverified.
const graphicsEnginePath='../node_modules/babylonjs/babylon.js',graphicsInstallCommand='npm ci --ignore-scripts';
function graphicsEngineMessage(path){return 'The admitted 3D engine is not installed, so the digital twin cannot render. '+path+' could not be fetched, and a clean checkout does not carry it: it comes from the single declared dependency. Run `'+graphicsInstallCommand+'` in the repository root (README, "Run the new ZARC Studio") and reload. This is a missing dependency, not a degraded graphics mode. The explorer, inspector and every other engineering workspace remain available.';}
function graphicsDegraded(error){const fallback=$('renderFallback');if(!fallback.dataset.authored)fallback.dataset.authored=fallback.textContent;fallback.textContent=error.engineMissing?graphicsEngineMessage(graphicsEnginePath):fallback.dataset.authored;fallback.hidden=false;rendererStatus=null;graphicsUnavailable=true;$('renderState').textContent=t('renderUnavailable');paintRenderHooks('unavailable','',error.engineMissing?'true':'false');$('renderDetails').hidden=true;}
function loadBabylon(){
 if(globalThis.BABYLON)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  const script=document.createElement('script');script.src=new URL(graphicsEnginePath,import.meta.url).href;script.async=true;
  const timer=setTimeout(()=>finish(Error('Local graphics library load timed out')),30000);
  function finish(error){clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();reject(error);}else resolve();}
  script.onload=()=>finish(globalThis.BABYLON?null:Error('Local graphics library unavailable'));
  script.onerror=()=>finish(Object.assign(Error('Admitted graphics engine is not installed: '+graphicsEnginePath+' could not be fetched; run '+graphicsInstallCommand),{engineMissing:true}));
  document.head.append(script);
 });
}
/* S2-39 (PRD-258): the renderer callback wrote its telemetry record straight onto the page heading —
   "WebGL2 · Idle · no GPU frames · 2 · software-minimum · authored reference geometry · low" — where
   two fields are bare integers and three are internal tier identifiers that no label or tooltip in the
   UI defines. #renderState now carries one human sentence built from catalog keys, with the quality
   tier named by the tier label the catalog already ships; the raw record moves into the adjacent,
   labelled disclosure so the engineering detail stays reachable without being the hero copy.
   Order note (2026-12-25): `RENDER_TIER_KEYS`, `rendererStatus` and `graphicsUnavailable` are declared up
   with the graphics state near the top of the module, not here, because the init chain runs before this
   point reaches them. */
function renderStatusLine(s=rendererStatus){
 if(!s)return null;
 const fps=Number.isFinite(s.fps)?i18n.number(Math.round(s.fps)):i18n.number(0);
 const tier=Object.hasOwn(RENDER_TIER_KEYS,s.qualityTier)?t(RENDER_TIER_KEYS[s.qualityTier]):null;
 return s.idle?t('renderStatusIdle'):t('renderStatusRunning',{fps})+(tier?' · '+tier:'');
}
function renderTelemetryLine(s=rendererStatus){
 if(!s)return '';
 return [s.backend,s.qualityTier,s.configuration,s.requestedAvailable?null:'fallback',s.asset??('authored reference geometry · '+(s.detail??'initializing'))].filter(Boolean).join(' · ');
}
/* LEAD-040 (found at fd5344df, follow-up to PRD-258/S2-39): PRD-258 moved #renderState from the raw
   telemetry record to one catalog sentence, and tools/browser-smoke.mjs was never re-measured against
   it. That instrument read the renderer BACKEND out of a localised human sentence, which no locale can
   satisfy, and it waited on a string the app stopped writing. The renderer lifecycle is therefore
   mirrored onto non-localised data-* hooks on the element the app already owns:
     data-render-state   'initializing' (non-terminal) | 'idle' | 'running' | 'unavailable'
     data-engine         the backend token exactly as the renderer reports it (e.g. 'WebGL2'), '' until known
     data-engine-missing 'true' only when the refusal is the uninstalled STUDIO-REV-000008 dependency
   These are machine state, not copy: nothing is composed into the visible sentence (tests/next-studio
   .test.mjs still forbids s.backend/s.configuration inside renderStatusLine) and index.html is
   untouched, so the hooks are written at runtime by the app that owns the element. */
function paintRenderHooks(state,engine,engineMissing){const el=$('renderState');el.dataset.renderState=state;el.dataset.engine=engine??'';if(engineMissing===undefined)delete el.dataset.engineMissing;else el.dataset.engineMissing=engineMissing;}
function paintRenderState(){
 if(graphicsUnavailable){$('renderState').textContent=t('renderUnavailable');$('renderDetails').hidden=true;return;}
 const line=renderStatusLine();if(line===null)return;$('renderState').textContent=line;$('renderTelemetry').textContent=renderTelemetryLine();paintRenderHooks(rendererStatus.idle?'idle':'running',String(rendererStatus.backend??''));$('renderDetails').hidden=false;}
function reportRenderStatus(s){
 if(!s)return;
 rendererStatus=s;
 paintRenderState();
}
function ensureGraphics(){
 if(appClosed||renderer||graphicsStartup||!visiblePage('vehicle')||$('vehicleViewport').hidden)return;
 graphicsUnavailable=false;rendererStatus=null;$('renderState').textContent=t('renderInitializing');paintRenderHooks('initializing','');$('renderDetails').hidden=true;performance.mark('studio-renderer-load-start');
 // Schedule after shell readiness; loading is local, never a remote CDN request.
 graphicsStartup=guard(async()=>{
  try{
   await loadBabylon();if(appClosed)return;
   const {makeRenderer}=await import('../lab/renderer.mjs');if(appClosed)return;
   const candidate=await makeRenderer($('vehicleCanvas'),pick,s=>{reportRenderStatus(s);$('aoStatus').textContent=s.ambientOcclusion??'off';$('environmentStatus').textContent=s.environmentMode??'none';if(renderer&&s.detail!==renderedDetail){renderedDetail=s.detail;refreshGeometryGroups();}},{authoredGeometry:true,onEngineeringPick:id=>guard(()=>twin.pickGeometry(id)),onScenePick:id=>guard(()=>sceneEditor.pickFromViewport(id)),onSceneTransform:(id,transform)=>guard(()=>sceneEditor.commitTransform(id,transform))});if(appClosed){candidate.dispose();return;}renderer=candidate;renderer.sync(project.snapshot(),selected);renderer.setView($('vehicleView').value);renderTwinOverlay(project.snapshot());renderer.quality($('quality').value);renderer.motion(observation.model.vehicle);if(pendingAssembly)renderer.setEngineeringAssembly(pendingAssembly);graphicsControls();applyDisplay();performance.mark('studio-renderer-ready');
  }catch(e){if(appClosed)return;graphicsFailed=true;pendingAssembly=null;performance.mark('studio-renderer-unavailable');graphicsDegraded(e);$('asset').disabled=true;$('assetClear').disabled=true;graphicsControls();throw e;}
 });
}
resumeCurrentLayout();
// W3-UX engineering cockpit: menu bar, console, terminal, problem/test explorers,
// notification center and the 20 workspace perspectives over the same shared data.
cockpitBridge=mountCockpit({t,i18n,hooks:{
 pages,
 navigate:id=>navigate(id),
 undo:()=>{const b=$('undo');if(!b||b.disabled)throw Error(t('nothingUndo'));b.click();},
 redo:()=>{const b=$('redo');if(!b||b.disabled)throw Error(t('nothingRedo'));b.click();},
 getSnapshot:()=>project.snapshot(),
 applyPerspective:id=>restoreLayout(w3uxPerspectiveLayout(id)),
 setTheme:value=>{$('theme').value=value;$('theme').dispatchEvent(new Event('change'));},
 setLanguage:code=>{i18n.setPreference(code);refreshLanguage();},
 status:()=>({project:project.snapshot().name,page,simulation:engine.status}),
 tabState:()=>({closable:!$('tabClose').disabled,canMoveLeft:!$('tabEarlier').disabled,canMoveRight:!$('tabLater').disabled}),
 closeTab:()=>$('tabClose').click(),
 moveTab:delta=>$(delta<0?'tabEarlier':'tabLater').click(),
 languages:Object.keys(languages),
 loadCorpus:()=>{
  // Build-time unit-test corpus manifest (mission §36); fetched only on demand
  // and memoised for the lifetime of this document. The request deliberately
  // uses the default cache mode: the trusted host serves this path from its
  // static allowlist with `private, no-cache` plus a content-digest ETag
  // (desktop/main.mjs), so a reload revalidates and answers 304 with no body
  // instead of retransferring the whole manifest. Passing `cache:'no-store'`
  // here suppressed that validator path. A missing manifest is an honest
  // failure, never an empty corpus. This is a declared-corpus document, not a
  // run result: it carries acceptance:'NOT RUN'.
  if(corpusDocumentPromise)return corpusDocumentPromise;
  corpusDocumentPromise=fetch('/evidence/test-manifest.json').then(response=>{
   if(!response.ok)throw Error('Corpus manifest unavailable (HTTP '+response.status+'). Run: node tools/de-test-manifest.mjs');
   return response.json();
  }).catch(error=>{corpusDocumentPromise=null;throw error;});
  return corpusDocumentPromise;
 },
}});
// W2-CLOSURE interaction-quality surfaces: property search, multi-selection, asset
// library, topology visualization, timeline scrub, mixed integration, tooltips, units.
w2ux=mountW2UxCompletion($,{
 notify,pick,table,t,
 snapshot:()=>project.snapshot(),
 getEngine:()=>engine,
 input,accept,
 settle:stop,
 resetTrend:()=>{trend=[];},
 bumpGeneration:()=>{generation++;},
 invalidateDisplay:()=>{referenceDisplay.invalidate();referenceDisplayControls();},
 busy:()=>capturing||Boolean(video)||assetBusy||Boolean(scenarioJob),
 onApplyOverlay:ids=>{additionalEcus=ids.filter(id=>id!==selected);renderTwinOverlay(project.snapshot());notify('Twin overlay multi-selection applied: '+ids.join(', '));},
 onUnitsChanged:next=>{w2UnitPrefs=next;renderTradeoff(project.snapshot());},
 seedAssets:[{kind:'reference-geometry',name:'Reference geometry ('+project.snapshot().kind+')',provenance:{source:'built-in reference library',classification:'REFERENCE_GEOMETRY',licenseVerified:false}}],
});
w2UnitPrefs=w2ux.unitPreferences();
// Virtual simulation composition: the deterministic scenario engine, the declarative
// fidelity evaluators and the scenario editor panel, mounted as one surface. Every
// output stays SIMULATED and VIRTUAL-ONLY; the honesty labels come from the engines.
// It lives inside a collapsed <details> on the Verification page, hidden at boot, so WP11-4
// defers the mount and the module fetch instead of carrying it in the eager preload closure.
queueLazyPanel('verification','virtualSimulationMount',async()=>{const {mountVirtualSimulation}=await import('./virtual-simulation.mjs');return mountVirtualSimulation($('virtualSimulationMount'));});
// D-20: one polite live region in the toolbar, hidden until the guard's oldest outstanding
// operation crosses the announcement threshold. Attached here rather than at module scope so
// the shell markup stays the single place that decides where shell-wide status is surfaced.
busyIndicator=createBusyIndicator({doc:document,monitor:busyMonitor,label:t('busyWorking')});
document.querySelector('.toolbar')?.append(busyIndicator.node);
shellReady=true;if(visiblePage('vehicle')&&!$('vehicleViewport').hidden)ensureGraphics();startNativeDock();
let nativeDocumentCandidate=null;
const nativeReview=$('nativeDocumentReview');
nativeReview.addEventListener('close',()=>{nativeDocumentCandidate=null;$('nativeDocumentRows').replaceChildren();$('nativeDocumentSummary').textContent='';$('nativeDocumentError').textContent='';if(!appClosed)$('workbench').focus({preventScroll:true});});
$('nativeDocumentCancel').onclick=()=>nativeReview.close();
$('nativeDocumentAccept').onclick=()=>{const candidate=nativeDocumentCandidate;if(!candidate)return;try{if(candidate.owner!==projectId||candidate.generation!==generation)throw Error('The active configuration changed; close this review and reopen the native document.');const opened=candidate.kind==='project'?switchProject(candidate.project):installWorkspace(candidate.text);if(!opened){$('nativeDocumentError').textContent='Opening was declined. The existing configuration is unchanged.';return;}nativeReview.close();navigate('project');notify('Native portable configuration opened. Review and explicitly save/export changes.');}catch(e){$('nativeDocumentError').textContent=e.message;}};
if(window.zarcNativeDocument&&typeof window.zarcNativeDocument.take==='function')void guard(async()=>{
 const owner=projectId,revision=generation,v=await window.zarcNativeDocument.take();
 if(appClosed||owner!==projectId||revision!==generation)throw Error('Configuration changed during native document handoff; reopen the document.');
 if(!v||Object.keys(v).length!==3||v.version!==1||!['project','workspace'].includes(v.kind)||typeof v.text!=='string'||!v.text.length||new TextEncoder().encode(v.text).length>(v.kind==='project'?MAX_PROJECT_BYTES:MAX_WORKSPACE_BYTES))throw Error('Invalid native portable document');
 let rows,parsed=null;
 if(v.kind==='project'){parsed=parseProject(v.text);rows=[['New project',parsed.name,parsed.kind,parsed.architecture]];}else{const draftWorkspace=createProjectWorkspace();draftWorkspace.restore(v.text);if(!draftWorkspace.active())throw Error('Imported workspace has no active project');rows=draftWorkspace.list().map(p=>[p.index===draftWorkspace.selected()?'Active':'Retained',p.name,p.kind,p.architecture]);}
 nativeDocumentCandidate={kind:v.kind,project:parsed,text:v.text,owner,generation:revision};
 $('nativeDocumentSummary').textContent=v.kind==='project'?'Open a separate configuration in the current window; existing projects are retained.':'Replace the window’s open configurations with '+rows.length+' reviewed project(s).';
 table($('nativeDocumentRows'),['Import state',t('projectName'),t('vehicle'),t('architecture')],rows);$('nativeDocumentRows').querySelector('table')?.setAttribute('lang','en');
 nativeReview.showModal();$('nativeDocumentCancel').focus();
});


// Local guided demonstrations use the same validated project transactions as the workbench.
function demoWorkspaceState(){
 const p=project.snapshot();
 return {projectId,project:p,selected,status:engine.status,clockMs:observation.clock.elapsedMs};
}
function demoOpenWorkspace(pageId,controlId){
 if(!pages.includes(pageId))throw Error('Workspace unavailable');
 navigate(pageId);
 const target=controlId?$(controlId):null;
 if(target){for(let n=target.parentElement;n;n=n.parentElement)if(n.tagName==='DETAILS')n.open=true;
  target.scrollIntoView({block:'center'});if(!target.disabled)target.focus({preventScroll:true});}
}
function demoCreateGenesis(){
 if(!switchProject(createGenesisProject({name:'Genesis demonstration'})))throw Error('Project creation cancelled');
 navigate('vehicle');return demoWorkspaceState();
}
function demoSelectTarget(id){if(!project.snapshot().ecus.some(e=>e.id===id))throw Error('Unknown virtual ECU');pick(id);navigate('architecture');}
function demoApplyReplacement(kind){
 const plan=planDemoReplacement(project.snapshot(),kind);
 mutate(()=>project.load(plan.candidate));return plan.summary;
}
function demoRestoreConfiguration(id,configuration){
 if(id!==projectId)throw Error('The active project changed. Select the original demonstration project.');
 mutate(()=>project.load(configuration));
}
function demoStopReference(){stop();}

{
const root=document.getElementById('demoCenterOpen');
const dialog=document.createElement('dialog');dialog.className='demo-center';dialog.setAttribute('aria-labelledby','demoCenterTitle');
document.body.append(dialog);
let chosen='05',session=null,paused=false,error='',focusBefore=null;
const el=(tag,cls='',value='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=String(value);return n;};
const btn=(label,fn)=>{const b=el('button','',label);b.type='button';b.onclick=()=>{try{error='';fn();}catch(e){error=e.message;render();}};return b;};
const definition=()=>DEMOS.find(d=>d.id===chosen);
const routes=()=>chosen==='05'?FLAGSHIP:definition().routes;
const index=()=>session?.step??0;
const active=()=>session?.id===chosen;
function current(){
 const s=demoWorkspaceState();
 if(!active()||s.projectId!==session.projectId)throw Error('Select the demonstration project before continuing.');
 return s;
}
function start(){
 if(chosen==='05'){
  if(!confirm('Create a separate Genesis demonstration project in this workspace? Existing projects are retained.'))return;
  const s=demoCreateGenesis();
  session={id:chosen,projectId:s.projectId,original:s.project,step:0,records:[],before:runDemoReference(s.project)};
 }else{
  const s=demoWorkspaceState();session={id:chosen,projectId:s.projectId,step:0,records:[]};
 }
 paused=false;demoOpenWorkspace(routes()[0].page,routes()[0].control);render();
}
function execute(){
 const s=current(),i=index();let outcome;
 if(chosen==='05'){
  const target=demoTarget(s.project);
  switch(i){
   case 2: demoSelectTarget(target);outcome={selected:target};break;
   case 3: outcome=demoReplacementEvidence(s.project,'alternate');break;
   case 6: outcome={candidates:['insufficient','alternate'].map(kind=>({kind,evidence:demoReplacementEvidence(s.project,kind)})),scope:'Synthetic contract declarations'};break;
   case 10: case 11: outcome=planDemoReplacement(s.project,'alternate').evidence;break;
   case 7: case 8:
    try {planDemoReplacement(s.project,'insufficient');throw Error('Unexpectedly accepted the insufficient candidate');}
    catch(e){if(!/CPU budget exceeded/.test(e.message))throw e;outcome={refused:true,reason:e.message};}break;
   case 9: outcome=planDemoReplacement(s.project,'alternate').summary;break;
   case 12:
    if(!confirm('Apply the validated virtual controller replacement to this demonstration project?'))return;
    outcome=demoApplyReplacement('alternate');break;
   case 13: session.after=runDemoReference(s.project);outcome=session.after;break;
   case 15: outcome=compareDemoRuns(session.before,session.after);break;
   case 16: outcome=genesisTraceReferences();break;
   case 17: outcome={declared:s.project.ecus.map(({id,cpu,cost})=>({id,cpu,cost})),scope:'Illustrative declared resources'};break;
   case 18: outcome={exportRequested:true,classification:'Synthetic demonstration candidate'};break;
   case 19:
    if(!confirm('Restore the original demonstration configuration? This replaces subsequent edits in this project.'))return;
    demoRestoreConfiguration(session.projectId,session.original);outcome={restored:true};break;
   default: outcome={inspection:routes()[i].task,project:s.project.name,selected:s.selected,status:s.status};
  }
 }else outcome={inspection:routes()[i].task,project:s.project.name,status:s.status,scope:'Operator inspection'};
 session.records=session.records.filter(r=>r.step!==i);
 const route=routes()[i];
 const recordType=chosen!=='05'?'OPERATOR_INSPECTION':i===16?'REFERENCE_POINTER_REVIEW':i===18?'REPORT_EXPORT_REQUEST':
  [2,3,6,7,8,9,10,11,12,13,15,17,19].includes(i)?'SYNTHETIC_REFERENCE_ACTION':'OPERATOR_INSPECTION';
 session.records.push({step:i,task:route.task,page:route.page,control:route.control,recordType,
  workspaceProvenance:declaredClass(route.page),outcome});
 if(chosen==='05'&&i===18)exportReport();
 render();
}
function exportReport(){
 if(!active())throw Error('Start a demonstration first.');
 const flagship=chosen==='05';
 const recorded=session.records.slice().sort((a,b)=>a.step-b.step);
 const report={schema:'zarc.studio.demonstration/1',classification:flagship?'Synthetic demonstration candidate':'Operator inspection candidate',
  demo:definition().id,title:definition().title,scope:definition().scope,projectId:session.projectId,
  before:session.before??null,after:session.after??null,records:recorded,acceptance:'NOT RUN',
  stepsRecorded:recorded.length,totalSteps:routes().length,
  traceReferences:flagship?recorded.find(r=>r.recordType==='REFERENCE_POINTER_REVIEW')?.outcome??null:null,
  limitations:['No physical ECU operation','No normative OAIF conformance or qualification asserted',
   'Workspace provenance is a declaration, not proof of the data actually inspected or provider executed',
   'Operator inspections do not execute or qualify underlying tools; reference pointers are not acceptance evidence']};
 const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
 const a=el('a');a.href=url;a.download='zarc-demo-'+chosen+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function openRoute(){
 const r=routes()[index()];demoOpenWorkspace(r.page,r.control);dialog.close();
}
function contractTable(evidence){
 const table=el('table','dc-contract-table'),caption=el('caption','','Synthetic interface comparison');
 table.append(caption);
 const head=el('thead'),header=el('tr');
 for(const label of ['Signal','Meaning','Type','Unit','Range','Version','Result'])header.append(el('th','',label));
 head.append(header);table.append(head);
 const body=el('tbody');
 for(const required of evidence.required){
  const provided=evidence.provided.find(x=>x.signal===required.signal);
  const findings=evidence.contracts.findings.filter(x=>x.signal===required.signal);
  const row=el('tr');
  const pair=(a,b)=>a===b?String(a):String(a)+' / '+String(b??'—');
  const values=[required.signal,pair(required.meaning,provided?.meaning),pair(required.type,provided?.type),
   pair(required.unit,provided?.unit),pair(required.min+'…'+required.max,provided?provided.min+'…'+provided.max:'—'),
   pair(required.version,provided?.version),findings.length?'Refused':'Compatible'];
  for(const value of values)row.append(el('td','',value));
  body.append(row);
 }
 table.append(body);return table;
}
/* Genesis L7 (issue #875 follow-through): the guide used to print the fixed string
   "synthetic / local scope" on every step of every guide. That is false for the guides that inspect a
   recording (15, 16), a supplied OAIF artifact (03, 22) or a native provider (04, 08, 11, 21) — the exact
   recorded-vs-synthetic blur #875 exists to prevent. The class is now read from the markup the release
   ledger already pins: each `data-page` section carries its own `data-provenance`, which
   renderProvenanceChips() renders as a chip when the workspace is shown. Reading it here means the guide
   can never disagree with the workspace it just opened, and no new provenance declaration is authored.
   "NOT DECLARED" is a real answer, surfaced rather than papered over. */
const declaredClass=(pageId)=>{
 try{
  const section=typeof document.querySelector==='function'?document.querySelector('[data-page="'+pageId+'"]'):null;
  const cls=String(section?.getAttribute?.('data-provenance')??'').trim();
  return cls||'NOT DECLARED';
 }catch{return 'NOT DECLARED'}};
/* One line per guide: which workspaces the journey traverses and how many. Derived from the route
   table itself, so the summary cannot drift from the steps that follow. */
const guideRoutePages=(rs)=>{const seen=[];for(const r of rs)if(!seen.includes(r.page))seen.push(r.page);return seen};
function render(){
 dialog.replaceChildren();
 const head=el('header','dc-head');head.append(el('strong','','ZARC STUDIO / DEMONSTRATION CENTER'),btn('Close',()=>dialog.close()));
 const layout=el('div','dc-layout'),side=el('aside','dc-side'),main=el('section','dc-main');
 side.append(el('h2','','Demonstrations'));
 const search=el('input');search.type='search';search.placeholder='Filter demonstrations';search.setAttribute('aria-label','Filter demonstrations');
 const list=el('div','dc-list');
 const flagshipGuide=x=>x.id==='05';
 const fill=()=>{list.replaceChildren();for(const d of DEMOS.filter(d=>(d.id+' '+d.title+' '+d.customers).toLowerCase().includes(search.value.toLowerCase()))){
  const b=btn(d.id+'  '+d.title,()=>{chosen=d.id;paused=false;render();});b.setAttribute('aria-current',String(chosen===d.id));
  /* Genesis L7: the coherent first-run journey was indistinguishable from the other 24 entries and is
     only reachable by knowing that id '05' is the one wired to FLAGSHIP. Name it in the picker, in the
     same shipped-English style the rest of this dialog uses, and describe the traversal it performs. */
  if(flagshipGuide(d)){b.lang='en';b.textContent=d.id+'  Genesis journey — '+d.title;b.title='Guided Genesis first-run journey: '+FLAGSHIP.length+' steps across '+guideRoutePages(FLAGSHIP).join(', ')+' workspaces';}
  list.append(b);
 }};
 search.oninput=fill;fill();side.append(search,list);
 const d=definition();const title=el('h1','',d.title);title.setAttribute('id','demoCenterTitle');
 const journey=chosen==='05'?FLAGSHIP:d.routes;
 main.append(el('p','dc-kicker','DEMO '+d.id+' / '+DEMOS.length),title,el('p','',d.value),
  /* The route table is the only honest description of what a guide does: which workspaces it opens and
     how many steps it takes. Counting it at render time means this line cannot claim a traversal the
     catalog does not perform, and a guide with no declared route says so instead of implying one. */
  el('p','dc-note',journey.length?'Traverses '+guideRoutePages(journey).length+' workspace'+(guideRoutePages(journey).length===1?'':'s')+' ('+guideRoutePages(journey).join(', ')+') in '+journey.length+' steps, on data this workspace declares as '+guideRoutePages(journey).map(declaredClass).filter((x,i,a)=>a.indexOf(x)===i).join(' / ')+'.':'Inspection scope only: this guide declares no workspace route, so every step records your own review.'),
  el('p','dc-note','Audience · '+d.customers),el('p','dc-note','Initial configuration · '+d.initial),el('p','dc-note','Providers · '+d.providers),el('p','dc-note','Expected outcome · '+d.expected),el('p','dc-note','Scope · '+d.scope));
 if(!active()){
  main.append(el('p','dc-note',chosen==='05'?'Starts a new Genesis project with fictional supplier declarations.':'Uses the active project and existing engineering workspaces.'),
   btn('Start demonstration',start));
 }else{
  const rs=routes(),i=Math.min(index(),rs.length-1),r=rs[i],done=session.records.some(x=>x.step===i);
  const progress=el('progress');progress.max=rs.length;progress.value=session.records.length;
  main.append(el('p','dc-kicker','STEP '+(i+1)+' / '+rs.length),progress,el('h2','',r.task),
   el('p','dc-note','Workspace · '+r.page+' · '+declaredClass(r.page)+' (declared by that workspace) · guide scope: '+d.scope));
  const actions=el('div','dc-actions');
  actions.append(btn('Open workspace',openRoute));
  if(demoWorkspaceState().status==='running')actions.append(btn('Stop reference',()=>{demoStopReference();render();}));
  if(!paused){
   actions.append(btn(done?'Repeat step':chosen==='05'?'Execute step':'Record inspection',execute));
   const next=btn(i===rs.length-1?'Finish':'Next step',()=>{if(i<rs.length-1){session.step++;const nextRoute=routes()[session.step];demoOpenWorkspace(nextRoute.page,nextRoute.control);render();}else{paused=true;render();}});
   next.disabled=!done;actions.append(next);
  }
  actions.append(btn(paused?'Resume guide':'Pause guide',()=>{paused=!paused;render();}),
   btn('Restart guide',()=>{session.step=0;session.records=[];delete session.after;paused=false;render();}),
   btn('Export report',exportReport));
  if(chosen==='05')actions.append(btn('Reset configuration',()=>{
   if(!confirm('Restore the original Genesis configuration and clear guide progress? Subsequent project edits will be replaced.'))return;
   demoRestoreConfiguration(session.projectId,session.original);
   session.step=0;session.records=[];delete session.after;paused=false;render();
  }));
  main.append(actions);
  const record=session.records.find(x=>x.step===i);
  if(record){
   if(record.outcome?.contracts)main.append(contractTable(record.outcome));
   if(record.outcome?.candidates)for(const candidate of record.outcome.candidates){
    const label=el('p','dc-note',candidate.kind);main.append(label,contractTable(candidate.evidence));
   }
   main.append(el('pre','dc-result',JSON.stringify(record.outcome,null,2)));
  }
  main.append(el('p','dc-note',paused?'Guide paused. Project state is retained.':'Opening a workspace exposes its existing controls. Recorded inspections reflect operator review.'));
 }
 if(error){const e=el('p','dc-error',error);e.setAttribute('role','alert');main.append(e);}
 layout.append(side,main);dialog.append(head,layout);
}
root?.addEventListener('click',()=>{focusBefore=document.activeElement;error='';render();dialog.showModal();});
dialog.addEventListener('close',()=>focusBefore?.focus());

}
// End guided demonstration center.

// Mount the separate Android Automotive reference architecture demonstration.
void import('./android-central-demo.mjs');
