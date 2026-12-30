// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Standalone synthetic demonstration; no device access or platform integrations.
const sources = [
  {id:'aaos', platform:'Android Automotive', runtime:'not ZARC', formats:['logcat'], coverage:'synthetic'},
  {id:'hpc', platform:'Linux', runtime:'not ZARC', formats:['journald','syslog'], coverage:'synthetic'},
  {id:'front', platform:'Zephyr', runtime:'ZARC', formats:['zephyr','zarc'], coverage:'synthetic'},
  {id:'rear', platform:'Zephyr', runtime:'not ZARC', formats:['zephyr'], coverage:'synthetic'},
  {id:'legacy', platform:'Unknown', runtime:'unknown', formats:[], coverage:'unavailable'}
];
const DATA = [
  ['boot','aaos','logcat','INFO','Vehicle service initialized'],
  ['boot','hpc','journald','INFO','Domain application initialized'],
  ['boot','front','zarc','INFO','Reference runtime initialized'],
  ['boot','rear','zephyr','INFO','Reference peripheral initialized'],
  ['drive','hpc','syslog','INFO','Synthetic speed observation: 30 km/h'],
  ['drive','front','zarc','INFO','Synthetic lighting state: on'],
  ['park','rear','zephyr','INFO','Synthetic sleep transition'],
  ['wake','rear','zephyr','INFO','Synthetic wake transition'],
  ['fault','front','zephyr','WARN','Synthetic temperature observation unavailable'],
  ['recover','front','zarc','INFO','Synthetic temperature observation restored']
];
export const scenarios = Object.freeze([...new Set(DATA.map(x=>x[0]))]);
const clone=x=>JSON.parse(JSON.stringify(x));
export function catalog(){return clone(sources);}
function require_(ok,message){if(!ok)throw new TypeError(message);}
export function createDemo(capacity=100){
 require_(Number.isSafeInteger(capacity)&&capacity>=1&&capacity<=1000,'Invalid capacity');
 let events=[], next=0, dropped=0;
 const sourceSeq=new Map();
 return Object.freeze({
  run(phase){
   require_(scenarios.includes(phase),'Unknown synthetic scenario');
   for(const [_,sourceId,format,severity,message] of DATA.filter(x=>x[0]===phase)){
    const source=sources.find(x=>x.id===sourceId);
    require_(source.formats.includes(format),'Format not in synthetic catalog');
    const sourceSequence=sourceSeq.get(sourceId)??0;
    require_(Number.isSafeInteger(next+1),'Sequence exhausted');
    sourceSeq.set(sourceId,sourceSequence+1);
    const record={sequence:next++,sourceSequence,sourceId,format,severity,message,phase,origin:'synthetic',clockDomain:'demo.logical',logicalTick:next-1};
    if(events.length===capacity){events.shift();dropped++;}
    events.push(record);
   }
   return this.snapshot();
  },
  snapshot(){return clone({schema:'zarc-studio.synthetic-observations/1',sourceCatalog:sources,capacity,dropped,events});}
 });
}
export function filterRecords(recording,{sourceId='all',severity='all',query=''}={}){
 require_(typeof query==='string','Invalid search');
 return clone(recording.events.filter(e=>(sourceId==='all'||e.sourceId===sourceId)&&(severity==='all'||e.severity===severity)&&e.message.toLowerCase().includes(query.toLowerCase())));
}
export function replay(recording,position){
 require_(Number.isSafeInteger(position)&&position>=0&&position<=recording.events.length,'Invalid replay position');
 return clone({origin:'synthetic-recording',dropped:recording.dropped,events:recording.events.slice(0,position)});
}

// Import only this lab's exact authored fixtures; this is not a generic log importer.
export const MAX_RECORDING_BYTES=1_000_000;
const own=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const nonnegative=x=>Number.isSafeInteger(x)&&x>=0;
export function importDemoRecording(text){
 require_(typeof text==='string'&&new TextEncoder().encode(text).length<=MAX_RECORDING_BYTES,'Recording size exceeds lab limit');
 const r=JSON.parse(text);
 require_(own(r,['schema','sourceCatalog','capacity','dropped','events'])&&r.schema==='zarc-studio.synthetic-observations/1','Unknown synthetic recording');
 require_(JSON.stringify(r.sourceCatalog)===JSON.stringify(sources),'Unexpected synthetic source catalog');
 require_(Number.isSafeInteger(r.capacity)&&r.capacity>=1&&r.capacity<=1000&&nonnegative(r.dropped)&&Array.isArray(r.events)&&r.events.length<=r.capacity&&(!r.dropped||r.events.length===r.capacity),'Invalid retention metadata');
 require_(Number.isSafeInteger(r.dropped+r.events.length),'Invalid sequence range');
 const seen=new Map();
 for(const [i,e] of r.events.entries()){
  require_(own(e,['sequence','sourceSequence','sourceId','format','severity','message','phase','origin','clockDomain','logicalTick']),'Unexpected observation fields');
  require_(e.origin==='synthetic'&&e.clockDomain==='demo.logical'&&e.sequence===r.dropped+i&&e.logicalTick===e.sequence&&nonnegative(e.sourceSequence)&&e.sourceSequence<=e.sequence,'Invalid synthetic observation identity');
  require_(DATA.some(row=>row[0]===e.phase&&row[1]===e.sourceId&&row[2]===e.format&&row[3]===e.severity&&row[4]===e.message),'Not an authored scenario observation');
  require_(seen.has(e.sourceId)?e.sourceSequence===seen.get(e.sourceId)+1:(r.dropped?e.sourceSequence<=r.dropped:e.sourceSequence===0),'Invalid source sequence');
  seen.set(e.sourceId,e.sourceSequence);
 }
 return clone(r);
}
export function exportDemoRecording(recording){
 const text=JSON.stringify(recording);
 importDemoRecording(text);
 return text;
}
