/* SPDX-License-Identifier: MIT */
import {importMeasurementJSON,importMeasurementCSV,signalKey,signalSeries,measurementStatistics} from './measurement.mjs';
import {measurementReport,measurementSpectrum,deriveMeasurement,validateCalibration,editCalibration,calibrationTable,compareCalibration,createArchive} from './measurement-analysis.mjs';

export function mountMeasurementStudio(root){
 const doc=root.ownerDocument, $=id=>root.querySelector('#'+id);
 let record=null,dataset=null,originalDataset=null,notes=[],archive=createArchive(),disposed=false;
 const status=message=>{$('studio-status').textContent=message;};
 const text=(tag,value)=>{const e=doc.createElement(tag);e.textContent=String(value);return e;};
 const run=fn=>async()=>{if(disposed)return;try{await fn();}catch(e){if(!disposed)status('Refused: '+e.message);}};
 const select=(element,items)=>element.replaceChildren(...items.map(([value,label])=>{const option=text('option',label);option.value=value;return option;}));
 const download=(name,value)=>{const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=doc.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 const file=async(element,max)=>{const f=element.files?.[0];if(!f||f.size>max)throw Error('Choose a bounded local file');return {name:f.name,data:await f.text()};};
 const show=value=>{$('analysis-result').textContent=JSON.stringify(value,null,2);};
 const needRecord=()=>{if(!record)throw Error('Open a measurement recording first');return record;};
 const needDataset=()=>{if(!dataset)throw Error('Open an offline calibration dataset first');return dataset;};
 function renderSignal(){
  const r=needRecord(),key=$('signal-select').value,series=signalSeries(r,key);
  const pts=series.points.slice(-256),table=$('sample-table'),body=doc.createElement('tbody');
  for(const p of pts){const row=doc.createElement('tr');for(const v of [p.sequence,p.timestamp.timeMs,p.quality,p.quality==='valid'?p.value:'—'])row.append(text('td',v));body.append(row);}
  table.replaceChildren(body);
  $('signal-description').textContent=series.definition.clockDomain+' · '+series.definition.unit+' · '+series.points.length+' retained samples; latest 256 shown. Invalid and unverified values are not plotted.';
  const plot=$('signal-plot');plot.replaceChildren();
  const valid=pts.filter(p=>p.quality==='valid'&&typeof p.value==='number');
  if(!valid.length)return;
  const min=Math.min(...valid.map(p=>p.value)),max=Math.max(...valid.map(p=>p.value)),t0=pts[0].timestamp.timeMs,t1=pts.at(-1).timestamp.timeMs;
  const scale=Math.max(Math.abs(min),Math.abs(max),1),lo=min/scale,hi=max/scale;
  const svg=(tag,attrs)=>{const e=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
  let segment=[];
  const flush=()=>{if(segment.length>1)plot.append(svg('polyline',{points:segment.join(' '),fill:'none',stroke:'currentColor'}));segment=[];};
  for(const p of pts){if(p.quality!=='valid'||typeof p.value!=='number'){flush();continue;}
   const x=t1===t0?160:10+300*(p.timestamp.timeMs-t0)/(t1-t0),y=hi===lo?50:90-80*(p.value/scale-lo)/(hi-lo);
   segment.push(x+','+y);plot.append(svg('circle',{cx:x,cy:y,r:2,fill:'currentColor'}));
  }
  flush();
 }
 function renderCalibration(){
  const d=needDataset(),id=$('parameter-select').value,t=calibrationTable(d,id),p=d.parameters.find(x=>x.id===id);
  $('calibration-description').textContent=d.datasetId+' · revision '+d.revision+' · '+p.unit+' · range '+p.min+' to '+p.max+' · '+p.values.length+' cells · offline only';
  const page=Number($('cell-page').value);if(!Number.isSafeInteger(page)||page<0||page>=Math.max(1,Math.ceil(p.values.length/128)))throw Error('Cell page outside range');
  const body=doc.createElement('tbody');
  for(const row of t.rows)for(const cell of row.cells){
   if(cell.index<page*128||cell.index>=(page+1)*128)continue;
   const tr=doc.createElement('tr');for(const value of [cell.index,row.coordinate??'—',cell.coordinate??'—',cell.value])tr.append(text('td',value));body.append(tr);
  }
  $('calibration-table').replaceChildren(body);$('cell-page').max=String(Math.max(0,Math.ceil(p.values.length/128)-1));
 }
 $('open-record').onclick=run(async()=>{
  const f=await file($('record-file'),16000000);if(disposed)return;
  const next=f.name.toLowerCase().endsWith('.csv')?importMeasurementCSV(f.data):importMeasurementJSON(f.data);
  record=next;notes=[];const defs=record.catalog.map(d=>[signalKey(d),d.localId+' / '+d.sourceId+' / '+d.clockDomain]);
  select($('signal-select'),defs);select($('second-signal'),defs);$('analysis-result').textContent='';
  $('sample-table').replaceChildren();$('signal-plot').replaceChildren();$('signal-description').textContent='';
  if(defs.length)renderSignal();status('Opened canonical recording; source provenance is declared, not independently authenticated.');
 });
 $('signal-select').onchange=run(renderSignal);
 $('stats').onclick=run(()=>show(measurementStatistics(needRecord(),$('signal-select').value)));
 $('fft').onclick=run(()=>show(measurementSpectrum(needRecord(),$('signal-select').value)));
 $('derive').onclick=run(()=>show(deriveMeasurement(needRecord(),$('signal-select').value,$('second-signal').value,$('operator').value)));
 $('annotate').onclick=run(()=>{const seq=$('note-sequence').value;if(!/^\d+$/.test(seq))throw Error('Enter a nonnegative event sequence');const next=[...notes,{id:'note-'+(notes.length+1),sequence:Number(seq),text:$('note-text').value}];const report=measurementReport(needRecord(),next);notes=next;show(report);status('Annotation attached to retained event; not an observed event.');});
 $('report').onclick=run(()=>show(measurementReport(needRecord(),notes)));
 $('report-export').onclick=run(()=>download('zarc-measurement-report.json',measurementReport(needRecord(),notes)));
 $('archive-append').onclick=run(()=>{const count=archive.append(needRecord());status('Archive holds '+count+' contiguous events in memory; no durable file yet.');});
 $('archive-reset').onclick=run(()=>{archive=createArchive();status('Offline archive cleared.');});
 $('archive-page').onclick=run(()=>{const offset=$('archive-offset').value;if(!/^\d+$/.test(offset))throw Error('Enter a nonnegative archive offset');download('zarc-archive-page.json',archive.page(Number(offset)));});
 $('open-calibration').onclick=run(async()=>{const f=await file($('calibration-file'),2000000);if(disposed)return;dataset=validateCalibration(JSON.parse(f.data));originalDataset=validateCalibration(dataset);select($('parameter-select'),dataset.parameters.map(p=>[p.id,p.id]));$('cell-page').value='0';$('calibration-table').replaceChildren();$('calibration-description').textContent='Empty offline dataset';if(dataset.parameters.length)renderCalibration();status('Opened offline calibration dataset; no live target connection.');});
 $('parameter-select').onchange=run(()=>{$('cell-page').value='0';renderCalibration();});
 $('cell-page').onchange=run(renderCalibration);
 $('edit-cell').onclick=run(()=>{const index=$('cell-index').value,value=$('cell-value').value;if(!/^\d+$/.test(index)||!value.trim())throw Error('Enter a cell index and numeric value');dataset=editCalibration(needDataset(),$('parameter-select').value,Number(index),Number(value));renderCalibration();status('Offline revision '+dataset.revision+'; no target write or approval.');});
 $('calibration-diff').onclick=run(()=>show(compareCalibration(originalDataset,needDataset())));
 $('calibration-export').onclick=run(()=>download('zarc-offline-calibration.json',needDataset()));
 return Object.freeze({dispose(){disposed=true;record=null;dataset=null;originalDataset=null;notes=[];archive=createArchive();for(const e of root.querySelectorAll('button,select,input')){e.onclick=null;e.onchange=null;e.disabled=true;}}});
}
