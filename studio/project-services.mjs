// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Direct trusted storage/build integration for the new workbench. */
import {createRuntimeClient} from '../ui/runtime-client.mjs';
import {createNativeWorkspaceClient} from '../ui/native-workspace-client.mjs';
import {createWorkspaceProjectBinding,createProjectWorkspace,serializeProject} from '../lab/project.mjs';
import {saveAndStartProjectBuild} from '../core/saved-project-build.mjs';
import {sameSelectionBinding} from '../core/workspace-selection.mjs';
import {distributedTopology} from '../lab/architecture-model.mjs';
import {projectContextIdentity} from '../core/project-context.mjs';
export function mountProjectServices($,{t,snapshot,install,canReplace,markSaved,notify,download,applySelection=()=>{},workspaceSnapshot=null,markWorkspaceSaved=null}){
 const nativeOnly=Boolean(globalThis.zarcNativeWorkspace),client=nativeOnly?createNativeWorkspaceClient(globalThis.zarcNativeWorkspace):createRuntimeClient(),binding=createWorkspaceProjectBinding({read:()=>client.workspace('read'),save:(sha,workspace)=>client.workspace('save',sha,workspace)});
 let busy=false,known=null,build=null,epoch=0,closed=false,buildObservation='NOT_OBSERVED';
 const buildMonitor=$('buildMonitor'),buildLifecycleStatus=$('buildLifecycleStatus');
 const artifactRefresh=$('buildArtifactRefresh'),artifactSelect=$('buildArtifactSelect'),artifactExport=$('buildArtifactExport'),artifactStatus=$('buildArtifactStatus'),artifactReport=$('buildArtifactReport');
 let retainedArtifacts=[],artifactObservedAt=null;
 function clearArtifactInventory(){
  retainedArtifacts=[];artifactObservedAt=null;artifactSelect?.replaceChildren();
  if(artifactReport)artifactReport.textContent='';
  if(artifactStatus)artifactStatus.textContent='No retained artifact inventory observed.';
 }
 function selectedArtifact(){
  if(!artifactSelect||artifactSelect.value==='')return null;
  const index=Number(artifactSelect.value);
  return Number.isSafeInteger(index)&&index>=0?retainedArtifacts[index]??null:null;
 }
 function renderArtifactMetadata(){
  const record=selectedArtifact();
  if(artifactReport)artifactReport.textContent=record?JSON.stringify({scope:'HOST_REPORTED_RETAINED_BUILD_METADATA',observedAt:artifactObservedAt,record},null,2):'';
  if(artifactStatus&&artifactObservedAt)artifactStatus.textContent=retainedArtifacts.length+' retained builds · '+(record?'Selected: '+(record.artifactVerification??'NOT_AVAILABLE')+' · '+(record.artifactCount??0)+' artifact references reported.':'No build selected.')+' Acceptance NOT RUN.';
 }

 let boundText=null,lastApplied=0,lastSelectionKey=null,selectionPending=false,pendingSelection=null,selectionEpoch=0;
 const shareControl=$('shareSelection'),selectionStatus=$('selectionStatus');
 const autosaveControl=$('nativeAutosave'),autosaveStatus=$('nativeAutosaveStatus'),autosaveOptions=$('nativeAutosaveOptions');
 const saveAll=$('nativeWorkspaceSaveAll');
 const storedPanel=$('nativeStoredProjects'),storedList=$('nativeProjectsList'),storedStatus=$('nativeProjectsStatus'),storedRefresh=$('nativeProjectsRefresh'),storedAppend=$('nativeProjectAppend'),backupExport=$('nativeBackupExport'),backupImport=$('nativeBackupImport');
 const buildPreview=$('buildPreviewExport'),buildPreviewSource=$('buildPreviewSource'),buildPreviewSourceLabel=$('buildPreviewSourceLabel'),buildPreviewStatus=$('buildPreviewStatus');
 if(buildPreviewSourceLabel)buildPreviewSourceLabel.hidden=!nativeOnly;
 const sessionRemember=$('nativeSessionRemember'),sessionForget=$('nativeSessionForget'),sessionRestore=$('nativeSessionRestore'),sessionStatus=$('nativeSessionStatus');
 const SESSION_KEY='zarc-studio.native-project-reference.v1',DIGEST=/^[a-f0-9]{64}$/;
 const digestText=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
 function readSessionReference(){
  const raw=localStorage.getItem(SESSION_KEY);if(raw===null)return null;
  if(raw.length>512)throw Error(t('servicesReferenceTooLarge'));
  const v=JSON.parse(raw),keys=['version','workspaceSha256','projectSha256','projectIndex'];
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k))||v.version!==1||typeof v.workspaceSha256!=='string'||!DIGEST.test(v.workspaceSha256)||typeof v.projectSha256!=='string'||!DIGEST.test(v.projectSha256)||!Number.isSafeInteger(v.projectIndex)||v.projectIndex<0||v.projectIndex>=8)throw Error(t('servicesReferenceInvalid'));
  return v;
 }
 function renderSessionReference(){
  if(!nativeOnly||!sessionStatus)return;
  try{
   const v=readSessionReference(),label=v?t('servicesRememberedLabel',{index:v.projectIndex+1,sha:v.workspaceSha256.slice(0,12)}):t('servicesNoReference');
   if(sessionStatus.textContent!==label)sessionStatus.textContent=label;
  }catch(e){sessionStatus.textContent=t('servicesReferenceUnavailable',{error:e.message});}
 }
 if(storedPanel)storedPanel.hidden=!nativeOnly;
 function storedWorkspace(record){
  if(record?.state!=='VALID')throw Error(t('servicesValidWorkspaceRequired'));
  const w=createProjectWorkspace();w.restore(JSON.stringify(record.workspace));return w;
 }
 let renderedInventory=null;
 function renderStoredInventory(){
  if(!nativeOnly||!storedList||!storedStatus)return;
  const key=known?.state==='VALID'?known.sha256:known?.state??'UNKNOWN';
  if(renderedInventory===key)return;renderedInventory=key;storedList.replaceChildren();
  if(known?.state!=='VALID'){storedStatus.textContent=known?t('servicesStoredState',{state:known.state}):t('servicesNoRevision');return;}
  try{
   const w=storedWorkspace(known);
   for(const p of w.list()){
    const item=document.createElement('li');item.textContent=p.name+' · '+p.kind+' · '+p.architecture+(p.index===w.selected()?' · '+t('servicesActiveOnDisk'):'');
    if(p.index!==w.selected()){
     const button=document.createElement('button');button.type='button';button.textContent=t('servicesSelectProject',{name:p.name});button.onclick=run(()=>selectStoredProject(p.index,key));item.append(' ',button);
     const remove=document.createElement('button');remove.type='button';remove.textContent=t('servicesRemoveProject',{name:p.name});remove.onclick=run(()=>removeStoredProject(p.index,key));item.append(' ',remove);
    }
    storedList.append(item);
   }
   storedStatus.textContent=t('servicesStoredStatus',{count:w.list().length,revision:known.sha256.slice(0,12)});
  }catch(e){storedStatus.textContent=t('servicesInventoryUnavailable',{error:e.message});}
 }
 let autosaveCandidate=null,autosaveSince=0;
 const AUTOSAVE_DELAY_MS=3000;
 if(autosaveOptions)autosaveOptions.hidden=!nativeOnly;
 function autosaveMessage(value){if(autosaveStatus&&autosaveStatus.textContent!==value)autosaveStatus.textContent=value;}
 function clearAutosaveCandidate(){autosaveCandidate=null;autosaveSince=0;}
 function stopAutosave(reason=t('servicesAutosaveOff')){
  if(autosaveControl)autosaveControl.checked=false;
  clearAutosaveCandidate();autosaveMessage(reason);
 }
 function resetSelection(text=null){boundText=text;selectionEpoch++;pendingSelection=null;lastApplied=0;lastSelectionKey=null;}
 function sharingBinding(){const b=binding.state();return !busy&&!closed&&shareControl?.checked&&b&&boundText===snapshot()?b:null;}
 async function selectionTick(){
  if(selectionPending||document.visibilityState==='hidden')return;
  const b=sharingBinding();if(!b){if(selectionStatus&&shareControl?.checked)selectionStatus.textContent=t('servicesSharingPaused');return;}
  selectionPending=true;const attempt=selectionEpoch,selected=pendingSelection;pendingSelection=null;
  try{
   const result=await client.workspaceSelection(selected?{expectedSha256:b.sha256,index:b.index,entityId:selected}:undefined);
   if(attempt!==selectionEpoch||!sameSelectionBinding(result.selection,sharingBinding()))return;
   const s=result.selection,key=s.sha256+':'+s.index;if(key!==lastSelectionKey){lastSelectionKey=key;lastApplied=0;}
   if(s.sequence<=lastApplied)return;lastApplied=s.sequence;
   if(!selected&&!pendingSelection)applySelection(s.entityId);
   if(selectionStatus)selectionStatus.textContent=t('servicesSharedSelection',{entity:s.entityId});
  }catch{if(selectionStatus&&attempt===selectionEpoch)selectionStatus.textContent=t('servicesSharingUnavailable');}
  finally{selectionPending=false;}
 }
 if(shareControl)shareControl.onchange=()=>{resetSelection(boundText);if(selectionStatus)selectionStatus.textContent=shareControl.checked?t('servicesSharingEnabled'):t('servicesSharingOff');void selectionTick();};
 const timer=shareControl?setInterval(()=>{if(shareControl.checked)void selectionTick();},1500):null;
 const message=s=>{$('storageStatus').textContent=s;};
 /* PRD-276: first-paint guidance for the storage line — replaces the shipped shorthand only while the
    node still holds it, so a live message() from a real operation is never clobbered. */
 {const node=$('storageStatus');if(node&&String(node.textContent??'').trim()==='No native storage bound.')node.textContent=t('helpNativeStorage')+' — '+String($('storageInit').textContent??'').trim()+'.';}
 function renderBuildLifecycle(){
  if(!buildLifecycleStatus)return;
  const bound=binding.state(),context=build?.context;
  let label=nativeOnly?t('servicesLocalGrantOnly'):buildObservation==='UNKNOWN'?t('servicesBuildUnconfirmed'):buildObservation!=='CURRENT'?t('servicesBuildNotObserved')+' — '+t('refreshStatus')+'. ':!build?t('servicesNoBuild')+' — '+t('saveBuild')+'. ':build.state+' · '+build.id+' · '+(context&&bound&&context.workspaceSha256===bound.sha256&&context.projectIndex===bound.index?t('servicesMatchesBound'):t('servicesNotBound'))+' · '+(build.storedProjectBinding??'STORED_CONTEXT_UNAVAILABLE')+' · acceptance NOT RUN.';
  if(buildLifecycleStatus.textContent!==label)buildLifecycleStatus.textContent=label;
 }
 function controls(){const connected=Boolean(client.session);
  if(artifactRefresh)artifactRefresh.disabled=nativeOnly||closed||busy||!connected;
  if(artifactSelect)artifactSelect.disabled=nativeOnly||closed||busy||!connected||!retainedArtifacts.length;
  if(artifactExport)artifactExport.disabled=nativeOnly||closed||busy||!connected||!selectedArtifact();
  if(buildMonitor){buildMonitor.disabled=nativeOnly||closed||!connected;if(buildMonitor.disabled)buildMonitor.checked=false;}
  renderBuildLifecycle();
  if(storedRefresh)storedRefresh.disabled=!nativeOnly||closed||busy||!connected;
  if(saveAll)saveAll.disabled=!nativeOnly||closed||busy||!connected||known?.state!=='VALID'||typeof workspaceSnapshot!=='function';
  if(storedAppend)storedAppend.disabled=!nativeOnly||closed||busy||!connected||known?.state!=='VALID';
  for(const control of [backupExport,backupImport])if(control)control.disabled=!nativeOnly||closed||busy||!connected||known?.state!=='VALID';
  if(buildPreview)buildPreview.disabled=closed||busy||!connected||!binding.state();
  if(buildPreviewSource)buildPreviewSource.disabled=closed||busy;
  renderStoredInventory();renderSessionReference();
  if(sessionRemember)sessionRemember.disabled=!nativeOnly||closed||busy||!connected||!binding.state()||known?.state!=='VALID'||known.sha256!==binding.state()?.sha256;
  if(sessionForget)sessionForget.disabled=!nativeOnly||closed||busy;
  if(sessionRestore){let retained=false;try{retained=nativeOnly&&Boolean(readSessionReference());}catch{}sessionRestore.disabled=!retained||closed||busy||!connected;}
  if(storedList)for(const button of storedList.querySelectorAll('button'))button.disabled=busy||closed||!connected;
  if(autosaveControl){if(autosaveControl.checked&&!binding.state())stopAutosave(t('servicesAutosaveStoppedLoad'));autosaveControl.disabled=!nativeOnly||closed||(!autosaveControl.checked&&(busy||!binding.state()));}
if(shareControl)shareControl.disabled=busy||!binding.state();$('storageLoad').disabled=busy;$('storageToken').disabled=busy||nativeOnly;$('storageInit').disabled=busy||!connected||known?.state!=='MISSING';$('storageSave').disabled=busy||!binding.state();$('storageRestore').disabled=busy||!connected||!known||known.state==='MISSING';$('buildStart').disabled=nativeOnly||busy||!binding.state()||buildObservation==='UNKNOWN'||Boolean(build&&['PREPARING','RUNNING'].includes(build.state));$('buildRefresh').disabled=nativeOnly||busy||!connected;$('buildHistory').disabled=nativeOnly||busy||!connected;$('buildCancel').disabled=nativeOnly||busy||buildObservation!=='CURRENT'||!build||!['PREPARING','RUNNING'].includes(build.state);}
 const run=(fn,{preserveAutosaveCandidate=false}={})=>async()=>{if(busy||closed)return;busy=true;if(!preserveAutosaveCandidate)clearAutosaveCandidate();controls();try{await fn();}catch(e){message(e.message);notify(e.message);}finally{busy=false;controls();}};
 // All explicit disk workspace changes use the inspected revision, the existing
 // storage authority, and a validated complete workspace candidate.
 async function persistWorkspaceCandidate(workspace,expected,before,{installActive=false,bindActive=true,localWorkspace=null}={}){
  if(!nativeOnly||closed||known?.state!=='VALID'||known.sha256!==expected||snapshot()!==before||!canReplace()||(localWorkspace!==null&&workspaceSnapshot?.()!==localWorkspace))throw Error(t('servicesRefreshBeforeWrite'));
  const text=workspace.exportText(),attempt=epoch;let saved=false;
  stopAutosave();binding.invalidate();resetSelection();known=null;build=null;buildObservation='NOT_OBSERVED';
  try{
   const result=await client.workspace('save',expected,JSON.parse(text));
   if(storedWorkspace(result).exportText()!==text)throw Error(t('servicesStoredDiffers'));
   saved=true;
   if(closed||epoch!==attempt)throw Error(t('servicesSessionChangedDuring'));
   const observed=await client.workspace('read');
   if(observed.sha256!==result.sha256||storedWorkspace(observed).exportText()!==text)throw Error(t('servicesStoredChangedAfterSave'));
   if(closed||epoch!==attempt)throw Error(t('servicesSessionChangedAfterSave'));
   known=observed;
   if(bindActive){
    if(snapshot()!==before||!canReplace()||(localWorkspace!==null&&workspaceSnapshot?.()!==localWorkspace))throw Error(t('servicesEditorChangedAfterSave'));
    const next=await binding.load(),state=binding.state();
    if(closed||epoch!==attempt||!state||state.sha256!==observed.sha256||state.index!==workspace.selected()||serializeProject(next)!==serializeProject(workspace.active())||snapshot()!==before||!canReplace()||(localWorkspace!==null&&workspaceSnapshot?.()!==localWorkspace))throw Error(t('servicesSelectionChanged'));
    if(installActive)install(next);
    const retained=serializeProject(next);
    if(snapshot()!==retained)throw Error(t('servicesEditorNotBound'));
    markSaved(retained);resetSelection(retained);
   }
   return observed;
  }catch(error){
   binding.invalidate();resetSelection();known=null;
   throw Error((saved?t('servicesDiskSavedPrefix'):t('servicesUnconfirmedPrefix'))+error.message+t('servicesReloadSuffix'));
  }
 }
 if(saveAll)saveAll.onclick=run(async()=>{
  if(!nativeOnly||!workspaceSnapshot||known?.state!=='VALID')throw Error(t('servicesInspectWorkspaceFirst'));
  const expected=known.sha256,before=snapshot(),submitted=workspaceSnapshot(),disk=storedWorkspace(known),candidate=createProjectWorkspace();
  candidate.restore(submitted);
  if(!candidate.active()||serializeProject(candidate.active())!==before||!canReplace())throw Error(t('servicesNotReadyPersist'));
  if(candidate.exportText()===disk.exportText()){
   message(t('servicesAlreadyMatch'));return;
  }
  const names=w=>w.list().map(p=>(p.index===w.selected()?'Active: ':'')+p.name).join('\n');
  if(!confirm(t('servicesReplaceConfirm',{revision:expected.slice(0,12),disk:names(disk),proposed:names(candidate)})))return;
  const saved=await persistWorkspaceCandidate(candidate,expected,before,{localWorkspace:submitted});
  if(workspaceSnapshot()!==submitted)throw Error(t('servicesDiskSavedLocalChanged'));
  markWorkspaceSaved?.(submitted);message(t('servicesAllSaved',{revision:saved.sha256.slice(0,12)}));
 });
 async function removeStoredProject(index,expected){
  if(known?.sha256!==expected)throw Error(t('servicesListChanged'));
  const w=storedWorkspace(known),before=snapshot(),active=w.selected(),projects=w.list();
  if(!Number.isSafeInteger(index)||index<0||index>=projects.length||index===active||projects.length<=1)throw Error(t('servicesSelectNonActive'));
  const name=projects[index].name,activeText=serializeProject(w.active());
  w.select(index);w.close();w.select(active-(index<active?1:0));
  if(serializeProject(w.active())!==activeText)throw Error(t('servicesActiveWouldChange'));
  if(!canReplace()||!confirm(t('servicesRemoveConfirm',{name})))return;
  const saved=await persistWorkspaceCandidate(w,expected,before,{bindActive:false});
  message(t('servicesRemoved',{revision:saved.sha256.slice(0,12)}));
 }
 async function selectStoredProject(index,expected){
  if(known?.sha256!==expected)throw Error(t('servicesListChanged'));
  const w=storedWorkspace(known),before=snapshot();if(index===w.selected())return;
  const next=w.select(index);
  if(!canReplace()||!confirm(t('servicesSelectConfirm',{name:next.name})))return;
  const saved=await persistWorkspaceCandidate(w,expected,before,{installActive:true});
  message(t('servicesSelectedStored',{revision:saved.sha256.slice(0,12)}));
 }
 if(buildPreview)buildPreview.onclick=run(async()=>{
  const current=binding.state(),attempt=epoch,before=snapshot();
  if(!current||boundText!==before)throw Error(t('servicesLoadSaveFirst'));
  const observed=await client.workspace('read'),w=storedWorkspace(observed);
  if(observed.sha256!==current.sha256||w.selected()!==current.index||!w.active()||serializeProject(w.active())!==before)throw Error(t('servicesSavedChangedReload'));
  const projectSha256=await digestText(before);
  let sourceRevision,sourceAuthority;
  if(nativeOnly){sourceRevision=buildPreviewSource?.value.trim();sourceAuthority='OPERATOR_DECLARED_NOT_VERIFIED';}
  else{
   const host=projectContextIdentity(await client.projectContext());
   if(host.workspaceSha256!==current.sha256||host.projectIndex!==current.index||host.projectSha256!==projectSha256)throw Error(t('servicesHostContextDiffers'));
   sourceRevision=host.sourceRevision;sourceAuthority='OBSERVED_AUTHORIZED_HOST_CONTEXT';
  }
  const topology=distributedTopology(w.active(),sourceRevision),topologyText=JSON.stringify(topology,null,2),topologySha256=await digestText(topologyText);
  const latest=await client.workspace('read');
  if(closed||epoch!==attempt||snapshot()!==before||binding.state()?.sha256!==current.sha256||latest.sha256!==current.sha256||storedWorkspace(latest).exportText()!==w.exportText())throw Error(t('servicesSessionChangedBeforeExport'));
  if(nativeOnly&&buildPreviewSource?.value.trim()!==sourceRevision)throw Error(t('servicesDeclaredRevisionChanged'));
  const report={schema:'zarc.studio.saved-build-input/1',workspaceSha256:current.sha256,projectIndex:current.index,projectSha256,sourceRevision,sourceAuthority,topologySha256,topologyText,scope:'DECLARED_CONFIGURATION_ONLY',build:'NOT RUN',acceptance:'NOT RUN'};
  download('zarc-saved-build-input-'+projectSha256.slice(0,12)+'.json',JSON.stringify(report,null,2),'application/json');
  if(buildPreviewStatus)buildPreviewStatus.textContent=t('servicesExportedBuildInput',{revision:topologySha256.slice(0,12)});
 },{preserveAutosaveCandidate:true});
 if(sessionRemember)sessionRemember.onclick=run(async()=>{
  const current=binding.state(),attempt=epoch,before=snapshot();
  if(!nativeOnly||!current||boundText!==before||known?.sha256!==current.sha256)throw Error(t('servicesRememberFirst'));
  const observed=await client.workspace('read'),w=storedWorkspace(observed);
  if(observed.sha256!==current.sha256||w.selected()!==current.index||serializeProject(w.active())!==before)throw Error(t('servicesStoredChangedRemember'));
  const projectSha256=await digestText(before);
  if(closed||epoch!==attempt||snapshot()!==before||binding.state()?.sha256!==current.sha256)throw Error(t('servicesProjectSessionChanged'));
  if(!confirm(t('servicesRememberConfirm')))return;
  localStorage.setItem(SESSION_KEY,JSON.stringify({version:1,workspaceSha256:current.sha256,projectSha256,projectIndex:current.index}));
  message(t('servicesRemembered'));
 },{preserveAutosaveCandidate:true});
 if(sessionRestore)sessionRestore.onclick=run(async()=>{
  const reference=readSessionReference(),attempt=epoch,before=snapshot();
  if(!nativeOnly||!reference||!canReplace())throw Error(t('servicesReferenceRequired'));
  const observed=await client.workspace('read'),w=storedWorkspace(observed);
  if(observed.sha256!==reference.workspaceSha256||w.selected()!==reference.projectIndex||!w.active())throw Error(t('servicesRememberedStale'));
  const savedText=serializeProject(w.active());
  if(await digestText(savedText)!==reference.projectSha256)throw Error(t('servicesRememberedDigestDiffers'));
  const fresh=()=>!closed&&epoch===attempt&&snapshot()===before&&canReplace()&&JSON.stringify(readSessionReference())===JSON.stringify(reference);
  if(!fresh())throw Error(t('servicesSessionChangedInspect'));
  if(!confirm(t('servicesRestoreConfirm',{name:w.active().name})))return;
  if(!fresh())throw Error(t('servicesSessionChangedRestore'));
  stopAutosave();binding.invalidate();resetSelection();known=null;build=null;buildObservation='NOT_OBSERVED';
  try{
   const next=await binding.load(),state=binding.state();
   if(!fresh()||!state||state.sha256!==reference.workspaceSha256||state.index!==reference.projectIndex||serializeProject(next)!==savedText)throw Error(t('servicesRestoreChanged'));
   install(next);
   if(snapshot()!==savedText)throw Error(t('servicesRestoredDiffers'));
   known=observed;markSaved(savedText);resetSelection(savedText);
   message(t('servicesRestored',{revision:state.sha256.slice(0,12)}));
  }catch(e){binding.invalidate();resetSelection();known=null;throw e;}
 },{preserveAutosaveCandidate:true});
 if(sessionForget)sessionForget.onclick=run(async()=>{
  if(nativeOnly&&confirm(t('servicesForgetConfirm')))localStorage.removeItem(SESSION_KEY);
 },{preserveAutosaveCandidate:true});
 if(backupExport)backupExport.onclick=run(async()=>{
  const record=known,w=storedWorkspace(record);
  download('zarc-stored-workspace-'+record.sha256.slice(0,12)+'.json',w.exportText(),'application/json');
  message(t('servicesExportedWorkspace',{revision:record.sha256.slice(0,12)}));
 },{preserveAutosaveCandidate:true});
 if(backupImport)backupImport.onchange=event=>{
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  void run(async()=>{
   const expected=known?.sha256,current=storedWorkspace(known),before=snapshot(),attempt=epoch;
   if(!Number.isSafeInteger(file.size)||file.size<1||file.size>8000000)throw Error(t('servicesBackupTooLarge'));
   const bytes=await file.arrayBuffer();
   if(bytes.byteLength!==file.size||bytes.byteLength>8000000)throw Error(t('servicesBackupSizeChanged'));
   const candidate=createProjectWorkspace();candidate.restore(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
   if(!candidate.active())throw Error(t('servicesBackupNoActive'));
   if(closed||epoch!==attempt||known?.sha256!==expected||snapshot()!==before||!canReplace())throw Error(t('servicesBackupSessionChanged'));
   if(candidate.exportText()===current.exportText()){message(t('servicesBackupMatches'));return;}
   const summary=w=>w.list().map(p=>(p.index===w.selected()?'Active: ':'')+p.name+' ('+p.kind+', '+p.architecture+')').join('\n');
   if(!confirm(t('servicesBackupReplaceConfirm',{revision:expected.slice(0,12),current:summary(current),backup:summary(candidate)})))return;
   const restored=await persistWorkspaceCandidate(candidate,expected,before,{bindActive:false});
   message(t('servicesBackupRestored',{revision:restored.sha256.slice(0,12)}));
  })();
 };
 if(storedAppend)storedAppend.onclick=run(async()=>{
  const expected=known?.sha256,w=storedWorkspace(known),before=snapshot();
  const next=w.add(before);
  if(!canReplace()||!confirm(t('servicesAddConfirm',{name:next.name})))return;
  const saved=await persistWorkspaceCandidate(w,expected,before);
  message(t('servicesAdded',{revision:saved.sha256.slice(0,12)}));
 });
 if(storedRefresh)storedRefresh.onclick=run(async()=>{
  const attempt=epoch,observed=await client.workspace('read');if(closed||attempt!==epoch)return;
  known=observed;const current=binding.state();
  if(current&&(observed.state!=='VALID'||observed.sha256!==current.sha256)){
   binding.invalidate();resetSelection();stopAutosave(t('servicesAutosaveStoppedRevisionChanged'));
   message(t('servicesStoredRevisionChanged'));
  }
 },{preserveAutosaveCandidate:true});
 if(autosaveControl)autosaveControl.onchange=()=>{
  if(!autosaveControl.checked){stopAutosave(busy?t('servicesAutosaveOffBusy'):t('servicesAutosaveOff'));return;}
  if(!nativeOnly||closed||busy||!binding.state()||boundText===null||snapshot()!==boundText){stopAutosave(t('servicesLoadBeforeAutosave'));return;}
  clearAutosaveCandidate();autosaveMessage(t('servicesAutosaveEnabled'));
 };
 async function autosaveTick(){
  if(!nativeOnly||closed||!autosaveControl?.checked||document.visibilityState==='hidden'||!canReplace()){clearAutosaveCandidate();return;}
  if(busy)return;
  if(!binding.state()||boundText===null){stopAutosave(t('servicesAutosaveStoppedReload'));return;}
  const submitted=snapshot();
  if(submitted===boundText){clearAutosaveCandidate();return;}
  if(autosaveCandidate!==submitted){autosaveCandidate=submitted;autosaveSince=performance.now();autosaveMessage(t('servicesAutosavePending'));return;}
  if(performance.now()-autosaveSince<AUTOSAVE_DELAY_MS)return;
  const attempt=epoch;busy=true;clearAutosaveCandidate();controls();autosaveMessage(t('servicesAutosaveSaving'));
  try{
   await binding.save(JSON.parse(submitted));
   const observed=await client.workspace('read');
   if(closed||attempt!==epoch)return;
   if(observed.state!=='VALID'||observed.sha256!==binding.state()?.sha256)throw Error(t('servicesStoredWorkspaceChanged'));
   known=observed;markSaved(submitted);resetSelection(submitted);
   if(autosaveControl.checked)autosaveMessage(snapshot()===submitted?t('servicesAutosaved'):t('servicesSavedPrevious'));
   message(t('servicesAutosavedRevision',{revision:observed.sha256.slice(0,12)}));
  }catch(e){
   if(!closed&&attempt===epoch){binding.invalidate();known=null;resetSelection();stopAutosave(t('servicesAutosaveStoppedError',{error:e.message}));notify(t('servicesAutosaveStoppedNotify'));}
  }finally{busy=false;controls();}
 }
 const autosaveTimer=nativeOnly&&autosaveControl?setInterval(()=>{void autosaveTick();},1000):null;
 async function loadBound(before){const next=await binding.load();if(!canReplace()||snapshot()!==before||!confirm(t('servicesReplaceEditorConfirm',{name:next.name}))){binding.invalidate();throw Error(t('servicesStoredChecked'));}try{install(next);resetSelection(snapshot());}catch(e){binding.invalidate();throw e;}message(t('servicesLoaded',{revision:binding.state().sha256.slice(0,12)}));}
 $('storageLoad').onclick=run(async()=>{clearArtifactInventory();stopAutosave();binding.invalidate();resetSelection();known=null;build=null;buildObservation='NOT_OBSERVED';const before=snapshot(),token=$('storageToken').value;$('storageToken').value='';if(token&&!nativeOnly)await client.connect(token);else if(!client.session)throw Error(t('tokenRequired'));known=await client.workspace('read');if(known.state==='VALID')await loadBound(before);else message(t('servicesDiskState',{state:known.state}));});
 $('storageInit').onclick=run(async()=>{stopAutosave();if(known?.state!=='MISSING'||!confirm(t('servicesInitConfirm')))return;const submitted=snapshot(),attempt=epoch,w=createProjectWorkspace();w.add(submitted);const result=await client.workspace('save',null,JSON.parse(w.exportText()));if(attempt!==epoch||result.state!=='VALID')throw Error(t('servicesInitStale'));known=result;await binding.load();if(snapshot()!==submitted){binding.invalidate();throw Error(t('servicesInitEditorChanged'));}markSaved(submitted);resetSelection(submitted);message(t('servicesInitialSaved',{durability:result.durability}));});
 $('storageSave').onclick=run(async()=>{const submitted=snapshot();if(!binding.state()||!confirm(t('confirmSaveStored')))return;await binding.save(JSON.parse(submitted));known=await client.workspace('read');if(known.sha256!==binding.state()?.sha256){binding.invalidate();throw Error(t('servicesSaveReload'));}markSaved(submitted);resetSelection(submitted);message(t('servicesStoredSaved',{revision:known.sha256.slice(0,12)}));});
 $('storageRestore').onclick=run(async()=>{if(!known||!confirm(t('servicesRestoreDiskConfirm')))return;stopAutosave();const before=snapshot();binding.invalidate();resetSelection();const expected=known.sha256;known=null;known=await client.workspace('restore',expected);if(known.state==='VALID')await loadBound(before);else message(t('servicesRestoredDisk',{state:known.state}));});
 const show=v=>{build=v;buildObservation='CURRENT';$('buildReport').textContent=v?JSON.stringify(v,null,2):t('servicesNoBuildRetained');renderBuildLifecycle();};
 async function observeBuild(){
  try{show(await client.projectBuild('status'));}
  catch(e){buildObservation='UNKNOWN';renderBuildLifecycle();throw e;}
 }
 $('buildStart').onclick=run(async()=>{
  if(nativeOnly||buildObservation==='UNKNOWN'||!binding.state()||!confirm(t('servicesBuildConfirm')))return;
  const submitted=snapshot();
  try{
   const job=await saveAndStartProjectBuild({submitted,binding:()=>binding.state(),snapshot,save:p=>binding.save(p),context:()=>client.projectContext(),status:()=>client.projectBuild('status'),start:expected=>client.projectBuild('start',expected),digest:digestText});
   show(job);markSaved(submitted);resetSelection(submitted);known=await client.workspace('read');
   message(t('servicesBuildRequested'));
  }catch(e){buildObservation='UNKNOWN';renderBuildLifecycle();throw e;}
 });
 $('buildRefresh').onclick=run(observeBuild,{preserveAutosaveCandidate:true});
 $('buildCancel').onclick=run(async()=>{
  if(nativeOnly||buildObservation!=='CURRENT'||!build||!['PREPARING','RUNNING'].includes(build.state)||!confirm(t('confirmCancelBuild')))return;
  const requested=build.id;
  try{const current=await client.projectBuild('status');show(current);if(!current||current.id!==requested||!['PREPARING','RUNNING'].includes(current.state))throw Error(t('servicesBuildChanged'));show(await client.projectBuild('cancel',{id:requested}));}
  catch(e){buildObservation='UNKNOWN';renderBuildLifecycle();throw e;}
 });
 async function loadArtifactInventory(){
  clearArtifactInventory();
  const attempt=epoch;
  const records=await client.projectBuildHistory();
  if(closed||epoch!==attempt)throw Error(t('servicesSessionChangedInventory'));
  retainedArtifacts=structuredClone(records);artifactObservedAt=new Date().toISOString();
  artifactSelect?.replaceChildren(...retainedArtifacts.map((r,i)=>new Option(r.retained+' · '+r.state+' · '+(r.artifactVerification??'NOT_AVAILABLE'),String(i))));
  renderArtifactMetadata();
  return records;
 }
 $('buildHistory').onclick=run(async()=>{$('buildReport').textContent=JSON.stringify(await loadArtifactInventory(),null,2);},{preserveAutosaveCandidate:true});
 if(artifactRefresh)artifactRefresh.onclick=run(loadArtifactInventory,{preserveAutosaveCandidate:true});
 if(artifactSelect)artifactSelect.onchange=()=>{renderArtifactMetadata();controls();};
 if(artifactExport)artifactExport.onclick=run(async()=>{
  const record=selectedArtifact();if(!record||!artifactObservedAt)throw Error(t('servicesRefreshSelectBuild'));
  download('zarc-retained-build-metadata.json',JSON.stringify({schema:'zarc.studio.retained-build-metadata/1',scope:'HOST_REPORTED_METADATA_ONLY',observedAt:artifactObservedAt,record,independentArtifactVerification:'NOT RUN',acceptance:'NOT RUN'},null,2),'application/json');
 },{preserveAutosaveCandidate:true});
 const followBuild=run(async()=>{
  try{await observeBuild();}
  catch(e){if(buildMonitor)buildMonitor.checked=false;message(t('servicesMonitoringPaused',{error:e.message}));notify(t('servicesBuildUnavailable'));}
 },{preserveAutosaveCandidate:true});
 if(buildMonitor)buildMonitor.onchange=()=>{if(buildMonitor.checked&&!nativeOnly&&!closed&&client.session)void followBuild();};
 const buildTimer=!nativeOnly&&buildMonitor?setInterval(()=>{if(!closed&&buildMonitor.checked&&document.visibilityState!=='hidden'&&client.session)void followBuild();},2000):null;
 const checkRevision=run(async()=>{const before=binding.state(),attempt=epoch;if(!before)return;let next;try{next=nativeOnly?await client.workspaceRevision():await client.workspace('read');}catch(error){if(attempt===epoch&&nativeOnly){binding.invalidate();known=null;resetSelection();stopAutosave(t('servicesAutosaveStoppedUnavailable'));}throw error;}if(closed||attempt!==epoch||binding.state()?.sha256!==before.sha256)return;if(next.state!=='VALID'||next.sha256!==before.sha256){binding.invalidate();known=null;resetSelection();stopAutosave(t('servicesAutosaveStoppedOtherWindow'));const detail=t('servicesOtherWindow');message(detail);notify(detail);}},{preserveAutosaveCandidate:true});
 const onFocus=()=>{if(binding.state())void checkRevision();};window.addEventListener('focus',onFocus);
 const revisionTimer=nativeOnly?setInterval(()=>{if(document.visibilityState!=='hidden'&&binding.state())void checkRevision();},3000):null;
 if(nativeOnly){message(t('servicesLocalWorkspaceSelected'));$('buildReport').textContent=t('servicesLocalGrantBuild');}
 function dockBinding(){const b=binding.state();return nativeOnly&&!busy&&!closed&&b&&boundText===snapshot()?{sha256:b.sha256,index:b.index}:null;}
 async function adoptDock(offer,stillFresh){if(!nativeOnly||busy||closed||binding.state()||!stillFresh())throw Error(t('servicesFreshDestination'));busy=true;controls();try{const before=snapshot();known=await client.workspace('read');if(known.state!=='VALID'||known.sha256!==offer.sha256)throw Error(t('servicesRevisionChanged'));const next=await binding.load(),b=binding.state();if(!b||b.sha256!==offer.sha256||b.index!==offer.index||snapshot()!==before||!stillFresh()||!canReplace())throw Error(t('servicesDockChanged'));install(next);markSaved(snapshot());resetSelection(snapshot());message(t('servicesDocked',{revision:b.sha256.slice(0,12)}));}catch(e){binding.invalidate();resetSelection();throw e;}finally{busy=false;controls();}}
 controls();return {busy:()=>busy,dockBinding,adoptDock,share(id){if(sharingBinding()){pendingSelection=id;void selectionTick();}},invalidate(){epoch++;clearArtifactInventory();stopAutosave();binding.invalidate();resetSelection();known=null;message(t('servicesProjectReplaced'));controls();},close(){closed=true;epoch++;stopAutosave();if(buildTimer!==null)clearInterval(buildTimer);if(buildMonitor)buildMonitor.checked=false;if(autosaveTimer!==null)clearInterval(autosaveTimer);binding.invalidate();resetSelection();if(timer!==null)clearInterval(timer);if(revisionTimer!==null)clearInterval(revisionTimer);window.removeEventListener('focus',onFocus);client.disconnect();}};
}