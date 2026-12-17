/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {execFileSync} from 'node:child_process';
import {arch,platform,release,cpus,totalmem,availableParallelism} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {template,architectures} from '../lab/domain.mjs';
import {createReferenceSimulation,REFERENCE_DESCRIPTOR} from '../lab/simulation-reference.mjs';
import {measureReferenceWorkload} from './performance-harness.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
function cleanRevision(){
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',timeout:10000,maxBuffer:65536}).trim();
  const revision=git('rev-parse','HEAD');
  if(!/^[a-f0-9]{40}$/.test(revision)||git('status','--porcelain','--untracked-files=no'))throw Error('Clean tracked Studio checkout required');
  return revision;
}
export function runReferenceCampaign({steps=128,warmups=1,repetitions=3,maxP95StepMs=null}={}){
  if(!Number.isSafeInteger(steps)||steps<1||steps>1024)throw Error('Invalid benchmark step count');
  // Fixed, versioned workload: acceleration, braking, steering, and switch.
  const inputs=Array.from({length:steps},(_,i)=>({throttle:i%32<20?.6:0,brake:i%32>=24?.4:0,steering:(i%17-8)/10,switch:i%8<4?1:0}));
  return architectures.map(name=>measureReferenceWorkload({name,project:template('EV',name),inputs,seed:1,warmups,repetitions,maxP95StepMs},createReferenceSimulation));
}
function main(){
  const args=process.argv.slice(2);
  if(args.length!==0&&!(args.length===2&&args[0]==='--max-p95-step-ms'&&/^\d+(?:\.\d+)?$/.test(args[1])))throw Error('Usage: node tools/reference-performance.mjs [--max-p95-step-ms NUMBER]');
  const maxP95StepMs=args.length?Number(args[1]):null;
  const sourceRevision=cleanRevision(),workloads=runReferenceCampaign({maxP95StepMs});
  if(cleanRevision()!==sourceRevision)throw Error('Studio source revision changed during measurement');
  const result=workloads.every(w=>w.result==='MEASURED')?'MEASURED':'HOLD';
  const report={schema:'zarc.studio-reference-performance/1',sourceRevision,workloadVersion:1,
    provider:REFERENCE_DESCRIPTOR.id,providerVersion:REFERENCE_DESCRIPTOR.version,
    scope:'SYNTHETIC_REFERENCE_HOST_ONLY',host:{platform:platform(),release:release(),arch:arch(),nodeVersion:process.version,cpuModel:cpus()[0]?.model??null,availableParallelism:availableParallelism(),totalMemoryBytes:totalmem()},
    workloads,result,limitations:['Process CPU counters include all threads and measurement overhead.','Memory observations are process snapshots and lifetime maximum RSS, not workload allocation peaks.','Step time is host wall time, not ECU timing, renderer FPS or UI interaction latency.','No physical, native emulator, GPU, network or independent qualification.'],acceptance:'NOT RUN'};
  process.stdout.write(JSON.stringify(report)+'\n');
  if(result==='HOLD')process.exitCode=2;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{main()}catch(error){process.stderr.write(String(error.message)+'\n');process.exitCode=1}
}
