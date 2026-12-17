// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRetainedPlotWindow,createRetainedSeriesCache,createRetainedRangeIndex,boundedPlot,histogram} from '../studio/analysis.mjs';
import {createNativePerformanceRecorder,normalizeNativeMetrics,normalizeGpuInfo} from '../desktop/native-performance.mjs';
import {parseNativeLaunch} from '../desktop/native-documents.mjs';

test('immutable historical range reuses calculations with exact gaps, extrema and histogram counts',()=>{
 const points=Array.from({length:10000},(_,i)=>({timestamp:{timeMs:Math.floor(i/2)},quality:i%97?'valid':'missing',value:i%113===0?'invalid':Math.sin(i/15)*100}));
 const range=createRetainedRangeIndex(points);let reads=0;
 const get=createRetainedPlotWindow(r=>{reads++;return range(r);});
 for(const bounds of [[0,5000],[27,700],[5001,6000],[12,12]]){
  const window=get(bounds),retained=range(bounds),expected=retained.map(p=>({time:p.timestamp.timeMs,value:p.quality==='valid'&&typeof p.value==='number'?p.value:null}));
  assert.deepEqual(window.retained,retained);assert.deepEqual(window.points,expected);
  for(const budget of [8,1000,4000,4000,2000,1000])assert.deepEqual(window.plot(budget),boundedPlot(expected,budget));
  assert.deepEqual(window.histogram(),histogram(expected));
  assert.strictEqual(get(bounds.slice()),window);assert.strictEqual(window.plot(1000),window.plot(1000));assert.strictEqual(window.histogram(),window.histogram());
 }
 assert.equal(reads,4);assert.throws(()=>get([1,0]));assert.throws(()=>get([0,NaN]));
 let loads=0;const cache=createRetainedSeriesCache((_record,key)=>{loads++;return {key,points};},2),record={},other={};
 const first=cache.get(record,'a');assert.strictEqual(cache.get(record,'a'),first);
 cache.get(record,'b');cache.get(record,'c');assert.notStrictEqual(cache.get(record,'a'),first);
 assert.equal(loads,4);assert.notStrictEqual(cache.get(other,'a'),first);cache.clear();cache.get(other,'a');assert.equal(loads,6);
});
test('native diagnostics opt in and normalize counters without sensitive source fields',()=>{
 assert.equal(parseNativeLaunch([]).performanceDiagnostics,false);assert.equal(parseNativeLaunch(['--performance-diagnostics']).performanceDiagnostics,true);
 const raw=[{pid:42,type:'Renderer',cpu:{percentCPUUsage:12,cumulativeCPUUsage:3.5},memory:{workingSetSize:4096,peakWorkingSetSize:8192,privateBytes:1024},name:'private-project-path'},{pid:0},{pid:43,cpu:{percentCPUUsage:-1},memory:{workingSetSize:Infinity}}];
 const normalized=normalizeNativeMetrics(raw);assert.equal(normalized.length,2);
 assert.deepEqual(normalized[0],{pid:42,type:'Renderer',cpuPercent:12,cumulativeCpuSeconds:3.5,workingSetBytes:4194304,peakWorkingSetBytes:8388608,privateBytes:1048576});
 assert.equal(normalized[1].workingSetBytes,null);assert.equal(normalized[1].cpuPercent,null);
 assert.equal(normalizeNativeMetrics([{pid:3,memory:{workingSetSize:Number.MAX_VALUE}}])[0].workingSetBytes,null);
 assert.equal(normalizeNativeMetrics(Array.from({length:100},(_,i)=>({pid:i+1}))).length,64);
 assert.equal(normalizeGpuInfo({gpuDevice:[{vendorId:1,deviceId:2,active:true,driver:'private'}]}).devices[0].active,true);
 let now=100,fails=false;const r=createNativePerformanceRecorder({metrics:()=>{if(fails)throw Error('private');return raw;},clock:()=>now,started:0,sampleLimit:2,eventLimit:2});
 assert.equal(r.mark('unknown'),false);assert.equal(r.mark('dom-ready',-1),false);
 r.mark('module-entry',null,10);r.sample();now=200;r.mark('window-created',1);r.sample();now=300;fails=true;r.sample();r.mark('dom-ready',1);r.gpuInfo({gpuDevice:[{vendorId:1,deviceId:2,active:true}]});
 const report=r.report();assert.equal(report.acceptance,'NOT RUN');assert.equal(report.droppedSamples,1);assert.equal(report.droppedEvents,1);assert.deepEqual(report.events.map(e=>e.elapsedMs),[200,300]);assert.equal(report.samples[1].state,'NOT MEASURABLE');assert.equal(report.samples[0].processes[0].pid,42);assert.equal(report.durationMs,300);
 report.gpu.devices[0].vendorId=999;report.samples[0].processes[0].pid=999;assert.equal(r.report().gpu.devices[0].vendorId,1);assert.equal(r.report().samples[0].processes[0].pid,42);assert.ok(!JSON.stringify(r.report()).includes('private-project-path'));
});
