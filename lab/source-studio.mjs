import {sourceLanguage,searchWorkspace,previewWorkspaceReplacement,applyWorkspaceReplacement,generateSource,parseCompilerDiagnostics,exportRecordedTrace} from '../core/source-workbench.mjs';
const $=id=>document.getElementById(id);
let documents=[],preview=null,epoch=0;
const cap=2_000_000;
const invalidate=()=>{preview=null;$('apply').disabled=true};
function report(message){$('status').textContent=message}
function guard(fn){return async()=>{try{await fn()}catch(error){report(error.message)}}}
function show(index=0){
  $('documents').replaceChildren(...documents.map((d,i)=>new Option(d.name,String(i))));
  $('documents').value=String(Math.max(0,Math.min(index,documents.length-1)));
  active();
}
function active(){
  const d=documents[Number($('documents').value)];
  $('source').disabled=!d;$('download').disabled=!d;
  $('source').value=d?.text??'';$('language').textContent=d?'Language: '+sourceLanguage(d.name):'No document';
}
function admit(next){
  searchWorkspace(next,'\u0000');
  documents=next;invalidate();
}
$('files').addEventListener('change',guard(async()=>{
  const ticket=++epoch,files=Array.from($('files').files);
  if(!files.length)return;
  if(files.length>128||files.reduce((n,f)=>n+f.size,0)>cap)throw Error('Import exceeds limits');
  const staged=[];
  for(const file of files)staged.push({name:file.name,text:new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())});
  if(ticket!==epoch)return;
  // Import adds to the workspace and refuses duplicate names, never overwrites.
  admit([...documents,...staged]);show(documents.length-staged.length);report('Imported '+staged.length+' document(s)');
}));
$('documents').addEventListener('change',active);
$('source').addEventListener('input',()=>{
  const i=Number($('documents').value),old=documents[i];
  if(!old)return;
  try{const next=documents.map((d,j)=>j===i?{...d,text:$('source').value}:d);admit(next);report('Edited in memory')}
  catch(e){$('source').value=old.text;report(e.message)}
});
for(const id of ['needle','replacement'])$(id).addEventListener('input',invalidate);
$('search').addEventListener('click',guard(()=>{
  const rows=searchWorkspace(documents,$('needle').value);
  $('result').textContent=rows.map(d=>d.name+': '+d.matches.length+' match(es)').join('\n')||'No matches';
}));
$('preview').addEventListener('click',guard(()=>{
  invalidate();
  const next=previewWorkspaceReplacement(documents,$('needle').value,$('replacement').value);
  $('result').textContent=next.map(d=>d.name+': '+d.count+' replacement(s)').join('\n')||'No documents';
  if(next.some(d=>d.count)){preview=next;$('apply').disabled=false}
}));
$('apply').addEventListener('click',guard(()=>{
  if(!preview)throw Error('Preview required');
  documents=applyWorkspaceReplacement(documents,preview);invalidate();active();report('Replacement applied in memory');
}));
$('generate').addEventListener('click',guard(()=>{
  const g=generateSource($('template').value,$('name').value);
  admit([...documents,...Object.entries(g.files).map(([name,text])=>({name,text}))]);
  show(documents.length-Object.keys(g.files).length);report('Generated template '+g.template+' v'+g.templateVersion);
}));
$('download').addEventListener('click',guard(()=>{
  const d=documents[Number($('documents').value)];if(!d)return;
  const url=URL.createObjectURL(new Blob([d.text],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=d.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}));
$('diagnostics').addEventListener('click',guard(()=>{
  $('diagnostic-result').textContent=JSON.stringify(parseCompilerDiagnostics($('log').value),null,2);
}));
$('filter').addEventListener('click',guard(()=>{
  $('trace-result').textContent=exportRecordedTrace($('trace').value,$('clock').value,{kind:$('kind').value||null});
}));
show();
