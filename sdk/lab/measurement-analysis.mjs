/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {signalSeries,signalKey,importMeasurementJSON,exportMeasurementJSON} from './measurement.mjs';

// Analysis products are not canonical measurement recordings. No clock conversion or target writes.
function check(ok,message){if(!ok)throw new Error(message);}

function copy(value){return JSON.parse(JSON.stringify(value));}

function numericSeries(s){
 check(s&&['number','integer'].includes(s.definition?.type)&&typeof s.definition.clockDomain==='string'&&typeof s.definition.unit==='string'&&s.identity&&s.provenance&&Array.isArray(s.points)&&s.points.length<=10000,'Expected bounded typed numeric series');
 let previous=-1;
 for(const p of s.points){
  check(Number.isSafeInteger(p.timestamp?.timeMs)&&p.timestamp.timeMs>=0&&p.timestamp.timeMs>previous&&p.timestamp.clockDomain===s.definition.clockDomain,'Duplicate, unordered or incompatible sample time');
  check(['valid','invalid','stale','missing','unavailable','disconnected','unknown','unverified'].includes(p.quality)&&(p.quality==='valid'?Number.isFinite(p.value):p.quality==='unverified'?(p.value===null||Number.isFinite(p.value)):p.value===null),'Invalid sample quality/value');
  previous=p.timestamp.timeMs;
 }
 return s;
}

export function deriveSeries(left,right,operator){
 const a=numericSeries(left),b=numericSeries(right);
 check(['add','subtract','ratio'].includes(operator),'Unsupported operation');
 check(a.definition.unit===b.definition.unit&&a.definition.clockDomain===b.definition.clockDomain&&['version','workspaceId','projectId','sessionGeneration','sessionId','providerId','mode'].every(k=>a.identity[k]===b.identity[k])&&['providerVersion','sourceRevision','artifactSha256','origin'].every(k=>a.provenance[k]===b.provenance[k]),'Incompatible source identity, unit or clock');
 const am=new Map(a.points.map(p=>[p.timestamp.timeMs,p])),bm=new Map(b.points.map(p=>[p.timestamp.timeMs,p]));
 const times=[...new Set([...am.keys(),...bm.keys()])].sort((x,y)=>x-y);
 check(times.length<=10000,'Derived series exceeds retained output budget');
 const points=times.map(timeMs=>{
  const l=am.get(timeMs),r=bm.get(timeMs);let value=null,quality='missing';
  if(l&&r){quality='invalid';if(l.quality==='valid'&&r.quality==='valid'){
   const v=operator==='add'?l.value+r.value:operator==='subtract'?l.value-r.value:r.value===0?NaN:l.value/r.value;
   if(Number.isFinite(v)){value=v;quality='valid';}
  }}
  return {timestamp:{clockDomain:a.definition.clockDomain,timeMs},quality,value,inputSequences:[l?.sequence??null,r?.sequence??null],inputQualities:[l?.quality??null,r?.quality??null]};
 });
 return {schema:'zarc-studio.derived-series/1',identity:copy(a.identity),provenance:copy(a.provenance),inputs:[copy(a.definition),copy(b.definition)],operator,unit:operator==='ratio'?'1':a.definition.unit,method:'exact same-domain timestamp join; no interpolation',points};
}

export function frequencySpectrum(series){
 const s=numericSeries(series),n=s.points.length;
 check(n>=4&&n<=8192&&(n&(n-1))===0,'FFT requires 4–8192 power-of-two samples');
 check(s.points.every(p=>p.quality==='valid'),'FFT requires only valid samples');
 const dt=s.points[1].timestamp.timeMs-s.points[0].timestamp.timeMs;
 check(dt>0&&s.points.every((p,i)=>i===0||p.timestamp.timeMs-s.points[i-1].timestamp.timeMs===dt),'FFT requires uniform sample intervals');
 const scale=s.points.reduce((m,p)=>Math.max(m,Math.abs(p.value)),0);
 const re=s.points.map(p=>scale===0?0:p.value/scale),im=Array(n).fill(0);
 for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j)[re[i],re[j]]=[re[j],re[i]];}
 for(let len=2;len<=n;len*=2){
  for(let i=0;i<n;i+=len)for(let j=0;j<len/2;j++){
   const k=i+j,l=k+len/2,angle=-2*Math.PI*j/len,c=Math.cos(angle),d=Math.sin(angle),rr=re[l]*c-im[l]*d,ii=re[l]*d+im[l]*c;
   re[l]=re[k]-rr;im[l]=im[k]-ii;re[k]+=rr;im[k]+=ii;
  }
 }
 const sampleRateHz=1000/dt,bins=Array.from({length:n/2+1},(_,k)=>{
  const amplitude=Math.hypot(re[k],im[k])/n*(k===0||k===n/2?1:2)*scale;
  check(Number.isFinite(amplitude),'FFT amplitude exceeds finite range');
  return {frequencyHz:k*sampleRateHz/n,amplitude};
 });
 return {schema:'zarc-studio.frequency-spectrum/1',identity:copy(s.identity),provenance:copy(s.provenance),definition:copy(s.definition),sampleCount:n,sampleRateHz,firstTimestampMs:s.points[0].timestamp.timeMs,lastTimestampMs:s.points[n-1].timestamp.timeMs,method:'rectangular window; one-sided peak amplitude; declared clock only',bins};
}

export function deriveMeasurement(record,leftKey,rightKey,operator){return deriveSeries(signalSeries(record,leftKey),signalSeries(record,rightKey),operator);}

export function measurementSpectrum(record,key){return frequencySpectrum(signalSeries(record,key));}

export function validateCalibration(dataset){
 const fields=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(x);
 const unit=x=>typeof x==='string'&&x.length>0&&x.length<=40&&!/[\u0000-\u001f]/.test(x);
 check(fields(dataset,['schema','datasetId','revision','parameters'])&&dataset.schema==='zarc-studio.offline-calibration/1'&&id(dataset.datasetId)&&Number.isSafeInteger(dataset.revision)&&dataset.revision>=1&&Array.isArray(dataset.parameters)&&dataset.parameters.length<=256,'Invalid offline calibration dataset');
 const seen=new Set();let count=0;
 for(const p of dataset.parameters){
  check(fields(p,['id','unit','min','max','axes','values'])&&id(p.id)&&!seen.has(p.id)&&unit(p.unit)&&Number.isFinite(p.min)&&Number.isFinite(p.max)&&p.min<=p.max&&Array.isArray(p.axes)&&p.axes.length<=2&&Array.isArray(p.values),'Invalid calibration parameter');
  seen.add(p.id);let size=1;
  for(const a of p.axes){
   check(fields(a,['unit','points'])&&unit(a.unit)&&Array.isArray(a.points)&&a.points.length>=2&&a.points.length<=128&&Array.from(a.points).every((v,i)=>Number.isFinite(v)&&(i===0||v>a.points[i-1])),'Invalid calibration axis');
   size*=a.points.length;
  }
  count+=size;
  check(count<=65536&&p.values.length===size&&Array.from(p.values).every(v=>Number.isFinite(v)&&v>=p.min&&v<=p.max),'Invalid calibration shape, range or dataset capacity');
 }
 return copy(dataset);
}

export function editCalibration(dataset,parameterId,index,value){
 const next=validateCalibration(dataset),p=next.parameters.find(x=>x.id===parameterId);
 check(p&&Number.isSafeInteger(index)&&index>=0&&index<p.values.length&&Number.isFinite(value)&&value>=p.min&&value<=p.max,'Unknown calibration cell or out-of-range value');
 if(p.values[index]===value)return next;
 check(next.revision<Number.MAX_SAFE_INTEGER,'Calibration revision exhausted');
 p.values[index]=value;next.revision++;
 return validateCalibration(next);
}

export function compareCalibration(left,right){
 const a=validateCalibration(left),b=validateCalibration(right);
 check(a.datasetId===b.datasetId&&a.parameters.length===b.parameters.length,'Incompatible dataset');
 const byId=new Map(b.parameters.map(p=>[p.id,p])),rows=[];
 for(const p of a.parameters){
  const q=byId.get(p.id);
  check(q&&p.unit===q.unit&&p.min===q.min&&p.max===q.max&&p.axes.length===q.axes.length&&p.axes.every((axis,i)=>axis.unit===q.axes[i].unit&&axis.points.length===q.axes[i].points.length&&axis.points.every((v,j)=>v===q.axes[i].points[j])),'Incompatible parameter definition');
  p.values.forEach((v,i)=>{if(v!==q.values[i])rows.push({parameterId:p.id,index:i,left:v,right:q.values[i],unit:p.unit});});
 }
 return {schema:'zarc-studio.offline-calibration-difference/1',datasetId:a.datasetId,leftRevision:a.revision,rightRevision:b.revision,rows};
}

function annotationReport(r,annotations=[]){
 check(Array.isArray(annotations)&&annotations.length<=1000,'Invalid annotation count');
 const bySequence=new Map(r.events.map(e=>[e.sequence,e])),ids=new Set();
 const notes=Array.from(annotations,n=>{
  check(n&&Object.keys(n).length===3&&typeof n.id==='string'&&/^[A-Za-z0-9_.-]{1,80}$/.test(n.id)&&!ids.has(n.id)&&Number.isSafeInteger(n.sequence)&&typeof n.text==='string'&&n.text.trim().length>0&&n.text.length<=500&&!/[\x00-\x1f\x7f]/.test(n.text),'Invalid or duplicate annotation');
  const event=bySequence.get(n.sequence);check(event,'Annotation requires retained event sequence');ids.add(n.id);
  return {id:n.id,sequence:n.sequence,text:n.text,timestamp:copy(event.timestamp)};
 });
 const counts=Object.fromEntries(['valid','invalid','stale','missing','unavailable','disconnected','unknown','unverified'].map(q=>[q,0]));
 const signals=new Map(r.catalog.map(d=>[signalKey(d),{definition:d,retainedSamples:0,qualityCounts:{...counts},min:null,max:null}]));
 const domains=new Map();let observations=0;
 for(const e of r.events){
  const domain=e.timestamp.clockDomain;
  if(!domains.has(domain))domains.set(domain,{clockDomain:domain,firstTimeMs:e.timestamp.timeMs,lastTimeMs:e.timestamp.timeMs,events:0});
  const span=domains.get(domain);span.lastTimeMs=e.timestamp.timeMs;span.events++;
  if(e.type!=='signal'){observations++;continue;}
  const item=signals.get(e.payload.signalKey);item.retainedSamples++;item.qualityCounts[e.payload.quality]++;
  if(e.payload.quality==='valid'&&typeof e.payload.value==='number'){
   const v=e.payload.value;item.min=item.min===null?v:Math.min(item.min,v);item.max=item.max===null?v:Math.max(item.max,v);
  }
 }
 return copy({schema:'zarc-studio.measurement-report/1',identity:r.identity,provenance:r.provenance,retainedEvents:r.events.length,retainedObservedEvents:observations,evictedEvents:r.dropped,evictedSignalSamples:r.droppedSignals,domains:[...domains.values()],signals:[...signals.values()],annotations:notes,interpretation:'Retained observation summary; annotations are user declarations, not measured events or approvals'});
}

export function measurementReport(record,annotations=[]){return annotationReport(importMeasurementJSON(exportMeasurementJSON(record)),annotations);}

export function calibrationTable(dataset,parameterId){
 const d=validateCalibration(dataset),p=d.parameters.find(x=>x.id===parameterId);
 check(p,'Unknown calibration parameter');
 const cols=p.axes.length===2?p.axes[1].points:[null];
 const rows=p.axes.length?p.axes[0].points:[null];
 return {datasetId:d.datasetId,revision:d.revision,parameterId:p.id,unit:p.unit,axes:p.axes,columns:cols,rows:rows.map((coordinate,i)=>({coordinate,cells:cols.map((column,j)=>({index:i*cols.length+j,coordinate:column,value:p.values[i*cols.length+j]}))}))};
}

export function createArchive({maxEvents=100000}={}){
 check(Number.isSafeInteger(maxEvents)&&maxEvents>=1&&maxEvents<=100000,'Invalid archive capacity');
 let meta=null,events=[],clocks=new Map();
 function append(record){
  const r=importMeasurementJSON(exportMeasurementJSON(record));
  const signature=JSON.stringify([r.identity,r.provenance,r.catalog]);
  check(meta===null||meta.signature===signature,'Archive identity/catalog mismatch');
  check(r.dropped<=events.length,'Archive missed retained events; cannot reconstruct');
  check(events.slice(0,r.dropped).filter(e=>e.type==='signal').length===r.droppedSignals,'Archive eviction accounting mismatch');
  check(r.dropped+r.events.length>=events.length,'Archive snapshot moved backwards');
  const next=events.slice(),nextClocks=new Map(clocks);
  for(const e of r.events){
   if(e.sequence<next.length){check(JSON.stringify(e)===JSON.stringify(next[e.sequence]),'Archive overlapping event changed');continue;}
   check(e.sequence===next.length&&next.length<maxEvents,'Archive capacity or sequence violation');
   const {clockDomain,timeMs}=e.timestamp;
   check(!nextClocks.has(clockDomain)||timeMs>=nextClocks.get(clockDomain),'Archive clock moved backwards');
   check(nextClocks.has(clockDomain)||nextClocks.size<64,'Archive clock-domain limit');
   nextClocks.set(clockDomain,timeMs);next.push(e);
  }
  if(meta===null)meta={signature,identity:r.identity,provenance:r.provenance,catalog:r.catalog};
  events=next;clocks=nextClocks;return events.length;
 }
 function page(offset=0,limit=1000){
  check(Number.isSafeInteger(offset)&&offset>=0&&offset<=events.length&&Number.isSafeInteger(limit)&&limit>=1&&limit<=10000,'Invalid archive page');
  return copy({schema:'zarc-studio.measurement-archive-page/1',identity:meta?.identity??null,provenance:meta?.provenance??null,catalog:meta?.catalog??[],offset,totalEvents:events.length,events:events.slice(offset,offset+limit)});
 }
 return Object.freeze({append,page,get length(){return events.length;}});
}

// Normalized geometry uses declared axes and limits; no interpolation.
export function calibrationGeometry(dataset,parameterId){
 const d=validateCalibration(dataset),p=d.parameters.find(x=>x.id===parameterId);
 check(p,'Unknown calibration parameter');
 const normalize=(v,lo,hi)=>{if(lo===hi)return .5;const span=hi-lo;if(Number.isFinite(span))return (v-lo)/span;const s=Math.max(Math.abs(lo),Math.abs(hi));return (v/s-lo/s)/(hi/s-lo/s);};
 const axis=p.axes.map(a=>a.points.map(v=>normalize(v,a.points[0],a.points.at(-1))));
 const points=[],lines=[];
 if(p.axes.length===0)points.push({index:0,x:.5,y:.5,z:normalize(p.values[0],p.min,p.max)});
 else if(p.axes.length===1){
  for(let i=0;i<axis[0].length;i++){points.push({index:i,x:axis[0][i],y:0,z:normalize(p.values[i],p.min,p.max)});if(i)lines.push([i-1,i]);}
 }else{
  const columns=axis[1].length;
  for(let i=0;i<axis[0].length;i++)for(let j=0;j<columns;j++){
   const k=i*columns+j;points.push({index:k,x:axis[0][i],y:axis[1][j],z:normalize(p.values[k],p.min,p.max)});
   if(i)lines.push([k-columns,k]);if(j)lines.push([k-1,k]);
  }
 }
 return {kind:['scalar','curve','surface'][p.axes.length],axes:copy(p.axes),unit:p.unit,min:p.min,max:p.max,points,lines};
}

/** A retained, domain-local historical cursor. No cross-clock conversion or interpolation. */
export function createMeasurementCursor(record){
 const r=importMeasurementJSON(exportMeasurementJSON(record)),domains=new Map(),series=new Map();
 for(const d of r.catalog){let keys=domains.get(d.clockDomain);if(!keys){keys=new Map();domains.set(d.clockDomain,keys);}keys.set(signalKey(d),d);}
 for(const e of r.events)if(e.type==='signal'){let points=series.get(e.payload.signalKey);if(!points){points=[];series.set(e.payload.signalKey,points);}points.push(e);}
 function latestAt(points,timeMs){let lo=0,hi=points.length;while(lo<hi){const mid=lo+Math.floor((hi-lo)/2);if(points[mid].timestamp.timeMs<=timeMs)lo=mid+1;else hi=mid;}return points[lo-1];}
 return function inspect(clockDomain,timeMs,keys=null){
  check(typeof clockDomain==='string'&&domains.has(clockDomain)&&Number.isSafeInteger(timeMs)&&timeMs>=0,'Invalid cursor clock or time');
  const byKey=domains.get(clockDomain),selected=keys===null?[...byKey.keys()]:keys;
  check(Array.isArray(selected)&&selected.length<=256&&new Set(selected).size===selected.length&&selected.every(k=>byKey.has(k)),'Unknown, duplicate or cross-clock cursor signal');
  return copy({schema:'zarc-studio.measurement-cursor/1',identity:r.identity,provenance:r.provenance,clockDomain,timeMs,evictedEvents:r.dropped,evictedSignalSamples:r.droppedSignals,signals:selected.map(key=>{
   const definition=byKey.get(key),e=latestAt(series.get(key)??[],timeMs);
   if(!e)return {key,definition,sequence:null,timestamp:null,quality:r.droppedSignals?'unknown':'missing',value:null};
   const quality=e.payload.quality==='valid'&&definition.staleAfterMs!==null&&timeMs-e.timestamp.timeMs>definition.staleAfterMs?'stale':e.payload.quality;
   return {key,definition,sequence:e.sequence,timestamp:e.timestamp,quality,value:quality==='valid'?e.payload.value:null};
  }),interpretation:'Latest retained observations at or before domain-local cursor; no inferred synchronization'});
 };
}
export function measurementCursor(record,clockDomain,timeMs,keys=null){return createMeasurementCursor(record)(clockDomain,timeMs,keys);}
/** Report missing positions only on an explicit caller-declared periodic grid.
 * Absence is not transport-loss evidence; the boundaries are the first/last retained samples. */
export function measurementCadence(record,key,periodMs){
 const r=importMeasurementJSON(exportMeasurementJSON(record)),s=signalSeries(r,key);
 check(Number.isSafeInteger(periodMs)&&periodMs>0,'Expected a positive safe integer period');
 const intervals=[];let missingPositions=0;
 for(let i=1;i<s.points.length;i++){
  const a=s.points[i-1],b=s.points[i],delta=b.timestamp.timeMs-a.timestamp.timeMs;
  check(delta>0&&delta%periodMs===0,'Duplicate or off-grid timestamp: cadence cannot be inferred');
  const absent=delta/periodMs-1;
  if(absent){missingPositions+=absent;check(Number.isSafeInteger(missingPositions),'Missing position count overflow');intervals.push({afterSequence:a.sequence,beforeSequence:b.sequence,afterTimeMs:a.timestamp.timeMs,beforeTimeMs:b.timestamp.timeMs,missingPositions:absent});}
 }
 return copy({schema:'zarc-studio.measurement-cadence/1',identity:r.identity,provenance:r.provenance,definition:s.definition,periodMs,retainedSamples:s.points.length,evictedEvents:r.dropped,evictedSignalSamples:r.droppedSignals,missingPositions,intervals,interpretation:'Caller-declared periodic grid, retained interior only; missing positions are not proven transport losses'});
}
export function filterMeasurement(record,key,{fromMs=0,toMs=Number.MAX_SAFE_INTEGER,quality=null}={}){
 const r=importMeasurementJSON(exportMeasurementJSON(record)),s=signalSeries(r,key);
 check(Number.isSafeInteger(fromMs)&&fromMs>=0&&Number.isSafeInteger(toMs)&&toMs>=fromMs&&(quality===null||['valid','invalid','stale','missing','unavailable','disconnected','unknown','unverified'].includes(quality)),'Invalid measurement filter');
 return copy({...s,points:s.points.filter(p=>p.timestamp.timeMs>=fromMs&&p.timestamp.timeMs<=toMs&&(quality===null||p.quality===quality)),filter:{fromMs,toMs,quality},retainedSamples:s.points.length,evictedEvents:r.dropped,evictedSignalSamples:r.droppedSignals});
}

// Bounded typed expression trees, never JavaScript, scripts or executable code.
// A/B are explicit aliases of admitted retained numeric signals. Only exact
// same-clock timestamps are joined; constants do not create new samples.
export function deriveExpression(left,right,expression){
 const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 const inputs=new Map(),used=new Set();let nodes=0;
 function input(alias){
  if(!inputs.has(alias))inputs.set(alias,numericSeries(alias==='A'?left:right));
  used.add(alias);return inputs.get(alias);
 }
 function compile(node,depth=0){
  check(depth<=8&&++nodes<=32,'Expression exceeds depth or node budget');
  if(exact(node,['signal'])){
   check(node.signal==='A'||node.signal==='B','Unknown signal alias');
   const alias=node.signal,s=input(alias);
   return {unit:s.definition.unit,tree:{signal:alias},run:values=>values[alias]};
  }
  if(exact(node,['constant'])){
   check(typeof node.constant==='number'&&Number.isFinite(node.constant),'Invalid dimensionless constant');
   const value=node.constant;return {unit:'1',tree:{constant:value},run:()=>value};
  }
  check(exact(node,['op','left','right'])&&['add','subtract','multiply','ratio'].includes(node.op),'Invalid expression operation');
  const op=node.op,a=compile(node.left,depth+1),b=compile(node.right,depth+1);
  let unit;
  if(op==='add'||op==='subtract'){check(a.unit===b.unit,'Addition and subtraction require identical declared units');unit=a.unit;}
  else if(op==='multiply'){check(a.unit==='1'||b.unit==='1','Multiplication requires a dimensionless operand');unit=a.unit==='1'?b.unit:a.unit;}
  else {check(a.unit===b.unit||b.unit==='1','Ratio requires identical units or a dimensionless denominator');unit=a.unit===b.unit?'1':a.unit;}
  return {unit,tree:{op,left:a.tree,right:b.tree},run:values=>{
   const l=a.run(values),r=b.run(values);if(!Number.isFinite(l)||!Number.isFinite(r))return NaN;
   return op==='add'?l+r:op==='subtract'?l-r:op==='multiply'?l*r:r===0?NaN:l/r;
  }};
 }
 const compiled=compile(expression);
 check(used.size>0,'Expression must reference a retained signal');
 const aliases=['A','B'].filter(a=>used.has(a)),first=inputs.get(aliases[0]);
 for(const alias of aliases){
  const s=inputs.get(alias);
  check(s.definition.clockDomain===first.definition.clockDomain&&['version','workspaceId','projectId','sessionGeneration','sessionId','providerId','mode'].every(k=>s.identity[k]===first.identity[k])&&['providerVersion','sourceRevision','artifactSha256','origin'].every(k=>s.provenance[k]===first.provenance[k]),'Incompatible source identity or clock');
 }
 const indexes=new Map(aliases.map(a=>[a,new Map(inputs.get(a).points.map(p=>[p.timestamp.timeMs,p]))]));
 const times=[...new Set(aliases.flatMap(a=>[...indexes.get(a).keys()]))].sort((a,b)=>a-b);
 check(times.length<=10000,'Derived expression exceeds retained output budget');
 const points=times.map(timeMs=>{
  const samples=aliases.map(a=>indexes.get(a).get(timeMs)),values=Object.create(null);
  let quality='missing',value=null;
  if(samples.every(Boolean)){
   quality='invalid';
   if(samples.every(s=>s.quality==='valid')){
    aliases.forEach((a,i)=>{values[a]=samples[i].value;});
    const v=compiled.run(values);if(Number.isFinite(v)){quality='valid';value=v;}
   }
  }
  return {timestamp:{clockDomain:first.definition.clockDomain,timeMs},quality,value,inputSequences:samples.map(s=>s?.sequence??null),inputQualities:samples.map(s=>s?.quality??null)};
 });
 return copy({schema:'zarc-studio.derived-expression/1',identity:first.identity,provenance:first.provenance,inputs:aliases.map(alias=>({alias,definition:inputs.get(alias).definition})),expression:compiled.tree,unit:compiled.unit,method:'bounded typed expression; exact same-domain timestamp join; no interpolation',points});
}
export function deriveMeasurementExpression(record,leftKey,rightKey,expression){
 // A single selected series may be reused by both aliases. The recording
 // adapters still enforce all admitted signal definitions and event metadata.
 const left=signalSeries(record,leftKey),right=leftKey===rightKey?left:signalSeries(record,rightKey);
 return deriveExpression(left,right,expression);
}

/* S03-17 multidimensional telemetry views (criteria shared with the section 30
 * view items). Declared criteria:
 * T1 Every dimension is an explicitly selected retained signal key from the
 *    recording catalog; no synthetic or invented dimension.
 * T2 Within one declared clock domain, selected dimensions are aligned onto a
 *    shared domain-local time grid; only exact same-domain timestamps join.
 * T3 No cross-domain synchronization is invented: panels are grouped by each
 *    series' own declared clockDomain and every timestamp stays domain-local.
 * T4 Invalid, missing, stale or unavailable samples remain explicit quality
 *    markers with a null value and are never interpolated into a value.
 * T5 Output is bounded: at most 8 dimensions, at most 256 grid positions per
 *    domain; the most recent retained positions are kept with an explicit
 *    truncation flag.
 * T6 Identity and provenance are carried through unchanged; this is a
 *    bounded read-only view model, not physical measurement or acceptance.
 */
export const TELEMETRY_VIEW_LIMITS=Object.freeze({maxDimensions:8,maxGridPoints:256,maxWindowMs:3600000});

export function multidimensionalTelemetryView(record,{dimensions,windowMs=null}={}){
 const r=importMeasurementJSON(exportMeasurementJSON(record));
 check(Array.isArray(dimensions)&&dimensions.length>0&&dimensions.length<=TELEMETRY_VIEW_LIMITS.maxDimensions&&new Set(dimensions).size===dimensions.length,'Select 1 to 8 unique retained signal keys');
 check(windowMs===null||windowMs===undefined||(Number.isSafeInteger(windowMs)&&windowMs>0&&windowMs<=TELEMETRY_VIEW_LIMITS.maxWindowMs),'Invalid bounded lookback window');
 let horizon=-1;
 for(const key of dimensions){const s=numericSeries(signalSeries(r,key));horizon=Math.max(horizon,s.points[s.points.length-1].timestamp.timeMs);}
 const windowMsEffective=windowMs??null;
 const floorTime=windowMsEffective===null?-1:Math.max(0,horizon-windowMsEffective+1);
 const panels=new Map(),latest=[];
 for(const key of dimensions){
  const s=numericSeries(signalSeries(r,key));
  const inWindow=floorTime===-1?s.points:s.points.filter(p=>p.timestamp.timeMs>=floorTime);
  let grid=panels.get(s.definition.clockDomain);
  if(!grid){grid={times:new Map(),keys:[]};panels.set(s.definition.clockDomain,grid);}
  if(!grid.keys.includes(key))grid.keys.push(key);
  for(const p of inWindow){
   let row=grid.times.get(p.timestamp.timeMs);
   if(!row){row={timeMs:p.timestamp.timeMs,samples:new Map()};grid.times.set(p.timestamp.timeMs,row);}
   row.samples.set(key,p);
  }
  const last=inWindow[inWindow.length-1];
  latest.push({signalKey:key,definition:copy(s.definition),latest:last?{sequence:last.sequence,timestamp:copy(last.timestamp),quality:last.quality,value:last.quality==='valid'?last.value:null}:null});
 }
 const panelList=[];
 for(const [clockDomain,grid] of panels){
  const times=[...grid.times.keys()].sort((a,b)=>a-b);
  const kept=times.length>TELEMETRY_VIEW_LIMITS.maxGridPoints?times.slice(times.length-TELEMETRY_VIEW_LIMITS.maxGridPoints):times;
  panelList.push({clockDomain,gridCount:times.length,truncated:times.length>kept.length,rows:kept.map(timeMs=>{
   const row=grid.times.get(timeMs);
   return {timeMs,samples:grid.keys.map(key=>{
    const p=row.samples.get(key);
    return p?{signalKey:key,sequence:p.sequence,quality:p.quality,value:p.quality==='valid'?p.value:null}:null;
   })};
  })});
 }
 return copy({schema:'zarc-studio.multidimensional-telemetry/1',identity:r.identity,provenance:r.provenance,dimensions:dimensions.map(key=>copy(signalSeries(r,key).definition)),windowMs:windowMsEffective,lookbackFloorMs:floorTime,panels:panelList,latest,interpretation:'Domain-local aligned grid panels per declared clock domain; cross-domain panels are juxtaposed only and no synchronization between domains is inferred; invalid samples stay explicit quality markers'});
}
