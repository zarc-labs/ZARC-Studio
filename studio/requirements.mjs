/* New local project requirement editor; no controlled baseline mutation. */
import {newDraft,changeDraft,importDraftJSON,exportDraftCSV,draftReport} from '../requirements/draft-model.mjs';
export function mountDraft($,{notify,download,table,button}){
 let draft=newDraft(),dirty=false,editing=null,epoch=0;const guard=async fn=>{try{await fn();}catch(e){notify(e.message);}};
 function reset(){editing=null;$('draftId').value='';$('draftId').readOnly=false;$('draftStatement').value='';$('draftAcceptance').value='';$('draftLinks').value='[]';$('draftParent').value='';}
 function render(){const p=draft.state==='DRAFT';$('draftState').textContent='Local '+draft.state+' · revision '+draft.revision+' · '+draft.records.length+' requirements';$('draftApply').disabled=!p;$('draftSubmit').disabled=!p||!draft.records.length;$('draftFreeze').disabled=draft.state!=='IN_REVIEW';$('draftReopen').disabled=p;
  const old=$('draftParent').value;$('draftParent').replaceChildren(new Option('No parent',''),...draft.records.filter(r=>r.id!==editing).map(r=>new Option(r.id,r.id)));if([...$('draftParent').options].some(o=>o.value===old))$('draftParent').value=old;
  table($('draftRows'),['ID','Kind','Statement','Parent','Action'],draft.records.slice(0,500).map(r=>[r.id,r.kind,r.statement,r.parent??'None',button(p?'Edit':'Inspect',()=>{editing=r.id;$('draftId').value=r.id;$('draftId').readOnly=true;$('draftKind').value=r.kind;$('draftStatement').value=r.statement;$('draftAcceptance').value=r.acceptance;$('draftLinks').value=JSON.stringify(r.links,null,2);render();$('draftParent').value=r.parent??'';})]));
  $('draftReport').textContent=JSON.stringify(draftReport(draft),null,2);}
 function change(action){draft=changeDraft(draft,action);dirty=true;render();}
 $('draftForm').onsubmit=e=>{e.preventDefault();guard(()=>{const r={id:$('draftId').value.trim(),kind:$('draftKind').value,statement:$('draftStatement').value.trim(),acceptance:$('draftAcceptance').value.trim(),parent:$('draftParent').value||null,links:JSON.parse($('draftLinks').value)};change(editing?{type:'edit',id:editing,record:r}:{type:'add',record:r});reset();render();});};
 $('draftClear').onclick=()=>{reset();render();};$('draftNew').onclick=()=>{if(dirty&&!confirm('Replace unsaved local draft?'))return;draft=newDraft();dirty=false;epoch++;reset();render();};
 $('draftImport').onchange=()=>{const f=$('draftImport').files[0];$('draftImport').value='';const attempt=++epoch;if(!f)return;guard(async()=>{if(f.size>8000000)throw Error('Draft exceeds import limit.');const next=importDraftJSON(await f.text());if(attempt!==epoch)return;if(dirty&&!confirm('Replace unsaved local draft?'))return;draft=next;dirty=false;reset();render();});};
 $('draftExport').onclick=()=>{download('zarc-project-requirements.json',JSON.stringify(draft,null,2));dirty=false;};
 $('draftCsv').onclick=()=>guard(()=>download('zarc-project-requirements.csv',exportDraftCSV(draft),'text/csv'));
 $('draftSubmit').onclick=()=>guard(()=>{change({type:'submit'});reset();render();});
 $('draftFreeze').onclick=()=>guard(()=>{if(!confirm('Freeze this local review revision only? This is not controlled product approval.'))return;change({type:'freeze',reviewer:$('draftReviewer').value.trim(),reason:$('draftReason').value.trim()});reset();render();});
 $('draftReopen').onclick=()=>guard(()=>{change({type:'reopen'});reset();render();});render();return {dirty:()=>dirty};
}