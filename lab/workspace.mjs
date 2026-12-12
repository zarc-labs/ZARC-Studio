import {createPerspectiveCatalog,IPC} from '../core/contracts.mjs';
import {createProject,serializeProject,MAX_PROJECT_BYTES,createProjectWorkspace,MAX_WORKSPACE_BYTES,MAX_WORKSPACE_PROJECTS,createWorkspaceRecovery,WORKSPACE_RECOVERY_KEY,createP01NativeProject,parseP01DemandSchedule} from './project.mjs';
import {availability} from './domain.mjs';
import {runtimeMeasurementViews,MeasurementSession,exportMeasurementJSON,exportMeasurementCSV} from './measurement.mjs';
import {mountInstrumentation} from './instruments.mjs';
import {makeRenderer} from './renderer.mjs';
import {createRuntimeClient,runtimeControls,mountProjectEvidencePanel} from '../ui/runtime-client.mjs';
const $=id=>document.getElementById(id);
const catalog=createPerspectiveCatalog(['architecture','runtime'].map(id=>({owner:'agent-01',requires:[],perspective:{id:'perspective.'+id,name:id,schemaVersion:1,panels:[{id:'panel.'+id,version:1,layout:{region:'center',order:0,visible:true}}],activePanelId:'panel.'+id}})));
const views=Object.freeze({
 welcome:'Start & help',architecture:'Architecture & 3D',runtime:'Local runtime & evidence',notes:'Engineering notes',project:'Project explorer',dashboard:'Dashboard',split:'Split workspace'
});
let currentView='architecture';
function navigate(id){
 if(!Object.hasOwn(views,id))return;
 if(id==='architecture'||id==='runtime')catalog.select('perspective.'+id,[]);
 currentView=id;
 for(const p of ['welcome','architecture','runtime','notes','project','dashboard'])$(p+'Pane').hidden=p!==id&&!(id==='split'&&dockPanels().includes(p));
 $('dockControls').hidden=id!=='split';
 applyDock();
 for(const p of Object.keys(views))$(p+'Tab').setAttribute('aria-pressed',String(p===id));
 $('workspaceMain').dataset.view=id;
 $('perspectiveStatus').textContent=({welcome:'Start and help · local workspace',architecture:'Architecture · synthetic project',runtime:'Runtime · host-authorized fixed profiles',notes:'Notes · local plain text · no execution',project:'Project explorer · local synthetic configurations only',dashboard:'Dashboard · shell state and observed runtime only',split:'Split · independent panels; no duplicated sessions'})[id];
 recordView(id);
 if(id==='dashboard')refreshDashboard();
}
for(const id of Object.keys(views))$(id+'Tab').onclick=()=>navigate(id);
const client=createRuntimeClient();let profile=null,descriptor=null,active=null,snapshot=null,busy=false,polling=false,timer=null,lastReport=null,epoch=0;
const message=value=>$('message').textContent=value;
let measurement=null,instrumentation=null,measurementOperation=null,measurementViews=[];
let twinRenderer=null,twinFrames=[],twinEpoch=0,twinOpening=false,twinLive=false,twinRequested=0,twinRendered=null;
let recoveryRows=[];
// Fixed illustrative positions; not CAD, motion, wiring or device health.
const twinTopology={ecus:[
 {id:'front',xyz:[1.35,.8,-.52],enabled:false},{id:'rear',xyz:[-1.35,.8,.52],enabled:false},
 {id:'body',xyz:[.8,.72,.72],enabled:false},{id:'power',xyz:[-.8,.72,-.72],enabled:false},
 {id:'hpc',xyz:[0,1.05,0],enabled:false}
 ],links:[{from:'body',to:'front'},{from:'power',to:'rear'},{from:'front',to:'hpc'},{from:'rear',to:'hpc'}]};
function clearNativeTwin(){
 ++twinEpoch;twinOpening=false;twinRenderer?.dispose();twinRenderer=null;twinFrames=[];twinLive=false;twinRequested=0;twinRendered=null;
 $('nativeTwin').hidden=true;$('nativeTwinCanvas').hidden=true;$('nativeTwinOpen').disabled=true;
 $('nativeTwinValues').textContent='';$('nativeTwinPerformance').textContent='No renderer measurements.';$('nativeTwinStatus').textContent='No admitted P01 observations.';
}
function renderNativeTwin(){
 const f=twinFrames[Number($('nativeTwinGrant').value)-1];if(!f)return;
 const key=JSON.stringify([f.sequence,twinLive,twinRequested,twinFrames.length,f.front_adc,f.rear_adc,f.front_output,f.rear_output,f.body_demand,f.power_demand,f.hpc_bits]);
 if(twinRendered===key)return;twinRendered=key;
 $('nativeTwinValues').textContent='Grant '+f.sequence+' / '+(twinLive?twinRequested:twinFrames.length)+' · '+f.logical_ms+' application logical ms\n'+
  'Front: ADC '+f.front_adc+' · output '+f.front_output+'\nRear: ADC '+f.rear_adc+' · output '+f.rear_output+
  '\nBody demand '+f.body_demand+' · Power demand '+f.power_demand+' · HPC mask '+f.hpc_bits;
 twinRenderer?.indicateNativeGrant({front:f.front_output,rear:f.rear_output,body:f.body_demand,power:f.power_demand,hpc:Number(f.hpc_bits!==0)});
}
function twinStatus(){
 $('nativeTwinStatus').textContent=(twinLive?'Provisional native capture · '+twinFrames.length+' / '+twinRequested+' application grants · acceptance NOT RUN':'Completed native batch')+
  (twinRenderer?' · '+twinRenderer.backend:'')+' · illustrative indications, not physical timing or health';
}
function admitNativeTwin(report,live=false){
 const follow=Number($('nativeTwinGrant').value)===twinFrames.length||!twinFrames.length;
 const previousLength=twinFrames.length,previousLive=twinLive;
 twinLive=live;twinRequested=live?report.requestedGrants:report.frames.length;
 if(live&&previousLive&&report.frames.length>=previousLength&&report.frames.slice(0,previousLength).every((f,i)=>JSON.stringify(f)===JSON.stringify(twinFrames[i]))){
  for(const f of report.frames.slice(previousLength))twinFrames.push({...f});
 }else{twinFrames=report.frames.map(f=>({...f}));twinRendered=null}
 $('nativeTwin').hidden=false;$('nativeTwinGrant').max=String(twinFrames.length);
 if(follow||Number($('nativeTwinGrant').value)>twinFrames.length)$('nativeTwinGrant').value=String(twinFrames.length);
 $('nativeTwinOpen').disabled=Boolean(twinRenderer)||twinOpening;twinStatus();
 renderNativeTwin();
}
$('nativeTwinGrant').oninput=renderNativeTwin;
$('nativeTwinOpen').onclick=async()=>{
 if(!twinFrames.length||twinRenderer||twinOpening)return;
 const generation=twinEpoch;twinOpening=true;$('nativeTwinOpen').disabled=true;$('nativeTwinCanvas').hidden=false;
 let candidate;
 try{
  candidate=await makeRenderer($('nativeTwinCanvas'),null,()=>{if(generation===twinEpoch&&twinRenderer)$('nativeTwinPerformance').textContent=JSON.stringify(twinRenderer.stats(),null,2)});
  if(generation!==twinEpoch){candidate.dispose();return}
  candidate.setFlows(false);candidate.sync(twinTopology,null);candidate.motion(null);twinRenderer=candidate;twinRendered=null;
  renderNativeTwin();twinStatus();$('nativeTwinPerformance').textContent=JSON.stringify(twinRenderer.stats(),null,2);
 }catch(error){candidate?.dispose();if(generation===twinEpoch){twinRenderer=null;$('nativeTwinCanvas').hidden=true;$('nativeTwinStatus').textContent='3D unavailable: '+error.message+'; native values retained.';$('nativeTwinOpen').disabled=false}}
 finally{if(generation===twinEpoch)twinOpening=false}
};
function clearMeasurement(reason='No timestamped observation for this operation.',preserveTwin=false){
 if(!preserveTwin)clearNativeTwin();instrumentation?.dispose();instrumentation=null;measurement=null;measurementOperation=null;measurementViews=[];
 for(const id of ['measurementRun','measurementClock']){$(id).replaceChildren();$(id).disabled=true;}
 $('measurementSelection').hidden=true;
 $('measurementStatus').textContent=reason;$('exportMeasurementJSON').disabled=true;$('exportMeasurementCSV').disabled=true;
}
function measurementOptions(id,values){
 const el=$(id);el.replaceChildren(...values.map(([value,label])=>{const option=document.createElement('option');option.value=value;option.textContent=label;return option}));
 el.disabled=values.length<2;
}
function renderMeasurement(){
 try{
  const view=measurementViews.find(v=>v.run===$('measurementRun').value);
  if(!view)throw Error('No admitted measurement run');
  const clock=view.clocks.find(c=>c.clockDomain===$('measurementClock').value);
  if(!clock)throw Error('No admitted observation clock');
  const record=view.record;
  const session=new MeasurementSession({identity:record.identity,provenance:record.provenance,catalog:record.catalog,capacity:record.capacity});
  for(const event of record.events)session.append(event);
  instrumentation?.dispose();instrumentation=mountInstrumentation($('measurementPanel'),session);
  instrumentation.refresh(clock);measurement=session;
  $('measurementStatus').textContent=view.run==='native'?'Native queue observation · logical event time only · '+clock.nowMs+' ms':
   view.run==='p01'?'Completed native P01 observations · application logical grants · '+clock.nowMs+' ms · not physical or shared emulator time':
   (view.run==='recorded'?'Retained Renode capture · unverified recorded values':'Native Renode firmware observation · run '+view.run.toUpperCase())+' · independent ECU uptime · '+clock.nowMs+' ms · not physical or synchronized time';
  $('exportMeasurementJSON').disabled=false;$('exportMeasurementCSV').disabled=false;
 }catch(error){const id=measurementOperation;clearMeasurement('Measurement unavailable: '+error.message+'; raw summary retained, no fallback.');measurementOperation=id;}
}
function selectMeasurementRun(){
 const view=measurementViews.find(v=>v.run===$('measurementRun').value);
 measurementOptions('measurementClock',(view?.clocks??[]).map(c=>[c.clockDomain,c.clockDomain]));
 renderMeasurement();
}
$('measurementRun').onchange=selectMeasurementRun;
$('measurementClock').onchange=renderMeasurement;
function showMeasurement(value){
 if(measurementOperation===value.operation.id)return;
 clearMeasurement(undefined,twinLive&&value.report?.profile==='p01-native');measurementOperation=value.operation.id;
 try{
  const {workspaceId,projectId,sessionGeneration,id}=value.operation;
  const identity={version:1,workspaceId,projectId,sessionGeneration,sessionId:id,providerId:descriptor.id,mode:profile.mode};
  measurementViews=runtimeMeasurementViews(identity,value.report,descriptor.version);
  if(!measurementViews.length){
   const rec=value.report.recording;
   $('measurementStatus').textContent=rec?'Sealed native recording: '+rec.observed_grants+' grants · '+rec.rows+' rows · recording and matching replay retained by host. Summary export includes digests'+(rec.host_usage?' and scoped Linux host CPU/fault/RSS counters (not ECU or GPU use)':'')+(rec.grant_host_timing?' · producer wall window '+(rec.grant_host_timing.elapsed_ns/1e9).toFixed(2)+' s · one-hour window '+rec.one_hour_wall_clock_window:' · wall-clock window not supplied')+'; acceptance NOT RUN.':'This profile has no admitted timestamped native measurement projection. Untimed observations remain in the summary.';return;
  }
  $('measurementSelection').hidden=false;
  measurementOptions('measurementRun',measurementViews.map(v=>[v.run,v.run==='native'?'Native queue':v.run==='p01'?'Native P01 campaign':v.run==='recorded'?'Recorded capture':'Run '+v.run.toUpperCase()]));
  selectMeasurementRun();
  if(measurement&&measurementViews.some(v=>v.run==='p01'))admitNativeTwin(value.report);
 }catch(error){clearMeasurement('Measurement unavailable: '+error.message+'; raw summary retained, no fallback.');measurementOperation=value.operation.id;}
}
function controls(){
 const available=runtimeControls(descriptor,profile,snapshot,Boolean(active),busy||polling);
 for(const [id,state] of Object.entries(available)){$(id).disabled=!state.enabled;$(id).title=state.reason??''}
 $('profile').disabled=!client.session||Boolean(active)||busy;
 $('connect').disabled=Boolean(active)||busy;$('token').disabled=Boolean(active)||busy;
 $('stimulus').disabled=!available.run.enabled||!descriptor?.capabilities.includes('batch-stimulus');
 $('retry').disabled=!active||busy||polling;
 $('recoveryRefresh').disabled=!client.session||Boolean(active)||busy||polling;
 $('recoveryAttach').disabled=!client.session||Boolean(active)||busy||polling||!recoveryRows.length;
 $('p01ProjectSelect').disabled=!client.session?.projectSwitch||Boolean(active)||busy||polling;
 $('exportSummary').disabled=!lastReport;
}
async function chooseProfile(){
 const requested=$('profile').value,attempt=++epoch;
 profile=client.session?.profiles.find(p=>p.id===requested)??null;descriptor=null;lastReport=null;snapshot=null;clearMeasurement();
 $('report').textContent='No result for selected profile.';renderDiagnostics();controls();
 if(!profile)return;
 try{
  const {provider}=await client.invoke(IPC.PROVIDER_CAPABILITIES,{providerId:profile.id});
  if(attempt!==epoch)return;
  if(provider.id!==profile.id)throw Error('Provider identity mismatch');
  descriptor=provider;
  $('capability').textContent=profile.mode+' · '+profile.origin+' · '+provider.health+' · '+provider.authorization.state+' · '+(provider.capabilities.join(', ')||'no admitted capabilities');
 }catch(error){if(attempt===epoch)message(error.message+'; no fallback selected')}
 controls();
}
$('connect').onclick=async()=>{
 if(active||busy)return;busy=true;descriptor=null;profile=null;lastReport=null;clearMeasurement();controls();
 resetNativeWorkspace();recoveryRows=[];$('recoveryOperation').replaceChildren();
 const token=$('token').value;$('token').value='';
 try{
  const session=await client.connect(token);
  $('identity').textContent='Host project '+session.scope.projectId+' · generation '+session.scope.sessionGeneration;
  $('profile').replaceChildren(...session.profiles.map(p=>{const option=document.createElement('option');option.value=p.id;option.textContent=p.id+' ('+p.mode+')';return option}));
  message('Connected to authorized local host.');await chooseProfile();
 }catch(error){client.disconnect();$('identity').textContent='Not connected.';$('profile').replaceChildren();message(error.message+'; no fallback selected')}
 finally{busy=false;controls();nativeWorkspaceControls()}
};
$('profile').onchange=()=>{if(!active)chooseProfile()};
function renderDiagnostics(diagnostics=[]){
 const visible=diagnostics.slice(0,24);
 $('diagnosticList').replaceChildren(...visible.map(d=>{const li=document.createElement('li');li.textContent=(String(d.code)+': '+String(d.message)).slice(0,1024);return li}));
 $('diagnosticStatus').textContent=diagnostics.length?visible.length+' of '+diagnostics.length+' observed diagnostic records':'No observed diagnostics.';
}
function display(value){
 snapshot=value;$('operation').textContent=value.operation.status+' · '+(value.cleanupPending?'cleanup/execution pending':'settled')+(value.cancelRequested?' · cancellation requested':'');
 if(value.progress)$('operation').textContent+=' · '+value.progress.observedGrants+' / '+value.progress.requestedGrants+' matched grants consumed (provisional; seal pending)';
 renderDiagnostics(value.operation.diagnostics);
 if(value.operation.diagnostics.length)message(value.operation.diagnostics.map(d=>d.code+': '+d.message).join(' · '));
 if(value.live)admitNativeTwin(value.live,true);
 else if(twinLive&&!value.report){
  if(value.operation.status!=='running'||value.cancelRequested)clearNativeTwin();
  else $('nativeTwinStatus').textContent='Last provisional observation · new snapshot unavailable · not live device health';
 }
 if(value.report){lastReport=value.report;$('report').textContent=JSON.stringify(value.report,null,2);showMeasurement(value)}
}
async function poll(){
 if(!active||polling)return;polling=true;controls();const operation=active;
 try{
  if(!operation.subscription)operation.subscription=(await client.invoke(IPC.SUBSCRIBE_OPERATION,{operationId:operation.id})).subscription;
  const value=await client.observe(operation.subscription,operation.id,operation.profileId);
  if(active!==operation)return;display(value);
  if(value.cleanupPending||['queued','running'].includes(value.operation.status)){
   timer=setTimeout(()=>{timer=null;poll()},300);
  }else{
   try{await client.invoke(IPC.UNSUBSCRIBE_OPERATION,{subscription:operation.subscription})}catch(error){message('Terminal result retained; subscription cleanup failed: '+error.message)}
   active=null;
  }
 }catch(error){if(twinLive)$('nativeTwinStatus').textContent='Observation connection interrupted · last provisional frame only';message('Observation unavailable: '+error.message+'. Retry observation; no synthetic fallback.')}
 finally{polling=false;controls()}
}
$('run').onclick=async()=>{
 if(!runtimeControls(descriptor,profile,snapshot,Boolean(active),busy||polling).run.enabled)return;
 busy=true;lastReport=null;snapshot=null;clearMeasurement();renderDiagnostics();$('report').textContent='Awaiting actual provider result.';controls();
 try{
  const input={providerId:profile.id};
  if(descriptor.capabilities.includes('batch-stimulus'))input.value=Number($('stimulus').value);
  const {operation}=await client.invoke(IPC.START_OPERATION,{kind:'runtime.run',input});
  active={id:operation.id,profileId:profile.id,subscription:null};
  snapshot={operation,cleanupPending:true,cancelRequested:false,report:null};
  $('operation').textContent=operation.status+' · awaiting observation';message('Operation admitted by host.');
 }catch(error){message(error.message+'; no fallback selected');$('report').textContent='No runtime result.'}
 finally{busy=false;controls();if(active)poll()}
};
$('stop').onclick=async()=>{
 if(!active||!runtimeControls(descriptor,profile,snapshot,true,busy||polling).stop.enabled)return;
 busy=true;controls();
 try{
  const {operation,outcome}=await client.invoke(IPC.CANCEL_OPERATION,{operationId:active.id});
  snapshot={...snapshot,operation,cancelRequested:outcome.reason==='cancellation-requested'||snapshot.cancelRequested};
  message(outcome.cancelled?'Host confirmed cancellation':outcome.reason==='cancellation-requested'?'Cancellation requested; awaiting host confirmation':outcome.reason);
 }catch(error){message(error.message)}
 finally{busy=false;controls();if(timer===null)poll()}
};
$('retry').onclick=()=>{if(timer!==null){clearTimeout(timer);timer=null}poll()};
$('recoveryRefresh').onclick=async()=>{
 if(!client.session||active||busy||polling)return;busy=true;controls();
 try{
  recoveryRows=await client.recoverable();
  $('recoveryOperation').replaceChildren(...recoveryRows.map(o=>new Option(o.operationId+' · '+o.profileId+' · '+o.status,o.operationId)));
  message(recoveryRows.length?'Recoverable operations belong to the current host/project session only.':'No recoverable operation in the current host/project session.');
 }catch(error){recoveryRows=[];$('recoveryOperation').replaceChildren();message(error.message)}
 finally{busy=false;controls()}
};
$('recoveryAttach').onclick=async()=>{
 if(!client.session||active||busy||polling)return;
 const selected=recoveryRows.find(o=>o.operationId===$('recoveryOperation').value);if(!selected)return;
 if(!confirm('Reattach to this retained host operation? This replaces its previous observation subscriptions; it does not start or cancel execution.'))return;
 busy=true;controls();
 try{
  const result=await client.recoverOperation(selected.operationId);
  $('profile').value=result.profileId;await chooseProfile();
  if(!descriptor||profile?.id!==result.profileId)throw Error('Recovered provider is not admitted');
  active={id:result.operationId,profileId:result.profileId,subscription:result.subscription};
  message('Reattached to retained host operation; no execution restarted.');
 }catch(error){message(error.message+' · refresh recovery inventory before retrying')}
 finally{busy=false;controls();if(active)poll()}
};
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('exportSummary').onclick=()=>{if(lastReport)download('zarc-runtime-observed-summary.json',JSON.stringify(lastReport,null,2),'application/json')};
$('exportMeasurementJSON').onclick=()=>{if(measurement)download('zarc-runtime-measurement.json',exportMeasurementJSON(measurement.export()),'application/json')};
$('exportMeasurementCSV').onclick=()=>{if(measurement)download('zarc-runtime-measurement.csv',exportMeasurementCSV(measurement.export()),'text/csv')};
controls();

/* Presentation preferences only; never persist credentials or runtime/project state. */
const preferenceKey='zarc-studio.workspace.display.v1';
const defaults=Object.freeze({theme:'system',text:'standard',density:'comfortable',reduceMotion:false,startup:'architecture',activity:'left',splitOrder:'architecture',favorites:[],toolbarFavorites:true,language:'en',dockFirst:'architecture',dockSecond:'runtime',dockArrangement:'columns',dockWidth:'equal',dashboardCards:['project','runtime','notes','notice']});
const dockIds=Object.freeze(['architecture','runtime','notes','project']);
const dashboardIds=Object.freeze(['project','runtime','notes','notice']);
function admittedPreferences(value){
 const v=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 const first=dockIds.includes(v.dockFirst)?v.dockFirst:(v.splitOrder==='runtime'?'runtime':'architecture');
 const second=dockIds.includes(v.dockSecond)&&v.dockSecond!==first?v.dockSecond:dockIds.find(id=>id!==first);
 return {
  theme:['system','dark','light','contrast'].includes(v.theme)?v.theme:defaults.theme,
  text:['standard','large'].includes(v.text)?v.text:defaults.text,
  density:['comfortable','compact'].includes(v.density)?v.density:defaults.density,
  reduceMotion:v.reduceMotion===true,
  startup:Object.hasOwn(views,v.startup)?v.startup:defaults.startup,
  activity:['left','right','hidden'].includes(v.activity)?v.activity:defaults.activity,
  splitOrder:['architecture','runtime'].includes(v.splitOrder)?v.splitOrder:defaults.splitOrder,
  favorites:Array.isArray(v.favorites)?[...new Set(v.favorites.filter(id=>typeof id==='string'&&Object.hasOwn(views,id)))].slice(0,7):[],
  toolbarFavorites:v.toolbarFavorites!==false,
  language:v.language==='de'?'de':'en',
  dockFirst:first,dockSecond:second,dockArrangement:v.dockArrangement==='rows'?'rows':'columns',
  dockWidth:['equal','wide','narrow'].includes(v.dockWidth)?v.dockWidth:'equal',
  dashboardCards:Array.isArray(v.dashboardCards)?dashboardIds.filter(id=>v.dashboardCards.includes(id)):[...dashboardIds]
 };
}
let preferences=defaults;
let dashboardReady=false;
try{
 const raw=localStorage.getItem(preferenceKey);
 if(raw&&raw.length<=512)preferences=admittedPreferences(JSON.parse(raw));
}catch{/* storage disabled or invalid; defaults remain usable */}
/* Localize admitted shell labels; English remains the fallback for
   engineering data, diagnostics and the independently embedded laboratory. */
const shellLabels=Object.freeze({
 commandsLabel:['Commands','Befehle'],openSettings:['Display settings','Anzeigeeinstellungen'],
 activityHeading:['Activity','Aktivität'],favoriteHeading:['Favorites','Favoriten'],recentHeading:['Recent views','Letzte Ansichten'],
 runtimeStatusHeading:['Runtime status','Laufzeitstatus'],noticeHeading:['Session notices','Sitzungshinweise'],
 activityRuntimeOpen:['Inspect runtime','Laufzeit anzeigen'],clearNotices:['Clear notices','Hinweise löschen'],
 settingsHeading:['Workspace display settings','Anzeigeeinstellungen des Arbeitsbereichs'],
 languageLabel:['Shell language','Sprache der Oberfläche'],
 languageScope:['Navigation and selected settings can be translated; engineering details, provider messages and the embedded laboratory remain English.','Navigation und ausgewählte Einstellungen sind übersetzt; technische Details, Provider-Meldungen und das eingebettete Labor bleiben Englisch.'],
 themeLabel:['Theme','Farbschema'],textLabel:['Text size','Textgröße'],densityLabel:['Panel density','Anzeigedichte'],
 motionLabel:['Reduce motion','Bewegungen reduzieren'],startupLabel:['Startup view','Startansicht'],
 activityLabel:['Activity sidebar','Aktivitätsleiste'],splitOrderLabel:['Split order','Reihenfolge der Teilansichten'],
 toolbarLabel:['Show favorite views in toolbar','Favoriten in der Symbolleiste anzeigen'],
 resetSettings:['Restore defaults','Standard wiederherstellen'],closeSettings:['Done','Fertig'],
 commandsHeading:['Workspace commands','Arbeitsbereichsbefehle'],commandSearchLabel:['Find a command','Befehl suchen'],closeCommands:['Close','Schließen']
});
const germanViews=Object.freeze({welcome:'Start & Hilfe',architecture:'Architektur & 3D',runtime:'Lokale Laufzeit & Nachweise',notes:'Technische Notizen',project:'Projektübersicht',dashboard:'Übersicht',split:'Geteilter Arbeitsbereich'});
function shellText(en,de){return preferences.language==='de'?de:en}
function viewTitle(id){return preferences.language==='de'?germanViews[id]:views[id]}
function localizedText(node,value){
 node.textContent=value;node.setAttribute('lang',preferences.language);
}
function localizeShell(){
 for(const [id,pair] of Object.entries(shellLabels))localizedText($(id),shellText(...pair));
 for(const id of Object.keys(views))localizedText($(id+'Tab'),viewTitle(id));
 $('languageSetting').value=preferences.language;
 for(const option of $('startupSetting').options)if(Object.hasOwn(views,option.value))localizedText(option,viewTitle(option.value));
 const options={
  themeSetting:{system:['System','System'],dark:['Dark','Dunkel'],light:['Light','Hell'],contrast:['High contrast','Hoher Kontrast']},
  textSetting:{standard:['Standard','Standard'],large:['Large','Groß']},
  densitySetting:{comfortable:['Comfortable','Komfortabel'],compact:['Compact','Kompakt']},
  activitySetting:{left:['Left','Links'],right:['Right','Rechts'],hidden:['Hidden','Ausgeblendet']},
  splitOrderSetting:{architecture:['Architecture first','Architektur zuerst'],runtime:['Runtime first','Laufzeit zuerst']}
 };
 for(const [id,labels] of Object.entries(options))for(const option of $(id).options)if(labels[option.value])localizedText(option,shellText(...labels[option.value]));
}
function applyPreferences(){
 const root=document.documentElement;
 root.dataset.theme=preferences.theme;root.dataset.text=preferences.text;
 root.dataset.density=preferences.density;root.dataset.motion=preferences.reduceMotion?'reduced':'system';
 $('themeSetting').value=preferences.theme;$('textSetting').value=preferences.text;
 $('densitySetting').value=preferences.density;$('motionSetting').checked=preferences.reduceMotion;
 $('startupSetting').value=preferences.startup;$('activitySetting').value=preferences.activity;$('splitOrderSetting').value=preferences.splitOrder;$('toolbarSetting').checked=preferences.toolbarFavorites;
 $('workspaceLayout').dataset.activity=preferences.activity;
 $('workspaceMain').dataset.splitOrder=preferences.splitOrder;
 $('activityPanel').hidden=preferences.activity==='hidden';$('activityToggle').setAttribute('aria-expanded',String(preferences.activity!=='hidden'));
 localizedText($('activityToggle'),preferences.activity==='hidden'?shellText('Show activity','Aktivität anzeigen'):shellText('Hide activity','Aktivität ausblenden'));
 localizeShell();renderActivity();applyDock();
 if(dashboardReady)refreshDashboard();
}
function savePreferences(next){
 preferences=admittedPreferences(next);applyPreferences();
 try{localStorage.setItem(preferenceKey,JSON.stringify(preferences));localizedText($('preferenceStatus'),shellText('Display preferences saved locally.','Anzeigeeinstellungen lokal gespeichert.'))}
 catch{localizedText($('preferenceStatus'),shellText('Display applied for this session; local storage unavailable.','Anzeige für diese Sitzung übernommen; lokaler Speicher nicht verfügbar.'))}
}
let recentViews=[],notices=[];
function viewButton(id){
 const b=document.createElement('button');b.type='button';localizedText(b,viewTitle(id));b.onclick=()=>{navigate(id);$(id+'Tab').focus()};
 if(id===currentView)b.setAttribute('aria-current','page');
 return b;
}
function renderActivity(){
 $('activityLinks').replaceChildren(...Object.keys(views).map(id=>{
  const row=document.createElement('div');row.className='activity-row';row.append(viewButton(id));
  const pin=document.createElement('button');pin.type='button';const selected=preferences.favorites.includes(id);
  localizedText(pin,selected?shellText('Unpin','Lösen'):shellText('Pin','Anheften'));pin.setAttribute('aria-label',(selected?shellText('Unpin ','Lösen: '):shellText('Pin ','Anheften: '))+viewTitle(id));pin.setAttribute('aria-pressed',String(selected));
  pin.onclick=()=>{savePreferences({...preferences,favorites:selected?preferences.favorites.filter(v=>v!==id):[...preferences.favorites,id]});$('activityLinks').querySelectorAll('button')[Object.keys(views).indexOf(id)*2+1]?.focus()};
  row.append(pin);return row;
 }));
 $('favoriteLinks').replaceChildren(...preferences.favorites.map(viewButton));
 $('favoriteToolbar').hidden=!preferences.toolbarFavorites||!preferences.favorites.length;
 $('favoriteToolbar').replaceChildren(...(preferences.toolbarFavorites?preferences.favorites.map(viewButton):[]));
 $('recentLinks').replaceChildren(...recentViews.map(viewButton));
}
function recordView(id){
 recentViews=[id,...recentViews.filter(v=>v!==id)].slice(0,7);renderActivity();
}
for(const id of ['themeSetting','textSetting','densitySetting','motionSetting','startupSetting','activitySetting','splitOrderSetting','toolbarSetting','languageSetting']){
 $(id).addEventListener('change',()=>savePreferences({...preferences,theme:$('themeSetting').value,text:$('textSetting').value,density:$('densitySetting').value,reduceMotion:$('motionSetting').checked,startup:$('startupSetting').value,activity:$('activitySetting').value,splitOrder:$('splitOrderSetting').value,...(id==='splitOrderSetting'?{dockFirst:$('splitOrderSetting').value,dockSecond:$('splitOrderSetting').value==='runtime'?'architecture':'runtime'}:{}),toolbarFavorites:$('toolbarSetting').checked,language:$('languageSetting').value}));
}
$('resetSettings').onclick=()=>savePreferences(defaults);
$('activityToggle').onclick=()=>savePreferences({...preferences,activity:preferences.activity==='hidden'?'left':'hidden'});
$('welcomeArchitecture').onclick=()=>{navigate('architecture');$('architectureTab').focus()};$('welcomeRuntime').onclick=()=>{navigate('runtime');$('runtimeTab').focus()};
$('welcomeSplit').onclick=()=>{navigate('split');$('splitTab').focus()};$('welcomeSettings').onclick=()=>openDialog('settingsDialog','themeSetting');
$('activityRuntimeOpen').onclick=()=>navigate('runtime');
function renderNotices(){
 $('sessionNotices').replaceChildren(...notices.map(text=>{const li=document.createElement('li');li.textContent=text;return li}));
 $('clearNotices').disabled=!notices.length;
 if(dashboardReady)refreshDashboard();
}
let lastMessage='',lastOperation=$('operation').textContent;
function refreshActivityStatus(){
 const operation=$('operation').textContent,message=$('message').textContent;
 $('activityRuntime').textContent=operation;
 if(dashboardReady)refreshDashboard();
 const added=[];
 if(operation!==lastOperation&&operation)added.push('Operation: '+operation.slice(0,512));
 if(message!==lastMessage&&message)added.push('Notice: '+message.slice(0,512));
 lastOperation=operation;lastMessage=message;
 if(added.length){notices=[...added.reverse(),...notices].slice(0,24);renderNotices()}
}
$('clearNotices').onclick=()=>{notices=[];renderNotices()};
const activityObserver=new MutationObserver(refreshActivityStatus);
for(const id of ['operation','message'])activityObserver.observe($(id),{childList:true,characterData:true,subtree:true});
renderNotices();applyPreferences();navigate(preferences.startup);
const germanCommands=Object.freeze(['Start und Hilfe','Architektur und 3D','Lokale Laufzeit und Nachweise','Geteilter Arbeitsbereich','Technische Notizen','Projektübersicht','Technisches Dashboard','Aktivitätsleiste umschalten','Anzeigeeinstellungen','Systemfarbschema','Helles Farbschema','Dunkles Farbschema','Hoher Kontrast','Anzeige auf Standard zurücksetzen']);
const commands=[
 ['Start and help','',()=>navigate('welcome')],
 ['Architecture and 3D','Alt+1',()=>navigate('architecture')],
 ['Local runtime and evidence','Alt+2',()=>navigate('runtime')],
 ['Split workspace','Alt+3',()=>navigate('split')],
 ['Engineering notes','Alt+4',()=>navigate('notes')],
 ['Project explorer','Alt+5',()=>navigate('project')],
 ['Engineering dashboard','Alt+6',()=>navigate('dashboard')],
 ['Toggle activity sidebar','',()=> $('activityToggle').click()],
 ['Display settings','',()=>openDialog('settingsDialog','themeSetting')],
 ['Use system theme','',()=>savePreferences({...preferences,theme:'system'})],
 ['Use light theme','',()=>savePreferences({...preferences,theme:'light'})],
 ['Use dark theme','',()=>savePreferences({...preferences,theme:'dark'})],
 ['Use high contrast theme','',()=>savePreferences({...preferences,theme:'contrast'})],
 ['Restore display defaults','',()=>savePreferences(defaults)]
];
function openDialog(id,focusId){
 const dialog=$(id);if(!dialog.open){dialog.showModal();$(focusId).focus()}
}
function renderCommands(){
 const query=$('commandSearch').value.trim().toLowerCase();
 const openNoteCommands=notes.filter(note=>!query||(note.name+' '+note.text).toLowerCase().includes(query)).map(note=>[shellText('Open note: ','Notiz öffnen: ')+note.name,'',()=>{noteSelect(note.id);navigate('notes');$('primaryNote').focus()}]);
 const found=[...commands.map(([label,key,run],index)=>({label:shellText(label,germanCommands[index]??label),search:label+' '+(germanCommands[index]??''),key,run})).filter(c=>(c.search+' '+c.key).toLowerCase().includes(query)).map(c=>[c.label,c.key,c.run]),...openNoteCommands];
 $('commandList').replaceChildren(...found.map(([label,key,run])=>{
  const button=document.createElement('button');button.type='button';button.textContent=label+(key?' · '+key:'');
  button.onclick=()=>{$('commandsDialog').close();run()};return button;
 }));
 localizedText($('commandCount'),found.length?shellText(found.length+' commands available',found.length+' Befehle verfügbar'):shellText('No matching presentation commands or notes.','Keine passenden Befehle oder Notizen.'));
}
function openCommands(){
 $('commandSearch').value='';renderCommands();openDialog('commandsDialog','commandSearch');
}
$('openCommands').onclick=openCommands;$('closeCommands').onclick=()=>$('commandsDialog').close();
$('openSettings').onclick=()=>openDialog('settingsDialog','themeSetting');$('closeSettings').onclick=()=>$('settingsDialog').close();
$('commandSearch').addEventListener('input',renderCommands);
$('commandSearch').addEventListener('keydown',event=>{
 if(event.key==='ArrowDown'&&$('commandList').firstElementChild){event.preventDefault();$('commandList').firstElementChild.focus()}
});
document.addEventListener('keydown',event=>{
 if(event.defaultPrevented||event.repeat||event.isComposing)return;
 if($('commandsDialog').open||$('settingsDialog').open||$('noteActionsDialog').open)return;
 if(event.target instanceof HTMLElement&&(event.target.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(event.target.tagName)))return;
 if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='k'){
  event.preventDefault();openCommands();return;
 }
 if(event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&['1','2','3','4','5','6'].includes(event.key)){
  event.preventDefault();const id=({'1':'architecture','2':'runtime','3':'split','4':'notes','5':'project','6':'dashboard'})[event.key];navigate(id);$(id+'Tab').focus();
 }
});

/* Scratch notes own no project or provider state. Bounded immutable text
   revisions, explicit local imports/exports, no evaluation or auto-save. */
const NOTE_COUNT=8,NOTE_BYTES=65536,NOTE_HISTORY=20,SESSION_BYTES=1024*1024;
const noteEncoder=new TextEncoder();
let notes=[],noteSequence=0,selectedNote=null,comparisonNote=null,noteImportEpoch=0,dragNoteId=null;
const RECOVERY_KEY='zarc-studio.scratch-recovery.v1';let recoveryEnabled=false,recoveryPending=false,recoveryLastWritten=null;
function checkedNoteText(value){
 if(typeof value!=='string'||value.length>NOTE_BYTES||noteEncoder.encode(value).byteLength>NOTE_BYTES)throw Error('Note exceeds 64 KiB UTF-8 or is not text');
 return value;
}
function checkedNoteName(value){
 if(typeof value!=='string')throw Error('Note name must be text');
 const name=value.trim();
 if(!name||name.length>64||/[\u0000-\u001f\u007f]/.test(name))throw Error('Note name must contain 1–64 printable characters');
 return name;
}
function noteById(id){return notes.find(n=>n.id===id)??null}
function makeNote(name,text=''){
 return {id:'note-'+(++noteSequence),name:checkedNoteName(name),text:checkedNoteText(text),savedText:null,lastExportRequest:null,undo:[],redo:[]};
}
function noteDirty(note){return note.savedText!==note.text}
function noteNotice(message){$('noteStatus').textContent=message}
function noteAction(action){try{action()}catch(error){noteNotice(error.message)}}
function noteSelect(id){
 if(!noteById(id))return;
 if(id===comparisonNote)comparisonNote=selectedNote;
 selectedNote=id;
 if(comparisonNote===selectedNote)comparisonNote=null;
 renderNotes();
}
function createNote(name,text=''){
 if(notes.length>=NOTE_COUNT)throw Error('Maximum eight open notes');
 const note=makeNote(name,text);notes.push(note);selectedNote=note.id;
 if(comparisonNote===selectedNote)comparisonNote=null;
 renderNotes();noteNotice('Opened '+note.name+' · unsaved local note');return note;
}
function renderNotes(){
 const primary=noteById(selectedNote),secondary=noteById(comparisonNote);
 $('noteTabs').replaceChildren(...notes.map(note=>{
  const button=document.createElement('button');button.type='button';
  button.textContent=note.name+(noteDirty(note)?' · unsaved':' · retained export confirmed');
  button.setAttribute('aria-pressed',String(note.id===selectedNote));
  button.onclick=()=>{noteSelect(note.id);$('primaryNote').focus()};
  button.draggable=true;
  button.addEventListener('contextmenu',event=>{event.preventDefault();openNoteActions(note.id)});
  button.addEventListener('keydown',event=>{if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){event.preventDefault();openNoteActions(note.id)}});
  button.addEventListener('dragstart',event=>{dragNoteId=note.id;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain','zarc-note-tab')});
  button.addEventListener('dragend',()=>{dragNoteId=null});
  button.addEventListener('dragover',event=>{if(dragNoteId&&dragNoteId!==note.id){event.preventDefault();event.dataTransfer.dropEffect='move'}});
  button.addEventListener('drop',event=>{
   if(!dragNoteId||dragNoteId===note.id)return;
   event.preventDefault();event.stopPropagation();
   const from=notes.findIndex(n=>n.id===dragNoteId),to=notes.indexOf(note);dragNoteId=null;
   if(from>=0&&to>=0){notes.splice(to,0,notes.splice(from,1)[0]);renderNotes();noteNotice('Note tabs reordered')}
  });
  return button;
 }));
 $('noteCompare').replaceChildren(...[null,...notes.filter(n=>n.id!==selectedNote)].map(note=>{
  const option=document.createElement('option');option.value=note?.id??'';option.textContent=note?.name??'Single editor';return option;
 }));
 $('noteCompare').value=secondary?.id??'';
 $('noteCompare').disabled=notes.length<2;
 for(const [which,note] of [['primary',primary],['secondary',secondary]]){
  $(which+'NotePane').hidden=!note;$(which+'NoteTitle').textContent=note?.name??'';
  const area=$(which+'Note');if(area.value!==(note?.text??''))area.value=note?.text??'';
 }
 $('noteEditors').dataset.split=String(Boolean(secondary));
 for(const id of ['noteExport','noteClose','noteActions'])$(id).disabled=!primary;
 $('noteAcknowledge').disabled=!primary||primary.lastExportRequest!==primary.text||!noteDirty(primary);
 $('noteUndo').disabled=!primary?.undo.length;$('noteRedo').disabled=!primary?.redo.length;
 $('noteSessionExport').disabled=!notes.length;$('noteNew').disabled=notes.length>=NOTE_COUNT;
 writeRecovery();
 if(dashboardReady)refreshDashboard();
}
function editNote(id,value){
 const note=noteById(id);if(!note)return;
 try{checkedNoteText(value)}catch(error){renderNotes();noteNotice(error.message);return}
 if(value===note.text)return;
 note.undo.push(note.text);if(note.undo.length>NOTE_HISTORY)note.undo.shift();
 note.redo=[];note.text=value;renderNotes();
 noteNotice(note.name+' · unsaved · '+noteEncoder.encode(value).byteLength+' UTF-8 bytes');
}
function historyNote(direction){
 const note=noteById(selectedNote);if(!note)return;
 const from=direction==='undo'?note.undo:note.redo,to=direction==='undo'?note.redo:note.undo;
 if(!from.length)return;
 to.push(note.text);if(to.length>NOTE_HISTORY)to.shift();note.text=from.pop();
 renderNotes();noteNotice(note.name+' · '+direction+(noteDirty(note)?' · unsaved':' · matches last export'));
}
$('noteNew').onclick=()=>noteAction(()=>{createNote($('noteName').value.trim()||'Untitled '+(noteSequence+1));$('noteName').value='';$('primaryNote').focus()});
$('primaryNote').addEventListener('input',()=>editNote(selectedNote,$('primaryNote').value));
$('secondaryNote').addEventListener('input',()=>editNote(comparisonNote,$('secondaryNote').value));
$('noteCompare').onchange=()=>{
 const id=$('noteCompare').value;comparisonNote=id!==selectedNote&&noteById(id)?id:null;renderNotes();
};
$('noteUndo').onclick=()=>historyNote('undo');$('noteRedo').onclick=()=>historyNote('redo');
$('noteClose').onclick=()=>noteAction(()=>{
 const note=noteById(selectedNote);if(!note)return;
 if(noteDirty(note)&&!confirm('Close this unsaved note? Export it first to retain the text.'))return;
 const index=notes.indexOf(note);notes.splice(index,1);
 selectedNote=notes[Math.min(index,notes.length-1)]?.id??null;
 if(comparisonNote===note.id||comparisonNote===selectedNote)comparisonNote=null;
 ++noteImportEpoch;renderNotes();noteNotice('Closed '+note.name);
});
function noteFileName(name){
 const safe=name.replace(/[^a-zA-Z0-9._-]+/g,'-').replace(/^\.+/,'').slice(0,64)||'engineering-note';
 return safe.endsWith('.txt')?safe:safe+'.txt';
}
$('noteExport').onclick=()=>noteAction(()=>{
 const note=noteById(selectedNote);if(!note)return;
 download(noteFileName(note.name),note.text,'text/plain;charset=utf-8');note.lastExportRequest=note.text;
 renderNotes();noteNotice('Export requested for '+note.name+' · verify the downloaded file, then confirm retained export.');
});
$('noteAcknowledge').onclick=()=>noteAction(()=>{
 const note=noteById(selectedNote);if(!note||note.lastExportRequest!==note.text)return;
 if(!confirm('Confirm that you have checked the exported file and retained the current note text.'))return;
 note.savedText=note.text;renderNotes();noteNotice('Retention confirmed by operator for '+note.name);
});
async function readNoteFile(file,max){
 if(!file||!Number.isSafeInteger(file.size)||file.size>max)throw Error('Local file exceeds the admitted size');
 const bytes=await file.arrayBuffer();if(bytes.byteLength>max)throw Error('Local file exceeds the admitted size');
 return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}
async function importNote(file){
 if(!file)return;
 const epoch=++noteImportEpoch;
 try{
  const text=await readNoteFile(file,NOTE_BYTES);if(epoch!==noteImportEpoch)return;
  createNote(file.name.slice(0,64),text);
 }catch(error){if(epoch===noteImportEpoch)noteNotice('Import refused: '+error.message)}
}
$('noteImport').onchange=()=>{
 const file=$('noteImport').files[0];$('noteImport').value='';return importNote(file);
};
$('notesPane').addEventListener('dragover',event=>{if(Array.from(event.dataTransfer.types).includes('Files'))event.preventDefault()});
$('notesPane').addEventListener('drop',event=>{
 if(!Array.from(event.dataTransfer.types).includes('Files'))return;
 event.preventDefault();
 if(event.dataTransfer.files.length!==1){noteNotice('Drop exactly one local text file');return}
 importNote(event.dataTransfer.files[0]);
});
function sessionDocument(){
 return {schema:'zarc-studio.scratch-notes/1',documents:notes.map(n=>({name:n.name,text:n.text})),selected:notes.findIndex(n=>n.id===selectedNote),comparison:notes.findIndex(n=>n.id===comparisonNote)};
}
function parseNoteSession(text){
 const value=JSON.parse(text);
 if(!value||value.schema!=='zarc-studio.scratch-notes/1'||!Array.isArray(value.documents)||value.documents.length>NOTE_COUNT)throw Error('Unsupported or oversized notes session');
 const docs=value.documents.map(n=>{
  if(!n||typeof n!=='object'||Array.isArray(n))throw Error('Invalid note record');
  return {name:checkedNoteName(n.name),text:checkedNoteText(n.text)};
 });
 const valid=i=>Number.isInteger(i)&&i>=0&&i<docs.length;
 if(!(docs.length?valid(value.selected):value.selected===-1)||!(value.comparison===-1||valid(value.comparison)&&value.comparison!==value.selected))throw Error('Invalid session selection');
 return {docs,selected:value.selected,comparison:value.comparison};
}
$('noteSessionExport').onclick=()=>noteAction(()=>{
 const text=JSON.stringify(sessionDocument());if(noteEncoder.encode(text).byteLength>SESSION_BYTES)throw Error('Session exceeds 1 MiB UTF-8');
 download('zarc-engineering-notes.json',text,'application/json');for(const note of notes)note.lastExportRequest=note.text;renderNotes();noteNotice('Session export requested. Verify the downloaded file; notes remain open.');
});
function installNotes(restored){
 notes=restored.docs.map(n=>makeNote(n.name,n.text));selectedNote=notes[restored.selected]?.id??null;comparisonNote=notes[restored.comparison]?.id??null;dragNoteId=null;
}
$('noteSessionImport').onchange=async()=>{
 const file=$('noteSessionImport').files[0];$('noteSessionImport').value='';if(!file)return;
 const epoch=++noteImportEpoch;
 try{
  const restored=parseNoteSession(await readNoteFile(file,SESSION_BYTES));if(epoch!==noteImportEpoch)return;
  if(notes.length&&!confirm('Replace all open notes with this session? Export any unsaved notes first.'))return;
  if(epoch!==noteImportEpoch)return;
  installNotes(restored);
  renderNotes();noteNotice('Notes session restored locally. Export to retain changes.');
 }catch(error){if(epoch===noteImportEpoch)noteNotice('Session refused: '+error.message)}
};
function refreshNoteActions(){
 const note=noteById(selectedNote),index=notes.indexOf(note);
 $('noteActionsTitle').textContent=note?.name??'No note selected';
 $('noteRename').value=note?.name??'';
 $('noteRenameApply').disabled=!note;$('noteEarlier').disabled=index<=0;$('noteLater').disabled=index<0||index>=notes.length-1;
}
function openNoteActions(id){
 if(!noteById(id))return;noteSelect(id);refreshNoteActions();$('noteActionStatus').textContent='';
 openDialog('noteActionsDialog','noteRename');
}
$('noteActions').onclick=()=>openNoteActions(selectedNote);
$('noteActionsClose').onclick=()=>{$('noteActionsDialog').close();$('noteActions').focus()};
$('noteRenameApply').onclick=()=>{
 const note=noteById(selectedNote);if(!note)return;
 try{note.name=checkedNoteName($('noteRename').value);renderNotes();refreshNoteActions();$('noteActionStatus').textContent='Note renamed locally.'}
 catch(error){$('noteActionStatus').textContent=error.message}
};
function moveSelectedNote(offset){
 const note=noteById(selectedNote),index=notes.indexOf(note),next=index+offset;
 if(index<0||next<0||next>=notes.length)return;
 notes.splice(next,0,notes.splice(index,1)[0]);renderNotes();refreshNoteActions();
 $('noteActionStatus').textContent='Note moved to position '+(next+1)+' of '+notes.length;
}
$('noteEarlier').onclick=()=>moveSelectedNote(-1);$('noteLater').onclick=()=>moveSelectedNote(1);
window.addEventListener('beforeunload',event=>{
 if(notes.some(noteDirty)){event.preventDefault();event.returnValue=''}
});
renderNotes();

/* Recovery is per-session opt-in, never stores host authorization, and never
   silently replaces open notes. An unclaimed previous copy blocks overwrites. */
function recoveryControls(message){
 $('recoveryEnable').textContent=recoveryEnabled?'Stop and delete recovery copy':'Enable for this session';
 $('recoveryEnable').disabled=recoveryPending&&!recoveryEnabled;
 $('recoveryRestore').disabled=!recoveryPending||recoveryEnabled;
 $('recoveryDiscard').disabled=!recoveryPending&&!recoveryEnabled;
 if(message!==undefined)$('recoveryStatus').textContent=message;
}
function inspectRecovery(){
 try{
  const raw=localStorage.getItem(RECOVERY_KEY);
  recoveryPending=raw!==null;
  recoveryControls(recoveryPending?'A local recovery copy exists. Restore or delete it before enabling new recovery.':'Recovery is off; no local copy detected.');
 }catch{recoveryControls('Browser storage is unavailable. Use explicit exports.')}
}
function writeRecovery(){
 if(!recoveryEnabled)return;
 try{
  const data=JSON.stringify(sessionDocument());
  if(noteEncoder.encode(data).byteLength>SESSION_BYTES)throw Error('Recovery exceeds 1 MiB');
  if(localStorage.getItem(RECOVERY_KEY)!==recoveryLastWritten)throw Error('Recovery copy changed in another window');
  localStorage.setItem(RECOVERY_KEY,data);recoveryLastWritten=data;
  recoveryControls('Recovery copy updated in browser storage. Export a separate backup.');
 }catch(error){
  recoveryEnabled=false;inspectRecovery();
  recoveryControls('Recovery stopped: '+error.message+'. An older copy may remain; export current notes.');
 }
}
function deleteRecovery(){
 try{
  if(recoveryEnabled&&localStorage.getItem(RECOVERY_KEY)!==recoveryLastWritten)throw Error('Recovery copy changed in another window');
  localStorage.removeItem(RECOVERY_KEY);recoveryEnabled=false;recoveryPending=false;recoveryLastWritten=null;
  recoveryControls('Recovery is off; local copy deleted.');
 }catch{recoveryEnabled=false;inspectRecovery();recoveryControls('Recovery is off; browser storage deletion failed. A local copy may remain.')}
}
$('recoveryEnable').onclick=()=>{
 if(recoveryEnabled){if(confirm('Stop local recovery and delete the browser recovery copy? Open notes remain in memory.'))deleteRecovery();return}
 if(recoveryPending)return;
 if(!confirm('Enable local browser storage for these non-sensitive scratch notes for this session? The text will be stored unencrypted on this device.'))return;
 // Check again in case another workspace window has left a copy.
 inspectRecovery();if(recoveryPending)return;
 recoveryLastWritten=null;recoveryEnabled=true;writeRecovery();
};
$('recoveryDiscard').onclick=()=>{if(confirm('Delete the local recovery copy? Open notes remain in memory.'))deleteRecovery()};
$('recoveryRestore').onclick=()=>noteAction(()=>{
 if(!recoveryPending||recoveryEnabled)return;
 try{
  const raw=localStorage.getItem(RECOVERY_KEY);
  if(raw===null){inspectRecovery();return}
  if(raw.length>SESSION_BYTES||noteEncoder.encode(raw).byteLength>SESSION_BYTES)throw Error('Recovery exceeds 1 MiB');
  const restored=parseNoteSession(raw);
  if(!confirm('Replace open scratch notes with the retained browser recovery copy? Export unsaved notes first.'))return;
  if(localStorage.getItem(RECOVERY_KEY)!==raw)throw Error('Recovery copy changed during confirmation');
  ++noteImportEpoch;installNotes(restored);renderNotes();
  recoveryControls('Recovery copy restored in memory. Recovery remains off; delete the retained copy to enable new recovery.');
  noteNotice('Restored local recovery copy. Export to retain changes.');
 }catch(error){recoveryControls('Recovery refused: '+error.message+'. Existing open notes unchanged.')}
});
window.addEventListener('storage',event=>{
 if(event.key!==RECOVERY_KEY&&event.key!==null)return;
 if(recoveryEnabled){recoveryEnabled=false;inspectRecovery();recoveryControls('Recovery stopped because another window changed the browser copy. Export current notes.')}else inspectRecovery();
});
inspectRecovery();

/* Inspect explicit project exports with the existing authoritative project
   parser. Page the bounded configuration records, never read the live iframe,
   runtime files, filesystem paths, or unvalidated data. */
const EXPLORER_PAGE=32;
let inspectedProject=null,explorerRequest=0,explorerPage=0,explorerSelection=null;
let explorerWorkspace=createProjectWorkspace();
const explorerRecovery=createWorkspaceRecovery({getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value),removeItem:key=>localStorage.removeItem(key)});
function explorerRecords(project,group){
 if(!project)return [];
 if(group==='ecus')return project.ecus.map(e=>({id:e.id,title:e.name,state:e.enabled?'Declared enabled':'Declared disabled',detail:{id:e.id,name:e.name,enabled:e.enabled,cpu:e.cpu,cost:e.cost,position:e.xyz,capabilities:e.capabilities}}));
 if(group==='services'){
  const ready=availability(project);
  return project.services.map(s=>({id:s.id,title:s.name,state:s.ecu+' · '+(ready[s.id]?'Model available':'Model unavailable'),detail:{id:s.id,name:s.name,ecu:s.ecu,signal:s.signal,unit:s.unit,cpu:s.cpu,version:s.version,requires:s.requires,modelAvailable:ready[s.id]}}));
 }
 if(group==='links')return project.links.map((l,i)=>({id:String(i),title:l.from+' → '+l.to,state:l.kind,detail:{from:l.from,to:l.to,kind:l.kind}}));
 if(group==='packages')return project.packages.map(p=>({id:p.id,title:p.id,state:'Version '+p.version+' · '+p.signals.length+' signals',detail:{id:p.id,version:p.version,protocol:p.protocol??null,license:p.license??null,signalDefinitions:p.signals.map(s=>({id:s.id,unit:s.unit,type:s.type,schemaVersion:s.schemaVersion}))}}));
 return [];
}
function renderExplorer(){
 const p=inspectedProject,group=$('explorerGroup').value||'ecus',query=$('explorerFilter').value.trim().toLowerCase();
 const snapshots=explorerWorkspace.list(),selector=$('explorerProjects');
 selector.replaceChildren(...snapshots.map(project=>{const option=document.createElement('option');option.value=String(project.index);option.textContent=project.name+' · '+project.kind+' / '+project.architecture;return option}));
 if(explorerWorkspace.selected()!==null)selector.value=String(explorerWorkspace.selected());
 selector.disabled=!snapshots.length;$('explorerWorkspaceExport').disabled=!snapshots.length;$('explorerCreate').disabled=snapshots.length>=MAX_WORKSPACE_PROJECTS;
 $('explorerCount').textContent=snapshots.length+' of '+MAX_WORKSPACE_PROJECTS+' snapshots open';
 for(const id of ['explorerClear','explorerExport','explorerGroup','explorerFilter','explorerEdit'])$(id).disabled=!p;
 const entries=p?explorerRecords(p,group):[];
 const filtered=entries.filter(row=>!query||(row.id+' '+row.title+' '+row.state+' '+JSON.stringify(row.detail)).toLowerCase().includes(query));
 const count=filtered.length,pages=Math.max(1,Math.ceil(count/EXPLORER_PAGE));explorerPage=Math.min(explorerPage,pages-1);
 const selected=filtered.find(row=>row.id===explorerSelection);
 if(!selected)explorerSelection=null;
 $('explorerSummary').replaceChildren(...(p?[['Project',p.name],['Vehicle',p.kind],['Architecture',p.architecture],['Controllers',p.ecus.length],['Services',p.services.length],['Connections',p.links.length],['Packages',p.packages.length]].flatMap(([name,value])=>{
  const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=name;dd.textContent=String(value);return [dt,dd];
 }):[]));
 $('explorerRows').replaceChildren(...filtered.slice(explorerPage*EXPLORER_PAGE,(explorerPage+1)*EXPLORER_PAGE).map(row=>{
  const tr=document.createElement('tr');
  for(const value of [row.title+' · '+row.id,row.state]){const td=document.createElement('td');td.textContent=value;tr.append(td)}
  const td=document.createElement('td'),button=document.createElement('button');button.type='button';button.textContent='Inspect';
  button.setAttribute('aria-label','Inspect '+row.title+' '+row.id);
  button.onclick=()=>{explorerSelection=row.id;$('explorerDetail').textContent=JSON.stringify(row.detail,null,2);$('explorerDetail').focus()};
  td.append(button);tr.append(td);return tr;
 }));
 $('explorerCaption').textContent=p?count+' matching of '+entries.length+' declared records':'No snapshot';
 $('explorerPage').textContent=count?'Page '+(explorerPage+1)+' of '+pages+' · '+count+' matches':'0 entries';
 $('explorerPrevious').disabled=explorerPage<=0;$('explorerNext').disabled=explorerPage>=pages-1;
 $('explorerDetail').textContent=selected?JSON.stringify(selected.detail,null,2):'No record selected.';
 if(dashboardReady)refreshDashboard();
}
function showWorkspaceProject(message){
 inspectedProject=explorerWorkspace.active();explorerPage=0;explorerSelection=null;$('explorerGroup').value='ecus';$('explorerFilter').value='';
 renderExplorer();$('explorerStatus').textContent=message;
 if(explorerRecovery.enabled())saveExplorerRecovery();
 scheduleNativeAutosave();
}
function inspectProjectText(text){
 const next=explorerWorkspace.add(text);
 showWorkspaceProject('Validated imported configuration: '+next.name+' · not active or live.');
}
$('explorerCreate').onclick=()=>{
 ++explorerRequest;
 try{
  const project=createProject({name:$('explorerNewName').value,kind:$('explorerNewKind').value,architecture:$('explorerNewArchitecture').value});
  const next=explorerWorkspace.add(serializeProject(project));
  $('explorerNewName').value='';
  showWorkspaceProject('Created configuration: '+next.name+' · not active or live.');
 }catch(error){$('explorerStatus').textContent='Creation refused: '+error.message+'. Existing snapshots unchanged.'}
};
let editTarget=null;
$('explorerEdit').onclick=()=>{
 if(!inspectedProject||$('explorerEditDialog').open)return;
 // Invalidate pending imports before binding the exact selected configuration.
 editTarget={request:++explorerRequest,index:explorerWorkspace.selected(),text:serializeProject(inspectedProject)};
 $('explorerEditText').value=editTarget.text;
 $('explorerEditStatus').textContent='Edit configuration JSON; Apply validates the complete candidate.';
 $('explorerEditDialog').showModal();$('explorerEditText').focus();
};
$('explorerEditApply').onclick=()=>{
 if(!$('explorerEditDialog').open||!editTarget)return;
 try{
  if(editTarget.request!==explorerRequest||editTarget.index!==explorerWorkspace.selected()||
     !inspectedProject||serializeProject(inspectedProject)!==editTarget.text)
   throw Error('Selection changed; close and reopen the editor');
  const next=explorerWorkspace.replace($('explorerEditText').value);
  ++explorerRequest;editTarget=null;$('explorerEditDialog').close();$('explorerEditText').value='';
  showWorkspaceProject('Updated configuration: '+next.name+' · not active or live.');
 }catch(error){$('explorerEditStatus').textContent='Edit refused: '+error.message+'. Existing snapshots unchanged.'}
};
$('explorerEditCancel').onclick=()=>$('explorerEditDialog').close();
$('explorerEditDialog').addEventListener('close',()=>{
 if(!$('explorerEditDialog').open){editTarget=null;$('explorerEditText').value='';}
});
$('explorerImport').onchange=async()=>{
 const file=$('explorerImport').files[0];$('explorerImport').value='';if(!file)return;
 const request=++explorerRequest;
 try{
  const text=await readNoteFile(file,MAX_PROJECT_BYTES);if(request!==explorerRequest)return;
  inspectProjectText(text);
 }catch(error){if(request===explorerRequest)$('explorerStatus').textContent='Import refused: '+error.message+'. Existing snapshot unchanged.'}
};
$('explorerGroup').onchange=()=>{explorerPage=0;explorerSelection=null;renderExplorer()};
$('explorerFilter').addEventListener('input',()=>{explorerPage=0;explorerSelection=null;renderExplorer()});
$('explorerPrevious').onclick=()=>{explorerPage=Math.max(0,explorerPage-1);renderExplorer()};
$('explorerNext').onclick=()=>{explorerPage++;renderExplorer()};
$('explorerClear').onclick=()=>{
 ++explorerRequest;const next=explorerWorkspace.close();
 showWorkspaceProject(next?'Snapshot closed. Inspecting '+next.name+' · not active or live.':'Snapshot closed.');
};
$('explorerProjects').onchange=()=>{
 ++explorerRequest;
 try{const next=explorerWorkspace.select(Number($('explorerProjects').value));showWorkspaceProject('Inspecting '+next.name+' · not active or live.')}
 catch(error){renderExplorer();$('explorerStatus').textContent='Selection refused: '+error.message}
};
$('explorerWorkspaceExport').onclick=()=>{
 download('zarc-inspection-workspace.json',explorerWorkspace.exportText(),'application/json');
 $('explorerStatus').textContent='Workspace export requested. Verify and retain the downloaded file.';
};
$('explorerWorkspaceImport').onchange=async()=>{
 const file=$('explorerWorkspaceImport').files[0];$('explorerWorkspaceImport').value='';if(!file)return;
 const request=++explorerRequest;
 try{
  const text=await readNoteFile(file,MAX_WORKSPACE_BYTES);if(request!==explorerRequest)return;
  const next=createProjectWorkspace();next.restore(text);
  if(explorerWorkspace.list().length&&!window.confirm('Replace all open inspection snapshots with this workspace file?')){
   $('explorerStatus').textContent='Workspace restore cancelled. Existing snapshots unchanged.';return;
  }
  if(request!==explorerRequest)return;
  explorerWorkspace=next;
  showWorkspaceProject('Validated workspace restored: '+next.list().length+' snapshots · configuration only.');
 }catch(error){if(request===explorerRequest)$('explorerStatus').textContent='Workspace import refused: '+error.message+'. Existing snapshots unchanged.'}
};
$('explorerExport').onclick=()=>{if(inspectedProject)download('zarc-inspected-project.json',serializeProject(inspectedProject),'application/json')};
$('explorerDetail').tabIndex=-1;
// Independent native project export. No synthetic snapshot is activated,
// and no renderer path or command is passed to the host.
$('p01ProjectSelect').onclick=async()=>{
 if(!client.session?.projectSwitch||active||busy||polling)return;
 busy=true;controls();
 try{
  const session=await client.switchProject({name:$('p01ProjectName').value,sourceRevision:$('p01ProjectRevision').value.trim(),demands:$('p01ProjectDemands').value});
  resetNativeWorkspace();
  $('identity').textContent='Host project '+session.scope.projectId+' · generation '+session.scope.sessionGeneration;
  $('operation').textContent='New native project selected; no operation started.';
  await chooseProfile();
  $('p01ProjectStatus').textContent='Native project selected · generation '+session.scope.sessionGeneration+' · upstream execution NOT RUN.';
 }catch(error){$('p01ProjectStatus').textContent='Native selection refused: '+error.message+'; reconnect if selection response was interrupted.'}
 finally{busy=false;controls();nativeWorkspaceControls()}
};
$('p01ProjectExport').onclick=()=>{
 try{
  const project=createP01NativeProject({name:$('p01ProjectName').value,sourceRevision:$('p01ProjectRevision').value.trim(),scenario:parseP01DemandSchedule($('p01ProjectDemands').value)});
  download('zarc-p01-native-project.json',JSON.stringify(project),'application/json');
  $('p01ProjectStatus').textContent='Exported fixed five-node candidate · '+(project.scenario?project.scenario.demands.length+' logical grants':'upstream default case')+' · upstream admission and execution NOT RUN.';
 }catch(error){$('p01ProjectStatus').textContent='Native project export refused: '+error.message}
};
function recoveryExplorerControls(message){
 let retained=false,available=true;
 try{retained=explorerRecovery.retained()!==null}catch{available=false}
 const enabled=explorerRecovery.enabled();
 $('explorerRecoveryEnable').disabled=!available||enabled||retained;
 $('explorerRecoveryStop').disabled=!enabled;
 $('explorerRecoveryRestore').disabled=!available||enabled||!retained;
 $('explorerRecoveryDiscard').disabled=!available||enabled||!retained;
 $('explorerRecoveryStatus').textContent=message??(!available?'Browser storage unavailable. Export manually.':enabled?'Recovery enabled for this session.':retained?'Retained copy available; restore or delete it before enabling.':'Recovery off; no retained copy.');
}
function saveExplorerRecovery(){
 try{explorerRecovery.save(explorerWorkspace.exportText());recoveryExplorerControls('Recovery updated. Export a separate backup.')}
 catch(error){recoveryExplorerControls('Recovery stopped: '+error.message+'. Export current workspace.')}
}
$('explorerRecoveryEnable').onclick=()=>{
 if(!window.confirm('Store this workspace configuration unencrypted in local browser storage for this session? Only enable for non-sensitive projects on a trusted device.'))return;
 try{explorerRecovery.enable(explorerWorkspace.exportText());recoveryExplorerControls('Recovery enabled and initial copy saved. Export a separate backup.')}
 catch(error){recoveryExplorerControls('Recovery refused: '+error.message)}
};
$('explorerRecoveryStop').onclick=()=>{explorerRecovery.stop();recoveryExplorerControls('Recovery stopped. Last retained copy remains until explicitly deleted.')};
$('explorerRecoveryRestore').onclick=()=>{
 try{
  const raw=explorerRecovery.retained();explorerRecovery.restore(raw);
  if(!window.confirm('Replace current workspace with the retained local configuration? Export current changes first.'))return;
  const next=createProjectWorkspace();next.restore(explorerRecovery.restore(raw));
  // Restore remains disabled for automatic writes. A retained copy is not
  // silently adopted as permission to begin a new recovery session.
  ++explorerRequest;explorerWorkspace=next;
  showWorkspaceProject('Local recovery restored: '+next.list().length+' snapshots.');
  recoveryExplorerControls('Restored in memory. Recovery remains off; delete the retained copy before enabling again.');
 }catch(error){recoveryExplorerControls('Recovery restore refused: '+error.message)}
};
$('explorerRecoveryDiscard').onclick=()=>{
 try{
  const raw=explorerRecovery.retained();
  if(!window.confirm('Delete only the retained workspace recovery copy? Open projects remain in memory.'))return;
  explorerRecovery.discard(raw);recoveryExplorerControls('Recovery copy deleted. Open projects unchanged.');
 }catch(error){recoveryExplorerControls('Recovery deletion refused: '+error.message)}
};
window.addEventListener('storage',event=>{
 if(event.key!==WORKSPACE_RECOVERY_KEY&&event.key!==null)return;
 const wasEnabled=explorerRecovery.enabled();explorerRecovery.stop();
 recoveryExplorerControls(wasEnabled?'Recovery stopped because another window changed browser storage. Export current workspace.':undefined);
});
let nativeRevision=null,nativeKnown=false,nativeState=null,nativeBusy=false,nativeAttempt=0;
let nativeAutosave=false,nativeTimer=null,nativeDiskText=null;
function nativeWorkspaceControls(){
 const ready=!!client.session&&!nativeBusy;
 $('explorerNativeRead').disabled=!ready||nativeAutosave;
 $('explorerNativeSave').disabled=!ready||nativeAutosave||!nativeKnown||nativeState==='CORRUPT';
 $('explorerNativeRestore').disabled=!ready||nativeAutosave||!nativeKnown;
 $('explorerNativeAutoEnable').disabled=!ready||nativeAutosave||nativeState!=='VALID'||nativeDiskText!==explorerWorkspace.exportText();
 $('explorerNativeAutoStop').disabled=!nativeAutosave;
}
function stopNativeAutosave(){
 nativeAutosave=false;
 if(nativeTimer!==null){clearTimeout(nativeTimer);nativeTimer=null}
}
function scheduleNativeAutosave(){
 if(nativeTimer!==null){clearTimeout(nativeTimer);nativeTimer=null}
 if(nativeAutosave&&client.session&&nativeKnown&&!nativeBusy&&nativeState==='VALID'&&nativeDiskText!==explorerWorkspace.exportText()){
  nativeTimer=setTimeout(()=>{nativeTimer=null;void nativeWorkspaceAction('save',true)},350);
 }
 nativeWorkspaceControls();
}
function resetNativeWorkspace(){
 stopNativeAutosave();
 ++nativeAttempt;nativeRevision=null;nativeKnown=false;nativeState=null;nativeDiskText=null;nativeBusy=false;
 $('explorerNativeStatus').textContent='Connect to the authorized host and load/check the native workspace first.';
 nativeWorkspaceControls();
}
async function nativeWorkspaceAction(action,automatic=false){
 if(nativeBusy||!client.session||(action!=='read'&&!nativeKnown)||automatic!==nativeAutosave||
    (automatic&&(action!=='save'||nativeState!=='VALID'))||
    (action==='save'&&nativeState==='CORRUPT'))return;
 if(action==='restore'&&!window.confirm('Restore the previous disk workspace? The current disk bytes will be preserved by the storage service. Export unsaved in-memory changes first.'))return;
 const attempt=++nativeAttempt,request=explorerRequest,text=explorerWorkspace.exportText(),revision=nativeRevision;
 nativeBusy=true;nativeWorkspaceControls();
 try{
  const result=await client.workspace(action,revision,action==='save'?JSON.parse(text):undefined);
  if(attempt!==nativeAttempt)return;
  // Validate the entire document before accepting any returned revision.
  let next=null;
  if(result.state==='VALID'){next=createProjectWorkspace();next.restore(JSON.stringify(result.workspace))}
  const diskText=next?.exportText()??null;
  if(action==='save'&&(result.state!=='VALID'||diskText!==text))throw Error('Saved document does not match submitted workspace');
  nativeKnown=true;nativeRevision=result.sha256;nativeState=result.state;nativeDiskText=diskText;
  if(action==='save'){
   $('explorerNativeStatus').textContent=(automatic?'Native autosave completed':'Native workspace saved')+' · '+result.durability+
    (explorerWorkspace.exportText()===text?'':nativeAutosave?' · newer changes queued':' · newer in-memory changes not saved');
  }else if(result.state==='VALID'){
   if(request!==explorerRequest||explorerWorkspace.exportText()!==text||!window.confirm('Replace current in-memory configurations with the validated native workspace?')){
    $('explorerNativeStatus').textContent='Disk revision checked; in-memory workspace unchanged. Save explicitly to replace disk contents.';
   }else{
    ++explorerRequest;explorerWorkspace=next;
    showWorkspaceProject('Native workspace loaded: '+next.list().length+' configurations · not a native runtime session.');
    $('explorerNativeStatus').textContent='Native workspace loaded · '+(result.durability??'validated disk revision');
   }
  }else $('explorerNativeStatus').textContent=result.state==='MISSING'?'Native workspace is missing. Save explicitly to create it.':'Native workspace is corrupt. Save disabled; preserve or restore the previous copy.';
 }catch(error){if(attempt===nativeAttempt){stopNativeAutosave();nativeKnown=false;nativeRevision=null;nativeState=null;nativeDiskText=null;$('explorerNativeStatus').textContent='Native workspace operation refused: '+error.message+'. Autosave stopped; reload/check before retrying.'}}
 finally{if(attempt===nativeAttempt){nativeBusy=false;scheduleNativeAutosave()}}
}
$('explorerNativeRead').onclick=()=>nativeWorkspaceAction('read');
$('explorerNativeSave').onclick=()=>nativeWorkspaceAction('save');
$('explorerNativeRestore').onclick=()=>nativeWorkspaceAction('restore');
$('explorerNativeAutoEnable').onclick=()=>{
 if($('explorerNativeAutoEnable').disabled||!client.session||nativeBusy||nativeAutosave||nativeState!=='VALID'||nativeDiskText!==explorerWorkspace.exportText())return;
 if(!window.confirm('Automatically save future admitted workspace changes to the selected native directory? The existing workspace must already match disk. This is not a guaranteed crash backup.'))return;
 nativeAutosave=true;$('explorerNativeStatus').textContent='Native autosave enabled for this connection.';
 scheduleNativeAutosave();
};
$('explorerNativeAutoStop').onclick=()=>{
 stopNativeAutosave();nativeWorkspaceControls();
 $('explorerNativeStatus').textContent=nativeBusy?'Native autosave stopped; the already admitted save may finish.':'Native autosave stopped. Last disk revision retained.';
};
renderExplorer();recoveryExplorerControls();nativeWorkspaceControls();

/* Dock existing panel nodes with CSS only. Keeping the iframe in place preserves
   the lab session; no additional native session or browser window is opened. */
function dockPanels(){return [preferences.dockFirst,preferences.dockSecond]}
function applyDock(){
 const [first,second]=dockPanels(),root=$('workspaceMain');
 root.dataset.dockFirst=first;root.dataset.dockSecond=second;
 root.dataset.dockArrangement=preferences.dockArrangement;root.dataset.dockWidth=preferences.dockWidth;
 $('dockFirst').value=first;$('dockSecond').value=second;
 $('dockArrangement').value=preferences.dockArrangement;$('dockWidth').value=preferences.dockWidth;
 $('dockWidth').disabled=preferences.dockArrangement==='rows';
 for(const id of dockIds){
  $(id+'Pane').dataset.dockPosition=id===first?'first':id===second?'second':'none';
  if(currentView==='split')$(id+'Pane').hidden=id!==first&&id!==second;
 }
 $('dockStatus').textContent=viewTitle(first)+' + '+viewTitle(second)+' · '+(preferences.dockArrangement==='rows'?'stacked':'side by side on wide screens');
}
function setDock(first,second){
 if(!dockIds.includes(first)||!dockIds.includes(second)||first===second){applyDock();return}
 savePreferences({...preferences,dockFirst:first,dockSecond:second,splitOrder:first==='runtime'?'runtime':'architecture'});
}
$('dockFirst').onchange=()=>{
 const next=$('dockFirst').value;setDock(next,next===preferences.dockSecond?preferences.dockFirst:preferences.dockSecond);
};
$('dockSecond').onchange=()=>{
 const next=$('dockSecond').value;setDock(next===preferences.dockFirst?preferences.dockSecond:preferences.dockFirst,next);
};
$('dockSwap').onclick=()=>setDock(preferences.dockSecond,preferences.dockFirst);
$('dockArrangement').onchange=()=>savePreferences({...preferences,dockArrangement:$('dockArrangement').value});
$('dockWidth').onchange=()=>savePreferences({...preferences,dockWidth:$('dockWidth').value});
function refreshDashboard(){
 if(!dashboardReady)return;
 for(const id of dashboardIds){
  const key=id[0].toUpperCase()+id.slice(1),visible=preferences.dashboardCards.includes(id);
  $('dashboard'+key+'Card').hidden=!visible;$('dashboard'+key+'Toggle').checked=visible;
 }
 $('dashboardProjectValue').textContent=inspectedProject?inspectedProject.name+' · '+inspectedProject.ecus.length+' controllers · '+inspectedProject.services.length+' services · imported configuration only':'No imported snapshot.';
 $('dashboardRuntimeValue').textContent=$('operation').textContent+' · '+$('identity').textContent;
 $('dashboardNotesValue').textContent=notes.length+' open notes · '+notes.filter(noteDirty).length+' without confirmed export';
 $('dashboardNoticeValue').textContent=notices.length+' retained session notices';
}
for(const id of dashboardIds){
 const key=id[0].toUpperCase()+id.slice(1);
 $('dashboard'+key+'Toggle').onchange=()=>savePreferences({...preferences,dashboardCards:dashboardIds.filter(v=>v===id?$('dashboard'+key+'Toggle').checked:preferences.dashboardCards.includes(v))});
}
for(const [id,view] of [['Project','project'],['Runtime','runtime'],['Notes','notes']])$('dashboard'+id+'Open').onclick=()=>{navigate(view);$(view+'Tab').focus()};
$('dashboardNoticeOpen').onclick=()=>{if(preferences.activity==='hidden')savePreferences({...preferences,activity:'left'});$('activityRuntimeOpen').focus()};
dashboardReady=true;refreshDashboard();

const runtimeAssociation=mountProjectEvidencePanel({elements:{token:$('associationToken'),load:$('associationLoad'),exportButton:$('associationExport'),status:$('associationStatus')},kind:'runtime-summary',payload:()=>{if(!lastReport)throw Error('A completed runtime report is required');return lastReport}});
globalThis.addEventListener('pagehide',event=>{if(!event.persisted)runtimeAssociation.close()});
