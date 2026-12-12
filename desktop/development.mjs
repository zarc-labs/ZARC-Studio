/* Explicit operator-authorized fixed local source development, not arbitrary execution. */
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isAbsolute,join,basename,relative} from 'node:path';
import {realpath,mkdtemp,writeFile,readFile,stat,lstat,open,opendir} from 'node:fs/promises';
import {constants} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {createProjectWorkspace,serializeProject} from '../lab/project.mjs';
import {distributedTopology} from '../lab/architecture-model.mjs';
import {validateBoundedJson} from '../core/contracts.mjs';
const semantic=new Set(['completion','definition','hover','references','diagnostics','rename-preview']);
export function admitSemanticQuery(action,query){
 if(!semantic.has(action)){if(query!==undefined)throw Error('Unexpected semantic query');return null}
 if(!query||typeof query!=='object'||Array.isArray(query)||Object.keys(query).length!==(action==='rename-preview'?5:4)||
  !['document','sourceSha256','line','character',...(action==='rename-preview'?['newName']:[])].every(k=>Object.hasOwn(query,k))||
  (action==='rename-preview'&&(typeof query.newName!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(query.newName)))||
  typeof query.document!=='string'||query.document.length>180||!/^src\/runtime\/core\/(?:src\/[A-Za-z0-9_]+\.c|include\/zarc\/[A-Za-z0-9_]+\.h)$/.test(query.document)||
  typeof query.sourceSha256!=='string'||!/^[a-f0-9]{64}$/.test(query.sourceSha256)||
  ![query.line,query.character].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=524288))throw Error('Exact semantic query required');
 return Object.freeze({...query});
}
const worker=fileURLToPath(new URL('../tools/native_development.py',import.meta.url));
const debugWorker=fileURLToPath(new URL('../tools/native_debug_session.py',import.meta.url));
const debugActions=['start','break','delete','next','step','continue','variables','stack','frame','stop'];
export function admitDebugAction(action,parameter){
 if(!debugActions.includes(action))throw Error('Unknown local debugger action');
 if(action==='frame'){
  if(!Number.isSafeInteger(parameter)||parameter<0||parameter>15)throw Error('Invalid stack frame index');
  return {frame:parameter};
 }
 if(action==='break'||action==='delete'){
  if(!Number.isSafeInteger(parameter)||parameter<1||parameter>524288)throw Error('Invalid local debugger parameter');
  return action==='break'?{line:parameter}:{number:parameter};
 }
 if(parameter!==undefined)throw Error('Unexpected local debugger parameter');
 return {};
}
function debugChannel(python,args,commit){
 const child=spawn(python,args,{stdio:['pipe','pipe','pipe'],shell:false});
 let buffer=Buffer.alloc(0),total=0,pending=null,state='STARTING',serial=0,ended=false,closing=false,killTimer=null,deadline=null,identity=null;
 let settled;const done=new Promise(resolve=>{settled=resolve});
 function terminate(){
  if(ended||closing)return;closing=true;child.kill('SIGTERM');killTimer=setTimeout(()=>{if(!ended)child.kill('SIGKILL')},12000);
 }
 function failure(error){
  if(pending){clearTimeout(pending.timer);const reject=pending.reject;pending=null;reject(error)}
  terminate();
 }
 deadline=setTimeout(()=>failure(Error('Interactive debugger session deadline exceeded')),310000);
 function response(value){
  if(!pending)throw Error('Unexpected debugger response');
  validateBoundedJson(value);
  if(value.version!==1||value.id!==pending.id||value.action!==pending.action||value.sourceRevision!==commit||
   !/^[a-f0-9]{40}$/.test(value.studioRevision??'')||!['STOPPED','EXITED','CLOSED','FAILED'].includes(value.state)||
   !/^[a-f0-9]{64}$/.test(value.sourceSha256??'')||!/^[a-f0-9]{64}$/.test(value.artifactSha256??'')||
   !Array.isArray(value.breakpoints)||value.breakpoints.length>128||!value.breakpoints.every(n=>Number.isSafeInteger(n)&&n>=1)||
   value.acceptance!=='NOT RUN')throw Error('Invalid debugger response identity');
  if(identity&&(identity.sourceSha256!==value.sourceSha256||identity.artifactSha256!==value.artifactSha256||identity.studioRevision!==value.studioRevision))throw Error('Debugger build identity changed');
  identity={sourceSha256:value.sourceSha256,artifactSha256:value.artifactSha256,studioRevision:value.studioRevision};
  if(value.state==='FAILED')throw Error(value.error??'Native debugger failed');
  if(pending.action==='start'&&value.state!=='STOPPED'||pending.action==='stop'&&value.state!=='CLOSED')throw Error('Unexpected debugger state');
  state=value.state;clearTimeout(pending.timer);const resolve=pending.resolve;pending=null;resolve(value);
 }
 child.stdout.on('data',chunk=>{
  try{
   total+=chunk.length;if(total>4*1024*1024)throw Error('Debugger session output exceeds bound');
   buffer=Buffer.concat([buffer,chunk]);
   while(true){const at=buffer.indexOf(10);if(at<0)break;if(at>65536)throw Error('Debugger response exceeds bound');
    const line=buffer.subarray(0,at);buffer=buffer.subarray(at+1);response(JSON.parse(line.toString('utf8')));
   }
   if(buffer.length>65536)throw Error('Debugger response exceeds bound');
  }catch(error){failure(error)}
 });
 child.stderr.on('data',chunk=>{total+=chunk.length;if(total>4*1024*1024)failure(Error('Debugger session output exceeds bound'))});
 child.stdin.on('error',error=>failure(error));child.on('error',error=>failure(error));
 child.on('close',()=>{ended=true;clearTimeout(deadline);if(killTimer!==null)clearTimeout(killTimer);
  if(pending){clearTimeout(pending.timer);pending.reject(Error('Debugger closed before response'));pending=null}
  settled();
 });
 function request(action,parameter){
  if(ended||closing||pending||serial>128||action==='start'&&serial!==0||
   action!=='start'&&action!=='stop'&&state!=='STOPPED'||action==='stop'&&!['STOPPED','EXITED'].includes(state))throw Error('Debugger action unavailable');
  const fields=admitDebugAction(action,parameter),id=serial++;
  return new Promise((resolve,reject)=>{
   pending={id,action,resolve,reject,timer:setTimeout(()=>failure(Error('Debugger action deadline exceeded')),90000)};
   if(action!=='start')child.stdin.write(JSON.stringify({id,action,...fields})+'\n');
  });
 }
 return Object.freeze({request,done,async close(){terminate();await done}});
}
const sha=value=>createHash('sha256').update(value).digest('hex');
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const projectWorker=fileURLToPath(new URL('../tools/project_build.py',import.meta.url));
export function storedProjectContext(record,sourceRevision){
 if(record?.state!=='VALID'||!digest(record.sha256)||!/^[a-f0-9]{40}$/.test(sourceRevision))throw Error('Valid stored workspace and exact source revision required');
 const workspace=createProjectWorkspace();workspace.restore(JSON.stringify(record.workspace));
 const project=workspace.active();if(!project)throw Error('Select an active stored project');
 const projectText=serializeProject(project);
 return {context:{version:1,workspaceSha256:record.sha256,projectSha256:sha(projectText),projectIndex:workspace.selected(),
  name:project.name,architecture:project.architecture,kind:project.kind,sourceRevision,scope:'STORED_CONFIGURATION',acceptance:'NOT RUN'},project,projectText};
}
export function admitProjectBuild(record,sourceRevision,expected){
 const selected=storedProjectContext(record,sourceRevision),{context}=selected;
 if(!expected||Object.keys(expected).length!==3||!['workspaceSha256','projectSha256','projectIndex'].every(k=>Object.hasOwn(expected,k)&&expected[k]===context[k]))throw Error('Stored project changed; reload context before building');
 const topology=JSON.stringify(distributedTopology(selected.project,sourceRevision),null,2);
 return {...selected,topology,topologySha256:sha(topology)};
}
function outside(root,other){
 const r=relative(root,other);return r!==''&&(r==='..'||r.startsWith('../')||isAbsolute(r));
}
/* Recovery is inspection only. A surviving report does not prove that the
   previous supervisor completed cleanup, or authorize a new execution. */
const retainedBuildName=/^project-build-[A-Za-z0-9]{6}$/;
async function readRetainedFile(path,max){
 if(await realpath(path)!==path)throw Error('Retained path redirected');
 const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const metadata=await file.stat();
  if(!metadata.isFile()||metadata.size<1||metadata.size>max)throw Error('Retained file outside bounds');
  const bytes=Buffer.alloc(metadata.size+1);
  let length=0;
  while(length<bytes.length){
   const {bytesRead}=await file.read(bytes,length,bytes.length-length,length);
   if(!bytesRead)break;length+=bytesRead;
  }
  if(length!==metadata.size)throw Error('Retained file changed during inspection');
  return bytes.subarray(0,length);
 }finally{await file.close()}
}
export function admitBuildProgress(value,{sourceRevision,topologySha256,nodeIds,mode,previous=null}){
 const phases=['PREPARING','GENERATING','HOST_VALIDATED','FIRMWARE_BUILT','TARGET_EMULATED','NODE_COMPLETED','VERIFYING'];
 const keys=['schema','source_commit','topology_sha256','sequence','mode','total_nodes','phase','current_node','completed','acceptance'];
 const require=(ok,message)=>{if(!ok)throw Error(message)};
 require(value&&typeof value==='object'&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k))&&
  value.schema==='zarc.distributed-build-progress/1'&&value.source_commit===sourceRevision&&value.topology_sha256===topologySha256&&
  value.mode===mode&&value.acceptance==='NOT RUN'&&Number.isSafeInteger(value.sequence)&&value.sequence>=1&&value.sequence<=1024&&
  Array.isArray(nodeIds)&&nodeIds.length>=1&&nodeIds.length<=128&&value.total_nodes===nodeIds.length&&phases.includes(value.phase)&&Array.isArray(value.completed)&&value.completed.length<=nodeIds.length,'Invalid build progress identity');
 const sorted=[...nodeIds].sort(),n=value.completed.length;
 const terminalFirmware=mode==='PER_ECU_RENODE'?'EMULATED_PASS_SCOPED':'GENERATED_NOT_BUILT';
 require(value.completed.every((row,i)=>row&&Object.keys(row).length===3&&row.id===sorted[i]&&row.firmware===terminalFirmware&&['READY','UNAVAILABLE','EMPTY'].includes(row.start)),'Invalid completed ECU prefix');
 const perNode=mode==='PER_ECU_RENODE'?5:3;
 const phaseOffsets={GENERATING:1,HOST_VALIDATED:2,FIRMWARE_BUILT:3,TARGET_EMULATED:4};
 if(value.phase==='PREPARING')require(n===0&&value.sequence===1&&value.current_node===null,'Invalid preparation progress');
 else if(value.phase==='NODE_COMPLETED')require(n>0&&value.sequence===1+n*perNode&&value.current_node===null,'Invalid completed progress');
 else if(value.phase==='VERIFYING')require(n===sorted.length&&value.sequence===2+n*perNode&&value.current_node===null,'Invalid verification progress');
 else require(n<sorted.length&&value.current_node===sorted[n]&&phaseOffsets[value.phase]<perNode&&value.sequence===1+n*perNode+phaseOffsets[value.phase],'Invalid current ECU phase');
 if(previous){
  require(value.sequence>=previous.sequence&&n>=previous.completed.length&&previous.completed.every((row,i)=>row.id===value.completed[i].id&&row.firmware===value.completed[i].firmware&&row.start===value.completed[i].start),'Regressed build progress');
  if(value.sequence===previous.sequence)require(value.phase===previous.phase&&value.current_node===previous.current_node&&n===previous.completed.length,'Changed progress at same sequence');
 }
 return JSON.parse(JSON.stringify(value));
}
export async function inspectRetainedProjectBuilds(outputRoot,sourceRevision,{active=null}={}){
 const root=await realpath(outputRoot);
 if(!(await stat(root)).isDirectory()||!/^[a-f0-9]{40}$/.test(sourceRevision))throw Error('Trusted retained build root required');
 const directory=await opendir(root),names=[];
 let scanned=0;
 for await(const entry of directory){
  if(++scanned>4096)throw Error('Retained output inventory exceeds inspection limit');
  if(retainedBuildName.test(entry.name))names.push(entry.name);
 }
 if(names.length>128)throw Error('Retained build count exceeds inspection limit; use a separate operator output root');
 const result=[];
 for(const name of names.sort()){
  const path=join(root,name);
  const row={retained:name,state:'UNSEALED_OR_INTERRUPTED',projectSha256:null,topologySha256:null,sourceRevision:null,
   reportSha256:null,firmware:null,nodeCount:null,acceptance:'NOT RUN'};
  if(name===active){result.push({...row,state:'ACTIVE_IN_THIS_HOST'});continue}
  try{
   if(!(await lstat(path)).isDirectory()||await realpath(path)!==path)throw Error('Retained directory redirected');
   const context=JSON.parse(await readRetainedFile(join(path,'context.json'),16384));
   if(context.version!==1||context.scope!=='STORED_CONFIGURATION'||context.acceptance!=='NOT RUN'||
    !digest(context.projectSha256)||!digest(context.workspaceSha256)||!/^[a-f0-9]{40}$/.test(context.sourceRevision))throw Error('Invalid retained context');
   const project=await readRetainedFile(join(path,'project.json'),2000000);
   const topology=await readRetainedFile(join(path,'topology.json'),262144);
   if(sha(project)!==context.projectSha256)throw Error('Retained project digest differs');
   row.projectSha256=context.projectSha256;row.topologySha256=sha(topology);row.sourceRevision=context.sourceRevision;
   const projected=JSON.parse(topology),summary=JSON.parse(await readRetainedFile(join(path,'studio-build.json'),65536));
   validateBoundedJson(summary);
   const nativeBytes=await readRetainedFile(join(path,'build/report.json'),2000000);
   const native=JSON.parse(nativeBytes),reportSha256=sha(nativeBytes);
   if(summary.version!==1||summary.sourceRevision!==context.sourceRevision||summary.projectSha256!==row.projectSha256||
    summary.topologySha256!==row.topologySha256||summary.reportSha256!==reportSha256||
    summary.acceptance!=='NOT RUN'||summary.networkExecution!=='NOT RUN'||summary.deployment!=='NOT RUN'||summary.nativeHostExecution!=='PASS_SCOPED'||
    native.schema!=='zarc.distributed-topology-build/1'||native.source_commit!==context.sourceRevision||
    native.topology_sha256!==row.topologySha256||native.acceptance!=='NOT RUN'||native.network_execution!=='NOT RUN'||
    native.deployment!=='NOT RUN'||native.native_host_execution!=='PASS_SCOPED'||
    !Array.isArray(native.nodes)||!Array.isArray(projected.nodes)||native.nodes.length!==summary.nodeCount||
    JSON.stringify(native.nodes.map(n=>n.id).sort())!==JSON.stringify(projected.nodes.map(n=>n.id).sort())||
    !['GENERATED_NOT_BUILT','EMULATED_PASS_SCOPED'].includes(summary.firmware)||
    !native.nodes.every(n=>n.firmware===summary.firmware))throw Error('Retained report identity differs');
   row.reportSha256=reportSha256;row.firmware=summary.firmware;row.nodeCount=summary.nodeCount;
   row.state=context.sourceRevision===sourceRevision?'REPORT_DIGEST_MATCHED':'OTHER_SOURCE_REVISION';
  }catch(error){
   // A missing summary can be an interrupted build. Never reconstruct success.
   if(error?.code!=='ENOENT')row.state='REVIEW_REQUIRED';
  }
  result.push(row);
 }
 return result;
}
export function createDevelopmentService({source,commit,python='python3',authorizeDebug=false,projectOutputRoot=null,targetBuild=null}){
 if(!isAbsolute(source)||!/^[a-f0-9]{40}$/.test(commit)||!(python==='python3'||isAbsolute(python)))throw Error('Trusted source development configuration required');
 if(targetBuild!==null&&(!projectOutputRoot||!isAbsolute(targetBuild.workspace??'')||!isAbsolute(targetBuild.sdk??'')||!digest(targetBuild.renodeSha256)))throw Error('Explicit trusted target build configuration required');
 const actions=Object.freeze(['symbols','compile','documents','completion','definition','hover','references','diagnostics','rename-preview',...(authorizeDebug?['debug']:[])]);
 let active=null,closing=false,debug=null,build=null,buildCount=0;
 function run(action,query){
  if(closing||active||debug||build?.pending||!actions.includes(action))throw Error('Development action unavailable');
  const admitted=admitSemanticQuery(action,query);
  const args=['-I','-B',worker,action,'--source',source,'--commit',commit,'--authorize-local-development',...(action==='debug'?['--authorize-local-debug']:[]),...(admitted?['--query',JSON.stringify(admitted)]:[])];
  const child=spawn(python,args,{stdio:['ignore','pipe','pipe'],shell:false});
  let stopTimer=null,watchdog=null;
  const stop=()=>{child.kill('SIGTERM');if(stopTimer===null)stopTimer=setTimeout(()=>child.kill('SIGKILL'),5000)};
  const done=new Promise((resolve,reject)=>{
   let size=0,out=[],error=null;
   watchdog=setTimeout(()=>{error=Error('Development deadline exceeded');stop()},85000);
   const collect=(chunk,stdout)=>{size+=chunk.length;if(size>65536){error=Error('Development output exceeds limit');stop()}else if(stdout)out.push(chunk)};
   child.stdout.on('data',c=>collect(c,true));child.stderr.on('data',c=>collect(c,false));
   child.on('error',e=>{error=e});
   child.on('close',code=>{
    clearTimeout(watchdog);if(stopTimer!==null)clearTimeout(stopTimer);
    try{
     if(error)throw error;
     const value=JSON.parse(Buffer.concat(out).toString('utf8'));validateBoundedJson(value);
     if(code!==0||value.version!==1||value.action!==action||value.sourceRevision!==commit||value.acceptance!=='NOT RUN'||value.physicalHardware!==false||!['COMPLETED','FAILED'].includes(value.state))throw Error('Development tool failed or result refused');
     if(admitted&&(value.sourceFile!==admitted.document||value.sourceSha256!==admitted.sourceSha256))throw Error('Semantic source identity differs');
     resolve(value);
    }catch(e){reject(e)}
   });
  });
  active={done,stop};return done.finally(()=>{active=null});
 }
 async function interactive(action,parameter){
  if(!authorizeDebug||closing||active||build?.pending)throw Error('Interactive local debugger is not authorized or busy');
  admitDebugAction(action,parameter);
  if(action==='start'){
   if(debug)throw Error('An interactive debugger session is already active');
   const channel=debugChannel(python,['-I','-B',debugWorker,'--source',source,'--commit',commit,'--authorize-local-debug'],commit);
   debug=channel;channel.done.then(()=>{if(debug===channel)debug=null});
   return channel.request('start');
  }
  if(!debug)throw Error('No interactive debugger session');
  const channel=debug;
  if(action==='stop'){
   try{const result=await channel.request('stop');await channel.done;return result}
   catch(error){await channel.close();throw error}
  }
  return channel.request(action,parameter);
 }
 const publicBuild=()=>build?structuredClone(build.summary):null;
 async function observedBuild(){
  const job=build;
  if(job?.pending&&job.directory&&job.summary.state==='RUNNING'&&!job.cancelled){
   try{
    const raw=await readRetainedFile(join(job.directory,'build/build-progress.json'),65536);
    if(build===job&&job.pending&&!job.cancelled)job.summary.progress=admitBuildProgress(JSON.parse(raw),{...job.progressContext,previous:job.summary.progress??null});
   }catch(error){if(error?.code!=='ENOENT'&&build===job&&job.pending)job.summary.progressWarning='Provisional checkpoint refused; final report is independently validated.'}
  }
  return publicBuild();
 }
 function startProjectBuild(record,expected){
  if(!projectOutputRoot||closing||active||debug||build?.pending||buildCount>=32)throw Error('Project build unavailable or retention limit reached');
  const input=admitProjectBuild(record,commit,expected),id=randomUUID(),job={pending:true,cancelled:false,child:null,killTimer:null,
   summary:{version:1,id,state:'PREPARING',context:input.context,topologySha256:input.topologySha256,retained:null,result:null,error:null,acceptance:'NOT RUN'},
   directory:null,progressContext:{sourceRevision:commit,topologySha256:input.topologySha256,nodeIds:JSON.parse(input.topology).nodes.map(n=>n.id),mode:targetBuild?'PER_ECU_RENODE':'HOST_COMPOSITION'}};
  build=job;buildCount++;
  job.done=(async()=>{
   try{
    const root=await realpath(projectOutputRoot),src=await realpath(source),studio=await realpath(fileURLToPath(new URL('..',import.meta.url)));
    if(!outside(root,src)||!outside(src,root)||!outside(root,studio)||!outside(studio,root)||!(await stat(root)).isDirectory())throw Error('Build output must be outside source and Studio');
    if(job.cancelled)throw Error('Cancelled before preparation');
    const dir=await mkdtemp(join(root,'project-build-'));job.summary.retained=basename(dir);job.directory=dir;
    await writeFile(join(dir,'project.json'),input.projectText,{flag:'wx',mode:0o600});
    await writeFile(join(dir,'topology.json'),input.topology,{flag:'wx',mode:0o600});
    await writeFile(join(dir,'context.json'),JSON.stringify(input.context),{flag:'wx',mode:0o600});
    if(job.cancelled)throw Error('Cancelled before execution');
    job.summary.state='RUNNING';
    const child=spawn(python,['-I','-B',projectWorker,'--source',source,'--commit',commit,'--job',dir,'--project-sha256',input.context.projectSha256,'--topology-sha256',input.topologySha256,...(targetBuild?['--target-emulation','--workspace',targetBuild.workspace,'--sdk',targetBuild.sdk,'--renode-sha256',targetBuild.renodeSha256]:[])],{stdio:['ignore','pipe','pipe'],shell:false});
    job.child=child;
    const value=await new Promise((resolve,reject)=>{
     let output=[],size=0,error=null;
     const deadline=setTimeout(()=>{error=Error('Project build deadline exceeded');stopBuild(job)},targetBuild?10810000:910000);
     const collect=(chunk,keep)=>{size+=chunk.length;if(size>65536){error=Error('Project build output limit');stopBuild(job)}else if(keep)output.push(chunk)};
     child.stdout.on('data',c=>collect(c,true));child.stderr.on('data',c=>collect(c,false));child.on('error',e=>{error=e});
     child.on('close',code=>{
      clearTimeout(deadline);if(job.killTimer!==null)clearTimeout(job.killTimer);job.child=null;
      try{if(error)throw error;const response=JSON.parse(Buffer.concat(output).toString('utf8'));if(code!==0)throw Error(response.error??'Native project build failed');resolve(response)}catch(e){reject(e)}
     });
    });
    validateBoundedJson(value);
    if(value.version!==1||value.sourceRevision!==commit||value.projectSha256!==input.context.projectSha256||value.topologySha256!==input.topologySha256||
      !digest(value.reportSha256)||value.nativeHostExecution!=='PASS_SCOPED'||value.acceptance!=='NOT RUN'||value.networkExecution!=='NOT RUN'||value.deployment!=='NOT RUN'||
      value.firmware!==(targetBuild?'EMULATED_PASS_SCOPED':'GENERATED_NOT_BUILT')||value.targetEmulation!==(targetBuild?'PASS_SCOPED':'NOT RUN')||
      (targetBuild&&value.toolSha256?.renode!==targetBuild.renodeSha256)||!['nodeCount','ready','unavailable','empty'].every(k=>Number.isSafeInteger(value[k])&&value[k]>=0)||
      value.nodeCount!==input.project.ecus.length||value.ready+value.unavailable+value.empty!==value.nodeCount)throw Error('Invalid project build result');
    const retained=await readFile(join(dir,'build/report.json'));if(sha(retained)!==value.reportSha256)throw Error('Retained build report differs');
    if(value.progressSha256!==undefined){
     const raw=await readRetainedFile(join(dir,'build/build-progress.json'),65536);
     if(!digest(value.progressSha256)||sha(raw)!==value.progressSha256)throw Error('Retained progress digest differs');
     const progress=admitBuildProgress(JSON.parse(raw),{...job.progressContext,previous:job.summary.progress??null});
     if(progress.phase!=='VERIFYING')throw Error('Incomplete terminal build progress');
     job.summary.progress=progress;
    }
    if(job.cancelled)throw Error('Cancelled before publication');
    job.summary.result=value;job.summary.state='COMPLETED';
   }catch(error){job.summary.state=job.cancelled?'CANCELLED':'FAILED';job.summary.error=String(error.message??error).slice(0,1000)}
   finally{job.pending=false}
  })();
  return publicBuild();
 }
 function stopBuild(job){
  if(job.child){job.child.kill('SIGTERM');if(job.killTimer===null)job.killTimer=setTimeout(()=>job.child?.kill('SIGKILL'),15000)}
 }
 function cancelProjectBuild(id){
  if(!build?.pending||build.summary.id!==id)throw Error('No matching active build');
  build.cancelled=true;stopBuild(build);return publicBuild();
 }
 return Object.freeze({actions,sourceRevision:commit,interactiveDebug:authorizeDebug,projectBuild:Boolean(projectOutputRoot),projectBuildMode:targetBuild?'PER_ECU_RENODE':'HOST_COMPOSITION',run,interactive,
  startProjectBuild,projectBuildStatus:publicBuild,observedBuild,cancelProjectBuild,
  projectBuildHistory:()=>{if(!projectOutputRoot)throw Error('Project build history unavailable');return inspectRetainedProjectBuilds(projectOutputRoot,commit,{active:build?.pending?build.summary.retained:null})},hasPending:()=>active!==null||debug!==null||Boolean(build?.pending),
  async close(){closing=true;const pending=active;if(pending){pending.stop();try{await pending.done}catch{}}await debug?.close();if(build?.pending){build.cancelled=true;stopBuild(build);await build.done}}});

}
