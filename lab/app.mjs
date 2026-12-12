import {Project,Recorder,template,availability,roles,architectures,types,ecu} from './domain.mjs';
import {MAX_PROJECT_BYTES,createProject,createSessionLedger,parseProject,serializeProject} from './project.mjs';
import {makeRenderer} from './renderer.mjs';
import {createReferenceSimulation} from './simulation-reference.mjs';
import {replayScenario} from './simulation-engine.mjs';
import {importVendorCapture} from './vendor.mjs';
const $=id=>document.getElementById(id),el=(tag,txt,cls)=>{const n=document.createElement(tag);n.textContent=txt;if(cls)n.className=cls;return n};
const MAX_ASSET_BYTES=8388608; // Mirrors lab/renderer.mjs, which still enforces its own bound on the staged adapter.
let project=new Project(),ledger=createSessionLedger();let hardwareConfig={},vehicleModel='legacy',engine=createReferenceSimulation(project),simulationKey=projectKey(project.snapshot()),observation=engine.snapshot().model,pendingFault=null;let selected=project.snapshot().ecus[0].id,preview=null,renderer=null,timer=null,recording=false,rec=new Recorder(),replay=null,trend=new Recorder(180),report=null,seq=0,assetAnchors=[];
// Only physics-relevant configuration changes invalidate the run. Selection,
 // geometry, package metadata and camera changes cannot change logical time.
function projectKey(p){const used=new Set([...p.services.map(s=>s.ecu),...Object.values(hardwareConfig.roles??{}),...(hardwareConfig.ports??[]).map(port=>port.ecu)]);return JSON.stringify({parameters:{mass:p.parameters.mass,drag:p.parameters.drag,traction:p.parameters.traction},ecus:p.ecus.filter(e=>used.has(e.id)).map(({id,enabled})=>({id,enabled})),services:p.services.map(({id,ecu,signal,unit,requires})=>({id,ecu,signal,unit,requires}))})}
function replaceEngine(config=hardwareConfig,next=createReferenceSimulation(project,{hardware:config,vehicleModel})){
 stop();engine.close();engine=next;hardwareConfig=config;simulationKey=projectKey(project.snapshot());observation=engine.snapshot().model;
 rebuildPortControls();pendingFault=null;
 recording=false;rec=new Recorder();trend=new Recorder(180);$('record').textContent='Start capture';
}
function syncEngine(p){if(projectKey(p)===simulationKey)return;
 try{replaceEngine()}catch(e){replaceEngine({});message('Hardware configuration no longer matches the project; default fixture restored.')}
}
function options(id,values){const old=$(id).value;$(id).replaceChildren(...values.map(v=>{const [key,label]=Array.isArray(v)?v:[v,v];const o=el('option',label);o.value=key;return o}));if(values.some(v=>(Array.isArray(v)?v[0]:v)===old))$(id).value=old}
const message=t=>$('message').textContent=t;
function action(fn){try{fn();}catch(e){message(e.message)}}
function download(name,data){const blob=new Blob([typeof data==='string'?data:JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function readFile(file,max){if(!file||file.size>max)throw Error('Missing or oversized local file');return JSON.parse(await file.text())}
function onFile(id,max,fn){$(id).onchange=async()=>{const read=ledger.beginRead(id);try{const data=await readFile($(id).files[0],max);if(!ledger.isRead(read))return;fn(data)}catch(e){if(ledger.isRead(read))message(e.message)}finally{$(id).value=''}}}
function select(id){selected=id;preview=null;$('impact').textContent='';renderProject()}
function renderProject(){
 const p=project.snapshot();syncEngine(p);if(!p.ecus.some(e=>e.id===selected))selected=p.ecus[0]?.id??null;const e=p.ecus.find(x=>x.id===selected),av=availability(p);
 $('ecus').replaceChildren(...p.ecus.filter(e=>(e.name+' '+e.id).toLowerCase().includes($('search').value.toLowerCase())).map(e=>{const b=el('button',e.name+' · '+(e.enabled?'Available':'Removed'),e.id===selected?'selected':'');b.onclick=()=>select(e.id);return b}));
 $('inspector').replaceChildren(...(e?[el('strong',e.name),el('p',e.id+' / '+(e.enabled?'available':'removed')),el('p','Declared CPU: '+e.cpu),...p.services.filter(s=>s.ecu===e.id).map(s=>el('p',s.name+' · '+s.version+' · '+(av[s.id]?'available':'unavailable')))]:[el('p','No ECU selected')]));
 $('preview').disabled=!e?.enabled;$('remove').disabled=preview!==selected||!e?.enabled;$('restore').disabled=!e||e.enabled;$('move').disabled=!e;
 $('x').value=e?.xyz[0]??0;$('z').value=e?.xyz[2]??0;options('service',p.services.map(s=>[s.id,s.name]));options('host',p.ecus.filter(e=>e.enabled).map(e=>[e.id,e.name]));signalOptions();options('ecuType',[['','Generic controller'],...p.packages.flatMap(m=>(m.ecuTypes??[]).map(t=>[m.id+'/'+t.id,t.name]))]);
 $('vendors').replaceChildren(...p.packages.map(m=>{const n=el('div','','package');n.append(el('strong',m.id+' @ '+m.version),el('p',(m.protocol??'Custom signal schema')+' · '+(m.license??'License unspecified')),...m.signals.map(s=>el('small',m.id+'/v'+s.schemaVersion+'/'+s.id+' · '+s.unit+' ')));const b=el('button','Uninstall');b.onclick=()=>action(()=>{project.uninstall(m.id);renderProject()});n.append(b);return n}));
 const sum=project.compare();$('summary').replaceChildren(...Object.entries(sum).map(([k,v])=>el('div',k+': '+v+(k==='estimatedCost'?' illustrative units':''))));
 renderer?.sync(p,selected);renderTelemetry();
}
function replaceProject(snapshot,notice){
 const next=new Project(snapshot),nextEngine=createReferenceSimulation(next,{vehicleModel});
 ledger.commit();
 stop();project=next;replaceEngine({},nextEngine);preview=null;recording=false;rec=new Recorder();replay=null;trend=new Recorder(180);report=null;seq=0;assetAnchors=[];selected=project.snapshot().ecus[0]?.id??null;
 $('impact').textContent='';$('record').textContent='Start capture';$('replay').max=0;$('replay').value=0;$('report').disabled=true;$('result').textContent='No scenario executed.';$('applyAnchors').disabled=true;$('assetStatus').textContent='Procedural model';
 renderer?.clearAsset();clearReplay();
 $('kind').value=project.snapshot().kind;$('architecture').value=project.snapshot().architecture;$('projectName').value=project.snapshot().name;
 renderProject();message(notice);
}
function frame(){return replay?replay.at(+$('replay').value):observation.projectSamples}
function signalOptions(){const p=project.snapshot();const defs=replay?new Map(replay.frames.flatMap(frame=>frame.map(s=>[s.id,[s.id,s.id+' ('+s.unit+')']]))):new Map(p.services.map(s=>[s.signal,[s.signal,s.signal+' ('+s.unit+')']]));options('signal',[...defs.values()]);}
function showReplay(r){stop();recording=false;$('record').textContent='Start capture';replay=r;$('replay').max=Math.max(0,r.frames.length-1);$('replay').value=0;$('replay').disabled=!r.frames.length;signalOptions();renderTelemetry()}
function clearReplay(){replay=null;$('replay').disabled=true;signalOptions()}

function renderTelemetry(){
 const f=frame(),speed=f.find(s=>s.id==='speed'),s=observation.vehicle,fmt=(x,u='')=>x?.quality==='valid'?x.value.toFixed(2)+u:'Unavailable';
 const get=id=>f.find(s=>s.id===id);
 $('metrics').replaceChildren(...[['Velocity',speed?.quality==='valid'?(speed.value*3.6).toFixed(1)+' km/h':'Unavailable'],['Acceleration',fmt(get('acceleration'),' m/s²')],['Distance',fmt(get('position'),' m')],['Energy',fmt(get('energy'),' kWh')],['Time',((f[0]?.timestampMs??0)/1000).toFixed(1)+' s'],...(!replay&&observation.metadata.vehicleModel==='si-motion/1'&&get('position')?.quality==='valid'?[['X',s.x.toFixed(2)+' m'],['Y',s.y.toFixed(2)+' m'],['Yaw rate',s.yawRate.toFixed(3)+' rad/s']]:[])].map(([k,v])=>{const n=el('div','','metric');n.append(el('small',k),el('strong',v));return n}));
 $('source').textContent=replay?'REPLAY · ORIGINAL PROVENANCE RETAINED':'SIMULATED';$('samples').replaceChildren(...f.filter(s=>(s.id+' '+s.source).toLowerCase().includes($('filter').value.toLowerCase())).map(s=>{const n=el('div','','sample');n.append(el('small',s.id+' · '+s.source),el('strong',fmt(s,' '+s.unit)),el('small',s.quality+' · '+s.sourceKind+' · '+s.timestampMs+' ms'));return n}));
 const ctx=$('plot').getContext('2d');ctx.clearRect(0,0,1000,160);const series=(replay?replay.frames.slice(0,+$('replay').value+1).slice(-180):trend.frames).map(f=>f.find(s=>s.id===$('signal').value));const vals=series.filter(s=>s?.quality==='valid').map(s=>s.value);const lo=Math.min(0,...vals),hi=Math.max(1,...vals);ctx.strokeStyle='#294157';for(let i=1;i<4;i++){ctx.beginPath();ctx.moveTo(0,i*40);ctx.lineTo(1000,i*40);ctx.stroke()}ctx.strokeStyle='#65e8c1';ctx.lineWidth=2;ctx.beginPath();let drawing=false;series.forEach((s,i)=>{if(s?.quality!=='valid'){drawing=false;return}const x=10+i*980/Math.max(1,series.length-1),y=145-(s.value-lo)/(hi-lo)*130;if(drawing)ctx.lineTo(x,y);else ctx.moveTo(x,y);drawing=true});ctx.stroke();ctx.fillStyle='#a7bacd';ctx.font='13px system-ui';ctx.fillText(hi.toFixed(2),8,14);ctx.fillText(lo.toFixed(2),8,157);
 $('captureStatus').textContent='Capture: '+(recording?'active':'stopped')+' · '+rec.frames.length+' frames retained · '+rec.dropped+' oldest frames dropped';if(!replay)renderer?.motion(s);
 $('simulationStatus').textContent=observation.metadata.fidelity+' · '+engine.status+' · '+observation.vehicle.timeMs+' ms';
 $('hardwareSamples').replaceChildren(...[...observation.hardwareSamples,...observation.peripheralSamples].map(s=>{const n=el('div','','sample');n.append(el('small',s.id+' · '+s.source),el('strong',fmt(s,' '+s.unit)),el('small',s.quality+' · simulated · '+s.timestampMs+' ms'));return n}));
 $('simStep').disabled=!!replay||!['ready','paused','stopped'].includes(engine.status);
 $('simStop').disabled=!['running','paused'].includes(engine.status);
 $('saveCheckpoint').disabled=!!replay||engine.status==='failed';
}
function stop(){if(timer!==null){clearInterval(timer);timer=null}if(['running','paused'].includes(engine.status))engine.stop();$('run').textContent='Run'}
function rebuildPortControls(){
 const config=observation.hardwareConfig,driven=new Set(config.connections.map(c=>c.to));
 $('customPorts').replaceChildren(...config.ports.filter(p=>!driven.has(p.id)&&p.kind!=='timer').map(p=>{
  const label=el('label',p.id+' · '+p.kind+' '),control=document.createElement('input');
  control.type='number';control.min=0;control.max=p.kind==='counter'?1:({gpio:1,adc:65535,dac:65535,pwm:10000}[p.kind]);control.step=1;control.value=p.kind==='counter'?0:p.initial;control.dataset.port=p.id;label.append(control);return label;
 }));
 const targets=[...observation.metadata.components.map(id=>['fixture:shutdown:'+id,'Fixture shutdown: '+id]),...['speed-sensor','temperature-sensor','voltage-sensor'].map(id=>['fixture:stale:'+id,'Fixture stale: '+id]),...observation.metadata.connections.map(c=>['fixture:interruption:'+c.id,'Fixture interruption: '+c.id]),...config.ports.map(p=>['port:shutdown:'+p.id,'Port shutdown: '+p.id]),...config.ports.filter(p=>p.direction==='input').map(p=>['port:stale:'+p.id,'Port stale: '+p.id]),...config.connections.map(c=>['port:interruption:'+c.id,'Port interruption: '+c.id])];
 options('faultTarget',targets);
}
function simulationInput(){const ports=Object.fromEntries([...$('customPorts').querySelectorAll('input[data-port]')].map(e=>[e.dataset.port,+e.value]));
 const queued=pendingFault?[pendingFault.fault]:[];
 return {ports,faults:pendingFault?.group==='fixture'?queued:[],peripheralFaults:pendingFault?.group==='port'?queued:[],throttle:+$('throttle').value/100,brake:+$('brake').value/100,steering:+$('steering').value/100,friction:+$('friction').value,switch:Number($('hwSwitch').checked),button:Number($('hwButton').checked),analogV:+$('hwAnalog').value,pwm:+$('hwPwm').value}}
function acceptStep(result){pendingFault=null;observation=result.model;const f=frame();trend.add(f);if(recording)rec.add(f);renderTelemetry()}
function tick(){try{acceptStep(engine.step(simulationInput()))}catch(e){stop();message(e.message);renderTelemetry()}}
options('mode',roles);options('kind',Object.keys(types));options('architecture',architectures);$('architecture').value='zonal';$('mode').value='Engineer';$('projectName').value=project.snapshot().name;
$('mode').onchange=()=>{$('guide').textContent={Explorer:'Explore components, orbit the vehicle and drive the synthetic model.',Student:'Try removing an ECU and observe downstream dependency effects.',Engineer:'Inspect resources, virtual deployment and time-aligned signals.',Developer:'Import versioned vendor definitions and examine signal provenance.',OEM:'Compare alternative architectures using declared assumptions.',Executive:'Demonstrate architecture consolidation with illustrative costs.'}[$('mode').value]};$('mode').onchange();
$('template').onclick=()=>action(()=>{ledger.beginReplacement();const next=template($('kind').value,$('architecture').value);stop();project.load(next);preview=null;replaceEngine({});clearReplay();trend=new Recorder(180);renderProject()});
$('undo').onclick=()=>action(()=>{project.undo();preview=null;renderProject()});$('redo').onclick=()=>action(()=>{project.redo();preview=null;renderProject()});$('search').oninput=renderProject;
$('preview').onclick=()=>action(()=>{const p=project.preview(selected);preview=selected;$('impact').textContent='Virtual impact: '+p.services.join(', ')+'\nSignals: '+p.signals.join(', ')+'\nNo safety inference.';renderProject()});
$('remove').onclick=()=>action(()=>{if(preview!==selected)return;project.remove(selected);preview=null;renderProject()});$('restore').onclick=()=>action(()=>{project.restore(selected);preview=null;renderProject()});
$('move').onclick=()=>action(()=>{const e=project.snapshot().ecus.find(e=>e.id===selected);project.reposition(selected,[+$('x').value,e.xyz[1],+$('z').value]);preview=null;renderProject()});
$('add').onclick=()=>action(()=>{const p=project.snapshot(),kind=p.packages.flatMap(m=>(m.ecuTypes??[]).map(t=>({...t,key:m.id+'/'+t.id}))).find(t=>t.key===$('ecuType').value);let id;do{id='custom-'+(++seq)}while(p.ecus.some(e=>e.id===id));const e=ecu(id,$('ecuName').value,0,1,kind?.cpu??12);if(kind)e.cost=kind.cost;project.add(e);select(id)});
$('assign').onclick=()=>action(()=>{project.assign($('service').value,$('host').value);preview=null;renderProject();message('Virtual service placement validated against declared CPU and capabilities.')});
$('update').onclick=()=>action(()=>{project.updateService($('service').value,$('version').value);renderProject();message('Virtual version updated. Undo reverses configuration.')});
$('save').onclick=()=>action(()=>download('zarc-project.json',serializeProject(project.snapshot())));onFile('vendor',250000,m=>{project.install(m);renderProject();message('Declarative package installed; no executable code loaded.')});
$('new').onclick=()=>action(()=>{
 const snapshot=createProject({name:$('projectName').value,kind:$('kind').value,architecture:$('architecture').value});
 const request=ledger.beginReplacement();
 if(!confirm('Create "'+snapshot.name+'" and replace the active project? Unsaved changes and session state will be discarded.')){message('New project cancelled; the active session is unchanged.');return}
 if(!ledger.isReplacement(request))return;
 replaceProject(snapshot,'New project "'+snapshot.name+'" created; previous session state was replaced.');
});
$('load').onchange=async()=>{
 const file=$('load').files[0];if(!file)return;
 const request=ledger.beginReplacement();
 try{
  if(file.size>MAX_PROJECT_BYTES)throw Error('Project exceeds the 2,000,000-byte UTF-8 limit');
  const text=await file.text();if(!ledger.isReplacement(request))return;
  const snapshot=parseProject(text);
  if(!ledger.isReplacement(request))return;
  if(!confirm('Open "'+snapshot.name+'" and replace the active project? Unsaved changes and session state will be discarded.')){message('Open cancelled; the active session is unchanged.');return}
  if(!ledger.isReplacement(request))return;
  replaceProject(snapshot,'Project "'+snapshot.name+'" opened from local file.');
 }catch(e){if(ledger.isReplacement(request))message('Project import rejected: '+e.message)}
 finally{$('load').value=''}
};
$('run').onclick=()=>action(()=>{if(timer!==null){clearInterval(timer);timer=null;engine.pause();$('run').textContent='Run';renderTelemetry();return}if(replay){message('Return to simulation before running.');return}if(engine.status==='paused')engine.resume();else engine.start();$('run').textContent='Pause';timer=setInterval(tick,100);renderTelemetry()});
$('simStep').onclick=()=>action(()=>{if(engine.status==='stopped'){engine.start();engine.pause()}acceptStep(engine.singleStep(simulationInput()))});
$('simStop').onclick=()=>{stop();renderTelemetry()};
$('queueFault').onclick=()=>action(()=>{const [group,kind,target]=$('faultTarget').value.split(':'),durationTicks=+$('faultTicks').value;if(!Number.isInteger(durationTicks)||durationTicks<1||durationTicks>1000)throw Error('Fault duration must be 1–1000 logical ticks');pendingFault={group,fault:{target,kind,durationTicks}};message('Synthetic fault queued for next logical step: '+kind+' '+target)});
$('saveCheckpoint').onclick=()=>action(()=>download('zarc-simulation-checkpoint.json',engine.checkpoint()));
onFile('loadCheckpoint',2000000,data=>{if(engine.status==='running')throw Error('Pause simulation before restoring a checkpoint');const result=engine.restore(data);observation=result.model;pendingFault=null;clearReplay();recording=false;rec=new Recorder();trend=new Recorder(180);$('record').textContent='Start capture';renderTelemetry();message('Synthetic checkpoint restored; capture and trends restarted.')});
$('motionModel').onchange=()=>{const previous=vehicleModel;try{const selectedModel=$('motionModel').value;const next=createReferenceSimulation(project,{hardware:hardwareConfig,vehicleModel:selectedModel});vehicleModel=selectedModel;replaceEngine(hardwareConfig,next);clearReplay();report=null;$('report').disabled=true;$('result').textContent='No scenario executed for selected model.';renderTelemetry();message('Synthetic model changed; motion and capture restarted.')}catch(e){$('motionModel').value=previous;message(e.message)}};
onFile('loadHardware',250000,data=>{replaceEngine(data);clearReplay();renderTelemetry();message('Declarative synthetic hardware loaded; simulation restarted.')});
$('reset').onclick=()=>action(()=>{stop();observation=engine.reset().model;pendingFault=null;rebuildPortControls();trend=new Recorder(180);renderTelemetry()});$('record').onclick=()=>{if(replay){message('Return to simulation before capture.');return}recording=!recording;if(recording)rec=new Recorder();$('record').textContent=recording?'Stop capture':'Start capture';renderTelemetry()};
$('export').onclick=()=>download('zarc-recording.json',rec.export());onFile('importRecord',12e6,data=>showReplay(Recorder.import(data)));onFile('vendorCapture',12e6,data=>showReplay(importVendorCapture(project.snapshot().packages,data)));$('live').onclick=()=>{clearReplay();renderTelemetry()};$('replay').oninput=renderTelemetry;$('filter').oninput=renderTelemetry;$('signal').onchange=renderTelemetry;
$('test').onclick=()=>action(()=>{const kind=$('scenario').value,inputs=Array.from({length:100},(_,i)=>({throttle:kind==='brake'&&i>=50?0:.65,brake:kind==='brake'&&i>=50?.7:0,steering:kind==='wet'?.4:0,friction:kind==='wet'?.3:1}));const candidate=createReferenceSimulation(project,{hardware:hardwareConfig,vehicleModel});let out;try{const result=replayScenario(candidate,inputs,{captureLimit:100});const record=new Recorder(100);for(const frame of result.frames)record.add(frame.model.projectSamples);out={provider:result.final.model.metadata.fidelity,final:result.final.model.vehicle,record:record.export()}}finally{candidate.close()}const checks={finiteSpeed:Number.isFinite(out.final.speed),nonnegativeSpeed:out.final.speed>=0,time:out.final.timeMs===10000};report={classification:'internal synthetic candidate; not formal verification',scenario:kind,checks,...out};$('result').textContent=JSON.stringify({provider:out.provider,checks,final:out.final},null,2);$('report').disabled=false});$('report').onclick=()=>download('zarc-scenario-report.json',report);
$('large').onchange=()=>document.body.classList.toggle('large',$('large').checked);$('view').onchange=()=>renderer?.setView($('view').value);$('camera').onchange=()=>renderer?.setCamera($('camera').value);$('quality').onchange=()=>renderer?.quality($('quality').value);
if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)$('flows').checked=false;
$('flows').onchange=()=>renderer?.setFlows($('flows').checked);
$('workspace').onchange=()=>{for(const name of ['engineering','architecture','telemetry','presentation'])document.body.classList.toggle('ws-'+name,name===$('workspace').value)};$('workspace').onchange();
/* Asset metadata is committed as one transaction with the geometry it describes. The renderer
   parses, validates and installs before it disposes anything, so only a current, successful
   completion may publish the title, the anchors and the anchor action. A rejected, superseded or
   old-session read therefore leaves the installed geometry together with its label and anchors,
   and can never report a procedural model while an imported shell is still on screen. */
function commitAsset(info,read){
 if(!renderer||!ledger.isRead(read))return false;
 assetAnchors=info.anchors??[];
 $('assetStatus').textContent=info.title+' · '+info.triangles+' triangles · '+info.materials+' materials · '+info.units;
 $('applyAnchors').disabled=!assetAnchors.length;
 return true;
}
$('asset').onchange=async()=>{
 const file=$('asset').files[0];if(!file)return;
 if(!renderer){message('3D unavailable; local asset import requires the renderer.');$('asset').value='';return}
 const read=ledger.beginRead('asset');
 try{
  if(file.size>MAX_ASSET_BYTES)throw Error('Asset exceeds the admitted size limit');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(!ledger.isRead(read))return;
  // The renderer parses and validates before it disposes anything, and this adapter only returns
  // bytes already staged here, re-checking the read at the renderer's own last boundary so no
  // stale file I/O or superseded request can reach its mutation.
  const info=await renderer.loadAsset({size:bytes.byteLength,arrayBuffer:async()=>{if(!ledger.isRead(read))throw Error('Stale asset read discarded');return bytes.buffer}});
  if(!commitAsset(info,read))return;
  message('Asset "'+info.title+'" parsed locally: '+info.triangles+' triangles, '+info.materials+' authored materials, '+info.images+' embedded texture, '+assetAnchors.length+' declared component anchors. No code, script or shader was executed.')
 }catch(e){if(!ledger.isRead(read))return;message('Asset rejected: '+e.message+'; the current asset status and anchors are unchanged.')}
 finally{$('asset').value=''}
};
$('applyAnchors').onclick=()=>action(()=>{const known=new Set(project.snapshot().ecus.map(e=>e.id)),mapped=assetAnchors.filter(a=>known.has(a.ecuId));if(!mapped.length)throw Error('No declared anchor matches a project ECU');project.edit(next=>{for(const a of mapped){const e=next.ecus.find(x=>x.id===a.ecuId);e.xyz=[Math.max(-20,Math.min(20,a.xyz[0])),Math.max(.1,Math.min(20,a.xyz[1])),Math.max(-20,Math.min(20,a.xyz[2]))]}});preview=null;renderProject();message(mapped.length+' component anchors applied from local asset metadata; '+(assetAnchors.length-mapped.length)+' unmatched anchors ignored. Undo reverses the mapping.')});
$('clearAsset').onclick=()=>{ledger.beginRead('asset');renderer?.clearAsset();assetAnchors=[];$('applyAnchors').disabled=true;$('assetStatus').textContent='Procedural model';message('Procedural vehicle restored; imported geometry is not retained.')};
function onStats(info){$('renderer').textContent=info.backend+' · '+info.fps+' fps · '+(info.mode==='auto'?'adaptive':info.mode)+' ('+info.quality+') · '+info.links+' paths · '+(info.flows?info.flows+' flows':'flows off')+(info.wheels?' · '+info.wheels+' wheels':'')+(info.asset?' · '+info.asset:'');$('renderer').title='Render loop is independent of the simulation clock. Software or reduced graphics is reported here, never silently substituted.'}
rebuildPortControls();renderProject();try{renderer=await makeRenderer($('scene'),select,onStats);renderer.setFlows($('flows').checked);renderer.quality($('quality').value);$('renderer').textContent=renderer.backend+' · measuring';renderProject()}catch(e){$('renderer').textContent='List fallback';$('scene').hidden=true;$('fallback').hidden=false;message('3D unavailable: '+e.message)}
