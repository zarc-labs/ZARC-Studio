// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Host-only opt-in measurements. Never read project data or expose renderer IPC. */
import os from 'node:os';
import {performance} from 'node:perf_hooks';
const number=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?v:null;
const kb=v=>number(v)===null?null:number(v*1024);
const label=v=>typeof v==='string'?v.slice(0,80):null;
const phases=new Set(['module-entry','app-ready','host-ready','window-created','dom-ready','ready-to-show','load-finished','load-failed','renderer-gone','window-closed','before-quit']);
export function normalizeNativeMetrics(raw){
 if(!Array.isArray(raw))return [];
 return raw.slice(0,64).filter(v=>v&&Number.isSafeInteger(v.pid)&&v.pid>0).map(v=>({pid:v.pid,type:label(v.type),cpuPercent:number(v.cpu?.percentCPUUsage),cumulativeCpuSeconds:number(v.cpu?.cumulativeCPUUsage),workingSetBytes:kb(v.memory?.workingSetSize),peakWorkingSetBytes:kb(v.memory?.peakWorkingSetSize),privateBytes:kb(v.memory?.privateBytes)}));
}
export function normalizeGpuInfo(raw){
 const devices=Array.isArray(raw?.gpuDevice)?raw.gpuDevice.slice(0,16).map(d=>({vendorId:number(d?.vendorId),deviceId:number(d?.deviceId),active:typeof d?.active==='boolean'?d.active:null})):[];
 return {devices,applicationGpuUtilization:'NOT MEASURABLE by Electron app metrics',applicationGraphicsMemory:'NOT MEASURABLE by Electron app metrics'};
}
export function createNativePerformanceRecorder({metrics,clock=()=>performance.now(),started=clock(),sampleLimit=2880,eventLimit=4096,identity={}}={}){
 if(typeof metrics!=='function'||typeof clock!=='function'||!Number.isFinite(started)||!Number.isSafeInteger(sampleLimit)||sampleLimit<1||sampleLimit>2880||!Number.isSafeInteger(eventLimit)||eventLimit<1||eventLimit>4096)throw Error('Invalid native performance recorder');
 const samples=[],events=[];let droppedSamples=0,droppedEvents=0,gpu=null;
 const elapsed=()=>Math.max(0,clock()-started);
 const retain=(list,value,limit)=>{const evicted=list.length===limit;if(evicted)list.shift();list.push(value);return evicted;};
 function mark(phase,windowId=null,at=clock()){if(!phases.has(phase)||windowId!==null&&(!Number.isSafeInteger(windowId)||windowId<1))return false;if(retain(events,{phase,windowId,elapsedMs:Number.isFinite(at)?Math.max(0,at-started):elapsed()},eventLimit))droppedEvents++;return true;}
 function sample(){let processes=[],state='MEASURED';try{processes=normalizeNativeMetrics(metrics());if(!processes.length)state='NOT MEASURABLE';}catch{state='NOT MEASURABLE';}if(retain(samples,{elapsedMs:elapsed(),state,processes},sampleLimit))droppedSamples++;}
 function report(){return {schema:'zarc-studio.native-performance/1',acceptance:'NOT RUN',classification:'Opt-in Electron main-process observations; window lifecycle marks are not renderer TTI or input-to-photon',identity:{appVersion:label(identity.appVersion),electron:label(identity.electron),chrome:label(identity.chrome),node:label(identity.node),platform:os.platform(),release:os.release(),arch:os.arch(),cpu:os.cpus()[0]?.model??null,logicalCpuCount:os.cpus().length,memoryBytes:os.totalmem()},durationMs:elapsed(),sampleLimit,eventLimit,droppedSamples,droppedEvents,gpu:gpu?{...gpu,devices:gpu.devices.map(d=>({...d}))}:normalizeGpuInfo(null),events:events.map(e=>({...e})),samples:samples.map(s=>({...s,processes:s.processes.map(p=>({...p}))}))};}
 return Object.freeze({mark,sample,gpuInfo(raw){gpu=normalizeGpuInfo(raw);},report});
}
