/* SPDX-License-Identifier: MIT */
/* Trusted desktop/CLI host only. Never pass renderer-controlled paths or argv. */
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {isAbsolute,join} from 'node:path';
import {readFile,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createProvider} from '../core/contracts.mjs';

const worker=fileURLToPath(new URL('./bridge.py',import.meta.url));
const profiles=new Set(['native-service','native-core-scenario','native-core','host-guests','host-guest-pair','host-vehicle','host-socket','qemu-vectors','renode-capture']);
const LIMIT=8*1024*1024+4096;
const refusal='This provider does not expose interactive control through the bridge.';
const failed=error=>({schema:'zarc-studio.runtime-session/1',state:'FAILED',error:String(error).slice(0,2048),acceptance:'NOT RUN'});
function assert(ok,message){if(!ok)throw new TypeError(message);}
function invocation(config,action){
 assert(config&&isAbsolute(config.source)&&/^[a-f0-9]{40}$/.test(config.commit),'Trusted absolute source path and full commit required');
 const timeout=config.timeout??120;
 assert(Number.isInteger(timeout)&&timeout>=1&&timeout<=1800,'Invalid timeout');
 assert(config.python===undefined||isAbsolute(config.python),'Python path must be absolute');
 const args=['-I','-B',worker,action,'--source',config.source,'--commit',config.commit,'--timeout',String(timeout)];
 if(action==='run'){
  assert(profiles.has(config.profile)&&isAbsolute(config.output),'Fixed profile and trusted absolute output required');
  args.push('--profile',config.profile,'--output',config.output);
  if(config.value!==undefined){
   assert(config.profile==='native-core-scenario'&&Number.isInteger(config.value)&&config.value>=0&&config.value<=100,'Unsupported batch stimulus');
   args.push('--value',String(config.value));
  }
  if(config.profile==='qemu-vectors'){
   assert(/^[a-f0-9]{64}$/.test(config.arm??'')&&/^[a-f0-9]{64}$/.test(config.riscv??''),'Pinned emulator digests required');
   args.push('--arm',config.arm,'--riscv',config.riscv);
  }
  if(config.profile==='renode-capture'){
   assert(isAbsolute(config.capture)&&isAbsolute(config.pins)&&['baseline','revised'].includes(config.variant??'baseline'),'Trusted capture, pins and variant required');
   args.push('--capture',config.capture,'--pins',config.pins,'--variant',config.variant??'baseline');
  }
 }
 return {command:config.python??'python3',args,timeout};
}
function launch(config,action,attach=()=>{}){
 const {command,args,timeout}=invocation(config,action);
 return new Promise(resolve=>{
  const child=spawn(command,args,{stdio:['ignore','pipe','pipe'],shell:false});
  let out=[],size=0,problem=null,finished=false;
  const stop=()=>{if(!finished)child.kill('SIGTERM');};
  attach(stop);
  const watchdog=setTimeout(()=>{problem='Supervisor deadline exceeded';stop();},(timeout+5)*1000);
  function collect(chunk,stdout){
   size+=chunk.length;
   if(size>LIMIT){problem='Supervisor output limit exceeded';stop();return;}
   if(stdout)out.push(chunk);
  }
  child.stdout.on('data',chunk=>collect(chunk,true));
  child.stderr.on('data',chunk=>collect(chunk,false));
  child.on('error',error=>{problem=error.message;});
  child.on('close',(code,signal)=>{
   finished=true;clearTimeout(watchdog);
   try{
    const result=JSON.parse(Buffer.concat(out).toString('utf8'));
    if(problem)resolve(failed(problem));
    else if(action==='discover'&&code===0&&result.source_revision===config.commit)resolve(result);
    else if(action==='run'&&result.schema==='zarc-studio.runtime-session/1'&&result.acceptance==='NOT RUN'&&((code===0&&result.state==='COMPLETED'&&result.source_revision===config.commit&&result.profile===config.profile)||(code===130&&result.state==='CANCELLED')||(code===1&&['FAILED','TIMED_OUT'].includes(result.state))))resolve(result);
    else resolve(failed('Invalid supervisor result or exit: '+code+'/'+signal));
   }catch{resolve(failed(problem??'Malformed or missing supervisor result: '+code+'/'+signal));}
  });
 });
}
export async function discoverRuntime(config){
 const data=await launch({...config},'discover');
 if(!data.providers)return data;
 const descriptors=Object.entries(data.providers).map(([id,p])=>createProvider({id,version:'1.0.0',health:p.health,authorization:{state:'not-requested',grantId:null},capabilities:p.missing.length?[]:[p.mode==='replay'?'import-recorded':'run-batch','observe',...(p.batch_stimulus?['batch-stimulus']:[])],unsupported:[...['step','stimulus','reset','live-control','physical-health'].map(capability=>({capability,reason:refusal})),...(p.missing.length?[{capability:p.mode==='replay'?'import-recorded':'run-batch',reason:'Missing local tools or source: '+p.missing.join(', ')},{capability:'observe',reason:'No admitted execution or import'}]:[])]}));
 for(const [id,reason] of Object.entries(data.unavailable??{}))descriptors.push(createProvider({id,version:'1.0.0',health:'unavailable',authorization:{state:'not-requested',grantId:null},capabilities:[],unsupported:[...['run-batch','observe','step','stimulus','reset','live-control','physical-health'].map(capability=>({capability,reason}))]}));
 return {...data,descriptors};
}
async function verifyRetained(config,result){
 const read=async name=>{
  const path=join(config.output,name);
  const info=await lstat(path);
  assert(info.isFile()&&info.size<=LIMIT,'Invalid retained evidence');
  const bytes=await readFile(path);
  assert(bytes.length<=LIMIT,'Retained evidence exceeds bound');
  return bytes;
 };
 const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
 const provider=await read('provider.json');
 assert(hash(provider)===result.provider_sha256,'Provider evidence digest mismatch');
 const session=JSON.parse(await read('session.json'));
 assert(JSON.stringify(session)===JSON.stringify(result),'Retained session mismatch');
 if(config.profile==='native-core-scenario'){
  const record=JSON.parse(provider);
  assert(hash(await read('native.stdout.jsonl'))===record.stdout_sha256,'Native capture digest mismatch');
  assert(hash(await read('native-core-scenario'))===record.binary_sha256,'Native executable digest mismatch');
  assert(JSON.stringify(record.frames.map(f=>Object.entries(f).sort()))===
   JSON.stringify(result.observations.frames.map(f=>Object.entries(f).sort())),'Native observation mismatch');
 }
}
export class RuntimeSession{
 #config;#snapshot;#stop=null;#listeners=new Set();#cancel=false;
 constructor(config){this.#config={...config};invocation(this.#config,'run');this.#snapshot={state:'CONFIGURED',profile:config.profile,acceptance:'NOT RUN'};}
 observe(){return structuredClone(this.#snapshot);}
 subscribe(listener){assert(typeof listener==='function','Listener required');this.#listeners.add(listener);return()=>this.#listeners.delete(listener);}
 #publish(snapshot){this.#snapshot=snapshot;for(const listener of this.#listeners){try{listener(this.observe());}catch{/* observers cannot alter execution */}}}
 async start(){
  assert(this.#snapshot.state==='CONFIGURED','Session is single-use');
  this.#publish({...this.#snapshot,state:'RUNNING'});
  let result;
  try{
   result=await launch(this.#config,'run',stop=>{this.#stop=stop;if(this.#cancel)stop();});
   if(result.state==='COMPLETED')await verifyRetained(this.#config,result);
  }catch(error){result=failed(error.message);}
  this.#stop=null;this.#publish(result);return this.observe();
 }
 cancel(){if(this.#snapshot.state!=='RUNNING')return false;this.#cancel=true;this.#stop?.();return true;}
}
