// SPDX-License-Identifier: Apache-2.0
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
