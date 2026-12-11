/* SPDX-License-Identifier: MIT */
// Trusted host tooling only. No renderer access, grant creation, or arbitrary argv.
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {isAbsolute,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createProvider} from '../core/contracts.mjs';

export const ZARC_REVISION='9800eea6666e158f48b291eda43d99078f0bb36e';
const BRIDGE=fileURLToPath(new URL('../runtime/bridge.py',import.meta.url));
const MAX_BYTES=32*1024*1024;
const origins=Object.freeze({
 'native-core':'NATIVE_RUNTIME_COMPONENT',
 'reference-host':'COMPILED_REFERENCE_FIXTURE',
 'reference-socket':'COMPILED_REFERENCE_FIXTURE',
 'reference-qemu':'COMPILED_REFERENCE_FIXTURE',
 'renode-native':'NATIVE_FIRMWARE_FIXTURE',
 'qemu-native':'NATIVE_FIRMWARE_FIXTURE',
});
const check=(condition,message)=>{if(!condition)throw new Error(message);};
const digest=raw=>createHash('sha256').update(raw).digest('hex');
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const absolute=(path,label)=>{
 check(typeof path==='string'&&isAbsolute(path),label+' must be an absolute trusted local path');
 return path;
};
const revisionId=revision=>{
 check(typeof revision==='string'&&/^[a-f0-9]{40}$/.test(revision),'exact source revision required');
 return revision;
};
const supported=id=>Object.hasOwn(origins,id);
const admitted=id=>supported(id)&&id!=='renode-native'&&id!=='qemu-native';

function invoke(args,{timeout=120,signal}={}){
 check(process.platform!=='win32','use Linux/WSL for the runtime bridge');
 if(signal?.aborted)return Promise.reject(new Error('cancelled before launch'));
 return new Promise((resolve,reject)=>{
  const child=execFile('python3',['-B',BRIDGE,...args],{
   maxBuffer:MAX_BYTES,timeout:(timeout+90)*1000,killSignal:'SIGINT',encoding:'utf8',
  },(error,stdout,stderr)=>{
   signal?.removeEventListener('abort',cancel);
   if(error&&(!stdout||typeof error.code!=='number'))return reject(new Error('runtime bridge process failed: '+(stderr||error.message).slice(-4096)));
   try{resolve({code:error?.code??0,report:JSON.parse(stdout)});}
   catch{reject(new Error('runtime bridge did not emit a valid result: '+stderr.slice(-4096)));}
  });
  const cancel=()=>child.kill('SIGINT');
  signal?.addEventListener('abort',cancel,{once:true});
  if(signal?.aborted)cancel();
 });
}
const argv=(source,revision)=>['--source',absolute(source,'source'),'--revision',revisionId(revision)];

export function providerRecord(id,record){
 check(supported(id)&&isObject(record)&&record.origin===origins[id]&&record.mode==='batch','unknown provider record');
 const available=admitted(id)&&record.health!=='unavailable';
 const refused=['step','pause','live-stimulus','live-ecu-control'].map(capability=>({
  capability,reason:'no admitted interactive provider interface',
 }));
 if(!available)refused.push({capability:'launch-batch',reason:admitted(id)?'required host tools unavailable':'emulator provider cleanup and execution not admitted in Studio host tooling'});
 if(!available||!record.cancellable)refused.push({capability:'cancel-batch',reason:'batch cancellation unavailable'});
 return createProvider({
  id,version:'1.0.0',health:available?'unknown':'unavailable',
  capabilities:available?['launch-batch','read-observations',...(record.cancellable?['cancel-batch']:[])]:[],
  unsupported:refused,authorization:{state:'not-requested',grantId:null},
 });
}

export async function discoverRuntime({source,revision=ZARC_REVISION}){
 const {code,report}=await invoke([...argv(source,revision),'discover'],{timeout:30});
 check(code===0&&report.schema==='zarc.studio-runtime-discovery/1'&&report.revision===revision&&report.acceptance==='NOT RUN','invalid discovery envelope');
 check(isObject(report.providers),'missing provider inventory');
 return Object.freeze({revision,providers:Object.freeze(Object.entries(report.providers).map(([id,record])=>providerRecord(id,record)))});
}
async function boundedRead(path){
 const info=await stat(path);
 check(info.isFile()&&info.size<=MAX_BYTES,'invalid evidence file');
 const data=await readFile(path);
 check(data.length<=MAX_BYTES,'evidence file exceeded bound');
 return data;
}
export async function launchRuntime({source,revision=ZARC_REVISION,provider,output,value=50,config,timeout=120,signal}){
 check(admitted(provider),'provider not admitted to Studio host tooling');
 check(Number.isInteger(value)&&value>=0&&value<=100,'invalid batch stimulus');
 check(provider==='native-core'||value===50,'stimulus unavailable for this provider');
 check(Number.isInteger(timeout)&&timeout>=1&&timeout<=3600,'invalid execution deadline');
 check(provider==='reference-qemu'?typeof config==='string':config===undefined,'invalid provider configuration');
 const args=[...argv(source,revision),'run',provider,'--output',absolute(output,'output'),'--value',String(value),'--timeout',String(timeout)];
 if(config!==undefined)args.push('--config',absolute(config,'config'));
 const {code,report}=await invoke(args,{timeout,signal});
 check(report.schema==='zarc.studio-runtime-session/1'&&report.source_commit===revision&&report.provider===provider&&report.origin===origins[provider]&&report.mode==='batch'&&report.acceptance==='NOT RUN'&&report.reverse_authority===false,'invalid session identity or scope');
 const retained=JSON.parse(await boundedRead(join(output,'session.json')));
 // Both are from this launched worker, not an arbitrary imported recording.
 check(JSON.stringify(canonical(retained))===JSON.stringify(canonical(report)),'retained session differs from process response');
 if(report.state!=='COMPLETED'){
  check(code!==0&&['FAILED','CANCELLED','TIMED_OUT'].includes(report.state)&&report.verified_observations===false&&!Object.hasOwn(report,'result'),'invalid failed session');
  return report;
 }
 check(code===0&&report.health==='ok'&&report.verified_observations===true&&isObject(report.result),'execution not demonstrated');
 const raw=await boundedRead(join(output,'worker.stdout.json'));
 check(digest(raw)===report.worker_stdout_sha256,'worker result digest mismatch');
 check(JSON.stringify(canonical(JSON.parse(raw)))===JSON.stringify(canonical(report.result)),'worker result differs from session');
 if(provider==='native-core'){
  const observed=await boundedRead(join(output,'native.stdout.jsonl'));
  check(digest(observed)===report.result.stdout_sha256,'native observation digest mismatch');
  const actual=observed.toString('utf8').trimEnd().split('\n').map(line=>JSON.parse(line));
  check(JSON.stringify(canonical(actual))===JSON.stringify(canonical(report.result.observations)),'native observations differ');
  const binary=await boundedRead(join(output,'native-scenario'));
  check(digest(binary)===report.result.build.binary_sha256,'native build digest mismatch');
 }
 return report;
}
function canonical(value){
 if(Array.isArray(value))return value.map(canonical);
 if(isObject(value))return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
 return value;
}
