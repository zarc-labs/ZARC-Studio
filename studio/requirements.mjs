// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* New local project requirement editor; no controlled baseline mutation. */
import {newDraft,changeDraft,importDraftJSON,exportDraftCSV,draftReport,validateDraft,importDraftCSV,impactDraft,historicalDraft,compareDraft} from '../requirements/draft-model.mjs';
import {importReqIF,exportReqIF} from '../requirements/reqif.mjs';
import {openDraftStore} from '../requirements/draft-store.mjs';
export function mountDraft($,{t,notify,download,table,button,projectScope=null,sourceDocuments=null}){
 let draft=newDraft(),dirty=false,formDirty=false,editing=null,epoch=0,storageBusy=false,storage=null,storageToken=null,loadedSlot=null,scopedContext=null;const projectSlot=$('draftProjectSlot');const fields=['draftId','draftKind','draftParent','draftStatement','draftAcceptance','draftLinks'];const guard=async fn=>{try{await fn();}catch(e){notify(e.message);}};
 const architectureTarget=$('draftArchitectureTarget'),architectureAdd=$('draftArchitectureAdd'),architectureStatus=$('draftArchitectureStatus');
 let architectureContext=null,architectureTargets=[];
 function clearArchitectureTargets(){
  architectureContext=null;architectureTargets=[];architectureTarget?.replaceChildren();
  if(architectureTarget)architectureTarget.disabled=true;if(architectureAdd)architectureAdd.disabled=true;
  if(architectureStatus)architectureStatus.textContent='Refresh the current configuration targets.';
 }
 function appendDraftLink(kind,target){
  if(storageBusy||draft.state!=='DRAFT')throw Error('Only an editable local draft can receive links.');
  const field=$('draftLinks'),links=JSON.parse(field.value);
  if(!Array.isArray(links)||links.length>=1000||links.some(l=>!l||typeof l.kind!=='string'||typeof l.target!=='string'))throw Error('Resolve invalid or excessive draft links first.');
  if(links.some(l=>l.kind===kind&&l.target===target))throw Error('Link already present.');
  if(typeof target!=='string'||!target||target.length>512)throw Error('Invalid link target.');
  field.value=JSON.stringify([...links,{kind,target}],null,2);field.dispatchEvent(new Event('input'));
 }
 function architectureInventory(context){
  if(!context||typeof context.configuration!=='string')throw Error('Active configuration unavailable.');
  const p=JSON.parse(context.configuration);
  if(!Array.isArray(p.ecus)||!Array.isArray(p.services))throw Error('Invalid architecture snapshot.');
  return [...p.ecus.map(e=>({target:'ecu:'+e.id,label:'ECU · '+e.name+' ('+e.id+')'})),...p.services.map(e=>({target:'service:'+e.id,label:'Service · '+e.name+' ('+e.id+')'}))];
 }
 $('draftArchitectureRefresh').onclick=()=>guard(()=>{
  clearArchitectureTargets();architectureContext=projectScope?.();architectureTargets=architectureInventory(architectureContext);
  architectureTarget.replaceChildren(...architectureTargets.map((r,i)=>new Option(r.label,String(i))));
  architectureTarget.disabled=!architectureTargets.length;architectureAdd.disabled=!architectureTargets.length||draft.state!=='DRAFT'||storageBusy;
  architectureStatus.textContent=architectureTargets.length+' declared ECU/service targets; no implementation or acceptance inferred.';
 });
 architectureAdd.onclick=()=>guard(()=>{
  const item=architectureTargets[Number(architectureTarget.value)],kind=$('draftArchitectureKind').value;
  if(!item||!scopeMatches(architectureContext)||!['architecture','allocation'].includes(kind))throw Error('Configuration or target changed; refresh the inventory.');
  appendDraftLink(kind,item.target);architectureStatus.textContent='Pending '+kind+' link to '+item.target+'. Submit the requirement to retain it.';
 });
 const sourceTarget=$('draftSourceTarget'),sourceAdd=$('draftSourceAdd'),sourceStatus=$('draftSourceStatus');
 let sourceContext=null,sourceInventory=[];
 const sha256Bytes=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
 const sha256Text=text=>sha256Bytes(new TextEncoder().encode(text));
 function clearSourceInventory(){
  sourceContext=null;sourceInventory=[];sourceTarget?.replaceChildren();
  if(sourceTarget)sourceTarget.disabled=true;if(sourceAdd)sourceAdd.disabled=true;
  if(sourceStatus)sourceStatus.textContent='Refresh the open source document inventory.';
 }
 function inspectSourceDocuments(){
  const docs=sourceDocuments?.();if(!Array.isArray(docs)||docs.length>32)throw Error('Local source inventory unavailable.');
  const encoder=new TextEncoder(),names=new Set();let total=0;
  return docs.map(d=>{
   if(typeof d.name!=='string'||!d.name.trim()||d.name.length>100||/[\\/]/.test(d.name)||/[\u0000-\u001f\u007f]/.test(d.name)||names.has(d.name)||typeof d.text!=='string'||d.text.length>1000000)throw Error('Resolve invalid or duplicate source document names.');
   const bytes=encoder.encode(d.text);if(bytes.length>1000000||(total+=bytes.length)>2000000)throw Error('Source inventory exceeds text budget.');
   names.add(d.name);return {name:d.name,text:d.text};
  });
 }
 $('draftSourceRefresh').onclick=()=>guard(()=>{
  clearSourceInventory();sourceContext=projectScope?.();sourceInventory=inspectSourceDocuments();
  sourceTarget.replaceChildren(...sourceInventory.map((d,i)=>new Option(d.name,String(i))));
  sourceTarget.disabled=!sourceInventory.length;storageControls();
  sourceStatus.textContent=sourceInventory.length+' open scratch documents. Exact digest calculated only when adding a link.';
 });
 sourceAdd.onclick=()=>guard(async()=>{
  const index=Number(sourceTarget.value),doc=sourceInventory[index],context=sourceContext,attempt=epoch,before=editorStamp();
  if(!doc||storageBusy||draft.state!=='DRAFT'||!scopeMatches(context))throw Error('Refresh source inventory before adding a link.');
  const hash=await sha256Text(doc.text),current=inspectSourceDocuments();
  if(epoch!==attempt||!scopeMatches(context)||editorStamp()!==before||sourceInventory[index]!==doc||sourceTarget.value!==String(index)||current[index]?.name!==doc.name||current[index]?.text!==doc.text)throw Error('Source or requirement form changed; refresh and retry.');
  appendDraftLink('source','local-source:'+hash+':'+doc.name);
  sourceStatus.textContent='Pending exact source reference · '+doc.name+' · '+hash.slice(0,12)+'. Submit the requirement to retain it.';
 });
 const verificationFile=$('draftVerificationFile'),verificationTest=$('draftVerificationTest'),verificationAddTest=$('draftVerificationAddTest'),verificationStatus=$('draftVerificationStatus');
 let evidenceReadGeneration=0;
 function clearVerificationInput(){
  evidenceReadGeneration++;verificationFile.value='';verificationTest.value='';
  verificationStatus.textContent='No evidence file inspected.';
 }
 verificationAddTest.onclick=()=>guard(()=>{
  const id=verificationTest.value.trim();
  if(!/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(id))throw Error('Enter a bounded declared test identifier.');
  appendDraftLink('test',id);verificationStatus.textContent='Pending declared test link '+id+' · execution and acceptance NOT RUN.';
 });
 verificationFile.onchange=()=>guard(async()=>{
  const file=verificationFile.files?.[0];verificationFile.value='';if(!file)return;
  if(storageBusy||draft.state!=='DRAFT')throw Error('Open an editable local requirement first.');
  if(!Number.isSafeInteger(file.size)||file.size<1||file.size>16000000||typeof file.name!=='string'||!file.name.trim()||file.name.length>150||/[\\/]/.test(file.name)||/[\u0000-\u001f\u007f]/.test(file.name))throw Error('Choose a named local evidence file up to 16 MB.');
  const context=projectScope?.(),attempt=epoch,before=editorStamp(),read=++evidenceReadGeneration;
  if(!context)throw Error('Active project configuration required.');
  verificationStatus.textContent='Reading selected file for local digest only.';
  const bytes=await file.arrayBuffer();
  if(bytes.byteLength!==file.size)throw Error('File size changed during read.');
  const hash=await sha256Bytes(bytes);
  if(read!==evidenceReadGeneration||epoch!==attempt||!scopeMatches(context)||editorStamp()!==before||storageBusy||draft.state!=='DRAFT')throw Error('Project or requirement changed during evidence inspection; select again.');
  appendDraftLink('evidence','local-file:'+hash+':'+file.size+':'+file.name);
  verificationStatus.textContent='Pending file reference · '+file.name+' · '+file.size+' bytes · SHA-256 '+hash+'. Evidence contents and acceptance NOT VERIFIED. Submit requirement to retain link.';
 });
 const exchangeApply=$('draftExchangeApply'),exchangeCancel=$('draftExchangeCancel'),exchangeStatus=$('draftExchangeStatus'),exchangePreview=$('draftExchangePreview'),scopedReqif=$('draftScopedReqif');
 let stagedExchange=null;
 function clearExchangePreview(message='No exchange preview retained.'){
  stagedExchange=null;exchangePreview.textContent='';exchangeStatus.textContent=message;
  exchangeApply.disabled=true;exchangeCancel.disabled=true;
 }
 const coverageRefresh=$('draftCoverageRefresh'),coverageFilter=$('draftCoverageFilter'),coverageExport=$('draftCoverageExport'),coverageStatus=$('draftCoverageStatus'),coverageRows=$('draftCoverageRows'),coverageSummary=$('draftCoverageSummary'),coverageImpactRoot=$('draftCoverageImpactRoot'),coverageImpact=$('draftCoverageImpact'),coverageImpactReport=$('draftCoverageImpactReport');
 let coverageSnapshot=null,coverageSequence=0;
 function clearCoverage(message='Refresh coverage for the current project and draft.'){
  coverageSequence++;coverageSnapshot=null;coverageRows.replaceChildren();coverageSummary.textContent='';coverageImpactReport.textContent='';coverageImpactRoot.replaceChildren();coverageImpactRoot.disabled=true;coverageImpact.disabled=true;coverageExport.disabled=true;coverageStatus.textContent=message;
 }
 function currentCoverage(){
  const p=coverageSnapshot;if(!p||!scopeMatches(p.context)||JSON.stringify(draft)!==p.draftText)return false;
  try{return JSON.stringify(inspectSourceDocuments())===p.sourcesText;}catch{return false;}
 }
 function renderCoverage(){
  if(!currentCoverage()){clearCoverage('Coverage snapshot is stale; refresh before inspection.');return;}
  const report=coverageSnapshot.report,filter=coverageFilter.value;
  const rows=report.requirements.filter(r=>filter==='all'||filter==='gap'&&r.missing.length>0||filter==='unresolved'&&r.unresolved.length>0||filter==='evidence'&&r.declared.evidence>0);
  table(coverageRows,[t('requirement'),'Architecture / allocation resolved','Source digest matches','Test references','Evidence references','Missing links','Unresolved targets'],rows.slice(0,500).map(r=>[r.id,r.architectureResolved,r.sourceMatched,r.declared.test,r.declared.evidence,r.missing.join(', ')||'None',r.unresolved.length]));
  coverageStatus.textContent=rows.length+' matching requirements · first 500 displayed · acceptance NOT RUN.';
 }
 coverageRefresh.onclick=()=>guard(async()=>{
  clearCoverage();if(storageBusy)throw Error('Finish the draft storage operation first.');
  const context=projectScope?.(),attempt=epoch,sequence=coverageSequence,draftText=JSON.stringify(draft),sources=inspectSourceDocuments(),sourcesText=JSON.stringify(sources);
  if(!context)throw Error('Active project configuration required.');
  const snapshot=JSON.parse(draftText);validateDraft(snapshot);
  const knownArchitecture=new Set(architectureInventory(context).map(x=>x.target)),knownSources=new Set();
  for(const d of sources)knownSources.add('local-source:'+await sha256Text(d.text)+':'+d.name);
  const configurationSha256=await sha256Text(context.configuration);
  if(attempt!==epoch||sequence!==coverageSequence||storageBusy||!scopeMatches(context)||JSON.stringify(draft)!==draftText||JSON.stringify(inspectSourceDocuments())!==sourcesText)throw Error('Project, source or requirements changed while deriving coverage.');
  const kinds=['architecture','allocation','source','test','evidence'];
  let linkCount=0;const requirements=snapshot.records.map(r=>{
   const declared=Object.fromEntries(kinds.map(k=>[k,0])),unresolved=[];let architectureResolved=0,sourceMatched=0;
   for(const link of r.links){
    if(++linkCount>200000)throw Error('Trace dashboard exceeds link budget.');
    if(Object.hasOwn(declared,link.kind))declared[link.kind]++;
    if(link.kind==='architecture'||link.kind==='allocation'){
     if(knownArchitecture.has(link.target))architectureResolved++;else unresolved.push({...link,state:'UNRESOLVED_CURRENT_ARCHITECTURE'});
    }else if(link.kind==='source'){
     if(knownSources.has(link.target))sourceMatched++;else unresolved.push({...link,state:'NO_EXACT_CURRENT_LOCAL_SOURCE_MATCH'});
    }
   }
   const missing=kinds.filter(k=>declared[k]===0);
   return {id:r.id,kind:r.kind,declared,architectureResolved,sourceMatched,missing,unresolved,verification:'NOT RUN',acceptance:'NOT RUN'};
  });
  const summary={records:requirements.length,declaredCoverage:Object.fromEntries(kinds.map(k=>[k,requirements.filter(r=>r.declared[k]>0).length])),withResolvedArchitecture:requirements.filter(r=>r.architectureResolved>0).length,withMatchedLocalSource:requirements.filter(r=>r.sourceMatched>0).length,withMissingLinks:requirements.filter(r=>r.missing.length>0).length,withUnresolvedTargets:requirements.filter(r=>r.unresolved.length>0).length,verifiedEvidence:'NOT VERIFIED',acceptance:'NOT RUN'};
  const report={schema:'zarc.studio.project-trace-coverage/1',scope:'LOCAL_DECLARED_TRACE_SNAPSHOT',configurationSha256,draftRevision:snapshot.revision,draftState:snapshot.state,summary,requirements,note:'All gap categories are review prompts, not universal obligations. Test/evidence counts are declared references only. No controlled-baseline or external evidence verification.'};
  coverageSnapshot={context,draftText,sourcesText,report};
  coverageSummary.textContent=JSON.stringify(summary,null,2);coverageImpactRoot.replaceChildren(...requirements.map(r=>new Option(r.id,r.id)));coverageImpactRoot.disabled=!requirements.length;coverageImpact.disabled=!requirements.length;coverageExport.disabled=false;renderCoverage();
 });
 coverageFilter.onchange=()=>guard(renderCoverage);
 coverageExport.onclick=()=>guard(()=>{
  if(!currentCoverage()){clearCoverage('Coverage snapshot stale.');throw Error('Refresh coverage before export.');}
  const report=coverageSnapshot.report;download('zarc-project-trace-coverage-r'+report.draftRevision+'.json',JSON.stringify(report,null,2),'application/json');
 });
 coverageImpact.onclick=()=>guard(()=>{
  if(!currentCoverage()){clearCoverage('Coverage snapshot stale.');throw Error('Refresh coverage before impact inspection.');}
  const result=impactDraft(JSON.parse(coverageSnapshot.draftText),coverageImpactRoot.value);
  const byId=new Map(coverageSnapshot.report.requirements.map(r=>[r.id,r]));
  coverageImpactReport.textContent=JSON.stringify({...result,traceSummary:[result.root,...result.affected].map(id=>byId.get(id)),scope:'DECLARED_DEPENDENCY_AND_HIERARCHY_ONLY',acceptance:'NOT RUN'},null,2);
 });
 function reset(){clearVerificationInput();formDirty=false;editing=null;$('draftId').value='';$('draftId').readOnly=false;$('draftStatement').value='';$('draftAcceptance').value='';$('draftLinks').value='[]';$('draftParent').value='';}
 function render(){if(coverageSnapshot&&JSON.stringify(draft)!==coverageSnapshot.draftText)clearCoverage('Draft changed; refresh coverage.');const p=draft.state==='DRAFT';$('draftState').textContent='Local '+draft.state+' · revision '+draft.revision+' · '+draft.records.length+' requirements';$('draftApply').disabled=!p;$('draftSubmit').disabled=!p||!draft.records.length;$('draftFreeze').disabled=draft.state!=='IN_REVIEW';$('draftReopen').disabled=p;
  const old=$('draftParent').value;$('draftParent').replaceChildren(new Option('No parent',''),...draft.records.filter(r=>r.id!==editing).map(r=>new Option(r.id,r.id)));if([...$('draftParent').options].some(o=>o.value===old))$('draftParent').value=old;
  table($('draftRows'),['ID',t('kind'),t('statement'),t('parent'),'Action'],draft.records.slice(0,500).map(r=>[r.id,r.kind,r.statement,r.parent??'None',button(p?'Edit':'Inspect',()=>{editing=r.id;$('draftId').value=r.id;$('draftId').readOnly=true;$('draftKind').value=r.kind;$('draftStatement').value=r.statement;$('draftAcceptance').value=r.acceptance;$('draftLinks').value=JSON.stringify(r.links,null,2);render();$('draftParent').value=r.parent??'';})]));
  $('draftReport').textContent=JSON.stringify(draftReport(draft),null,2);const fill=(id,rows)=>{const s=$(id),old=s.value;s.replaceChildren(...rows.map(([v,l])=>new Option(l,v)));if(rows.some(([v])=>v===old))s.value=old;s.disabled=!rows.length;};fill('reviewRequirement',draft.records.map(r=>[r.id,r.id]));fill('draftHistory',draft.history.map(h=>[String(h.revision),'Revision '+h.revision+' · '+h.state]));$('addComment').disabled=!draft.records.length||draft.state==='FROZEN';$('showImpact').disabled=!draft.records.length;$('draftDiff').disabled=$('draftHistoryExport').disabled=!draft.history.length;table($('draftComments'),[t('requirement'),t('author'),t('comment')],draft.comments.map(c=>[c.id,c.author,c.text]));storageControls();}
 function scopeMatches(context){
  if(!context)return true;
  const now=projectScope?.();return Boolean(now&&now.id===context.id&&now.configuration===context.configuration);
 }
 function storageControls(){
  coverageRefresh.disabled=storageBusy;coverageExport.disabled=storageBusy||!coverageSnapshot;coverageImpact.disabled=storageBusy||!coverageSnapshot||!coverageSnapshot.report.requirements.length;
  exchangeApply.disabled=storageBusy||!stagedExchange;exchangeCancel.disabled=storageBusy||!stagedExchange;scopedReqif.disabled=storageBusy||typeof projectScope!=='function';
  for(const control of [verificationFile,verificationTest,verificationAddTest])control.disabled=storageBusy||draft.state!=='DRAFT';
  if(sourceAdd)sourceAdd.disabled=storageBusy||draft.state!=='DRAFT'||!sourceInventory.length||!scopeMatches(sourceContext);
  if(architectureAdd)architectureAdd.disabled=storageBusy||draft.state!=='DRAFT'||!architectureTargets.length||!scopeMatches(architectureContext);
  for(const id of ['draftLoad','draftSlot'])$(id).disabled=storageBusy;
  if(projectSlot)projectSlot.disabled=storageBusy||typeof projectScope!=='function';
  $('draftSave').disabled=storageBusy||!storage||loadedSlot!==$('draftSlot').value.trim()||!scopeMatches(scopedContext);
  $('draftForget').disabled=$('draftSave').disabled||storageToken===null;
 }
 function detachStorage(){storage=null;storageToken=null;loadedSlot=null;scopedContext=null;$('draftStorageStatus').textContent='No slot loaded.';storageControls();}
 function change(action){if(storageBusy)throw Error(t('finishStorage'));draft=changeDraft(draft,action);dirty=true;render();}for(const id of fields)$(id).addEventListener('input',()=>{formDirty=true;});
 $('draftForm').onsubmit=e=>{e.preventDefault();guard(()=>{const r={id:$('draftId').value.trim(),kind:$('draftKind').value,statement:$('draftStatement').value.trim(),acceptance:$('draftAcceptance').value.trim(),parent:$('draftParent').value||null,links:JSON.parse($('draftLinks').value)};change(editing?{type:'edit',id:editing,record:r}:{type:'add',record:r});reset();render();});};
 $('draftClear').onclick=()=>{reset();render();};$('draftNew').onclick=()=>{if(storageBusy)return;if((dirty||formDirty)&&!confirm(t('confirmReplaceDraft')))return;draft=newDraft();dirty=false;epoch++;reset();render();};
 $('draftImport').onchange=()=>{if(storageBusy)return;const f=$('draftImport').files[0];$('draftImport').value='';const attempt=++epoch;if(!f)return;guard(async()=>{if(f.size>8000000)throw Error(t('draftImportLimit'));const next=importDraftJSON(await f.text());if(attempt!==epoch)return;if((dirty||formDirty)&&!confirm(t('confirmReplaceDraft')))return;draft=next;dirty=false;reset();render();});};
 $('draftExport').onclick=()=>{download('zarc-project-requirements.json',JSON.stringify(draft,null,2));dirty=false;};
 $('draftCsv').onclick=()=>guard(()=>download('zarc-project-requirements.csv',exportDraftCSV(draft),'text/csv'));
 $('draftReqif').onclick=()=>guard(()=>download('zarc-project-requirements.reqif',exportReqIF(draft),'application/xml'));
 $('draftExchange').onchange=()=>{
  const f=$('draftExchange').files?.[0];$('draftExchange').value='';if(!f||storageBusy)return;
  clearExchangePreview();const attempt=++epoch,context=projectScope?.(),before=editorStamp();
  guard(async()=>{
   if(!context||f.size<1||f.size>5000000)throw Error('Active configuration and exchange file up to 5 MB required.');
   const bytes=await f.arrayBuffer();if(bytes.byteLength!==f.size)throw Error('Exchange size changed.');
   const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes),format=f.name.toLowerCase().endsWith('.csv')?'CSV':'REQIF';
   const next=format==='CSV'?importDraftCSV(text):importReqIF(text),hash=await sha256Bytes(bytes);
   if(attempt!==epoch||storageBusy||!scopeMatches(context)||editorStamp()!==before)throw Error('Project or draft changed while inspecting exchange.');
   const comparison=compareDraft(draft,next);
   stagedExchange={next,context,before,attempt,hash,format};
   exchangePreview.textContent=JSON.stringify({format,sha256:hash,scope:'LOCAL_RECORD_EXCHANGE_ONLY',currentRevision:draft.revision,currentState:draft.state,currentRecords:draft.records.length,incomingRecords:next.records.length,changes:comparison,reviewHistoryRetained:false,existingHistoryEntries:draft.history.length,existingComments:draft.comments.length,acceptance:'NOT RUN'},null,2);
   exchangeStatus.textContent='Preview ready. Review record changes and export existing history before applying.';storageControls();
  });
 };
 exchangeCancel.onclick=()=>{clearExchangePreview();epoch++;};
 exchangeApply.onclick=()=>guard(()=>{
  const p=stagedExchange;
  if(storageBusy||!p||epoch!==p.attempt||!scopeMatches(p.context)||editorStamp()!==p.before){clearExchangePreview('Exchange preview stale; select the file again.');throw Error('Exchange preview no longer matches the current draft.');}
  if(!confirm('Replace this local requirements draft with the reviewed '+p.format+' records? Current local history, review state and unsubmitted form edits will be replaced. Export a full JSON draft first if needed.'))return;
  draft=p.next;dirty=true;epoch++;reset();detachStorage();clearExchangePreview('Reviewed exchange applied as a new local draft.');render();
 });
 scopedReqif.onclick=()=>guard(async()=>{
  const context=projectScope?.(),before=editorStamp(),attempt=epoch;if(!context||storageBusy)throw Error('Active project configuration required.');
  const xml=exportReqIF(draft),hash=await sha256Text(context.configuration);
  if(epoch!==attempt||!scopeMatches(context)||editorStamp()!==before)throw Error('Project or draft changed before export.');
  download('zarc-project-'+hash.slice(0,16)+'-r'+draft.revision+'.reqif',xml,'application/xml');
  exchangeStatus.textContent='Exported canonical ReqIF for configuration '+hash.slice(0,16)+'; digest in filename only, not a normative project identity.';
 });
 $('addComment').onclick=()=>guard(()=>{change({type:'comment',comment:{id:$('reviewRequirement').value,author:$('commentAuthor').value.trim(),text:$('commentText').value.trim()}});$('commentText').value='';});
 $('showImpact').onclick=()=>guard(()=>{$('draftInspection').textContent=JSON.stringify(impactDraft(draft,$('reviewRequirement').value),null,2);});
 $('draftDiff').onclick=()=>guard(()=>{$('draftInspection').textContent=JSON.stringify(compareDraft(historicalDraft(draft,Number($('draftHistory').value)),draft),null,2);});
 $('draftHistoryExport').onclick=()=>guard(()=>download('zarc-draft-revision-'+$('draftHistory').value+'.json',JSON.stringify(historicalDraft(draft,Number($('draftHistory').value)),null,2)));
 $('draftSlot').oninput=detachStorage;
 const storageRun=fn=>()=>guard(async()=>{if(storageBusy)return;storageBusy=true;epoch++;storageControls();try{await fn();}catch(e){$('draftStorageStatus').textContent=e.message;throw e;}finally{storageBusy=false;render();}});
 function editorStamp(){return JSON.stringify({draft,dirty,formDirty,editing,form:fields.map(id=>$(id).value)});}
 async function loadSlot(slot,context){
  const before=editorStamp(),attempt=epoch,database=context?'zarc-next-config-drafts-v1':'zarc-next-drafts-v1';
  const candidate=openDraftStore(globalThis.indexedDB,{slot,database}),loaded=await candidate.load();
  if(epoch!==attempt||!scopeMatches(context)||editorStamp()!==before)throw Error('Project or requirements changed while checking the slot; current draft retained.');
  if(loaded&&(dirty||formDirty)&&!confirm('Replace local draft with stored revision? Export unsaved work first.'))return;
  if(epoch!==attempt||!scopeMatches(context)||editorStamp()!==before)throw Error('Project or requirements changed before attachment.');
  if(loaded){draft=loaded.draft;dirty=false;reset();}
  storage=candidate;storageToken=loaded?.token??null;loadedSlot=slot;scopedContext=context;$('draftSlot').value=slot;
  $('draftStorageStatus').textContent=(context?'Configuration-scoped · ':'')+(loaded?'Loaded revision '+draft.revision:'Empty slot; explicit save is available.');
 }
 $('draftLoad').onclick=storageRun(async()=>{
  const slot=$('draftSlot').value.trim();if(!slot)throw Error(t('slotRequired'));
  if(scopedContext&&slot===loadedSlot){if(!scopeMatches(scopedContext))throw Error('Configuration changed; use current configuration draft.');await loadSlot(slot,scopedContext);return;}
  if(slot.startsWith('config-')&&/^config-[a-f0-9]{64}$/.test(slot))throw Error('Use Load/check current configuration draft for configuration-scoped slots.');
  await loadSlot(slot,null);
 });
 if(projectSlot)projectSlot.onclick=storageRun(async()=>{
  const context=projectScope?.();if(!context||typeof context.id!=='string'||typeof context.configuration!=='string'||!context.configuration)throw Error('Active project configuration required.');
  const attempt=epoch,before=editorStamp(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(context.configuration))),b=>b.toString(16).padStart(2,'0')).join('');
  if(epoch!==attempt||!scopeMatches(context)||editorStamp()!==before)throw Error('Project or draft changed during configuration identification.');
  await loadSlot('config-'+hash,{...context,hash});
 });
 $('draftSave').onclick=storageRun(async()=>{
  if(!storage||loadedSlot!==$('draftSlot').value.trim()||!scopeMatches(scopedContext))throw Error(t('loadSlotFirst'));
  const submitted=JSON.stringify(draft),target=storage,context=scopedContext,attempt=epoch,token=storageToken;
  const next=await target.save(JSON.parse(submitted),token);
  if(epoch!==attempt||storage!==target||!scopeMatches(context))throw Error('Save completed for the previous slot; current draft remains detached.');
  storageToken=next;if(JSON.stringify(draft)===submitted)dirty=false;
  $('draftStorageStatus').textContent=(context?'Configuration-scoped · ':'')+'Saved revision '+draft.revision+'; unsubmitted form changes are not persisted.';
 });
 $('draftForget').onclick=storageRun(async()=>{
  if(!storage||storageToken===null||!scopeMatches(scopedContext)||!confirm(t('confirmDeleteDraft')))return;
  const target=storage,context=scopedContext,attempt=epoch,token=storageToken;
  if(!scopeMatches(context))throw Error('Configuration changed before removal.');
  await target.remove(token);
  if(epoch!==attempt||storage!==target||!scopeMatches(context))throw Error('Previous slot removal completed; current draft remains detached.');
  storageToken=null;$('draftStorageStatus').textContent='Stored copy deleted. Current in-memory draft retained.';dirty=true;
 });
 $('draftSubmit').onclick=()=>guard(()=>{change({type:'submit'});reset();render();});
 $('draftFreeze').onclick=()=>guard(()=>{if(!confirm(t('confirmFreezeDraft')))return;change({type:'freeze',reviewer:$('draftReviewer').value.trim(),reason:$('draftReason').value.trim()});reset();render();});
 $('draftReopen').onclick=()=>guard(()=>{change({type:'reopen'});reset();render();});render();return {configurationChanged(){clearCoverage();clearExchangePreview();clearVerificationInput();clearSourceInventory();clearArchitectureTargets();if(scopedContext&&!scopeMatches(scopedContext)){epoch++;detachStorage();$('draftSlot').value='';$('draftStorageStatus').textContent='Configuration changed; local draft retained. Load/check current configuration before saving.';}},busy:()=>storageBusy,dirty:()=>dirty||formDirty,snapshot:()=>({draft:structuredClone(draft),dirty,formDirty,editing,form:Object.fromEntries(fields.map(id=>[id,$(id).value]))}),restore(value){epoch++;clearCoverage();clearExchangePreview();clearSourceInventory();clearArchitectureTargets();detachStorage();$('draftSlot').value='';$('draftInspection').textContent='';draft=value?validateDraft(structuredClone(value.draft)):newDraft();dirty=value?.dirty??false;reset();editing=value?.editing??null;render();for(const id of fields)if(typeof value?.form?.[id]==='string')$(id).value=value.form[id];$('draftId').readOnly=Boolean(editing);formDirty=value?.formDirty??false;}};
}