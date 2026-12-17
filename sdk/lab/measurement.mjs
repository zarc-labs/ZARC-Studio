/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {createExecutionIdentity,createExecutionEvent,createExecutionCursor} from '../core/contracts.mjs';
import {importVendorCapture} from './vendor.mjs';
import {REFERENCE_DESCRIPTOR,REFERENCE_METADATA} from './simulation-reference.mjs';
import {validateMapParameter} from './calibration-maps.mjs';

// Read-only measurement payloads over the shared execution event envelope.
// Source declarations are not authentication or physical qualification.
export const QUALITY=Object.freeze(['valid','invalid','stale','missing','unavailable','disconnected','unknown','unverified']);
export const MAX_EVENTS=10000;
const MAX_SIGNALS=256, MAX_FILE=16000000;
const copy=x=>JSON.parse(JSON.stringify(x));
const check=(ok,msg)=>{if(!ok)throw new TypeError(msg);};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const fields=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const txt=(x,max=256)=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const counter=x=>Number.isSafeInteger(x)&&x>=0;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const sameIdentity=(a,b)=>Object.keys(a).every(k=>a[k]===b[k]);
const types=['number','integer','boolean','string'];
const domain=x=>txt(x,96)&&/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(x);
const kinds=['communication','task','service','runtime'];
function definition(x){
 check(fields(x,['namespace','schemaVersion','localId','sourceId','clockDomain','type','unit','min','max','staleAfterMs']), 'Invalid signal definition');
 check(txt(x.namespace,96)&&/^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(x.namespace)&&counter(x.schemaVersion)&&x.schemaVersion>0&&txt(x.localId,96)&&txt(x.sourceId,96)&&domain(x.clockDomain)&&types.includes(x.type)&&txt(x.unit,100),'Invalid signal identity/type/unit');
 const numeric=['number','integer'].includes(x.type);
 check((x.min===null||numeric&&finite(x.min))&&(x.max===null||numeric&&finite(x.max))&&(x.min===null||x.max===null||x.min<=x.max),'Invalid declared range');
 check(x.staleAfterMs===null||counter(x.staleAfterMs),'Invalid freshness threshold');
 return copy(x);
}
export function signalKey(x){return JSON.stringify([x.namespace,x.schemaVersion,x.localId,x.sourceId,x.clockDomain]);}
export function createSignalCatalog(defs){
 check(Array.isArray(defs)&&defs.length<=MAX_SIGNALS,'Invalid catalog size');
 const result=Array.from(defs,definition);
 check(new Set(result.map(signalKey)).size===result.length,'Duplicate signal identity');
 return result;
}
function provenance(x){
 check(fields(x,['providerVersion','sourceRevision','artifactSha256','origin'])&&typeof x.providerVersion==='string'&&/^\d+\.\d+\.\d+$/.test(x.providerVersion)&&txt(x.origin)&&
 (x.sourceRevision===null||typeof x.sourceRevision==='string'&&/^[a-f0-9]{40}$/.test(x.sourceRevision))&&
 (x.artifactSha256===null||typeof x.artifactSha256==='string'&&/^[a-f0-9]{64}$/.test(x.artifactSha256)),'Invalid provider provenance');
 return copy(x);
}
function valueMatches(d,v){
 return (d.type==='number'?finite(v):d.type==='integer'?Number.isSafeInteger(v):d.type==='boolean'?typeof v==='boolean':txt(v))&&
 (d.min===null||v>=d.min)&&(d.max===null||v<=d.max);
}
function admit(event,identity,defs){
 const e=createExecutionEvent(event);
 check(sameIdentity(identity,e.identity),'Execution session mismatch');
 const p=e.payload;
 if(e.type==='signal'){
  check(fields(p,['schema','signalKey','quality','value'])&&p.schema==='zarc-studio.measurement/1'&&QUALITY.includes(p.quality),'Invalid measurement payload');
  const d=defs.get(p.signalKey);
  check(d&&e.timestamp.clockDomain===d.clockDomain,'Unknown signal or clock domain mismatch');
  check(p.quality==='valid'?valueMatches(d,p.value):p.quality==='unverified'?(p.value===null||valueMatches(d,p.value)):p.value===null,'Invalid typed value or quality');
 }else{
  check(fields(p,['schema','kind','sourceId','eventId','quality','sender','receiver','channel','label'])&&p.schema==='zarc-studio.observed-event/1'&&kinds.includes(p.kind)&&txt(p.sourceId,96)&&txt(p.eventId,96)&&QUALITY.includes(p.quality)&&txt(p.label),'Unsupported observed event payload');
  for(const k of ['sender','receiver','channel'])check(p[k]===null||txt(p[k],96),'Invalid communication identity');
  check(p.kind==='communication'?(e.type==='diagnostic'&&p.sender!==null&&p.receiver!==null&&p.channel!==null):((p.kind==='task'||p.kind==='service')?e.type==='lifecycle':true),'Event kind and envelope mismatch');
 }
 return e;
}
function limit(n){check(Number.isInteger(n)&&n>=1&&n<=MAX_EVENTS,'Invalid retention capacity');return n;}
function index(defs){return new Map(defs.map(d=>[signalKey(d),d]));}
function validateRecording(r){
 check(fields(r,['schema','identity','provenance','catalog','capacity','dropped','droppedSignals','events'])&&r.schema==='zarc-studio.measurement-recording/1'&&counter(r.dropped)&&counter(r.droppedSignals)&&r.droppedSignals<=r.dropped&&Array.isArray(r.events)&&r.events.length<=limit(r.capacity),'Invalid recording');
 check(r.events.length===r.capacity||r.dropped===0,'Invalid retained suffix');
 const identity=createExecutionIdentity(r.identity), catalog=createSignalCatalog(r.catalog), defs=index(catalog);
 provenance(r.provenance);
 let next=r.dropped;const clocks=new Map();
 for(const event of r.events){
  const e=admit(event,identity,defs), {clockDomain,timeMs}=e.timestamp;
  check(e.sequence===next&&next<Number.MAX_SAFE_INTEGER,'Invalid recording sequence');
  check(!clocks.has(clockDomain)||timeMs>=clocks.get(clockDomain),'Recording clock moved backwards');
  check(clocks.has(clockDomain)||clocks.size<64,'Too many clock domains');
  clocks.set(clockDomain,timeMs);next++;
 }
 return copy(r);
}
export class MeasurementSession{
 #identity;#provenance;#catalog;#defs;#cursor;#capacity;#events=[];#head=0;#dropped=0;#droppedSignals=0;#latest=new Map();
 constructor({identity,provenance:origin,catalog,capacity=1200}){
  this.#identity=createExecutionIdentity(identity);this.#provenance=provenance(origin);this.#catalog=createSignalCatalog(catalog);
  this.#defs=index(this.#catalog);this.#cursor=createExecutionCursor(this.#identity);this.#capacity=limit(capacity);
 }
 append(event){
  const e=admit(event,this.#identity,this.#defs);
  this.#cursor.accept(e);
  if(this.#events.length===this.#capacity){if(this.#events[this.#head].type==='signal')this.#droppedSignals++;this.#dropped++;this.#events[this.#head]=e;this.#head=(this.#head+1)%this.#capacity;}else this.#events.push(e);
  if(e.type==='signal')this.#latest.set(e.payload.signalKey,e);
 }
 export(){return copy({schema:'zarc-studio.measurement-recording/1',identity:this.#identity,provenance:this.#provenance,catalog:this.#catalog,capacity:this.#capacity,dropped:this.#dropped,droppedSignals:this.#droppedSignals,events:this.#head===0?this.#events:[...this.#events.slice(this.#head),...this.#events.slice(0,this.#head)]});}
 // The caller supplies a clock-domain timestamp, never wall-clock guessing.
 monitor({clockDomain,nowMs,connected=true}){
  check(domain(clockDomain)&&counter(nowMs)&&typeof connected==='boolean','Explicit monitor clock required');
  return this.#catalog.filter(d=>d.clockDomain===clockDomain).map(d=>{
   const e=this.#latest.get(signalKey(d));
   check(!e||nowMs>=e.timestamp.timeMs,'Monitor clock predates observation');
   const quality=!connected?'disconnected':!e?'missing':e.payload.quality==='valid'&&d.staleAfterMs!==null&&nowMs-e.timestamp.timeMs>d.staleAfterMs?'stale':e.payload.quality;
   return copy({definition:d,identity:this.#identity,provenance:this.#provenance,timestamp:e?.timestamp??null,sequence:e?.sequence??null,retained:e!==undefined&&e.sequence>=this.#dropped,quality,value:quality==='valid'?e.payload.value:null,observation:e??null});
  });
 }
}
export function importMeasurementJSON(input){
 check(typeof input==='string'&&input.length<=MAX_FILE,'Invalid or oversized recording JSON');
 return validateRecording(JSON.parse(input));
}
export function exportMeasurementJSON(record){const output=JSON.stringify(validateRecording(record));check(output.length<=MAX_FILE,'Recording exceeds exchange limit');return output;}
// Historical inspection never changes execution identity or creates new events.
// Position is the number of retained events consumed, not a time or sequence.
export function playback(record){
 const r=validateRecording(record);let i=0;
 const byClock=new Map(),bySignal=new Map();
 function add(map,key,event){let events=map.get(key);if(!events){events=[];map.set(key,events);}events.push(event);}
 for(const e of r.events){add(byClock,e.timestamp.clockDomain,e);if(e.type==='signal')add(bySignal,e.payload.signalKey,e);}
 function prefixLength(events){let lo=0,hi=events.length;const boundary=r.dropped+i;while(lo<hi){const mid=lo+Math.floor((hi-lo)/2);if(events[mid].sequence<boundary)lo=mid+1;else hi=mid;}return lo;}
 function lastConsumed(events){return events[prefixLength(events)-1];}
 function clockTime(clockDomain){check(domain(clockDomain),'Explicit replay clock required');return lastConsumed(byClock.get(clockDomain)??[])?.timestamp.timeMs??0;}
 function seek(position){
  check(counter(position)&&position<=r.events.length,'Replay position outside retained recording');
  i=position;return i;
 }
 function inspect({clockDomain,nowMs,eventLimit=null}){
  check(domain(clockDomain)&&counter(nowMs),'Explicit replay clock required');
  check(eventLimit===null||counter(eventLimit)&&eventLimit<=MAX_EVENTS,'Invalid replay event limit');
  const clockEvents=byClock.get(clockDomain)??[],end=prefixLength(clockEvents);
  check(end===0||clockEvents[end-1].timestamp.timeMs<=nowMs,'Replay clock predates consumed observation');
  const events=clockEvents.slice(eventLimit===null?0:Math.max(0,end-eventLimit),end);
  const rows=r.catalog.filter(d=>d.clockDomain===clockDomain).map(d=>{
   const e=lastConsumed(bySignal.get(signalKey(d))??[]);
   const quality=!e?(r.droppedSignals>0?'unknown':'missing'):e.payload.quality==='valid'&&d.staleAfterMs!==null&&nowMs-e.timestamp.timeMs>d.staleAfterMs?'stale':e.payload.quality;
   return {definition:d,identity:r.identity,provenance:r.provenance,timestamp:e?.timestamp??null,sequence:e?.sequence??null,retained:!!e,quality,value:quality==='valid'?e.payload.value:null,observation:e??null};
  });
  return copy({schema:'zarc-studio.measurement-replay-view/1',interpretation:'Historical retained recording; not live execution',identity:r.identity,provenance:r.provenance,clockDomain,nowMs,position:i,length:r.events.length,dropped:r.dropped,droppedSignals:r.droppedSignals,firstRetainedSequence:r.events[0]?.sequence??null,lastConsumedSequence:i?r.events[i-1].sequence:null,rows,events});
 }
 return Object.freeze({next:()=>i<r.events.length?copy(r.events[i++]):null,reset:()=>{seek(0);},seek,inspect,clockTime,get position(){return i;},get length(){return r.events.length;},get dropped(){return r.dropped;},get droppedSignals(){return r.droppedSignals;}});
}
export function groupSignals(record,keys){
 const r=validateRecording(record),defs=index(r.catalog);
 check(Array.isArray(keys)&&keys.length<=MAX_SIGNALS&&new Set(keys).size===keys.length&&keys.every(k=>defs.has(k)),'Unknown or duplicate group signal');
 return keys.map(k=>copy(defs.get(k)));
}
export function signalSeries(record,key){return seriesFromValidatedRecording(validateRecording(record),key);}
// Internal callers that already validated the recording reuse the same snapshot.
function seriesFromValidatedRecording(r,key){
 const d=index(r.catalog).get(key);check(d,'Unknown signal');
 return {definition:d,identity:r.identity,provenance:r.provenance,points:r.events.filter(e=>e.type==='signal'&&e.payload.signalKey===key).map(e=>({sequence:e.sequence,timestamp:e.timestamp,quality:e.payload.quality,value:e.payload.value}))};
}
export function eventTimeline(record,clockDomain,{kind=null}={}){
 const r=validateRecording(record);check(domain(clockDomain)&&(kind===null||kinds.includes(kind)),'Invalid timeline filter');
 return r.events.filter(e=>e.timestamp.clockDomain===clockDomain&&(kind===null||e.type!=='signal'&&e.payload.kind===kind)).map(e=>({event:e,provenance:r.provenance}));
}
export function correlate(record,key,eventSequence,windowMs){
 const r=validateRecording(record),d=index(r.catalog).get(key),e=r.events.find(x=>x.sequence===eventSequence);
 check(d&&e&&e.type!=='signal'&&e.timestamp.clockDomain===d.clockDomain&&counter(windowMs),'Correlation requires a common clock domain and retained event');
 return {event:e,provenance:r.provenance,points:r.events.filter(x=>x.type==='signal'&&x.payload.signalKey===key&&Math.abs(x.timestamp.timeMs-e.timestamp.timeMs)<=windowMs)};
}
// Separate runs are never merged. Caller must explicitly attest that elapsed
// clock origins are comparable. Exact timestamp matching, no interpolation.
// Admitted definitions have the same closed set of scalar fields; property order is irrelevant.
export function compareRuns(left,right,key,{aligned=false}={}){
 const a=signalSeries(left,key),b=signalSeries(right,key);
 check(aligned===true&&a.identity.workspaceId===b.identity.workspaceId&&a.identity.projectId===b.identity.projectId&&a.identity.sessionId!==b.identity.sessionId&&a.identity.providerId===b.identity.providerId&&a.identity.mode===b.identity.mode&&a.provenance.providerVersion===b.provenance.providerVersion&&a.provenance.sourceRevision===b.provenance.sourceRevision&&Object.keys(a.definition).every(field=>a.definition[field]===b.definition[field]),'Incompatible comparison scope or unconfirmed clock alignment');
 const unique=points=>{const m=new Map();for(const p of points){check(!m.has(p.timestamp.timeMs),'Ambiguous duplicate timestamp');m.set(p.timestamp.timeMs,p);}return m;};
 const am=unique(a.points),bm=unique(b.points);
 const times=[...new Set([...am.keys(),...bm.keys()])].sort((x,y)=>x-y);
 return {left:{identity:a.identity,provenance:a.provenance},right:{identity:b.identity,provenance:b.provenance},definition:a.definition,alignment:'caller-declared same elapsed origin; not independently verified',rows:times.map(timeMs=>{
  const l=am.get(timeMs)??null,r=bm.get(timeMs)??null;
  const delta=l?.quality==='valid'&&r?.quality==='valid'&&finite(l.value)&&finite(r.value)?r.value-l.value:null;
  return {timeMs,left:l,right:r,delta:finite(delta)?delta:null};
 })};
}
// Canonical CSV profile: JSON column retains exact envelope and loss metadata.
const cell=v=>'"'+String(v??'').replaceAll('"','""')+'"';
const safe=v=>typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:v;
const csvRow=values=>values.map(v=>cell(safe(v))).join(',');
export function exportMeasurementCSV(record){
 const r=validateRecording(record),{events,...meta}=r;
 const lines=[csvRow(['row','sequence','clockDomain','timeMs','source','quality','value','json']),csvRow(['metadata','','','','','','',JSON.stringify(meta)])];
 for(const e of events)lines.push(csvRow(['event',e.sequence,e.timestamp.clockDomain,e.timestamp.timeMs,e.type==='signal'?e.payload.signalKey:e.payload.sourceId,e.payload.quality,e.type==='signal'?e.payload.value:e.payload.label,JSON.stringify(e)]));
 const out=lines.join('\n')+'\n';check(out.length<=MAX_FILE,'CSV exceeds exchange limit');return out;
}
export function importMeasurementCSV(input){
 check(typeof input==='string'&&input.length<=MAX_FILE&&input.endsWith('\n'),'Invalid CSV');
 const lines=input.slice(0,-1).split('\n');check(lines.length>=2&&lines.length<=MAX_EVENTS+2,'Invalid CSV row count');
 const parse=line=>{const parts=[];let i=0;while(i<line.length){check(line[i++]==='"','Expected quoted CSV cell');let s='',closed=false;while(i<line.length){const c=line[i++];if(c!=='"'){s+=c;continue;}if(line[i]==='"'){s+='"';i++;continue;}closed=true;break;}check(closed,'Unterminated CSV cell');parts.push(s);if(i===line.length)break;check(line[i++]===','&&i<line.length,'Invalid CSV separator');}check(parts.length===8,'Invalid CSV columns');return parts;};
 const rows=lines.map(parse),meta=JSON.parse(rows[1][7]);const record=validateRecording({...meta,events:rows.slice(2).map(row=>JSON.parse(row[7]))});
 check(exportMeasurementCSV(record)===input,'Noncanonical or inconsistent CSV');return record;
}

// Adapter for the simulation agent's existing BehaviouralReferenceProvider
// snapshots. A fresh identity is required after reset or project replacement.
// The logical clock is copied from the provider, never reconstructed from receipt time.
const referenceRanges=Object.freeze({
 speed:[0,90],steering:[-1,1],brake:[0,1],
 'hw.gpioInput':[0,1],'hw.buttonInput':[0,1],'hw.gpioOutput':[0,1],
 'hw.relay':[0,1],'hw.lamp':[0,1],'hw.adc':[0,65535],'hw.dac':[0,65535],
 'hw.pwm':[0,10000],'hw.analogInput':[0,5],'hw.analogOutput':[0,5],
 'hw.timer':[0,2147483647],'hw.counter':[0,2147483647],'hw.batterySoc':[0,1]
});
export function createReferenceMeasurement(identity,initial,{capacity=1200,triggerCapture=null}={}){
 const id=createExecutionIdentity(identity);
 check(id.mode==='synthetic'&&id.providerId===REFERENCE_DESCRIPTOR.id,'Wrong reference provider identity');
 function extract(snapshot){
  check(snapshot?.version===1&&snapshot.clock?.stepMs===100&&counter(snapshot.clock.ticks)&&counter(snapshot.clock.elapsedMs)&&snapshot.clock.elapsedMs===snapshot.clock.ticks*100&&snapshot.model?.metadata?.modelKind==='synthetic-behavioural'&&snapshot.model.vehicle?.timeMs===snapshot.clock.elapsedMs,'Invalid reference snapshot clock or model');
  const {projectSamples,hardwareSamples,peripheralSamples,hardwareConfig}=snapshot.model;
  check(Array.isArray(projectSamples)&&Array.isArray(hardwareSamples)&&Array.isArray(peripheralSamples)&&Array.isArray(hardwareConfig?.ports)&&projectSamples.length+hardwareSamples.length+peripheralSamples.length<=MAX_SIGNALS,'Invalid reference sample inventory');
  return [[projectSamples,'zarc.reference'],[hardwareSamples,'zarc.reference-hardware'],[peripheralSamples,'zarc.reference-peripheral']].flatMap(([samples,namespace])=>samples.map(s=>{
   check(s&&s.sourceKind==='simulated'&&s.clockDomain==='simulation'&&s.timestampMs===snapshot.clock.elapsedMs,'Invalid reference sample provenance');
   const peripheral=namespace==='zarc.reference-peripheral';
   const port=peripheral?hardwareConfig.ports.find(p=>'peripheral.'+p.id===s.id&&p.ecu===s.source):null;
   if(peripheral)check(port&&Object.hasOwn({...REFERENCE_METADATA.peripheralLimits,counter:REFERENCE_METADATA.peripheralLimits.timer},port.kind),'Unknown peripheral definition');
   const range=peripheral?[0,port.kind==='counter'?REFERENCE_METADATA.peripheralLimits.timer:REFERENCE_METADATA.peripheralLimits[port.kind]]:Object.hasOwn(referenceRanges,s.id)?referenceRanges[s.id]:[null,null];
   const definition={namespace,schemaVersion:1,localId:s.id,sourceId:s.source,clockDomain:s.clockDomain,type:peripheral?'integer':'number',unit:s.unit,min:range[0],max:range[1],staleAfterMs:null};
   return {definition,value:s.value,quality:s.quality};
  }));
 }
 check(initial?.clock?.ticks===0,'Reference session must begin at reset');
 const first=extract(initial),catalog=createSignalCatalog(first.map(s=>s.definition)),defs=index(catalog);
 const source={providerVersion:REFERENCE_DESCRIPTOR.version,sourceRevision:null,artifactSha256:null,origin:'Synthetic behavioural reference model; not native ZARC or measured hardware'};
 const session=new MeasurementSession({identity:id,provenance:source,catalog,capacity});
 check(triggerCapture===null||fields(triggerCapture,['trigger','preEvents','postEvents']),'Invalid reference trigger configuration');
 const capture=triggerCapture===null?null:createTriggeredCapture({identity:id,provenance:source,catalog,...triggerCapture});
 let sequence=0,lastTick=-1;
 function appendSnapshot(snapshot){
  const tick=snapshot?.clock?.ticks,values=extract(snapshot);
  check(tick===lastTick+1&&values.length===catalog.length,'Reference tick gap, reset or changed catalog');
  const seen=new Set(),pending=[];
  for(const s of values){
   const key=signalKey(s.definition);
   check(defs.has(key)&&!seen.has(key)&&JSON.stringify(defs.get(key))===JSON.stringify(s.definition),'Reference catalog changed');
   seen.add(key);
   const event={version:1,identity:id,sequence:sequence+pending.length,timestamp:{clockDomain:'simulation',timeMs:snapshot.clock.elapsedMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:key,quality:s.quality,value:s.value}};
   pending.push(admit(event,id,defs));
  }
  for(const event of pending){
   session.append(event);
   if(capture&&(capture.state==='armed'||capture.state==='triggered'))capture.append(event);
  }
  sequence+=pending.length;lastTick=tick;
 }
 appendSnapshot(initial);
 return Object.freeze({appendSnapshot,export:()=>session.export(),monitor:clock=>session.monitor(clock),...(capture?{triggerWindow:()=>capture.exportWindow(),finishTrigger:()=>capture.finish()}: {})});
}

// Only a timestamp actually carried in the authorized native-core report is
// admitted. Untimed service lifecycle and guest observations remain untimed;
// sequence is NOT time and no sender/receiver/channel is inferred.
export function importNativeQueueMeasurement(identity,report,providerVersion){
 const id=createExecutionIdentity(identity);
 check(id.mode==='native-host'&&id.providerId==='native-core-scenario'&&report?.version===1&&report.profile==='native-core-scenario'&&report.mode==='native-host'&&report.origin==='fresh-native-core-scenario'&&report.acceptance==='NOT RUN'&&/^[a-f0-9]{40}$/.test(report.sourceRevision??'')&&/^[a-f0-9]{40}$/.test(report.studioRevision??'')&&/^[a-f0-9]{64}$/.test(report.providerSha256??'')&&Array.isArray(report.frames)&&report.frames.length===7,'Unsupported native report or provider identity');
 const f=report.frames[4];
 check(f?.event==='queue-delivery'&&counter(f.timestamp_ms)&&counter(f.sequence)&&counter(f.epoch)&&counter(f.code),'No admitted native queue timestamp');
 const catalog=['code','sequence','epoch'].map(localId=>({namespace:'zarc.native-core',schemaVersion:1,localId,sourceId:'native-core-scenario.queue',clockDomain:'native-core.logical-event',type:'integer',unit:'1',min:0,max:null,staleAfterMs:null}));
 const s=new MeasurementSession({identity:id,provenance:{providerVersion,sourceRevision:report.sourceRevision,artifactSha256:report.providerSha256,origin:'Host-projected native-core fixture; logical event timestamp, not elapsed host execution time'},catalog,capacity:4});
 for(const [sequence,d] of catalog.entries())s.append({version:1,identity:id,sequence,timestamp:{clockDomain:d.clockDomain,timeMs:f.timestamp_ms},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:'valid',value:f[d.localId]}});
 s.append({version:1,identity:id,sequence:3,timestamp:{clockDomain:catalog[0].clockDomain,timeMs:f.timestamp_ms},type:'diagnostic',payload:{schema:'zarc-studio.observed-event/1',kind:'runtime',sourceId:'native-core-scenario.queue',eventId:'queue-delivery',quality:'valid',sender:null,receiver:null,channel:null,label:'Observed native queue delivery; logical timestamp only'}});
 return s.export();
}

// Preserve legacy validation and require an explicit new recorded session.
// No inferred ranges, clock mapping, authenticated origin or raw decoding.
export function importVendorMeasurement(packages,data,identity,{artifactSha256=null}={}){
 const legacy=importVendorCapture(packages,data).export();
 const m=packages.find(x=>x.id===data.packageId&&x.version===data.packageVersion);
 if(identity.mode!=='recorded'||identity.providerId!==m.id)throw Error('Vendor execution identity mismatch');
 const catalog=m.signals.map(s=>({namespace:m.id,schemaVersion:s.schemaVersion,localId:s.id,sourceId:m.id,clockDomain:data.clockDomain,type:'number',unit:s.unit,min:null,max:null,staleAfterMs:null}));
 if(legacy.frames.length*catalog.length>10000)throw Error('Vendor measurement event limit exceeded');
 const session=new MeasurementSession({identity,provenance:{providerVersion:m.version,sourceRevision:null,artifactSha256,origin:'Caller-supplied authorized vendor capture; origin not independently verified'},catalog,capacity:Math.max(1,legacy.frames.length*catalog.length)});
 let sequence=0;
 for(const frame of legacy.frames)for(const [i,s] of frame.entries())session.append({version:1,identity,sequence:sequence++,timestamp:{clockDomain:s.clockDomain,timeMs:s.timestampMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(catalog[i]),quality:s.quality,value:s.value}});
 return session;
}

// Import one complete four-ECU UART observation run from the authorized
// host router. Each ECU has its own uptime domain; A/B are distinct
// execution identities, not an ordered or synchronized global timeline.
export function importRenodeMeasurement(identity,report,providerVersion,{run}={}){
 const id=createExecutionIdentity(identity);
 const fresh=id.providerId==='renode-native';
 const recorded=id.providerId==='renode-capture';
 const selected=fresh?['a','b']:['recorded'];
 check((fresh||recorded)&&id.mode===(fresh?'emulated':'recorded')&&selected.includes(run),'Renode run/provider identity mismatch');
 check(fields(report,['version','profile','mode','origin','sourceRevision','studioRevision','providerSha256','acceptance','frames','omissionReason'])&&report.version===1&&report.profile===id.providerId&&report.mode===id.mode&&report.origin===(fresh?'fresh-native-firmware-fixture':'recorded-replay')&&report.acceptance==='NOT RUN'&&report.omissionReason===null&&/^[a-f0-9]{40}$/.test(report.sourceRevision??'')&&/^[a-f0-9]{40}$/.test(report.studioRevision??'')&&/^[a-f0-9]{64}$/.test(report.providerSha256??'')&&Array.isArray(report.frames)&&report.frames.length===selected.length*12,'Unsupported Renode report or provenance');
 const roles=['sensor','gateway','body','observer'];
 const byRun=new Map();
 for(const r of selected){
  const values=report.frames.filter(f=>f?.run===r);
  check(values.length===12,'Wrong Renode run population');
  const groups=new Map();
  for(const role of roles){
   const rows=values.filter(f=>f?.role===role);
   check(rows.length===3,'Wrong Renode ECU population');
   let last=-1,sha=null;
   for(const [seq,f] of rows.entries()){
    check(fields(f,['run','role','sequence','device_uptime_ms','button','duty','captureSha256'])&&f.sequence===seq&&counter(f.device_uptime_ms)&&f.device_uptime_ms<=0xffffffff&&f.device_uptime_ms>last&&typeof f.button==='boolean'&&Number.isInteger(f.duty)&&f.duty>=0&&f.duty<=100&&/^[a-f0-9]{64}$/.test(f.captureSha256??'')&&(sha===null||f.captureSha256===sha),'Invalid Renode observation, clock or capture identity');
    last=f.device_uptime_ms;sha=f.captureSha256;
   }
   groups.set(role,rows);
  }
  byRun.set(r,groups);
 }
 const rowsByRole=byRun.get(run);
 const catalog=[];
 const perRole=new Map();
 for(const role of roles){
  // The actual role capture digest stays in the source identity; the
  // report digest binds the complete projection, including the other run.
  const sourceId='renode.'+role+'.uart:'+rowsByRole.get(role)[0].captureSha256;
  const clockDomain='renode.'+role+'.device-uptime';
  const defs=[
   {localId:'button',type:'boolean',unit:'1',min:null,max:null},
   {localId:'duty',type:'integer',unit:'%',min:0,max:100},
   {localId:'sequence',type:'integer',unit:'1',min:0,max:2}
  ].map(d=>({namespace:'zarc.renode',schemaVersion:1,sourceId,clockDomain,staleAfterMs:null,...d}));
  catalog.push(...defs);perRole.set(role,defs);
 }
 const s=new MeasurementSession({identity:id,provenance:{providerVersion,sourceRevision:report.sourceRevision,artifactSha256:report.providerSha256,origin:(fresh?'Host-projected native Renode firmware':'Imported recorded Renode capture')+'; run '+run+'; independent ECU uptimes; commanded values, not physical measurements'},catalog,capacity:48});
 // Host projection order is retained within the selected run, not sorted
 // across unsynchronized ECU clocks. No inferred CAN traffic or lifecycle.
 const quality=fresh?'valid':'unverified';
 let sequence=0;
 for(const f of report.frames.filter(f=>f.run===run)){
  const defs=perRole.get(f.role),timestamp={clockDomain:defs[0].clockDomain,timeMs:f.device_uptime_ms};
  for(const d of defs)s.append({version:1,identity:id,sequence:sequence++,timestamp,type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality,value:f[d.localId]}});
  s.append({version:1,identity:id,sequence:sequence++,timestamp,type:'diagnostic',payload:{schema:'zarc-studio.observed-event/1',kind:'runtime',sourceId:defs[0].sourceId,eventId:'uart-observation-'+f.sequence,quality,sender:null,receiver:null,channel:null,label:'Observed ECU UART record; device-local uptime; no inferred network route'}});
 }
 return s.export();
}

// Read-only completed runtime projection selection. Each Renode run has a
// distinct recording identity, and clocks are taken only from its own events.
// Completed P01 batches expose one application-grant clock, not a joined
// device clock. The host-model voltage is retained in the runtime summary
// but deliberately excluded from the native measurement signal catalog.
export function importP01NativeMeasurement(identity,report,providerVersion){
 const id=createExecutionIdentity(identity);
 check(id.providerId==='p01-native'&&id.mode==='emulated'&&
  fields(report,['version','profile','mode','origin','sourceRevision','studioRevision','providerSha256','acceptance','frames','omissionReason'])&&
  report.version===1&&report.profile===id.providerId&&report.mode===id.mode&&report.origin==='fresh-native-p01-campaign'&&
  report.acceptance==='NOT RUN'&&report.omissionReason===null&&p01Commit(report.sourceRevision)&&p01Commit(report.studioRevision)&&
  p01Digest(report.providerSha256)&&Array.isArray(report.frames)&&report.frames.length>=1&&report.frames.length<=32,'Unsupported native P01 measurement report');
 const first=report.frames[0],project=first?.projectSha256,campaign=first?.campaignSha256;
 check(p01Digest(project)&&p01Digest(campaign),'Missing native P01 project or campaign identity');
 const clockDomain='p01.application-grant';
 const spec=[];
 const add=(role,localId,min,max,unit='1')=>spec.push({role,field:role+'_'+localId,
  definition:{namespace:'zarc.p01-native',schemaVersion:1,localId,sourceId:'p01.'+role+'.application-grant',
   clockDomain,type:'integer',unit,min,max,staleAfterMs:null}});
 for(const role of ['front','rear']){
  add(role,'adc',0,65535,'count');add(role,'demand',0,1);add(role,'output',0,1);add(role,'seq',1,0xffffffff);
 }
 for(const role of ['body','power']){
  add(role,'demand',0,1);add(role,'epoch',1,0xffffffff);add(role,'tx_seq',1,0xffffffff);add(role,'matched_zone_rx_seq',1,0xffffffff);
 }
 add('hpc','front_seq',1,0xffffffff);add('hpc','rear_seq',1,0xffffffff);add('hpc','bits',0,3);
 const keys=['sequence','logical_ms','clockBasis','projectSha256','campaignSha256','front_model_input_uv','rear_model_input_uv','hpc_grant_observed',...spec.map(x=>x.field)];
 const previous={front:0,rear:0};
 for(const [index,f] of report.frames.entries()){
  check(fields(f,keys)&&f.sequence===index+1&&f.logical_ms===(index+1)*1000&&f.clockBasis==='application-logical-grant'&&
   f.projectSha256===project&&f.campaignSha256===campaign&&f.hpc_grant_observed===true&&
   p01Int(f.front_model_input_uv,0,3300000)&&p01Int(f.rear_model_input_uv,0,3300000)&&
   spec.every(x=>p01Int(f[x.field],x.definition.min,x.definition.max)),'Invalid native P01 grant measurement');
  for(const [zone,edge] of [['front','body'],['rear','power']]){
   check(f[zone+'_seq']>previous[zone]&&f[zone+'_seq']===f[edge+'_matched_zone_rx_seq']&&
    f[zone+'_demand']===f[edge+'_demand']&&f['hpc_'+zone+'_seq']===f[zone+'_seq'],'Native P01 endpoint measurement mismatch');
   previous[zone]=f[zone+'_seq'];
  }
  check(f.hpc_bits===(f.front_output|(f.rear_output<<1)),'Native P01 output mask mismatch');
 }
 const session=new MeasurementSession({identity:id,provenance:{providerVersion,sourceRevision:report.sourceRevision,
  artifactSha256:report.providerSha256,origin:'Scoped native P01 batch; logical grants only; project '+project+'; campaign '+campaign},
  catalog:spec.map(x=>x.definition),capacity:report.frames.length*(spec.length+2)});
 let sequence=0;
 for(const f of report.frames){
  const timestamp={clockDomain,timeMs:f.logical_ms};
  for(const {field,definition:d} of spec)session.append({version:1,identity:id,sequence:sequence++,timestamp,type:'signal',
   payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(d),quality:'valid',value:f[field]}});
  for(const [sender,receiver,channel] of [['body','front','frontbus'],['power','rear','rearbus']])
   session.append({version:1,identity:id,sequence:sequence++,timestamp,type:'diagnostic',
    payload:{schema:'zarc-studio.observed-event/1',kind:'communication',sourceId:'p01.'+sender+'.application-grant',
     eventId:'matched-endpoint-'+f.sequence,quality:'valid',sender,receiver,channel,
     label:'Matched native CAN endpoint observation; application grant time, not wire timing'}});
 }
 return session.export();
}

export function runtimeMeasurementViews(identity,report,providerVersion){
 const id=createExecutionIdentity(identity);
 check(report?.profile===id.providerId&&report.mode===id.mode,'Runtime measurement provider mismatch');
 let records;
 if(id.providerId==='native-core-scenario'){
  records=[{run:'native',record:importNativeQueueMeasurement(id,report,providerVersion)}];
 }else if(id.providerId==='p01-native'){
  records=[{run:'p01',record:importP01NativeMeasurement(id,report,providerVersion)}];
 }else if(['renode-native','renode-capture'].includes(id.providerId)){
  const runs=id.providerId==='renode-native'?['a','b']:['recorded'];
  records=runs.map(run=>({run,record:importRenodeMeasurement({...id,sessionId:id.sessionId+':'+run},report,providerVersion,{run})}));
 }else return [];
 return records.map(({run,record})=>{
  const clocks=new Map();
  for(const {timestamp:t} of record.events)clocks.set(t.clockDomain,Math.max(clocks.get(t.clockDomain)??0,t.timeMs));
  return {run,record,clocks:[...clocks].map(([clockDomain,nowMs])=>({clockDomain,nowMs}))};
 });
}

// Trigger capture is a selected window, NOT a measurement-recording suffix.
// Original event sequences are retained; deliberately omitted events are not
// reported as transport loss. Window counts refer to admitted events, not ms.
export function createTriggeredCapture({identity,provenance:origin,catalog,trigger,preEvents=100,postEvents=100}){
 const id=createExecutionIdentity(identity),source=provenance(origin),defs=createSignalCatalog(catalog),byKey=index(defs);
 check(counter(preEvents)&&counter(postEvents)&&preEvents+postEvents+1<=MAX_EVENTS,'Invalid trigger window capacity');
 check(fields(trigger,['signalKey','operator','threshold'])&&['rising','falling','at-or-above','at-or-below'].includes(trigger.operator),'Invalid trigger definition');
 const target=byKey.get(trigger.signalKey);
 check(target&&['number','integer'].includes(target.type)&&valueMatches(target,trigger.threshold),'Trigger requires a numeric signal and admitted threshold');
 const config=copy(trigger),cursor=createExecutionCursor(id);
 let state='armed',previous=null,triggerSequence=null,seen=0,omittedBefore=0,omittedBeforeSignals=0,postCount=0;
 const retained=[];
 function append(event){
  check(state==='armed'||state==='triggered','Trigger capture is closed');
  const e=admit(event,id,byKey);
  cursor.accept(e);
  seen++;
  if(state==='triggered'){
   retained.push(e);postCount++;
   if(postCount===postEvents)state='completed';
   return state;
  }
  let hit=false;
  if(e.type==='signal'&&e.payload.signalKey===config.signalKey){
   if(e.payload.quality!=='valid')previous=null;
   else{
    const v=e.payload.value,h=config.threshold;
    hit=config.operator==='at-or-above'?v>=h:config.operator==='at-or-below'?v<=h:
     previous!==null&&(config.operator==='rising'?previous<h&&v>=h:previous>h&&v<=h);
    previous=v;
   }
  }
  if(hit){
   triggerSequence=e.sequence;retained.push(e);state=postEvents===0?'completed':'triggered';
  }else{
   retained.push(e);
   if(retained.length>preEvents){
    const removed=retained.shift();omittedBefore++;if(removed.type==='signal')omittedBeforeSignals++;
   }
  }
  return state;
 }
 function finish(){
  if(state==='armed')state='not-triggered';
  else if(state==='triggered')state='incomplete';
  return state;
 }
 function exportWindow(){
  return copy({schema:'zarc-studio.trigger-window/1',identity:id,provenance:source,catalog:defs,trigger:config,preEvents,postEvents,state,triggerSequence,seen,omittedBefore,omittedBeforeSignals,postCount,events:retained});
 }
 return Object.freeze({append,finish,exportWindow,get state(){return state}});
}

// Statistics over valid retained numeric observations only. Scale by maximum
// magnitude before averaging/squaring to avoid avoidable floating overflow.
// No interpolation, time weighting, clock conversion or missing-value fill.
export function measurementStatistics(record,key){
 const r=validateRecording(record),series=seriesFromValidatedRecording(r,key);
 check(['number','integer'].includes(series.definition.type),'Statistics require a numeric signal');
 const qualityCounts=Object.fromEntries(QUALITY.map(q=>[q,0]));
 const values=[];
 for(const point of series.points){
  qualityCounts[point.quality]++;
  if(point.quality==='valid')values.push(point.value);
 }
 let min=null,max=null,mean=null,rms=null,populationStdDev=null;
 if(values.length){
  min=Math.min(...values);max=Math.max(...values);
  const scale=Math.max(Math.abs(min),Math.abs(max));
  if(scale===0){mean=0;rms=0;populationStdDev=0}
  else{
   const normalized=values.map(v=>v/scale);
   const average=normalized.reduce((sum,v)=>sum+v,0)/values.length;
   mean=average*scale;
   rms=Math.sqrt(Math.min(1,normalized.reduce((sum,v)=>sum+v*v,0)/values.length))*scale;
   populationStdDev=Math.sqrt(Math.min(1,normalized.reduce((sum,v)=>sum+(v-average)**2,0)/values.length))*scale;
  }
 }
 return copy({schema:'zarc-studio.measurement-statistics/1',identity:series.identity,provenance:series.provenance,definition:series.definition,method:'unweighted valid retained observations; population standard deviation',qualityCounts,retainedSamples:series.points.length,validSamples:values.length,recordingDroppedEvents:r.dropped,recordingDroppedSignalSamples:r.droppedSignals,min,max,mean,rms,populationStdDev});
}

// A window can be exchanged or replayed as a selected subset, never resumed
// as if it were the full original stream. Imported provenance is a declaration.
function validateTriggerWindow(w){
 check(fields(w,['schema','identity','provenance','catalog','trigger','preEvents','postEvents','state','triggerSequence','seen','omittedBefore','omittedBeforeSignals','postCount','events'])&&w.schema==='zarc-studio.trigger-window/1','Invalid trigger window');
 const id=createExecutionIdentity(w.identity),defs=index(createSignalCatalog(w.catalog));provenance(w.provenance);
 check(counter(w.preEvents)&&counter(w.postEvents)&&w.preEvents+w.postEvents+1<=MAX_EVENTS,'Invalid trigger window capacity');
 check(fields(w.trigger,['signalKey','operator','threshold'])&&['rising','falling','at-or-above','at-or-below'].includes(w.trigger.operator),'Invalid trigger definition');
 const target=defs.get(w.trigger.signalKey);
 check(target&&['number','integer'].includes(target.type)&&valueMatches(target,w.trigger.threshold),'Invalid trigger signal or threshold');
 check(['armed','triggered','completed','not-triggered','incomplete'].includes(w.state)&&counter(w.seen)&&counter(w.omittedBefore)&&counter(w.omittedBeforeSignals)&&w.omittedBeforeSignals<=w.omittedBefore&&counter(w.postCount)&&Array.isArray(w.events)&&w.events.length<=MAX_EVENTS&&w.omittedBefore<=w.seen&&w.events.length===w.seen-w.omittedBefore,'Invalid trigger window accounting');
 const triggered=['triggered','completed','incomplete'].includes(w.state);
 if(triggered){
  check(counter(w.triggerSequence)&&w.triggerSequence<w.seen&&w.triggerSequence-w.omittedBefore===Math.min(w.preEvents,w.triggerSequence)&&w.postCount===w.seen-w.triggerSequence-1&&w.postCount<=w.postEvents,'Invalid trigger position or counts');
  check(w.state==='completed'?w.postCount===w.postEvents:w.postCount<w.postEvents,'Invalid trigger completion state');
 }else{
  check(w.triggerSequence===null&&w.postCount===0&&w.events.length===Math.min(w.preEvents,w.seen),'Invalid untriggered window');
 }
 let next=w.omittedBefore,previous=null,previousKnown=w.omittedBefore===0;
 const clocks=new Map();
 for(const event of w.events){
  const ev=admit(event,id,defs),{clockDomain,timeMs}=ev.timestamp;
  check(ev.sequence===next&&next<Number.MAX_SAFE_INTEGER,'Invalid trigger window event sequence');next++;
  check(!clocks.has(clockDomain)||timeMs>=clocks.get(clockDomain),'Trigger window clock moved backwards');
  check(clocks.has(clockDomain)||clocks.size<64,'Too many trigger clock domains');clocks.set(clockDomain,timeMs);
  if(ev.sequence===w.triggerSequence){
   check(ev.type==='signal'&&ev.payload.signalKey===w.trigger.signalKey&&ev.payload.quality==='valid','Trigger event is not a valid target observation');
   const v=ev.payload.value,h=w.trigger.threshold,op=w.trigger.operator;
   check(op==='rising'||op==='at-or-above'?v>=h:v<=h,'Trigger event does not meet threshold');
   // A selected prefix may omit the prior sample needed to prove an edge.
   // Where retained, require it; otherwise do not invent that observation.
   if(previousKnown&&(op==='rising'||op==='falling'))check(previous!==null&&(op==='rising'?previous<h:previous>h),'Trigger edge contradicts retained history');
  }
  if(ev.type==='signal'&&ev.payload.signalKey===w.trigger.signalKey){previousKnown=true;previous=ev.payload.quality==='valid'?ev.payload.value:null}
 }
 return copy(w);
}
export function exportTriggerWindowJSON(window){
 const output=JSON.stringify(validateTriggerWindow(window));check(output.length<=MAX_FILE,'Trigger window exceeds exchange limit');return output;
}
export function importTriggerWindowJSON(input){
 check(typeof input==='string'&&input.length<=MAX_FILE,'Invalid or oversized trigger window JSON');return validateTriggerWindow(JSON.parse(input));
}
export function replayTriggerWindow(window){
 const w=validateTriggerWindow(window);let i=0;
 return Object.freeze({next:()=>i<w.events.length?copy(w.events[i++]):null,reset:()=>{i=0},get position(){return i},get triggerSequence(){return w.triggerSequence},get omittedBefore(){return w.omittedBefore},get state(){return w.state}});
}


// A retained upstream P01 campaign is historical data, not a live provider.
// A separately supplied SHA-256 binds exact report bytes; it does not prove
// producer identity, native execution authenticity or raw UART validity.
// Keep all application grants (up to 3600) as frames rather than silently
// truncating them to the measurement event-ring limit.
export const MAX_P01_CAMPAIGN_BYTES=16000000;
const p01Roles=['front','rear','body','power','hpc'];
const p01CapturePaths=['hpc-evidence/hpc-uart.log','hpc-evidence/plant-hpc-uart.log',
 'hpc-evidence/renode-console.log','hpc-evidence/plant-console.log','plant-evidence/hpc/grants.jsonl',
 ...p01Roles.slice(0,4).map(role=>'plant-evidence/hpc/'+role+'.uart')];
const p01Networks=[
 {id:'frontbus',protocol:'CAN FD',members:['front','body']},
 {id:'rearbus',protocol:'CAN FD',members:['rear','power']},
 {id:'p01switch',protocol:'Ethernet',members:['front','rear','hpc']}
];
const p01Digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const p01Commit=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const p01Int=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const p01Binary=x=>x===0||x===1;
const p01Seq=x=>p01Int(x,1,0xffffffff);
const p01Same=(a,b)=>{
 if(a===b)return true;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>p01Same(x,b[i]));
 return plain(a)&&plain(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&p01Same(a[k],b[k]));
};
function admitP01Campaign(report,revision,artifactSha256){
 check(p01Commit(revision)&&p01Digest(artifactSha256),'Independent source commit and campaign digest required');
 check(plain(report)&&report.schema==='zarc.studio-p01-demo/1'&&report.source_commit===revision&&
  typeof report.run_id==='string'&&/^[a-f0-9]{32}$/.test(report.run_id)&&report.state==='COMPLETED'&&
  report.native_execution==='PASS_SCOPED'&&report.network_cleanup==='LOOPBACK_ONLY'&&report.acceptance==='NOT RUN'&&
  report.physical_timing==='NOT ASSERTED'&&report.source_authentication==='NOT VERIFIED','Unsupported P01 campaign identity or recorded result');
 check(['P01_NETWORK_AND_THERMAL_FIXED','P01_NETWORK_AND_CONFIGURED_DEMAND'].includes(report.scenario)&&
  (report.scenario==='P01_NETWORK_AND_CONFIGURED_DEMAND'?p01Digest(report.scenario_sha256):report.scenario_sha256===undefined)&&
  (report.project_sha256===undefined||p01Digest(report.project_sha256)),'Invalid campaign input identities');
 const observation=report.observations,p=observation?.projection,frames=p?.frames;
 check(p?.schema==='zarc.reference-studio/1'&&p.quality==='NATIVE_CAPTURE_MATCHED'&&
  p.transport_mode==='P01_NATIVE_UART_AND_PLANT_GRANTS'&&p.reverse_authority===false&&p.acceptance==='NOT RUN'&&
  p.target_execution==='NOT CLAIMED'&&p.wire_execution==='NOT RUN'&&
  Array.isArray(frames)&&frames.length>=1&&frames.length<=3600&&p.steps===frames.length&&observation.frame_count===frames.length&&
  (report.scenario!=='P01_NETWORK_AND_THERMAL_FIXED'||frames.length===7),'Unsupported P01 projection or frame inventory');
 check(fields(observation.captures,p01CapturePaths)&&Object.values(observation.captures).every(p01Digest),'Incomplete retained capture digest inventory');
 check(fields(observation.nodes,p01Roles)&&p01Roles.every(role=>fields(observation.nodes[role],['capture','boot_marker_observed'])&&
  observation.nodes[role].capture==='AVAILABLE'&&observation.nodes[role].boot_marker_observed===true)&&
  p01Same(observation.nodes,p.delivery?.capture_nodes),'Incomplete recorded five-node boot marker inventory');
 check(p.topology_basis==='P01_DECLARED_FIXTURE_NOT_WIRE_OBSERVATIONS'&&p01Same(p.topology?.networks,p01Networks),'Unsupported declared P01 topology');
 check(Array.isArray(observation.logical_observations)&&observation.logical_observations.length===frames.length,'Missing logical observation inventory');
 const communication=p.communication?.report;
 check(communication?.schema==='zarc.p01-native-endpoint-observations/1'&&communication.provider_campaign==='MATCHED_SELECTED_GRANTS'&&
  communication.cross_clock_synchronization==='NOT ASSERTED'&&communication.wire_execution==='NOT RUN'&&communication.acceptance==='NOT RUN'&&
  Array.isArray(communication.observations)&&communication.observations.length===2*frames.length,'Missing selected endpoint observation inventory');
 let last={front:0,rear:0};
 const admitted=frames.map((f,i)=>{
  check(fields(f,['sequence','end_ms','inputs','outputs'])&&f.sequence===i+1&&f.end_ms===(i+1)*1000&&
   fields(f.inputs,['front','rear'])&&fields(f.outputs,p01Roles),'Invalid application grant');
  for(const [index,[zone,edge]] of [['front','body'],['rear','power']].entries()){
   const input=f.inputs[zone],z=f.outputs[zone],e=f.outputs[edge];
   check(fields(input,['model_adc_input_uv'])&&p01Int(input.model_adc_input_uv,0,3300000),'Invalid host model input');
   check(fields(z,['adc','demand','output','seq'])&&p01Int(z.adc,0,65535)&&p01Binary(z.demand)&&p01Binary(z.output)&&
    p01Seq(z.seq)&&z.seq>last[zone],'Invalid native zone observation');
   check(fields(e,['demand','epoch','tx_seq','matched_zone_rx_seq'])&&e.demand===z.demand&&p01Seq(e.epoch)&&p01Seq(e.tx_seq)&&
    e.matched_zone_rx_seq===z.seq,'Invalid matched CAN endpoint observation');
   last[zone]=z.seq;
   const endpoint={sequence:f.sequence,logical_ms:f.end_ms,source:edge,destination:zone,signal:'native demand',value:e.demand,
    declared_protocol:'CAN FD',network:zone+'bus',hop:0,route:edge+'-to-'+zone,actual_transport:'matched native CAN send/receive UART records',
    verification:'MATCHED_ENDPOINTS',epoch:e.epoch,tx_seq:e.tx_seq,rx_seq:e.matched_zone_rx_seq};
   check(p01Same(endpoint,communication.observations[i*2+index]),'Endpoint report disagrees with grant');
  }
  const h=f.outputs.hpc;
  check(fields(h,['grant_observed','front_seq','rear_seq','bits'])&&h.grant_observed===true&&h.front_seq===f.outputs.front.seq&&
   h.rear_seq===f.outputs.rear.seq&&h.bits===(f.outputs.front.output|(f.outputs.rear.output<<1)),'HPC report disagrees with grant');
  const logical={sequence:f.sequence,end_ms:f.end_ms,inputs:f.inputs,hpc_bits:h.bits,outputs:Object.fromEntries(['front','rear'].map(role=>{
   const {adc,demand,output}=f.outputs[role];return [role,{adc,demand,output}];
  })),edge_demands:{body:f.outputs.body.demand,power:f.outputs.power.demand}};
  check(p01Same(logical,observation.logical_observations[i]),'Logical observation report disagrees with grant');
  return copy(f);
 });
 return {schema:'zarc-studio.p01-campaign-replay/1',sourceRevision:revision,artifactSha256,runId:report.run_id,
  scenario:report.scenario,projectSha256:report.project_sha256??null,scenarioSha256:report.scenario_sha256??null,
  quality:'unverified',timeBasis:'application logical grants, not shared emulator or physical time',
  reportedNativeResult:'PASS_SCOPED',sourceAuthentication:'NOT VERIFIED',rawCaptureVerification:'NOT RUN',acceptance:'NOT RUN',
  networks:copy(p01Networks),frames:admitted};
}
export async function importP01Campaign(bytes,{expectedSha256,expectedSourceRevision,subtle=globalThis.crypto?.subtle}={}){
 check(bytes instanceof Uint8Array&&bytes.byteLength>0&&bytes.byteLength<=MAX_P01_CAMPAIGN_BYTES,'P01 campaign exceeds input bound');
 check(p01Commit(expectedSourceRevision)&&p01Digest(expectedSha256),'Independent source commit and campaign digest required');
 check(subtle&&typeof subtle.digest==='function','SHA-256 unavailable in this browser context');
 // Copy before asynchronous hashing: validate exactly the bytes that were hashed.
 const retained=bytes.slice();
 const sha=Array.from(new Uint8Array(await subtle.digest('SHA-256',retained)),n=>n.toString(16).padStart(2,'0')).join('');
 check(sha===expectedSha256,'P01 campaign digest mismatch');
 return admitP01Campaign(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(retained)),expectedSourceRevision,sha);
}

/* Mission §30 live acquisition: deterministic observation steps from an
   admitted virtual/simulation source are appended into a retained
   MeasurementSession. The source owns its clock; the acquisition never
   reconstructs time from receipt, never re-qualifies a sample and never
   invents a unit. The declared feed is a bounded deterministic virtual
   environment — not a real-time hardware feed, not physical measurement and
   not runtime authority. */
export const LIVE_ACQUISITION_FEED=Object.freeze(['deterministic-step']);
export const LIVE_ACQUISITION_NAMESPACE='zarc.virtual-environment';
export function createLiveAcquisition({identity,provenance:origin,environment,clockDomain='simulation',capacity=1200,channels=null}={}){
 const id=createExecutionIdentity(identity);
 const source=provenance(origin);
 check(environment&&plain(environment)&&typeof environment.step==='function'&&typeof environment.definedState==='function','Live acquisition requires a deterministic step source');
 const defined=environment.definedState();
 check(Array.isArray(defined)&&defined.length>0&&defined.length<=MAX_SIGNALS,'Invalid virtual channel inventory');
 check(plain(channels),'A declared channel inventory (source identity and unit per channel) is required; nothing is inferred');
 const declared=new Map();
 for(const channel of defined){
  check(plain(channel)&&domain(channel.channelId),'Invalid virtual channel identity');
  check(!declared.has(channel.channelId),'Duplicate virtual channel declaration');
  check(Object.hasOwn(channels,channel.channelId),'A declared channel inventory entry is required for '+channel.channelId);
  const entry=channels[channel.channelId];
  check(plain(entry),'Invalid declared channel entry');
  const entryKeys=Object.keys(entry).sort();
  check(entryKeys.length===2&&entryKeys[0]==='ecuId'&&entryKeys[1]==='unit','Unsupported declared channel field');
  check(domain(entry.ecuId),'Invalid declared channel source identity');
  check(txt(entry.unit,100),'Invalid declared channel unit');
  declared.set(channel.channelId,{definition:{namespace:LIVE_ACQUISITION_NAMESPACE,schemaVersion:1,localId:channel.channelId,sourceId:entry.ecuId,clockDomain,type:'number',unit:entry.unit,min:null,max:null,staleAfterMs:null}});
 }
 check(Object.keys(channels).length===declared.size,'Undeclared channel supplied');
 const catalog=createSignalCatalog([...declared.values()].map(entry=>entry.definition));
 const keyByChannel=new Map([...declared].map(([channelId,entry])=>[channelId,signalKey(entry.definition)]));
 const session=new MeasurementSession({identity:id,provenance:source,catalog,capacity});
 let sequence=0,steps=0,lastTimeMs=null;
 function step({timeMs}={}){
  check(counter(timeMs),'Explicit caller-declared clock time required');
  check(lastTimeMs===null||timeMs>lastTimeMs,'Live acquisition clock must advance');
  const result=environment.step({timeMs});
  check(plain(result)&&Array.isArray(result.observations),'Invalid step observation inventory');
  const seen=new Set(),pending=[];
  for(const observation of result.observations){
   check(plain(observation)&&keyByChannel.has(observation.channelId),'Step observation references an unknown channel');
   check(!seen.has(observation.channelId),'Duplicate step observation for one channel');
   seen.add(observation.channelId);
   check(observation.timeMs===timeMs,'Step observation clock does not match the declared step time');
   const quality=QUALITY.includes(observation.quality)?observation.quality:'unknown';
   const valid=quality==='valid';
   check(valid?finite(observation.value):observation.value===null,'Step observation value and quality disagree');
   pending.push({version:1,identity:id,sequence:sequence++,timestamp:{clockDomain,timeMs},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:keyByChannel.get(observation.channelId),quality,value:valid?observation.value:null}});
  }
  check(seen.size===catalog.length,'Step did not observe every declared channel');
  for(const event of pending)session.append(event);
  steps++;lastTimeMs=timeMs;
  return Object.freeze({schema:'zarc-studio.live-acquisition-step/1',feed:LIVE_ACQUISITION_FEED[0],informationClass:'SIMULATED',timeMs,step:steps,appended:pending.length,activeFaults:Array.isArray(result.activeFaults)?result.activeFaults.length:null,isolationLabel:typeof result.isolationLabel==='string'?result.isolationLabel:null,acceptance:'NOT RUN'});
 }
 return Object.freeze({
  step,
  export:()=>session.export(),
  monitor:clock=>session.monitor(clock),
  catalog:()=>copy(catalog),
  feed:LIVE_ACQUISITION_FEED[0],
  summary(){
   const record=session.export();
   return Object.freeze({schema:'zarc-studio.live-acquisition/1',feed:LIVE_ACQUISITION_FEED[0],informationClass:'SIMULATED',steps,lastTimeMs,retained:record.events.length,capacity:record.capacity,dropped:record.dropped,droppedSignals:record.droppedSignals,clockDomain,acceptance:'NOT RUN',note:'Deterministic simulated observation steps retained in a measurement session; not a real-time hardware feed and not physical measurement.'});
  },
  limitations:Object.freeze([
   'The feed is a deterministic virtual step source; no real-time, hardware or physical timing is claimed.',
   'Channel source identities and units are caller-declared; the acquisition never infers them from a value.',
   'A sample keeps the quality the source declared; nothing here re-qualifies or interpolates it.'
  ])
 });
}

/* Mission §30 independent scaling pipeline: a declared, bounded unit scaling
   applied as a separate derivation step over signal-catalog units and
   calibration-map axis units. A retained recording always keeps its declared
   units; every scaled value carries the source unit, the declared factor, the
   offset and the target unit and is labelled as a declared derivation, never
   as a measurement. */
export const SCALING_SCHEMA='zarc-studio.measurement-scaling/1';
export const MAX_SCALING_RULES=MAX_SIGNALS;
const SCALING_FIELDS=Object.freeze(['factor','offset','signalKey','sourceUnit','targetUnit']);
export function createScalingPipeline({rules=[]}={}){
 check(Array.isArray(rules)&&rules.length<=MAX_SCALING_RULES,'Invalid scaling rule inventory');
 const byKey=new Map();
 for(const rule of rules){
  check(plain(rule),'Invalid scaling rule');
  const keys=Object.keys(rule).sort();
  check(keys.length===SCALING_FIELDS.length&&SCALING_FIELDS.every(k=>keys.includes(k)),'Unsupported scaling rule field');
  check(txt(rule.signalKey,512),'Invalid scaling signal key');
  check(typeof rule.factor==='number'&&Number.isFinite(rule.factor)&&rule.factor!==0&&Math.abs(rule.factor)<=1e6,'Invalid scaling factor');
  check(typeof rule.offset==='number'&&Number.isFinite(rule.offset)&&Math.abs(rule.offset)<=1e9,'Invalid scaling offset');
  check(txt(rule.sourceUnit,100)&&txt(rule.targetUnit,100),'Invalid scaling units');
  check(!byKey.has(rule.signalKey),'Duplicate scaling rule for one signal');
  byKey.set(rule.signalKey,Object.freeze({signalKey:rule.signalKey,factor:rule.factor,offset:rule.offset,sourceUnit:rule.sourceUnit,targetUnit:rule.targetUnit}));
 }
 const frozen=Object.freeze([...byKey.values()]);
 function rule(signalKey){
  check(txt(signalKey,512),'Invalid scaling signal key');
  return byKey.get(signalKey)??null;
 }
 function scale(definition,value,quality='valid'){
  const key=signalKey(definition);
  const active=rule(key);
  if(!active)return null;
  check(active.sourceUnit===definition.unit,'Scaling rule source unit does not match the signal catalog unit');
  check(QUALITY.includes(quality),'Invalid sample quality');
  check(quality==='valid'?finite(value):value===null,'Scaled value and quality disagree');
  return Object.freeze({schema:SCALING_SCHEMA,signalKey:key,sourceUnit:active.sourceUnit,targetUnit:active.targetUnit,factor:active.factor,offset:active.offset,quality,value:quality==='valid'?active.factor*value+active.offset:null,derivation:'declared-scaling-not-measured'});
 }
 function scaleSeries(record,key){
  const active=rule(key);
  check(active,'No declared scaling rule for this signal');
  const series=signalSeries(record,key);
  check(['number','integer'].includes(series.definition.type),'Scaling requires a numeric signal');
  check(active.sourceUnit===series.definition.unit,'Scaling rule source unit does not match the signal catalog unit');
  return Object.freeze({schema:SCALING_SCHEMA+'-series',signalKey:key,definition:series.definition,identity:series.identity,provenance:series.provenance,sourceUnit:active.sourceUnit,targetUnit:active.targetUnit,factor:active.factor,offset:active.offset,derivation:'declared-scaling-not-measured',points:series.points.map(p=>Object.freeze({sequence:p.sequence,timeMs:p.timestamp.timeMs,quality:p.quality,value:p.quality==='valid'?p.value:null,scaledValue:p.quality==='valid'?active.factor*p.value+active.offset:null}))});
 }
 function scaleCalibrationAxis(parameter,signalKey){
  const map=validateMapParameter(parameter);
  const active=rule(signalKey);
  check(active,'Calibration axis scaling requires a declared scaling rule');
  check(active.factor>0,'Calibration axis scaling requires a positive factor');
  return validateMapParameter({...map,axes:map.axes.map(axis=>{
   check(axis.unit===active.sourceUnit,'Calibration axis unit does not match the scaling source unit');
   return {unit:active.targetUnit,points:axis.points.map(p=>p*active.factor+active.offset)};
  })});
 }
 return Object.freeze({rules:()=>frozen.map(r=>({...r})),rule,scale,scaleSeries,scaleCalibrationAxis,limit:MAX_SCALING_RULES});
}
