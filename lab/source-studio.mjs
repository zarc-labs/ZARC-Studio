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

/* Native development is separate from the offline editor. The token stays in memory. */
let devToken=null,devScope=null,devBusy=false;
async function devRequest(path,payload){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),95000);
 try{
  const response=await fetch(path,{method:payload===undefined?'GET':'POST',headers:{Authorization:'Bearer '+devToken,...(payload===undefined?{}:{'Content-Type':'application/json'})},...(payload===undefined?{}:{body:JSON.stringify(payload)}),cache:'no-store',credentials:'omit',mode:'same-origin',redirect:'error',signal:controller.signal});
  if(!response.ok||!(response.headers.get('content-type')??'').startsWith('application/json'))throw Error('Native development refused or unavailable ('+response.status+')');
  const raw=await response.text();if(raw.length>65536)throw Error('Development result exceeds bound');
  return JSON.parse(raw);
 }finally{clearTimeout(timer)}
}
function devControls(){
 $('devConnect').disabled=devBusy;$('devToken').disabled=devBusy;
 $('devAction').disabled=devBusy||!devScope;$('devRun').disabled=devBusy||!devScope;
}
$('devConnect').onclick=guard(async()=>{
 if(devBusy)return;
 devBusy=true;devScope=null;devToken=$('devToken').value;$('devToken').value='';devControls();
 try{
  if(!/^[a-f0-9]{64}$/.test(devToken))throw Error('Enter the local operator token');
  const v=await devRequest('/api/v1/development');
  if(v.version!==1||!v.scope||!Array.isArray(v.actions)||!v.actions.length||!v.actions.every(a=>['symbols','compile','debug'].includes(a)))throw Error('Invalid development session');
  devScope=v.scope;$('devAction').replaceChildren(...v.actions.map(a=>new Option(a,a)));
  $('devStatus').textContent='Connected · pinned local source · '+v.scope.projectId;
 }catch(error){devScope=null;devToken=null;$('devStatus').textContent=error.message}
 finally{devBusy=false;devControls()}
});
$('devRun').onclick=guard(async()=>{
 if(devBusy||!devScope)return;
 const action=$('devAction').value;devBusy=true;devControls();$('devStatus').textContent='Actual local tool running…';
 try{
  const v=await devRequest('/api/v1/development/run',{...devScope,action});
  if(v.version!==1||v.action!==action||v.acceptance!=='NOT RUN'||!['COMPLETED','FAILED'].includes(v.state)||!(/^[a-f0-9]{64}$/.test(v.sourceSha256)))throw Error('Invalid native development result');
  $('devResult').textContent=JSON.stringify(v,null,2);$('devStatus').textContent=v.state+' · exact upstream source · acceptance NOT RUN';
  // A diagnostic is linked only to the same imported bytes, not a similarly named edit.
  if(typeof v.log==='string'&&action==='compile'){
   const doc=documents.find(d=>d.name==='core.c');
   if(doc&&globalThis.crypto?.subtle){
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(doc.text))),x=>x.toString(16).padStart(2,'0')).join('');
    if(hash===v.sourceSha256&&documents.includes(doc)){
     $('log').value=v.log;clearDiagnosticBindings();$('diagnostics').click();
    }
   }
  }
 }catch(error){$('devStatus').textContent=error.message+' · reconnect if project session changed'}
 finally{devBusy=false;devControls()}
});
