/* Explicit operator-authorized fixed local source development, not arbitrary execution. */
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isAbsolute} from 'node:path';
import {validateBoundedJson} from '../core/contracts.mjs';
const worker=fileURLToPath(new URL('../tools/native_development.py',import.meta.url));
export function createDevelopmentService({source,commit,python='python3',authorizeDebug=false}){
 if(!isAbsolute(source)||!/^[a-f0-9]{40}$/.test(commit)||!(python==='python3'||isAbsolute(python)))throw Error('Trusted source development configuration required');
 const actions=Object.freeze(['symbols','compile',...(authorizeDebug?['debug']:[])]);
 let active=null,closing=false;
 function run(action){
  if(closing||active||!actions.includes(action))throw Error('Development action unavailable');
  const args=['-I','-B',worker,action,'--source',source,'--commit',commit,'--authorize-local-development',...(action==='debug'?['--authorize-local-debug']:[])];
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
     resolve(value);
    }catch(e){reject(e)}
   });
  });
  active={done,stop};return done.finally(()=>{active=null});
 }
 return Object.freeze({actions,run,hasPending:()=>active!==null,async close(){closing=true;const pending=active;if(pending){pending.stop();try{await pending.done}catch{}}}});
}
