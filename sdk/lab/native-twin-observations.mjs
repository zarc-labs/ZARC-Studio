// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Read-only projection of an admitted P01 measurement, not an authentication mechanism.
import {exportMeasurementJSON,signalKey} from './measurement.mjs';

// Bounded, dependency-free clone. JSON round-tripping is unacceptable here: a
// twin redraws this projection on every displayed frame.
const clone=x=>{
 if(Array.isArray(x))return x.map(clone);
 if(x!==null&&typeof x==='object')return Object.fromEntries(Object.entries(x).map(([k,v])=>[k,clone(v)]));
 return x;
};
// One retained recording projected onto a single clock domain for display.
// Every value comes from an admitted observation event; nothing is interpolated,
// carried forward from another timestamp, or synthesized from wall-clock time.
export function twinSignalFeed(record,{clockDomain=null}={}){
 const r=JSON.parse(exportMeasurementJSON(record));
 if(typeof clockDomain!=='string'||!clockDomain)throw Error('Explicit observation clock domain required');
 const events=r.events.filter(e=>e.type==='signal'&&e.timestamp.clockDomain===clockDomain);
 if(!events.length)throw Error('No admitted signal observations in the requested clock domain');
 const definitions=new Map(r.catalog.filter(d=>d.clockDomain===clockDomain).map(d=>[signalKey(d),d]));
 const observed=new Map();
 for(const e of events){
  const definition=definitions.get(e.payload.signalKey);
  if(!definition)continue;
  let series=observed.get(e.payload.signalKey);
  if(!series){series={key:e.payload.signalKey,sourceId:definition.sourceId,localId:definition.localId,unit:definition.unit,type:definition.type,min:definition.min,max:definition.max,staleAfterMs:definition.staleAfterMs,observations:[]};observed.set(e.payload.signalKey,series);}
  series.observations.push({sequence:e.sequence,timeMs:e.timestamp.timeMs,quality:e.payload.quality,value:e.payload.quality==='valid'?e.payload.value:null});
 }
 // Oldest-first order makes every later projection deterministic and monotone.
 for(const series of observed.values())series.observations.sort((a,b)=>a.sequence-b.sequence);
 const sources=[...new Set([...observed.values()].map(s=>s.sourceId))].sort();
 const times=[...new Set(events.map(e=>e.timestamp.timeMs))].sort((a,b)=>a-b);
 const at=timeMs=>{
  if(!Number.isSafeInteger(timeMs)||timeMs<0)throw Error('Invalid observation time');
  // When the requested timestamp has no retained observation, the most recent
  // earlier sample is returned carrying its own timeMs and sequence, so a
  // consumer can always tell that it is not a reading for the requested time.
  // Before the first retained observation there is nothing to return but null.
  return [...observed.values()].map(series=>{
   let latest=null;
   for(const observation of series.observations){
    if(observation.timeMs>timeMs)break;
    if(latest===null||observation.timeMs>=latest.timeMs)latest=observation;
   }
   const stale=latest!==null&&series.staleAfterMs!==null&&timeMs-latest.timeMs>series.staleAfterMs;
   const display=latest!==null&&latest.quality==='valid'&&!stale?latest.quality:'unavailable';
   return {key:series.key,sourceId:series.sourceId,localId:series.localId,unit:series.unit,type:series.type,min:series.min,max:series.max,timeMs:latest?.timeMs??null,sequence:latest?.sequence??null,quality:display,retained:latest!==null,value:display==='valid'?latest.value:null};
  });
 };
 return Object.freeze({
  classification:'Read-only projection of an admitted measurement recording; display values only, never physical telemetry',
  clockDomain,
  identity:()=>clone(r.identity),
  provenance:()=>clone(r.provenance),
  sources:()=>sources.slice(),
  signals:()=>clone([...observed.values()]),
  times:()=>times.slice(),
  at,
 });
}
export function nativeRoleObservation(record,timeMs){
 const r=JSON.parse(exportMeasurementJSON(record));
 if(r.identity.providerId!=='p01-native'||r.identity.mode!=='emulated'||!Number.isSafeInteger(timeMs)||timeMs<0)throw Error('Unsupported native hierarchy observation');
 const clockDomain='p01.application-grant',roles=['front','rear','body','power','hpc'];
 const signals=new Map(r.events.filter(e=>e.type==='signal'&&e.timestamp.clockDomain===clockDomain&&e.timestamp.timeMs===timeMs).map(e=>[e.payload.signalKey,e.payload]));
 return {classification:'host-admitted native emulation; not physical telemetry or independent authentication',identity:r.identity,provenance:r.provenance,timeMs,clockDomain,roles:roles.map(role=>({id:role,signals:r.catalog.filter(d=>d.sourceId==='p01.'+role+'.application-grant'&&d.clockDomain===clockDomain).map(d=>{const sample=signals.get(signalKey(d));return {id:d.localId,unit:d.unit,quality:sample?.quality??'unavailable',value:sample?.quality==='valid'?sample.value:null};})}))};
}

// Generic admitted measurement inventory. The caller must supply a record from
// the existing trusted runtime flow; a valid portable file alone is not authority.
const supportedModes={'p01-native':'emulated','native-core-scenario':'native-host','renode-native':'emulated','renode-capture':'recorded'};
export function nativeMeasurementHierarchy(record){
 const r=JSON.parse(exportMeasurementJSON(record));
 if(!Object.hasOwn(supportedModes,r.identity.providerId)||supportedModes[r.identity.providerId]!==r.identity.mode)throw Error('Unsupported runtime measurement provider');
 const clocks=new Map(),catalog=new Map(r.catalog.map(d=>[signalKey(d),d]));
 const clock=(id)=>{if(!clocks.has(id))clocks.set(id,{id,times:new Set(),sources:new Map(),events:new Map()});return clocks.get(id);};
 const source=(c,id)=>{if(!c.sources.has(id))c.sources.set(id,{id,signals:[],eventCount:0});return c.sources.get(id);};
 for(const d of r.catalog){const c=clock(d.clockDomain);source(c,d.sourceId).signals.push({...d,key:signalKey(d)});}
 for(const e of r.events){const c=clock(e.timestamp.clockDomain);c.times.add(e.timestamp.timeMs);if(!c.events.has(e.timestamp.timeMs))c.events.set(e.timestamp.timeMs,[]);c.events.get(e.timestamp.timeMs).push(e);
  if(e.type==='diagnostic')source(c,e.payload.sourceId).eventCount++;}
 const clone=x=>JSON.parse(JSON.stringify(x));
 const inventory=()=>clone([...clocks.values()].map(c=>({id:c.id,times:[...c.times].sort((a,b)=>a-b),sources:[...c.sources.values()]})));
 function at(clockId,timeMs,sourceId){
  const c=clocks.get(clockId),s=c?.sources.get(sourceId);
  if(!s||!Number.isSafeInteger(timeMs)||timeMs<0)throw Error('Unknown source/clock or invalid time');
  const observed=new Map(),events=[];
  for(const e of c.events.get(timeMs)??[]){
   if(e.type==='signal'&&catalog.get(e.payload.signalKey)?.sourceId===sourceId){
    const key=e.payload.signalKey;if(!observed.has(key))observed.set(key,[]);
    observed.get(key).push({sequence:e.sequence,quality:e.payload.quality,value:e.payload.quality==='valid'?e.payload.value:null});
   }else if(e.type==='diagnostic'&&e.payload.sourceId===sourceId)events.push({sequence:e.sequence,...e.payload});
  }
  return clone({clockId,timeMs,sourceId,signals:s.signals.map(d=>({key:d.key,id:d.localId,unit:d.unit,type:d.type,observations:observed.get(d.key)??[],quality:observed.has(d.key)?'retained':'unavailable'})),events});
 }
 return Object.freeze({identity:()=>clone(r.identity),provenance:()=>clone(r.provenance),inventory,at});
}
