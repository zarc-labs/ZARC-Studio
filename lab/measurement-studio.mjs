/* SPDX-License-Identifier: MIT */
import {importMeasurementJSON,importMeasurementCSV,signalKey,signalSeries,measurementStatistics} from './measurement.mjs';
import {measurementReport,measurementSpectrum,deriveMeasurement,validateCalibration,editCalibration,calibrationTable,compareCalibration,createArchive,calibrationGeometry} from './measurement-analysis.mjs';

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
 function renderCalibrationGeometry(d,id){
  const g=calibrationGeometry(d,id),plot=$('calibration-plot');plot.replaceChildren();
  $('calibration-plot-description').textContent=g.kind+' · declared value range '+g.min+' to '+g.max+' '+g.unit+' · '+g.axes.map((a,i)=>'axis '+(i+1)+' '+a.points[0]+' to '+a.points.at(-1)+' '+a.unit).join(' · ')+' · wireframe connects admitted cells; no interpolation or physical model.';
  const svg=(tag,attrs)=>{const e=doc.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
  const angle=Number($('surface-angle').value);
  if(![0,45,90,135].includes(angle))throw Error('Unsupported surface view');
  const radians=angle*Math.PI/180;
  const project=p=>{
   if(g.kind!=='surface')return [20+280*p.x,180-160*p.z];
   const x=(p.x-.5)*Math.cos(radians)-(p.y-.5)*Math.sin(radians),y=(p.x-.5)*Math.sin(radians)+(p.y-.5)*Math.cos(radians);
   return [160+160*x,100+65*y-100*(p.z-.5)];
  };
  const points=g.points.map(project);
  if(points.length<=4096){
   for(const [a,b] of g.lines)plot.append(svg('line',{x1:points[a][0],y1:points[a][1],x2:points[b][0],y2:points[b][1],stroke:'currentColor','stroke-width':.7}));
   for(const [i,p] of points.entries()){const dot=svg('circle',{cx:p[0],cy:p[1],r:points.length>512?.8:2,fill:'currentColor'}),detail=svg('title',{});detail.textContent='Cell '+i;dot.append(detail);plot.append(dot);}
  }else{
   // Bounded presentation: select real grid lines, not invented interpolated samples.
   const columns=g.axes[1].points.length,rows=g.axes[0].points.length,step=Math.ceil(Math.max(rows,columns)/32);
   for(const [a,b] of g.lines){const row=Math.floor(a/columns),column=a%columns;
    if((b-a===1&&(row%step===0||row===rows-1))||(b-a===columns&&(column%step===0||column===columns-1)))plot.append(svg('line',{x1:points[a][0],y1:points[a][1],x2:points[b][0],y2:points[b][1],stroke:'currentColor','stroke-width':.7}));
   }
   $('calibration-plot-description').textContent+=' Bounded wireframe shows selected actual rows and columns; table retains all values.';
  }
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
  renderCalibrationGeometry(d,id);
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
 $('open-calibration').onclick=run(async()=>{const f=await file($('calibration-file'),2000000);if(disposed)return;dataset=validateCalibration(JSON.parse(f.data));originalDataset=validateCalibration(dataset);select($('parameter-select'),dataset.parameters.map(p=>[p.id,p.id]));$('cell-page').value='0';$('calibration-table').replaceChildren();$('calibration-plot').replaceChildren();$('calibration-plot-description').textContent='';$('calibration-description').textContent='Empty offline dataset';if(dataset.parameters.length)renderCalibration();status('Opened offline calibration dataset; no live target connection.');});
 $('parameter-select').onchange=run(()=>{$('cell-page').value='0';renderCalibration();});
 $('cell-page').onchange=run(renderCalibration);
 $('surface-angle').onchange=run(()=>renderCalibrationGeometry(needDataset(),$('parameter-select').value));
 $('edit-cell').onclick=run(()=>{const index=$('cell-index').value,value=$('cell-value').value;if(!/^\d+$/.test(index)||!value.trim())throw Error('Enter a cell index and numeric value');dataset=editCalibration(needDataset(),$('parameter-select').value,Number(index),Number(value));renderCalibration();status('Offline revision '+dataset.revision+'; no target write or approval.');});
 $('calibration-diff').onclick=run(()=>show(compareCalibration(originalDataset,needDataset())));
 $('calibration-export').onclick=run(()=>download('zarc-offline-calibration.json',needDataset()));
 return Object.freeze({dispose(){disposed=true;record=null;dataset=null;originalDataset=null;notes=[];archive=createArchive();for(const e of root.querySelectorAll('button,select,input')){e.onclick=null;e.onchange=null;e.disabled=true;}}});
}
