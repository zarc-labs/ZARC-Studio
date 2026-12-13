import {mountProjectEvidencePanel} from '../ui/runtime-client.mjs';
import {buildTrace,filterRows,exportCsv} from './trace-model.mjs';
import {buildApplicability} from './upstream-applicability.mjs';
const $=id=>document.getElementById(id);
const readBytes=async name=>{const response=await fetch(new URL('./'+name+'.json',import.meta.url));if(!response.ok)throw Error(name+': HTTP '+response.status);return new Uint8Array(await response.arrayBuffer())};
const cell=(tr,value)=>{const td=document.createElement('td');td.textContent=value;tr.append(td);return td};
const download=(name,body,type)=>{const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)};
let pinnedInventory=null;
try{
 const raw=await Promise.all(['register','trace','evidence','features','upstream-baseline'].map(readBytes));
 const records=raw.map(x=>JSON.parse(new TextDecoder().decode(x)));
 let applicability=null;
 try{applicability=await buildApplicability(raw[4],raw[0],JSON.parse(new TextDecoder().decode(await readBytes('upstream-applicability'))));$('applicabilityStatus').textContent='Candidate review: '+JSON.stringify(applicability.counts)+'; identity checked, not authenticated.';}catch(error){$('applicabilityStatus').textContent='Applicability unavailable: '+error.message;}
 const model=buildTrace(...records,applicability);pinnedInventory=validateInventory(records[4]);
 const c=model.counts;
 $('status').textContent=model.version+' | '+c.requirements+' Studio requirements; '+c.evidenceRecords+' evidence records; '+c.missingEvidence+' without evidence records; '+c.upstreamLinked+'/'+c.upstreamRequirements+' upstream requirements feature-linked; '+c.upstreamClausesLinked+'/'+c.upstreamClauses+' clauses feature-linked; upstream approval '+model.upstreamApproval+'; allocation '+model.upstreamAllocation;
 for(const d of [...new Set(model.rows.map(r=>r.domain))].sort()){const o=document.createElement('option');o.value=d;o.textContent=d;$('domain').append(o)}
 const current=()=>filterRows(model.rows,{query:$('query').value,domain:$('domain').value,gap:$('gap').value});
 const render=()=>{
  const rows=current();$('count').textContent=rows.length+' of '+c.requirements+' requirements';$('rows').replaceChildren();$('details').textContent='Select a requirement to inspect its evidence and links.';
  for(const r of rows){const tr=document.createElement('tr');const td=cell(tr,'');const b=document.createElement('button');b.textContent=r.id;b.addEventListener('click',()=>{$('details').textContent=JSON.stringify(r,null,2)});td.append(b);cell(tr,r.domain);cell(tr,r.status+' / '+r.recordedEvidence);cell(tr,r.verificationId);cell(tr,[...r.featureIds,...r.gaps].join(', ')||'—');$('rows').append(tr)}
 };
 for(const r of model.upstreamRows){const tr=document.createElement('tr');cell(tr,r.id+' ('+r.kind+')');cell(tr,r.featureIds.join(', ')||'—');cell(tr,r.disposition);const a=applicability?.byId.get(r.id);cell(tr,a?.disposition??'UNAVAILABLE');cell(tr,a?.studio_requirement_ids.join(', ')||'—');cell(tr,a?.rationale??'—');$('upstream').append(tr)}
 for(const id of ['query','domain','gap'])$(id).addEventListener('input',render);
 $('csv').addEventListener('click',()=>download('studio-trace.csv',exportCsv(current()),'text/csv;charset=utf-8'));
 $('json').addEventListener('click',()=>download('studio-trace.json',JSON.stringify({version:model.version,traceStatus:model.traceStatus,upstreamAllocation:model.upstreamAllocation,upstreamApproval:model.upstreamApproval,directApplicabilityState:model.directApplicability,rows:current(),upstreamRows:model.upstreamRows,fullRegisterReverse:model.reverse,directApplicability:applicability?{authority:applicability.authority,counts:applicability.counts,records:[...applicability.byId.values()],reverse:Object.fromEntries(applicability.reverse)}:null},null,2),'application/json'));
 $('controls').hidden=false;render();
}catch(error){$('status').textContent='Cannot load trace records: '+error.message}


import {openDraftStore} from './draft-store.mjs';
import {exportReqIF,importReqIF} from './reqif.mjs';
import {verifyArtifactSignature} from './artifact-signature.mjs';
import {newDraft,changeDraft,compareDraft,impactDraft,draftReport,importDraftJSON,exportDraftCSV,importDraftCSV,historicalDraft,projectTrace,validateInventory,compareInventories,verifyInventoryFile} from './draft-model.mjs';
let draft=newDraft();
const show=()=>{ const selected=$('draftRecords').value; $('draftState').textContent='Local project | revision '+draft.revision+' | '+draft.state+' | '+draft.records.length+' records (not owner approval)'; $('draftRecords').replaceChildren(); for(const r of projectTrace(draft,pinnedInventory).rows){const opt=document.createElement('option');opt.value=r.id;opt.textContent='—'.repeat(Math.min(r.depth,12))+' '+r.id+' · '+r.kind+' · '+r.statement.slice(0,80);$('draftRecords').append(opt)} if(draft.records.some(r=>r.id===selected))$('draftRecords').value=selected; $('draftReport').textContent=JSON.stringify(draftReport(draft),null,2); renderProjectTrace(); };
const perform=fn=>{try{fn();$('draftError').textContent='';show()}catch(e){$('draftError').textContent=e.message}};
const dispatch=action=>perform(()=>{draft=changeDraft(draft,action)});
$('draftRecords').addEventListener('change',()=>{const r=draft.records.find(r=>r.id===$('draftRecords').value);if(r)$('record').value=JSON.stringify(r,null,2)});
$('addRecord').onclick=()=>perform(()=>{draft=changeDraft(draft,{type:'add',record:JSON.parse($('record').value)})});
$('editRecord').onclick=()=>perform(()=>{draft=changeDraft(draft,{type:'edit',id:$('draftRecords').value,record:JSON.parse($('record').value)})});
$('comment').onclick=()=>dispatch({type:'comment',comment:{id:$('draftRecords').value,author:$('reviewer').value,text:$('reviewText').value}});
$('submitDraft').onclick=()=>dispatch({type:'submit'});
$('freezeDraft').onclick=()=>dispatch({type:'freeze',reviewer:$('reviewer').value,reason:$('reviewText').value});
$('reopenDraft').onclick=()=>dispatch({type:'reopen'});
$('impact').onclick=()=>{try{$('draftAnalysis').textContent=JSON.stringify(impactDraft(draft,$('draftRecords').value),null,2)}catch(e){$('draftError').textContent=e.message}};
$('compare').onclick=()=>{try{$('draftAnalysis').textContent=JSON.stringify(compareDraft(historicalDraft(draft,Number($('revision').value)),draft),null,2)}catch(e){$('draftError').textContent=e.message}};
$('exportDraft').onclick=()=>download('project-requirements.json',JSON.stringify(draft,null,2),'application/json');
$('exportDraftCSV').onclick=()=>download('project-requirements.csv',exportDraftCSV(draft),'text/csv;charset=utf-8');
$('importDraft').onchange=async()=>{const file=$('importDraft').files[0];if(!file)return;try{if(file.size>5000000)throw Error('File exceeds 5 MB');const data=await file.text();const ext=file.name.toLowerCase();const next=ext.endsWith('.csv')?importDraftCSV(data):ext.endsWith('.reqif')?importReqIF(data):importDraftJSON(data);if(confirm('Replace the current local project draft? Export it first to retain history.'))perform(()=>{draft=next})}catch(e){$('draftError').textContent=e.message}finally{$('importDraft').value=''}};
show();

$('exportReqIF').onclick=()=>perform(()=>download('project-requirements.reqif',exportReqIF(draft),'application/xml'));
$('verifySignature').onclick=async()=>{
 const status=$('signatureResult');status.textContent='Checking exact bytes…';
 try{
  const readFile=async(id,max)=>{const file=$(id).files[0];if(!file||file.size<1||file.size>max)throw Error('Invalid or missing '+id+' file');return new Uint8Array(await file.arrayBuffer())};
  const data=await readFile('signedArtifact',5000000),key=await readFile('signatureKey',8192),signature=await readFile('detachedSignature',8192);
  status.textContent=JSON.stringify(await verifyArtifactSignature(data,key,signature),null,2);
 }catch(e){status.textContent='Verification could not run: '+e.message}
};

let savedToken=null,storageBusy=false;
const storageAction=async work=>{
 if(storageBusy)return;
 storageBusy=true;
 for(const id of ['saveLocal','loadLocal','removeLocal'])$(id).disabled=true;
 try{await work(openDraftStore())}catch(error){$('storageStatus').textContent=error.message}
 finally{storageBusy=false;for(const id of ['saveLocal','loadLocal','removeLocal'])$(id).disabled=false}
};
$('saveLocal').onclick=()=>storageAction(async store=>{
 const snapshot=draft;
 savedToken=await store.save(snapshot,savedToken);
 $('storageStatus').textContent='Saved local revision '+snapshot.revision+(draft!==snapshot?' (newer unsaved edits exist)':'');
});
$('loadLocal').onclick=()=>storageAction(async store=>{
 const before=draft;
 const saved=await store.load();
 if(!saved){$('storageStatus').textContent='No saved local draft.';savedToken=null;return}
 if(draft!==before)throw Error('Project changed during local load; retry');
 if(!confirm('Replace the current in-memory project with the saved local draft? Export any unsaved changes first.'))return;
 draft=saved.draft;savedToken=saved.token;show();
 $('storageStatus').textContent='Loaded local revision '+draft.revision;
});
$('removeLocal').onclick=()=>storageAction(async store=>{
 if(!confirm('Remove the saved browser copy? The current in-memory project will not be deleted.'))return;
 await store.remove(savedToken);savedToken=null;$('storageStatus').textContent='Saved local copy removed.';
});

function currentProjectTrace(){return projectTrace(draft,pinnedInventory,{query:$('projectSearch').value,kind:$('projectKind').value,gap:$('projectGap').value})}
function renderProjectTrace(){
 const report=currentProjectTrace();$('projectTraceCount').textContent=report.rows.length+' of '+report.total+' records · '+report.baselineReferenceCheck;
 $('projectTraceRows').replaceChildren();for(const r of report.rows){const tr=document.createElement('tr');const td=cell(tr,'—'.repeat(Math.min(r.depth,12))+' ');const b=document.createElement('button');b.textContent=r.id;b.onclick=()=>{$('draftRecords').value=r.id;$('record').value=JSON.stringify(draft.records.find(x=>x.id===r.id),null,2);$('draftAnalysis').textContent=JSON.stringify(r,null,2)};td.append(b);cell(tr,r.kind);cell(tr,r.statement);cell(tr,r.links.map(l=>l.kind+': '+l.target).join('\n')||'—');cell(tr,r.dependents.join(', ')||'—');cell(tr,r.gaps.join(', ')||'—');$('projectTraceRows').append(tr)}
 $('reverseLinks').textContent=JSON.stringify(report.reverse,null,2);
}
for(const id of ['projectSearch','projectKind','projectGap'])$(id).addEventListener('input',renderProjectTrace);
$('exportProjectReport').onclick=()=>download('project-trace-report.json',JSON.stringify(currentProjectTrace(),null,2),'application/json');
$('compareBaseline').onchange=async()=>{try{if(!pinnedInventory)throw Error('Pinned inventory unavailable');const file=$('compareBaseline').files[0];if(!file)return;if(file.size>5000000)throw Error('Inventory exceeds 5 MB');$('baselineResult').textContent=JSON.stringify(compareInventories(pinnedInventory,JSON.parse(await file.text())),null,2)}catch(e){$('baselineResult').textContent=e.message}finally{$('compareBaseline').value=''}};
$('checkBaselineFile').onchange=async()=>{try{if(!pinnedInventory)throw Error('Pinned inventory unavailable');const file=$('checkBaselineFile').files[0];if(!file)return;if(file.size>32000000)throw Error('File exceeds 32 MB');$('baselineResult').textContent=JSON.stringify(await verifyInventoryFile(pinnedInventory,file.name,new Uint8Array(await file.arrayBuffer())),null,2)}catch(e){$('baselineResult').textContent=e.message}finally{$('checkBaselineFile').value=''}};

const projectAssociation=mountProjectEvidencePanel({elements:{token:$('associationToken'),load:$('associationLoad'),exportButton:$('associationExport'),status:$('associationStatus')},kind:'requirements-trace',payload:()=>({draft,trace:currentProjectTrace()})});
globalThis.addEventListener('pagehide',event=>{if(!event.persisted)projectAssociation.close()});
