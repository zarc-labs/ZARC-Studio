// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
import {useMemo,useState} from "react";
import {useInterfaceLanguage} from "./locale";
import {buildMeasurementTimeline,pageRetained,projectPlot,nearestRetainedPoint,TRACK_PAGE_SIZE,SAMPLE_PAGE_SIZE} from "./measurement-timeline.mjs";
type Point={sequence:number;timestamp:{clockDomain:string;timeMs:number};quality:string;value:number|string|boolean|null};
type Track={key:string;definition:{localId:string;sourceId:string;unit:string;type:string};points:Point[];retainedSamples:number;windowSamples:number};
type Marker={sequence:number;timestamp:{clockDomain:string;timeMs:number};type:string;kind:string;label:string};
type Window={clockDomain:string;fromMs:number;toMs:number};
type Timeline={window:Window;tracks:Track[];markers:Marker[];dropped:number;droppedSignals:number};
function Page({page,pages,count,onPage}:{page:number;pages:number;count:number;onPage:(next:number)=>void}){
 const {t}=useInterfaceLanguage();return <div className="panel-actions"><button disabled={page===0} onClick={()=>onPage(page-1)}>{t("previous","Previous")}</button><span>{page+1}/{pages} · {count}</span><button disabled={page+1>=pages} onClick={()=>onPage(page+1)}>{t("next","Next")}</button></div>
}
function Plot({track,window,cursor}:{track:Track;window:Window;cursor:number}){
 const plot=projectPlot(track,window);const points=plot.points;const cursorX=window.toMs===window.fromMs?230:30+(cursor-window.fromMs)/(window.toMs-window.fromMs)*400;
 return <div><h4>{track.definition.localId} · {track.definition.sourceId} · {track.definition.unit}</h4>
  {points.length?<><svg viewBox="0 0 460 120" width="100%" role="img" aria-label={track.definition.localId+" retained valid numeric samples"} style={{maxHeight:180}}>
   <title>{track.definition.localId}: point samples, no interpolation</title><path d="M30 10 V94 H430" stroke="currentColor" fill="none" strokeOpacity=".4"/><path d={"M"+cursorX+" 10 V94"} stroke="currentColor" strokeDasharray="3 3" fill="none"/>
   {points.map((point:{sequence:number;x:number;y:number})=><circle key={point.sequence} cx={30+point.x*400} cy={94-point.y*84} r={2.2} fill="currentColor"/>)}
   <text x="30" y="115" fontSize="10" fill="currentColor">{window.fromMs} ms</text><text x="430" y="115" textAnchor="end" fontSize="10" fill="currentColor">{window.toMs} ms</text>
  </svg><p className="note">{plot.min} – {plot.max} {track.definition.unit} · {plot.shown}/{plot.numeric} valid numerical points shown{plot.omitted>0?" (first retained numeric points; narrow the window to inspect more)":""}</p></>:<p className="note">No valid numerical point to plot; use exact sample table for retained categorical and quality values.</p>}
 </div>
}
export function MeasurementTimelinePanel({record,clockDomain,fromMs,toMs,quality,keys}:{record:unknown;clockDomain:string;fromMs:number;toMs:number;quality:string;keys:string[]}){
 const [trackPage,setTrackPage]=useState(0),[tableKey,setTableKey]=useState(""),[samplePage,setSamplePage]=useState(0),[markerPage,setMarkerPage]=useState(0),[cursor,setCursor]=useState<number|null>(null);
 const basis=JSON.stringify(keys);
 const result=useMemo(()=>{try{return {timeline:buildMeasurementTimeline(record,{clockDomain,fromMs,toMs,quality,keys:JSON.parse(basis)}) as Timeline,error:""}}catch(e){return {timeline:null,error:e instanceof Error?e.message:String(e)}}},[record,clockDomain,fromMs,toMs,quality,basis]);
 if(!result.timeline)return <section aria-label="Retained measurement timeline"><h3>Retained measurement timeline</h3><p role="alert">{result.error}</p></section>;
 const timeline=result.timeline,window=timeline.window,shown=pageRetained(timeline.tracks,trackPage,TRACK_PAGE_SIZE) as {page:number;pages:number;count:number;items:Track[]};
 const selected=timeline.tracks.find(track=>track.key===tableKey)??timeline.tracks[0];
 const samples=pageRetained(selected?.points??[],samplePage,SAMPLE_PAGE_SIZE) as {page:number;pages:number;count:number;items:Point[]};
 const markers=pageRetained(timeline.markers,markerPage,SAMPLE_PAGE_SIZE) as {page:number;pages:number;count:number;items:Marker[]};
 const at=cursor===null?window.fromMs:Math.min(window.toMs,Math.max(window.fromMs,cursor));
 return <section aria-label="Retained measurement timeline">
  <h3>Retained measurement timeline · {window.clockDomain}</h3>
  <p className="note">All tracks share one declared clock domain. Points are exact retained samples without interpolation or inferred synchronization. {timeline.dropped} dropped events · {timeline.droppedSignals} dropped signals.</p>
  <label>Inspection cursor (ms)<input type="number" min={window.fromMs} max={window.toMs} step={1} value={at} onChange={e=>{if(Number.isSafeInteger(e.target.valueAsNumber))setCursor(e.target.valueAsNumber)}}/></label>
  <input type="range" aria-label="Move inspection cursor within retained clock window" min={window.fromMs} max={window.toMs} step={1} value={at} onChange={e=>setCursor(e.target.valueAsNumber)} disabled={window.toMs===window.fromMs}/>
  <Page {...shown} onPage={setTrackPage}/>
  <div className="split-content">{shown.items.map(track=><div key={track.key}><Plot track={track} window={window} cursor={at}/>{(()=>{const near=nearestRetainedPoint(track,at) as (Point&{offsetMs:number})|null;return near?<p>Nearest retained sample: <strong>{String(near.value??"—")}</strong> {track.definition.unit} · {near.quality} · {near.timestamp.timeMs} ms (offset {near.offsetMs} ms)</p>:<p>No retained sample in window.</p>})()}</div>)}</div>
  <h4>Exact sample table</h4>
  <label>Track<select value={selected?.key??""} onChange={e=>{setTableKey(e.target.value);setSamplePage(0)}}>{timeline.tracks.map(track=><option key={track.key} value={track.key}>{track.definition.localId} · {track.definition.sourceId} · {track.windowSamples} samples</option>)}</select></label>
  <Page {...samples} onPage={setSamplePage}/>
  <div className="scroll-table" role="region" aria-label="Exact retained samples" tabIndex={0}><table><caption>Retained samples for {selected?.definition.localId??"no selected track"}</caption><thead><tr>{["Sequence","Time (ms)","Quality","Value"].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead><tbody>{samples.items.map(point=><tr key={point.sequence}><td>{point.sequence}</td><td>{point.timestamp.timeMs}</td><td>{point.quality}</td><td>{point.value===null?"—":String(point.value)}</td></tr>)}</tbody></table></div>
  <h4>Retained event markers</h4><Page {...markers} onPage={setMarkerPage}/>
  <div className="scroll-table" role="region" aria-label="Retained event markers" tabIndex={0}><table><caption>Events ordered within {window.clockDomain}</caption><thead><tr><th scope="col">Time (ms)</th><th scope="col">Kind</th><th scope="col">Label</th><th scope="col">Inspect</th></tr></thead><tbody>{markers.items.map(marker=><tr key={marker.sequence}><td>{marker.timestamp.timeMs}</td><td>{marker.kind}</td><td>{marker.label}</td><td><button onClick={()=>setCursor(marker.timestamp.timeMs)}>Set cursor</button></td></tr>)}</tbody></table></div>
 </section>
}
