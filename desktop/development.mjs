/* Explicit operator-authorized fixed local source development, not arbitrary execution. */
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isAbsolute} from 'node:path';
import {validateBoundedJson} from '../core/contracts.mjs';
const semantic=new Set(['completion','definition','hover']);
export function admitSemanticQuery(action,query){
 if(!semantic.has(action)){if(query!==undefined)throw Error('Unexpected semantic query');return null}
 if(!query||typeof query!=='object'||Array.isArray(query)||Object.keys(query).length!==4||
  !['document','sourceSha256','line','character'].every(k=>Object.hasOwn(query,k))||
  typeof query.document!=='string'||query.document.length>180||!/^src\/runtime\/core\/(?:src\/[A-Za-z0-9_]+\.c|include\/zarc\/[A-Za-z0-9_]+\.h)$/.test(query.document)||
  typeof query.sourceSha256!=='string'||!/^[a-f0-9]{64}$/.test(query.sourceSha256)||
  ![query.line,query.character].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=524288))throw Error('Exact semantic query required');
 return Object.freeze({...query});
}
const worker=fileURLToPath(new URL('../tools/native_development.py',import.meta.url));
const debugWorker=fileURLToPath(new URL('../tools/native_debug_session.py',import.meta.url));
const debugActions=['start','break','delete','next','step','continue','variables','stop'];
export function admitDebugAction(action,parameter){
 if(!debugActions.includes(action))throw Error('Unknown local debugger action');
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
export function createDevelopmentService({source,commit,python='python3',authorizeDebug=false}){
 if(!isAbsolute(source)||!/^[a-f0-9]{40}$/.test(commit)||!(python==='python3'||isAbsolute(python)))throw Error('Trusted source development configuration required');
 const actions=Object.freeze(['symbols','compile','documents','completion','definition','hover',...(authorizeDebug?['debug']:[])]);
 let active=null,closing=false,debug=null;
 function run(action,query){
  if(closing||active||debug||!actions.includes(action))throw Error('Development action unavailable');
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
  if(!authorizeDebug||closing||active)throw Error('Interactive local debugger is not authorized or busy');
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
 return Object.freeze({actions,interactiveDebug:authorizeDebug,run,interactive,hasPending:()=>active!==null||debug!==null,
  async close(){closing=true;const pending=active;if(pending){pending.stop();try{await pending.done}catch{}}await debug?.close()}});

}
