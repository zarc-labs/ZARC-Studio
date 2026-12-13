/* New native execution view. Direct use of the trusted host protocol, no old UI. */
import {IPC} from '../core/contracts.mjs';
import {createRuntimeClient,runtimeControls} from '../ui/runtime-client.mjs';
export function mountNativeRuntime($,notify,download){
 const client=createRuntimeClient();let profile=null,descriptor=null,snapshot=null,active=null,busy=false,polling=false,timer=null,lastReport=null,epoch=0;
 const status=text=>{$('nativeStatus').textContent=text;};
 function controls(){const c=runtimeControls(descriptor,profile,snapshot,Boolean(active),busy||polling);
  $('nativeConnect').disabled=Boolean(active)||busy||polling;$('nativeToken').disabled=$('nativeConnect').disabled;
  $('nativeProfile').disabled=!client.session||Boolean(active)||busy||polling;
  $('nativeRun').disabled=!c.run.enabled;$('nativeRun').title=c.run.reason??'';
  $('nativeStop').disabled=!c.stop.enabled;$('nativeStop').title=c.stop.reason??'';
  $('nativeRetry').disabled=!active||busy||polling;$('nativeExport').disabled=!lastReport;
  $('nativeStimulus').disabled=!c.run.enabled||!descriptor?.capabilities.includes('batch-stimulus');}
 async function select(){const attempt=++epoch;profile=client.session?.profiles.find(x=>x.id===$('nativeProfile').value)??null;descriptor=null;snapshot=null;lastReport=null;$('nativeReport').textContent='No result.';controls();if(!profile)return;
  try{const {provider}=await client.invoke(IPC.PROVIDER_CAPABILITIES,{providerId:profile.id});if(attempt!==epoch)return;if(provider.id!==profile.id)throw Error('Provider identity mismatch');descriptor=provider;$('nativeCapability').textContent=profile.mode+' · '+provider.health+' · '+provider.authorization.state+' · '+provider.capabilities.join(', ');}
  catch(e){if(attempt===epoch)status(e.message);}finally{controls();}}
 $('nativeConnect').onclick=async()=>{if(active||busy||polling)return;busy=true;descriptor=null;profile=null;lastReport=null;snapshot=null;controls();const token=$('nativeToken').value;$('nativeToken').value='';
  try{const s=await client.connect(token);$('nativeIdentity').textContent='Host project '+s.scope.projectId+' · generation '+s.scope.sessionGeneration;$('nativeProfile').replaceChildren(...s.profiles.map(p=>new Option(p.id+' · '+p.mode,p.id)));await select();status('Authorized local host connected.');}
  catch(e){client.disconnect();$('nativeProfile').replaceChildren();$('nativeIdentity').textContent='Not connected.';status(e.message);}finally{busy=false;controls();}};
 $('nativeProfile').onchange=()=>{if(!active&&!busy)select();};
 async function poll(){if(!active||polling)return;polling=true;controls();const op=active;
  try{if(!op.subscription)op.subscription=(await client.invoke(IPC.SUBSCRIBE_OPERATION,{operationId:op.id})).subscription;
   const value=await client.observe(op.subscription,op.id,op.profileId);if(active!==op)return;snapshot=value;
   status(value.operation.status+' · '+(value.cleanupPending?'cleanup/execution pending':'settled')+(value.progress?' · '+value.progress.observedGrants+'/'+value.progress.requestedGrants+' provisional grants':''));
   if(value.report){lastReport=value.report;$('nativeReport').textContent=JSON.stringify(value.report,null,2);}
   if(value.cleanupPending||['queued','running'].includes(value.operation.status))timer=setTimeout(()=>{timer=null;poll();},300);
   else{try{await client.invoke(IPC.UNSUBSCRIBE_OPERATION,{subscription:op.subscription});}catch(e){notify('Terminal result retained; subscription cleanup failed: '+e.message);}active=null;}
  }catch(e){status('Observation interrupted: '+e.message+' · retry; no synthetic fallback.');}finally{polling=false;controls();}}
 $('nativeRun').onclick=async()=>{if(!runtimeControls(descriptor,profile,snapshot,Boolean(active),busy||polling).run.enabled)return;busy=true;lastReport=null;snapshot=null;controls();$('nativeReport').textContent='Awaiting actual provider result.';
  try{const input={providerId:profile.id};if(descriptor.capabilities.includes('batch-stimulus'))input.value=Number($('nativeStimulus').value);const {operation}=await client.invoke(IPC.START_OPERATION,{kind:'runtime.run',input});active={id:operation.id,profileId:profile.id,subscription:null};snapshot={operation,cleanupPending:true,cancelRequested:false,report:null};status('Host admitted operation '+operation.id);}
  catch(e){status(e.message);$('nativeReport').textContent='No result.';}finally{busy=false;controls();if(active)poll();}};
 $('nativeStop').onclick=async()=>{if(!active||!runtimeControls(descriptor,profile,snapshot,true,busy||polling).stop.enabled)return;busy=true;controls();try{const {operation,outcome}=await client.invoke(IPC.CANCEL_OPERATION,{operationId:active.id});snapshot={...snapshot,operation,cancelRequested:outcome.reason==='cancellation-requested'||snapshot.cancelRequested};status(outcome.reason);}catch(e){status(e.message);}finally{busy=false;controls();if(timer===null)poll();}};
 $('nativeRetry').onclick=()=>{if(timer!==null){clearTimeout(timer);timer=null;}poll();};
 $('nativeExport').onclick=()=>{if(lastReport)download('zarc-native-observation.json',JSON.stringify(lastReport,null,2));};
 controls();return {close(){if(timer!==null)clearTimeout(timer);client.disconnect();}};
}