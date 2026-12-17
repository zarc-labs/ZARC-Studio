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
  if(raw.length>512)throw Error('Remembered project reference exceeds its size limit.');
  const v=JSON.parse(raw),keys=['version','workspaceSha256','projectSha256','projectIndex'];
  if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k))||v.version!==1||typeof v.workspaceSha256!=='string'||!DIGEST.test(v.workspaceSha256)||typeof v.projectSha256!=='string'||!DIGEST.test(v.projectSha256)||!Number.isSafeInteger(v.projectIndex)||v.projectIndex<0||v.projectIndex>=8)throw Error('Invalid remembered project reference.');
  return v;
 }
 function renderSessionReference(){
  if(!nativeOnly||!sessionStatus)return;
  try{
   const v=readSessionReference(),label=v?'Remembered project '+(v.projectIndex+1)+' · workspace '+v.workspaceSha256.slice(0,12)+'. Exact revision only.':'No remembered project reference.';
   if(sessionStatus.textContent!==label)sessionStatus.textContent=label;
  }catch(e){sessionStatus.textContent='Remembered reference unavailable: '+e.message;}
 }
 if(storedPanel)storedPanel.hidden=!nativeOnly;
 function storedWorkspace(record){
  if(record?.state!=='VALID')throw Error('Valid stored workspace required.');
  const w=createProjectWorkspace();w.restore(JSON.stringify(record.workspace));return w;
 }
 let renderedInventory=null;
 function renderStoredInventory(){
  if(!nativeOnly||!storedList||!storedStatus)return;
  const key=known?.state==='VALID'?known.sha256:known?.state??'UNKNOWN';
  if(renderedInventory===key)return;renderedInventory=key;storedList.replaceChildren();
  if(known?.state!=='VALID'){storedStatus.textContent=known?'Stored workspace '+known.state+'.':'No stored revision inspected.';return;}
  try{
   const w=storedWorkspace(known);
   for(const p of w.list()){
    const item=document.createElement('li');item.textContent=p.name+' · '+p.kind+' · '+p.architecture+(p.index===w.selected()?' · Active on disk':'');
    if(p.index!==w.selected()){
     const button=document.createElement('button');button.type='button';button.textContent='Select '+p.name;button.onclick=run(()=>selectStoredProject(p.index,key));item.append(' ',button);
     const remove=document.createElement('button');remove.type='button';remove.textContent='Remove '+p.name;remove.onclick=run(()=>removeStoredProject(p.index,key));item.append(' ',remove);
    }
    storedList.append(item);
   }
   storedStatus.textContent=w.list().length+' stored configurations · revision '+known.sha256.slice(0,12)+'. Selecting changes the saved active selection. Only non-active configurations can be removed.';
  }catch(e){storedStatus.textContent='Stored project inventory unavailable: '+e.message;}
 }
 let autosaveCandidate=null,autosaveSince=0;
 const AUTOSAVE_DELAY_MS=3000;
 if(autosaveOptions)autosaveOptions.hidden=!nativeOnly;
 function autosaveMessage(value){if(autosaveStatus&&autosaveStatus.textContent!==value)autosaveStatus.textContent=value;}
 function clearAutosaveCandidate(){autosaveCandidate=null;autosaveSince=0;}
 function stopAutosave(reason='Native autosave off.'){
  if(autosaveControl)autosaveControl.checked=false;
  clearAutosaveCandidate();autosaveMessage(reason);
 }
 function resetSelection(text=null){boundText=text;selectionEpoch++;pendingSelection=null;lastApplied=0;lastSelectionKey=null;}
 function sharingBinding(){const b=binding.state();return !busy&&!closed&&shareControl?.checked&&b&&boundText===snapshot()?b:null;}
 async function selectionTick(){
  if(selectionPending||document.visibilityState==='hidden')return;
  const b=sharingBinding();if(!b){if(selectionStatus&&shareControl?.checked)selectionStatus.textContent='Selection sharing paused: load or save the current configuration.';return;}
  selectionPending=true;const attempt=selectionEpoch,selected=pendingSelection;pendingSelection=null;
  try{
   const result=await client.workspaceSelection(selected?{expectedSha256:b.sha256,index:b.index,entityId:selected}:undefined);
   if(attempt!==selectionEpoch||!sameSelectionBinding(result.selection,sharingBinding()))return;
   const s=result.selection,key=s.sha256+':'+s.index;if(key!==lastSelectionKey){lastSelectionKey=key;lastApplied=0;}
   if(s.sequence<=lastApplied)return;lastApplied=s.sequence;
   if(!selected&&!pendingSelection)applySelection(s.entityId);
   if(selectionStatus)selectionStatus.textContent='Shared saved-project selection · '+s.entityId;
  }catch{if(selectionStatus&&attempt===selectionEpoch)selectionStatus.textContent='Selection sharing unavailable; check the stored revision.';}
  finally{selectionPending=false;}
 }
 if(shareControl)shareControl.onchange=()=>{resetSelection(boundText);if(selectionStatus)selectionStatus.textContent=shareControl.checked?'Selection sharing enabled for matching saved revisions.':'Selection sharing off.';void selectionTick();};
 const timer=shareControl?setInterval(()=>{if(shareControl.checked)void selectionTick();},1500):null;
 const message=s=>{$('storageStatus').textContent=s;};
 function renderBuildLifecycle(){
  if(!buildLifecycleStatus)return;
  const bound=binding.state(),context=build?.context;
  let label=nativeOnly?'Local storage grant only; build execution is not authorized.':buildObservation==='UNKNOWN'?'Build status unconfirmed. Refresh before starting or cancelling; no automatic retry.':buildObservation!=='CURRENT'?'Build status not observed.':!build?'No current build reported by the host.':build.state+' · '+build.id+' · '+(context&&bound&&context.workspaceSha256===bound.sha256&&context.projectIndex===bound.index?'Matches bound saved revision':'Not bound to current saved revision')+' · '+(build.storedProjectBinding??'STORED_CONTEXT_UNAVAILABLE')+' · acceptance NOT RUN.';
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
  if(autosaveControl){if(autosaveControl.checked&&!binding.state())stopAutosave('Autosave stopped: load the current stored revision.');autosaveControl.disabled=!nativeOnly||closed||(!autosaveControl.checked&&(busy||!binding.state()));}
if(shareControl)shareControl.disabled=busy||!binding.state();$('storageLoad').disabled=busy;$('storageToken').disabled=busy||nativeOnly;$('storageInit').disabled=busy||!connected||known?.state!=='MISSING';$('storageSave').disabled=busy||!binding.state();$('storageRestore').disabled=busy||!connected||!known||known.state==='MISSING';$('buildStart').disabled=nativeOnly||busy||!binding.state()||buildObservation==='UNKNOWN'||Boolean(build&&['PREPARING','RUNNING'].includes(build.state));$('buildRefresh').disabled=nativeOnly||busy||!connected;$('buildHistory').disabled=nativeOnly||busy||!connected;$('buildCancel').disabled=nativeOnly||busy||buildObservation!=='CURRENT'||!build||!['PREPARING','RUNNING'].includes(build.state);}
 const run=(fn,{preserveAutosaveCandidate=false}={})=>async()=>{if(busy||closed)return;busy=true;if(!preserveAutosaveCandidate)clearAutosaveCandidate();controls();try{await fn();}catch(e){message(e.message);notify(e.message);}finally{busy=false;controls();}};
 // All explicit disk workspace changes use the inspected revision, the existing
 // storage authority, and a validated complete workspace candidate.
 async function persistWorkspaceCandidate(workspace,expected,before,{installActive=false,bindActive=true,localWorkspace=null}={}){
  if(!nativeOnly||closed||known?.state!=='VALID'||known.sha256!==expected||snapshot()!==before||!canReplace()||(localWorkspace!==null&&workspaceSnapshot?.()!==localWorkspace))throw Error('Stored workspace or current editor changed; refresh before writing.');
  const text=workspace.exportText(),attempt=epoch;let saved=false;
  stopAutosave();binding.invalidate();resetSelection();known=null;build=null;buildObservation='NOT_OBSERVED';
  try{
   const result=await client.workspace('save',expected,JSON.parse(text));
   if(storedWorkspace(result).exportText()!==text)throw Error('Stored workspace differs from submitted candidate.');
   saved=true;
   if(closed||epoch!==attempt)throw Error('Local session changed during storage request.');
   const observed=await client.workspace('read');
   if(observed.sha256!==result.sha256||storedWorkspace(observed).exportText()!==text)throw Error('Stored revision changed after save.');
   if(closed||epoch!==attempt)throw Error('Local session changed after save.');
   known=observed;
   if(bindActive){
    if(snapshot()!==before||!canReplace()||(localWorkspace!==null&&workspaceSnapshot?.()!==localWorkspace))throw Error('Local editor or workspace changed after save.');
    const next=await binding.load(),state=binding.state();
    if(closed||epoch!==attempt||!state||state.sha256!==observed.sha256||state.index!==workspace.selected()||serializeProject(next)!==serializeProject(workspace.active())||snapshot()!==before||!canReplace()||(localWorkspace!==null&&workspaceSnapshot?.()!==localWorkspace))throw Error('Saved selection or local session changed.');
    if(installActive)install(next);
    const retained=serializeProject(next);
    if(snapshot()!==retained)throw Error('Local editor is not bound to the saved configuration.');
    markSaved(retained);resetSelection(retained);
   }
   return observed;
  }catch(error){
   binding.invalidate();resetSelection();known=null;
   throw Error((saved?'Disk workspace saved; local binding unavailable. ':'Storage outcome unconfirmed. ')+error.message+' Load/check stored revision before further writes.');
  }
 }
 if(saveAll)saveAll.onclick=run(async()=>{
  if(!nativeOnly||!workspaceSnapshot||known?.state!=='VALID')throw Error('Inspect a valid native workspace first.');
  const expected=known.sha256,before=snapshot(),submitted=workspaceSnapshot(),disk=storedWorkspace(known),candidate=createProjectWorkspace();
  candidate.restore(submitted);
  if(!candidate.active()||serializeProject(candidate.active())!==before||!canReplace())throw Error('Local active configuration or operation is not ready for persistence.');
  if(candidate.exportText()===disk.exportText()){
   message('Open configurations already match the inspected disk revision. Load/check to bind if needed.');return;
  }
  const names=w=>w.list().map(p=>(p.index===w.selected()?'Active: ':'')+p.name).join('\n');
  if(!confirm('Replace the inspected native workspace '+expected.slice(0,12)+' with all open configurations?\n\nOn disk:\n'+names(disk)+'\n\nProposed:\n'+names(candidate)+'\n\nExport a backup first. Scratch files, recordings and requirements drafts are not written.'))return;
  const saved=await persistWorkspaceCandidate(candidate,expected,before,{localWorkspace:submitted});
  if(workspaceSnapshot()!==submitted)throw Error('Disk save completed, but local workspace changed; retained state not marked saved.');
  markWorkspaceSaved?.(submitted);message('All open configurations saved · '+saved.sha256.slice(0,12));
 });
 async function removeStoredProject(index,expected){
  if(known?.sha256!==expected)throw Error('Stored project list changed; refresh first.');
  const w=storedWorkspace(known),before=snapshot(),active=w.selected(),projects=w.list();
  if(!Number.isSafeInteger(index)||index<0||index>=projects.length||index===active||projects.length<=1)throw Error('Select a non-active stored configuration to remove.');
  const name=projects[index].name,activeText=serializeProject(w.active());
  w.select(index);w.close();w.select(active-(index<active?1:0));
  if(serializeProject(w.active())!==activeText)throw Error('Active configuration would change.');
  if(!canReplace()||!confirm('Remove stored configuration '+name+' from the inspected disk workspace? Export a backup first if you need to keep it. The active disk configuration and local editor content will be preserved.'))return;
  const saved=await persistWorkspaceCandidate(w,expected,before,{bindActive:false});
  message('Removed stored configuration · '+saved.sha256.slice(0,12)+' · editor unchanged; load/check to bind.');
 }
 async function selectStoredProject(index,expected){
  if(known?.sha256!==expected)throw Error('Stored project list changed; refresh first.');
  const w=storedWorkspace(known),before=snapshot();if(index===w.selected())return;
  const next=w.select(index);
  if(!canReplace()||!confirm('Select stored project '+next.name+' on disk and replace the active editor configuration? Export local configuration and scratch work you need first. Other windows may need to reload.'))return;
  const saved=await persistWorkspaceCandidate(w,expected,before,{installActive:true});
  message('Selected stored project · '+saved.sha256.slice(0,12));
 }
 if(buildPreview)buildPreview.onclick=run(async()=>{
  const current=binding.state(),attempt=epoch,before=snapshot();
  if(!current||boundText!==before)throw Error('Load or save the active configuration before exporting its exact build input.');
  const observed=await client.workspace('read'),w=storedWorkspace(observed);
  if(observed.sha256!==current.sha256||w.selected()!==current.index||!w.active()||serializeProject(w.active())!==before)throw Error('Saved configuration changed; reload before exporting.');
  const projectSha256=await digestText(before);
  let sourceRevision,sourceAuthority;
  if(nativeOnly){sourceRevision=buildPreviewSource?.value.trim();sourceAuthority='OPERATOR_DECLARED_NOT_VERIFIED';}
  else{
   const host=projectContextIdentity(await client.projectContext());
   if(host.workspaceSha256!==current.sha256||host.projectIndex!==current.index||host.projectSha256!==projectSha256)throw Error('Authorized host context differs from stored configuration.');
   sourceRevision=host.sourceRevision;sourceAuthority='OBSERVED_AUTHORIZED_HOST_CONTEXT';
  }
  const topology=distributedTopology(w.active(),sourceRevision),topologyText=JSON.stringify(topology,null,2),topologySha256=await digestText(topologyText);
  const latest=await client.workspace('read');
  if(closed||epoch!==attempt||snapshot()!==before||binding.state()?.sha256!==current.sha256||latest.sha256!==current.sha256||storedWorkspace(latest).exportText()!==w.exportText())throw Error('Stored configuration or local session changed before export.');
  if(nativeOnly&&buildPreviewSource?.value.trim()!==sourceRevision)throw Error('Declared source revision changed.');
  const report={schema:'zarc.studio.saved-build-input/1',workspaceSha256:current.sha256,projectIndex:current.index,projectSha256,sourceRevision,sourceAuthority,topologySha256,topologyText,scope:'DECLARED_CONFIGURATION_ONLY',build:'NOT RUN',acceptance:'NOT RUN'};
  download('zarc-saved-build-input-'+projectSha256.slice(0,12)+'.json',JSON.stringify(report,null,2),'application/json');
  if(buildPreviewStatus)buildPreviewStatus.textContent='Exported saved architecture input · '+topologySha256.slice(0,12)+' · build NOT RUN.';
 },{preserveAutosaveCandidate:true});
 if(sessionRemember)sessionRemember.onclick=run(async()=>{
  const current=binding.state(),attempt=epoch,before=snapshot();
  if(!nativeOnly||!current||boundText!==before||known?.sha256!==current.sha256)throw Error('Load or save the current configuration before remembering its revision.');
  const observed=await client.workspace('read'),w=storedWorkspace(observed);
  if(observed.sha256!==current.sha256||w.selected()!==current.index||serializeProject(w.active())!==before)throw Error('Stored project changed; load/check before remembering.');
  const projectSha256=await digestText(before);
  if(closed||epoch!==attempt||snapshot()!==before||binding.state()?.sha256!==current.sha256)throw Error('Local project session changed.');
  if(!confirm('Remember this exact saved project reference locally for a later explicit restore? Existing remembered reference will be replaced.'))return;
  localStorage.setItem(SESSION_KEY,JSON.stringify({version:1,workspaceSha256:current.sha256,projectSha256,projectIndex:current.index}));
  message('Saved project reference remembered; no configuration or credential copied.');
 },{preserveAutosaveCandidate:true});
 if(sessionRestore)sessionRestore.onclick=run(async()=>{
  const reference=readSessionReference(),attempt=epoch,before=snapshot();
  if(!nativeOnly||!reference||!canReplace())throw Error('A remembered reference and a replaceable editor are required.');
  const observed=await client.workspace('read'),w=storedWorkspace(observed);
  if(observed.sha256!==reference.workspaceSha256||w.selected()!==reference.projectIndex||!w.active())throw Error('Remembered workspace revision is no longer current. Load/check explicitly.');
  const savedText=serializeProject(w.active());
  if(await digestText(savedText)!==reference.projectSha256)throw Error('Remembered project digest differs.');
  const fresh=()=>!closed&&epoch===attempt&&snapshot()===before&&canReplace()&&JSON.stringify(readSessionReference())===JSON.stringify(reference);
  if(!fresh())throw Error('Local session changed during reference inspection.');
  if(!confirm('Restore the remembered saved configuration '+w.active().name+' into the current editor? Export unsaved configuration and scratch work first. No disk write is requested.'))return;
  if(!fresh())throw Error('Local session changed before restore.');
  stopAutosave();binding.invalidate();resetSelection();known=null;build=null;buildObservation='NOT_OBSERVED';
  try{
   const next=await binding.load(),state=binding.state();
   if(!fresh()||!state||state.sha256!==reference.workspaceSha256||state.index!==reference.projectIndex||serializeProject(next)!==savedText)throw Error('Saved revision changed during restore.');
   install(next);
   if(snapshot()!==savedText)throw Error('Restored editor configuration differs.');
   known=observed;markSaved(savedText);resetSelection(savedText);
   message('Restored remembered exact saved configuration · '+state.sha256.slice(0,12)+' · autosave remains off.');
  }catch(e){binding.invalidate();resetSelection();known=null;throw e;}
 },{preserveAutosaveCandidate:true});
 if(sessionForget)sessionForget.onclick=run(async()=>{
  if(nativeOnly&&confirm('Forget the local remembered project reference? Stored workspace configurations are not affected.'))localStorage.removeItem(SESSION_KEY);
 },{preserveAutosaveCandidate:true});
 if(backupExport)backupExport.onclick=run(async()=>{
  const record=known,w=storedWorkspace(record);
  download('zarc-stored-workspace-'+record.sha256.slice(0,12)+'.json',w.exportText(),'application/json');
  message('Exported inspected stored workspace · '+record.sha256.slice(0,12)+' · configurations only.');
 },{preserveAutosaveCandidate:true});
 if(backupImport)backupImport.onchange=event=>{
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  void run(async()=>{
   const expected=known?.sha256,current=storedWorkspace(known),before=snapshot(),attempt=epoch;
   if(!Number.isSafeInteger(file.size)||file.size<1||file.size>8000000)throw Error('Backup exceeds the permitted workspace size or is empty.');
   const bytes=await file.arrayBuffer();
   if(bytes.byteLength!==file.size||bytes.byteLength>8000000)throw Error('Backup size changed while reading.');
   const candidate=createProjectWorkspace();candidate.restore(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
   if(!candidate.active())throw Error('Backup must contain an active project.');
   if(closed||epoch!==attempt||known?.sha256!==expected||snapshot()!==before||!canReplace())throw Error('Workspace or local session changed; refresh and reopen backup.');
   if(candidate.exportText()===current.exportText()){message('Backup matches inspected stored configuration; no write requested.');return;}
   const summary=w=>w.list().map(p=>(p.index===w.selected()?'Active: ':'')+p.name+' ('+p.kind+', '+p.architecture+')').join('\n');
   if(!confirm('Replace stored workspace revision '+expected.slice(0,12)+' with this configuration-only backup?\n\nCurrent stored projects:\n'+summary(current)+'\n\nBackup projects:\n'+summary(candidate)+'\n\nExport any required current configuration and scratch work first. The open editor will remain unchanged; load/check afterward.'))return;
   const restored=await persistWorkspaceCandidate(candidate,expected,before,{bindActive:false});
   message('Backup restored to disk · '+restored.sha256.slice(0,12)+' · editor unchanged; load/check to bind.');
  })();
 };
 if(storedAppend)storedAppend.onclick=run(async()=>{
  const expected=known?.sha256,w=storedWorkspace(known),before=snapshot();
  const next=w.add(before);
  if(!canReplace()||!confirm('Add '+next.name+' as a new stored configuration and make it active? Existing stored projects are retained. Scratch files, notes and recordings are not included.'))return;
  const saved=await persistWorkspaceCandidate(w,expected,before);
  message('Added and bound stored project · '+saved.sha256.slice(0,12));
 });
 if(storedRefresh)storedRefresh.onclick=run(async()=>{
  const attempt=epoch,observed=await client.workspace('read');if(closed||attempt!==epoch)return;
  known=observed;const current=binding.state();
  if(current&&(observed.state!=='VALID'||observed.sha256!==current.sha256)){
   binding.invalidate();resetSelection();stopAutosave('Autosave stopped: stored project revision changed.');
   message('Stored revision changed; local edits retained. Load/check before writing.');
  }
 },{preserveAutosaveCandidate:true});
 if(autosaveControl)autosaveControl.onchange=()=>{
  if(!autosaveControl.checked){stopAutosave(busy?'Autosave off; any save already submitted may finish.':'Native autosave off.');return;}
  if(!nativeOnly||closed||busy||!binding.state()||boundText===null||snapshot()!==boundText){stopAutosave('Load or manually save the current configuration before enabling autosave.');return;}
  clearAutosaveCandidate();autosaveMessage('Autosave enabled for the current saved configuration.');
 };
 async function autosaveTick(){
  if(!nativeOnly||closed||!autosaveControl?.checked||document.visibilityState==='hidden'||!canReplace()){clearAutosaveCandidate();return;}
  if(busy)return;
  if(!binding.state()||boundText===null){stopAutosave('Autosave stopped: reload the stored project.');return;}
  const submitted=snapshot();
  if(submitted===boundText){clearAutosaveCandidate();return;}
  if(autosaveCandidate!==submitted){autosaveCandidate=submitted;autosaveSince=performance.now();autosaveMessage('Autosave pending: waiting for configuration edits to settle.');return;}
  if(performance.now()-autosaveSince<AUTOSAVE_DELAY_MS)return;
  const attempt=epoch;busy=true;clearAutosaveCandidate();controls();autosaveMessage('Saving current configuration…');
  try{
   await binding.save(JSON.parse(submitted));
   const observed=await client.workspace('read');
   if(closed||attempt!==epoch)return;
   if(observed.state!=='VALID'||observed.sha256!==binding.state()?.sha256)throw Error('Stored workspace changed after save.');
   known=observed;markSaved(submitted);resetSelection(submitted);
   if(autosaveControl.checked)autosaveMessage(snapshot()===submitted?'Configuration autosaved.':'Saved previous configuration; newer local edits pending.');
   message('Stored project autosaved · '+observed.sha256.slice(0,12));
  }catch(e){
   if(!closed&&attempt===epoch){binding.invalidate();known=null;resetSelection();stopAutosave('Autosave stopped: '+e.message+' Local edits retained; load/check before saving.');notify('Autosave stopped. Local edits retained; check stored revision.');}
  }finally{busy=false;controls();}
 }
 const autosaveTimer=nativeOnly&&autosaveControl?setInterval(()=>{void autosaveTick();},1000):null;
 async function loadBound(before){const next=await binding.load();if(!canReplace()||snapshot()!==before||!confirm('Replace current editor with stored active configuration '+next.name+'?')){binding.invalidate();throw Error('Stored revision checked; local project unchanged.');}try{install(next);resetSelection(snapshot());}catch(e){binding.invalidate();throw e;}message('Loaded validated active project · '+binding.state().sha256.slice(0,12));}
 $('storageLoad').onclick=run(async()=>{clearArtifactInventory();stopAutosave();binding.invalidate();resetSelection();known=null;build=null;buildObservation='NOT_OBSERVED';const before=snapshot(),token=$('storageToken').value;$('storageToken').value='';if(token&&!nativeOnly)await client.connect(token);else if(!client.session)throw Error(t('tokenRequired'));known=await client.workspace('read');if(known.state==='VALID')await loadBound(before);else message('Disk workspace '+known.state+'; no editor replacement.');});
 $('storageInit').onclick=run(async()=>{stopAutosave();if(known?.state!=='MISSING'||!confirm('Create initial native workspace containing current project?'))return;const submitted=snapshot(),attempt=epoch,w=createProjectWorkspace();w.add(submitted);const result=await client.workspace('save',null,JSON.parse(w.exportText()));if(attempt!==epoch||result.state!=='VALID')throw Error('Storage initialization response no longer current. Reload.');known=result;await binding.load();if(snapshot()!==submitted){binding.invalidate();throw Error('Stored workspace created, but editor changed. Reload before saving.');}markSaved(submitted);resetSelection(submitted);message('Initial workspace saved · '+result.durability);});
 $('storageSave').onclick=run(async()=>{const submitted=snapshot();if(!binding.state()||!confirm(t('confirmSaveStored')))return;await binding.save(JSON.parse(submitted));known=await client.workspace('read');if(known.sha256!==binding.state()?.sha256){binding.invalidate();throw Error('Stored workspace changed after save; reload.');}markSaved(submitted);resetSelection(submitted);message('Stored project saved · '+known.sha256.slice(0,12));});
 $('storageRestore').onclick=run(async()=>{if(!known||!confirm('Restore the prior disk revision? Current disk bytes are retained by the storage service.'))return;stopAutosave();const before=snapshot();binding.invalidate();resetSelection();const expected=known.sha256;known=null;known=await client.workspace('restore',expected);if(known.state==='VALID')await loadBound(before);else message('Restored disk state '+known.state+'; local editor unchanged.');});
 const show=v=>{build=v;buildObservation='CURRENT';$('buildReport').textContent=v?JSON.stringify(v,null,2):'No build retained.';renderBuildLifecycle();};
 async function observeBuild(){
  try{show(await client.projectBuild('status'));}
  catch(e){buildObservation='UNKNOWN';renderBuildLifecycle();throw e;}
 }
 $('buildStart').onclick=run(async()=>{
  if(nativeOnly||buildObservation==='UNKNOWN'||!binding.state()||!confirm('Save current project and start exact authorized native build? Saving may succeed even if build cannot start.'))return;
  const submitted=snapshot();
  try{
   const job=await saveAndStartProjectBuild({submitted,binding:()=>binding.state(),snapshot,save:p=>binding.save(p),context:()=>client.projectContext(),status:()=>client.projectBuild('status'),start:expected=>client.projectBuild('start',expected),digest:digestText});
   show(job);markSaved(submitted);resetSelection(submitted);known=await client.workspace('read');
   message('Build request returned for exact saved revision. Acceptance NOT RUN.');
  }catch(e){buildObservation='UNKNOWN';renderBuildLifecycle();throw e;}
 });
 $('buildRefresh').onclick=run(observeBuild,{preserveAutosaveCandidate:true});
 $('buildCancel').onclick=run(async()=>{
  if(nativeOnly||buildObservation!=='CURRENT'||!build||!['PREPARING','RUNNING'].includes(build.state)||!confirm(t('confirmCancelBuild')))return;
  const requested=build.id;
  try{const current=await client.projectBuild('status');show(current);if(!current||current.id!==requested||!['PREPARING','RUNNING'].includes(current.state))throw Error('Observed build changed; cancellation not requested.');show(await client.projectBuild('cancel',{id:requested}));}
  catch(e){buildObservation='UNKNOWN';renderBuildLifecycle();throw e;}
 });
 async function loadArtifactInventory(){
  clearArtifactInventory();
  const attempt=epoch;
  const records=await client.projectBuildHistory();
  if(closed||epoch!==attempt)throw Error('Local session changed during artifact inventory read.');
  retainedArtifacts=structuredClone(records);artifactObservedAt=new Date().toISOString();
  artifactSelect?.replaceChildren(...retainedArtifacts.map((r,i)=>new Option(r.retained+' · '+r.state+' · '+(r.artifactVerification??'NOT_AVAILABLE'),String(i))));
  renderArtifactMetadata();
  return records;
 }
 $('buildHistory').onclick=run(async()=>{$('buildReport').textContent=JSON.stringify(await loadArtifactInventory(),null,2);},{preserveAutosaveCandidate:true});
 if(artifactRefresh)artifactRefresh.onclick=run(loadArtifactInventory,{preserveAutosaveCandidate:true});
 if(artifactSelect)artifactSelect.onchange=()=>{renderArtifactMetadata();controls();};
 if(artifactExport)artifactExport.onclick=run(async()=>{
  const record=selectedArtifact();if(!record||!artifactObservedAt)throw Error('Refresh and select retained build metadata.');
  download('zarc-retained-build-metadata.json',JSON.stringify({schema:'zarc.studio.retained-build-metadata/1',scope:'HOST_REPORTED_METADATA_ONLY',observedAt:artifactObservedAt,record,independentArtifactVerification:'NOT RUN',acceptance:'NOT RUN'},null,2),'application/json');
 },{preserveAutosaveCandidate:true});
 const followBuild=run(async()=>{
  try{await observeBuild();}
  catch(e){if(buildMonitor)buildMonitor.checked=false;message('Build monitoring paused: '+e.message);notify('Build status unavailable. Refresh explicitly before another action.');}
 },{preserveAutosaveCandidate:true});
 if(buildMonitor)buildMonitor.onchange=()=>{if(buildMonitor.checked&&!nativeOnly&&!closed&&client.session)void followBuild();};
 const buildTimer=!nativeOnly&&buildMonitor?setInterval(()=>{if(!closed&&buildMonitor.checked&&document.visibilityState!=='hidden'&&client.session)void followBuild();},2000):null;
 const checkRevision=run(async()=>{const before=binding.state(),attempt=epoch;if(!before)return;let next;try{next=nativeOnly?await client.workspaceRevision():await client.workspace('read');}catch(error){if(attempt===epoch&&nativeOnly){binding.invalidate();known=null;resetSelection();stopAutosave('Autosave stopped: stored revision unavailable. Load/check before saving.');}throw error;}if(closed||attempt!==epoch||binding.state()?.sha256!==before.sha256)return;if(next.state!=='VALID'||next.sha256!==before.sha256){binding.invalidate();known=null;resetSelection();stopAutosave('Autosave stopped: stored project changed in another window.');const detail='Stored project changed in another window; local edits retained. Load/check before writing.';message(detail);notify(detail);}},{preserveAutosaveCandidate:true});
 const onFocus=()=>{if(binding.state())void checkRevision();};window.addEventListener('focus',onFocus);
 const revisionTimer=nativeOnly?setInterval(()=>{if(document.visibilityState!=='hidden'&&binding.state())void checkRevision();},3000):null;
 if(nativeOnly){message('Local shared workspace selected. Load/check or initialize the stored project; no token required.');$('buildReport').textContent='Local workspace storage grant only. Native build is not authorized.';}
 function dockBinding(){const b=binding.state();return nativeOnly&&!busy&&!closed&&b&&boundText===snapshot()?{sha256:b.sha256,index:b.index}:null;}
 async function adoptDock(offer,stillFresh){if(!nativeOnly||busy||closed||binding.state()||!stillFresh())throw Error('Fresh saved-project destination required');busy=true;controls();try{const before=snapshot();known=await client.workspace('read');if(known.state!=='VALID'||known.sha256!==offer.sha256)throw Error('Saved revision changed');const next=await binding.load(),b=binding.state();if(!b||b.sha256!==offer.sha256||b.index!==offer.index||snapshot()!==before||!stillFresh()||!canReplace())throw Error('Dock destination or saved revision changed');install(next);markSaved(snapshot());resetSelection(snapshot());message('Bound to saved docked project · '+b.sha256.slice(0,12));}catch(e){binding.invalidate();resetSelection();throw e;}finally{busy=false;controls();}}
 controls();return {busy:()=>busy,dockBinding,adoptDock,share(id){if(sharingBinding()){pendingSelection=id;void selectionTick();}},invalidate(){epoch++;clearArtifactInventory();stopAutosave();binding.invalidate();resetSelection();known=null;message('Local project replaced. Load stored context before writing.');controls();},close(){closed=true;epoch++;stopAutosave();if(buildTimer!==null)clearInterval(buildTimer);if(buildMonitor)buildMonitor.checked=false;if(autosaveTimer!==null)clearInterval(autosaveTimer);binding.invalidate();resetSelection();if(timer!==null)clearInterval(timer);if(revisionTimer!==null)clearInterval(revisionTimer);window.removeEventListener('focus',onFocus);client.disconnect();}};
}