/* SPDX-License-Identifier: MIT */
import {createExecutionIdentity,createExecutionEvent,createExecutionCursor} from '../core/contracts.mjs';
import {importVendorCapture} from './vendor.mjs';
import {REFERENCE_DESCRIPTOR,REFERENCE_METADATA} from './simulation-reference.mjs';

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
 const result=defs.map(definition);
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
 #identity;#provenance;#catalog;#defs;#cursor;#capacity;#events=[];#dropped=0;#droppedSignals=0;#latest=new Map();
 constructor({identity,provenance:origin,catalog,capacity=1200}){
  this.#identity=createExecutionIdentity(identity);this.#provenance=provenance(origin);this.#catalog=createSignalCatalog(catalog);
  this.#defs=index(this.#catalog);this.#cursor=createExecutionCursor(this.#identity);this.#capacity=limit(capacity);
 }
 append(event){
  const e=admit(event,this.#identity,this.#defs);
  this.#cursor.accept(e);
  if(this.#events.length===this.#capacity){if(this.#events.shift().type==='signal')this.#droppedSignals++;this.#dropped++;}
  this.#events.push(e);
  if(e.type==='signal')this.#latest.set(e.payload.signalKey,e);
 }
 export(){return copy({schema:'zarc-studio.measurement-recording/1',identity:this.#identity,provenance:this.#provenance,catalog:this.#catalog,capacity:this.#capacity,dropped:this.#dropped,droppedSignals:this.#droppedSignals,events:this.#events});}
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
export function playback(record){
 const r=validateRecording(record);let i=0;
 return Object.freeze({next:()=>i<r.events.length?copy(r.events[i++]):null,reset:()=>{i=0;},get position(){return i;},get dropped(){return r.dropped;},get droppedSignals(){return r.droppedSignals;}});
}
export function groupSignals(record,keys){
 const r=validateRecording(record),defs=index(r.catalog);
 check(Array.isArray(keys)&&keys.length<=MAX_SIGNALS&&new Set(keys).size===keys.length&&keys.every(k=>defs.has(k)),'Unknown or duplicate group signal');
 return keys.map(k=>copy(defs.get(k)));
}
export function signalSeries(record,key){
 const r=validateRecording(record),d=index(r.catalog).get(key);check(d,'Unknown signal');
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
export function compareRuns(left,right,key,{aligned=false}={}){
 const a=signalSeries(left,key),b=signalSeries(right,key);
 check(aligned===true&&a.identity.workspaceId===b.identity.workspaceId&&a.identity.projectId===b.identity.projectId&&a.identity.sessionId!==b.identity.sessionId&&a.identity.providerId===b.identity.providerId&&a.identity.mode===b.identity.mode&&a.provenance.providerVersion===b.provenance.providerVersion&&a.provenance.sourceRevision===b.provenance.sourceRevision&&JSON.stringify(a.definition)===JSON.stringify(b.definition),'Incompatible comparison scope or unconfirmed clock alignment');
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
export function createReferenceMeasurement(identity,initial,{capacity=1200}={}){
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
 const session=new MeasurementSession({identity:id,provenance:{providerVersion:REFERENCE_DESCRIPTOR.version,sourceRevision:null,artifactSha256:null,origin:'Synthetic behavioural reference model; not native ZARC or measured hardware'},catalog,capacity});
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
  for(const event of pending)session.append(event);
  sequence+=pending.length;lastTick=tick;
 }
 appendSnapshot(initial);
 return Object.freeze({appendSnapshot,export:()=>session.export(),monitor:clock=>session.monitor(clock)});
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
