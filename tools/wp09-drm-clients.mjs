// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Optional Linux DRM client observations; read-only, scoped to benchmark-owned process IDs.
 * https://docs.kernel.org/gpu/drm-usage-stats.html
 * Shared DRM handles are deduplicated; shared memory objects may still overlap between clients.
 * Never sum resident regions across clients as unique application VRAM. */
import {readFileSync,readdirSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import os from 'node:os';
const safeId=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:-]{1,80}$/.test(value);
const uint=value=>{if(typeof value!=='string'||!/^\d+$/.test(value))return null;const n=Number(value);return Number.isSafeInteger(n)?n:null;};
const amount=(value,units)=>{const m=value.match(/^(\d+)(?:\s+(\S+))?$/);if(!m)return null;const n=uint(m[1]),scale=Object.hasOwn(units,m[2]??'')?units[m[2]??'']:null;if(n===null||scale===null||!Number.isSafeInteger(n*scale))return null;return n*scale;};
export function parseDrmClient(text){
 if(typeof text!=='string'||text.length>65536)return null;
 const fields=new Map();for(const line of text.split(/\r?\n/)){const split=line.indexOf(':');if(split<0)continue;const key=line.slice(0,split).trim();if(!key.startsWith('drm-'))continue;if(fields.has(key))return null;fields.set(key,line.slice(split+1).trim());}
 const driver=fields.get('drm-driver'),id=fields.get('drm-client-id'),device=fields.get('drm-pdev')??null;
 if(!safeId(driver)||uint(id)===null||device!==null&&!safeId(device))return null;
 const engines=[],memory=[];
 for(const [key,value] of fields){
  let match=key.match(/^drm-engine-(?!capacity-)([a-zA-Z0-9_.-]{1,40})$/);
  if(match){const busyNs=amount(value,{ns:1});if(busyNs!==null)engines.push({name:match[1],busyNs,capacity:uint(fields.get('drm-engine-capacity-'+match[1]))??null});continue;}
  match=key.match(/^drm-(resident|memory|total|shared|active|purgeable)-([a-zA-Z0-9_.-]{1,40})$/);
  if(match){const bytes=amount(value,{'':1,B:1,KiB:1024,MiB:1048576});if(bytes!==null)memory.push({kind:match[1],region:match[2],bytes});}
 }
 if(!engines.length&&!memory.length)return null;
 // Legacy memory is a resident alias; retain the modern value when both are reported.
 const normalized=memory.filter(x=>x.kind!=='memory'||!memory.some(y=>y.kind==='resident'&&y.region===x.region)).map(x=>({...x,kind:x.kind==='memory'?'resident':x.kind}));
 return {driver,device,clientId:id,engines,memory:normalized};
}
export function collectDrmClients(records){
 if(!Array.isArray(records))throw Error('Invalid DRM record source');
 const clients=new Map();for(const item of records){
  if(!Number.isSafeInteger(item?.pid)||item.pid<=0)continue;
  const parsed=parseDrmClient(item.text);if(!parsed)continue;
  const key=JSON.stringify([parsed.driver,parsed.device,parsed.clientId]),existing=clients.get(key);
  if(existing){if(!existing.pids.includes(item.pid))existing.pids.push(item.pid);continue;}
  clients.set(key,{...parsed,pids:[item.pid]});
 }
 return [...clients.values()];
}
export function sampleProcessDrm(pids,{root='/proc',clock=()=>performance.now()}={}){
 if(!Array.isArray(pids)||pids.length>128||pids.some(pid=>!Number.isSafeInteger(pid)||pid<=0))throw Error('Invalid benchmark PID scope');
 const started=clock(),records=[],unavailable=[],truncated=[];
 if(os.platform()!=='linux')return {status:'NOT MEASURABLE',source:'Linux DRM fdinfo',elapsedMs:started,clients:[],unavailable:pids.slice(),truncated:[]};
 for(const pid of new Set(pids)){
  let entries;try{entries=readdirSync(root+'/'+pid+'/fdinfo').filter(n=>/^\d+$/.test(n));}catch{unavailable.push(pid);continue;}
  if(entries.length>2048){truncated.push(pid);entries=entries.slice(0,2048);}
  for(const entry of entries){try{const text=readFileSync(root+'/'+pid+'/fdinfo/'+entry,'utf8');if(text.includes('drm-client-id:'))records.push({pid,text});}catch{/* descriptor closed or access denied */}}
 }
 const clients=collectDrmClients(records);
 return {status:clients.length?'MEASURED_DRM_CLIENT_COUNTERS':'NOT MEASURABLE',source:'Linux DRM fdinfo',elapsedMs:started,scanDurationMs:Math.max(0,clock()-started),clients,unavailable,truncated,scope:'Selected benchmark PIDs only; shared handles deduplicated; shared memory objects can overlap. Not unique app VRAM or whole-device GPU utilization.'};
}
export function drmEngineDeltas(previous,current){
 const intervalMs=current?.elapsedMs-previous?.elapsedMs;
 if(!Number.isFinite(intervalMs)||intervalMs<=0)return [];
 const identity=c=>JSON.stringify([c.driver,c.device,c.clientId]),prior=new Map((previous.clients??[]).map(c=>[identity(c),c]));
 const out=[];
 for(const client of current.clients??[]){
  const before=prior.get(identity(client));if(!before||!client.pids.some(pid=>before.pids.includes(pid)))continue;
  for(const engine of client.engines){const old=before.engines.find(e=>e.name===engine.name);if(!old||engine.busyNs<old.busyNs)continue;const busyDeltaNs=engine.busyNs-old.busyNs;out.push({driver:client.driver,device:client.device,clientId:client.clientId,pids:client.pids.slice(),engine:engine.name,busyDeltaNs,intervalMs,capacity:engine.capacity,normalizedEnginePercent:engine.capacity>0&&engine.capacity===old.capacity?busyDeltaNs/(intervalMs*1e6*engine.capacity)*100:null});}
 }
 return out;
}
