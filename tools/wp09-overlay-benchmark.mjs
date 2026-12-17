// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Opt-in comparative microbenchmark. Run from a full checkout; not hardware acceptance. */
import {execFileSync} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import os from 'node:os';
import {overlayRows as after} from '../studio/analysis.mjs';
const base=process.argv[2]??'4e60b4aa5b1cf2167f9ca3dc165407372a24ab91';
if(!/^[a-f0-9]{40}$/.test(base))throw Error('Use an exact baseline SHA');
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const source=execFileSync('git',['show',base+':studio/analysis.mjs']);
const {overlayRows:before}=await import('data:text/javascript;base64,'+source.toString('base64'));
const ecus=Array.from({length:1000},(_,i)=>({id:'ecu-'+i,name:'ECU '+i,enabled:true,cpu:100}));
const services=Array.from({length:10000},(_,i)=>({id:'s-'+i,ecu:ecus[i%ecus.length].id,cpu:2}));
const links=Array.from({length:5000},(_,i)=>({kind:i%2?'power':'network',from:ecus[i%ecus.length].id,to:ecus[(i*3)%ecus.length].id}));
const available=Object.fromEntries(services.map((s,i)=>[s.id,i%3===0]));
const project={ecus,services,links};
assert.deepEqual(after(project,available),before(project,available));
const samples={before:[],after:[]};
for(let i=0;i<5;i++){before(project,available);after(project,available);}
for(let i=0;i<30;i++)for(const [name,fn] of (i%2?[['after',after],['before',before]]:[['before',before],['after',after]])){
 const t=performance.now();fn(project,available);samples[name].push(performance.now()-t);
}
const stats=a=>{const s=[...a].sort((a,b)=>a-b);return {median:s[Math.ceil(s.length*.5)-1],p95:s[Math.ceil(s.length*.95)-1],p99:s[Math.ceil(s.length*.99)-1],max:s.at(-1)}};
const summary={before:stats(samples.before),after:stats(samples.after)};
const passed=summary.after.median<=summary.before.median*.5;
console.log(JSON.stringify({scope:'synthetic overlay calculation only; milliseconds',baseRevision:base,revision,hardware:{cpu:os.cpus()[0].model,logical:os.cpus().length,memory:os.totalmem(),os:os.platform(),release:os.release(),arch:os.arch(),node:process.version},dataset:{ecus:ecus.length,services:services.length,links:links.length},warmups:5,samples,summary,regression:passed?'PASS':'FAIL',acceptance:'NOT RUN'},null,2));
if(!passed)process.exitCode=1;
