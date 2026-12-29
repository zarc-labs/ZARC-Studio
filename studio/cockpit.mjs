import {openGenesisDemo} from './supplier-demo.mjs';
// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {readCockpitWorkspace,cockpitNavigate,cockpitSelectEcu,cockpitSelectProject,cockpitCommand,cockpitOpenService,cockpitPlanAllocation,cockpitApplyAllocation,cockpitControlState,cockpitReplay,cockpitValidateService,cockpitSaveService,cockpitEnsureGraphics} from './app.mjs';

import {VIEWS,NATIVE_VIEWS,filterFrames,graphLayout,compareSamples,planPositions} from './cockpit-model.mjs';
function mount(){
 const el=(tag,cls='',text='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;};
 const btn=(label,fn,cls='')=>{const n=el('button',cls,label);n.type='button';n.onclick=fn;return n;};
 const id=x=>document.getElementById(x);
 const svg=(tag,attrs={})=>{const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
 const viewport=id('vehicleViewport');
 if(!viewport||id('cockpitApp'))return;
 const marker=document.createComment('Studio vehicle viewport');
 viewport.before(marker);
 const app=el('div','cw-app');app.id='cockpitApp';
 document.querySelector('.topbar').after(app);
 const header=el('header','cw-header'),brand=el('div','cw-brand');
 brand.append(el('strong','','ZARC'),el('span','','STUDIO'),el('small','','ENGINEERING WORKSPACE'));
 const projectName=el('span','cw-project-name');
 const headerActions=el('div','cw-actions');
 const nativeButton=btn('Engineering tools',()=>openNative());
 const settings=btn('Settings',()=>{exitCockpit();id('settings').click();});
 headerActions.append(btn('Genesis demo',()=>openGenesisDemo()),btn('Search actions',()=>id('commands').click()),btn('Projects',()=>show('projects')),nativeButton,settings);
 header.append(brand,projectName,headerActions);
 const nav=el('nav','cw-nav');nav.setAttribute('aria-label','Studio workspaces');
 const navButtons=new Map();
 for(const v of VIEWS){const b=btn(v.label,()=>show(v.id));navButtons.set(v.id,b);nav.append(b);}
 const more=el('details','cw-more'),sum=el('summary','','All tools'),menu=el('div','cw-menu');
 for(const p of NATIVE_VIEWS)menu.append(btn(p[0].toUpperCase()+p.slice(1),()=>{more.open=false;openNative(p);}));
 more.append(sum,menu);nav.append(more);
 const session=el('section','cw-session');session.setAttribute('aria-label','Reference simulation controls');
 const mode=el('span','cw-badge','SYNTHETIC REFERENCE'),clock=el('span','cw-clock'),runState=el('span','cw-state');
 const run=btn('Start',()=>command('run'),'cw-primary'),step=btn('Step',()=>command('step')),stop=btn('Stop',()=>command('stop')),reset=btn('Reset',()=>command('reset'));
 const freeze=btn('Freeze display',()=>command('freeze'));
 const capture=btn('Record',()=>command('capture')),replay=btn('Open replay',()=>{traceMode='recorded';show('traces');cockpitReplay('load');refresh();});
 session.append(mode,runState,clock,run,step,stop,reset,freeze,capture,replay);
 const body=el('div','cw-body'),left=el('aside','cw-tree'),center=el('main','cw-center'),right=el('aside','cw-inspector');
 left.setAttribute('aria-label','Project hierarchy');right.setAttribute('aria-label','Context inspector');
 const title=el('h1'),subtitle=el('p','cw-subtitle'),heading=el('div','cw-heading'),titleGroup=el('div');
 titleGroup.append(el('p','cw-eyebrow','ENGINEERING WORKSPACE'),title,subtitle);
 const toolButton=btn('Open workspace tools',()=>openNative());
 heading.append(titleGroup,toolButton);
 const content=el('div','cw-content'),vehicleSlot=el('div','cw-vehicle'),display=el('div','cw-display');
 display.setAttribute('role','group');display.setAttribute('aria-label','Vehicle representation');
 const displayButtons=new Map();
 for(const [v,label] of [['xray','X-ray'],['solid','Exterior'],['network','Network'],['wireframe','Wireframe']]){
  const b=btn(label,()=>{const control=id('vehicleView');control.value=v;control.dispatchEvent(new Event('change',{bubbles:true}));updateDisplay();});
  displayButtons.set(v,b);display.append(b);
 }
 const cards=el('div','cw-cards'),viewRoot=el('div','cw-view'),plan=el('div','cw-plan');plan.hidden=true;let planMode=false;
 vehicleSlot.append(display,viewport,plan,cards);
 const planButton=btn('2D plan',()=>{planMode=!planMode;planButton.setAttribute('aria-pressed',String(planMode));viewport.hidden=planMode;plan.hidden=!planMode;if(!planMode)cockpitEnsureGraphics();lastStructure='';refresh();window.dispatchEvent(new Event('resize'));});
 planButton.setAttribute('aria-pressed','false');display.append(planButton);content.append(vehicleSlot,viewRoot);
 const replayPanel=el('section','cw-replay');replayPanel.hidden=true;
 const replaySelect=el('select');replaySelect.setAttribute('aria-label','Recorded signal');
 replaySelect.onchange=()=>{cockpitReplay('select',replaySelect.value);refresh();};
 const replayStatus=el('p','cw-subtitle'),replayValue=el('strong','cw-replay-value'),replayChart=svg('svg',{viewBox:'0 0 500 90',role:'img','aria-label':'Recorded signal chart'}),seek=el('input');seek.type='range';seek.min='0';seek.setAttribute('aria-label','Recorded sample position');
 seek.oninput=()=>{cockpitReplay('seek',seek.value);refresh();};
 const replayPlay=btn('Play recording',()=>{cockpitReplay('play');refresh();});
 const replayPrev=btn('Previous',()=>{cockpitReplay('previous');refresh();});
 const replayNext=btn('Next',()=>{cockpitReplay('next');refresh();});
 replayPanel.append(sectionTitle('Offline recording'),replayValue,replayChart,replaySelect,replayPlay,replayPrev,replayNext,seek,replayStatus,
  btn('Load last capture',()=>{cockpitReplay('load');refresh();}),btn('Import or inspect recordings',()=>openNative('measurement')));
 center.append(heading,content,replayPanel);body.append(left,center,right);
 const timeline=el('section','cw-timeline'),tlHead=el('div','cw-tl-head'),tlBody=el('div','cw-tl-body');
 const tlToggle=btn('Collapse timeline',()=>{tlBody.hidden=!tlBody.hidden;tlToggle.textContent=tlBody.hidden?'Expand timeline':'Collapse timeline';tlToggle.setAttribute('aria-expanded',String(!tlBody.hidden));});
 tlToggle.setAttribute('aria-expanded','true');
 tlHead.append(el('h2','','Signal timeline'),tlToggle);timeline.append(tlHead,tlBody);
 const footer=el('footer','cw-footer','ZARC Studio · Synthetic reference data · No physical control');
 const back=btn('Return to cockpit',()=>enterCockpit(),'cw-return');back.hidden=true;
 app.append(header,nav,session,body,timeline,footer);
 document.body.append(back);
 let traceMode='reference',faultTab=false;let current='vehicle',native=false,nativePage='vehicle',selection=null,contract=null,pinned=null,query='',lastStructure='',lastFrame='',lastTimeline='',lastProject='',lastSelection='';
 const names={vehicle:'Vehicle workspace',topology:'Network topology',contracts:'Signal contracts',traces:'Signal traces',evidence:'Evidence workspace',projects:'Project workspace'};
 function command(c){cockpitCommand(c);refresh();}
 function show(view){
  const v=VIEWS.find(x=>x.id===view);if(!v)return;
  current=view;nativePage=v.native;native=false;
  cockpitNavigate(v.native);
  document.body.classList.add('cw-active');back.hidden=true;
  selection=null;contract=null;lastStructure='';lastFrame='';
  if(view==='vehicle'){vehicleSlot.insertBefore(viewport,cards);}else marker.after(viewport);
  refresh();window.dispatchEvent(new Event('resize'));
 }
 function exitCockpit(){
  marker.after(viewport);viewport.hidden=false;native=true;document.body.classList.remove('cw-active');back.hidden=false;
  window.dispatchEvent(new Event('resize'));
 }
 function openNative(page=nativePage,focus){
  nativePage=page;exitCockpit();cockpitNavigate(page);
  if(focus){const target=id(focus);if(target){for(let p=target.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;target.scrollIntoView({block:'center'});target.focus({preventScroll:true});}}
 }
 function enterCockpit(){show(current);}
 function selectEcu(ecu){cockpitSelectEcu(ecu);selection={kind:'ecu',id:ecu};lastSelection='';refresh();}
 function updateDisplay(){for(const [v,b] of displayButtons)b.setAttribute('aria-pressed',String(id('vehicleView').value===v));}
 function sectionTitle(label){return el('h2','cw-section-title',label);}
 function renderTree(s){
  left.replaceChildren(el('p','cw-eyebrow','PROJECT'),el('h2','',s.project.name));
  const search=el('input','cw-search');search.type='search';search.placeholder='Filter controllers';search.setAttribute('aria-label','Filter controllers');
  const list=el('div','cw-tree-list');
  const populate=()=>{list.replaceChildren();for(const e of s.project.ecus.filter(e=>(e.name+' '+e.id).toLowerCase().includes(search.value.toLowerCase()))){
   const b=btn(e.name,()=>selectEcu(e.id));b.dataset.ecu=e.id;b.setAttribute('aria-pressed',String(s.selected===e.id));list.append(b);
  }if(!list.children.length)list.append(el('p','cw-subtitle','No matching controllers.'));};
  search.oninput=populate;populate();
  left.append(search,sectionTitle('Controllers'),list,btn('Manage projects',()=>show('projects')));
 }
 function renderInspector(s){
  const ecu=s.project.ecus.find(e=>e.id===s.selected);
  right.replaceChildren(el('p','cw-eyebrow','CONTEXT'),sectionTitle('Inspector'));
  if(current==='contracts'&&contract){
   const c=s.project.services.find(x=>x.id===contract);
   if(c){
    const host=el('select');host.setAttribute('aria-label','Service host');
    for(const e of s.project.ecus){const o=el('option','',e.name);o.value=e.id;host.append(o);}host.value=c.ecu;
    const preview=el('p','cw-subtitle'),apply=btn('Apply allocation',()=>{cockpitApplyAllocation(c.id,host.value);refresh();},'cw-primary');
    const validate=()=>{const p=cockpitPlanAllocation(c.id,host.value);preview.textContent=p.description;apply.disabled=!p.valid||host.value===c.ecu||s.status==='running';};
    host.onchange=validate;validate();
    const form=el('form','cw-edit-form'),fields={};
    for(const [key,label,value] of [['name','Service name',c.name],['version','Version',c.version],['cpu','CPU budget',c.cpu]]){
     const l=el('label','',label),input=el('input');input.value=String(value);input.required=true;
     input.type=key==='cpu'?'number':'text';if(key==='cpu'){input.min='0';input.max='10000';input.step='any';}
     fields[key]=input;l.append(input);form.append(l);
    }
    const message=el('p','cw-subtitle'),save=el('button','cw-primary','Save service');save.type='submit';
    let admission=null;
    const draft=()=>({name:fields.name.value,version:fields.version.value,cpu:fields.cpu.value.trim()===''?NaN:Number(fields.cpu.value)});
    const check=()=>{admission=cockpitValidateService(c.id,draft());message.textContent=admission.description;
     save.disabled=!admission.valid||s.status==='running'||(fields.name.value===c.name&&fields.version.value===c.version&&Number(fields.cpu.value)===c.cpu);};
    form.oninput=check;form.onsubmit=e=>{e.preventDefault();check();if(!save.disabled){cockpitSaveService(c.id,draft(),admission.token);lastStructure='';lastSelection='';refresh();}};
    form.append(message,save);check();
    right.append(el('h3','',c.name),el('p','cw-subtitle',c.id),kv([['Version',c.version],['Provider',c.ecu],['Signal',c.signal],['Unit',c.unit]]),
     sectionTitle('Service editor'),form,sectionTitle('Allocation editor'),host,preview,apply,
     btn('Full contract tools',()=>{cockpitOpenService(c.id);openNative('architecture','serviceChoice');}));return;
   }
  }
  if(!ecu){right.append(el('p','cw-subtitle','No controller selected.'));return;}
  const tabs=el('div','cw-display');
  tabs.append(btn('Inspector',()=>{faultTab=false;lastSelection='';refresh();}),btn('Faults',()=>{faultTab=true;lastSelection='';refresh();}));right.append(tabs);
  if(faultTab){
   const controls=cockpitControlState(),enabled=key=>controls.commands[key]?.enabled;
   right.append(el('h3','',ecu.name),el('p','cw-subtitle','Virtual configuration and diagnostic session only.'));
   const toggle=btn(ecu.enabled?'Disable virtual ECU':'Restore virtual ECU',()=>command('toggleEcu'));
   toggle.disabled=!enabled('ecuToggle')||s.status==='running'||s.capturing;
   right.append(toggle,el('p','cw-subtitle','Configuration changes use the existing impact review and confirmation.'));
   for(const [label,cmd,key] of [['Start diagnostic session','diagStart','diagSessionStart'],['Read fault memory','diagFaults','diagReadFaults'],['Read health','diagHealth','diagReadHealth'],['Clear virtual fault memory','diagClear','diagClearFaults'],['Stop diagnostic session','diagStop','diagSessionStop']]){
    const b=btn(label,()=>{command(cmd);lastSelection='';refresh();});b.disabled=!enabled(key);right.append(b);
   }
   right.append(el('p','cw-subtitle',controls.diagnosticStatus),el('pre','cw-diagnostic',controls.diagnosticResult));return;
  }
  right.append(el('h3','',ecu.name),el('p','cw-subtitle',ecu.id),el('span','cw-badge',ecu.enabled?'CONFIGURED ENABLED':'CONFIGURED DISABLED'),
   kv([['CPU allocation',ecu.cpu],['Position',Array.isArray(ecu.xyz)?ecu.xyz.join(' / '):'Unavailable']]));
  right.append(sectionTitle('Services'));
  const services=s.project.services.filter(x=>x.ecu===ecu.id);
  for(const service of services.slice(0,20))right.append(btn(service.name+' · '+service.version,()=>{contract=service.id;show('contracts');contract=service.id;lastSelection='';refresh();},'cw-item'));
  if(!services.length)right.append(el('p','cw-subtitle','No declared services.'));
  right.append(sectionTitle('Actions'),btn('Inspect controller',()=>openNative('hardware','selectedInfo')),
   btn(ecu.enabled?'Disable virtual ECU':'Restore virtual ECU',()=>{openNative('vehicle','ecuToggle');}),
   btn('Diagnostic tools',()=>openNative('diagnostics','diagSessionStart')));
 }
 function kv(rows){const dl=el('dl','cw-kv');for(const [k,v] of rows){dl.append(el('dt','',String(k)),el('dd','',String(v??'Unavailable')));}return dl;}
 function renderPlan(s){
  const graph=svg('svg',{viewBox:'0 0 1000 490',role:'group','aria-label':'Illustrative vehicle plan with configured controller positions'});
  const bodyPath='M150 86 C112 90 92 125 90 175 L90 305 C92 355 112 390 150 394 L750 396 C838 393 896 360 906 300 L912 240 L906 180 C896 120 838 87 750 84 Z';
  for(const [x,y] of [[190,60],[190,390],[690,60],[690,390]])graph.append(svg('rect',{x,y,width:100,height:32,rx:7,fill:'var(--cw-raised)',stroke:'var(--cw-line)'}));
  graph.append(svg('path',{d:bodyPath,fill:'var(--cw-panel)',stroke:'var(--cw-muted)','stroke-width':2}));
  graph.append(svg('rect',{x:230,y:118,width:475,height:244,rx:45,fill:'none',stroke:'var(--cw-line)','stroke-width':2}));
  graph.append(svg('rect',{x:300,y:150,width:350,height:180,rx:8,fill:'var(--cw-raised)',stroke:'var(--cw-line)'}));
  for(let x=330;x<650;x+=35)graph.append(svg('line',{x1:x,y1:150,x2:x,y2:330,stroke:'var(--cw-line)'}));
  graph.append(svg('path',{d:'M628 118 Q682 240 628 366 M282 120 Q246 240 282 360 M90 240 H912',fill:'none',stroke:'var(--cw-line)','stroke-dasharray':'5 5'}));
  const pts=planPositions(s.project.ecus),map=new Map(pts.map(p=>[p.id,p]));
  for(const l of s.project.links){const a=map.get(l.from),b=map.get(l.to);if(a&&b)graph.append(svg('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:'var(--cw-accent)','stroke-opacity':.55,'stroke-width':2,'stroke-dasharray':l.kind==='power'?'5 5':'none'}));}
  for(const p of pts){
   const ecu=s.project.ecus.find(e=>e.id===p.id),g=svg('g',{transform:'translate('+p.x+' '+p.y+')',role:'button',tabindex:0,'aria-label':ecu.name,'aria-pressed':String(s.selected===p.id)});
   g.append(svg('circle',{r:12,fill:s.selected===p.id?'var(--cw-accent)':'var(--cw-panel)',stroke:ecu.enabled?'var(--cw-accent)':'var(--cw-muted)','stroke-width':3}));
   const label=svg('text',{x:0,y:28,'text-anchor':'middle',fill:'var(--cw-text)','font-size':12});label.textContent=ecu.name.length>20?ecu.name.slice(0,18)+'…':ecu.name;g.append(label);
   g.onclick=()=>selectEcu(p.id);g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectEcu(p.id);}};graph.append(g);
  }
  plan.replaceChildren(graph,el('p','cw-subtitle','Illustrative body outline · controller positions projected from configured coordinates.'));
 }
 function renderVehicle(s){
  cards.replaceChildren();
  for(const sample of s.samples.slice(0,8)){
   const b=btn('',()=>{query='id:'+sample.id;show('traces');},'cw-card');
   b.append(el('small','',sample.id),el('strong','',sample.quality==='valid'&&s.status!=='ready'&&s.status!=='stopped'?String(Number(sample.value).toFixed(2))+' '+sample.unit:'— '+sample.unit),el('small','',sample.quality));
   cards.append(b);
  }
  updateDisplay();
 }
 function renderGraph(s){
  const graph=svg('svg',{viewBox:'0 0 600 380',role:'group','aria-label':'Configured controller network'});
  const positions=graphLayout(s.project.ecus),map=new Map(positions.map(p=>[p.id,p]));
  for(const link of s.project.links){const a=map.get(link.from),b=map.get(link.to);if(a&&b)graph.append(svg('line',{x1:a.x,y1:a.y,x2:b.x,y2:b.y,stroke:'var(--cw-line)','stroke-width':2,'stroke-dasharray':link.kind==='power'?'4 5':'none'}));}
  for(const p of positions){
   const ecu=s.project.ecus.find(e=>e.id===p.id),g=svg('g',{tabindex:0,role:'button','aria-label':ecu.name,'aria-pressed':String(s.selected===p.id),transform:'translate('+p.x+' '+p.y+')'});
   g.append(svg('circle',{r:12,fill:s.selected===p.id?'var(--cw-accent)':'var(--cw-panel)',stroke:'var(--cw-accent)','stroke-width':2}));
   const label=svg('text',{x:0,y:26,'text-anchor':'middle',fill:'var(--cw-text)','font-size':11});label.textContent=ecu.name.length>22?ecu.name.slice(0,20)+'…':ecu.name;g.append(label);
   g.onclick=()=>selectEcu(p.id);g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectEcu(p.id);}};graph.append(g);
  }
  const wrap=el('div','cw-graph');wrap.append(graph,el('p','cw-subtitle','Declared connections · schematic layout'));viewRoot.replaceChildren(wrap);
 }
 function renderContracts(s){
  const list=el('div','cw-list');
  for(const c of s.project.services){const b=btn('',()=>{contract=c.id;lastSelection='';refresh();},'cw-row');
   b.setAttribute('aria-pressed',String(contract===c.id));b.append(el('strong','',c.name),el('small','',c.version+' · '+c.signal+' · '+c.unit));list.append(b);}
  const c=s.project.services.find(x=>x.id===contract);
  const detail=el('div','cw-detail');
  if(c){detail.append(sectionTitle(c.name),kv([['Signal',c.signal],['Unit',c.unit],['Host',c.ecu],['Version',c.version]]),
   btn('Review and edit allocation',()=>{cockpitOpenService(c.id);openNative('architecture','serviceChoice');},'cw-primary'));}
  else detail.append(el('p','cw-subtitle','Select a service contract to inspect its declared interface.'));
  viewRoot.replaceChildren(list,detail);
 }
 function renderTraces(s){
  const modes=el('div','cw-display');
  for(const [mode,label] of [['reference','Reference samples'],['recorded','Recorded samples']]){
   const b=btn(label,()=>{traceMode=mode;lastFrame='';renderTraces(readCockpitWorkspace());});
   b.setAttribute('aria-pressed',String(traceMode===mode));modes.append(b);
  }
  const search=el('input','cw-search');search.type='search';search.placeholder='Filter id, unit or quality';search.value=query;search.setAttribute('aria-label','Filter signal traces');
  const rows=el('div','cw-table-wrap');
  const draw=()=>{rows.replaceChildren();const r=cockpitControlState().replay,unit=r.signals.find(x=>x.key===r.selected)?.unit??'';const source=traceMode==='recorded'?r.points.map(p=>({...p,id:r.selected,unit})):s.frames;const frames=filterFrames(source,query).slice(-200).reverse();rows.append(table(['Time ms','Signal','Value','Quality'],frames.map(f=>[f.timestampMs,f.id,f.quality==='valid'?f.value+' '+f.unit:'Unavailable',f.quality])));};
  search.oninput=()=>{query=search.value;draw();};draw();
  viewRoot.replaceChildren(modes,search,rows);
 }
 function table(head,rows){const t=el('table','cw-table'),thead=el('thead'),tr=el('tr');for(const h of head)tr.append(el('th','',String(h)));thead.append(tr);const tb=el('tbody');for(const row of rows){const r=el('tr');for(const value of row)r.append(el('td','',String(value??'—')));tb.append(r);}t.append(thead,tb);return t;}
 function exportJson(name,data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function renderEvidence(s){
  const panel=el('div','cw-detail');panel.append(sectionTitle('Reference comparison'),el('p','cw-subtitle','Pin the current displayed samples as a baseline for this browser session.'));
  panel.append(btn(pinned?'Replace baseline':'Pin baseline',()=>{pinned={project:s.project.name,clockMs:s.clockMs,samples:s.samples.map(x=>({...x}))};lastStructure='';refresh();}));
  if(pinned&&pinned.project===s.project.name){
   const rows=compareSamples(pinned.samples,s.samples);
   panel.append(table(['Signal','Baseline','Current','Delta'],rows.map(r=>[r.id,r.baseline,r.value,r.delta===null?'Unavailable':r.delta.toFixed(3)+' '+r.unit])),
    btn('Export comparison JSON',()=>exportJson('zarc-reference-comparison.json',{scope:'synthetic displayed samples',baseline:pinned,current:{clockMs:s.clockMs,samples:s.samples},rows})),
    btn('Clear baseline',()=>{pinned=null;lastStructure='';refresh();}));
  }
  panel.append(sectionTitle('Recorded evidence'),btn('Open recording and comparison tools',()=>openNative('measurement','compareRuns')),
   btn('Open verification and evidence tools',()=>openNative('verification','scenarioRun')));
  viewRoot.replaceChildren(panel);
 }
 function renderProjects(s){
  const panel=el('div','cw-detail');panel.append(sectionTitle('Open configurations'));
  for(const p of s.projects){const b=btn(p.name+' · '+p.kind,()=>{cockpitSelectProject(p.index);lastStructure='';refresh();},'cw-row');b.setAttribute('aria-pressed',String(p.index===s.activeProject));panel.append(b);}
  panel.append(btn('New project',()=>command('newProject'),'cw-primary'),btn('Export project',()=>command('exportProject')),
   btn('Open project file',()=>id('openProject').click()),btn('Undo',()=>command('undo')),btn('Redo',()=>command('redo')));
  viewRoot.replaceChildren(panel);
 }
 function refresh(){
  if(native)return;
  const s=readCockpitWorkspace(),controls=cockpitControlState();
  if(s.page!==nativePage){const destination=VIEWS.find(v=>v.native===s.page);if(destination)current=destination.id;nativePage=s.page;exitCockpit();return;}
  replayPanel.hidden=current!=='traces';
  const r=controls.replay,signalOptions=JSON.stringify(r.signals);
  if(replaySelect.dataset.options!==signalOptions){
   replaySelect.dataset.options=signalOptions;replaySelect.replaceChildren();
   for(const sig of r.signals){const o=el('option','',sig.name+' · '+sig.unit);o.value=sig.key;replaySelect.append(o);}
  }
  replaySelect.value=r.selected;replaySelect.disabled=!r.signals.length;
  seek.max=String(Math.max(0,r.count-1));seek.value=String(r.index);seek.disabled=!r.count;
  replayPlay.textContent=r.playing?'Pause recording':'Play recording';
  replayPlay.disabled=replayPrev.disabled=replayNext.disabled=!r.count;
  const selectedSignal=r.signals.find(x=>x.key===r.selected);
  replayValue.textContent=r.point?.quality==='valid'&&Number.isFinite(r.point.value)?r.point.value+' '+(selectedSignal?.unit??''):'Recorded value unavailable';
  const chartKey=JSON.stringify([r.selected,r.count,r.points[0]?.timestampMs,r.points.at(-1)?.timestampMs]);
  if(replayChart.dataset.key!==chartKey){
   replayChart.dataset.key=chartKey;replayChart.replaceChildren();
   const valid=r.points.filter(p=>p.quality==='valid'&&Number.isFinite(p.value));
   if(valid.length){
    const lo=Math.min(...valid.map(p=>p.value)),hi=Math.max(...valid.map(p=>p.value));
    let path='',connected=false;
    for(const p of r.points){
     if(p.quality!=='valid'||!Number.isFinite(p.value)){connected=false;continue;}
     const x=5+p.index/Math.max(1,r.count-1)*490,y=85-(p.value-lo)/Math.max(1e-9,hi-lo)*80;
     path+=(connected?' L':' M')+x+' '+y;connected=true;
    }
    replayChart.append(svg('path',{d:path,fill:'none',stroke:'var(--cw-accent)','stroke-width':2}));
   }
  }
  replayStatus.textContent=r.count?'Retained sample '+(r.index+1)+' / '+r.count+' · '+r.time+' ms · display only':'No retained signal loaded. Record a reference run or import a recording.';
  capture.textContent=s.capturing?'Stop recording':'Record';capture.disabled=!controls.commands.capture.enabled;
  replay.disabled=!controls.commands.inspectCapture.enabled;
  projectName.textContent=s.project.name;title.textContent=names[current];subtitle.textContent=s.project.kind+' · '+s.project.architecture;
  for(const [v,b] of navButtons)b.setAttribute('aria-current',v===current?'page':'false');
  run.textContent=s.status==='running'?'Pause':s.status==='paused'?'Resume':'Start';
  runState.textContent=s.status.toUpperCase();clock.textContent='T+'+(s.clockMs/1000).toFixed(3)+' s';
  step.disabled=!['ready','paused','stopped'].includes(s.status);stop.disabled=!['running','paused'].includes(s.status);
  freeze.textContent=s.frozen?'Resume display':'Freeze display';freeze.setAttribute('aria-pressed',String(s.frozen));
  vehicleSlot.hidden=current!=='vehicle';viewRoot.hidden=current==='vehicle';
  const structure=JSON.stringify([current,s.project,s.projects,s.activeProject,contract]);
  const selectionKey=JSON.stringify([s.selected,structure,faultTab,s.status,s.capturing,faultTab?controls.diagnosticStatus:'']);
  if(structure!==lastStructure){
   if(lastProject&&lastProject!==s.project.name)pinned=null;
   lastProject=s.project.name;lastStructure=structure;renderTree(s);
   if(current==='topology')renderGraph(s);
   if(current==='vehicle'&&planMode)renderPlan(s);
   if(current==='contracts')renderContracts(s);
   if(current==='projects')renderProjects(s);
   if(current==='evidence')renderEvidence(s);
  }
  if(selectionKey!==lastSelection){
   lastSelection=selectionKey;renderInspector(s);
   for(const b of left.querySelectorAll('[data-ecu]'))b.setAttribute('aria-pressed',String(b.dataset.ecu===s.selected));
   if(current==='topology')renderGraph(s);
   if(current==='vehicle'&&planMode)renderPlan(s);
  }
  const frameKey=JSON.stringify([s.clockMs,s.samples,s.status,query,traceMode,r.selected,r.count,pinned?.clockMs]);
  if(frameKey!==lastFrame){
   lastFrame=frameKey;
   if(current==='vehicle')renderVehicle(s);
   if(current==='traces'){
    // Preserve the search field and focus while the reference session runs.
    if(!viewRoot.contains(document.activeElement))renderTraces(s);
   }
   if(current==='evidence'&&pinned&&!viewRoot.contains(document.activeElement))renderEvidence(s);
  }
  const tail=s.frames.slice(-24).reverse();
  const tk=JSON.stringify(tail);
  if(tk!==lastTimeline){
   lastTimeline=tk;tlBody.replaceChildren();
   if(!tail.length){tlBody.append(el('p','cw-subtitle','Start or step the reference simulation to populate the timeline.'));return;}
   const byId=new Map();for(const f of tail){if(!byId.has(f.id))byId.set(f.id,[]);byId.get(f.id).push(f);}
   const times=tail.map(f=>f.timestampMs).filter(Number.isFinite),min=Math.min(...times),max=Math.max(...times);
   for(const [key,points] of byId){
    const row=btn('',()=>{query='id:'+key;show('traces');},'cw-lane');
    row.append(el('span','',key));
    const lane=svg('svg',{viewBox:'0 0 300 18',role:'img','aria-label':'Retained samples for '+key});
    lane.append(svg('line',{x1:0,y1:9,x2:300,y2:9,stroke:'var(--cw-line)'}));
    for(const f of points){const x=max===min?150:(f.timestampMs-min)/(max-min)*296+2;
     lane.append(svg('circle',{cx:x,cy:9,r:3,fill:f.quality==='valid'?'var(--cw-accent)':'#e5a450'}));}
    row.append(lane);tlBody.append(row);
   }
   tlBody.append(el('p','cw-subtitle',min+'–'+max+' ms · displayed reference samples'));
  }
 }
 toolButton.onclick=()=>openNative(current==='contracts'?'architecture':current==='traces'?'measurement':current==='evidence'?'verification':nativePage);
 document.addEventListener('keydown',e=>{
  if(native||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,textarea,select,button,[contenteditable]')||document.querySelector('dialog[open]'))return;
  if(e.key===' '){e.preventDefault();command('run');}
  else if(e.key==='.'){e.preventDefault();command('step');}
  else if(e.key==='t')tlToggle.click();
 });
 document.body.classList.add('cw-active');
 show('vehicle');
 setInterval(refresh,500);
}
if(typeof document!=='undefined')mount();
