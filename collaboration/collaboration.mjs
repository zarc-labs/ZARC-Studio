// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {createCollaborationClient,createCollaborationOutbox} from './client.mjs';
import {parseProject,serializeProject} from '/lab/project.mjs';
import {compareArchitecture} from '/lab/architecture-model.mjs';
import {lineChange} from '/core/source-workbench.mjs';
import {createAssetRegistry,parseAssetRegistry,mergeAssetRegistries,REGISTRY_SCHEMA,MAX_REGISTRY_BYTES} from '/lab/twin-registry.mjs';
import {importDraftJSON,compareDraft} from '/requirements/draft-model.mjs';

const $=id=>document.getElementById(id);
const show=(id,value)=>{const n=$(id),next=typeof value==='string'?value:JSON.stringify(value,null,2);if(n.textContent!==next)n.textContent=next;};
const status=text=>show('status',text);
const fieldError=(id,message)=>{const field=$(id);field.setAttribute('aria-invalid','true');show('connectionError',message);field.focus();};
for(const id of ['projectId','token'])$(id).addEventListener('input',()=>{$(id).removeAttribute('aria-invalid');show('connectionError','');});
const panels=['workspace','workflowPanel','comparePanel','presencePanel','artifactPanel','assetRegistryPanel'];
let registryPreview=null,registryReadEpoch=0;
let client=null,outbox=null,scope=null,remote=null,workflow=null,base=null,busy=false,artifactBase=null;
const actions={
 comment:[['targetKind','Entity type',['project','requirement','component','source']],['targetId','Entity identifier'],['artifactId','Shared artifact identifier (required for requirement or source)'],['text','Comment','text']],
 propose:[['proposalId','Proposal identifier'],['targetKind','Entity type',['project','requirement','component','source']],['targetId','Entity identifier'],['artifactId','Shared artifact identifier (required for requirement or source)'],['summary','Change summary','text'],['proposedText','Proposed change (not automatically applied)','text']],
 'revise-proposal':[['proposalId','Proposal identifier'],['targetKind','Entity type',['project','requirement','component','source']],['targetId','Entity identifier'],['artifactId','Shared artifact identifier (required for requirement or source)'],['summary','Revised summary','text'],['proposedText','Revised proposed change','text']],
 team:[['teamId','Team identifier'],['label','Team label']],
 'request-review':[['proposalId','Proposal identifier'],['reviewer','Assigned reviewer identity']],
 review:[['proposalId','Proposal identifier'],['decision','Decision',['APPROVED','CHANGES_REQUESTED','REJECTED']],['reason','Review reason','text']],
 assign:[['taskId','Task identifier'],['assignee','Assignee identity'],['targetKind','Entity type',['project','requirement','component','source']],['targetId','Entity identifier'],['artifactId','Shared artifact identifier (required for requirement or source)'],['summary','Task summary','text']],
 'task-state':[['taskId','Task identifier'],['state','Task state',['OPEN','IN_PROGRESS','DONE']]],
 snapshot:[['snapshotId','Snapshot identifier'],['label','Snapshot label']],
 membership:[['subject','Member identity'],['role','Project role',['viewer','contributor','reviewer','administrator','REVOKE']],['team','Optional team identity']]
};
function fields() {
 const parent=$('fields');parent.replaceChildren();
 for(const [key,label,kind] of actions[$('action').value]) {
  const wrapper=document.createElement('label');wrapper.textContent=label;
  const control=document.createElement(Array.isArray(kind)?'select':kind==='text'?'textarea':'input');
  control.id='field-'+key;control.autocomplete='off';
  if(Array.isArray(kind))for(const item of kind){const option=document.createElement('option');option.value=item;option.textContent=item;control.append(option);}
  else if(kind==='text'){control.rows=3;control.maxLength=8000;}
  else control.maxLength=96;
  wrapper.append(control);parent.append(wrapper);
 }
}
$('action').addEventListener('change',fields);fields();

function clearScope() {
 const focused=document.activeElement,returnFocus=panels.some(id=>$(id).contains(focused))||focused===$('disconnect')||focused===$('refresh')||focused===$('notifications');
 client?.close();client=null;outbox=null;scope=null;remote=null;workflow=null;base=null;artifactBase=null;registryPreview=null;registryReadEpoch++;$('registryImport').value='';$('registryQueue').disabled=true;show('registryStatus','No registry preview.');show('registryState','');
 for(const id of panels)$(id).hidden=true;
 for(const id of ['configuration','comparison','sourceA','sourceB','presenceId','presenceArtifact','artifactId','artifactText','token','projectId'])$(id).value='';
 for(const id of ['workflowState','activity','queueSummary','sourceDiff','presenceState','revision','artifactDiff','artifactBase','entityCatalog'])show(id,'');
 $('snapshot').replaceChildren();$('sharedArtifact').replaceChildren(new Option('Select a shared document',''));$('artifactHistory').replaceChildren(new Option('Select a retained version',''));$('artifactFile').value='';$('artifactKind').value='source';fields();
 $('notifications').checked=false;$('notifications').disabled=true;
 $('connect').disabled=false;$('disconnect').disabled=true;$('refresh').disabled=true;
 $('projectId').disabled=false;$('token').disabled=false;
 show('identity','No authenticated project.');for(const id of ['projectId','token'])$(id).removeAttribute('aria-invalid');if(returnFocus)$('projectId').focus();
}
function renderQueue() {
 const entries=outbox?.list()??[];
 show('queueSummary',entries.map(({action,body})=>({
  action,operationId:(body.request??body).operationId,expectedSequence:(body.request??body).expectedSequence,
  type:body.request?.type
 })));
}
function render() {
 if(!scope||!remote||!workflow)return;
 for(const id of panels)$(id).hidden=false;
 const role=workflow.members.find(m=>m.subject===scope.subject)?.role??'unavailable';
 const available=workflow.revisionBinding==='ANCHORED'&&workflow.assetRegistry?.schema===REGISTRY_SCHEMA;
 $('registryPreview').disabled=!available||role!=='administrator';$('registryExport').disabled=!available;
 if(registryPreview&&(registryPreview.revision!==remote.sha256||registryPreview.sequence!==workflow.sequence)){registryPreview=null;show('registryStatus','Preview stale; reload the input explicitly.');}
 $('registryQueue').disabled=!available||role!=='administrator'||!registryPreview;
 show('registryState',available?workflow.assetRegistry:'Shared registry unavailable on this host.');
 show('identity',scope.subject+' · '+role+' · '+scope.projectId);
 show('revision','Server revision '+remote.sha256+' | draft base '+base+' | activity sequence '+workflow.sequence);
 $('queueCommit').disabled=!['contributor','administrator'].includes(role);
 $('queueEvent').disabled=role==='viewer'||role==='unavailable';
 show('entityCatalog',{project:scope.projectId,components:remote.project.ecus.map(e=>({id:e.id,name:e.name})),artifacts:(workflow.artifacts??[]).filter(a=>a.revision===remote.sha256).map(a=>({artifactId:a.artifactId,kind:a.kind,sha256:a.sha256,requirementIds:a.requirementIds}))});
 const snapshots=workflow.snapshots.map(({projectText,...summary})=>summary);
 show('workflowState',{members:workflow.members,teams:workflow.teams,comments:workflow.comments,proposals:workflow.proposals,tasks:workflow.tasks,snapshots});
 show('activity',{commits:workflow.commits,events:workflow.activity.map(e=>e.type==='snapshot'?{...e,payload:{snapshotId:e.payload.snapshotId,revision:e.payload.revision,label:e.payload.label}}:e.type==='artifact-publish'?{...e,payload:{artifactId:e.payload.artifactId,kind:e.payload.kind,revision:e.payload.revision,expectedSha256:e.payload.expectedSha256}}:e)});
 const select=$('snapshot'),previous=select.value,options=snapshots.map(item=>[item.snapshotId,item.label+' · '+item.revision.slice(0,12)]);if(JSON.stringify([...select.options].map(o=>[o.value,o.textContent]))!==JSON.stringify(options)){select.replaceChildren(...options.map(([id,label])=>new Option(label,id)));if(snapshots.some(s=>s.snapshotId===previous))select.value=previous;}
 $('compareSnapshot').disabled=!snapshots.length;renderArtifacts(role);renderQueue();
}
async function refresh(first=false,quiet=false) {
 if(!client)return;
 const old=workflow?.sequence??null;
 try {
  const result=await client.call('workspace'),next=result.snapshot,events=result.workflow;
  if(!next||!events||events.currentRevision!==next.sha256)throw Error('Inconsistent workspace revision');
  if(events.projectId!==scope.projectId||events.subject!==scope.subject&&scope.subject!==null)throw Error('Project or identity mismatch');
  if(first) {
   scope.subject=events.subject;outbox=createCollaborationOutbox(scope);
   base=next.sha256;$('configuration').value=serializeProject(next.project);
  }
  remote=next;workflow=events;render();
  if(!quiet||old!==events.sequence)status(old!==null&&events.sequence>old?'New engineering activity: '+(events.sequence-old)+' event(s). Draft and outbox retained.':'Authorized project refreshed. Draft is unchanged unless explicitly replaced.');
 } catch(error) {
  if([401,403].includes(error.status)){clearScope();status('Access revoked or expired; local session cleared.');}
  throw error;
 }
}
function run(fn) {
 return async()=>{if(busy)return;busy=true;try{await fn();}catch(e){status(e.message||'Operation refused');}finally{busy=false;renderQueue();}};
}
$('connect').onclick=run(async()=>{
 if(client)return;
 const projectId=$('projectId').value.trim(),token=$('token').value.trim();show('connectionError','');
 if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(projectId)){fieldError('projectId','Enter a valid project identifier (1–96 characters; letters, digits, dot, underscore, colon or hyphen).');return;}
 if(!/^[a-f0-9]{64}$/.test(token)){fieldError('token','Enter the 64-character lowercase hexadecimal operator token.');return;}
 client=createCollaborationClient({projectId,token});scope={projectId,subject:null};
 $('token').value='';$('connect').disabled=true;$('disconnect').disabled=false;$('refresh').disabled=false;
 $('projectId').disabled=true;$('token').disabled=true;
 try{await refresh(true);$('notifications').disabled=false;if(document.activeElement===document.body||document.activeElement===$('connect'))$('configuration').focus();}
 catch(error){clearScope();show('connectionError',error.message);$('projectId').focus();throw error;}
});
$('disconnect').onclick=run(async()=>{
 if(outbox?.list().length&&!confirm('Discard this tab’s queued engineering data? Export it first if needed.'))return;
 clearScope();status('Disconnected. Session credential and project data cleared from this tab.');
});
$('refresh').onclick=run(()=>refresh());
setInterval(()=>{if($('notifications').checked&&client&&!busy)run(()=>refresh(false,true))();},15000);

const nextSequence=()=>{
 const list=outbox.list(),last=list.at(-1);
 return last?(last.body.request??last.body).expectedSequence+(last.action==='commit-audited'?2:1):workflow.sequence;
};
const opId=()=> 'op-'+crypto.randomUUID();
$('queueCommit').onclick=run(async()=>{
 const text=serializeProject(parseProject($('configuration').value));
 outbox.enqueue('commit-audited',{operationId:opId(),expectedSequence:nextSequence(),expectedSha256:base,text});
 status('Configuration queued against its explicit base. Nothing transmitted.');
});
$('compareCurrent').onclick=run(async()=>{
 const draft=serializeProject(parseProject($('configuration').value)),latest=serializeProject(remote.project);
 $('comparison').value=JSON.stringify({architecture:compareArchitecture(remote.project,parseProject(draft)),lines:lineChange(latest,draft)},null,2);
});
$('adoptLatest').onclick=run(async()=>{
 if(!confirm('Set the draft base to the latest displayed server revision without changing the draft text? Review the comparison and discard any obsolete queued operation first.'))return;
 base=remote.sha256;render();status('Base explicitly updated. Draft retained; queue a new operation after review.');
});
$('queueEvent').onclick=run(async()=>{
 const type=$('action').value;
 const value=key=>$('field-'+key)?.value.trim();
 const target=()=>boundTarget(value('targetKind'),value('targetId'),value('artifactId'));
 let payload;
 switch(type){
  case 'comment':payload={target:target(),text:value('text')};break;
  case 'revise-proposal':
  case 'propose':payload={proposalId:value('proposalId'),target:target(),summary:value('summary'),proposedText:value('proposedText')};break;
  case 'team':payload={teamId:value('teamId'),label:value('label')};break;
  case 'request-review':payload={proposalId:value('proposalId'),reviewer:value('reviewer')};break;
  case 'review':payload={proposalId:value('proposalId'),decision:value('decision'),reason:value('reason')};break;
  case 'assign':payload={taskId:value('taskId'),assignee:value('assignee'),target:target(),summary:value('summary')};break;
  case 'task-state':payload={taskId:value('taskId'),state:value('state')};break;
  case 'snapshot':payload={snapshotId:value('snapshotId'),revision:remote.sha256,label:value('label')};break;
  case 'membership':payload={subject:value('subject'),role:value('role')==='REVOKE'?null:value('role'),team:value('role')==='REVOKE'?null:value('team')||null};break;
  default:throw Error('Unknown action');
 }
 outbox.enqueue('event',{request:{operationId:opId(),expectedSequence:nextSequence(),type,payload}});
 status('Workflow action queued. No review or sharing occurs until explicit submission.');
});
$('sendQueue').onclick=run(async()=>{
 if(!outbox.list().length)return status('Outbox is empty.');
 if(!confirm('Submit queued engineering operations to this shared project? Submission stops at the first unconfirmed or conflicting operation.'))return;
 try{const results=await outbox.submit(client);await refresh();status(results.length+' operation(s) confirmed.');}
 catch(error){try{await refresh();}catch{}throw error;}
});
$('clearQueue').onclick=run(async()=>{if(confirm('Discard all queued operations without transmitting?')){outbox.clear();status('Outbox discarded.');}});
function download(name,text){
 const url=URL.createObjectURL(new Blob([text],{type:'application/json'})),a=document.createElement('a');
 a.href=url;a.download=name.replace(/[^A-Za-z0-9._-]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('saveQueue').onclick=run(async()=>{
 if(confirm('Export queued engineering data to a local file? Protect the exported copy.'))download(scope.projectId+'-outbox.json',outbox.exportText());
});
$('loadQueue').onchange=run(async()=>{
 const file=$('loadQueue').files[0];$('loadQueue').value='';
 if(!file||file.size>4_500_000)throw Error('Select a bounded outbox file');
 if(outbox.list().length&&!confirm('Replace the current outbox with this file?'))return;
 outbox.importText(await file.text());status('Scoped outbox imported. Nothing transmitted.');
});
$('exportProject').onclick=run(async()=>{
 if(!confirm('Export the shared configuration, collaboration metadata and retained snapshots? Protect the exported copy.'))return;
 const value=await client.call('export',{confirm:true});download(scope.projectId+'-collaboration.json',JSON.stringify(value,null,2));status('Authorized collaboration package exported.');
});
$('compareSnapshot').onclick=run(async()=>{
 const item=workflow.snapshots.find(s=>s.snapshotId===$('snapshot').value);if(!item)throw Error('Select a snapshot');
 const before=parseProject(item.projectText),after=remote.project;
 show('sourceDiff',{from:item.revision,to:remote.sha256,architecture:compareArchitecture(before,after),lines:lineChange(item.projectText,serializeProject(after))});
});
$('compareSource').onclick=run(async()=>{
 if($('sourceA').value.length+$('sourceB').value.length>2_000_000)throw Error('Local source comparison exceeds limit');
 show('sourceDiff',lineChange($('sourceA').value,$('sourceB').value));
});
$('publishPresence').onclick=run(async()=>{
 if(!confirm('Share this entity selection with authorized members for 30 seconds?'))return;
 const result=await client.call('presence',{selection:boundTarget($('presenceKind').value,$('presenceId').value.trim(),$('presenceArtifact').value.trim())});
 show('presenceState',result.presence);
});
$('clearPresence').onclick=run(async()=>show('presenceState',(await client.call('presence',{selection:null})).presence));
$('readPresence').onclick=run(async()=>show('presenceState',(await client.call('presence-read')).presence));

function boundTarget(kind,id,artifactId){
 const target={kind,id,revision:remote.sha256};
 if(kind==='project'||kind==='component')return target;
 const a=workflow.artifacts.find(x=>x.artifactId===artifactId);
 if(!a||a.revision!==remote.sha256)throw Error('Select a current shared artifact');
 if(kind==='requirement'&&(a.kind!=='requirements'||!a.requirementIds.includes(id))||
    kind==='source'&&(a.kind!=='source'||a.artifactId!==id))throw Error('Entity is not in the selected shared artifact');
 return {...target,artifactId:a.artifactId,artifactSha256:a.sha256};
}
function selectedArtifact(){return workflow?.artifacts?.find(a=>a.artifactId===$('sharedArtifact').value);}
function setOptions(id,options){
 const select=$(id),before=select.value,entries=[['','Select a version'],...options];
 if(JSON.stringify([...select.options].map(o=>[o.value,o.textContent]))!==JSON.stringify(entries)){
  select.replaceChildren(...entries.map(([value,label])=>new Option(label,value)));
  if(entries.some(([value])=>value===before))select.value=before;
 }
}
function renderArtifactHistory(){
 const a=selectedArtifact();
 setOptions('artifactHistory',(workflow?.activity??[]).filter(e=>e.type==='artifact-publish'&&e.payload.artifactId===a?.artifactId)
  .map(e=>[String(e.sequence),'Sequence '+e.sequence+' · '+e.actor+' · project '+e.payload.revision.slice(0,12)]));
 $('loadArtifact').disabled=!a;$('downloadArtifact').disabled=!a;$('compareArtifactHistory').disabled=!a;
}
function renderArtifacts(role){
 const list=workflow.artifacts??[];
 setOptions('sharedArtifact',list.map(a=>[a.artifactId,a.artifactId+' · '+a.kind+' · '+a.sha256.slice(0,12)+(a.revision===remote.sha256?'':' · historical')]));
 $('queueArtifact').disabled=!['contributor','administrator'].includes(role);
 const selected=list.find(a=>a.artifactId===artifactBase?.id);
 show('artifactBase',artifactBase?'Draft base: '+artifactBase.id+' · '+(artifactBase.sha??'new document')+
  (selected&&selected.sha256!==artifactBase.sha?' · shared version changed':'')+
  (artifactBase.revision!==remote.sha256?' · project revision changed':''):'No document base selected. Start a new draft or load a shared version.');
 renderArtifactHistory();
}
function artifactRole(){return workflow.members.find(m=>m.subject===scope.subject)?.role;}
function selectArtifactBase(a,revision=a.revision){
 artifactBase={id:a.artifactId,kind:a.kind,sha:a.sha256,revision};
 $('artifactId').value=a.artifactId;$('artifactKind').value=a.kind;
}
$('sharedArtifact').addEventListener('change',renderArtifactHistory);
$('loadArtifact').onclick=run(async()=>{
 const a=selectedArtifact();if(!a)throw Error('Select a shared document');
 if($('artifactText').value&&!confirm('Replace the local document draft with the selected shared version?'))return;
 selectArtifactBase(a);$('artifactText').value=a.text;renderArtifacts(artifactRole());
 status('Shared version loaded locally. No publication performed.');
});
$('newArtifact').onclick=run(async()=>{
 const id=$('artifactId').value.trim(),kind=$('artifactKind').value;
 if(!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/.test(id))throw Error('Enter a valid new artifact identifier');
 if(workflow.artifacts.some(a=>a.artifactId===id))throw Error('Artifact exists; load its shared version instead');
 artifactBase={id,kind,sha:null,revision:remote.sha256};renderArtifacts(artifactRole());
});
$('artifactFile').onchange=run(async()=>{
 const file=$('artifactFile').files[0];$('artifactFile').value='';
 if(!file||file.size>128000)throw Error('Choose a local document no larger than 128 KB');
 if($('artifactText').value&&!confirm('Replace the local document draft with this file?'))return;
 $('artifactText').value=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());status('Document imported locally. Nothing transmitted.');
});
$('compareArtifact').onclick=run(async()=>{
 const a=workflow.artifacts.find(x=>x.artifactId===$('artifactId').value.trim());
 show('artifactDiff',compareDocuments($('artifactKind').value,a?.text??'',$('artifactText').value));
});
$('adoptArtifact').onclick=run(async()=>{
 const a=workflow.artifacts.find(x=>x.artifactId===$('artifactId').value.trim());
 if(!a)throw Error('Select an existing artifact');
 if(!confirm('Adopt the latest shared document digest and project revision without changing the draft text? Review comparison first.'))return;
 selectArtifactBase(a,remote.sha256);renderArtifacts(artifactRole());status('Document base explicitly updated; draft retained.');
});
$('queueArtifact').onclick=run(async()=>{
 const artifactId=$('artifactId').value.trim(),kind=$('artifactKind').value,text=$('artifactText').value;
 if(!artifactBase||artifactBase.id!==artifactId||artifactBase.kind!==kind||artifactBase.revision!==remote.sha256)
  throw Error('Load or explicitly establish the document base for the current project revision');
 if(new TextEncoder().encode(text).length>128000)throw Error('Document exceeds 128 KB');
 if(kind==='requirements')importDraftJSON(text);
 outbox.enqueue('event',{request:{operationId:opId(),expectedSequence:nextSequence(),type:'artifact-publish',
  payload:{artifactId,kind,revision:artifactBase.revision,expectedSha256:artifactBase.sha,text}}});
 status('Document queued for explicit submission; no source or requirements data sent.');
});
$('downloadArtifact').onclick=run(async()=>{
 const a=selectedArtifact();if(!a)throw Error('Select a shared document');
 if(confirm('Export this shared engineering document to a local file? Protect the copy.'))
  download(a.artifactId+(a.kind==='requirements'?'.json':'.txt'),a.text);
});
$('compareArtifactHistory').onclick=run(async()=>{
 const a=selectedArtifact(),event=workflow.activity.find(e=>e.type==='artifact-publish'&&
  e.sequence===Number($('artifactHistory').value)&&e.payload.artifactId===a?.artifactId);
 if(!a||!event)throw Error('Select a retained document version');
 show('artifactDiff',compareDocuments(a.kind,event.payload.text,a.text));
});

function compareDocuments(kind,before,after){
 const lines=lineChange(before,after);
 if(kind!=='requirements'||!before)return {lines};
 return {requirements:compareDraft(importDraftJSON(before),importDraftJSON(after)),lines};
}

$('registryImport').onchange=()=>{registryReadEpoch++;registryPreview=null;$('registryQueue').disabled=true;show('registryStatus','Select preview before submitting.');};
$('registryPreview').onclick=run(async()=>{
 if(!client||!scope||!workflow||!remote||workflow.members.find(m=>m.subject===scope.subject)?.role!=='administrator')throw Error('Administrator required');
 registryPreview=null;$('registryQueue').disabled=true;
 const attempt=++registryReadEpoch,owner=scope,revision=remote.sha256,sequence=workflow.sequence,file=$('registryImport').files[0];if(!file||file.size>MAX_REGISTRY_BYTES)throw Error('Choose a bounded portable registry');
 const incoming=parseAssetRegistry(await file.text()).document();
 if(attempt!==registryReadEpoch||scope!==owner||remote.sha256!==revision||workflow.sequence!==sequence)return;
 if(incoming.bindings.length>128||!incoming.bindings.length||new TextEncoder().encode(JSON.stringify(incoming)).length>128000)throw Error('Submit at most 128 associations and 128,000 UTF-8 bytes per merge');
 const review=mergeAssetRegistries(workflow.assetRegistry,incoming);
 registryPreview={revision:remote.sha256,sequence:workflow.sequence,registry:incoming};
 $('registryQueue').disabled=false;show('registryStatus',review.added+' new associations; '+review.repeated+' identical associations. Queue only after reviewing the source file.');
});
$('registryQueue').onclick=run(async()=>{
 if(!registryPreview||registryPreview.revision!==remote.sha256||registryPreview.sequence!==workflow.sequence||workflow.members.find(m=>m.subject===scope.subject)?.role!=='administrator')throw Error('Current administrator preview required');
 if(outbox.list().length)throw Error('Submit or discard queued operations before a registry merge');
 if(!confirm('Queue these explicit asset associations for submission to the authorized project?'))return;
 const {revision,registry}=registryPreview;
 outbox.enqueue('event',{request:{operationId:opId(),expectedSequence:workflow.sequence,type:'asset-registry-merge',payload:{revision,registry}}});
 registryPreview=null;$('registryQueue').disabled=true;show('registryStatus','Registry merge queued; submit the outbox explicitly.');
});
$('registryExport').onclick=run(async()=>{
 if(!workflow?.assetRegistry)throw Error('Shared registry unavailable');
 if(!confirm('Export shared engineering asset associations to a local file?'))return;
 download('zarc-twin-asset-registry.json',createAssetRegistry(workflow.assetRegistry).exportText());
});
