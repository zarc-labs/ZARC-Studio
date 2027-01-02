// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {createContractSession,readLocalDocument} from './contract-session.mjs';
import {runTemperature,referenceReport,variants,platforms} from './reference-temperature.mjs';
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
const session=createContractSession();
let request=0,context={},name='document.json',selectedComponent=null,sampleIndex=0,guideIndex=0;
const guideRoutes={executive:['architecture','experiment','evidence'],technical:['architecture','platforms','experiment','contract','evidence'],expert:[]};
const status=message=>{$('status').textContent=message;};
const make=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
const row=cells=>{const tr=make('tr','');tr.append(...cells.map(value=>make('td',String(value))));return tr;};
function download(bytes,filename){
 const url=URL.createObjectURL(new Blob([bytes],{type:'application/json'}));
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
}
function stage(bytes,explicit,nameOfFile){
 const text=decoder.decode(bytes);
 session.stage(bytes,explicit,nameOfFile);context=explicit;name=nameOfFile;
 $('draft').disabled=false;$('draft').value=text;
 status(referenceText('draftStaged'));controls();
}
function cancel(){
 ++request;session.cancel();context={};$('draft').value='';$('draft').disabled=true;
 status(session.committed?referenceText('draftCanceled'):referenceText('noDocument'));controls();
}
$('theme').addEventListener('change',()=>{document.documentElement.dataset.theme=$('theme').value;paintPlot(runTemperature($('case').value));});
function architecture(){
 const allocation=variants[$('variant').value];
 if(!Object.hasOwn(allocation,selectedComponent))selectedComponent=Object.keys(allocation)[0];
 $('components').replaceChildren(...Object.entries(allocation).map(([component,platform])=>{
  const button=make('button',component+' — '+platform);
  button.type='button';button.setAttribute('aria-pressed',String(component===selectedComponent));
  button.onclick=()=>{selectedComponent=component;for(const peer of $('components').children)peer.setAttribute('aria-pressed',String(peer===button));inspect();};
  return button;
 }));
 const other=variants[$('variant').value==='Central'?'Zonal':'Central'];
 const added=Object.keys(allocation).filter(key=>!Object.hasOwn(other,key));
 const absent=Object.keys(other).filter(key=>!Object.hasOwn(allocation,key));
 $('variant-delta').textContent=referenceText('variantDelta',{added:added.join(', ')||'—',absent:absent.join(', ')||'—'});
 inspect();
 function inspect(){
  const platform=platforms.find(p=>p.name===allocation[selectedComponent]);
  $('component-detail').textContent=selectedComponent+' · '+platform.name+' · '+platform.role+'. '+platform.missing+'.';
 }
}
$('variant').onchange=architecture;architecture();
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
$('case').onchange=experiment;experiment();
$('temperature-plot').onclick=event=>{
 const result=runTemperature($('case').value);if(result.verification==='blocked')return;
 const rect=$('temperature-plot').getBoundingClientRect();
 const pixel=(event.clientX-rect.left)*800/rect.width;
 selectSample(Math.max(0,Math.min(5,Math.round((pixel-65)*5/705))),result);
};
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
  $('committed').textContent=decoder.decode(value.bytes);
  $('identity').textContent=value.name+' · SHA-256 '+value.sha256+' · OAIF '+value.oaifCommit+' · Context '+JSON.stringify(value.contextDigests);
  $('draft').value='';$('draft').disabled=true;context={};
  status(referenceText('committed'));controls();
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
  download(report?bytesOf(referenceReport(result,variant,digest)):bytes,result.id+(report?'-review':'')+'.json');
  $('report-status').textContent=referenceText('exported',{id:result.id,sha:digest});
 }catch(error){$('report-status').textContent=referenceText('exportRefused',{error:explain(error)});}
}
$('export-measurement').onclick=()=>exportExperiment(false);
$('export-report').onclick=()=>exportExperiment(true);
window.addEventListener('beforeunload',event=>{if(!$('draft').disabled){event.preventDefault();event.returnValue='';}});
controls();
