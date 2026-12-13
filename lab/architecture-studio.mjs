import {Project,template,types,architectures,ecu} from './domain.mjs';
import {parseProject,serializeProject,MAX_PROJECT_BYTES,createSessionLedger} from './project.mjs';
import {inspectArchitecture,compareArchitecture,editConnection,buildVariantMatrix,hardwareInspection,portableTopology,distributedTopology} from './architecture-model.mjs';
import {createReferenceSimulation} from './simulation-reference.mjs';
import {makeArchitectureViewport} from './architecture-viewport.mjs';
import {mountWorkspaceProjectHandoff} from '../ui/runtime-client.mjs';

const $=id=>document.getElementById(id);
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);return n};
const svg=(tag,attrs,text)=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n};
const ledger=createSessionLedger();
let project=new Project(),baseline=project.snapshot(),selected=baseline.ecus[0]?.id,engine=createReferenceSimulation(project),viewport=null,preview=null;
let hardwareConfig={},sequence=0,sharedProject=null;
const message=t=>$('status').textContent=t;
const action=fn=>{try{fn()}catch(e){message(e.message)}};
function options(id,rows){
 const node=$(id),old=node.value;node.replaceChildren(...rows.map(([value,label])=>{const o=el('option',label);o.value=value;return o}));
 if(rows.some(r=>r[0]===old))node.value=old;
}
function download(name,value){
 const blob=new Blob([typeof value==='string'?value:JSON.stringify(value,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function table(id,headers,rows){
 const tableNode=$(id),head=el('thead'),row=el('tr');
 for(const name of headers)row.append(el('th',name));head.append(row);
 const body=el('tbody');for(const values of rows){const r=el('tr');for(const value of values)r.append(el('td',value));body.append(r)}
 tableNode.replaceChildren(head,body);
}
function select(id){selected=id;preview=null;$('impact').textContent='';render()}
function draw(a){
 const graph=$('topology'),pos=new Map(a.layout.nodes.map(n=>[n.id,n]));
 graph.setAttribute('viewBox','0 0 '+a.layout.width+' '+a.layout.height);
 graph.setAttribute('height',String(Math.min(640,a.layout.height)));
 const elements=[];
 for(const l of a.links){
  const from=pos.get(l.from),to=pos.get(l.to);
  elements.push(svg('line',{x1:from.x,y1:from.y,x2:to.x,y2:to.y,class:l.kind==='network'?'network-edge':'power-edge','stroke-dasharray':l.endpointsEnabled?'none':'6 5'}));
 }
 for(const n of a.layout.nodes){
  const e=a.ecus.find(e=>e.id===n.id);
  const group=svg('g',{class:'ecu-node'+(e.enabled?'':' disabled')+(e.id===selected?' selected':''),role:'button',tabindex:'0','aria-label':e.name+' '+e.id,'aria-pressed':e.id===selected});
  group.append(svg('rect',{x:n.x-94,y:n.y-28,width:188,height:56,rx:7}),svg('text',{x:n.x,y:n.y-5,'text-anchor':'middle'},e.id),svg('text',{x:n.x,y:n.y+15,'text-anchor':'middle'},e.enabled?'CPU '+e.allocatedCpu+' / '+e.declaredCpu:'Removed'));
  group.addEventListener('click',()=>select(e.id));group.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select(e.id)}});
  elements.push(group);
 }
 graph.replaceChildren(...elements);
}
function rebuildPortControls(){
 const config=engine.snapshot().model.hardwareConfig,driven=new Set(config.connections.map(c=>c.to));
 $('portControls').replaceChildren(...config.ports.filter(p=>!driven.has(p.id)&&p.kind!=='timer').map(p=>{
  const label=el('label',p.id+' · '+p.kind+' '),control=el('input');control.type='number';control.min=0;
  control.max=p.kind==='counter'?1:({gpio:1,adc:65535,dac:65535,pwm:10000}[p.kind]);control.step=1;
  control.value=p.kind==='counter'?0:p.initial;control.dataset.port=p.id;label.append(control);return label;
 }));
}
function renderHardware(){
 const h=hardwareInspection(engine.snapshot().model);
 $('hardwareTime').textContent=h.timestampMs+' ms logical time · '+engine.status;
 table('hardwareComponents',['Component','Availability'],h.components.map(c=>[c.id,c.status]));
 table('hardwareLinks',['Logical connection','Kind','Availability'],h.connections.map(c=>[c.id,c.kind,c.status]));
 table('hardwareSignals',['Signal','Source','Value','Quality'],h.signals.map(s=>[s.id,s.source,s.value===null?'Unavailable':s.value+' '+s.unit,s.quality]));
 $('limits').replaceChildren(...h.limitations.map(t=>el('li',t)));
}
function render(){
 const p=project.snapshot(),a=inspectArchitecture(p);
 if(!p.ecus.some(e=>e.id===selected))selected=p.ecus[0]?.id??null;
 $('title').textContent=p.name+' / '+p.architecture;
 $('summary').textContent=a.ecus.length+' ECUs · '+a.services.length+' services · '+a.networkComponents.length+' enabled network components';
 options('component',a.ecus.map(e=>[e.id,e.name+' ('+e.id+')']));
 $('component').value=selected??'';
 for(const id of ['from','to','host'])options(id,a.ecus.map(e=>[e.id,e.id+(e.enabled?'':' (removed)')]));
 options('service',a.services.map(s=>[s.id,s.name]));
 const current=a.ecus.find(e=>e.id===selected);
 $('selectedInfo').textContent=current?current.name+' · '+current.allocatedCpu+' / '+current.declaredCpu+' declared CPU · '+current.services.join(', '):'No ECU';
 for(const [id,index] of [['x',0],['y',1],['z',2]])$(id).value=current?.xyz[index]??0;
 $('remove').disabled=!current?.enabled||preview!==selected;
 $('preview').disabled=!current?.enabled;$('restore').disabled=!current||current.enabled;$('move').disabled=!current;
 $('assign').disabled=!a.services.length||!a.ecus.length;
 $('connect').disabled=a.ecus.length<2;$('disconnect').disabled=a.ecus.length<2;
 draw(a);
 table('deployment',['ECU','Enabled','CPU allocated','CPU remaining','Services'],a.ecus.map(e=>[e.id,e.enabled?'Yes':'No',e.allocatedCpu,e.remainingCpu,e.services.join(', ')]));
 table('dependencies',['Provider','Consumer','Provider ECU','Consumer ECU','Declared route'],a.dependencies.map(d=>[d.fromService,d.toService,d.fromEcu,d.toEcu,d.network]));
 table('warnings',['Code','Provider','Consumer'],a.warnings.map(w=>[w.code,w.fromService,w.toService]));
 table('variants',['Architecture','ECUs','Links','CPU declared','CPU allocated','Illustrative cost'],buildVariantMatrix(p.kind).map(v=>[v.architecture,v.ecus,v.networkLinks,v.declaredCpu,v.allocatedCpu,v.illustrativeCost]));
 $('comparison').textContent=JSON.stringify(compareArchitecture(baseline,p),null,2);
 try{viewport?.sync(p,selected)}catch(e){viewport?.dispose();viewport=null;$('vehicle').hidden=true;$('fallback').hidden=false;message('3D unavailable: '+e.message)}
}
function refreshEngine(){
 let next;
 try{next=createReferenceSimulation(project,{hardware:hardwareConfig})}
 catch(e){hardwareConfig={};next=createReferenceSimulation(project);message('Hardware configuration no longer matches the project; default fixture restored.')}
 engine.close();engine=next;rebuildPortControls();renderHardware();
}
function changed(fn){fn();preview=null;$('impact').textContent='';refreshEngine();render()}
function replace(p){
 const next=new Project(p),nextEngine=createReferenceSimulation(next);
 engine.close();engine=nextEngine;project=next;hardwareConfig={};baseline=project.snapshot();preview=null;ledger.commit();selected=baseline.ecus[0]?.id??null;
 $('kind').value=p.kind;$('architecture').value=p.architecture;$('impact').textContent='';rebuildPortControls();render();renderHardware();
}
options('kind',Object.keys(types).map(k=>[k,k]));options('architecture',architectures.map(a=>[a,a]));$('kind').value=baseline.kind;$('architecture').value=baseline.architecture;
$('component').onchange=()=>select($('component').value);
$('template').onclick=()=>action(()=>{ledger.beginReplacement();changed(()=>project.load(template($('kind').value,$('architecture').value)));sharedProject?.invalidate()});
$('undo').onclick=()=>action(()=>changed(()=>project.undo()));$('redo').onclick=()=>action(()=>changed(()=>project.redo()));
$('captureBaseline').onclick=()=>{baseline=project.snapshot();render();message('Comparison baseline captured in this session.')};
$('add').onclick=()=>action(()=>{const name=$('newName').value.trim();let id;do{id='custom-'+(++sequence)}while(project.snapshot().ecus.some(e=>e.id===id));changed(()=>project.add(ecu(id,name,0,0,+$('cpu').value)));select(id)});
$('preview').onclick=()=>action(()=>{const result=project.preview(selected);preview=selected;$('impact').textContent='Affected services: '+result.services.join(', ')+'; signals: '+result.signals.join(', ')+' (no safety inference).';render()});
$('remove').onclick=()=>action(()=>{if(preview!==selected)throw Error('Preview removal first');changed(()=>project.remove(selected))});
$('restore').onclick=()=>action(()=>changed(()=>project.restore(selected)));
$('move').onclick=()=>action(()=>changed(()=>project.reposition(selected,['x','y','z'].map(id=>Number($(id).value)))));
$('assign').onclick=()=>action(()=>changed(()=>project.assign($('service').value,$('host').value)));
for(const [id,operation] of [['connect','add'],['disconnect','remove']])$(id).onclick=()=>action(()=>changed(()=>editConnection(project,{action:operation,from:$('from').value,to:$('to').value,kind:$('linkKind').value})));
$('exportProject').onclick=()=>action(()=>download('zarc-project.json',serializeProject(project.snapshot())));
$('exportPortable').onclick=()=>action(()=>{const topology=portableTopology(project.snapshot(),$('portableRevision').value.trim());download('zarc-portable-topology.json',topology);message('Portable topology exported · hash exact downloaded bytes and run upstream builder · native execution NOT RUN.')});
$('exportDistributed').onclick=()=>action(()=>{const topology=distributedTopology(project.snapshot(),$('portableRevision').value.trim());download('zarc-distributed-topology.json',topology);message('Per-ECU candidate topology exported · native execution NOT RUN.')});
$('exportReport').onclick=()=>action(()=>download('zarc-architecture-report.json',{schema:1,scope:'declared-virtual-topology',architecture:inspectArchitecture(project.snapshot()),comparison:compareArchitecture(baseline,project.snapshot()),variants:buildVariantMatrix(project.snapshot().kind),hardware:hardwareInspection(engine.snapshot().model),acceptance:'NOT RUN'}));
$('importProject').onchange=async()=>{
 const input=$('importProject'),file=input.files[0];if(!file)return;const request=ledger.beginReplacement();input.value='';
 try{if(file.size>MAX_PROJECT_BYTES)throw Error('Project exceeds byte limit');const p=parseProject(await file.text());
  if(!ledger.isReplacement(request))return;if(!confirm('Replace active project and its session state?'))return;
  if(ledger.isReplacement(request)){replace(p);sharedProject?.invalidate()}
 }catch(e){if(ledger.isReplacement(request))message(e.message)}
};
$('importHardware').onchange=async()=>{
 const input=$('importHardware'),file=input.files[0];if(!file)return;const read=ledger.beginRead('hardware');input.value='';
 try{if(file.size>250000)throw Error('Hardware configuration exceeds byte limit');const data=JSON.parse(await file.text());
  if(!ledger.isRead(read))return;const next=createReferenceSimulation(project,{hardware:data});
  engine.close();engine=next;hardwareConfig=data;rebuildPortControls();renderHardware();message('Synthetic hardware configuration applied; logical time reset.');
 }catch(e){if(ledger.isRead(read))message(e.message)}
};
$('view').onchange=()=>action(()=>viewport?.setMode($('view').value));
$('detail').onchange=()=>action(()=>viewport?.setDetail($('detail').value));
$('camera').onchange=()=>action(()=>viewport?.setCamera($('camera').value));
$('step').onclick=()=>action(()=>{engine.singleStep({ports:Object.fromEntries([...$('portControls').querySelectorAll('input[data-port]')].map(e=>[e.dataset.port,+e.value])),throttle:+$('throttle').value/100,switch:Number($('lamp').checked),button:Number($('button').checked),analogV:+$('analog').value,pwm:+$('pwm').value});renderHardware()});
$('resetHardware').onclick=()=>action(()=>{engine.reset();rebuildPortControls();renderHardware()});
let buildContext=null,buildTimer=null,buildId=null,buildBusy=false;
sharedProject=mountWorkspaceProjectHandoff({elements:{token:$('sharedToken'),load:$('sharedLoad'),save:$('sharedSave'),status:$('sharedStatus')},snapshot:()=>project.snapshot(),install:p=>{ledger.beginReplacement();replace(p)},onState:()=>buildControls()});
rebuildPortControls();render();renderHardware();
try{viewport=makeArchitectureViewport($('vehicle'),select);viewport.sync(project.snapshot(),selected)}
catch(e){viewport?.dispose();viewport=null;$('vehicle').hidden=true;$('fallback').hidden=false;message('3D unavailable: '+e.message)}
globalThis.addEventListener('pagehide',event=>{if(!event.persisted){sharedProject?.close();viewport?.dispose();engine.close()}});

function buildControls(){
 $('buildRead').disabled=buildBusy;$('buildStart').disabled=buildBusy||Boolean(buildId)||!buildContext?.projectBuild;
 $('buildSaveStart').disabled=buildBusy||Boolean(buildId)||!sharedProject?.readyToSave();
 $('buildCancel').disabled=buildBusy||!buildId;
 $('buildHistory').disabled=buildBusy||!buildContext?.projectBuild;
}
function showBuild(job){
 if(!job){$('buildStatus').textContent='No project build in this host session.';$('buildResult').textContent='';buildId=null;return}
 const binding=job.storedProjectBinding==='MATCHED_STORED_REVISION'?'matches saved revision at observation':job.storedProjectBinding==='STALE_STORED_REVISION'?'STALE: prior saved revision; not evidence for current project':'Saved revision match unconfirmed; not evidence for current project';
 $('buildResult').textContent=JSON.stringify(job,null,2);$('buildStatus').textContent=job.state+' · build project '+job.context.name+' · '+binding+(job.progress?' · '+job.progress.phase+' · '+job.progress.completed.length+'/'+job.progress.total_nodes+' ECUs (provisional checkpoint)':'')+' · acceptance NOT RUN';
 buildId=['PREPARING','RUNNING'].includes(job.state)?job.id:null;
 if(buildId&&buildTimer===null)buildTimer=setTimeout(()=>{buildTimer=null;void refreshBuild()},1000);
}
async function refreshBuild(){
 if(buildBusy)return;
 buildBusy=true;buildControls();
 try{showBuild(await sharedProject.build('status'))}catch(error){$('buildStatus').textContent=error.message+' · retry status, retained evidence is not discarded'}
 finally{buildBusy=false;buildControls()}
}
$('buildRead').onclick=async()=>{
 if(buildBusy)return;buildBusy=true;buildControls();
 try{
  buildContext=await sharedProject.context();
  $('buildIdentity').textContent=JSON.stringify(buildContext,null,2);
  showBuild(await sharedProject.build('status'));
 }catch(error){buildContext=null;$('buildStatus').textContent=error.message+' · load shared workspace with operator token first'}
 finally{buildBusy=false;buildControls()}
};
$('buildStart').onclick=async()=>{
 if(buildBusy||buildId||!buildContext?.projectBuild)return;
 if(!confirm('Build the exact saved active workspace project '+buildContext.name+' using '+(buildContext.projectBuildMode??'HOST_COMPOSITION')+'? Unsaved editor changes are not included.'))return;
 buildBusy=true;buildControls();
 try{const {workspaceSha256,projectSha256,projectIndex}=buildContext;showBuild(await sharedProject.build('start',{workspaceSha256,projectSha256,projectIndex}))}
 catch(error){buildContext=null;$('buildStatus').textContent=error.message+' · reload stored identity before retrying'}
 finally{buildBusy=false;buildControls()}
};
$('buildSaveStart').onclick=async()=>{
 if(buildBusy||buildId||!sharedProject?.readyToSave())return;
 buildBusy=true;buildControls();
 try{
  const job=await sharedProject.saveAndBuild();
  if(job){buildContext=null;$('buildIdentity').textContent=JSON.stringify(job.context,null,2);showBuild(job)}
 }catch(error){buildContext=null;$('buildIdentity').textContent='';$('buildStatus').textContent=error.message+' · read stored identity and build status before retrying'}
 finally{buildBusy=false;buildControls()}
};
$('buildHistory').onclick=async()=>{
 if(buildBusy||!buildContext?.projectBuild)return;buildBusy=true;buildControls();
 try{$('buildHistoryResult').textContent=JSON.stringify(await sharedProject.buildHistory(),null,2)}
 catch(error){$('buildHistoryResult').textContent=error.message}
 finally{buildBusy=false;buildControls()}
};
$('buildCancel').onclick=async()=>{
 if(buildBusy||!buildId)return;buildBusy=true;buildControls();
 try{showBuild(await sharedProject.build('cancel',{id:buildId}))}catch(error){$('buildStatus').textContent=error.message}
 finally{buildBusy=false;buildControls()}
};
globalThis.addEventListener('pagehide',()=>{if(buildTimer!==null)clearTimeout(buildTimer)});
buildControls();
