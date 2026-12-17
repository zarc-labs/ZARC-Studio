// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Opt-in exact-revision microbenchmark. Index construction measured separately. */
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import os from 'node:os';
import {model as candidate} from '../lab/digital-twin.mjs';
const baseRevision='73977bc25ecf095bbafeaf23402e94ad75e5d97e',git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim(),revision=git('rev-parse','HEAD');
if(git('status','--porcelain','--untracked-files=no'))throw Error('Use clean tracked sources');
const source=execFileSync('git',['show',baseRevision+':lab/digital-twin.mjs']);
const {model:baseline}=await import('data:text/javascript;base64,'+source.toString('base64'));
const d={schema:'studio.digital-twin/1',datasetId:'benchmark',revision:'1',origin:'user-supplied',nodes:[],edges:[]};
const n=(id,parent,kind,name)=>({id,parent,kind,name,classification:'user-supplied',source:'synthetic fixture',properties:{},links:[]});
d.nodes.push(n('vehicle',null,'vehicle','Vehicle'),n('domain','vehicle','domain','Domain'),n('subsystem','domain','subsystem','Subsystem'),n('zone','subsystem','zone','Zone'),n('ecu','zone','ecu','ECU'));
for(let i=0;i<19995;i++)d.nodes.push(n('component:'+i,'ecu','component',i%2?'Sample power':'Sample motion'));
const timing=fn=>{const t=performance.now(),value=fn();return {value,ms:performance.now()-t};};
const before=timing(()=>baseline(d)),after=timing(()=>candidate(d));
for(const q of ['','sample','power','MOTION','sample power','not found','component:19',' sample  power '])for(const offset of [0,50,1000,19990,20000])for(const limit of [1,50,500])assert.deepEqual(before.value.search(q,offset,limit),after.value.search(q,offset,limit));
const run=m=>{for(let i=0;i<20;i++)m.search('sample power',i*50,50);};
const samples={before:[],after:[]},warmups=2,repetitions=15;
for(let i=0;i<warmups;i++){run(before.value);run(after.value);}
for(let i=0;i<repetitions;i++)for(const type of i%2?['after','before']:['before','after'])samples[type].push(timing(()=>run(type==='before'?before.value:after.value)).ms);
const stats=a=>{const s=[...a].sort((a,b)=>a-b),p=q=>s[Math.ceil(q*s.length)-1];return {median:p(.5),p95:p(.95),p99:p(.99),max:s.at(-1)};};
const summary={before:stats(samples.before),after:stats(samples.after)};
const passed=summary.after.median<=summary.before.median*.5;
console.log(JSON.stringify({baseRevision,revision,scope:'repeated identical-query pagination, ms; model initialization separate',hardware:{cpu:os.cpus()[0]?.model,logical:os.cpus().length,memory:os.totalmem(),os:os.platform(),release:os.release(),arch:os.arch(),node:process.version},dataset:{nodes:d.nodes.length,edges:0,queries:20,pageSize:50},initializationMs:{before:before.ms,after:after.ms},warmups,repetitions,samples,summary,regression:passed?'PASS':'FAIL',acceptance:'NOT RUN'},null,2));
if(!passed)process.exitCode=1;
