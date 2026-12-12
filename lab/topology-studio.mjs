/* SPDX-License-Identifier: MIT */
import {createTopologyWorkspace} from './topology-workspace.mjs';
import {MAX_PROJECT_BYTES} from './project.mjs';
import {architectures,types} from './domain.mjs';
import {mountWorkspaceProjectHandoff} from '../ui/runtime-client.mjs';
const $=id=>document.getElementById(id);
const workspace=createTopologyWorkspace();let sharedProject=null;
const NS='http://www.w3.org/2000/svg';
function node(tag,text){const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);return e}
function svg(tag,attrs,text){const e=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e}
function table(id,rows){const body=$(id);body.replaceChildren();for(const cells of rows){const tr=node('tr');for(const value of cells)tr.append(node('td',value));body.append(tr)}}
function options(id,values){const input=$(id),old=input.value;input.replaceChildren(...values.map(([value,label])=>{const o=node('option',label);o.value=value;return o}));if(values.some(([value])=>value===old))input.value=old}
function graph(report){
 const canvas=$('graph'),cols=Math.max(1,Math.min(6,Math.ceil(Math.sqrt(report.ecus.length||1))));
 const positions=new Map(report.ecus.map((e,i)=>[e.id,{x:85+(i%cols)*150,y:50+Math.floor(i/cols)*100}]));
 canvas.setAttribute('viewBox','0 0 '+Math.max(170,cols*150+20)+' '+Math.max(110,Math.ceil(report.ecus.length/cols)*100+10));
 canvas.replaceChildren(svg('title',{},'Declared ECU connectivity; not measured or physical'));
 for(const link of report.links){
  const a=positions.get(link.from),b=positions.get(link.to);
  canvas.append(svg('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,class:link.kind+(link.endpointsEnabled?'':' disabled')}));
 }
 for(const e of report.ecus){
  const {x,y}=positions.get(e.id),group=svg('g',{class:e.enabled?'ecu':'ecu disabled'});
  group.append(svg('title',{},e.id+' — '+e.name+'; '+(e.enabled?'enabled':'disabled')));
  group.append(svg('rect',{x:x-63,y:y-21,width:126,height:42,rx:5}));
  group.append(svg('text',{x,y:y+4,'text-anchor':'middle'},e.id.length>16?e.id.slice(0,15)+'…':e.id));
  canvas.append(group);
 }
}
function render(){
 const p=workspace.snapshot(),r=workspace.report();
 $('summary').textContent=p.name+' | '+r.kind+' / '+r.architecture+' | '+r.ecus.length+' ECUs | '+r.services.length+' services | '+r.links.length+' declared links';
 $('components').textContent=r.networkComponents.map(x=>x.join(', ')).join(' | ')||'No enabled ECUs';
 options('from',r.ecus.map(e=>[e.id,e.id+' — '+e.name]));
 options('to',r.ecus.map(e=>[e.id,e.id+' — '+e.name]));
 for(const id of ['connect','disconnect'])$(id).disabled=r.ecus.length<2;
 table('ecus',r.ecus.map(e=>[e.id,e.enabled?'Enabled':'Disabled',e.allocatedCpu,e.remainingCpu,e.declaredCost,e.services.join(', ')]));
 table('services',r.services.map(s=>[s.id,s.ecu,s.available?'Available':'Unavailable',s.signal,s.unit,s.requires.join(', ')]));
 table('links',r.links.map(l=>[l.kind,l.from,l.to,l.endpointsEnabled?'Enabled endpoints':'Disabled endpoint']));
 table('dependencies',r.dependencies.map(d=>[d.fromService,d.toService,d.fromEcu,d.toEcu,d.network]));
 $('warnings').textContent=r.warnings.length?r.warnings.map(w=>w.code+': '+w.fromService+' → '+w.toService).join('\n'):'No missing declared network paths.';
 $('comparison').textContent=JSON.stringify(workspace.comparison(),null,2);graph(r);
}
function action(fn){try{const result=fn();render();$('status').textContent=result===false?'No change.':'Updated offline configuration.'}catch(error){$('status').textContent=String(error.message||error)}}
function download(name,text){const url=URL.createObjectURL(new Blob([text],{type:'application/json'}));const a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
options('kind',Object.keys(types).map(x=>[x,x]));options('architecture',architectures.map(x=>[x,x]));$('kind').value='EV';$('architecture').value='zonal';
$('new').addEventListener('click',()=>{if(confirm('Replace the current offline topology and its undo history?'))action(()=>{workspace.newTemplate($('kind').value,$('architecture').value);sharedProject?.invalidate()})});
for(const id of ['connect','disconnect'])$(id).addEventListener('click',()=>action(()=>workspace[id]($('from').value,$('to').value,$('kind-link').value)));
$('undo').addEventListener('click',()=>action(()=>workspace.undo()));$('redo').addEventListener('click',()=>action(()=>workspace.redo()));
$('baseline').addEventListener('click',()=>action(()=>workspace.setBaseline()));
$('export').addEventListener('click',()=>action(()=>download('zarc-topology-project.json',workspace.exportProject())));
$('report').addEventListener('click',()=>action(()=>download('zarc-topology-report.json',JSON.stringify({report:workspace.report(),comparison:workspace.comparison(),acceptance:'NOT RUN'},null,2))));
$('import').addEventListener('change',async event=>{
 const input=event.currentTarget,file=input.files[0];input.value='';if(!file)return;
 const token=workspace.beginImport();
 try{
  if(file.size>MAX_PROJECT_BYTES)throw Error('Project exceeds the 2,000,000-byte limit.');
  const text=await file.text();if(!workspace.isCurrentImport(token))return;
  action(()=>{const installed=workspace.installImport(token,text,p=>confirm('Replace the current topology with '+p.name+'?'));if(installed)sharedProject?.invalidate();return installed});
 }catch(error){if(workspace.isCurrentImport(token))$('status').textContent=String(error.message||error)}
}); 
sharedProject=mountWorkspaceProjectHandoff({elements:{token:$('sharedToken'),load:$('sharedLoad'),save:$('sharedSave'),status:$('sharedStatus')},snapshot:()=>workspace.snapshot(),install:p=>{const token=workspace.beginImport();if(!workspace.installImport(token,JSON.stringify(p),()=>true))throw Error('Shared project installation failed');render()}});
globalThis.addEventListener('pagehide',event=>{if(!event.persisted)sharedProject?.close()});
render();
