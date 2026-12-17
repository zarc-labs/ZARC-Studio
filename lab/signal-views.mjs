// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Signal view contracts for STU-SIG-004: one shared, domain-local plot
   window, bounded catalog search and deterministic event marker ordering
   over retained measurement recordings. Exact retained observations only —
   no interpolation, no inferred clock synchronization. Browser rendering of
   live plots remains outside this data contract. */
import {importMeasurementJSON,exportMeasurementJSON,signalKey} from './measurement.mjs';

function createSignalViews(){
 const cp=x=>JSON.parse(JSON.stringify(x));
 const fail=m=>{throw new Error(m)};
 const counter=x=>Number.isSafeInteger(x)&&x>=0;
 const txt=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
 const domain=x=>txt(x,96)&&/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(x);
 const admit=record=>importMeasurementJSON(exportMeasurementJSON(record));
 const index=r=>new Map(r.catalog.map(d=>[signalKey(d),d]));
 const EVENT_KINDS=['communication','task','service','runtime'];
 const QUALITIES=['valid','invalid','stale','missing','unavailable','disconnected','unknown','unverified'];
 const matches=(d,query)=>{const needle=query.toLowerCase();return [d.namespace,d.localId,d.sourceId,d.unit,d.clockDomain].some(v=>v.toLowerCase().includes(needle))};

 function searchSignals(record,query,{limit=32}={}){
  const r=admit(record);
  if(!txt(query,96)||!counter(limit)||limit<1||limit>256)fail('Invalid signal search');
  const all=r.catalog.filter(d=>matches(d,query)).map(d=>({key:signalKey(d),definition:d,retainedSamples:r.events.filter(e=>e.type==='signal'&&e.payload.signalKey===signalKey(d)).length}));
  return cp({schema:'zarc-studio.signal-search/1',query,interpretation:'Case-insensitive substring search over retained catalog definitions; not a runtime query or provenance claim',total:all.length,matches:all.slice(0,limit),truncated:all.length>limit});
 }

 function markersFrom(r,clockDomain,kind,limit){
  if(!domain(clockDomain))fail('Invalid marker clock domain');
  if(kind!==null&&!EVENT_KINDS.includes(kind))fail('Invalid marker kind');
  if(!counter(limit)||limit<1||limit>10000)fail('Invalid marker limit');
  const markers=r.events
   .filter(e=>e.type!=='signal'&&e.timestamp.clockDomain===clockDomain&&(kind===null||e.payload.kind===kind))
   .map(e=>({sequence:e.sequence,timestamp:cp(e.timestamp),type:e.type,kind:e.payload.kind,label:e.payload.label}))
   .sort((a,b)=>a.timestamp.timeMs-b.timestamp.timeMs||a.sequence-b.sequence);
  return cp({schema:'zarc-studio.event-markers/1',clockDomain,interpretation:'Deterministic retained marker order by time then sequence within one declared clock domain; signal samples are tracks, not markers; no cross-domain inference',total:markers.length,markers:markers.slice(0,limit)});
 }
 function eventMarkers(record,clockDomain,{kind=null,limit=1000}={}){
  return markersFrom(admit(record),clockDomain,kind,limit);
 }

 function createSignalView(record,{clockDomain,fromMs=0,toMs=MAX_WINDOW_MS,quality=null,keys=null,query=null}={}){
  const r=admit(record),defs=index(r);
  if(!domain(clockDomain))fail('Invalid view clock domain');
  if(!counter(fromMs)||!counter(toMs)||toMs<fromMs||toMs-fromMs>MAX_WINDOW_MS)fail('Invalid shared view window');
  if(quality!==null&&!QUALITIES.includes(quality))fail('Invalid view quality filter');
  let candidates=r.catalog.filter(d=>d.clockDomain===clockDomain);
  if(query!==null){if(!txt(query,96))fail('Invalid view search query');candidates=candidates.filter(d=>matches(d,query));}
  if(keys!==null){
   if(!Array.isArray(keys)||keys.length===0||keys.length>256||new Set(keys).size!==keys.length||keys.some(k=>!defs.has(k)||defs.get(k).clockDomain!==clockDomain))fail('Unknown, duplicate or cross-domain view signal');
   candidates=candidates.filter(d=>keys.includes(signalKey(d)));
  }
  const tracks=candidates.map(d=>{
   const key=signalKey(d),samples=r.events.filter(e=>e.type==='signal'&&e.payload.signalKey===key);
   const points=samples.filter(e=>e.timestamp.timeMs>=fromMs&&e.timestamp.timeMs<=toMs&&(quality===null||e.payload.quality===quality))
    .map(e=>({sequence:e.sequence,timestamp:cp(e.timestamp),quality:e.payload.quality,value:e.payload.value}))
    .sort((a,b)=>a.timestamp.timeMs-b.timestamp.timeMs||a.sequence-b.sequence);
   return {key,definition:d,points,retainedSamples:samples.length,windowSamples:points.length};
  });
  const markers=markersFrom(r,clockDomain,null,10000).markers.filter(m=>m.timestamp.timeMs>=fromMs&&m.timestamp.timeMs<=toMs);
  return cp({schema:'zarc-studio.synchronized-signal-view/1',identity:r.identity,provenance:r.provenance,window:{clockDomain,fromMs,toMs},interpretation:'One shared domain-local window over exact retained observations; every track is synchronized by declaration, never by inferred clock mapping',tracks,markers,retainedEvents:r.events.length,dropped:r.dropped,droppedSignals:r.droppedSignals});
 }
 return {searchSignals,eventMarkers,createSignalView};
}
// Retained-window budget: recordings are bounded at MAX_EVENTS samples, so a
// 24 h domain-local span always covers the full retained history.
const MAX_WINDOW_MS=86400000;
export const {searchSignals,eventMarkers,createSignalView}=createSignalViews();