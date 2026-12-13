// Read-only projection of an admitted P01 measurement, not an authentication mechanism.
import {exportMeasurementJSON,signalKey} from './measurement.mjs';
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
