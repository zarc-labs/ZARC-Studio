/* SPDX-License-Identifier: MIT */
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const boundedInt = (value,min,max) => Number.isSafeInteger(value)&&value>=min&&value<=max;

export function summarizeIntervals(samples){
  if(!Array.isArray(samples)||samples.length<1||samples.length>1024||samples.some(x=>!Number.isFinite(x)||x<0))throw Error('Invalid performance samples');
  const sorted=[...samples].sort((a,b)=>a-b);
  const percentile=p=>sorted[Math.ceil(p*sorted.length)-1];
  return {count:sorted.length,minMs:sorted[0],meanMs:sorted.reduce((a,b)=>a+b,0)/sorted.length,p50Ms:percentile(.5),p95Ms:percentile(.95),p99Ms:percentile(.99),maxMs:sorted.at(-1)};
}

/* Trusted synchronous workload, not an arbitrary command interface. The
   returned timing is process-host observation, never ECU or physical time. */
export function measureReferenceWorkload({name,project,inputs,seed=1,warmups=1,repetitions=3,maxP95StepMs=null},createEngine){
  if(typeof name!=='string'||!name.length||name.length>100||!project||typeof createEngine!=='function'||!Array.isArray(inputs)||!boundedInt(inputs.length,1,1024)||!boundedInt(seed,0,0xffffffff)||!boundedInt(warmups,0,2)||!boundedInt(repetitions,1,5)||!(maxP95StepMs===null||typeof maxP95StepMs==='number'&&Number.isFinite(maxP95StepMs)&&maxP95StepMs>0))throw Error('Invalid reference benchmark configuration');
  const projectText=JSON.stringify(project),inputsText=JSON.stringify(inputs);
  if(Buffer.byteLength(projectText)>2_000_000||Buffer.byteLength(inputsText)>2_000_000)throw Error('Reference benchmark input exceeds bound');
  const projectSha256=hash(project),inputsSha256=hash(inputs);
  const runs=[];
  let expected=null,deterministic=true;
  for(let repetition=-warmups;repetition<repetitions;repetition++){
    const cpu=process.cpuUsage(),memoryBefore=process.memoryUsage(),start=performance.now();
    const engine=createEngine(JSON.parse(projectText),{seed});
    const initialized=performance.now();
    const frames=createHash('sha256'),samples=[];
    let finalSha256;
    try{
      engine.start();
      for(const input of JSON.parse(inputsText)){
        const before=performance.now(),frame=engine.step(input),after=performance.now();
        samples.push(after-before);
        frames.update(JSON.stringify(frame)+'\n');
      }
      engine.stop();
      const final=engine.snapshot();
      if(final?.clock?.ticks!==inputs.length)throw Error('Reference benchmark tick count differs');
      finalSha256=hash(final);
    }finally{engine.close()}
    const elapsedMs=performance.now()-start,usedCpu=process.cpuUsage(cpu),memoryAfter=process.memoryUsage();
    const framesSha256=frames.digest('hex'),identity=framesSha256+finalSha256;
    if(expected===null)expected=identity;
    else if(expected!==identity)deterministic=false;
    if(repetition<0)continue;
    const interval=summarizeIntervals(samples);
    runs.push({repetition:repetition+1,initializationMs:initialized-start,elapsedMs,stepIntervalsMs:samples,interval,
      stepsPerSecond:elapsedMs>0?inputs.length*1000/elapsedMs:null,cpuUserUs:usedCpu.user,cpuSystemUs:usedCpu.system,
      rssBeforeBytes:memoryBefore.rss,rssAfterBytes:memoryAfter.rss,heapBeforeBytes:memoryBefore.heapUsed,heapAfterBytes:memoryAfter.heapUsed,
      processLifetimeMaxRssKiB:process.resourceUsage().maxRSS,framesSha256,finalSha256,
      candidateBudget:maxP95StepMs===null?'NOT SET':interval.p95Ms<=maxP95StepMs?'WITHIN':'EXCEEDED'});
  }
  return {name,projectSha256,inputsSha256,seed,warmups,repetitions,steps:inputs.length,maxP95StepMs,deterministic,runs,
    result:!deterministic||runs.some(r=>r.candidateBudget==='EXCEEDED')?'HOLD':'MEASURED',acceptance:'NOT RUN'};
}
