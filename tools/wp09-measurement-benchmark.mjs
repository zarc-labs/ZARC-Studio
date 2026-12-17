// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Run with a separate clean checkout of the exact baseline as argv[2]. */
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import os from 'node:os';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import * as measurement from '../lab/measurement.mjs';
import * as analysis from '../lab/measurement-analysis.mjs';

const root=resolve(process.argv[2]??'');
if(!process.argv[2])throw Error('Provide baseline checkout directory');
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim();
const baseRevision=git(root,'rev-parse','HEAD'),revision=git(process.cwd(),'rev-parse','HEAD');
if(baseRevision!=='dcd24ce2f60f95aaff94daf4e000224b7b1627e9')throw Error('Use the exact WP09 baseline revision');
for(const cwd of [root,process.cwd()])if(git(cwd,'status','--porcelain','--untracked-files=no'))throw Error('Use clean tracked sources');
const load=path=>import(pathToFileURL(resolve(root,path)).href);
const before={...await load('lab/measurement.mjs'),...await load('lab/measurement-analysis.mjs')},after={...measurement,...analysis};
const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'},origin={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic benchmark fixture'};
const speed={namespace:'zarc',schemaVersion:1,localId:'speed',sourceId:'ecu-1',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:90,staleAfterMs:10};
const other={...speed,sourceId:'ecu-2',clockDomain:'other'};
const events=Array.from({length:2200},(_,i)=>{const d=i%2?speed:other;return {version:1,identity,sequence:i,timestamp:{clockDomain:d.clockDomain,timeMs:i},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:before.signalKey(d),quality:'valid',value:i%91}}});
const ingest=m=>{const s=new m.MeasurementSession({identity,provenance:origin,catalog:[speed,other],capacity:2000});for(const e of events)s.append(e);return s.export();};
const r0=ingest(before),r1=ingest(after);assert.deepEqual(r0,r1);
const p0=before.playback(r0),p1=after.playback(r1),key=before.signalKey(speed),query=after.createMeasurementCursor(r1);
const queries=Array.from({length:12},(_,i)=>200+i*177);
for(const n of queries){assert.deepEqual(before.measurementCursor(r0,'simulation',n,[key]),query('simulation',n,[key]));const pos=Math.min(n,2000);p0.seek(pos);p1.seek(pos);const a=p0.inspect({clockDomain:'simulation',nowMs:2200}),b=p1.inspect({clockDomain:'simulation',nowMs:2200,eventLimit:256});assert.deepEqual(a.rows,b.rows);assert.deepEqual(a.events.slice(-256),b.events);}
const work={
 before:{ingest:()=>ingest(before),replay:()=>{for(const n of queries){p0.seek(Math.min(n,2000));p0.inspect({clockDomain:'simulation',nowMs:2200}).events.slice(-256)}},cursor:()=>{for(const n of queries)before.measurementCursor(r0,'simulation',n,[key])}},
 after:{ingest:()=>ingest(after),replay:()=>{for(const n of queries){p1.seek(Math.min(n,2000));p1.inspect({clockDomain:'simulation',nowMs:2200,eventLimit:256})}},cursor:()=>{for(const n of queries)query('simulation',n,[key])}}
};
const samples={},summary={},warmups=2,repetitions=15;
const summarize=a=>{const s=[...a].sort((a,b)=>a-b),p=q=>s[Math.ceil(q*s.length)-1];return {median:p(.5),p95:p(.95),p99:p(.99),max:s.at(-1)};};
for(const name of ['ingest','replay','cursor']){
 samples[name]={before:[],after:[]};
 for(let i=0;i<warmups;i++){work.before[name]();work.after[name]();}
 for(let i=0;i<repetitions;i++)for(const type of i%2?['after','before']:['before','after']){const t=performance.now();work[type][name]();samples[name][type].push(performance.now()-t);}
 summary[name]={before:summarize(samples[name].before),after:summarize(samples[name].after)};
}
const regression=Object.fromEntries(['replay','cursor'].map(k=>[k,summary[k].after.median<=summary[k].before.median*.75?'PASS':'FAIL']));
console.log(JSON.stringify({baseRevision,revision,scope:'Local Node measurement microbenchmark; ms; cursor construction excluded for repeated query scenario',hardware:{cpu:os.cpus()[0]?.model,logical:os.cpus().length,memory:os.totalmem(),os:os.platform(),release:os.release(),arch:os.arch(),node:process.version},dataset:{inputEvents:2200,capacity:2000,clockDomains:2,queriesPerBatch:12,replayEventLimit:256},warmups,repetitions,samples,summary,regression,acceptance:'NOT RUN'},null,2));
if(Object.values(regression).includes('FAIL'))process.exitCode=1;
