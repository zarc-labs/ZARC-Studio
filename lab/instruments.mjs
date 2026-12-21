/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {signalKey,groupSignals,eventTimeline,signalSeries} from './measurement.mjs';

// Mountable read-only panel. Host owns subscription and session switching.
// Every refresh uses one explicit clock domain; no inferred runtime metrics.
export function mountInstrumentation(root,session){
 const doc=root.ownerDocument;
 const node=(tag,content)=>{const e=doc.createElement(tag);if(content!==undefined)e.textContent=String(content);return e;};
 const svg=(tag,attrs)=>{const e=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
 let group=null,disposed=false;
 function refresh(clock){
  if(disposed)throw Error('Instrumentation disposed');
  const record=session.export(),rows=session.monitor(clock);
  const keys=group??rows.map(x=>signalKey(x.definition));
  groupSignals(record,keys);
  const fragment=doc.createDocumentFragment();
  fragment.append(node('h2','Measurements'),node('p',JSON.stringify({identity:record.identity,provenance:record.provenance,clockDomain:clock.clockDomain,nowMs:clock.nowMs,droppedEvents:record.dropped,droppedSignalSamples:record.droppedSignals})));
  const selected=rows.filter(x=>keys.includes(signalKey(x.definition)));
  fragment.append(node('p','Showing up to 64 selected signals and 256 retained samples/events per view; export preserves all retained events.'));
  const seriesByKey=new Map();
  for(const e of record.events)if(e.type==='signal'&&e.timestamp.clockDomain===clock.clockDomain){const a=seriesByKey.get(e.payload.signalKey)??[];a.push({sequence:e.sequence,timestamp:e.timestamp,quality:e.payload.quality,value:e.payload.value});seriesByKey.set(e.payload.signalKey,a);}
  for(const row of selected.slice(0,64)){
   const d=row.definition,section=node('section');
   section.append(node('h3',d.namespace+' / '+d.localId+' / '+d.sourceId),node('p',row.quality==='valid'?String(row.value)+' '+d.unit:row.quality+' — no displayed value'),node('p',JSON.stringify({definition:d,timestamp:row.timestamp,sequence:row.sequence,retained:row.retained,quality:row.quality})));
   if(row.quality==='valid'&&typeof row.value==='number'&&d.min!==null&&d.max!==null&&d.max>d.min){
    const gauge=node('meter');gauge.min=d.min;gauge.max=d.max;gauge.value=row.value;gauge.setAttribute('aria-label',d.localId+' '+d.unit);section.append(gauge);
   }
   const series=(seriesByKey.get(signalKey(d))??[]).slice(-256);
   const good=series.filter(p=>p.quality==='valid'&&typeof p.value==='number');
   if(good.length){
    const start=series[0].timestamp.timeMs,end=series.at(-1).timestamp.timeMs;
    const min=Math.min(...good.map(p=>p.value)),max=Math.max(...good.map(p=>p.value));
    const plot=svg('svg',{viewBox:'0 0 320 100',width:'320',height:'100',role:'img','aria-label':d.localId+' sampled values '+d.unit+'; sampled trend, explicit invalid samples break the line'});
    let segment=[];
    const flush=()=>{if(segment.length>1)plot.append(svg('polyline',{points:segment.join(' '),fill:'none',stroke:'currentColor'}));segment=[];};
    for(const p of series){
     if(p.quality!=='valid'||typeof p.value!=='number'){flush();continue;}
     const x=end===start?160:10+300*((p.timestamp.timeMs-start)/(end-start));
     const y=max===min?50:90-80*((p.value-min)/(max-min));
     if(!Number.isFinite(x)||!Number.isFinite(y)){flush();continue;}
     segment.push(x+','+y);
     const dot=svg('circle',{cx:x,cy:y,r:2,fill:'currentColor'});
     const detail=svg('title',{});detail.textContent=JSON.stringify(p);dot.append(detail);plot.append(dot);
    }
    flush();section.append(plot,node('p',start+'–'+end+' ms; observed range '+min+'–'+max+' '+d.unit));
   }
   fragment.append(section);
  }
  fragment.append(node('h2','Communication and runtime events'));
  const table=node('table'),head=node('tr');
  for(const h of ['Sequence','Time (ms)','Kind','Source','Event','Sender','Receiver','Channel','Quality','Observation'])head.append(node('th',h));table.append(head);
  for(const {event:e} of eventTimeline(record,clock.clockDomain).filter(x=>x.event.type!=='signal').slice(-256)){
   const p=e.payload,tr=node('tr');
   for(const value of [e.sequence,e.timestamp.timeMs,p.kind,p.sourceId,p.eventId,p.sender,p.receiver,p.channel,p.quality,p.label])tr.append(node('td',value??'unavailable'));
   table.append(tr);
  }
  fragment.append(table);root.replaceChildren(fragment);
 }
 return Object.freeze({refresh,setGroup(keys){group=keys===null?null:groupSignals(session.export(),keys).map(signalKey);},dispose(){disposed=true;root.replaceChildren();}});
}

/* Mission §30 measurement view surfaces: bounded, read-only view models over a
   retained measurement recording. Every surface draws retained samples only;
   an invalid, missing or stale sample stays an explicit quality marker with a
   null value and is never interpolated into a drawn point. No surface claims
   physical measurement, live execution authority, calibration or acceptance. */
export const MEASUREMENT_VIEW_LIMITS=Object.freeze({maxAxes:8,maxLanes:16,maxTiles:64,maxPoints:256,maxWindowMs:3600000});
export const MEASUREMENT_VIEWS=Object.freeze(['multi-axis','oscilloscope','digital','numeric','gauge']);
const VIEW_SCOPE='HISTORICAL_RETAINED_SAMPLES';
const check=(ok,message)=>{if(!ok)throw new TypeError(message);};
const counter=value=>Number.isSafeInteger(value)&&value>=0;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const boundedInteger=(value,name,min,max)=>{check(counter(value)&&value>=min&&value<=max,'Invalid '+name);return value;};
const domainOf=value=>{check(typeof value==='string'&&value.length>0&&value.length<=96&&!/[\x00-\x1f\x7f]/.test(value),'Invalid clock domain');return value;};
const keyList=(keys,max,name)=>{check(Array.isArray(keys)&&keys.length>0&&keys.length<=max,'Select 1 to '+max+' '+name);check(new Set(keys).size===keys.length,'Duplicate '+name+' selection');return keys.slice();};
function windowRange(window){
 if(window===null||window===undefined)return null;
 check(Array.isArray(window)&&window.length===2&&window.every(counter)&&window[0]<=window[1],'Invalid ordered nonnegative sample window');
 return [window[0],window[1]];
}
function samplesFor(record,key,{clockDomain=null,type=null,window=null}={}){
 const series=signalSeries(record,key),definition=series.definition;
 check(clockDomain===null||definition.clockDomain===clockDomain,'Signal is not in the selected clock domain');
 check(type===null||definition.type===type,'Signal type does not match this view surface');
 const range=windowRange(window);
 const points=range?series.points.filter(p=>p.timestamp.timeMs>=range[0]&&p.timestamp.timeMs<=range[1]):series.points.slice();
 return {definition,points};
}
function boundPoints(points,maxPoints){
 const drawn=points.length>maxPoints?points.slice(points.length-maxPoints):points.slice();
 return {points:drawn.map(p=>({sequence:p.sequence,timeMs:p.timestamp.timeMs,value:p.quality==='valid'?p.value:null,quality:p.quality})),
  sampleCount:points.length,drawnCount:drawn.length,truncated:points.length>drawn.length,
  validCount:points.filter(p=>p.quality==='valid').length};
}
function numericScale(points){
 const valid=points.filter(p=>p.quality==='valid'&&finite(p.value));
 if(!valid.length)return null;
 return [Math.min(...valid.map(p=>p.value)),Math.max(...valid.map(p=>p.value))];
}
const NUMERIC=['number','integer'];
const viewMeta=record=>({schema:null,scope:VIEW_SCOPE,identity:record.identity,provenance:record.provenance,acceptance:'NOT RUN'});

// S30-03 multiple axes: one independent vertical scale per numeric signal over
// a shared source-time range. No cross-axis normalization is invented.
export function multiAxisView(record,{clockDomain,keys,window=null,maxPoints=MEASUREMENT_VIEW_LIMITS.maxPoints}={}){
 domainOf(clockDomain);
 boundedInteger(maxPoints,'maxPoints',8,MEASUREMENT_VIEW_LIMITS.maxPoints);
 const selected=keyList(keys,MEASUREMENT_VIEW_LIMITS.maxAxes,'numeric signals');
 const axes=selected.map(key=>{
  const {definition,points}=samplesFor(record,key,{clockDomain,window});
  check(NUMERIC.includes(definition.type),'Multi-axis view requires numeric signals');
  const bound=boundPoints(points,maxPoints);
  return {signalKey:key,definition,unit:definition.unit,type:definition.type,scale:numericScale(bound.points),...bound};
 });
 return {...viewMeta(record),schema:'zarc-studio.measurement-view/multi-axis/1',view:'multi-axis',clockDomain,window:windowRange(window),axes,
  note:'Independent vertical scale per axis over one shared source-time range; invalid samples break every line and are never interpolated.'};
}

// S30-04 oscilloscope: time-domain scrolling trace over retained samples with
// an explicit anchor and time base. The anchor is a retained sample time or a
// caller-declared clock value; nothing is extrapolated beyond the recording.
export function oscilloscopeView(record,{key,windowMs,anchorMs=null,maxPoints=MEASUREMENT_VIEW_LIMITS.maxPoints}={}){
 boundedInteger(windowMs,'windowMs',1,MEASUREMENT_VIEW_LIMITS.maxWindowMs);
 boundedInteger(maxPoints,'maxPoints',8,MEASUREMENT_VIEW_LIMITS.maxPoints);
 const {definition,points}=samplesFor(record,key);
 check(NUMERIC.includes(definition.type),'Oscilloscope view requires a numeric signal');
 check(anchorMs===null||counter(anchorMs),'Invalid anchor time');
 const last=points.at(-1)?.timestamp.timeMs??null;
 const anchor=anchorMs===null?last:anchorMs;
 check(anchor!==null,'No retained samples to anchor the trace');
 const start=anchor-windowMs;
 const bound=boundPoints(points.filter(p=>p.timestamp.timeMs>=start&&p.timestamp.timeMs<=anchor),maxPoints);
 return {...viewMeta(record),schema:'zarc-studio.measurement-view/oscilloscope/1',view:'oscilloscope',definition,unit:definition.unit,
  scale:numericScale(bound.points),anchorMs:anchor,anchorFromRetainedSample:anchorMs===null,
  timeBase:{startMs:start,endMs:anchor,spanMs:windowMs},verticalDivisions:4,horizontalDivisions:10,...bound,
  note:'Scrolling time-domain trace over retained samples; the anchor is the last retained sample time unless the caller declares one.'};
}

// S30-05 digital signal: logic-analyser style lanes over boolean channels.
// Only admitted boolean values become a level; every other quality is an
// explicit unknown marker that resets edge detection.
export function digitalView(record,{keys,clockDomain=null,windowMs=null,anchorMs=null,maxPoints=MEASUREMENT_VIEW_LIMITS.maxPoints}={}){
 boundedInteger(maxPoints,'maxPoints',8,MEASUREMENT_VIEW_LIMITS.maxPoints);
 const selected=keyList(keys,MEASUREMENT_VIEW_LIMITS.maxLanes,'digital channels');
 let range=null;
 if(windowMs!==null){
  boundedInteger(windowMs,'windowMs',1,MEASUREMENT_VIEW_LIMITS.maxWindowMs);
  check(counter(anchorMs)||anchorMs===null,'Invalid anchor time');
  const last=record.events.map(e=>e.timestamp.timeMs).reduce((m,v)=>Math.max(m,v),0);
  range=[(anchorMs??last)-windowMs,anchorMs??last];
 }
 const lanes=selected.map(key=>{
  const {definition,points}=samplesFor(record,key,{clockDomain,type:'boolean',window:range});
  const bound=boundPoints(points,maxPoints);
  const transitions=[];let previous=null;
  for(const point of bound.points){
   if(point.quality!=='valid'||typeof point.value!=='boolean'){transitions.push({timeMs:point.timeMs,value:null,quality:point.quality});previous=null;continue;}
   if(previous===null||previous!==point.value)transitions.push({timeMs:point.timeMs,value:point.value,quality:point.quality});
   previous=point.value;
  }
  return {signalKey:key,definition,unit:definition.unit,transitions,
   highCount:bound.points.filter(p=>p.quality==='valid'&&p.value===true).length,
   lowCount:bound.points.filter(p=>p.quality==='valid'&&p.value===false).length,
   unknownCount:bound.points.filter(p=>p.quality!=='valid'||typeof p.value!=='boolean').length,...bound};
 });
 return {...viewMeta(record),schema:'zarc-studio.measurement-view/digital/1',view:'digital',clockDomain,window:range,lanes,
  note:'Logic-analyser lanes over admitted boolean channels; unknown or non-valid samples are explicit markers, never a drawn level.'};
}

// S30-06 numeric indicator: bounded value tiles over the latest retained
// sample of each signal, with the explicit missing/stale/disconnected rules.
export function numericView(record,{keys,clockDomain,nowMs,connected=true}={}){
 domainOf(clockDomain);
 boundedInteger(nowMs,'nowMs',0,Number.MAX_SAFE_INTEGER);
 check(typeof connected==='boolean','Explicit connection state required');
 const selected=keyList(keys,MEASUREMENT_VIEW_LIMITS.maxTiles,'signals');
 const tiles=selected.map(key=>{
  const {definition,points}=samplesFor(record,key,{clockDomain});
  const last=points.at(-1)??null;
  // Stale honours the same quality gate as lab/measurement.mjs monitor()/inspect():
 // only a 'valid' latest sample can go stale; a non-valid sample keeps its own quality.
 const stale=last!==null&&last.quality==='valid'&&definition.staleAfterMs!==null&&nowMs-last.timestamp.timeMs>definition.staleAfterMs;
  const quality=!connected?'disconnected':!last?'missing':stale?'stale':last.quality;
  const value=quality==='valid'?last.value:null;
  return {signalKey:key,localId:definition.localId,sourceId:definition.sourceId,unit:definition.unit,type:definition.type,
   value,quality,stale,timestampMs:last?.timestamp.timeMs??null,sequence:last?.sequence??null,
   declaredRange:definition.min!==null&&definition.max!==null?[definition.min,definition.max]:null,
   inRange:value===null||definition.min===null||definition.max===null?null:value>=definition.min&&value<=definition.max};
 });
 return {...viewMeta(record),schema:'zarc-studio.measurement-view/numeric/1',view:'numeric',clockDomain,nowMs,connected,tiles,
  note:'Value tiles over the latest retained sample per signal; a tile never shows a value it does not hold.'};
}

// S30-07 gauge: bounded needle/bar gauge over one numeric signal. The scale is
// the declared range when admitted, otherwise the observed range, and the view
// says which basis it used; an out-of-range value is reported, never clamped
// into a plausible needle position without saying so.
export function gaugeView(record,{key,clockDomain,nowMs,connected=true}={}){
 domainOf(clockDomain);
 boundedInteger(nowMs,'nowMs',0,Number.MAX_SAFE_INTEGER);
 check(typeof connected==='boolean','Explicit connection state required');
 const {definition,points}=samplesFor(record,key,{clockDomain});
 check(NUMERIC.includes(definition.type),'Gauge view requires a numeric signal');
 const last=points.at(-1)??null;
 // Stale honours the same quality gate as lab/measurement.mjs monitor()/inspect():
 // only a 'valid' latest sample can go stale; a non-valid sample keeps its own quality.
 const stale=last!==null&&last.quality==='valid'&&definition.staleAfterMs!==null&&nowMs-last.timestamp.timeMs>definition.staleAfterMs;
 const quality=!connected?'disconnected':!last?'missing':stale?'stale':last.quality;
 const value=quality==='valid'&&finite(last.value)?last.value:null;
 const declared=definition.min!==null&&definition.max!==null&&definition.max>definition.min;
 const observed=numericScale(points.filter(p=>p.quality==='valid'&&finite(p.value)));
 const scale=declared?[definition.min,definition.max]:observed;
 const basis=declared?'declared-range':observed?'observed-range':'none';
 let fraction=null,status='no-value';
 if(value!==null&&scale){
  fraction=Math.min(1,Math.max(0,(value-scale[0])/(scale[1]-scale[0]||1)));
  status=declared?(value<definition.min?'below-range':value>definition.max?'above-range':'in-range'):'unscaled';
 }
 return {...viewMeta(record),schema:'zarc-studio.measurement-view/gauge/1',view:'gauge',definition,unit:definition.unit,
  value,quality,stale,timestampMs:last?.timestamp.timeMs??null,sequence:last?.sequence??null,scale,scaleBasis:basis,fraction,status,
  note:'Needle/bar gauge over the latest retained sample; the scale basis is declared or observed and an out-of-range value is reported explicitly.'};
}

// Mountable DOM rendering of the five surfaces. The host owns the recording,
// the selected clock domain and the signal selection; this only draws them.
export function renderMeasurementViews(root,record,options={}){
 const doc=root.ownerDocument;
 const view=MEASUREMENT_VIEWS.includes(options.view)?options.view:'multi-axis';
 const node=(tag,content)=>{const e=doc.createElement(tag);if(content!==undefined)e.textContent=String(content);return e;};
 const svg=(tag,attrs)=>{const e=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
 const fragment=doc.createDocumentFragment();
 const heading=node('h2',view+' view');
 const status=node('p','hint');
 fragment.append(heading,status);
 const trace=(points,scale,label)=>{
  const plot=svg('svg',{viewBox:'0 0 320 100',width:'320',height:'100',role:'img','aria-label':label});
  const [lo,hi]=scale??[0,1];
  const times=points.map(p=>p.timeMs).filter(Number.isFinite);
  const start=times.length?Math.min(...times):0,end=times.length?Math.max(...times):1;
  let segment=[];
  const flush=()=>{if(segment.length>1)plot.append(svg('polyline',{points:segment.join(' '),fill:'none',stroke:'currentColor'}));segment=[];};
  for(const p of points){
   if(p.quality!=='valid'||!finite(p.value)){flush();continue;}
   const x=end===start?160:10+300*((p.timeMs-start)/(end-start));
   const y=hi===lo?50:90-80*((p.value-lo)/(hi-lo));
   if(!Number.isFinite(x)||!Number.isFinite(y)){flush();continue;}
   segment.push(x+','+y);
  }
  flush();
  return plot;
 };
 if(view==='multi-axis'){
  const model=multiAxisView(record,{clockDomain:options.clockDomain,keys:options.keys,window:options.window??null,maxPoints:options.maxPoints??MEASUREMENT_VIEW_LIMITS.maxPoints});
  status.textContent=model.axes.length+' axes · '+model.clockDomain+' · shared source-time range; independent vertical scales.';
  for(const axis of model.axes){
   const section=node('section'),title=node('h3',axis.definition.localId+' / '+axis.definition.sourceId);
   section.append(title,trace(axis.points,axis.scale,title.textContent+' sampled values '+axis.unit),
    node('p',(axis.scale?axis.scale[0]+' – '+axis.scale[1]+' '+axis.unit:'no valid samples')+' · '+axis.validCount+' valid of '+axis.sampleCount+' retained'+(axis.truncated?' · most recent '+axis.drawnCount+' drawn':'')));
   fragment.append(section);
  }
 }else if(view==='oscilloscope'){
  const model=oscilloscopeView(record,{key:options.key,windowMs:options.windowMs??10000,anchorMs:options.anchorMs??null,maxPoints:options.maxPoints??MEASUREMENT_VIEW_LIMITS.maxPoints});
  status.textContent=model.definition.localId+' · '+model.unit+' · time base '+model.timeBase.startMs+' – '+model.timeBase.endMs+' ms (span '+model.timeBase.spanMs+' ms).';
  const section=node('section');
  section.append(node('h3',model.definition.localId+' / '+model.definition.sourceId),trace(model.points,model.scale,'Oscilloscope trace of '+model.definition.localId),
   node('p',(model.scale?model.scale[0]+' – '+model.scale[1]+' '+model.unit:'no valid samples')+' · '+model.validCount+' valid of '+model.sampleCount+' retained samples in the window'));
  fragment.append(section);
 }else if(view==='digital'){
  const model=digitalView(record,{keys:options.keys,clockDomain:options.clockDomain??null,windowMs:options.windowMs??null,anchorMs:options.anchorMs??null,maxPoints:options.maxPoints??MEASUREMENT_VIEW_LIMITS.maxPoints});
  status.textContent=model.lanes.length+' lanes · '+model.lanes.reduce((n,l)=>n+l.transitions.length,0)+' admitted level changes.';
  for(const lane of model.lanes){
   const section=node('section'),title=node('h3',lane.definition.localId+' / '+lane.definition.sourceId);
   const plot=svg('svg',{viewBox:'0 0 320 60',width:'320',height:'60',role:'img','aria-label':title.textContent+' digital levels'});
   const times=lane.points.map(p=>p.timeMs).filter(Number.isFinite);
   const start=times.length?Math.min(...times):0,end=times.length?Math.max(...times):1;
   let previous=null;
   for(const p of lane.points){
    const level=p.quality==='valid'&&typeof p.value==='boolean'?(p.value?46:14):null;
    const x=end===start?160:10+300*((p.timeMs-start)/(end-start));
    if(level!==null&&previous!==null&&Number.isFinite(x))plot.append(svg('line',{x1:previous.x,y1:previous.level,x2:x,y2:level,stroke:'currentColor'}));
    previous=level===null||!Number.isFinite(x)?null:{x,level};
   }
   section.append(title,plot,node('p',lane.highCount+' high · '+lane.lowCount+' low · '+lane.unknownCount+' unknown of '+lane.sampleCount+' retained samples'));
   fragment.append(section);
  }
 }else if(view==='numeric'){
  const model=numericView(record,{keys:options.keys,clockDomain:options.clockDomain,nowMs:options.nowMs??0,connected:options.connected??true});
  status.textContent=model.tiles.length+' tiles · '+model.clockDomain+' at '+model.nowMs+' ms · latest retained sample per signal.';
  const table=node('table'),head=node('tr');
  for(const h of ['Signal','Value','Unit','Quality','Source time (ms)','Declared range'])head.append(node('th',h));
  table.append(head);
  for(const tile of model.tiles){
   const row=node('tr');
   for(const value of [tile.localId+' / '+tile.sourceId,tile.value??'no displayed value',tile.unit,tile.quality,tile.timestampMs??'unavailable',tile.declaredRange?tile.declaredRange[0]+' – '+tile.declaredRange[1]:'undeclared'])row.append(node('td',value));
   table.append(row);
  }
  fragment.append(table);
 }else{
  const model=gaugeView(record,{key:options.key,clockDomain:options.clockDomain,nowMs:options.nowMs??0,connected:options.connected??true});
  status.textContent=model.definition.localId+' · '+(model.value??'no displayed value')+' '+model.unit+' · '+model.quality+' · scale basis '+model.scaleBasis+' · '+model.status+'.';
  const section=node('section');
  const plot=svg('svg',{viewBox:'0 0 320 80',width:'320',height:'80',role:'img','aria-label':'Gauge for '+model.definition.localId+' in '+model.unit});
  plot.append(svg('rect',{x:10,y:30,width:300,height:20,fill:'none',stroke:'currentColor'}));
  if(model.fraction!==null)plot.append(svg('line',{x1:10+300*model.fraction,y1:26,x2:10+300*model.fraction,y2:54,stroke:'currentColor'}));
  section.append(node('h3',model.definition.localId+' / '+model.definition.sourceId),plot,
   node('p',model.scale?model.scale[0]+' – '+model.scale[1]+' '+model.unit+' ('+model.scaleBasis+')':'no scale available'));
  fragment.append(section);
 }
 root.replaceChildren(fragment);
 return {view,status:status.textContent};
}

/* S03-16 user-composed dashboard layer: a declarative panel composition bound
   to declared measurement signal sources. Composition is validated data; a
   panel whose declared keys are absent from the recording catalog is reported
   unbound with its reason — nothing is invented, and the composition never
   introduces a data source the recording does not declare. */
export const DASHBOARD_SCHEMA='zarc-studio.dashboard-composition/1';
export const DASHBOARD_LIMITS=Object.freeze({maxPanels:16,maxTitleChars:120,maxIdChars:64,maxKeys:MEASUREMENT_VIEW_LIMITS.maxAxes});
const DASHBOARD_ID=/^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const CLOCK_DOMAIN_PATTERN=/^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const PANEL_OPTIONS=Object.freeze({
 'multi-axis':Object.freeze(['window','maxPoints']),
 oscilloscope:Object.freeze(['windowMs','anchorMs','maxPoints']),
 digital:Object.freeze(['windowMs','anchorMs','maxPoints']),
 numeric:Object.freeze(['nowMs','connected']),
 gauge:Object.freeze(['nowMs','connected'])
});
const SINGLE_KEY_VIEWS=Object.freeze(['oscilloscope','gauge']);

function isSignalKey(x){
 if(typeof x!=='string'||x.length>512)return false;
 try{const parsed=JSON.parse(x);return Array.isArray(parsed)&&parsed.length===5&&parsed.every(v=>typeof v==='string'||typeof v==='number');}catch{return false;}
}

export function composeDashboard(composition){
 if(!composition||typeof composition!=='object'||Array.isArray(composition))throw Error('Invalid dashboard composition');
 if(composition.version!==1)throw Error('Unsupported dashboard composition version');
 const name=typeof composition.name==='string'?composition.name.trim():'';
 if(!name||name.length>DASHBOARD_LIMITS.maxTitleChars)throw Error('Dashboard name must be 1-'+DASHBOARD_LIMITS.maxTitleChars+' characters');
 if(!Array.isArray(composition.panels)||!composition.panels.length||composition.panels.length>DASHBOARD_LIMITS.maxPanels)throw Error('Dashboard requires 1-'+DASHBOARD_LIMITS.maxPanels+' panels');
 const seen=new Set();
 const panels=composition.panels.map(panel=>{
  if(!panel||typeof panel!=='object'||Array.isArray(panel))throw Error('Invalid dashboard panel');
  const admitted=['id','title','view','source','options'];
  for(const key of Object.keys(panel))if(!admitted.includes(key))throw Error('Unsupported dashboard panel field: '+key);
  if(!DASHBOARD_ID.test(panel.id??''))throw Error('Invalid dashboard panel id');
  if(seen.has(panel.id))throw Error('Duplicate dashboard panel id: '+panel.id);
  seen.add(panel.id);
  const title=typeof panel.title==='string'?panel.title.trim():'';
  if(!title||title.length>DASHBOARD_LIMITS.maxTitleChars)throw Error('Panel title must be 1-'+DASHBOARD_LIMITS.maxTitleChars+' characters');
  if(!MEASUREMENT_VIEWS.includes(panel.view))throw Error('Unknown dashboard panel view: '+panel.view);
  const source=panel.source;
  if(!source||typeof source!=='object'||Array.isArray(source))throw Error('Panel requires a declared source');
  for(const key of Object.keys(source))if(!['clockDomain','keys','key'].includes(key))throw Error('Unsupported panel source field: '+key);
  const clockDomain=source.clockDomain??null;
  if(clockDomain!==null&&(typeof clockDomain!=='string'||clockDomain.length>96||!CLOCK_DOMAIN_PATTERN.test(clockDomain)))throw Error('Invalid panel clock domain');
  let key=null,keys=null;
  if(SINGLE_KEY_VIEWS.includes(panel.view)){
   if(source.key!==undefined&&!isSignalKey(source.key))throw Error('Panel source key is not a signal key');
   if(source.keys!==undefined)throw Error('Single-signal views refuse a keys array');
   key=source.key??null;
   if(key===null)throw Error('Single-signal views require a declared source key');
  }else{
   if(!Array.isArray(source.keys)||!source.keys.length||source.keys.length>DASHBOARD_LIMITS.maxKeys)throw Error('Panel requires 1-'+DASHBOARD_LIMITS.maxKeys+' declared signal keys');
   if(source.key!==undefined)throw Error('Multi-signal views refuse a single key');
   keys=[...source.keys];
   for(const k of keys)if(!isSignalKey(k))throw Error('Panel source key is not a signal key');
   if(new Set(keys).size!==keys.length)throw Error('Duplicate declared signal keys');
  }
  const options=panel.options??{};
  if(!options||typeof options!=='object'||Array.isArray(options))throw Error('Invalid panel options');
  const allowed=PANEL_OPTIONS[panel.view];
  for(const opt of Object.keys(options))if(!allowed.includes(opt))throw Error('Unsupported panel option for view '+panel.view+': '+opt);
  const normalizedOptions={};
  for(const [opt,value] of Object.entries(options)){
   if(opt==='connected'){if(typeof value!=='boolean')throw Error('Panel option connected must be boolean');normalizedOptions.connected=value;}
   else if(opt==='maxPoints'){if(!Number.isInteger(value)||value<1||value>MEASUREMENT_VIEW_LIMITS.maxPoints)throw Error('Panel option maxPoints outside admitted bounds');normalizedOptions.maxPoints=value;}
   else if(opt==='window'){if(value!==null&&(typeof value!=='number'||!Number.isFinite(value)||value<0))throw Error('Panel option window must be null or a finite number');normalizedOptions.window=value;}
   else if(opt==='anchorMs'){if(value!==null&&(typeof value!=='number'||!Number.isFinite(value)||value<0))throw Error('Panel option anchorMs must be null or a finite number');normalizedOptions.anchorMs=value;}
   else if(typeof value!=='number'||!Number.isFinite(value)||value<0)throw Error('Panel option '+opt+' must be a finite number');
   else normalizedOptions[opt]=value;
  }
  return Object.freeze({id:panel.id,title,view:panel.view,source:Object.freeze({clockDomain,keys:keys?Object.freeze(keys):null,key}),options:Object.freeze(normalizedOptions)});
 });
 return Object.freeze({schema:DASHBOARD_SCHEMA,name,panels:Object.freeze(panels)});
}

export function dashboardPlan(composition,record){
 const doc=composeDashboard(composition);
 if(!record||!Array.isArray(record.catalog))throw Error('Dashboard plan requires a measurement recording');
 const catalogKeys=new Set(record.catalog.map(signalKey));
 const panels=doc.panels.map(panel=>{
  const declared=panel.source.keys??(panel.source.key===null?[]:[panel.source.key]);
  const missing=declared.filter(k=>!catalogKeys.has(k));
  if(missing.length)return Object.freeze({id:panel.id,title:panel.title,view:panel.view,source:panel.source,status:'unbound',reason:'declared signal keys are not in the recording catalog: '+missing.join(', ')});
  const viewOptions={clockDomain:panel.source.clockDomain,...panel.options};
  if(panel.source.key!==null)viewOptions.key=panel.source.key;
  if(panel.source.keys!==null)viewOptions.keys=panel.source.keys;
  const model=panel.view==='multi-axis'?multiAxisView(record,viewOptions)
   :panel.view==='oscilloscope'?oscilloscopeView(record,viewOptions)
   :panel.view==='digital'?digitalView(record,viewOptions)
   :panel.view==='numeric'?numericView(record,viewOptions)
   :gaugeView(record,viewOptions);
  const summary=panel.view==='multi-axis'?model.axes.length+' axes over '+model.clockDomain
   :panel.view==='oscilloscope'?model.definition.localId+' · '+model.validCount+' valid of '+model.sampleCount+' samples'
   :panel.view==='digital'?model.lanes.length+' lanes · '+model.lanes.reduce((n,l)=>n+l.transitions.length,0)+' admitted level changes'
   :panel.view==='numeric'?model.tiles.length+' tiles at '+model.nowMs+' ms'
   :model.definition.localId+' · '+(model.value??'no displayed value')+' '+model.unit+' · '+model.quality;
  return Object.freeze({id:panel.id,title:panel.title,view:panel.view,source:panel.source,status:'bound',summary,model});
 });
 return Object.freeze({schema:DASHBOARD_SCHEMA,name:doc.name,panelCount:panels.length,boundCount:panels.filter(p=>p.status==='bound').length,panels});
}

export function renderDashboard(root,record,composition){
 const doc=root.ownerDocument;
 const plan=dashboardPlan(composition,record);
 const node=(tag,content)=>{const e=doc.createElement(tag);if(content!==undefined)e.textContent=String(content);return e;};
 const fragment=doc.createDocumentFragment();
 fragment.append(node('h2',plan.name));
 for(const panel of plan.panels){
  const section=node('section');
  section.append(node('h3',panel.title));
  if(panel.status==='unbound'){
   section.append(node('p','unbound: '+panel.reason));
  }else{
   section.append(node('p',panel.view+' · '+panel.summary));
   const panelRoot=node('div');
   panelRoot.ownerDocument=doc;
   renderMeasurementViews(panelRoot,record,{view:panel.view,...(panel.source.key!==null?{key:panel.source.key}:{}),...(panel.source.keys!==null?{keys:panel.source.keys}:{}),clockDomain:panel.source.clockDomain,...panel.options});
   section.append(panelRoot);
  }
  fragment.append(section);
 }
 root.replaceChildren(fragment);
 return {schema:DASHBOARD_SCHEMA,name:plan.name,panelCount:plan.panelCount,boundCount:plan.boundCount};
}

