// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {inspectGenesisNativeCapture,MAX_GENESIS_CAPTURE_BYTES,GENESIS_CAPTURE_ROLES} from './runtime-observation.mjs';

/* A read-only retained evidence surface, deliberately independent of the
   selected project, live native operation and synthetic vehicle renderer. */
const PAGE=100;
const ns='http://www.w3.org/2000/svg';
const node=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
const button=text=>{const el=node('button',text);el.type='button';return el;};
const labelled=(text,input)=>{const label=node('label',text+' ');label.append(input);return label;};
const bit=value=>value===null?'UNAVAILABLE':String(value);
const ack=value=>value===null?'UNAVAILABLE':value.acknowledged?'ACK':'NO_ACK';
function table(title,columns){
 const wrap=node('div'),el=node('table'),caption=node('caption',title);
 wrap.className='table-wrap';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',title);
 el.append(caption);const head=el.createTHead().insertRow();
 for(const value of columns){const th=node('th',value);th.scope='col';head.append(th);}
 const rows=el.createTBody();wrap.append(el);
 return {wrap,rows,replace(values){
  rows.replaceChildren();
  for(const cells of values){
   const tr=rows.insertRow();
   for(const value of cells)tr.insertCell().textContent=String(value);
  }
 }};
}
function svgNode(tag,attrs={},text=''){
 const el=document.createElementNS(ns,tag);
 for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));
 if(text)el.textContent=text;return el;
}
function sequencePlot(rounds,zoneIndex){
 const label='Retained capture only — '+GENESIS_CAPTURE_ROLES[zoneIndex]+' sequences '+rounds[0].sequence+' to '+rounds.at(-1).sequence+'; discrete samples, command and acknowledgement. Missing points are unavailable. No time axis.';
 const plot=svgNode('svg',{viewBox:'0 0 640 230',width:'100%',height:230,role:'img','aria-label':label});
 const left=148,right=616;
 const tracks=[
  {name:'Button sample',value:z=>z.button},
  {name:'LED command',value:z=>z.led?.command??null},
  {name:'Command ACK',value:z=>z.led?Number(z.led.acknowledged):null}
 ];
 tracks.forEach((track,index)=>{
  const top=25+index*60;
  plot.append(svgNode('text',{x:8,y:top+12,fill:'currentColor','font-size':12},track.name));
  for(const v of [0,1]){
   const y=top+30*(1-v);
   plot.append(svgNode('text',{x:left-16,y:y+4,fill:'currentColor','font-size':11},String(v)),
    svgNode('line',{x1:left,x2:right,y1:y,y2:y,stroke:'currentColor','stroke-opacity':0.18}));
  }
  rounds.forEach((round,i)=>{
   const value=track.value(round.zones[zoneIndex]);
   if(value===null)return;
   const x=rounds.length===1?(left+right)/2:left+(right-left)*i/(rounds.length-1);
   const dot=svgNode('circle',{cx:x,cy:top+30*(1-value),r:3,fill:'currentColor'});
   dot.append(svgNode('title',{},'Sequence '+round.sequence+' · '+track.name+': '+value));plot.append(dot);
  });
 });
 plot.append(svgNode('text',{x:left,y:219,fill:'currentColor','font-size':11},String(rounds[0].sequence)),
  svgNode('text',{x:right,y:219,fill:'currentColor','font-size':11,'text-anchor':'end'},String(rounds.at(-1).sequence)),
  svgNode('text',{x:(left+right)/2,y:219,fill:'currentColor','font-size':11,'text-anchor':'middle'},'Sequence (not time)'));
 return plot;
}
export function mountGenesisNativeCapture(anchor,download){
 const panel=node('details'),title=node('summary','Genesis five-zone native capture — OFFLINE / NOT LIVE');
 const hint=node('p','Import raw central guest UART from the ZARC Genesis Ethernet bench (#1733), with its independently obtained SHA-256. The capture grammar follows #1734. The inspector does not start, connect to, or control a vehicle.');
 const file=node('input'),pin=node('input'),read=button('Inspect raw capture'),clear=button('Clear capture'),save=button('Export derived capture JSON');
 file.type='file';file.accept='.log,.txt,.uart,.bin,text/plain,application/octet-stream';
 pin.type='text';pin.maxLength=64;pin.autocomplete='off';pin.spellcheck=false;
 const status=node('p'),provenance=node('pre'),host=node('p');
 status.setAttribute('role','status');
 const controls=node('div');controls.className='view-tools';
 controls.append(labelled('UART capture file',file),labelled('Independent capture SHA-256',pin),read,clear,save);
 const source=node('p','Scope: central UDP reports of virtual button samples and LED-command acknowledgements, not independent GPIO readback. Acknowledgement does not establish actuation. No live session, physical timing, source authentication, deployment binding, OAIF wire mapping or acceptance inferred.');
 const selection=node('div');selection.className='view-tools';
 const previous=button('Previous sequence'),next=button('Next sequence'),sequence=node('input'),zone=node('select');
 sequence.type='number';sequence.min='1';sequence.step='1';
 zone.replaceChildren(...GENESIS_CAPTURE_ROLES.map(id=>new Option(id,id)));
 selection.append(previous,labelled('Captured sequence',sequence),next,labelled('Trend zone',zone));
 const roundStatus=node('p'),plot=node('div'),trendStatus=node('p');
 const current=table('Selected sequence — observed zone status',['Zone','Button sample','Quality','LED command','Command disposition']);
 const aggregate=table('Completed-capture zone counts',['Zone','Valid samples','Unavailable samples','ACK','NO_ACK']);
 const trend=table('Exact trend samples in selected sequence window',['Sequence','Button','LED command','Command disposition','All zones observed','Central warning']);
 const results=node('section');
 results.append(provenance,roundStatus,selection,current.wrap,aggregate.wrap,trendStatus,plot,trend.wrap);
 results.hidden=true;
 panel.append(title,hint,controls,status,source,host,results);anchor.after(panel);
 let view=null,epoch=0,closed=false,selected=1;
 function invalidate(message='UNAVAILABLE — no independently pinned Genesis capture inspected.'){
  epoch++;view=null;selected=1;results.hidden=true;
  provenance.textContent='';roundStatus.textContent='';trendStatus.textContent='';plot.replaceChildren();
  current.replace([]);aggregate.replace([]);trend.replace([]);
  sequence.value='';sequence.removeAttribute('max');read.disabled=closed;save.disabled=true;
  previous.disabled=next.disabled=sequence.disabled=zone.disabled=true;
  status.textContent=message;
 }
 function choose(value){
  if(!view?.completed_rounds)return;
  selected=Number.isSafeInteger(value)?Math.min(view.completed_rounds,Math.max(1,value)):selected;
  sequence.value=String(selected);previous.disabled=selected===1;next.disabled=selected===view.completed_rounds;
  const round=view.rounds[selected-1],zoneIndex=GENESIS_CAPTURE_ROLES.indexOf(zone.value);
  roundStatus.textContent='Sequence '+selected+' / '+view.completed_rounds+' · all five samples '+(round.all_zones_observed?'observed':'NOT observed')+' · central warning '+Number(round.warning)+' · recorded only.';
  current.replace(round.zones.map(z=>[z.id,bit(z.button),z.quality,bit(z.led?.command??null),ack(z.led)]));
  const start=Math.floor((selected-1)/PAGE)*PAGE,window=view.rounds.slice(start,start+PAGE);
  trendStatus.textContent='Discrete sequence window '+window[0].sequence+'–'+window.at(-1).sequence+' of '+view.completed_rounds+' · 1 = asserted / ACK; 0 = deasserted / NO_ACK. Missing points omitted, never zero-filled.';
  plot.replaceChildren(sequencePlot(window,zoneIndex));
  trend.replace(window.map(r=>{
   const z=r.zones[zoneIndex];
   return [r.sequence,bit(z.button),bit(z.led?.command??null),ack(z.led),r.all_zones_observed?'yes':'no',Number(r.warning)];
  }));
 }
 function show(record){
  view=record;results.hidden=false;save.disabled=false;
  status.textContent='OFFLINE / NOT LIVE · raw bytes match independent SHA-256 · '+record.completed_rounds+' completed sequences · '+(record.trailing_round_incomplete?'incomplete trailing round (excluded)':'no incomplete trailing round')+' · acceptance NOT RUN.';
  provenance.textContent=JSON.stringify({
   schema:record.schema,capture_sha256:record.capture_sha256,observed_scope:record.observed_scope,
   clock_order:record.clock_order,producer_authenticity:record.producer_authenticity,acceptance:record.acceptance,
   interpretation:'Retained capture, not host-admitted live telemetry',
   grammar_reference:'ZARC #1734 ff29ab9d8140e15a93dd019968ad785bdf38e184',
   bench_reference:'ZARC #1733 38a5b4c867e57bbc4864c8477af7769e4dd83219',
   source_revision:'NOT ESTABLISHED',deployment_binding:'NOT ESTABLISHED',project_association:'NONE'
  },null,2);
  if(!record.completed_rounds){
   roundStatus.textContent='UNAVAILABLE — boot marker present but no completed round; no zone measurements admitted.';
   selection.hidden=true;current.wrap.hidden=true;aggregate.wrap.hidden=true;trend.wrap.hidden=true;return;
  }
  selection.hidden=false;current.wrap.hidden=false;aggregate.wrap.hidden=false;trend.wrap.hidden=false;
  aggregate.replace(GENESIS_CAPTURE_ROLES.map((id,i)=>{
   let valid=0,missing=0,yes=0,no=0;
   for(const round of record.rounds){const z=round.zones[i];if(z.button===null)missing++;else valid++;if(z.led?.acknowledged===true)yes++;else if(z.led?.acknowledged===false)no++;}
   return [id,valid,missing,yes,no];
  }));
  sequence.max=String(record.completed_rounds);sequence.disabled=zone.disabled=false;choose(record.completed_rounds);
 }
 file.onchange=pin.oninput=()=>invalidate('UNAVAILABLE — capture selection or digest changed; inspect again.');
 clear.onclick=()=>{file.value='';pin.value='';invalidate();};
 read.onclick=async()=>{
  invalidate('Inspecting raw capture and independent digest…');
  const attempt=epoch,selectedFile=file.files?.[0],expected=pin.value.trim();
  read.disabled=true;
  try{
   if(!selectedFile||selectedFile.size<1||selectedFile.size>MAX_GENESIS_CAPTURE_BYTES)throw Error('Select a raw UART capture of at most 32 MiB');
   if(!/^[a-f0-9]{64}$/.test(expected))throw Error('Independent lowercase capture SHA-256 required');
   const raw=new Uint8Array(await selectedFile.arrayBuffer());
   if(closed||attempt!==epoch)return;
   const record=await inspectGenesisNativeCapture(raw,expected);
   if(!closed&&attempt===epoch)show(record);
  }catch(error){if(!closed&&attempt===epoch)invalidate('Capture refused — '+error.message);}
  finally{if(!closed&&attempt===epoch)read.disabled=false;}
 };
 previous.onclick=()=>choose(selected-1);next.onclick=()=>choose(selected+1);
 sequence.onchange=()=>choose(sequence.valueAsNumber);zone.onchange=()=>choose(selected);
 save.onclick=()=>{if(view&&!closed)download('zarc-genesis-native-capture-derived.json',JSON.stringify(view,null,2));};
 invalidate();
 return Object.freeze({
  describeHost(profile,descriptor,controls){
   host.textContent=profile&&descriptor?
    'Separate trusted host profile: '+profile.id+' · '+profile.mode+' · existing Run '+(controls.run.enabled?'available':'unavailable')+' · Stop '+(controls.stop.enabled?'available':'unavailable')+'. Use the native execution controls above for that profile only; no association with this capture.':
    'Separate trusted host controls require an admitted provider. Genesis capture inspection is offline and does not establish support for interactive Genesis operations.';
  },
  close(){closed=true;file.value='';pin.value='';invalidate();panel.remove();}
 });
}
