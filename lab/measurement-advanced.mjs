/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Measurement environment extensions (mission §30 gaps): histograms, scatter,
// signal filtering, thresholds, event markers, data synchronization, session
// comparison, overlay against simulation results and bucketed aggregation for
// large retained time series. All functions operate on admitted bounded
// recordings only; no interpolation across clock domains, no fabricated
// samples, and every product states its method.
import {signalSeries,measurementStatistics,importMeasurementJSON,exportMeasurementJSON} from './measurement.mjs';

const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const copy=value=>JSON.parse(JSON.stringify(value));
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const OPERATORS=Object.freeze(['above','below','at-or-above','at-or-below']);
const QUALITIES=Object.freeze(['valid','invalid','stale','missing','unavailable','disconnected','unknown','unverified']);

function numericSeriesOf(record,key){
 const series=signalSeries(record,key);
 check(['number','integer'].includes(series.definition.type),'Expected a numeric signal');
 return series;
}
function validPoints(series){return series.points.filter(p=>p.quality==='valid'&&finite(p.value));}

// Histogram over valid retained samples. Equal-width bins across the observed
// range; the boundary value closes the last bin. min===max yields one bin.
export function measurementHistogram(record,key,{binCount=16}={}){
 const series=numericSeriesOf(record,key);
 check(Number.isSafeInteger(binCount)&&binCount>=2&&binCount<=64,'Invalid histogram bin count');
 const values=validPoints(series).map(p=>p.value);
 check(values.length<=10000,'Histogram exceeds the retained sample budget');
 if(!values.length)return copy({schema:'zarc-studio.measurement-histogram/1',definition:series.definition,identity:series.identity,provenance:series.provenance,binCount,binEdges:[],bins:[],validSamples:0,interpretation:'No valid retained samples; no histogram invented'});
 const min=Math.min(...values),max=Math.max(...values);
 if(min===max)return copy({schema:'zarc-studio.measurement-histogram/1',definition:series.definition,identity:series.identity,provenance:series.provenance,binCount:1,binEdges:[min,max],bins:[{index:0,from:min,to:max,count:values.length}],validSamples:values.length,interpretation:'Single-bin histogram; all valid samples identical'});
 const width=(max-min)/binCount;
 const edges=Array.from({length:binCount+1},(_,i)=>i===binCount?max:min+width*i);
 const bins=Array.from({length:binCount},(_,i)=>({index:i,from:edges[i],to:edges[i+1],count:0}));
 for(const value of values){
  const index=Math.min(binCount-1,Math.max(0,Math.floor((value-min)/width)));
  bins[index].count++;
 }
 return copy({schema:'zarc-studio.measurement-histogram/1',definition:series.definition,identity:series.identity,provenance:series.provenance,binCount,binEdges:edges,bins,validSamples:values.length,interpretation:'Equal-width histogram over valid retained samples; boundary value closes the last bin'});
}

// Scatter of two signals joined on exact same-domain timestamps. No pairing
// across unequal timestamps and no interpolation.
export function measurementScatter(record,leftKey,rightKey,{maxPoints=10000}={}){
 const left=numericSeriesOf(record,leftKey),right=numericSeriesOf(record,rightKey);
 check(left.definition.clockDomain===right.definition.clockDomain&&left.definition.unit===right.definition.unit,'Scatter requires a common clock domain and declared unit');
 const rightMap=new Map(right.points.map(p=>[p.timestamp.timeMs,p]));
 const points=[];
 for(const lp of left.points){
  const rp=rightMap.get(lp.timestamp.timeMs);
  if(lp.quality==='valid'&&rp&&rp.quality==='valid'&&finite(lp.value)&&finite(rp.value)){
   points.push({timeMs:lp.timestamp.timeMs,x:lp.value,y:rp.value,leftSequence:lp.sequence,rightSequence:rp.sequence});
   check(points.length<=maxPoints,'Scatter exceeds the retained point budget');
  }
 }
 return copy({schema:'zarc-studio.measurement-scatter/1',definition:left.definition,identity:left.identity,provenance:left.provenance,points,count:points.length,method:'exact same-domain timestamp join; no interpolation',interpretation:'Retained valid pairs only'});
}

// Moving-average filter over a uniformly sampled numeric series. Only valid
// samples contribute; a window touching a non-valid sample yields null with
// quality 'invalid' rather than a filled value. Window size is bounded.
export function filterSeries(series,{kind='moving-average',window=5}={}){
 check(series&&series.definition&&Array.isArray(series.points),'Expected an admitted numeric series');
 check(['number','integer'].includes(series.definition.type),'Expected a numeric signal');
 check(kind==='moving-average','Only the moving-average filter is admitted');
 check(Number.isSafeInteger(window)&&window>=1&&window<=255,'Invalid filter window');
 const points=series.points;
 if(points.length>1){
  const dt=points[1].timestamp.timeMs-points[0].timestamp.timeMs;
  check(dt>0&&points.every((p,i)=>i===0||p.timestamp.timeMs-points[i-1].timestamp.timeMs===dt),'Filter requires uniform sample intervals');
 }
 const half=Math.floor(window/2);
 const filtered=points.map((point,index)=>{
  if(point.quality!=='valid'||!finite(point.value))return {...copy(point),value:null,quality:'invalid',filtered:true};
  const from=Math.max(0,index-half),to=Math.min(points.length-1,index+half);
  let sum=0,count=0;
  for(let i=from;i<=to;i++){
   const candidate=points[i];
   if(candidate.quality==='valid'&&finite(candidate.value)){sum+=candidate.value;count++;}
  }
  check(count>0,'Filter window contains no valid sample');
  return {...copy(point),value:sum/count,quality:'valid',filtered:true};
 });
 return copy({schema:'zarc-studio.filtered-series/1',definition:copy(series.definition),identity:copy(series.identity),provenance:copy(series.provenance),filter:{kind,window},points:filtered,interpretation:'Moving average over valid samples; non-valid windows are marked invalid, never filled'});
}

// Threshold crossings over valid retained samples. Deterministic: a crossing
// is reported when a valid sample first satisfies the operator against the
// previous valid sample (or the limit for level operators).
export function thresholdCrossings(record,key,{thresholds}={}){
 const series=numericSeriesOf(record,key);
 check(Array.isArray(thresholds)&&thresholds.length>=1&&thresholds.length<=32&&thresholds.every(t=>t&&Object.keys(t).length===3&&typeof t.id==='string'&&/^[A-Za-z0-9_.-]{1,64}$/.test(t.id)&&finite(t.limit)&&OPERATORS.includes(t.operator))&&new Set(thresholds.map(t=>t.id)).size===thresholds.length,'Invalid threshold set');
 const points=validPoints(series);
 const crossings=[];
 for(const threshold of thresholds){
  let previous=null,everHit=false;
  for(const point of points){
   const hit=threshold.operator==='above'?point.value>threshold.limit:threshold.operator==='below'?point.value<threshold.limit:threshold.operator==='at-or-above'?point.value>=threshold.limit:point.value<=threshold.limit;
   if(hit&&!(previous&&previous.hit)){
    crossings.push({thresholdId:threshold.id,limit:threshold.limit,operator:threshold.operator,sequence:point.sequence,timeMs:point.timestamp.timeMs,value:point.value,direction:everHit?'re-entered':'entered'});
   }
   if(hit)everHit=true;
   previous={hit};
  }
 }
 crossings.sort((a,b)=>a.timeMs-b.timeMs||a.sequence-b.sequence);
 return copy({schema:'zarc-studio.threshold-crossings/1',definition:series.definition,identity:series.identity,provenance:series.provenance,thresholds:copy(thresholds),crossings,validSamples:points.length,interpretation:'Crossings over valid retained samples; no sample between retained points is inferred'});
}

// Event markers anchored to a recording clock domain. Markers are user
// declarations; they never invent samples and never cross clock domains.
export function measurementEventMarkers(record,markers){
 const r=importMeasurementJSON(exportMeasurementJSON(record));
 check(Array.isArray(markers)&&markers.length>=1&&markers.length<=1000&&markers.every(m=>m&&Object.keys(m).length===4&&typeof m.id==='string'&&/^[A-Za-z0-9_.-]{1,64}$/.test(m.id)&&typeof m.label==='string'&&m.label.length>0&&m.label.length<=200&&Number.isSafeInteger(m.timeMs)&&m.timeMs>=0),'Invalid event marker');
 check(new Set(markers.map(m=>m.id)).size===markers.length,'Duplicate event marker id');
 const clockDomains=new Set(r.events.map(e=>e.timestamp.clockDomain));
 for(const m of markers)check(typeof m.clockDomain==='string'&&clockDomains.has(m.clockDomain),'Marker clock domain absent from the recording');
 const sorted=[...markers].sort((a,b)=>a.clockDomain===b.clockDomain?a.timeMs-b.timeMs:a.clockDomain<b.clockDomain?-1:1);
 return copy({schema:'zarc-studio.measurement-event-markers/1',markers:sorted.map(m=>({id:m.id,label:m.label,clockDomain:m.clockDomain,timeMs:m.timeMs,declared:true})),interpretation:'Caller-declared markers over retained clock domains; no inferred synchronization'});
}

// Data synchronization report: per-signal retained coverage relative to an
// anchor signal in the SAME clock domain. No resampling, no cross-domain
// conversion; gaps are reported, never filled.
export function synchronizeSignals(record,keys,anchorKey){
 const r=importMeasurementJSON(exportMeasurementJSON(record));
 check(Array.isArray(keys)&&keys.length>=1&&keys.length<=256&&new Set(keys).size===keys.length&&keys.includes(anchorKey),'Invalid synchronization signal set');
 const series=new Map(keys.map(key=>{
  const s=signalSeries(r,key);
  return [key,{key,clockDomain:s.definition.clockDomain,points:validPoints(s)}];
 }));
 const anchor=series.get(anchorKey);
 check(anchor.points.length>0,'Anchor signal has no valid retained samples');
 const anchorFirst=anchor.points[0].timestamp.timeMs,anchorLast=anchor.points.at(-1).timestamp.timeMs;
 const rows=keys.map(key=>{
  const s=series.get(key);
  check(s.clockDomain===anchor.clockDomain,'Synchronization is limited to one clock domain; cross-domain alignment is refused');
  const times=s.points.map(p=>p.timestamp.timeMs);
  return {key,clockDomain:s.clockDomain,validSamples:s.points.length,firstTimeMs:times[0]??null,lastTimeMs:times.at(-1)??null,offsetFromAnchorMs:times.length?times[0]-anchorFirst:null,spanMs:times.length?times.at(-1)-times[0]:0,withinAnchorSpan:times.length?times[0]>=anchorFirst&&times.at(-1)<=anchorLast:false};
 });
 return copy({schema:'zarc-studio.measurement-synchronization/1',anchorKey,anchorFirstTimeMs:anchorFirst,anchorLastTimeMs:anchorLast,rows,method:'retained-sample coverage report; no resampling or interpolation',interpretation:'Same-domain coverage only; a gap is a gap and is never filled'});
}

// Comparison between measurement sessions: summary statistics of one signal in
// two recordings. The caller must attest that elapsed clock origins are
// comparable; deltas are exact and unaligned rows are reported as null.
export function compareSessionSummaries(left,right,key,{aligned=false,note=''}={}){
 check(aligned===true&&typeof note==='string'&&note.length>0&&note.length<=500,'Session comparison requires an explicit clock-alignment attestation');
 const a=measurementStatistics(left,key),b=measurementStatistics(right,key);
 check(a.definition.clockDomain===b.definition.clockDomain&&a.definition.unit===b.definition.unit,'Incompatible comparison scope');
 const delta=(x,y)=>finite(x)&&finite(y)?y-x:null;
 return copy({schema:'zarc-studio.measurement-session-comparison/1',alignment:'caller-declared comparable elapsed origin; not independently verified',note,
  left:{statistics:a},right:{statistics:b},
  deltas:{min:delta(a.min,b.min),max:delta(a.max,b.max),mean:delta(a.mean,b.mean),rms:delta(a.rms,b.rms),populationStdDev:delta(a.populationStdDev,b.populationStdDev)},
  interpretation:'Summary comparison of retained valid samples; not a timestamp-aligned join'});
}

// Overlay comparison of a measurement recording against simulation results for
// one signal. Exact same-domain timestamp join; cross-class rows keep both
// identities visible and never merge quality.
export function overlayAgainstSimulation(measurementRecord,simulationRecord,key,{clockAligned=false,note=''}={}){
 check(clockAligned===true&&typeof note==='string'&&note.length>0&&note.length<=500,'Overlay requires an explicit clock-alignment attestation and note');
 const measured=numericSeriesOf(measurementRecord,key),simulated=numericSeriesOf(simulationRecord,key);
 check(measured.definition.clockDomain===simulated.definition.clockDomain&&measured.definition.unit===simulated.definition.unit&&measured.identity.workspaceId===simulated.identity.workspaceId&&measured.identity.projectId===simulated.identity.projectId,'Overlay requires a common clock domain, unit and project scope');
 const simMap=new Map(simulated.points.map(p=>[p.timestamp.timeMs,p]));
 const rows=[];const deltas=[];
 for(const point of measured.points){
  const counterpart=simMap.get(point.timestamp.timeMs)??null;
  const bothValid=point.quality==='valid'&&counterpart&&counterpart.quality==='valid'&&finite(point.value)&&finite(counterpart.value);
  const delta=bothValid?point.value-counterpart.value:null;
  if(bothValid)deltas.push(Math.abs(delta));
  rows.push({timeMs:point.timestamp.timeMs,measuredValue:point.quality==='valid'?point.value:null,measuredQuality:point.quality,simulatedValue:counterpart&&counterpart.quality==='valid'?counterpart.value:null,simulatedQuality:counterpart?.quality??null,delta});
 }
 check(rows.length<=10000,'Overlay exceeds the retained row budget');
 const meanAbsoluteDelta=deltas.length?deltas.reduce((sum,d)=>sum+d,0)/deltas.length:null;
 return copy({schema:'zarc-studio.measurement-simulation-overlay/1',
  measured:{identity:measured.identity,provenance:measured.provenance},simulated:{identity:simulated.identity,provenance:simulated.provenance},
  alignment:'caller-declared comparable elapsed origin; not independently verified',note,
  rows,summary:{joinedRows:rows.length,comparedRows:deltas.length,meanAbsoluteDelta,maxAbsoluteDelta:deltas.length?Math.max(...deltas):null},
  method:'exact same-domain timestamp join; no interpolation',
  interpretation:'Recorded/measured against simulated results; the two information classes stay distinct in every row'});
}

// Bucketed aggregation index over a large retained series. Buckets partition
// the retained time span; per bucket: count, min, max, mean of valid samples,
// quality counts and first/last sequences. This is an index for inspection,
// never a resample of the underlying stream.
export function aggregateTimeSeries(record,key,{bucketCount=64}={}){
 const series=numericSeriesOf(record,key);
 check(Number.isSafeInteger(bucketCount)&&bucketCount>=2&&bucketCount<=256,'Invalid bucket count');
 const points=series.points;
 check(points.length>0,'Aggregation requires retained samples');
 const first=points[0].timestamp.timeMs,last=points.at(-1).timestamp.timeMs;
 const span=last-first;
 const bucketMs=span===0?1:Math.max(1,Math.ceil((span+1)/bucketCount));
 const buckets=new Map();
 const qualityCounts=Object.fromEntries(QUALITIES.map(q=>[q,0]));
 for(const point of points){
  qualityCounts[point.quality]++;
  const index=span===0?0:Math.min(bucketCount-1,Math.floor((point.timestamp.timeMs-first)/bucketMs));
  if(!buckets.has(index))buckets.set(index,{index,fromMs:first+index*bucketMs,toMs:first+(index+1)*bucketMs,count:0,validCount:0,min:null,max:null,sum:0,mean:null,firstSequence:point.sequence,lastSequence:point.sequence});
  const bucket=buckets.get(index);
  bucket.count++;bucket.lastSequence=point.sequence;
  if(point.quality==='valid'&&finite(point.value)){
   bucket.validCount++;bucket.sum+=point.value;
   bucket.min=bucket.min===null?point.value:Math.min(bucket.min,point.value);
   bucket.max=bucket.max===null?point.value:Math.max(bucket.max,point.value);
  }
 }
 const rows=[...buckets.values()].map(bucket=>({...bucket,mean:bucket.validCount?bucket.sum/bucket.validCount:null}));
 const result=copy({schema:'zarc-studio.measurement-aggregation/1',definition:series.definition,identity:series.identity,provenance:series.provenance,
  bucketCount,bucketMs,firstTimeMs:first,lastTimeMs:last,retainedSamples:points.length,qualityCounts,buckets:rows,
  method:'fixed-width time buckets over retained samples; mean over valid samples only',
  interpretation:'Aggregation index for large retained series; not a resample and never fills gaps'});
 // Bucket lookup is a documented arithmetic rule, not stored behaviour.
 result.bucketForTimeMs=timeMs=>{check(Number.isSafeInteger(timeMs),'Invalid bucket query time');return span===0?0:Math.min(bucketCount-1,Math.max(0,Math.floor((timeMs-first)/bucketMs)));};
 return result;
}