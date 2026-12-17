// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Local analysis and annotations over admitted immutable recording snapshots. */
import {signalKey,signalSeries} from '../lab/measurement.mjs';
import {measurementReport} from '../lab/measurement-analysis.mjs';
import {accessibleSamplePage,createRetainedSeriesCache} from './analysis.mjs';
const json=x=>JSON.stringify(x,null,2);
// A display layout is not a recording or evidence admission. Compare the exact
// declared identity, provenance and signal metadata against the loaded catalog.
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const equal=(a,b)=>{if(a===b)return true;if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equal(v,b[i]));if(!plain(a)||!plain(b))return false;const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));};
const layoutKeys=['schema','identity','provenance','clockDomain','window','tracks','scope','acceptance'];
export function admitTrackLayout(layout,record,clock){
 if(!record||!plain(layout)||Object.keys(layout).length!==layoutKeys.length||!layoutKeys.every(k=>Object.hasOwn(layout,k))||layout.schema!=='zarc.studio.measurement-track-layout/1'||layout.scope!=='HISTORICAL_DISPLAY_LAYOUT'||layout.acceptance!=='NOT RUN')throw Error('Invalid historical track layout');
 if(!equal(layout.identity,record.identity)||!equal(layout.provenance,record.provenance))throw Error('Track layout does not match the loaded recording identity and provenance');
 if(typeof clock!=='string'||layout.clockDomain!==clock)throw Error('Select the layout source clock before importing');
 const range=layout.window;
 if(!Array.isArray(range)||range.length!==2||range.some(x=>!Number.isSafeInteger(x)||x<0)||range[0]>range[1])throw Error('Invalid ordered nonnegative source-time window');
 if(!Array.isArray(layout.tracks)||layout.tracks.length<1||layout.tracks.length>6)throw Error('Select one to six numeric tracks');
 const catalog=new Map(record.catalog.filter(d=>d.clockDomain===clock&&['number','integer'].includes(d.type)).map(d=>[signalKey(d),d]));
 const keys=[];
 for(const d of layout.tracks){
  if(!plain(d))throw Error('Invalid track definition');
  const key=signalKey(d);
  if(!catalog.has(key)||!equal(d,catalog.get(key))||keys.includes(key))throw Error('Track definition differs from the loaded numeric catalog or is duplicated');
  keys.push(key);
 }
 return {tracks:keys,window:range.slice()};
}

export function mountMeasurementTools($,{table,button,guard,download,onFile,chart,notify,redraw,applyRange,t,displayNumber}){
 let record=null,annotations=[],dirty=false,tracks=[],domain=null,windowRange=null,cursors=[],trackCache=createRetainedSeriesCache(signalSeries,6),samplePages=new Map(),pageRange='',layoutKey=null,renderedLanes=[];
 function renderAnnotations(){const report=record?measurementReport(record,annotations):null;table($('annotationRows'),['Sequence','Source clock','Time (ms)','User annotation','Action'],(report?.annotations??[]).map(n=>[n.sequence,n.timestamp.clockDomain,n.timestamp.timeMs,n.text,button(t('remove'),()=>{annotations=annotations.filter(x=>x.id!==n.id);dirty=true;renderAnnotations();})]));$('annotationStatus').textContent=record?annotations.length+' user annotations'+(dirty?' · not exported':'')+' · retained events only':t('noRecording');for(const id of ['annotationSequence','annotationText','annotationAdd','annotationExport','annotationImport'])$(id).disabled=!record||record.events.length===0;}
 function rebuildTracks(){const defs=(record?.catalog??[]).filter(d=>d.clockDomain===domain&&['number','integer'].includes(d.type));const select=$('trackSignals'),keys=defs.map(signalKey);tracks=tracks.filter(k=>keys.includes(k));if(JSON.stringify([...select.options].map(o=>o.value))!==JSON.stringify(keys))select.replaceChildren(...defs.map(d=>new Option(d.localId+' / '+d.sourceId+' ('+d.unit+')',signalKey(d))));for(const o of select.options)o.selected=tracks.includes(o.value);for(const id of ['trackSignals','trackApply','trackClear','trackSelectPrimary'])$(id).disabled=!keys.length;updateTrackStatus();}
 function updateTrackStatus(){
 $('trackExportLayout').disabled=!record||!tracks.length||!windowRange;
 $('trackImportLayout').disabled=!record||typeof domain!=='string';
 $('trackLayoutStatus').textContent=tracks.length+' / 6 tracks · '+(domain??'no source clock')+' · shared source-time range, independent vertical scales.';
 }
 function reorderTrack(key,delta,owner){
  if(record!==owner)throw Error('Recording changed; choose tracks again.');
  const at=tracks.indexOf(key),to=at+delta;if(at<0||to<0||to>=tracks.length)return;
  const next=tracks.slice();[next[at],next[to]]=[next[to],next[at]];tracks=next;rebuildTracks();draw();
 }
 $('trackSelectPrimary').onclick=()=>guard(()=>{
  const key=$('recordedSignal').value;
  if(![...$('trackSignals').options].some(o=>o.value===key))throw Error('Primary signal must be numeric and in the current source clock.');
  if(tracks.includes(key))return;if(tracks.length>=6)throw Error(t('chooseTracks'));
  tracks=[...tracks,key];rebuildTracks();draw();
 });
 $('trackExportLayout').onclick=()=>guard(()=>{
  if(!record||!windowRange||!tracks.length)throw Error('Choose tracks and a source-time window first.');
  download('zarc-measurement-track-layout.json',json({schema:'zarc.studio.measurement-track-layout/1',identity:record.identity,provenance:record.provenance,clockDomain:domain,window:windowRange.slice(),tracks:tracks.map(key=>record.catalog.find(d=>signalKey(d)===key)),scope:'HISTORICAL_DISPLAY_LAYOUT',acceptance:'NOT RUN'}),'application/json');
 });
 onFile('trackImportLayout',65536,data=>{
  const admitted=admitTrackLayout(JSON.parse(data),record,domain);
  tracks=admitted.tracks;samplePages.clear();layoutKey=null;rebuildTracks();
  applyRange(admitted.window);
 });
 function draw(){updateTrackStatus();const root=$('trackCharts');if(!root.offsetWidth||!record||!windowRange)return;const active=document.activeElement,focusKey=active?.dataset?.trackKey,focusAction=active?.dataset?.trackAction,rangeKey=JSON.stringify([domain,windowRange]);if(rangeKey!==pageRange){pageRange=rangeKey;samplePages.clear();}const nextKey=JSON.stringify([rangeKey,tracks,tracks.map(key=>samplePages.get(key)??0)]);if(layoutKey===nextKey){for(const {canvas,prepared} of renderedLanes)chart(canvas,prepared.points,cursors,windowRange,prepared);return;}layoutKey=null;renderedLanes=[];root.replaceChildren();if(!tracks.length){root.textContent=t('selectTracks');return;}for(const key of tracks){const s=trackCache.get(record,key);const lane=document.createElement('section'),title=document.createElement('h3'),canvas=document.createElement('canvas'),summary=document.createElement('p');title.textContent=s.definition.localId+' · '+s.definition.unit+' · '+s.definition.sourceId;canvas.className='signal-track';canvas.setAttribute('aria-label',t('historicalPlot',{signal:title.textContent}));const prepared=s.plotWindow(windowRange),retained=prepared.retained,points=prepared.points,p=prepared.plot();summary.textContent=t('validSamples',{count:displayNumber(p.validCount)})+'; '+(p.validCount?displayNumber(p.lo,{maximumSignificantDigits:5})+' – '+displayNumber(p.hi,{maximumSignificantDigits:5})+' '+s.definition.unit:t('noRange'))+' · '+domain+' · '+displayNumber(windowRange[0])+'–'+displayNumber(windowRange[1])+' ms';const sampleRoot=document.createElement('div'),pageStatus=document.createElement('p'),controls=document.createElement('div');controls.className='view-tools';const pg=accessibleSamplePage(retained,samplePages.get(key)??0);samplePages.set(key,pg.page);pageStatus.textContent=pg.count?'Samples '+(pg.start+1)+'–'+pg.end+' of '+pg.count:'No samples in this window';for(const [label,action,delta,enabled] of [['Previous samples','prev',-1,pg.hasPrevious],['Next samples','next',1,pg.hasNext]]){const b=button(label,()=>{samplePages.set(key,pg.page+delta);draw();});b.disabled=!enabled;b.dataset.trackKey=key;b.dataset.trackAction=action;b.setAttribute('aria-label',label+' for '+title.textContent);controls.append(b);}const owner=record,at=tracks.indexOf(key);for(const [label,action,delta] of [['Move track up','up',-1],['Move track down','down',1]]){const b=button(label,()=>reorderTrack(key,delta,owner));b.disabled=at+delta<0||at+delta>=tracks.length;b.dataset.trackKey=key;b.dataset.trackAction=action;b.setAttribute('aria-label',label+' for '+title.textContent);controls.append(b);}lane.append(title,canvas,summary,controls,pageStatus,sampleRoot);root.append(lane);table(sampleRoot,['Source time (ms)','Quality','Value','Unit'],pg.rows.map(p=>[p.timestamp.timeMs,p.quality,p.value,s.definition.unit]));chart(canvas,points,cursors,windowRange,prepared);renderedLanes.push({canvas,prepared});}layoutKey=JSON.stringify([rangeKey,tracks,tracks.map(key=>samplePages.get(key)??0)]);if(focusKey){const candidates=[...root.querySelectorAll('button[data-track-key]')].filter(e=>e.dataset.trackKey===focusKey&&!e.disabled);(candidates.find(e=>e.dataset.trackAction===focusAction)??candidates[0])?.focus({preventScroll:true});}}
 $('trackApply').onclick=()=>guard(()=>{const chosen=[...$('trackSignals').selectedOptions].map(o=>o.value);if(chosen.length>6)throw Error(t('chooseTracks'));tracks=[...tracks.filter(k=>chosen.includes(k)),...chosen.filter(k=>!tracks.includes(k))];rebuildTracks();draw();});
 $('trackClear').onclick=()=>{tracks=[];rebuildTracks();draw();};
 $('trackCharts').closest('details').addEventListener('toggle',()=>{if($('trackCharts').closest('details').open)guard(()=>{rebuildTracks();draw();});});
 $('annotationAdd').onclick=()=>guard(()=>{if(!record)throw Error(t('loadRecording'));const sequence=Number($('annotationSequence').value),note={id:crypto.randomUUID(),sequence,text:$('annotationText').value.trim()},next=[...annotations,note];measurementReport(record,next);annotations=next;dirty=true;$('annotationText').value='';renderAnnotations();});
 $('annotationExport').onclick=()=>guard(()=>{if(record){download('zarc-measurement-review.json',json(measurementReport(record,annotations)));dirty=false;renderAnnotations();}});
 onFile('annotationImport',2000000,data=>{if(!record)throw Error(t('loadOriginalRecording'));const report=JSON.parse(data);if(report?.schema!=='zarc-studio.measurement-report/1'||JSON.stringify(report.identity)!==JSON.stringify(record.identity)||JSON.stringify(report.provenance)!==JSON.stringify(record.provenance)||!Array.isArray(report.annotations)||report.retainedEvents!==record.events.length||report.evictedEvents!==record.dropped)throw Error('Review does not match the loaded recording identity and retention');const notes=report.annotations.map(n=>({id:n.id,sequence:n.sequence,text:n.text})),checked=measurementReport(record,notes);if(checked.annotations.some((n,i)=>JSON.stringify(n.timestamp)!==JSON.stringify(report.annotations[i].timestamp)))throw Error('Annotation source timestamps changed');if(dirty&&!confirm(t('confirmReplaceAnnotations')))return;annotations=notes;dirty=false;renderAnnotations();});
 function install(next){if(record&&next===record)return;if(record&&next!==record&&dirty&&!confirm(t('confirmReplaceRecording')))throw Error(t('recordingDeclined'));record=next;annotations=[];dirty=false;tracks=[];domain=null;windowRange=null;cursors=[];trackCache.clear();samplePages.clear();pageRange='';layoutKey=null;renderedLanes=[];$('trackCharts').replaceChildren();rebuildTracks();renderAnnotations();if(record?.events.length)$('annotationSequence').value=String(record.events[0].sequence);}
 function restore(next,saved){record=null;dirty=false;install(next);if(next&&saved){measurementReport(next,saved.annotations??[]);annotations=structuredClone(saved.annotations??[]);dirty=saved.dirty===true;tracks=(saved.tracks??[]).slice(0,6);renderAnnotations();}}
 renderAnnotations();rebuildTracks();
 return {install,restore,refreshLocale(){layoutKey=null;renderAnnotations();draw();},dirty:()=>dirty,snapshot:()=>({annotations:structuredClone(annotations),dirty,tracks:tracks.slice()}),render(range,clock,marks){windowRange=range?.slice()??null;cursors=marks.slice();if(domain!==clock){domain=clock;rebuildTracks();}draw();}};
}
