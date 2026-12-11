import {createPerspectiveCatalog,IPC} from '../core/contracts.mjs';
import {importNativeQueueMeasurement,MeasurementSession,exportMeasurementJSON,exportMeasurementCSV} from './measurement.mjs';
import {mountInstrumentation} from './instruments.mjs';
import {createRuntimeClient,runtimeControls} from '../ui/runtime-client.mjs';
const $=id=>document.getElementById(id);
const catalog=createPerspectiveCatalog(['architecture','runtime'].map(id=>({owner:'agent-01',requires:[],perspective:{id:'perspective.'+id,name:id,schemaVersion:1,panels:[{id:'panel.'+id,version:1,layout:{region:'center',order:0,visible:true}}],activePanelId:'panel.'+id}})));
function navigate(id){
 catalog.select('perspective.'+id,[]);
 for(const p of ['architecture','runtime']){$(p+'Pane').hidden=p!==id;$(p+'Tab').setAttribute('aria-pressed',String(p===id))}
 $('perspectiveStatus').textContent=id==='architecture'?'Architecture · synthetic project':'Runtime · host-authorized fixed profiles';
}
$('architectureTab').onclick=()=>navigate('architecture');$('runtimeTab').onclick=()=>navigate('runtime');
const client=createRuntimeClient();let profile=null,descriptor=null,active=null,snapshot=null,busy=false,polling=false,timer=null,lastReport=null,epoch=0;
const message=value=>$('message').textContent=value;
let measurement=null,instrumentation=null,measurementOperation=null;
function clearMeasurement(reason='No timestamped observation for this operation.'){
 instrumentation?.dispose();instrumentation=null;measurement=null;measurementOperation=null;
 $('measurementStatus').textContent=reason;$('exportMeasurementJSON').disabled=true;$('exportMeasurementCSV').disabled=true;
}
function showMeasurement(value){
 if(measurementOperation===value.operation.id)return;
 clearMeasurement();measurementOperation=value.operation.id;
 if(value.report.profile!=='native-core-scenario'){
  $('measurementStatus').textContent='This profile has no admitted timestamped native measurement projection. Untimed observations remain in the summary.';return;
 }
 try{
  const {workspaceId,projectId,sessionGeneration,id}=value.operation;
  const identity={version:1,workspaceId,projectId,sessionGeneration,sessionId:id,providerId:descriptor.id,mode:profile.mode};
  const record=importNativeQueueMeasurement(identity,value.report,descriptor.version);
  const session=new MeasurementSession({identity:record.identity,provenance:record.provenance,catalog:record.catalog,capacity:record.capacity});
  for(const event of record.events)session.append(event);
  const clock={clockDomain:record.events[0].timestamp.clockDomain,nowMs:record.events.at(-1).timestamp.timeMs};
  instrumentation=mountInstrumentation($('measurementPanel'),session);instrumentation.refresh(clock);measurement=session;
  $('measurementStatus').textContent='Native queue observation · logical event time only · '+clock.nowMs+' ms';
  $('exportMeasurementJSON').disabled=false;$('exportMeasurementCSV').disabled=false;
 }catch(error){clearMeasurement('Measurement unavailable: '+error.message+'; raw summary retained, no fallback.');measurementOperation=value.operation.id;}
}
function controls(){
 const available=runtimeControls(descriptor,profile,snapshot,Boolean(active),busy||polling);
 for(const [id,state] of Object.entries(available)){$(id).disabled=!state.enabled;$(id).title=state.reason??''}
 $('profile').disabled=!client.session||Boolean(active)||busy;
 $('connect').disabled=Boolean(active)||busy;$('token').disabled=Boolean(active)||busy;
 $('stimulus').disabled=!available.run.enabled||!descriptor?.capabilities.includes('batch-stimulus');
 $('retry').disabled=!active||busy||polling;
 $('exportSummary').disabled=!lastReport;
}
async function chooseProfile(){
 const requested=$('profile').value,attempt=++epoch;
 profile=client.session?.profiles.find(p=>p.id===requested)??null;descriptor=null;lastReport=null;snapshot=null;clearMeasurement();
 $('report').textContent='No result for selected profile.';controls();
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
 const token=$('token').value;$('token').value='';
 try{
  const session=await client.connect(token);
  $('identity').textContent='Host reference project '+session.scope.projectId+' · generation '+session.scope.sessionGeneration;
  $('profile').replaceChildren(...session.profiles.map(p=>{const option=document.createElement('option');option.value=p.id;option.textContent=p.id+' ('+p.mode+')';return option}));
  message('Connected to authorized local host.');await chooseProfile();
 }catch(error){client.disconnect();$('identity').textContent='Not connected.';$('profile').replaceChildren();message(error.message+'; no fallback selected')}
 finally{busy=false;controls()}
};
$('profile').onchange=()=>{if(!active)chooseProfile()};
function display(value){
 snapshot=value;$('operation').textContent=value.operation.status+' · '+(value.cleanupPending?'cleanup/execution pending':'settled')+(value.cancelRequested?' · cancellation requested':'');
 if(value.operation.diagnostics.length)message(value.operation.diagnostics.map(d=>d.code+': '+d.message).join(' · '));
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
 }catch(error){message('Observation unavailable: '+error.message+'. Retry observation; no synthetic fallback.')}
 finally{polling=false;controls()}
}
$('run').onclick=async()=>{
 if(!runtimeControls(descriptor,profile,snapshot,Boolean(active),busy||polling).run.enabled)return;
 busy=true;lastReport=null;snapshot=null;clearMeasurement();$('report').textContent='Awaiting actual provider result.';controls();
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
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
$('exportSummary').onclick=()=>{if(lastReport)download('zarc-runtime-observed-summary.json',JSON.stringify(lastReport,null,2),'application/json')};
$('exportMeasurementJSON').onclick=()=>{if(measurement)download('zarc-runtime-measurement.json',exportMeasurementJSON(measurement.export()),'application/json')};
$('exportMeasurementCSV').onclick=()=>{if(measurement)download('zarc-runtime-measurement.csv',exportMeasurementCSV(measurement.export()),'text/csv')};
controls();

/* Presentation preferences only; never persist credentials or runtime/project state. */
const preferenceKey='zarc-studio.workspace.display.v1';
const defaults=Object.freeze({theme:'system',text:'standard',density:'comfortable',reduceMotion:false});
function admittedPreferences(value){
 const v=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
 return {
  theme:['system','dark','light','contrast'].includes(v.theme)?v.theme:defaults.theme,
  text:['standard','large'].includes(v.text)?v.text:defaults.text,
  density:['comfortable','compact'].includes(v.density)?v.density:defaults.density,
  reduceMotion:v.reduceMotion===true
 };
}
let preferences=defaults;
try{
 const raw=localStorage.getItem(preferenceKey);
 if(raw&&raw.length<=512)preferences=admittedPreferences(JSON.parse(raw));
}catch{/* storage disabled or invalid; defaults remain usable */}
function applyPreferences(){
 const root=document.documentElement;
 root.dataset.theme=preferences.theme;root.dataset.text=preferences.text;
 root.dataset.density=preferences.density;root.dataset.motion=preferences.reduceMotion?'reduced':'system';
 $('themeSetting').value=preferences.theme;$('textSetting').value=preferences.text;
 $('densitySetting').value=preferences.density;$('motionSetting').checked=preferences.reduceMotion;
}
function savePreferences(next){
 preferences=admittedPreferences(next);applyPreferences();
 try{localStorage.setItem(preferenceKey,JSON.stringify(preferences));$('preferenceStatus').textContent='Display preferences saved locally.'}
 catch{$('preferenceStatus').textContent='Display applied for this session; local storage unavailable.'}
}
for(const id of ['themeSetting','textSetting','densitySetting','motionSetting']){
 $(id).addEventListener('change',()=>savePreferences({theme:$('themeSetting').value,text:$('textSetting').value,density:$('densitySetting').value,reduceMotion:$('motionSetting').checked}));
}
$('resetSettings').onclick=()=>savePreferences(defaults);
applyPreferences();
const commands=[
 ['Architecture and 3D','Alt+1',()=>navigate('architecture')],
 ['Local runtime and evidence','Alt+2',()=>navigate('runtime')],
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
 const found=commands.filter(([label,key])=>(label+' '+key).toLowerCase().includes(query));
 $('commandList').replaceChildren(...found.map(([label,key,run])=>{
  const button=document.createElement('button');button.type='button';button.textContent=label+(key?' · '+key:'');
  button.onclick=()=>{$('commandsDialog').close();run()};return button;
 }));
 $('commandCount').textContent=found.length?found.length+' commands available':'No matching presentation commands.';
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
 if($('commandsDialog').open||$('settingsDialog').open)return;
 if(event.target instanceof HTMLElement&&(event.target.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(event.target.tagName)))return;
 if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='k'){
  event.preventDefault();openCommands();return;
 }
 if(event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&['1','2'].includes(event.key)){
  event.preventDefault();const id=event.key==='1'?'architecture':'runtime';navigate(id);$(id+'Tab').focus();
 }
});
