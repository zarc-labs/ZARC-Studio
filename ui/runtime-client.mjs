/* Browser-facing same-origin transport only; authority remains in host. */
import {createWorkspaceProjectBinding,serializeProject} from '../lab/project.mjs';
import {createRequest,assertEcho,validateResult,validateBoundedJson,validateSustainedHostUsage,validateGrantHostTiming,validateNativeBatchHostUsage,validateProjectBuildProgress,validateOperation,createProvider,IPC} from '../core/contracts.mjs';
import {projectContextIdentity,sameProjectContext,BUILD_PROJECT_BINDINGS} from '../core/project-context.mjs';
import {saveAndStartProjectBuild} from '../core/saved-project-build.mjs';
import {validateSelectionRequest,validateSelectionResponse} from '../core/workspace-selection.mjs';
const TOKEN=/^[a-f0-9]{64}$/,ID=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;
const SHA=/^[a-f0-9]{40}$/,DIGEST=/^[a-f0-9]{64}$/;
const need=(ok,message)=>{if(!ok)throw Error(message)};
const fields=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const scopeKeys=['workspaceId','projectId','sessionGeneration'];
const same=(a,b)=>scopeKeys.every(k=>a[k]===b[k]);
function admitSession(value){
 need(fields(value,Object.hasOwn(value,'projectSwitch')?['version','scope','profiles','projectSwitch']:['version','scope','profiles'])&&(!Object.hasOwn(value,'projectSwitch')||value.projectSwitch===true)&&value.version===1&&fields(value.scope,scopeKeys)&&typeof value.scope.workspaceId==='string'&&ID.test(value.scope.workspaceId)&&typeof value.scope.projectId==='string'&&ID.test(value.scope.projectId)&&Number.isSafeInteger(value.scope.sessionGeneration)&&value.scope.sessionGeneration>=0,'Invalid host session');
 need(Array.isArray(value.profiles)&&value.profiles.length>0&&value.profiles.length<=16,'Invalid host profile list');
 for(const p of value.profiles)need(fields(p,['id','mode','origin'])&&typeof p.id==='string'&&ID.test(p.id)&&['native-host','emulated','recorded'].includes(p.mode)&&typeof p.origin==='string'&&p.origin.length>0&&p.origin.length<=200,'Invalid host profile');
 need(new Set(value.profiles.map(p=>p.id)).size===value.profiles.length,'Duplicate host profile');
 return Object.freeze({version:1,scope:Object.freeze({...value.scope}),profiles:Object.freeze(value.profiles.map(p=>Object.freeze({...p}))),...(value.projectSwitch?{projectSwitch:true}:{})});
}
export function createRuntimeClient({fetchImpl=globalThis.fetch,requestId=()=>globalThis.crypto.randomUUID()}={}){
 let token=null,session=null,generation=0;
 async function json(path,secret,payload,{limit=2000000,bounded=true}={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetchImpl(path,{method:payload===undefined?'GET':'POST',headers:{Authorization:'Bearer '+secret,...(payload===undefined?{}:{'Content-Type':'application/json'})},...(payload===undefined?{}:{body:JSON.stringify(payload)}),cache:'no-store',credentials:'omit',mode:'same-origin',redirect:'error',signal:controller.signal});
   need(response.ok,'Local host request refused ('+response.status+')');
   need((response.headers.get('content-type')??'').startsWith('application/json'),'Local host did not return JSON');
   const length=response.headers.get('content-length');if(length!==null)need(Number(length)<=limit,'Host response exceeds contract limit');
   const reader=response.body?.getReader();
   need(reader,'Host response body unavailable');
   const decoder=new TextDecoder('utf-8',{fatal:true});let size=0,text='';
   try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;need(size<=limit,'Host response exceeds contract limit');text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}finally{reader.releaseLock()}
   const value=JSON.parse(text);if(bounded)validateBoundedJson(value);return value;
  }finally{clearTimeout(timer)}
 }
 async function connect(secret){
  need(typeof secret==='string'&&TOKEN.test(secret),'Enter the local operator token');
  const attempt=++generation;token=null;session=null;
  const admitted=admitSession(await json('/api/v1/session',secret));
  need(attempt===generation,'Stale connection response');token=secret;session=admitted;return session;
 }
 async function invoke(method,payload){
  need(session&&token,'Connect to the local host first');const current=session,attempt=generation;
  const request=createRequest(method,{requestId:requestId(),...current.scope,payload});
  const response=await json('/api/v1/invoke',token,{method,request});
  need(attempt===generation,'Stale host response');assertEcho(request,response);
  if(!response.ok)throw Error(response.error.message);
  validateResult(method,response.data);return response.data;
 }
 async function observe(subscription,operationId,profileId){
  need(session&&token,'Connect to the local host first');const current=session,attempt=generation;
  const snapshot=await json('/api/v1/observe',token,{...current.scope,subscription});
  need(attempt===generation,'Stale observation');
  need(fields(snapshot,['operation','cleanupPending','cancelRequested','report',...(Object.hasOwn(snapshot,'live')?['live']:[]),...(Object.hasOwn(snapshot,'progress')?['progress']:[])])&&typeof snapshot.cleanupPending==='boolean'&&typeof snapshot.cancelRequested==='boolean','Invalid operation observation');
  validateOperation(snapshot.operation);need(same(snapshot.operation,current.scope)&&snapshot.operation.id===operationId,'Foreign operation observation');
  if(Object.hasOwn(snapshot,'live')){
   const live=snapshot.live;
   need(profileId==='p01-native'&&snapshot.operation.status==='running'&&!snapshot.cancelRequested&&snapshot.report===null&&
    fields(live,['version','quality','projectInputSha256','requestedGrants','frames','acceptance'])&&live.version===1&&live.quality==='PROVISIONAL_NATIVE_CAPTURE'&&
    typeof live.projectInputSha256==='string'&&DIGEST.test(live.projectInputSha256)&&live.acceptance==='NOT RUN'&&
    Number.isSafeInteger(live.requestedGrants)&&live.requestedGrants>=1&&live.requestedGrants<=32&&Array.isArray(live.frames)&&live.frames.length>=1&&live.frames.length<=live.requestedGrants&&
    (!current.scope.projectId.startsWith('p01-')||current.scope.projectId==='p01-'+live.projectInputSha256)&&
    live.frames.every((f,i)=>f.sequence===i+1&&f.logical_ms===(i+1)*1000&&f.projectInputSha256===live.projectInputSha256&&!Object.hasOwn(f,'campaignSha256')),'Invalid provisional native observations');
  }
  if(Object.hasOwn(snapshot,'progress')){
   const p=snapshot.progress;
   need(profileId==='p01-sustained'&&!Object.hasOwn(snapshot,'live')&&snapshot.operation.status==='running'&&!snapshot.cancelRequested&&snapshot.report===null&&
    fields(p,['version','projectInputSha256','requestedGrants','observedGrants','acceptance'])&&p.version===1&&p.acceptance==='NOT RUN'&&DIGEST.test(p.projectInputSha256)&&
    Number.isSafeInteger(p.requestedGrants)&&p.requestedGrants>=1&&p.requestedGrants<=3600&&Number.isSafeInteger(p.observedGrants)&&p.observedGrants>=1&&p.observedGrants<=p.requestedGrants&&
    (!current.scope.projectId.startsWith('p01-')||current.scope.projectId==='p01-'+p.projectInputSha256),'Invalid sustained progress');
  }
  if(snapshot.report!==null){
   const report=snapshot.report,profile=current.profiles.find(p=>p.id===profileId);
   need(snapshot.operation.status==='succeeded'&&profile&&fields(report,['version','profile','mode','origin','sourceRevision','studioRevision','providerSha256','acceptance','frames','omissionReason',...(profileId==='p01-sustained'?['recording']:[]),...(Object.hasOwn(report,'hostBatchUsage')?['hostBatchUsage']:[])])&&report.version===1&&report.profile===profile.id&&report.mode===profile.mode&&report.origin===profile.origin&&typeof report.sourceRevision==='string'&&SHA.test(report.sourceRevision)&&typeof report.studioRevision==='string'&&SHA.test(report.studioRevision)&&typeof report.providerSha256==='string'&&DIGEST.test(report.providerSha256)&&report.acceptance==='NOT RUN'&&(Array.isArray(report.frames)||report.frames===null),'Invalid runtime provenance');
   if(Object.hasOwn(report,'hostBatchUsage')){
    need(['native-service','native-core-scenario'].includes(profileId),'Host batch resource counters on wrong profile');
    validateNativeBatchHostUsage(report.hostBatchUsage);
   }
   if(profileId==='p01-sustained'){
    const r=report.recording;
    need(report.frames===null&&fields(r,['requested_grants','observed_grants','rows','observed_application_ms','recording_sha256','recording_bytes','campaign_sha256','project_input_sha256','recording_file_sha256',...(r&&Object.hasOwn(r,'host_usage')?['host_usage']:[]),...(r&&Object.hasOwn(r,'grant_host_timing')?['grant_host_timing','one_hour_wall_clock_window']:[])])&&Number.isSafeInteger(r.requested_grants)&&r.requested_grants>=1&&r.requested_grants<=3600&&r.observed_grants===r.requested_grants&&r.rows===r.requested_grants*19&&r.observed_application_ms===r.requested_grants*1000&&Number.isSafeInteger(r.recording_bytes)&&r.recording_bytes>0&&['recording_sha256','campaign_sha256','project_input_sha256','recording_file_sha256'].every(k=>DIGEST.test(r[k]))&&(!current.scope.projectId.startsWith('p01-')||current.scope.projectId==='p01-'+r.project_input_sha256),'Invalid sustained recording summary');
    if(Object.hasOwn(r,'host_usage'))validateSustainedHostUsage(r.host_usage);
    if(Object.hasOwn(r,'grant_host_timing'))validateGrantHostTiming(r.grant_host_timing,r.requested_grants,r.one_hour_wall_clock_window);
   }
  }
  return snapshot;
 }
 async function switchProject({name,sourceRevision,demands}){
  need(session&&token&&session.projectSwitch,'Native switching is not configured');
  const current=session,attempt=generation;
  const next=admitSession(await json('/api/v1/native-project/select',token,{...current.scope,name,sourceRevision,demands}));
  need(attempt===generation,'Stale native project response');
  need(next.projectSwitch&&next.scope.workspaceId===current.scope.workspaceId&&next.scope.projectId.startsWith('p01-')&&
   (same(next.scope,current.scope)||next.scope.sessionGeneration===current.scope.sessionGeneration+1),'Foreign native project selection');
  ++generation;session=next;return session;
 }
 async function workspace(action,expectedSha256,document){
  need(session&&token,'Connect to the local host first');const attempt=generation;
  need(['read','save','restore'].includes(action),'Unknown workspace action');
  if(action!=='read')need(expectedSha256===null||typeof expectedSha256==='string'&&DIGEST.test(expectedSha256),'Expected native workspace revision required');
  const path='/api/v1/workspace'+(action==='read'?'':'/'+action);
  const payload=action==='read'?undefined:action==='save'?{expectedSha256,workspace:document}:{expectedSha256};
  const value=await json(path,token,payload,{limit:8002048,bounded:false});
  need(attempt===generation,'Stale native workspace response');
  need(fields(value,['version','state','sha256','workspace','changed','durability'])&&value.version===1&&['VALID','MISSING','CORRUPT'].includes(value.state)&&
   (value.state==='MISSING'?value.sha256===null:typeof value.sha256==='string'&&DIGEST.test(value.sha256))&&
   (value.state==='VALID'?value.workspace&&typeof value.workspace==='object'&&!Array.isArray(value.workspace):value.workspace===null)&&
   (value.changed===null||typeof value.changed==='boolean')&&[null,'UNCHANGED','FILE_AND_DIRECTORY_SYNCED','FILE_SYNCED_DIRECTORY_UNCONFIRMED'].includes(value.durability),'Invalid native workspace response');
  return value;
 }
 async function workspaceSelection(value){
  need(session&&token,'Connect to the local host first');const attempt=generation;
  const response=await json('/api/v1/workspace/selection',token,value===undefined?undefined:validateSelectionRequest(value));
  need(attempt===generation,'Stale selection response');return validateSelectionResponse(response);
 }
 async function projectContext(){
  need(session&&token,'Connect to local host first');const attempt=generation;
  const value=await json('/api/v1/project-context',token);
  need(attempt===generation&&value?.version===1&&value.scope==='STORED_CONFIGURATION'&&value.acceptance==='NOT RUN'&&
   typeof value.projectBuild==='boolean','Invalid stored project context');
  projectContextIdentity(value);
  return value;
 }
 async function projectBuildHistory(){
  need(session&&token,'Connect to local host first');const attempt=generation;
  const result=await json('/api/v1/project-build/history',token);
  need(attempt===generation&&result?.version===1&&result.acceptance==='NOT RUN'&&Array.isArray(result.records)&&result.records.length<=128&&result.records.every(r=>
   /^project-build-[A-Za-z0-9]{6}$/.test(r.retained)&&['ACTIVE_IN_THIS_HOST','UNSEALED_OR_INTERRUPTED','REPORT_DIGEST_MATCHED','OTHER_SOURCE_REVISION','REVIEW_REQUIRED'].includes(r.state)&&r.acceptance==='NOT RUN'&&
   [r.projectSha256,r.topologySha256,r.reportSha256].every(v=>v===null||DIGEST.test(v))&&(r.sourceRevision===null||SHA.test(r.sourceRevision))&&
   (!Object.hasOwn(r,'artifactVerification')&&!Object.hasOwn(r,'artifactCount')||['NOT RUN','NOT_AVAILABLE','MATCHED','INCOMPLETE_LIMIT','REVIEW_REQUIRED'].includes(r.artifactVerification)&&Number.isSafeInteger(r.artifactCount)&&r.artifactCount>=0&&r.artifactCount<=1536&&(r.artifactVerification!=='MATCHED'||r.artifactCount>0))),'Invalid retained build history');
  return result.records;
 }
 async function projectBuild(action,value){
  need(session&&token,'Connect to local host first');const attempt=generation;
  need(['status','start','cancel'].includes(action),'Unknown build action');
  const result=await json('/api/v1/project-build'+(action==='status'?'':'/'+action),token,action==='status'?undefined:value);
  need(attempt===generation,'Stale project build response');
  const job=action==='status'?result.build:result;
  if(job!==null)need(job.version===1&&typeof job.id==='string'&&['PREPARING','RUNNING','COMPLETED','FAILED','CANCELLED'].includes(job.state)&&
   job.context?.scope==='STORED_CONFIGURATION'&&DIGEST.test(job.context.projectSha256)&&DIGEST.test(job.topologySha256)&&job.acceptance==='NOT RUN','Invalid project build status');
  if(job===null)return null;
  projectContextIdentity(job.context);
  need(!Object.hasOwn(job,'storedProjectBinding')||BUILD_PROJECT_BINDINGS.includes(job.storedProjectBinding),'Invalid stored project build binding');
  if(job.progress)validateProjectBuildProgress(job.progress,job.context.sourceRevision,job.topologySha256,job.progress.mode);
  return {...job,storedProjectBinding:job.storedProjectBinding??'STORED_CONTEXT_UNAVAILABLE'};
 }
 async function recoverable(){
  need(session&&token,'Connect to local host first');const current=session,attempt=generation;
  const result=await json('/api/v1/runtime-recovery/list',token,{...current.scope});
  need(attempt===generation&&result?.version===1&&Array.isArray(result.operations)&&result.operations.length<=16&&result.operations.every(o=>
   fields(o,['operationId','profileId','status','cleanupPending','reportAvailable'])&&ID.test(o.operationId)&&current.profiles.some(p=>p.id===o.profileId)&&
   ['queued','running','succeeded','failed','cancelled'].includes(o.status)&&typeof o.cleanupPending==='boolean'&&typeof o.reportAvailable==='boolean'),'Invalid recoverable operations');
  return result.operations;
 }
 async function recoverOperation(operationId){
  need(session&&token&&typeof operationId==='string'&&ID.test(operationId),'Valid current operation required');const current=session,attempt=generation;
  const result=await json('/api/v1/runtime-recovery/attach',token,{...current.scope,operationId});
  need(attempt===generation&&fields(result,['version','operationId','profileId','subscription'])&&result.version===1&&result.operationId===operationId&&
   current.profiles.some(p=>p.id===result.profileId)&&ID.test(result.subscription),'Invalid recovered operation');
  return result;
 }
 return Object.freeze({connect,invoke,observe,workspace,workspaceSelection,switchProject,projectContext,projectBuild,projectBuildHistory,recoverable,recoverOperation,disconnect(){generation++;token=null;session=null},get session(){return session}});
}
// This workspace admits only fixed runtime batch/import operations. It does
// not implement interactive native pause, reset or step.
export function runtimeControls(descriptor,profile,snapshot,active,busy=false){
 const denied=reason=>({enabled:false,reason});
 const allowed={enabled:true,reason:null};
 let run=denied('Connect and select a configured provider'),stop=denied('No cancellable running operation');
 if(descriptor&&profile){
  const d=createProvider(descriptor),cap=profile.mode==='recorded'?'import-recorded':'run-batch';
  if(d.id!==profile.id)run=denied('Provider identity mismatch');
  else if(d.authorization.state!=='granted')run=denied('Host authorization required');
  else if(d.health==='unavailable'||!d.capabilities.includes(cap))run=denied(d.unsupported.find(x=>x.capability===cap)?.reason??'Provider unavailable');
  else if(active||snapshot?.cleanupPending||busy)run=denied('Operation or request still active');
  else run=allowed;
  if(d.id===profile.id&&d.authorization.state==='granted'&&d.capabilities.includes('cancel')&&active&&snapshot?.operation?.status==='running'&&snapshot.operation.cancellable&&!snapshot.cancelRequested&&!busy)stop=allowed;
 }
 const fixed=denied('Fixed batch/import provider has no interactive control');
 return {run,stop,pause:fixed,reset:fixed,step:fixed};
}

/* Shared editor handoff. Explicit token, load/replace confirmation, optimistic
   workspace revision and stale local edit protection. No token persistence. */
export function mountWorkspaceProjectHandoff({elements,snapshot,install,confirmReplace=globalThis.confirm,onState=()=>{}}){
 const {token,load,save,status}=elements,client=createRuntimeClient();
 const binding=createWorkspaceProjectBinding({read:()=>client.workspace('read'),save:(sha,workspace)=>client.workspace('save',sha,workspace)});
 let busy=false;
 const controls=()=>{load.disabled=busy;save.disabled=busy||!binding.state();token.disabled=busy;onState()};
 const message=text=>{status.textContent=text;controls()};
 load.onclick=async()=>{
  if(busy)return;busy=true;controls();
  const local=serializeProject(snapshot()),secret=token.value;token.value='';
  try{
   binding.invalidate();if(secret)await client.connect(secret);
   else if(!client.session)throw Error('Enter the local operator token');
   const selected=await binding.load();
   if(serializeProject(snapshot())!==local||!confirmReplace('Replace this editor with the stored active project '+selected.name+'?')){
    binding.invalidate();throw Error('Editor changed or project replacement declined; nothing installed');
   }
   install(selected);message('Loaded shared project '+selected.name+' · workspace revision '+binding.state().sha256.slice(0,12));
  }catch(error){binding.invalidate();message(error.message)}
  finally{busy=false;controls()}
 };
 save.onclick=async()=>{
  if(busy||!binding.state())return;
  const submitted=serializeProject(snapshot()),state=binding.state();
  if(!confirmReplace('Save this editor configuration over the loaded stored project '+state.name+'? Other workspace projects remain unchanged.'))return;
  busy=true;controls();
  try{
   const stored=await binding.save(JSON.parse(submitted));
   message('Saved shared project '+stored.name+' · revision '+binding.state().sha256.slice(0,12)+
    (serializeProject(snapshot())===submitted?'':' · newer editor changes not saved'));
  }catch(error){message('Save refused: '+error.message+' · reload shared project before retrying')}
  finally{busy=false;controls()}
 };
 async function saveAndBuild(){
  if(busy||!binding.state())throw Error('Load the stored active project before save and build');
  const submitted=serializeProject(snapshot()),state=binding.state();
  if(!confirmReplace('Save this editor over stored project '+state.name+' and start its exact authorized native build? Saving may succeed even if build cannot start. Other projects stay unchanged.'))return null;
  busy=true;controls();
  try{
   const job=await saveAndStartProjectBuild({submitted,binding:()=>binding.state(),snapshot:()=>serializeProject(snapshot()),save:p=>binding.save(p),
    context:()=>client.projectContext(),status:()=>client.projectBuild('status'),start:expected=>client.projectBuild('start',expected),
    digest:async text=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('')});
   message('Saved shared project '+job.context.name+' · build request returned for exact revision '+job.context.projectSha256.slice(0,12));
   return job;
  }catch(error){message(error.message);throw error}
  finally{busy=false;controls()}
 }
 controls();
 return Object.freeze({context:()=>client.projectContext(),build:(action,value)=>client.projectBuild(action,value),buildHistory:()=>client.projectBuildHistory(),saveAndBuild,readyToSave:()=>!busy&&Boolean(binding.state()),invalidate(){binding.invalidate();message('Local project replaced; load the stored project again before saving.')},close(){binding.invalidate();client.disconnect();controls()}});
}

/* Exact stored configuration identity for opt-in local evidence association.
   This does not confer source/measurement authenticity or runtime authority. */
const associationKinds=['requirements-trace','measurement-report','source-development','runtime-summary'];
export function createProjectEvidenceBinding({read,digest}){
 if(typeof read!=='function'||typeof digest!=='function')throw Error('Project evidence binding requires context and digest');
 let bound=null,generation=0;
 function check(context){
  need(context?.version===1&&context.scope==='STORED_CONFIGURATION'&&context.acceptance==='NOT RUN','Invalid project context');
  return projectContextIdentity(context);
 }
 return Object.freeze({
  async load(){
   const attempt=++generation;bound=null;const next=check(await read());
   need(attempt===generation,'Project context changed during load');bound=next;return bound;
  },
  state:()=>bound,
  clear(){++generation;bound=null},
  async seal(kind,payload){
   need(bound&&associationKinds.includes(kind),'Load an active stored project before associating evidence');
   const attempt=generation,context=bound;
   need(payload&&typeof payload==='object'&&!Array.isArray(payload),'Evidence must be a JSON object');
   const text=JSON.stringify(payload);const bytes=new TextEncoder().encode(text);
   need(bytes.length>0&&bytes.length<=5000000,'Evidence exceeds 5,000,000 bytes');
   const verify=async()=>{
    const current=check(await read());
    if(attempt!==generation||!sameProjectContext(context,current)){
     if(attempt===generation){bound=null;++generation}
     throw Error('Stored project changed; reload before associating evidence');
    }
   };
   await verify();
   const payloadSha256=await digest(bytes);
   need(attempt===generation&&DIGEST.test(payloadSha256),'Evidence digest unavailable or association replaced');
   await verify();
   return {schema:'zarc.studio-project-evidence/1',kind,project:context,association:'OPERATOR_DECLARED',payloadEncoding:'UTF-8 JSON text',
    payloadSha256,payloadText:text,sourceAuthentication:'NOT VERIFIED',acceptance:'NOT RUN'};
  }
 });
}
export function mountProjectEvidencePanel({elements,kind,payload,confirmAssociate=globalThis.confirm}){
 const {token,load,exportButton,status}=elements,client=createRuntimeClient();
 const binding=createProjectEvidenceBinding({read:()=>client.projectContext(),digest:async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('')});
 let busy=false,closed=false;
 const controls=()=>{load.disabled=busy||closed;token.disabled=busy||closed;exportButton.disabled=busy||closed||!binding.state()};
 load.onclick=async()=>{
  if(busy||closed)return;busy=true;controls();
  const secret=token.value;token.value='';
  try{
   binding.clear();if(secret)await client.connect(secret);else if(!client.session)throw Error('Enter the local operator token');
   const context=await binding.load();status.textContent='Stored project '+context.name+' · revision '+context.projectSha256.slice(0,12)+' · explicit association only';
  }catch(error){binding.clear();status.textContent=error.message}
  finally{busy=false;controls()}
 };
 exportButton.onclick=async()=>{
  if(busy||closed||!binding.state())return;busy=true;controls();
  try{
   const context=binding.state(),value=payload();
   if(!confirmAssociate('Associate this local evidence with the exact saved project '+context.name+'? This does not verify its origin or confer acceptance.'))return;
   const envelope=await binding.seal(kind,value);if(closed)return;
   const url=URL.createObjectURL(new Blob([JSON.stringify(envelope,null,2)],{type:'application/json'})),a=document.createElement('a');
   a.href=url;a.download='zarc-project-'+kind+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   status.textContent='Exported operator-declared association · '+envelope.payloadSha256.slice(0,12)+' · acceptance NOT RUN';
  }catch(error){status.textContent=error.message}
  finally{busy=false;controls()}
 };
 controls();
 return Object.freeze({close(){closed=true;binding.clear();client.disconnect();controls()}});
}

/* Fixed same-origin native development transport. Source views do not own network I/O. */
export async function requestNativeDevelopment(token,path,payload,{fetchImpl=globalThis.fetch}={}){
 need(typeof token==='string'&&TOKEN.test(token),'Local operator token required');
 const allowed=payload===undefined?['/api/v1/development']:['/api/v1/development/run','/api/v1/development/debug'];
 need(allowed.includes(path),'Unknown development method');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),95000);
 try{
  const response=await fetchImpl(path,{method:payload===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,...(payload===undefined?{}:{'Content-Type':'application/json'})},...(payload===undefined?{}:{body:JSON.stringify(payload)}),cache:'no-store',credentials:'omit',mode:'same-origin',redirect:'error',signal:controller.signal});
  if(!response.ok||!(response.headers.get('content-type')??'').startsWith('application/json'))throw Error('Native development refused or unavailable ('+response.status+')');
  const raw=await response.text();if(raw.length>65536)throw Error('Development result exceeds bound');
  return JSON.parse(raw);
 }finally{clearTimeout(timer)}
}
