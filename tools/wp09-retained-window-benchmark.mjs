// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {performance} from 'node:perf_hooks';
import {writeFileSync,mkdirSync,mkdtempSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import os from 'node:os';
import {createRetainedPlotWindow,createRetainedRangeIndex,boundedPlot,histogram} from '../studio/analysis.mjs';
import assert from 'node:assert/strict';
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
if(git('status','--porcelain','--untracked-files=no'))throw Error('Use clean tracked sources');
const points=Array.from({length:10000},(_,i)=>({timestamp:{timeMs:i},quality:i%97?'valid':'missing',value:Math.sin(i/15)*100}));
const range=[0,9999],within=createRetainedRangeIndex(points),get=createRetainedPlotWindow(within);
const baseline=()=>{const p=within(range).map(p=>({time:p.timestamp.timeMs,value:p.quality==='valid'&&typeof p.value==='number'?p.value:null}));return [boundedPlot(p,1600),histogram(p),boundedPlot(p)];};
const candidate=()=>{const p=get(range);return [p.plot(1600),p.histogram(),p.plot()];};
assert.deepEqual(candidate(),baseline());
const sample=fn=>{let total=0;const start=performance.now();for(let i=0;i<30;i++)total+=fn()[0].validCount;return {ms:performance.now()-start,total};};
for(let i=0;i<2;i++){sample(baseline);sample(candidate);}
const raw={baseline:[],candidate:[]};for(let i=0;i<9;i++){let x=sample(baseline),y=sample(candidate);assert.equal(x.total,y.total);raw.baseline.push(x.ms);raw.candidate.push(y.ms);}
const stats=a=>{const s=a.slice().sort((x,y)=>x-y),p=q=>s[Math.ceil(q*s.length)-1];return {median:p(.5),p95:p(.95),p99:p(.99),max:s.at(-1)};};
const report={schema:'wp09-retained-window/1',revision:git('rev-parse','HEAD'),node:process.version,hardware:{cpu:os.cpus()[0]?.model,os:os.platform(),release:os.release(),memory:os.totalmem()},scope:'30 warmed same-range preparations per batch; excludes DOM/rendering/index creation',raw,baseline:stats(raw.baseline),candidate:stats(raw.candidate),acceptance:'NOT RUN'};
mkdirSync('build/browser',{recursive:true});const out=mkdtempSync('build/browser/wp09-retained-window-')+'/run.json';writeFileSync(out,JSON.stringify(report,null,2)+'\n');console.log(out);
