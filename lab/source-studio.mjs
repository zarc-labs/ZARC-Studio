import {mountProjectEvidencePanel,requestNativeDevelopment} from '../ui/runtime-client.mjs';
import {sourceLanguage,searchWorkspace,previewWorkspaceReplacement,applyWorkspaceReplacement,generateSource,bindCompilerDiagnostics,exportRecordedTrace,sourceTokens,sourceSymbols,sourceCompletions,formatSourceWhitespace,conflictMarkers,summarizeRecordedTrace} from '../core/source-workbench.mjs';
import {applySemanticRename} from '../core/semantic-rename.mjs';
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
  pendingRename=null;devControls();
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
  admit(applyWorkspaceReplacement(documents,preview));active();report('Replacement applied in memory');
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
let devToken=null,devScope=null,devBusy=false,devInventory=[],devLocations=[],debugState=null,debugAuthorized=false,pendingRename=null;
const semanticActions=new Set(['completion','definition','hover','references','diagnostics','rename-preview']);
const sourceDigest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('');
const devRequest=(path,payload)=>requestNativeDevelopment(devToken,path,payload);
function devControls(){
 $('devConnect').disabled=devBusy||Boolean(debugState);$('devToken').disabled=devBusy||Boolean(debugState);
 $('devAction').disabled=devBusy||!devScope;$('devRun').disabled=devBusy||!devScope||Boolean(debugState);
 $('devDocument').disabled=devBusy||!devScope||!devInventory.length;
 $('devApplyRename').disabled=devBusy||!pendingRename||Boolean(debugState);
 $('devLocation').disabled=devBusy||!devLocations.length;$('devJump').disabled=devBusy||!devLocations.length;
 $('interactiveDebug').hidden=!debugAuthorized;
 $('debugStart').disabled=devBusy||!debugAuthorized||Boolean(debugState);
 for(const id of ['debugBreak','debugDelete','debugNext','debugStep','debugContinue','debugVariables','debugStack','debugFrame'])$(id).disabled=devBusy||debugState!=='STOPPED';
 $('debugStop').disabled=devBusy||!debugState;
}
$('devConnect').onclick=guard(async()=>{
 if(devBusy)return;
 devBusy=true;devScope=null;pendingRename=null;retainedDevelopment=null;debugAuthorized=false;devInventory=[];devLocations=[];$('devDocument').replaceChildren();$('devLocation').replaceChildren();devToken=$('devToken').value;$('devToken').value='';devControls();
 try{
  if(!/^[a-f0-9]{64}$/.test(devToken))throw Error('Enter the local operator token');
  const v=await devRequest('/api/v1/development');
  if(v.version!==1||!v.scope||!Array.isArray(v.actions)||!v.actions.length||!v.actions.every(a=>['symbols','compile','debug','documents',...semanticActions].includes(a)))throw Error('Invalid development session');
  devScope=v.scope;debugAuthorized=v.interactiveDebug===true;$('devAction').replaceChildren(...v.actions.map(a=>new Option(a,a)));
  $('devStatus').textContent='Connected · pinned local source · '+v.scope.projectId;
 }catch(error){devScope=null;devToken=null;$('devStatus').textContent=error.message}
 finally{devBusy=false;devControls()}
});
$('devRun').onclick=guard(async()=>{
 if(devBusy||!devScope||debugState)return;
 const action=$('devAction').value;pendingRename=null;devBusy=true;devControls();$('devStatus').textContent='Actual local tool running…';
 try{
  let query,doc;
  if(semanticActions.has(action)){
   const selected=devInventory[Number($('devDocument').value)];doc=documents[Number($('documents').value)];
   if(!selected||!doc||!crypto.subtle||doc.name!==selected.document.split('/').pop()||await sourceDigest(doc.text)!==selected.sourceSha256||documents[Number($('documents').value)]!==doc)throw Error('Import and select the exact pinned source before a semantic query');
   const prefix=$('source').value.slice(0,$('source').selectionStart),lines=prefix.split('\n');
   query={document:selected.document,sourceSha256:selected.sourceSha256,line:lines.length-1,character:lines.at(-1).length,...(action==='rename-preview'?{newName:$('devRename').value.trim()}:{})};
  }
  const v=await devRequest('/api/v1/development/run',{...devScope,action,...(query?{query}:{})});
  if(query&&(documents[Number($('documents').value)]!==doc||v.sourceFile!==query.document||v.sourceSha256!==query.sourceSha256))throw Error('Semantic response no longer matches imported source');
  if(v.version!==1||v.action!==action||v.acceptance!=='NOT RUN'||!['COMPLETED','FAILED'].includes(v.state)||!(/^[a-f0-9]{64}$/.test(v.sourceSha256)))throw Error('Invalid native development result');
  devLocations=[];$('devLocation').replaceChildren();
  if(action==='documents'){
   if(!Array.isArray(v.documents)||v.documents.length>256||!v.documents.every(d=>typeof d.document==='string'&&/^[a-f0-9]{64}$/.test(d.sourceSha256)))throw Error('Invalid pinned source inventory');
   devInventory=v.documents;$('devDocument').replaceChildren(...devInventory.map((d,i)=>new Option(d.document,String(i))));
  }
  if((['definition','references'].includes(action)&&Array.isArray(v.locations))||action==='diagnostics'&&Array.isArray(v.diagnostics)||action==='rename-preview'&&Array.isArray(v.renamePreview)){
   devLocations=v.locations??v.diagnostics??v.renamePreview;$('devLocation').replaceChildren(...devLocations.map((d,i)=>new Option(d.document+':'+(d.line+1),String(i))));
  }
  if(action==='rename-preview'&&v.state==='COMPLETED'&&v.applied===false&&Array.isArray(v.renamePreview)&&v.renamePreview.length)pendingRename={report:v,identifier:query.newName,scope:devScope};
  retainedDevelopment=v;$('devResult').textContent=JSON.stringify(v,null,2);$('devStatus').textContent=v.state+' · exact upstream source · acceptance NOT RUN';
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

$('devRename').addEventListener('input',()=>{pendingRename=null;devControls()});
$('devApplyRename').onclick=guard(async()=>{
 if(devBusy||debugState||!pendingRename)return;
 const candidate=pendingRename,snapshot=documents;
 if(candidate.scope!==devScope||candidate.identifier!==$('devRename').value.trim())throw Error('Request a new semantic rename preview');
 if(!window.confirm('Apply the displayed semantic rename to all matching imported copies only?'))return;
 devBusy=true;devControls();
 try{
  const next=await applySemanticRename(snapshot,candidate.report,candidate.identifier,sourceDigest);
  if(documents!==snapshot||pendingRename!==candidate||devScope!==candidate.scope)throw Error('Workspace or preview changed during rename');
  const selected=Number($('documents').value);
  admit(next);retainedDevelopment=null;devLocations=[];$('devLocation').replaceChildren();show(selected);
  $('devStatus').textContent='Rename applied to imported copies only · download to retain · request fresh exact-source evidence before further semantic queries';
 }catch(error){$('devStatus').textContent=error.message}
 finally{devBusy=false;devControls()}
});

$('devJump').onclick=guard(async()=>{
 const loc=devLocations[Number($('devLocation').value)];
 if(!loc||!Number.isSafeInteger(loc.line)||!Number.isSafeInteger(loc.character))throw Error('No admitted definition');
 const doc=documents.find(d=>d.name===loc.document.split('/').pop());
 if(!doc||await sourceDigest(doc.text)!==loc.sourceSha256||!documents.includes(doc)||!devLocations.includes(loc))throw Error('Import the exact pinned definition source first');
 const lines=doc.text.replace(/\r\n?/g,'\n').split('\n');
 if(loc.line<0||loc.line>=lines.length||loc.character<0||loc.character>lines[loc.line].length)throw Error('Definition outside source');
 const offset=lines.slice(0,loc.line).reduce((n,line)=>n+line.length+1,0)+loc.character;
 $('documents').value=String(documents.indexOf(doc));active();$('source').focus();$('source').setSelectionRange(offset,offset);
 report('Selected exact pinned semantic definition');
});

for(const [id,action] of [['debugStart','start'],['debugBreak','break'],['debugDelete','delete'],['debugNext','next'],['debugStep','step'],['debugContinue','continue'],['debugVariables','variables'],['debugStack','stack'],['debugFrame','frame'],['debugStop','stop']]){
 $(id).onclick=guard(async()=>{
  if(devBusy||!devScope||!debugAuthorized)return;
  devBusy=true;devControls();$('debugStatus').textContent='Local debugger action running…';
  try{
   const parameter=action==='break'?Number($('debugLine').value):action==='delete'?Number($('debugNumber').value):action==='frame'?Number($('debugFrameNumber').value):undefined;
   const result=await devRequest('/api/v1/development/debug',{...devScope,action,...(parameter===undefined?{}:{parameter})});
   if(result.action!==action||result.acceptance!=='NOT RUN'||!['STOPPED','EXITED','CLOSED'].includes(result.state))throw Error('Invalid debugger response');
   debugState=result.state==='CLOSED'?null:result.state;
   retainedDevelopment=result;$('debugResult').textContent=JSON.stringify(result,null,2);$('debugStatus').textContent=result.state+' · pinned local harness · acceptance NOT RUN';
  }catch(error){
   // A lost response cannot establish the inferior state. Permit explicit close.
   if(action==='stop')debugState=null;
   else debugState='UNKNOWN';
   $('debugStatus').textContent=error.message+' · session state not confirmed';
  }finally{devBusy=false;devControls()}
 });
}

let retainedDevelopment=null;
const sourceAssociation=mountProjectEvidencePanel({elements:{token:$('associationToken'),load:$('associationLoad'),exportButton:$('associationExport'),status:$('associationStatus')},kind:'source-development',payload:()=>{if(!retainedDevelopment)throw Error('Run a completed source development action first');return retainedDevelopment}});
globalThis.addEventListener('pagehide',event=>{if(!event.persisted)sourceAssociation.close()});
