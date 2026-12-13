/* Modern workspace; only an explicitly configured trusted host may contact a model. */
import {createAssistant,createMockProvider,TASKS} from '../core/assistant-policy.mjs';
export function mountAssistant(root,{scope,getContext,notes,source,configuration}){
 let hostToken='',destination=null,connectionGeneration=0;
 const rpc=async(path,body,signal,token=hostToken)=>{
  if(!token)throw Error('Connect to the authorized local host first.');
  const response=await fetch('/api/v1/assistant/'+path,{method:body===undefined?'GET':'POST',headers:{authorization:'Bearer '+token,...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal,cache:'no-store',redirect:'error'});
  if(!response.ok)throw Error('Authorized assistant host unavailable or request refused.');return response.json();
 };
 const modelProvider={id:'operator-model',authorized:true,async respond(request,signal){
  if(!destination||!hostToken||signal.aborted)throw Error('Operator model disconnected.');
  const bound=scope(),token=hostToken,configured=JSON.stringify(destination),generation=connectionGeneration;
  let p=null;const cancel=()=>{if(p)rpc('cancel',{id:p.id,scope:bound},undefined,token).catch(()=>{});};
  signal.addEventListener('abort',cancel,{once:true});
  try{
   p=await rpc('prepare',{scope:bound,request},undefined,token);
   if(signal.aborted||scope()!==bound||generation!==connectionGeneration||JSON.stringify(p.destination)!==configured||JSON.stringify(p.request)!==JSON.stringify(request)){cancel();throw Error('Consent payload or destination changed.');}
   return await rpc('run',{id:p.id,fingerprint:p.fingerprint,scope:bound,approved:true},signal,token);
  }finally{signal.removeEventListener('abort',cancel);}
 }};
 const controller=createAssistant({scope,notes,source,configuration,providers:[createMockProvider(),modelProvider]});
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const label=(title,input)=>{const n=node('label',title+' ');n.append(input);return n;};
 const action=(title,fn)=>{const b=node('button',title);b.type='button';b.addEventListener('click',()=>{try{Promise.resolve(fn()).catch(e=>{status.textContent=e.message;}).finally(refresh);}catch(e){status.textContent=e.message;refresh();}});return b;};
 const enabled=node('input');enabled.type='checkbox';
 const provider=node('select');provider.append(new Option('Deterministic offline mock (not a language model)','deterministic-mock'));
 const external=new Option('Operator-configured model (connect first)','operator-model');external.disabled=true;provider.append(external);
 const tokenInput=node('input');tokenInput.type='password';tokenInput.autocomplete='off';tokenInput.maxLength=64;
 const writable=node('input');writable.type='checkbox';const sourceWritable=node('input');sourceWritable.type='checkbox';
 const limit=node('input');limit.type='number';limit.min='1';limit.max='50';limit.value='10';
 const task=node('select');for(const t of TASKS)task.append(new Option(t.replaceAll('-',' '),t));
 const question=node('textarea');question.maxLength=1000;question.rows=3;
 const status=node('p','Disabled by default.');status.setAttribute('role','status');
 const preview=node('pre'),answer=node('pre'),audit=node('pre'),selection=node('fieldset');
 selection.append(node('legend','Select exactly the context to include'));
 const kinds=['configuration','requirement','source','diagnostic','measurement','simulation','notes'];
 const choices=kinds.map(k=>{const c=node('input');c.type='checkbox';selection.append(label(k,c));return c;});
 const config=node('fieldset');config.append(node('legend','Explicit session configuration'),label('Enable optional assistant',enabled),label('Provider',provider),label('Allow approved edits to scratch notes only',writable),label('Allow approved edits to scratch source only',sourceWritable),label('Maximum requests per project session',limit));
 const hostStatus=node('p','No operator model connected.');hostStatus.setAttribute('role','status');
 let pendingPreview=null,output=null,identity=scope(),epoch=0;
 function clear(){pendingPreview=null;output=null;preview.textContent='';answer.textContent='';}
 function scopeRefresh(){const next=scope();if(next!==identity){identity=next;epoch++;controller.sync();clear();question.value='';choices.forEach(c=>c.checked=false);enabled.checked=false;writable.checked=false;sourceWritable.checked=false;status.textContent='Project session changed. Assistant disabled; previous context cleared.';}refresh();}
 function refresh(){const s=controller.state();prepare.disabled=!s.enabled||s.busy;send.disabled=!s.enabled||s.busy||!pendingPreview||s.used>=s.limit;cancel.disabled=!s.busy&&!pendingPreview&&!output;apply.disabled=!s.enabled||!s.allowNotes||output?.proposal?.kind!=='notes';applySource.disabled=!s.enabled||!s.allowSource||output?.proposal?.kind!=='source';rollback.disabled=!s.enabled||!s.canRollback;usage.textContent='Requests: '+s.used+' / '+s.limit+(s.provider==='operator-model'?' · operator model may incur charges; host quota '+(destination?.maxRequests??'?')+' and max output tokens '+(destination?.maxOutputTokens??'?'):' · external cost: none (offline mock)');audit.textContent=JSON.stringify(s.audit,null,2);}
 const connect=action('Connect authorized local host',async()=>{const token=tokenInput.value;tokenInput.value='';if(!/^[a-f0-9]{64}$/.test(token))throw Error('Enter the local operator token.');const g=++connectionGeneration;epoch++;controller.configure({enabled:false,provider:null,allowNotes:false,allowSource:false,limit:10});clear();enabled.checked=false;hostToken='';destination=null;external.disabled=true;provider.value='deterministic-mock';const state=await rpc('state',undefined,undefined,token);if(g!==connectionGeneration)return;const d=state.destination;if(!d||d.id!=='operator-model'||!['local','cloud'].includes(d.mode)||typeof d.origin!=='string'||typeof d.model!=='string')throw Error('Invalid host capability.');hostToken=token;destination=d;external.disabled=false;hostStatus.textContent='Operator model: '+d.mode+' · '+d.origin+' · '+d.model+' · '+state.used+'/'+d.maxRequests+' host requests used. No data sent to model.';});
 const disconnect=action('Disconnect operator model',()=>{connectionGeneration++;epoch++;controller.configure({enabled:false,provider:null,allowNotes:false,allowSource:false,limit:10});hostToken='';destination=null;tokenInput.value='';enabled.checked=false;provider.value='deterministic-mock';external.disabled=true;clear();hostStatus.textContent='Disconnected.';});
 const save=action('Apply session configuration',()=>{scopeRefresh();if(provider.value==='operator-model'&&!destination)throw Error('Connect the authorized host first.');epoch++;controller.configure({enabled:enabled.checked,provider:provider.value,allowNotes:writable.checked,allowSource:sourceWritable.checked,limit:Number(limit.value)});clear();status.textContent=enabled.checked?'Enabled. No data sent until the exact context preview is approved.':'Disabled.';});
 const prepare=action('Preview selected context',()=>{scopeRefresh();clear();pendingPreview=controller.prepare(task.value,question.value,getContext(kinds.filter((_,i)=>choices[i].checked)));const selected=controller.state().provider;preview.textContent=JSON.stringify({destination:selected==='operator-model'?destination:{id:selected,mode:'offline'},request:pendingPreview.request},null,2);status.textContent='Review exact destination and redacted payload before approving. No model transmission has occurred.';});
 const send=action('Approve preview and run',()=>{scopeRefresh();if(!pendingPreview)return;const id=pendingPreview.id,runEpoch=++epoch;pendingPreview=null;status.textContent='Running selected provider.';controller.submit(id).then(r=>{if(epoch!==runEpoch||scope()!==identity)return;output=r;answer.textContent=JSON.stringify(r,null,2);status.textContent='Unverified assistance only. No verification executed.';}).catch(e=>{if(epoch===runEpoch)status.textContent=e.message;}).finally(()=>{if(epoch===runEpoch)refresh();});});
 const cancel=action('Cancel / clear request',()=>{epoch++;controller.cancel();clear();status.textContent='Request cancelled or cleared.';});
 const apply=action('Approve change to scratch notes',()=>{scopeRefresh();if(!output)return;controller.applyNotes(output.id);clear();status.textContent='Scratch notes modified locally; not exported or committed.';});
 const applySource=action('Approve change to scratch source',()=>{scopeRefresh();if(!output)return;controller.applySource(output.id);clear();status.textContent='Scratch source modified locally; not executed, saved, built or merged.';});
 const rollback=action('Rollback last scratch edit',()=>{scopeRefresh();controller.rollback();clear();status.textContent='Previous scratch content restored.';});
 const usage=node('p');config.append(save);
 const auditExport=action('Export session audit metadata',()=>{const blob=new Blob([JSON.stringify({classification:'assistant audit, not verification evidence',events:controller.state().audit},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download='zarc-assistant-audit.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 const connection=node('fieldset');connection.append(node('legend','Optional operator model connection'),label('Local operator token (memory only)',tokenInput),connect,disconnect,hostStatus);
 root.append(node('p','Disabled by default. Offline mock works without a host. Do not select or type credentials in engineering context. Results are suggestions, never executed evidence. Configuration proposals require manual engineering review in the normal configuration workspace; source edits are scratch only.'),connection,config,selection,label('Engineering task',task),label('Question',question),prepare,send,cancel,status,usage,node('h2','Exact destination and context preview'),preview,node('h2','Unverified response / proposed before and after'),answer,apply,applySource,rollback,node('h2','Session audit (metadata only)'),auditExport,audit);
 for(const input of [task,question,provider,...choices])input.addEventListener('input',()=>{if(pendingPreview){controller.cancel();clear();status.textContent='Selection changed. Prepare a new preview.';refresh();}});
 refresh();return Object.freeze({refreshScope:scopeRefresh,close(){connectionGeneration++;epoch++;controller.close();clear();hostToken='';destination=null;tokenInput.value='';question.value='';}});
}
