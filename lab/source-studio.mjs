import {sourceLanguage,searchWorkspace,previewWorkspaceReplacement,applyWorkspaceReplacement,generateSource,bindCompilerDiagnostics,exportRecordedTrace,sourceTokens,sourceSymbols,sourceCompletions,formatSourceWhitespace,conflictMarkers,summarizeRecordedTrace} from '../core/source-workbench.mjs';
const $=id=>document.getElementById(id);
let documents=[],preview=null,epoch=0,diagnosticRows=[];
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
  $('source').disabled=!d;$('download').disabled=!d;for(const id of ['analyze','complete','format'])$(id).disabled=!d;$('highlight').replaceChildren();$('analysis-result').textContent='';
  $('source').value=d?.text??'';$('language').textContent=d?'Language: '+sourceLanguage(d.name):'No document';
}
function admit(next){
  searchWorkspace(next,'\u0000');
  documents=next;invalidate();clearDiagnosticBindings();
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
  try{const next=documents.map((d,j)=>j===i?{...d,text:$('source').value}:d);admit(next);$('highlight').replaceChildren();$('analysis-result').textContent='';report('Edited in memory')}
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
  documents=applyWorkspaceReplacement(documents,preview);invalidate();clearDiagnosticBindings();active();report('Replacement applied in memory');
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
function clearDiagnosticBindings(){
 diagnosticRows=[];$('diagnosticLocations').replaceChildren();$('diagnosticJump').disabled=true;
 $('diagnostic-result').textContent='Parse the retained log against the current imported document snapshot.';
}
$('log').addEventListener('input',clearDiagnosticBindings);
$('diagnostics').addEventListener('click',guard(()=>{
 clearDiagnosticBindings();
 diagnosticRows=bindCompilerDiagnostics(documents,$('log').value);
 $('diagnostic-result').textContent=JSON.stringify(diagnosticRows,null,2);
 $('diagnosticLocations').replaceChildren(...diagnosticRows.map((d,i)=>new Option(d.severity+' · '+d.file+':'+d.line+' · '+d.binding,String(i))));
 $('diagnosticJump').disabled=diagnosticRows[0]?.binding!=='line-only';
}));
$('diagnosticLocations').onchange=()=>{$('diagnosticJump').disabled=diagnosticRows[Number($('diagnosticLocations').value)]?.binding!=='line-only'};
$('diagnosticJump').onclick=guard(()=>{
 const d=diagnosticRows[Number($('diagnosticLocations').value)];
 if(!d||d.binding!=='line-only')throw Error('No exact imported line binding');
 $('documents').value=String(d.documentIndex);active();
 // Textarea values normalize CRLF to LF, unlike the retained source text.
 const original=documents[d.documentIndex].text;
 const start=original.slice(0,d.start).replace(/\r\n?/g,'\n').length;
 const end=original.slice(0,d.end).replace(/\r\n?/g,'\n').length;
 $('source').focus();$('source').setSelectionRange(start,end);
 report('Selected imported source line; retained log is not proof of a matching build revision.');
});
$('filter').addEventListener('click',guard(()=>{
  $('trace-result').textContent=exportRecordedTrace($('trace').value,$('clock').value,{kind:$('kind').value||null});
}));
show();

$('analyze').addEventListener('click',guard(()=>{
  const d=documents[Number($('documents').value)];if(!d)return;
  const language=sourceLanguage(d.name),tokens=sourceTokens(d.text,language),fragment=document.createDocumentFragment();
  let end=0;
  for(const token of tokens){
    fragment.append(document.createTextNode(d.text.slice(end,token.start)));
    const span=document.createElement('span');span.className='token-'+token.kind;span.textContent=token.value;
    fragment.append(span);end=token.end;
  }
  fragment.append(document.createTextNode(d.text.slice(end)));
  $('highlight').replaceChildren(fragment);
  $('analysis-result').textContent=JSON.stringify({symbols:sourceSymbols(d.text,language),conflicts:conflictMarkers(d.text)},null,2);
}));
$('complete').addEventListener('click',guard(()=>{
  const d=documents[Number($('documents').value)];if(!d)return;
  $('analysis-result').textContent=sourceCompletions(d.text,sourceLanguage(d.name),$('prefix').value).join('\n')||'No lexical suggestions';
}));
$('format').addEventListener('click',guard(()=>{
  const i=Number($('documents').value),d=documents[i];if(!d)return;
  if(!window.confirm('Trim trailing spaces and tabs? This is not a language-aware formatter.'))return;
  admit(documents.map((x,j)=>j===i?{...d,text:formatSourceWhitespace(d.text)}:x));active();report('Whitespace trimmed in memory');
}));
$('summary').addEventListener('click',guard(()=>{
  $('trace-summary').textContent=JSON.stringify(summarizeRecordedTrace($('trace').value,$('clock').value),null,2);
}));
