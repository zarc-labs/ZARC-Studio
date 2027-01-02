// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {createContractSession,readLocalDocument} from './contract-session.mjs';
import {runTemperature,referenceReport,variants,platforms,relationships} from './reference-temperature.mjs';
import {exactFields,replaceExactField,inspectEngineeringArtifact,inspectZarcPlan,architectureGeometry,projectedBox,exportReferenceSession,restoreReferenceSession,inspectOaifTemplate,compareReferenceMeasurement,inspectZarcRecording} from './reference-workspace.mjs';
import {admitBrowserBytes,digestBytes} from '../core/oaif-browser-admission.mjs';

const $=id=>document.getElementById(id);
// Candidate English copy is externalized independently of the pinned, authored
// production locale catalogs. Additional locales require catalog integration.
const strings=await fetch(new URL('./reference-lab.en.json',import.meta.url)).then(response=>{
 if(!response.ok)throw new Error('LOCALE_RESOURCE_UNAVAILABLE');
 return response.json();
});
const referenceText=(key,values={})=>(strings[key]??key).replace(/\{(\w+)\}/g,(_,name)=>String(values[name]??''));
const explain=error=>referenceText(error.message);

const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const bytesOf=object=>encoder.encode(JSON.stringify(object,null,2)+'\n');
let session=createContractSession();
const documents=new Map([[0,session]]);let tabId=0,nextTabId=1;
let inspectedPlan=null,planBytes=null,exchange=null,exchangeName=null,exchangeRequest=0,planRequest=0,comparison=null,comparisonRequest=0;
let recording=null,recordingRequest=0;
let request=0,context={},name='document.json',selectedComponent=null,sampleIndex=0,guideIndex=0;
const guideRoutes={executive:['architecture','experiment','evidence'],technical:['architecture','platforms','project-plan','experiment','contract','interoperability','evidence'],expert:[]};
const status=message=>{$('status').textContent=message;};
const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
const row=cells=>{const tr=make('tr','');tr.append(...cells.map(value=>make('td',String(value))));return tr;};
function download(bytes,filename,type='application/json'){
 const url=URL.createObjectURL(new Blob([bytes],{type}));
 const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function controls(){
 const committed=session.committed;
 $('apply').disabled=!session.validated;
 $('validate').disabled=!session.dirty;
 $('cancel').disabled=$('draft').disabled;
 $('export').disabled=!committed;
 $('export-library').disabled=!committed?.context.libraryBytes;
 $('export-timing').disabled=!committed?.context.timingBytes;
 $('close-tab').disabled=documents.size===1; $('new-tab').disabled=documents.size>=8;
 $('field-refresh').disabled=$('draft').disabled;
 $('field-change').disabled=true;
}
function stage(bytes,explicit,nameOfFile){
 const text=decoder.decode(bytes);
 session.stage(bytes,explicit,nameOfFile);context=explicit;name=nameOfFile;
 $('draft').disabled=false;$('draft').value=text;
 status(referenceText('draftStaged'));controls();clearFields();
}
function cancel(){
 ++request;session.cancel();context={};$('draft').value='';$('draft').disabled=true;
 status(session.committed?referenceText('draftCanceled'):referenceText('noDocument'));controls();clearFields();
}
$('theme').addEventListener('change',()=>{document.documentElement.dataset.theme=$('theme').value;paintPlot(runTemperature($('case').value));drawTwin();});
function architecture(){
 const variant=$('variant').value,allocation=variants[variant],filter=$('component-filter').value.trim().toLowerCase();
 if(!Object.hasOwn(allocation,selectedComponent))selectedComponent=Object.keys(allocation)[0];
 const buttonFor=(component,caption)=>{const button=make('button',caption);button.type='button';button.dataset.component=component;button.setAttribute('aria-pressed',String(component===selectedComponent));button.onclick=()=>{++request;selectedComponent=component;inspect();drawTwin();};return button;};
 const matches=component=>(component+' '+allocation[component]).toLowerCase().includes(filter);
 $('components').replaceChildren(...Object.entries(allocation).filter(([component])=>matches(component)).map(([component,platform])=>buttonFor(component,component+' — '+platform)));
 $('topology-edges').replaceChildren(...relationships[variant].filter(([a,b])=>matches(a)||matches(b)).map(([a,b,relation])=>{
  const node=make('div','');node.className='topology-edge';const connector=make('span',relation);connector.className='relationship';node.append(buttonFor(a,a),connector,buttonFor(b,b));return node;
 }));
 const other=variants[variant==='Central'?'Zonal':'Central'];
 const added=Object.keys(allocation).filter(key=>!Object.hasOwn(other,key));
 const absent=Object.keys(other).filter(key=>!Object.hasOwn(allocation,key));
 $('variant-delta').textContent=referenceText('variantDelta',{added:added.join(', ')||'—',absent:absent.join(', ')||'—'});
 inspect();drawTwin();
 function inspect(){
  for(const node of document.querySelectorAll('[data-component]'))node.setAttribute('aria-pressed',String(node.dataset.component===selectedComponent));
  const platform=platforms.find(p=>p.name===allocation[selectedComponent]);
  const linked=relationships[variant].filter(([a,b])=>a===selectedComponent||b===selectedComponent).map(([a,b])=>a===selectedComponent?b:a);
  $('component-detail').textContent=selectedComponent+' · '+platform.name+' · '+platform.role+'. '+platform.missing+'. '+referenceText('linkedComponents',{names:linked.join(', ')||'—'});
 }
}
$('component-filter').oninput=architecture;
$('architecture-mode').onchange=()=>{const mode=$('architecture-mode').value;$('topology').hidden=mode==='3d';$('twin-panel').hidden=mode==='topology';};
let hitFaces=[];
function drawTwin(){
 const canvas=$('twin'),ctx=canvas.getContext('2d');if(!ctx)return;
 const style=getComputedStyle(document.documentElement),color=key=>style.getPropertyValue(key).trim();
 const yaw=Number($('yaw').value),pitch=Number($('pitch').value),scale=65*Number($('zoom').value)/100;
 const origin=[canvas.width/2,canvas.height/2+30];
 const points=face=>face.points.map(p=>[origin[0]+p.x,origin[1]+p.y]);
 const surfaces=[...projectedBox([0,0,0],[2.7,.3,4.7],yaw,pitch,scale).map(face=>({...face,name:null}))];
 for(const item of architectureGeometry(variants[$('variant').value]))surfaces.push(...projectedBox(item.position,item.size,yaw,pitch,scale).map(face=>({...face,name:item.name})));
 ctx.clearRect(0,0,canvas.width,canvas.height);hitFaces=[];
 for(const face of surfaces.sort((a,b)=>Number(a.name!==null)-Number(b.name!==null)||a.depth-b.depth)){
  const polygon=points(face),path=new Path2D();polygon.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));path.closePath();
  ctx.fillStyle=face.name===selectedComponent?color('--accent'):face.name?color('--muted'):color('--raised');ctx.strokeStyle=color('--line');ctx.fill(path);ctx.stroke(path);
  hitFaces.push({path,name:face.name});
 }
 ctx.fillStyle=color('--text');ctx.font='16px system-ui';ctx.fillText(selectedComponent??'',14,24);
}
$('twin').onclick=event=>{
 const canvas=$('twin'),rect=canvas.getBoundingClientRect(),ctx=canvas.getContext('2d');
 const x=(event.clientX-rect.left)*canvas.width/rect.width,y=(event.clientY-rect.top)*canvas.height/rect.height;
 const hit=[...hitFaces].reverse().find(face=>ctx.isPointInPath(face.path,x,y));
 if(hit?.name){++request;selectedComponent=hit.name;architecture();}
};
for(const id of ['yaw','pitch','zoom'])$(id).oninput=drawTwin;
$('variant').onchange=()=>{++request;architecture();};architecture();
$('platform-rows').replaceChildren(...platforms.map(p=>row([p.name,p.role,p.missing,p.verification])));
const degrees=value=>value===null?referenceText('unavailable'):(value/10).toFixed(1);
function paintPlot(result){
 const canvas=$('temperature-plot'),ctx=canvas.getContext('2d');
 if(!ctx)return;
 const style=getComputedStyle(document.documentElement),color=key=>style.getPropertyValue(key).trim();
 const w=canvas.width,h=canvas.height,x=i=>65+i*(w-95)/5,y=sample=>h-42-(sample-190)*(h-70)/50;
 ctx.clearRect(0,0,w,h);ctx.font='14px system-ui';ctx.fillStyle=color('--text');
 if(result.verification==='blocked'){ctx.fillText(referenceText('unalignedPlot'),30,45);return;}
 for(let n=190;n<=240;n+=10){
  ctx.strokeStyle=color('--line');ctx.beginPath();ctx.moveTo(x(0),y(n));ctx.lineTo(x(5),y(n));ctx.stroke();
  ctx.fillStyle=color('--muted');ctx.fillText(degrees(n)+' °C',5,y(n)+5);
 }
 ctx.strokeStyle=color('--focus');ctx.beginPath();ctx.moveTo(x(sampleIndex),20);ctx.lineTo(x(sampleIndex),h-40);ctx.stroke();
 const series=(key,stroke,dash)=>{
  ctx.strokeStyle=color(stroke);ctx.fillStyle=color(stroke);ctx.lineWidth=2;ctx.setLineDash(dash);ctx.beginPath();
  let active=false;
  result.rows.forEach((r,i)=>{
   if(r[key]===null){active=false;return;}
   if(active)ctx.lineTo(x(i),y(r[key]));else ctx.moveTo(x(i),y(r[key]));active=true;
  });ctx.stroke();ctx.setLineDash([]);
  result.rows.forEach((r,i)=>{if(r[key]!==null){ctx.beginPath();ctx.arc(x(i),y(r[key]),4,0,Math.PI*2);ctx.fill();}});
 };
 series('expected','--muted',[5,3]);series('actual','--accent',[]);
 ctx.fillStyle=color('--text');ctx.fillText(referenceText('plotLegend'),70,15);
 result.rows.forEach((r,i)=>ctx.fillText(String(r.tick),x(i)-4,h-16));
}
function selectSample(index,result){
 sampleIndex=index;
 for(const [i,tr] of [...$('samples').children].entries()){
  tr.classList.toggle('sample-selected',i===index);
  tr.querySelector('button').setAttribute('aria-pressed',String(i===index));
 }
 const r=result.rows[index];
 $('sample-detail').textContent=referenceText('sampleDetail',{tick:r.tick,expected:degrees(r.expected),actual:degrees(r.actual),outcome:referenceText(r.outcome),clock:result.assumptions.clock});
 paintPlot(result);
}
function experiment(){
 const result=runTemperature($('case').value);
 $('summary').textContent=referenceText('syntheticModel')+' · '+result.verification+' · '+Object.entries(result.totals).map(([key,value])=>value+' '+referenceText(key)).join(' · ');
 $('samples').replaceChildren(...result.rows.map((r,i)=>{
  const tr=row(['',degrees(r.expected),degrees(r.actual),r.delta===null?'—':degrees(r.delta),referenceText(r.outcome)]);
  const button=make('button',String(r.tick));button.type='button';button.setAttribute('aria-label',referenceText('selectSample',{tick:r.tick}));
  button.onclick=()=>selectSample(i,result);tr.firstChild.append(button);return tr;
 }));
 selectSample(sampleIndex,result);
 $('report-status').textContent='';
}
$('case').onchange=()=>{++request;experiment();};experiment();
$('temperature-plot').onclick=event=>{
 const result=runTemperature($('case').value);if(result.verification==='blocked')return;
 const rect=$('temperature-plot').getBoundingClientRect();
 const pixel=(event.clientX-rect.left)*800/rect.width;
 selectSample(Math.max(0,Math.min(5,Math.round((pixel-65)*5/705))),result);
};
const links=[...document.querySelectorAll('nav a')],sections=[...document.querySelectorAll('main section')];
function navigateWorkspace(){const requested=location.hash.slice(1),selected=sections.some(section=>section.id===requested)?requested:'architecture';for(const section of sections)section.hidden=$('focus-workspace').checked&&section.id!==selected;for(const link of links){if(link.hash==='#'+selected)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');}}
$('focus-workspace').onchange=navigateWorkspace;window.addEventListener('hashchange',navigateWorkspace);navigateWorkspace();
$('workspace-search').oninput=()=>{const query=$('workspace-search').value.trim().toLowerCase();for(const link of links)link.hidden=!link.textContent.toLowerCase().includes(query);const count=links.filter(link=>!link.hidden).length;$('nav-status').textContent=referenceText(count===1?'workspaceMatchOne':'workspaceMatches',{count});};
function showGuide(move=false){
 const route=guideRoutes[$('guide').value];
 $('guide-prev').disabled=!route.length||guideIndex===0;
 $('guide-next').disabled=!route.length||guideIndex===route.length-1;
 $('guide-status').textContent=route.length?referenceText('guideStep',{step:guideIndex+1,total:route.length,section:$(route[guideIndex]).querySelector('h2').textContent}):referenceText('expertGuide');
 if(move&&route.length){location.hash=route[guideIndex];}
}
$('guide').onchange=()=>{guideIndex=0;showGuide(true);};
$('guide-prev').onclick=()=>{guideIndex--;showGuide(true);};
$('guide-next').onclick=()=>{guideIndex++;showGuide(true);};showGuide();
$('stage-reference').onclick=()=>{
 if(!$('draft').disabled&&!confirm(referenceText('replaceDraft')))return;
 ++request;const result=runTemperature($('case').value);
 stage(bytesOf(result.document),{},result.id+'.json');$('draft').focus();
};
for(const id of ['source','library','timing'])$(id).onchange=()=>{++request;};
$('open').onclick=async()=>{
 if(!$('draft').disabled&&!confirm(referenceText('replaceDraft')))return;
 const ticket=++request;
 const source=$('source').files[0],library=$('library').files[0],timing=$('timing').files[0];
 status(referenceText('reading'));
 try{
  const bytes=await readLocalDocument(source),explicit={};
  if(library)explicit.libraryBytes=await readLocalDocument(library);
  if(timing)explicit.timingBytes=await readLocalDocument(timing);
  if(ticket===request)stage(bytes,explicit,source.name);
 }catch(error){if(ticket===request)status(referenceText('openRefused',{error:explain(error)}));}
};
$('draft').oninput=()=>{
 ++request;
 try{
  const bytes=encoder.encode($('draft').value);
  session.cancel();session.stage(bytes,context,name);
  status(referenceText('modified'));
 }catch(error){status(referenceText('draftRefused',{error:explain(error)}));}
 controls();
};
$('cancel').onclick=cancel;
$('validate').onclick=async()=>{
 const ticket=++request;
 status(referenceText('validating'));$('apply').disabled=true;
 try{
  const outcome=await session.validate();
  if(ticket!==request||outcome.status==='SUPERSEDED')return;
  status(outcome.status==='ADMIT'?referenceText('admitted',{changed:referenceText(outcome.changed?'changed':'identical'),sha:outcome.sha256,context:JSON.stringify(outcome.contextDigests)}):
    referenceText('refused',{status:outcome.status}));
 }catch(error){if(ticket===request)status(referenceText('validationUnavailable',{error:explain(error)}));}
 if(ticket===request)controls();
};
$('apply').onclick=()=>{
 try{
  const value=session.apply();++request;
  $('document-tabs').selectedOptions[0].textContent=value.name;
  $('committed').textContent=decoder.decode(value.bytes);
  $('identity').textContent=value.name+' · SHA-256 '+value.sha256+' · OAIF '+value.oaifCommit+' · Context '+JSON.stringify(value.contextDigests);
  $('draft').value='';$('draft').disabled=true;context={};
  status(referenceText('committed'));controls();clearFields();
 }catch(error){status(explain(error));}
};
$('export').onclick=()=>{const value=session.committed;if(value)download(value.bytes,value.name);};
$('export-library').onclick=()=>{const value=session.committed;if(value?.context.libraryBytes)download(value.context.libraryBytes,'semantic-library.json');};
$('export-timing').onclick=()=>{const value=session.committed;if(value?.context.timingBytes)download(value.context.timingBytes,'timing.json');};
async function exportExperiment(report){
 const result=runTemperature($('case').value),variant=$('variant').value,bytes=bytesOf(result.document);
 try{
  const verdict=await admitBrowserBytes(bytes);
  if(verdict!=='ADMIT')throw new Error(verdict);
  const digest=await digestBytes(bytes);
  const review=referenceReport(result,variant,digest);
  if(inspectedPlan){review.zarc.sharedInterface='SEALED_UPSTREAM_PLAN_INSPECTED';review.zarc.plan={digest:inspectedPlan.digest,record:inspectedPlan.record,sourceAuthentication:inspectedPlan.sourceAuthentication};}
  if(exchange){review.limitations=review.limitations.filter(text=>text!=='No specialist format subset verified here');review.limitations.push(referenceText('specialistLimit'));review.specialistArtifact={kind:exchange.kind,sha256:exchange.sha256,projectionEquivalent:exchange.projectionEquivalent,scope:exchange.scope,classification:exchange.classification};}
  review.architecture.selectedComponent=selectedComponent;
  if(comparison){const {original,...summary}=comparison;review.importedComparison=summary;}
  if(recording){const {original,...summary}=recording;review.importedRecording=summary;}
  download(report?bytesOf(review):bytes,result.id+(report?'-review':'')+'.json');
  $('report-status').textContent=referenceText('exported',{id:result.id,sha:digest});
 }catch(error){$('report-status').textContent=referenceText('exportRefused',{error:explain(error)});}
}
$('export-measurement').onclick=()=>exportExperiment(false);
$('export-report').onclick=()=>exportExperiment(true);
function permitTabChange(){return !session.dirty||confirm(referenceText('discardTabDraft'));}
function changeTab(id){
 ++request;session.cancel();tabId=id;session=documents.get(id);context={};name='document.json';
 $('document-tabs').value=String(id);$('draft').value='';$('draft').disabled=true;
 const committed=session.committed;$('committed').textContent=committed?decoder.decode(committed.bytes):'No committed document.';
 $('identity').textContent=committed?committed.name+' · SHA-256 '+committed.sha256+' · OAIF '+committed.oaifCommit+' · Context '+JSON.stringify(committed.contextDigests):'';
 status(committed?referenceText('committed'):referenceText('noDocument'));controls();clearFields();
}
$('document-tabs').onchange=()=>{const dest=Number($('document-tabs').value);if(permitTabChange())changeTab(dest);else $('document-tabs').value=String(tabId);};
$('new-tab').onclick=()=>{if(documents.size>=8||!permitTabChange())return;const id=nextTabId++;documents.set(id,createContractSession());const option=make('option',referenceText('documentLabel',{number:id+1}));option.value=String(id);$('document-tabs').append(option);changeTab(id);};
$('close-tab').onclick=()=>{if(documents.size<=1||!confirm(referenceText('closeTabConfirm')))return;const old=tabId;changeTab([...documents.keys()].find(id=>id!==old));documents.delete(old);$('document-tabs').querySelector(`option[value="${old}"]`).remove();controls();};
let scalarFields=[];
function clearFields(){scalarFields=[];$('field-list').replaceChildren();$('field-token').value='';$('field-change').disabled=true;$('field-status').textContent='';}
function renderFields(){
 const filter=$('field-search').value.toLowerCase(),matches=scalarFields.filter(f=>f.path.toLowerCase().includes(filter));
 $('field-list').replaceChildren(...matches.map(f=>{const el=make('option',f.path);el.value=f.path;return el;}));chooseField();
}
function chooseField(){const field=scalarFields.find(f=>f.path===$('field-list').value);$('field-token').value=field?.token??'';$('field-change').disabled=!field;}
$('field-list').onchange=chooseField;$('field-search').oninput=renderFields;
$('field-refresh').onclick=()=>{try{scalarFields=exactFields($('draft').value);renderFields();$('field-status').textContent=referenceText('fieldCount',{count:scalarFields.length});}catch(error){clearFields();$('field-status').textContent=error.message;}};
$('field-change').onclick=()=>{try{const updated=replaceExactField($('draft').value,$('field-list').value,$('field-token').value);$('draft').value=updated;$('draft').dispatchEvent(new Event('input'));$('field-refresh').click();}catch(error){$('field-status').textContent=error.message;}};
$('draft').addEventListener('input',clearFields);
async function bundled(path){const response=await fetch(new URL('../examples/reference-lab/'+path,import.meta.url));if(!response.ok)throw new Error(referenceText('bundleUnavailable'));return new Uint8Array(await response.arrayBuffer());}
async function showPlan(load){++request;const ticket=++planRequest;try{const bytes=await load(),value=await inspectZarcPlan(bytes);if(ticket!==planRequest)return;inspectedPlan=value;planBytes=bytes;$('plan-status').textContent=value.interpretation+' · '+value.digest+' · Source authentication '+value.sourceAuthentication;$('plan-view').textContent=JSON.stringify(value.record,null,2);$('plan-export').disabled=false;}catch(error){if(ticket===planRequest)$('plan-status').textContent=referenceText('planRefused',{error:error.message});}}
$('plan-example').onclick=()=>showPlan(()=>bundled('zarc-plan.json'));$('plan-open').onclick=()=>showPlan(()=>readLocalDocument($('plan-file').files[0]));$('plan-file').onchange=()=>{++planRequest;};$('plan-export').onclick=()=>{if(planBytes)download(planBytes,'zarc-plan.json');};
async function showExchange(load,name){++request;const kind=$('exchange-kind').value,ticket=++exchangeRequest;try{const bytes=await load(),value=await inspectEngineeringArtifact(kind,bytes);if(ticket!==exchangeRequest)return;exchange=value;exchangeName=name;$('exchange-status').textContent=value.scope+' '+value.classification+' SHA-256 '+value.sha256+' · '+(value.projectionEquivalent?referenceText('projectionMatches'):value.roundTripReason);$('exchange-view').textContent=JSON.stringify(value.projection,null,2);$('exchange-original').disabled=false;$('exchange-projection').disabled=!value.reconstructed;}catch(error){if(ticket===exchangeRequest)$('exchange-status').textContent=referenceText('exchangeRefused',{error:error.message});}}
$('exchange-kind').onchange=$('exchange-file').onchange=()=>{++exchangeRequest;};$('exchange-example').onclick=()=>{const filename='ambient.'+$('exchange-kind').value;showExchange(()=>bundled(filename),filename);};$('exchange-open').onclick=()=>{const file=$('exchange-file').files[0];showExchange(()=>readLocalDocument(file),file?.name??'artifact');};$('exchange-original').onclick=()=>{if(exchange)download(exchange.original,exchangeName,'application/octet-stream');};$('exchange-projection').onclick=()=>{if(exchange?.reconstructed)download(encoder.encode(exchange.reconstructed),'projected.'+exchange.kind,'text/plain');};
$('template-open').onclick=async()=>{
 if(session.dirty&&!confirm(referenceText('replaceDraft')))return;const ticket=++request;
 try{const catalog=JSON.parse(decoder.decode(await bundled('oaif-templates.json'))),template=await inspectOaifTemplate(catalog,$('oaif-template').value);if(ticket===request)stage(template.bytes,template.context,template.name);}
 catch(error){if(ticket===request)status(referenceText('openRefused',{error:error.message}));}
};
$('oaif-template').onchange=()=>{++request;};
const fraction=value=>value?value.numerator+'/'+value.denominator:'—';
$('compare-source').onchange=()=>{++comparisonRequest;};
$('compare-open').onclick=async()=>{++request;const ticket=++comparisonRequest;try{const result=await compareReferenceMeasurement(await readLocalDocument($('compare-source').files[0]));if(ticket!==comparisonRequest)return;comparison=result;
 $('compare-status').textContent=result.origin+' · '+result.verification+' · SHA-256 '+result.sha256+' · '+Object.entries(result.totals).map(([key,value])=>value+' '+referenceText(key)).join(' · ')+' · '+referenceText('unexpectedIds',{ids:result.unexpectedIds.join(', ')||'—'});
 $('compare-rows').replaceChildren(...result.rows.map(r=>row([r.tick,fraction(r.expected),fraction(r.actual),fraction(r.delta),fraction(r.uncertainty),r.quality??'—',referenceText(r.outcome),r.source??'—'])));$('compare-export').disabled=false;
 }catch(error){if(ticket===comparisonRequest)$('compare-status').textContent=referenceText('compareRefused',{error:error.message});}};
$('compare-export').onclick=()=>{if(comparison)download(comparison.original,'imported-measurement.json');};
function renderRecording(){
 const query=$('recording-filter').value.trim().toLowerCase(),matched=recording?.observations.filter(r=>Object.values(r).some(v=>String(v).toLowerCase().includes(query)))??[];
 $('recording-count').textContent=recording?referenceText('recordingMatches',{shown:Math.min(200,matched.length),matched:matched.length,total:recording.observations.length}):'';
 $('recording-rows').replaceChildren(...matched.slice(0,200).map(r=>row([r.source,r.provider,r.domain+' / '+r.clock,r.tick,r.signal,r.value,r.unit,r.quality])));
}
async function showRecording(load){const ticket=++recordingRequest;try{const result=await inspectZarcRecording(await load());if(ticket!==recordingRequest)return;recording=result;$('recording-status').textContent=referenceText('recordingInspected',{seal:result.seal,commit:result.header.source_commit,state:result.header.source_revision_state});$('recording-export').disabled=false;renderRecording();}catch(error){if(ticket===recordingRequest)$('recording-status').textContent=referenceText('recordingRefused',{error:error.message});}}
$('recording-example').onclick=()=>showRecording(()=>bundled('zarc-recording.jsonl'));
$('recording-open').onclick=()=>showRecording(()=>readLocalDocument($('recording-file').files[0]));
$('recording-file').onchange=()=>{++recordingRequest;};$('recording-filter').oninput=renderRecording;
$('recording-export').onclick=()=>{if(recording)download(recording.original,'zarc-recording.jsonl','application/octet-stream');};
$('session-save').onclick=()=>{try{download(exportReferenceSession([...documents.values()],$('variant').value,$('case').value,selectedComponent,[...documents.keys()].indexOf(tabId)),'reference-session.json');$('session-status').textContent=referenceText('sessionExported');}catch(error){$('session-status').textContent=error.message;}};
$('session-source').onchange=()=>{++request;};
$('session-restore').onclick=async()=>{
 if(!confirm(referenceText('confirmRestore')))return;
 const ticket=++request;
 try{
  const result=await restoreReferenceSession(await readLocalDocument($('session-source').files[0]));if(ticket!==request)return;
  documents.clear();$('document-tabs').replaceChildren();nextTabId=result.sessions.length;
  result.sessions.forEach((value,id)=>{documents.set(id,value);const option=make('option',value.committed?.name??referenceText('documentLabel',{number:id+1}));option.value=String(id);$('document-tabs').append(option);});
  changeTab(result.active);$('variant').value=result.variant;selectedComponent=result.component;architecture();$('case').value=result.scenario;experiment();
  recording=null;++recordingRequest;$('recording-status').textContent=referenceText('noRecording');$('recording-export').disabled=true;renderRecording();
  inspectedPlan=null;planBytes=null;exchange=null;exchangeName=null;comparison=null;++planRequest;++exchangeRequest;++comparisonRequest;$('compare-status').textContent=referenceText('noComparison');$('compare-rows').replaceChildren();$('compare-export').disabled=true;
  for(const [id,message] of [['plan-view',referenceText('noPlan')],['plan-status',referenceText('noPlan')],['exchange-view',referenceText('noSource')],['exchange-status',referenceText('noSource')]])$(id).textContent=message;
  for(const id of ['plan-export','exchange-original','exchange-projection'])$(id).disabled=true;
  $('session-status').textContent=referenceText('restored',{count:result.sessions.length});
 }catch(error){if(ticket===request)$('session-status').textContent=referenceText('restoreRefused',{error:error.message});}
};
window.addEventListener('beforeunload',event=>{if(!$('draft').disabled){event.preventDefault();event.returnValue='';}});
controls();
performance.mark("reference-lab-ready");
