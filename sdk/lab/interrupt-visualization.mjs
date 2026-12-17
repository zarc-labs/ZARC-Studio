/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* DBG-021 Interrupt visualization: a bounded virtual interrupt/exception
   surface modelling declared interrupt sources, per-entry latency against a
   caller-declared assertion clock and explicit nesting depth. This is a
   distinct observation class from the diagnostic fault-injection kinds
   (diagnostics/injection.mjs): interrupts are normal scheduled kernel entry
   points here, not injected faults. Virtual only: no NVIC, no hardware
   latency measurement, no physical timing claim. */

export const INTERRUPT_LIMITS=Object.freeze({maxSources:32,maxNestingDepth:8,maxEvents:4096,maxEntriesPerLane:256,maxMeanSamples:1024});
export const INTERRUPT_KINDS=Object.freeze(['timer','external','software','exception']);
export const INTERRUPT_CONTEXTS=Object.freeze(['thread','isr']);
export const INTERRUPT_CLASSES=Object.freeze(['virtual-interrupt-observation','distinct-from-fault-injection']);

const fail=message=>{throw new Error('Interrupt visualization: '+message);};
const check=(ok,message)=>{if(!ok)fail(message);};
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>plain(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const ident=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(value);
const uint=value=>Number.isSafeInteger(value)&&value>=0&&value<=0xffffffff;
const sourceKeys=Object.freeze(['id','kind','priority']);

export function createVirtualInterruptSurface({sources=[]}={}){
 check(Array.isArray(sources)&&sources.length>=1&&sources.length<=INTERRUPT_LIMITS.maxSources,'Invalid interrupt source population (1 to '+INTERRUPT_LIMITS.maxSources+')');
 const byId=new Map();
 for(const source of sources){
  check(exact(source,sourceKeys),'Invalid interrupt source; expected closed id/kind/priority fields');
  check(ident(source.id),'Invalid interrupt source id');
  check(INTERRUPT_KINDS.includes(source.kind),'Invalid interrupt source kind');
  check(Number.isSafeInteger(source.priority)&&source.priority>=0&&source.priority<=15,'Invalid interrupt priority');
  check(!byId.has(source.id),'Duplicate interrupt source id '+source.id);
  byId.set(source.id,Object.freeze({id:source.id,kind:source.kind,priority:source.priority}));
 }
 const events=[],active=[];
 let sequence=0,lastTimeMs=-1,maxNestingDepth=0;
 function record(input){
  check(plain(input),'Invalid interrupt event');
  const kind=input.kind;
  check(kind==='enter'||kind==='exit','Invalid interrupt event kind');
  const allowed=kind==='enter'?['kind','sourceId','timeMs','assertionMs','context']:['kind','sourceId','timeMs'];
  for(const key of Object.keys(input))check(allowed.includes(key),'Undeclared interrupt event field '+key);
  for(const key of allowed.slice(0,3))check(Object.hasOwn(input,key),'Missing interrupt event field '+key);
  const event={kind,sourceId:input.sourceId,timeMs:input.timeMs,
   assertionMs:kind==='enter'?input.assertionMs??null:null,
   context:kind==='enter'?input.context:null};
  const source=byId.get(event.sourceId);
  check(source,'Unknown interrupt source '+String(event.sourceId));
  check(uint(event.timeMs)&&event.timeMs>=lastTimeMs,'Interrupt clock must advance and stay within uint32');
  if(event.kind==='enter'){
   check(events.length<INTERRUPT_LIMITS.maxEvents,'Interrupt event budget exhausted');
   check(INTERRUPT_CONTEXTS.includes(event.context),'Invalid interrupt context');
   check(event.assertionMs===null||uint(event.assertionMs),'Invalid assertion clock');
   const latencyMs=event.assertionMs===null?null:event.timeMs-event.assertionMs;
   check(latencyMs===null||latencyMs>=0,'Interrupt handler entry precedes the declared assertion');
   check(active.length<INTERRUPT_LIMITS.maxNestingDepth,'Interrupt nesting depth exceeds the admitted bound');
   const nestingDepth=active.length+1;
   maxNestingDepth=Math.max(maxNestingDepth,nestingDepth);
   lastTimeMs=event.timeMs;
   active.push(event.sourceId);
   events.push(Object.freeze({sequence:sequence++,kind:'enter',sourceId:event.sourceId,timeMs:event.timeMs,assertionMs:event.assertionMs,latencyMs,context:event.context,nestingDepth}));
  }else{
   check(active.length>0,'Interrupt exit without a matching entry');
   check(active.at(-1)===event.sourceId,'Interrupt exits must be last-in first-out; innermost active source is '+active.at(-1));
   lastTimeMs=event.timeMs;
   active.pop();
   events.push(Object.freeze({sequence:sequence++,kind:'exit',sourceId:event.sourceId,timeMs:event.timeMs,assertionMs:null,latencyMs:null,context:null,nestingDepth:active.length+1}));
  }
 }
 function perSourceStats(){
  return [...byId.keys()].map(id=>{
   const enters=events.filter(e=>e.kind==='enter'&&e.sourceId===id);
   const exits=events.filter(e=>e.kind==='exit'&&e.sourceId===id);
   const latencies=enters.filter(e=>e.latencyMs!==null).map(e=>e.latencyMs);
   const kept=latencies.length>INTERRUPT_LIMITS.maxMeanSamples?latencies.slice(latencies.length-INTERRUPT_LIMITS.maxMeanSamples):latencies;
   const sum=kept.reduce((total,value)=>total+value,0);
   return Object.freeze({sourceId:id,kind:byId.get(id).kind,priority:byId.get(id).priority,
    enterCount:enters.length,exitCount:exits.length,
    minLatencyMs:kept.length?Math.min(...kept):null,maxLatencyMs:kept.length?Math.max(...kept):null,
    meanLatencyMs:kept.length?sum/kept.length:null,latencySamples:latencies.length,
    meanMethod:kept.length?'unweighted mean of admitted latency samples; most recent '+kept.length+' retained':'no admitted latency samples'});
  });
 }
 function exportSurface(){
  check(active.length===0,'Surface still has '+active.length+' unclosed interrupt entr'+(active.length===1?'y':'ies'));
  return Object.freeze({
   schema:'zarc-studio.interrupt-surface/1',origin:'VIRTUAL',informationClass:'SIMULATED',
   classes:Object.freeze([...INTERRUPT_CLASSES]),
   sources:[...byId.values()].map(s=>Object.freeze({...s})),
   events:events.map(e=>Object.freeze({...e})),
   stats:Object.freeze({eventCount:events.length,maxNestingDepth,perSource:Object.freeze(perSourceStats())}),
   distinction:'Virtual interrupt observation class; deliberately distinct from the diagnostic fault-injection kinds',
   acceptance:'NOT RUN',
   interpretation:'VIRTUAL_INTERRUPT_SURFACE_NOT_HARDWARE',
   note:'Declared virtual interrupt sources with caller-declared assertion clocks; no NVIC, no hardware latency measurement and no physical timing claim.'
  });
 }
 return Object.freeze({record,export:exportSurface,activeDepth:()=>active.length});
}

export function validateInterruptSurface(record){
 check(exact(record,['schema','origin','informationClass','classes','sources','events','stats','distinction','acceptance','interpretation','note']),'Invalid interrupt surface record');
 check(record.schema==='zarc-studio.interrupt-surface/1'&&record.origin==='VIRTUAL'&&['SIMULATED','RECORDED_SIMULATION'].includes(record.informationClass)&&record.acceptance==='NOT RUN','Only virtual simulated interrupt surfaces are admitted');
 check(Array.isArray(record.sources)&&record.sources.length<=INTERRUPT_LIMITS.maxSources,'Invalid source population');
 const ids=new Set(record.sources.map(s=>{
  check(exact(s,['id','kind','priority'])&&ident(s.id)&&INTERRUPT_KINDS.includes(s.kind),'Invalid interrupt source');
  return s.id;
 }));
 check(ids.size===record.sources.length,'Duplicate interrupt source id');
 check(Array.isArray(record.events)&&record.events.length<=INTERRUPT_LIMITS.maxEvents,'Invalid event population');
 const depth=new Map();
 for(const [index,e] of record.events.entries()){
  check(exact(e,['sequence','kind','sourceId','timeMs','assertionMs','latencyMs','context','nestingDepth']),'Invalid interrupt event');
  check(e.sequence===index&&ids.has(e.sourceId)&&uint(e.timeMs),'Invalid interrupt event identity or clock');
  check(e.kind==='enter'||e.kind==='exit','Invalid interrupt event kind');
  check(Number.isSafeInteger(e.nestingDepth)&&e.nestingDepth>=1&&e.nestingDepth<=INTERRUPT_LIMITS.maxNestingDepth,'Invalid nesting depth');
  if(e.kind==='enter'){
   check(INTERRUPT_CONTEXTS.includes(e.context),'Invalid interrupt context');
   check(e.assertionMs===null||uint(e.assertionMs),'Invalid assertion clock');
   check(e.latencyMs===null||(uint(e.latencyMs)&&e.assertionMs!==null&&e.latencyMs===e.timeMs-e.assertionMs),'Invalid latency');
   depth.set(e.sourceId,(depth.get(e.sourceId)??0)+1);
  }else{
   check(e.assertionMs===null&&e.latencyMs===null&&e.context===null,'Invalid exit payload');
   check((depth.get(e.sourceId)??0)>0,'Interrupt exit without a matching entry');
   depth.set(e.sourceId,depth.get(e.sourceId)-1);
  }
 }
 check([...depth.values()].every(count=>count===0),'Interrupt surface ends with unclosed entries');
 return JSON.parse(JSON.stringify(record));
}

/* Bounded view projection over an admitted interrupt surface: one lane per
   declared source with explicit latency and nesting markers. Entries beyond
   the per-lane bound are dropped from the oldest end with a visible truncated
   flag; nothing is interpolated and no lane is drawn without entries. */
export function interruptView(surface,{windowMs=null,maxEntries=INTERRUPT_LIMITS.maxEntriesPerLane}={}){
 const admitted=validateInterruptSurface(surface);
 check(Number.isSafeInteger(maxEntries)&&maxEntries>=1&&maxEntries<=INTERRUPT_LIMITS.maxEntriesPerLane,'Invalid per-lane entry bound');
 check(windowMs===null||uint(windowMs),'Invalid window bound');
 const last=admitted.events.at(-1)?.timeMs??0;
 const start=windowMs===null?0:Math.max(0,last-windowMs);
 const lanes=admitted.sources.map(source=>{
  const entries=admitted.events.filter(e=>e.sourceId===source.id&&e.timeMs>=start&&e.timeMs<=last);
  const drawn=entries.length>maxEntries?entries.slice(entries.length-maxEntries):entries;
  const enters=entries.filter(e=>e.kind==='enter');
  const nestingByDepth=Object.fromEntries(Array.from({length:INTERRUPT_LIMITS.maxNestingDepth},(_,i)=>[i+1,enters.filter(e=>e.nestingDepth===i+1).length]));
  const stats=admitted.stats.perSource.find(s=>s.sourceId===source.id);
  return {sourceId:source.id,kind:source.kind,priority:source.priority,entries:drawn.map(e=>({timeMs:e.timeMs,kind:e.kind,latencyMs:e.latencyMs,nestingDepth:e.nestingDepth})),
   entryCount:entries.length,drawnCount:drawn.length,truncated:entries.length>drawn.length,
   enterCount:enters.length,exitCount:entries.length-enters.length,nestingByDepth,
   latency:{minMs:stats.minLatencyMs,maxMs:stats.maxLatencyMs,meanMs:stats.meanLatencyMs,samples:stats.latencySamples}};
 });
 return Object.freeze({
  schema:'zarc-studio.interrupt-view/1',origin:'VIRTUAL',view:'interrupt',windowMs,
  timeBase:{startMs:start,endMs:last},lanes,
  maxNestingDepth:admitted.stats.maxNestingDepth,
  classes:Object.freeze([...INTERRUPT_CLASSES]),
  acceptance:'NOT RUN',
  interpretation:'VIRTUAL_INTERRUPT_VIEW',
  note:'Lane projection of an admitted virtual interrupt surface; latency and nesting are declared observations, not measured hardware behaviour.'
 });
}