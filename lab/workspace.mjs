import {createPerspectiveCatalog,IPC} from '../core/contracts.mjs';
import {createRuntimeClient,runtimeControls} from '../ui/runtime-client.mjs';
const $=id=>document.getElementById(id);
const catalog=createPerspectiveCatalog(['architecture','runtime'].map(id=>({owner:'agent-01',requires:[],perspective:{id:'perspective.'+id,name:id,schemaVersion:1,panels:[{id:'panel.'+id,version:1,layout:{region:'center',order:0,visible:true}}],activePanelId:'panel.'+id}})));
function navigate(id){
 catalog.select('perspective.'+id,[]);
 for(const p of ['architecture','runtime']){$(p+'Pane').hidden=p!==id;$(p+'Tab').setAttribute('aria-pressed',String(p===id))}
}
$('architectureTab').onclick=()=>navigate('architecture');$('runtimeTab').onclick=()=>navigate('runtime');
const client=createRuntimeClient();let profile=null,descriptor=null,active=null,snapshot=null,busy=false,polling=false,timer=null,lastReport=null,epoch=0;
const message=value=>$('message').textContent=value;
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
 profile=client.session?.profiles.find(p=>p.id===requested)??null;descriptor=null;lastReport=null;snapshot=null;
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
 if(active||busy)return;busy=true;descriptor=null;profile=null;lastReport=null;controls();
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
 if(value.report){lastReport=value.report;$('report').textContent=JSON.stringify(value.report,null,2)}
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
 busy=true;lastReport=null;snapshot=null;$('report').textContent='Awaiting actual provider result.';controls();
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
$('exportSummary').onclick=()=>{
 if(!lastReport)return;const url=URL.createObjectURL(new Blob([JSON.stringify(lastReport,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='zarc-runtime-observed-summary.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
controls();
