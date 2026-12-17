// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Operator-authorized synthetic native host benchmarks only. Reuses the actual
 * admitted RuntimeSession and evidence verifier. No physical target operations. */
import {parseArgs} from 'node:util';
import {execFileSync} from 'node:child_process';
import {realpathSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve,join,relative,isAbsolute,basename} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {createHash} from 'node:crypto';
import os from 'node:os';
import {RuntimeSession,discoverRuntime,verifyCompleted} from '../runtime/bridge.mjs';
import {summarizeIntervals} from './performance-harness.mjs';
const profiles=Object.freeze(['native-core-scenario','native-service','host-vehicle','host-socket','host-guest-pair','host-guests','native-core']);
const pin=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const sha=x=>createHash('sha256').update(x).digest('hex');
const bounded=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
export function validateProviderRun(result,{commit,studioRevision,profile,value}){
 if(!profiles.includes(profile)||!pin(commit)||!pin(studioRevision)||result?.state!=='COMPLETED'||result.acceptance!=='NOT RUN'||result.source_revision!==commit||result.studio_revision!==studioRevision||result.profile!==profile||!/^[a-f0-9]{64}$/.test(result.provider_sha256??''))throw Error('Provider did not produce admitted completed evidence');
 const frames=result.observations?.frames??[],tests=result.observations?.tests??[];
 if(!Array.isArray(frames)||!Array.isArray(tests)||frames.some(f=>!f||typeof f!=='object')||tests.some(t=>!t||typeof t!=='object'))throw Error('Invalid provider observation inventory');
 if(profile==='native-core-scenario'&&(result.origin!=='fresh-native-core-scenario'||result.health!=='ok'||JSON.stringify(frames.map(f=>f.event))!==JSON.stringify(['composed','started','request-admitted','request-repeated','queue-delivery','faulted','stopped'])||frames.find(f=>f.event==='request-admitted')?.value!==value||frames.find(f=>f.event==='queue-delivery')?.code!==42))throw Error('Native core stimulus outcome differs');
 if(['host-vehicle','host-socket'].includes(profile)&&frames.length!==24)throw Error('Host frame count differs');
 if(profile==='native-service'&&JSON.stringify(frames.map(f=>f.service_available))!==JSON.stringify([true,false,true]))throw Error('Native service lifecycle differs');
 if(profile==='host-guest-pair'&&(JSON.stringify(frames.map(f=>f.b_observed_value))!==JSON.stringify([10752,10752,10752])||JSON.stringify(frames.map(f=>f.a_available))!==JSON.stringify([true,true,false])))throw Error('Guest pair observation differs');
 if(['host-guests','native-core'].includes(profile)&&(!tests.length||tests.some(t=>t.result!=='PASS')))throw Error('Native test result differs');
 return {frames:frames.length,tests:tests.length,providerSha256:result.provider_sha256,hostBatchUsage:result.observations?.host_batch_usage??null};
}
async function main(){
 const {values}=parseArgs({options:{source:{type:'string'},commit:{type:'string'},output:{type:'string'},'authorize-runtime':{type:'boolean',default:false},profile:{type:'string',multiple:true},repetitions:{type:'string',default:'3'},warmups:{type:'string',default:'1'},timeout:{type:'string',default:'240'}}});
 if(os.platform()!=='linux'||!values['authorize-runtime']||!values.source||!values.output||!pin(values.commit))throw Error('Linux, explicit authorization, source, full commit and external output directory required');
 const selected=values.profile??['native-core-scenario','native-service'],repetitions=Number(values.repetitions),warmups=Number(values.warmups),timeout=Number(values.timeout);
 if(!selected.length||selected.length>profiles.length||new Set(selected).size!==selected.length||selected.some(p=>!profiles.includes(p))||!bounded(repetitions,1,20)||!bounded(warmups,0,3)||!bounded(timeout,1,1800))throw Error('Invalid fixed workload configuration');
 const studio=realpathSync(fileURLToPath(new URL('../',import.meta.url))),source=realpathSync(values.source),output=resolve(values.output);
 const outside=(root,path)=>{const rel=relative(root,path);return rel==='..'||rel.startsWith('../')||isAbsolute(rel);};
 const parent=realpathSync(resolve(output,'..'));if(source===studio||![studio,source].every(root=>outside(root,join(parent,basename(output)))))throw Error('Use an existing external parent directory for evidence');
 const git=(root,...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',timeout:10000,maxBuffer:65536}).trim();
 const clean=(root,revision)=>git(root,'rev-parse','HEAD')===revision&&!git(root,'status','--porcelain','--untracked-files=no');
 const studioRevision=git(studio,'rev-parse','HEAD');if(!pin(studioRevision)||!clean(studio,studioRevision)||!clean(source,values.commit))throw Error('Exact clean source revisions required');
 const manifestPath=join(source,'docs/requirements/5.0.0/manifest.json'),manifestSha256=sha(readFileSync(manifestPath));
 mkdirSync(output);const report={schema:'zarc-studio.wp09-native-provider/1',studioRevision,zarcRevision:values.commit,requirementsManifestSha256:manifestSha256,workloadVersion:1,scope:'Native synthetic host batch, including setup/build/IPC/evidence verification; not target ECU timing',acceptance:'NOT RUN',status:'INCOMPLETE',settings:{selected,repetitions,warmups,timeout},hardware:{cpu:os.cpus()[0]?.model,logical:os.cpus().length,memory:os.totalmem(),os:os.platform(),release:os.release(),arch:os.arch(),node:process.version},runs:[]};
 const save=()=>writeFileSync(join(output,'run.json'),JSON.stringify(report,null,2)+'\n');
 let active=null,cancelled=false;const cancel=()=>{cancelled=true;active?.cancel();};process.on('SIGINT',cancel);process.on('SIGTERM',cancel);
 try{
  const config={source,commit:values.commit,timeout};const discoveryStart=performance.now();const found=await discoverRuntime(config);report.discoveryMs=performance.now()-discoveryStart;if(found.source_revision!==values.commit)throw Error('Discovery identity differs');
  for(const profile of selected){const rows={profile,runs:[]};report.runs.push(rows);
   for(let i=-warmups;i<repetitions;i++){if(cancelled)throw Error('Benchmark interrupted');
    const value=profile==='native-core-scenario'?50:undefined,options={...config,profile,value,output:join(output,profile+'-'+(i+warmups))};
    const start=performance.now();active=new RuntimeSession(options);const result=await active.start();active=null;const sessionMs=performance.now()-start;
    const verified=validateProviderRun(result,{commit:values.commit,studioRevision,profile,value});
    const verifyStart=performance.now();await verifyCompleted(options,result);const evidenceVerificationMs=performance.now()-verifyStart;
    rows.runs.push({warmup:i<0,repetition:i+1,sessionMs,evidenceVerificationMs,...verified,evidenceDirectory:profile+'-'+(i+warmups)});save();
   }
   const measured=rows.runs.filter(r=>!r.warmup);rows.session=summarizeIntervals(measured.map(r=>r.sessionMs));rows.verification=summarizeIntervals(measured.map(r=>r.evidenceVerificationMs));save();
  }
  if(cancelled||!clean(studio,studioRevision)||!clean(source,values.commit)||sha(readFileSync(manifestPath))!==manifestSha256)throw Error('Benchmark interrupted or source changed');report.status='MEASURED';
 }catch(error){report.status='FAILED';report.error=String(error.message).slice(0,2000);process.exitCode=1;}
 finally{process.removeListener('SIGINT',cancel);process.removeListener('SIGTERM',cancel);report.finishedAt=new Date().toISOString();save();console.log(join(output,'run.json'));}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
