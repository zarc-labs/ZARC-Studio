// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Native development: bounded actions on the explicitly authorized pinned host. */
import {requestNativeDevelopment} from '../ui/runtime-client.mjs';
import {applySemanticRename} from '../core/semantic-rename.mjs';
import {buildDiffPanel} from '../lab/w3-devws-workspace.mjs';
export function mountDevelopment($,notify,download,local){
 const t=local.t;
 let token=null,scope=null,actions=[],inventory=[],busy=false,result=null,epoch=0,debugAuthorized=false,debugState=null,rename=null,undo=null;
 let locationRows=[],locationProject=null,debugReport=null;
 const debugFrameIndex=$('debugFrameIndex'),debugSelectFrame=$('debugSelectFrame'),debugExportReport=$('debugExportReport'),debugIdentity=$('debugIdentity');
 const locationControl=$('devLocation'),navigateControl=$('devNavigate'),navigationStatus=$('devNavigationStatus');
 function clearLocations(){
  locationRows=[];locationProject=null;locationControl?.replaceChildren();
  if(navigationStatus)navigationStatus.textContent='No pinned location selected.';
 }
 function setLocations(report,owner){
  clearLocations();
  const raw=report.action==='diagnostics'?report.diagnostics:report.locations;
  if(!Array.isArray(raw))return;
  locationRows=raw.slice(0,80).filter(r=>r&&typeof r.document==='string'&&typeof r.sourceSha256==='string'&&inventory.some(d=>d.document===r.document&&d.sourceSha256===r.sourceSha256)&&Number.isSafeInteger(r.line)&&r.line>=0&&Number.isSafeInteger(r.character)&&r.character>=0);
  locationProject=owner;
  locationControl?.replaceChildren(...locationRows.map((r,i)=>new Option(r.document+':'+(r.line+1)+':'+(r.character+1),String(i))));
  if(navigationStatus)navigationStatus.textContent=locationRows.length+' pinned locations. Navigation requires one matching local copy.';
 }
 function offsetAt(value,line,column){
  const rows=value.split('\n');if(!Number.isSafeInteger(line)||line<0||line>=rows.length||!Number.isSafeInteger(column)||column<0||column>rows[line].replace(/\r$/,'').length)throw Error('Location outside matching local source.');
  let offset=column;for(let i=0;i<line;i++)offset+=rows[i].length+1;return offset;
 }
 const semantic=new Set(['completion','definition','hover','references','diagnostics','rename-preview']);
 const permitted=new Set(['documents','symbols','compile','debug',...semantic]);const status=s=>{$('devStatus').textContent=s;};
 function controls(){const action=$('devAction').value;const locked=busy||Boolean(debugState);if(locationControl)locationControl.disabled=locked||!locationRows.length;if(navigateControl)navigateControl.disabled=locked||!locationRows.length||typeof local?.navigate!=='function';$('devConnect').disabled=locked;$('devToken').disabled=locked;$('devAction').disabled=locked||!scope||!actions.length;$('devRun').disabled=$('devAction').disabled||(semantic.has(action)&&!inventory.length);$('devDocument').disabled=locked||!scope||!inventory.length;$('devRename').disabled=locked||action!=='rename-preview';$('devExport').disabled=!result;$('devApplyRename').disabled=locked||!rename||!local;$('devUndoRename').disabled=locked||!undo||!local;$('debugPanel').hidden=!debugAuthorized;$('debugStart').disabled=busy||Boolean(debugState)||!debugAuthorized;for(const id of ['debugNext','debugStep','debugContinue','debugVariables','debugStack'])$(id).disabled=busy||debugState!=='STOPPED';$('debugStop').disabled=busy||!debugState;if(debugFrameIndex)debugFrameIndex.disabled=busy||debugState!=='STOPPED';if(debugSelectFrame)debugSelectFrame.disabled=busy||debugState!=='STOPPED';if(debugExportReport)debugExportReport.disabled=busy||!debugReport;}
 $('devAction').onchange=controls;
 $('devConnect').onclick=async()=>{if(busy||debugState)return;busy=true;const attempt=++epoch;token=$('devToken').value;$('devToken').value='';scope=null;actions=[];inventory=[];debugAuthorized=false;result=null;rename=null;undo=null;debugReport=null;if(debugIdentity)debugIdentity.textContent='No observed debugger build identity.';clearLocations();$('devDocument').replaceChildren();$('devResult').textContent='';controls();try{const v=await requestNativeDevelopment(token,'/api/v1/development');if(attempt!==epoch)return;if(v.version!==1||!v.scope||!Array.isArray(v.actions)||!v.actions.length||!v.actions.every(a=>permitted.has(a)))throw Error(t('invalidDevSession'));scope=v.scope;actions=v.actions.filter(a=>permitted.has(a));debugAuthorized=v.interactiveDebug===true;$('devAction').replaceChildren(...actions.map(a=>new Option(a,a)));if(actions.includes('documents'))$('devAction').value='documents';status('Authorized fixed native source · '+scope.projectId+' · '+actions.length+' supported actions. Load documents before a semantic query.');}catch(e){scope=null;token=null;status(e.message);}finally{busy=false;controls();}};
 async function digest(text){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');}
 $('devRun').onclick=async()=>{if(busy||debugState||!scope||!actions.includes($('devAction').value))return;busy=true;const attempt=epoch,action=$('devAction').value,owner=local.identity();result=null;rename=null;clearLocations();controls();status('Authorized local tool executing.');try{let query,sourceText,sourceName,position,documentIndex;
  if(semantic.has(action)){documentIndex=$('devDocument').value;const doc=inventory[Number(documentIndex)],field=$('sourceText');sourceText=field.value;sourceName=$('sourceName').value;position=field.selectionStart;if(!doc||sourceName!==doc.document.split('/').pop()||await digest(sourceText)!==doc.sourceSha256||field.value!==sourceText||$('sourceName').value!==sourceName)throw Error('Open the exact pinned document before requesting semantic analysis.');if(attempt!==epoch||owner!==local.identity()||field.selectionStart!==position||$('devDocument').value!==documentIndex||$('devAction').value!==action)throw Error('Editor or query changed before request.');const lines=sourceText.slice(0,position).split('\n');query={document:doc.document,sourceSha256:doc.sourceSha256,line:lines.length-1,character:lines.at(-1).length,...(action==='rename-preview'?{newName:$('devRename').value.trim()}:{})};}
  const v=await requestNativeDevelopment(token,'/api/v1/development/run',{...scope,action,...(query?{query}:{})});if(attempt!==epoch)return;if(owner!==local.identity())throw Error('Project changed while awaiting host result.');if(v.version!==1||v.action!==action||v.acceptance!=='NOT RUN'||!['COMPLETED','FAILED'].includes(v.state)||!(/^[a-f0-9]{64}$/.test(v.sourceSha256)))throw Error(t('invalidDevResult'));
  if(query&&(v.sourceFile!==query.document||v.sourceSha256!==query.sourceSha256||$('sourceText').value!==sourceText||$('sourceName').value!==sourceName||$('sourceText').selectionStart!==position||$('devDocument').value!==documentIndex||$('devAction').value!==action))throw Error('Semantic result no longer matches the imported source and query.');
  if(action==='documents'){if(!Array.isArray(v.documents)||v.documents.length>256||!v.documents.every(d=>typeof d.document==='string'&&/^[a-f0-9]{64}$/.test(d.sourceSha256)))throw Error('Invalid pinned document inventory.');inventory=v.documents;$('devDocument').replaceChildren(...inventory.map((d,i)=>new Option(d.document,String(i))));}
  result=v;if(v.state==='COMPLETED'&&['definition','references','diagnostics'].includes(action))setLocations(v,owner);if(action==='rename-preview'&&v.state==='COMPLETED'&&v.applied===false&&Array.isArray(v.renamePreview)&&v.renamePreview.length&&v.totalEdits===v.renamePreview.length){rename={report:v,identifier:query.newName,project:local?.identity()};$('devRenameStatus').textContent=v.totalEdits+' proposed edits. Review the report before applying to local copies.';}$('devResult').textContent=JSON.stringify(v,null,2);status(v.state+' · exact pinned source · acceptance NOT RUN.');
 }catch(e){status(e.message);notify(e.message);}finally{busy=false;controls();}};
 if(navigateControl)navigateControl.onclick=async()=>{
  if(busy||debugState||typeof local?.navigate!=='function')return;
  const row=locationRows[Number(locationControl.value)],owner=locationProject,attempt=epoch;
  if(!row||owner!==local.identity()){clearLocations();controls();return;}
  busy=true;controls();
  try{
   const before=local.documents(),leaf=row.document.split('/').pop(),matches=[];
   for(const [i,d] of before.entries())if(d.name===leaf&&await digest(d.text)===row.sourceSha256)matches.push(i);
   if(matches.length!==1)throw Error('Import exactly one matching pinned source copy before navigating.');
   if(attempt!==epoch||owner!==local.identity()||JSON.stringify(local.documents())!==JSON.stringify(before)||locationRows[Number(locationControl.value)]!==row)throw Error('Project, documents or selection changed.');
   const index=matches[0],doc=before[index],start=offsetAt(doc.text,row.line,row.character);
   const end=row.endLine===undefined?start:offsetAt(doc.text,row.endLine,row.endCharacter);
   if(end<start)throw Error('Invalid diagnostic range.');
   local.navigate(index,doc,start,end);if(navigationStatus)navigationStatus.textContent='Opened matching local source at '+(row.line+1)+':'+(row.character+1)+'. Host source unchanged.';
  }catch(e){if(navigationStatus)navigationStatus.textContent=e.message;notify(e.message);}finally{busy=false;controls();}
 };
 async function debugAction(action,parameter){
  if(busy||!scope||!debugAuthorized||(action==='start'?Boolean(debugState):action==='stop'?!debugState:debugState!=='STOPPED'))return;
  busy=true;const attempt=epoch;controls();$('debugStatus').textContent='Authorized local debugger action executing.';
  try{
   const v=await requestNativeDevelopment(token,'/api/v1/development/debug',{...scope,action,...(parameter===undefined?{}:{parameter})});
   if(attempt!==epoch)return;
   if(v.version!==1||v.action!==action||v.acceptance!=='NOT RUN'||!['STOPPED','EXITED','CLOSED'].includes(v.state)||!Number.isSafeInteger(v.id)||v.id<0||!/^[a-f0-9]{40}$/.test(v.sourceRevision??'')||!/^[a-f0-9]{40}$/.test(v.studioRevision??'')||!/^[a-f0-9]{64}$/.test(v.sourceSha256??'')||!/^[a-f0-9]{64}$/.test(v.artifactSha256??'')||!Array.isArray(v.breakpoints)||v.breakpoints.length>128||!v.breakpoints.every(n=>Number.isSafeInteger(n)&&n>=1))throw Error(t('invalidDebugger'));
   if(action!=='start'&&debugReport&&['sourceRevision','studioRevision','sourceSha256','artifactSha256'].some(k=>v[k]!==debugReport[k]))throw Error('Debugger build identity changed.');
   debugState=v.state==='CLOSED'?null:v.state;debugReport=v;result=v;
   if(debugIdentity)debugIdentity.textContent='Observed source '+v.sourceRevision.slice(0,12)+' · artifact '+v.artifactSha256.slice(0,12)+' · '+v.breakpoints.length+' owned breakpoints.';
   $('debugResult').textContent=JSON.stringify(v,null,2);$('debugStatus').textContent=v.state+' · pinned harness · acceptance NOT RUN.';
  }catch(e){if(attempt===epoch){debugState='UNKNOWN';$('debugStatus').textContent=e.message+' · session state unconfirmed; explicitly close before reconnecting.';}}finally{busy=false;controls();}
 }
 for(const [id,action] of [['debugStart','start'],['debugNext','next'],['debugStep','step'],['debugContinue','continue'],['debugVariables','variables'],['debugStack','stack'],['debugStop','stop']])$(id).onclick=()=>void debugAction(action);
 if(debugSelectFrame)debugSelectFrame.onclick=()=>{
  const value=Number(debugFrameIndex.value);
  if(!debugFrameIndex.value.trim()||!Number.isSafeInteger(value)||value<0||value>15){notify('Select a stack frame index from 0 to 15.');return;}
  void debugAction('frame',value);
 };
 if(debugExportReport)debugExportReport.onclick=()=>{if(!busy&&debugReport)download('zarc-pinned-debug-report.json',JSON.stringify(debugReport,null,2),'application/json');};
 $('devApplyRename').onclick=async()=>{if(busy||debugState||!rename||!local)return;const proposal=rename;busy=true;controls();try{if(local.identity()!==proposal.project)throw Error(t('previewOtherProject'));const before=local.documents(),next=await applySemanticRename(before,proposal.report,proposal.identifier,digest);if(local.identity()!==proposal.project||JSON.stringify(local.documents())!==JSON.stringify(before))throw Error('Local documents changed while validating the preview.');if(!confirm('Apply '+proposal.report.totalEdits+' reviewed edits to imported local copies only?'))return;local.replace(next.map((d,i)=>({...d,dirty:d.text!==before[i].text||d.dirty})));undo={project:proposal.project,before,after:local.documents()};rename=null;$('devRenameStatus').textContent='Local rename applied. Host source unchanged.';}catch(e){notify(e.message);$('devRenameStatus').textContent=e.message;}finally{busy=false;controls();}};
 $('devUndoRename').onclick=()=>{if(busy||!undo||!local)return;try{if(local.identity()!==undo.project||JSON.stringify(local.documents())!==JSON.stringify(undo.after))throw Error('Documents changed after rename; undo refused to prevent data loss.');local.replace(undo.before);undo=null;$('devRenameStatus').textContent='Local copies restored.';}catch(e){notify(e.message);}finally{controls();}};
 $('devExport').onclick=()=>{if(result)download('zarc-native-development.json',JSON.stringify(result,null,2));};
 // §33-20 workspace diff panel: local-text comparison over the LCS engine; guarded so the page keeps working if the markup is absent.
 const diffOld=$('diffOld'),diffNew=$('diffNew');
 if(diffOld&&diffNew&&$('diffRun')){let diffModel=null;const runDiff=()=>{const context=Number($('diffContext').value);try{diffModel=buildDiffPanel(diffOld.value,diffNew.value,context);const lines=diffModel.identical?['No differences — documents are identical.']:diffModel.hunks.flatMap(h=>['@@ old line '+(h.oldStart??0)+' · new line '+(h.newStart??0)+' @@',...h.rows.map(r=>r.prefix+r.text)]);$('diffResult').textContent=lines.join('\n');$('diffStatus').textContent=diffModel.identical?'Identical documents. Local text only, no VCS action.':'+'+diffModel.counts.added+' added · -'+diffModel.counts.removed+' removed · '+diffModel.hunks.length+' hunk(s). Local text only, no VCS action.';}catch(e){diffModel=null;$('diffResult').textContent='';$('diffStatus').textContent=e.message;}$('diffExport').disabled=!diffModel;};
  $('diffRun').onclick=runDiff;
  $('diffExport').onclick=()=>{if(diffModel)download('zarc-workspace-diff.json',JSON.stringify(diffModel,null,2),'application/json');};}
 controls();return {active:()=>busy||Boolean(debugState),invalidate(){rename=null;undo=null;clearLocations();controls();},close(){epoch++;scope=null;token=null;rename=null;undo=null;clearLocations();}};
}