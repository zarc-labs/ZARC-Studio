// SPDX-License-Identifier: Apache-2.0
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {CriticalityScheduler,DEFAULT_TASKS} from '../core/criticality-scheduler.mjs';

const MAX_MS=10000;
function check(v,m){if(!v)throw new TypeError(m);}
function burn(seed){
  let x=seed|0;
  for(let i=0;i<20000;i++)x=(Math.imul(x^i,1664525)+1013904223)|0;
  return x;
}
async function campaign({isolation,steps}){
  const scheduler=new CriticalityScheduler({tasks:DEFAULT_TASKS,isolation});
  const origin=performance.now(),samples=[];let checksum=1;
  for(let i=0;i<steps;i++){
    const wait=origin+i-performance.now();
    if(wait>0)await delay(wait);
    scheduler.step(job=>{
      const start=performance.now();
      checksum=burn(checksum);
      const end=performance.now();
      samples.push({...job,startMs:start-origin,finishMs:end-origin,durationMs:end-start,
        deadlineExceeded:end-origin>job.deadlineMs});
    });
  }
  const logical=scheduler.report();
  const completions=new Set(logical.events.filter(e=>e.kind==='complete').map(e=>e.task+':'+e.job));
  const last=new Map();
  for(const s of samples)last.set(s.task+':'+s.job,s);
  const completed=[...last].filter(([key])=>completions.has(key)).map(([,s])=>({
    task:s.task,job:s.job,deadlineMs:s.deadlineMs,finishMs:s.finishMs,deadlineExceeded:s.deadlineExceeded
  }));
  return {schema:'zarc.studio.criticality-host/1',origin:'MEASURED_HOST_WORKER',isolation,steps,
    runtime:process.version,platform:process.platform,elapsedWallMs:performance.now()-origin,
    checksum,samples,completed,logical,limitations:'Cooperative JavaScript work on one host worker. Wall time includes host scheduling; no RTOS priority, CPU reservation or hard real-time guarantee.'};
}
if(!isMainThread&&workerData?.kind==='criticality'){
  try{parentPort.postMessage({ok:true,report:await campaign(workerData)});}
  catch(e){parentPort.postMessage({ok:false,error:e.message});}
}
export function runHostCriticality({isolation=true,steps=100,signal,timeoutMs=MAX_MS}={}){
  check(isMainThread,'Host controller must run on the main thread');
  check(typeof isolation==='boolean'&&Number.isSafeInteger(steps)&&steps>=1&&steps<=1000&&
    Number.isSafeInteger(timeoutMs)&&timeoutMs>=1&&timeoutMs<=MAX_MS,'Invalid campaign bounds');
  if(signal?.aborted)return Promise.reject(new Error('CANCELLED'));
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{kind:'criticality',isolation,steps}});
    let done=false;
    const finish=(error,result)=>{
      if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);
      worker.terminate().catch(()=>{});
      if(error)reject(error);else resolve(result);
    };
    const abort=()=>finish(new Error('CANCELLED'));
    const timer=setTimeout(()=>finish(new Error('TIMEOUT')),timeoutMs);
    signal?.addEventListener('abort',abort,{once:true});
    worker.on('message',m=>m.ok?finish(null,m.report):finish(new Error(m.error)));
    worker.on('error',e=>finish(e));
    worker.on('exit',code=>{if(!done)finish(new Error('Worker exited before report: '+code));});
    if(signal?.aborted)abort();
  });
}
if(isMainThread&&process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const mode=process.argv[2]??'isolated',steps=Number(process.argv[3]??100);
  if(!['isolated','baseline'].includes(mode))throw Error('Use isolated or baseline');
  console.log(JSON.stringify(await runHostCriticality({isolation:mode==='isolated',steps}),null,2));
}
