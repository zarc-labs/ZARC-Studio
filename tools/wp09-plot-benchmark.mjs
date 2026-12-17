// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Explicit comparative calculation benchmark; not application qualification. */
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import os from 'node:os';
import assert from 'node:assert/strict';
import {boundedPlot as after} from '../studio/analysis.mjs';
const baseRevision='1ba593b03a1f6800c1044b95b8fdcd989196c216';
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim())throw Error('Use clean tracked sources');
const source=execFileSync('git',['show',baseRevision+':studio/analysis.mjs']);
const {boundedPlot:before}=await import('data:text/javascript;base64,'+source.toString('base64'));
const points=Array.from({length:200000},(_,i)=>({time:i,value:i%997===0?null:((i*37)%57)-28})),budget=1000;
assert.deepEqual(before(points,budget),after(points,budget));
const samples={before:[],after:[]},warmups=3,repetitions=30;
for(let i=0;i<warmups;i++){before(points,budget);after(points,budget);}
for(let i=0;i<repetitions;i++)for(const type of i%2?['after','before']:['before','after']){const t=performance.now();(type==='before'?before:after)(points,budget);samples[type].push(performance.now()-t);}
const stats=a=>{const s=[...a].sort((a,b)=>a-b),p=q=>s[Math.ceil(q*s.length)-1];return {median:p(.5),p95:p(.95),p99:p(.99),max:s.at(-1)};};
const summary={before:stats(samples.before),after:stats(samples.after)};
const passed=summary.after.median<=summary.before.median*.8;
console.log(JSON.stringify({baseRevision,revision,scope:'local Node chart calculation microbenchmark; ms',hardware:{cpu:os.cpus()[0]?.model,logical:os.cpus().length,memory:os.totalmem(),os:os.platform(),release:os.release(),arch:os.arch(),node:process.version},dataset:{points:points.length,budget,gapEvery:997},warmups,repetitions,samples,summary,regression:passed?'PASS':'FAIL',acceptance:'NOT RUN'},null,2));
if(!passed)process.exitCode=1;
