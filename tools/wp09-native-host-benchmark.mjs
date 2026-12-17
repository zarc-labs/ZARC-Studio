// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicit operator-approved launch of the actual trusted local host.
 * No runtime invocation or token publication. Measures host startup and admitted local assets. */
import {parseArgs} from 'node:util';
import {spawn,execFileSync} from 'node:child_process';
import {readFileSync,mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {performance} from 'node:perf_hooks';
import os from 'node:os';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {sampleLinuxProcess,sampleGpu} from './wp09-host-metrics.mjs';

const {values}=parseArgs({options:{source:{type:'string'},commit:{type:'string'},'authorize-runtime':{type:'boolean',default:false},repetitions:{type:'string',default:'20'},'idle-seconds':{type:'string',default:'30'},nvidia:{type:'boolean',default:false}}});
if(!values['authorize-runtime']||!values.source||!/^[a-f0-9]{40}$/.test(values.commit??''))throw Error('Explicit --authorize-runtime, --source and exact --commit are required');
const bounded=(value,min,max)=>{const n=Number(value);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Invalid benchmark bounds');return n;};
const repetitions=bounded(values.repetitions,1,100),idleSeconds=bounded(values['idle-seconds'],3,3600),source=resolve(values.source);
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim(),revision=git(process.cwd(),'rev-parse','HEAD');
if(git(source,'rev-parse','HEAD')!==values.commit)throw Error('Pinned ZARC source revision mismatch');
for(const cwd of [source,process.cwd()])if(git(cwd,'status','--porcelain','--untracked-files=no'))throw Error('Use clean tracked source checkouts');
mkdirSync('build/browser',{recursive:true});const out=mkdtempSync('build/browser/wp09-native-host-'),outputRoot=join(out,'runtime-output');mkdirSync(outputRoot);
const report={schema:'zarc-studio.wp09-native-host/1',revision,upstreamRevision:values.commit,profile:'native-core-scenario',status:'INCOMPLETE',acceptance:'NOT RUN',classification:'Actual trusted local Node host; provider execution and Electron graphical shell NOT RUN',hardware:{cpu:os.cpus()[0]?.model,logical:os.cpus().length,memory:os.totalmem(),os:os.platform(),release:os.release(),arch:os.arch(),node:process.version},repetitions,idleSeconds,resources:[],requests:{}};
const save=()=>writeFileSync(join(out,'run.json'),JSON.stringify(report,null,2)+'\n');
let child,exit,exited=false;const delay=ms=>new Promise(r=>setTimeout(r,ms));
const stats=a=>{const s=[...a].sort((a,b)=>a-b),p=q=>s[Math.ceil(q*s.length)-1];return {median:p(.5),p95:p(.95),p99:p(.99),max:s.at(-1)};};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
try{
 const start=performance.now();
 child=spawn(process.execPath,['desktop/main.mjs','--authorize-runtime','--source',source,'--commit',values.commit,'--output-root',resolve(outputRoot),'--profile','native-core-scenario','--port','0'],{stdio:['ignore','pipe','pipe'],windowsHide:true});
 exit=new Promise(resolve=>{child.once('exit',(code,signal)=>{exited=true;resolve({code,signal});});child.once('error',()=>{exited=true;resolve({code:null,signal:null,spawnError:true});});});
 child.stderr.resume(); // Never persist operator token or other child output.
 const origin=await new Promise((resolve,reject)=>{
  let buffered='',timer=setTimeout(()=>finish(Error('Native host startup timed out')),60000);
  const finish=(error,value)=>{clearTimeout(timer);child.stdout.off('data',read);child.stdout.resume();if(error)reject(error);else resolve(value);};
  const read=chunk=>{buffered=(buffered+chunk.toString('utf8')).slice(-4096);const m=buffered.match(/ZARC Studio: (http:\/\/127\.0\.0\.1:\d+)\//);if(m)finish(null,m[1]);};
  child.stdout.on('data',read);exit.then(()=>finish(Error('Native host exited before startup')));
 });
 report.startupMs=performance.now()-start;report.hostPid=child.pid;
 const sample=label=>({label,at:new Date().toISOString(),host:sampleLinuxProcess(child.pid),gpu:sampleGpu({includeNvidia:values.nvidia})});
 report.resources.push(sample('host-ready'));
 const paths=['index.html','studio/app.mjs','studio/style.css','lab/gltf.mjs','lab/asset-worker.mjs','node_modules/babylonjs/babylon.js'];
 for(const path of paths){
  const expected=readFileSync(path),sha256=digest(expected),samples=[];
  for(let i=0;i<repetitions;i++){const t=performance.now(),response=await fetch(origin+'/'+path,{signal:AbortSignal.timeout(30000)}),bytes=Buffer.from(await response.arrayBuffer());const durationMs=performance.now()-t;assert.equal(response.status,200);assert.equal(digest(bytes),sha256);samples.push(durationMs);}
  report.requests[path]={bytes:expected.length,sha256,samplesMs:samples,summary:stats(samples)};save();
 }
 report.resources.push(sample('idle-start'));await delay(idleSeconds*1000);report.resources.push(sample('idle-end'));
 report.status='MEASURED';
}catch(e){report.status='FAILED';report.error=String(e.message??e);process.exitCode=1;}
finally{
 if(child&&!exited){const start=performance.now();child.kill('SIGTERM');let timer;let result;try{result=await Promise.race([exit,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),30000);})]);}finally{clearTimeout(timer);}if(result===null){child.kill('SIGKILL');result=await exit;report.shutdownForced=true;}report.shutdownMs=performance.now()-start;report.shutdown=result;}
 report.finishedAt=new Date().toISOString();save();console.log(join(out,'run.json'));
}
