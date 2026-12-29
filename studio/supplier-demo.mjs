// SPDX-License-Identifier: Apache-2.0
import {runSupplierDemo,SUPPLIERS} from './supplier-demo-model.mjs';
import {readCockpitWorkspace,cockpitCommand,cockpitNavigate} from './app.mjs';

export function openGenesisDemo(){
 if(!document.getElementById('genesisDemoStyles')){
  const link=document.createElement('link');link.id='genesisDemoStyles';link.rel='stylesheet';
  link.href=new URL('./supplier-demo.css',import.meta.url).href;document.head.append(link);
 }
 const existing=document.getElementById('genesisDemo');
 if(existing){existing.focus();return;}
 const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;};
 const button=(label,fn,cls='')=>{const n=el('button',cls,label);n.type='button';n.onclick=fn;return n;};
 const dlg=el('dialog','gd-dialog');dlg.id='genesisDemo';dlg.setAttribute('aria-labelledby','gd-title');
 const head=el('header','gd-head'),brand=el('div','gd-brand','ZARC STUDIO / GENESIS DEMONSTRATION');
 const close=button('Close',()=>dlg.close());head.append(brand,close);
 const main=el('div','gd-main'),intro=el('div','gd-intro');
 const title=el('h1','','Supplier integration lab');title.id='gd-title';
 intro.append(el('p','gd-kicker','VEHICLE ENGINEERING  /  GUIDED DEMO'),title,
  el('p','gd-muted','Explore a supplier change from interface review to virtual verification.'));
 const layout=el('div','gd-layout'),story=el('aside','gd-story'),workspace=el('section','gd-work');
 story.append(el('h2','','Demonstration sequence'));
 const steps=['Vehicle context','Supplier contract','Fault and recovery','Verification evidence'];
 let step=0,supplier='alternate',fault='none',last=null,livePanel=null;
 const body=el('div','gd-body'),footer=el('footer','gd-footer');
 const flow=labels=>{const row=el('div','gd-flow');for(const label of labels)row.append(el('div','gd-node',label));return row;};
 const vehicleMap=()=>{
  const figure=el('figure','gd-vehicle-map');
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 640 205');svg.setAttribute('role','img');
  svg.setAttribute('aria-label','Illustrative vehicle schematic with front controller, battery and rear controller');
  const shape=(tag,attrs)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);svg.append(n);};
  shape('path',{d:'M48 125 L73 91 L167 76 L238 34 L412 34 L488 75 L563 91 L592 123 L580 146 L52 146 Z',fill:'#193e49',stroke:'#68d8cf','stroke-width':2});
  shape('path',{d:'M189 76 L248 43 L402 43 L461 76 Z',fill:'#224b58',stroke:'#488f9b'});
  shape('path',{d:'M83 117 L161 117 L203 130 L443 130 L491 116 L554 116',fill:'none',stroke:'#70ead9','stroke-width':3,'stroke-dasharray':'7 5'});
  shape('rect',{x:218,y:111,width:204,height:30,rx:5,fill:'#23766f',stroke:'#8af4e1'});
  for(const x of [100,501])shape('rect',{x,y:102,width:42,height:23,rx:4,fill:'#2b8a80',stroke:'#9affec'});
  for(const x of [124,519]){shape('circle',{cx:x,cy:147,r:22,fill:'#101b25',stroke:'#527180','stroke-width':4});shape('circle',{cx:x,cy:147,r:9,fill:'#355460'});}
  figure.append(svg,el('figcaption','','Illustrative topology � open the vehicle workspace for the interactive 3D twin'));return figure;
 };
 const next=button('Next step',()=>{step=Math.min(3,step+1);render();},'gd-primary');
 const prev=button('Previous',()=>{step=Math.max(0,step-1);render();});
 footer.append(prev,next);workspace.append(body,footer);layout.append(story,workspace);main.append(intro,layout);dlg.append(head,main);
 const choose=(label,options,value,change)=>{
  const wrap=el('label','gd-field',label),select=el('select');
  for(const [key,name] of options){const o=el('option','',name);o.value=key;select.append(o);}
  select.value=value;select.onchange=()=>{change(select.value);last=null;render();};wrap.append(select);return wrap;
 };
 const download=data=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a=el('a');a.href=url;a.download='genesis-synthetic-supplier-review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 function render(){
  story.replaceChildren(el('h2','','Demonstration sequence'));
  steps.forEach((name,i)=>{const b=button(String(i+1).padStart(2,'0')+'  '+name,()=>{step=i;render();},'gd-step');
   b.setAttribute('aria-current',i===step?'step':'false');story.append(b);});
  story.append(el('p','gd-note','Scope    Local reference simulation and illustrative supplier fixtures. No physical vehicle control.'));
  body.replaceChildren();livePanel=null;prev.disabled=step===0;next.hidden=step===3;
  const s=readCockpitWorkspace();
  if(step===0){
   body.append(el('p','gd-kicker','01 / VEHICLE CONTEXT'),el('h2','','Start with the vehicle'),
    el('p','gd-muted','Inspect the active project and launch the existing reference simulation.'),
    vehicleMap(),flow(['Vehicle twin','ZARC reference runtime','Engineering evidence']));
   const cards=el('div','gd-metrics');
   for(const [label,value] of [['Project',s.project.name],['Controllers',s.project.ecus.length],['Services',s.project.services.length],['Runtime',s.status]]){
    const card=el('div','gd-metric');card.append(el('small','',label),el('strong','',String(value)));cards.append(card);
   }
   body.append(cards,button('Start / resume reference simulation',()=>{cockpitCommand('run');render();},'gd-primary'),
    button('Stop simulation',()=>{cockpitCommand('stop');render();}),button('Inspect vehicle',()=>{dlg.close();cockpitNavigate('vehicle');}));
   livePanel=el('div','gd-live');body.append(livePanel);updateLive();
  }else if(step===1||step===2){
   body.append(el('p','gd-kicker',step===1?'02 / CONTRACT REVIEW':'03 / FAULT REVIEW'),
    el('h2','',step===1?'Compare supplier interfaces':'Inspect data quality'),
    el('p','gd-muted','Illustrative battery temperature contracts. The checks below execute locally against the selected fixture.'));
   body.append(choose('Supplier candidate',Object.entries(SUPPLIERS).map(([k,v])=>[k,v.name]),supplier,v=>supplier=v));
   if(step===2)body.append(choose('Sample condition',[['none','Normal'],['stale','Stale data'],['missing','Missing data']],fault,v=>fault=v));
   const result=runSupplierDemo(supplier,step===1?'none':fault);
   const grid=el('div','gd-metrics');
   for(const [label,value] of [['Required semantic',result.target.semantic],['Candidate unit',result.source.unit],['Compatibility',result.compatibility.status],['Sample outcome',result.result.status]]){
    const card=el('div','gd-metric');card.append(el('small','',label),el('strong','',value));grid.append(card);
   }
   body.append(flow(['Supplier declaration','Contract check','Consumer']),grid,el('p','gd-note',result.compatibility.reason+' � '+result.result.reason),
    button('Run fixture check',()=>{last=result;render();},'gd-primary'));
   if(last)body.append(el('p','gd-result','Check completed � '+last.result.status+(last.result.value===null?'':' � '+last.result.value.toFixed(2)+' '+last.result.unit)));
   body.append(button('Open engineering tools',()=>{dlg.close();cockpitNavigate('architecture');}));
  }else{
   const result=runSupplierDemo(supplier,fault);
   body.append(el('p','gd-kicker','04 / EVIDENCE'),el('h2','','Review the evidence'),
    el('p','gd-muted','Export the selected synthetic fixture and computed result. Use the existing verification workspace for project test evidence.'),
    el('p','gd-result',result.source.name+' � '+result.compatibility.status+' � '+result.result.status),
    button('Export fixture review',()=>download(result),'gd-primary'),
    button('Open verification',()=>{dlg.close();cockpitNavigate('verification');}));
  }
 }
 function updateLive(){
  if(!livePanel)return;
  const s=readCockpitWorkspace();
  livePanel.replaceChildren(el('p','gd-kicker','ACTIVE PROJECT � REFERENCE SIGNALS'));
  const grid=el('div','gd-metrics');
  for(const sample of s.samples.slice(0,4)){
   const card=el('div','gd-metric');
   card.append(el('small','',sample.id),el('strong','',sample.quality==='valid'&&s.status!=='ready'&&s.status!=='stopped'&&Number.isFinite(sample.value)?sample.value.toFixed(2)+' '+sample.unit:'Unavailable'));
   grid.append(card);
  }
  livePanel.append(grid,el('p','gd-note',s.status+' � '+s.clockMs+' ms � synthetic reference'));
 }
 const timer=setInterval(updateLive,750);
 dlg.addEventListener('close',()=>{clearInterval(timer);dlg.remove();});document.body.append(dlg);render();dlg.showModal();
}
