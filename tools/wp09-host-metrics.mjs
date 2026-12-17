// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Host-only benchmark observation helpers. No device writes, privilege elevation,
 * network requests or app-level attribution of device-wide GPU metrics. */
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import os from 'node:os';

function read(path){try{return readFileSync(path,'utf8').trim();}catch{return null;}}
function number(value){if(value===null||value===''||!/^\d+(?:\.\d+)?$/.test(value))return null;const n=Number(value);return Number.isFinite(n)?n:null;}
export function readLinuxGpu(root='/sys/class/drm'){
 if(os.platform()!=='linux')return [];
 let cards=[];try{cards=readdirSync(root).filter(n=>/^card\d+$/.test(n)).sort();}catch{return [];}
 return cards.map(card=>{
  const base=root+'/'+card+'/device',vendor=read(base+'/vendor'),device=read(base+'/device');
  const gpuBusyPercent=number(read(base+'/gpu_busy_percent')),vramUsedBytes=number(read(base+'/mem_info_vram_used')),vramTotalBytes=number(read(base+'/mem_info_vram_total'));
  return {source:'Linux DRM sysfs',card,vendor,device,gpuBusyPercent:gpuBusyPercent!==null&&gpuBusyPercent<=100?gpuBusyPercent:null,vramUsedBytes,vramTotalBytes,scope:'device-wide; not application attribution'};
 }).filter(d=>d.vendor!==null||d.device!==null||d.gpuBusyPercent!==null||d.vramUsedBytes!==null);
}
export function readNvidiaGpu(){
 try{
  const result=execFileSync('nvidia-smi',['--query-gpu=index,name,driver_version,utilization.gpu,memory.used,memory.total','--format=csv,noheader,nounits'],{encoding:'utf8',timeout:3000,maxBuffer:65536,windowsHide:true});
  return result.trim().split(/\r?\n/).filter(Boolean).map(line=>{
   const fields=line.split(',').map(x=>x.trim());if(fields.length!==6)return null;
   const [index,name,driver,busy,used,total]=fields,percent=number(busy),u=number(used),t=number(total);
   return {source:'nvidia-smi',index:number(index),name,driver,gpuBusyPercent:percent!==null&&percent<=100?percent:null,vramUsedBytes:u===null?null:u*1048576,vramTotalBytes:t===null?null:t*1048576,scope:'device-wide; not application attribution'};
  }).filter(Boolean);
 }catch{return [];}
}
export function sampleGpu({includeNvidia=false}={}){
 const drm=readLinuxGpu(),nvidia=includeNvidia?readNvidiaGpu():[],devices=[...drm,...nvidia];
 return {status:devices.some(d=>d.gpuBusyPercent!==null||d.vramUsedBytes!==null)?'MEASURED_DEVICE_COUNTERS':'NOT MEASURABLE',devices,scope:'Device-wide counters; sources may describe the same GPU. No inference of application-specific GPU usage or graphics memory.'};
}
export function sampleLinuxProcess(pid){
 if(os.platform()!=='linux'||!Number.isSafeInteger(pid)||pid<=0)return null;
 const status=read('/proc/'+pid+'/status'),stat=read('/proc/'+pid+'/stat');if(status===null||stat===null)return null;
 const value=name=>{const match=status.match(new RegExp('^'+name+':\\s+(\\d+) kB','m'));return match?Number(match[1])*1024:null;};
 const closing=stat.lastIndexOf(')'),fields=closing>=0?stat.slice(closing+2).split(/\s+/):[],user=number(fields[11]??null),system=number(fields[12]??null);
 return {pid,rssBytes:value('VmRSS'),peakRssBytes:value('VmHWM'),virtualBytes:value('VmSize'),userCpuTicks:user,systemCpuTicks:system,source:'Linux /proc; raw CPU ticks; no assumed frequency'};
}
