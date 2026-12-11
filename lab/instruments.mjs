/* SPDX-License-Identifier: MIT */
import {signalKey,groupSignals,eventTimeline} from './measurement.mjs';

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
