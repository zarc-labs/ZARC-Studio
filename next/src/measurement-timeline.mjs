// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2027 ZARC Labs
// Presentation projections only; never synthesize measurement values or convert clocks.
import {createSignalView} from '../../lab/signal-views.mjs';
export const TRACK_PAGE_SIZE=6;
const PLOT_POINT_LIMIT=500;
export const SAMPLE_PAGE_SIZE=50;
export function retainedWindow(record,domain){
 const times=record.events.filter(event=>event.timestamp.clockDomain===domain).map(event=>event.timestamp.timeMs);
 if(!times.length)return {fromMs:0,toMs:0};
 const end=Math.max(...times),start=Math.min(...times);
 return {fromMs:Math.max(start,end-86400000),toMs:end};
}
export function buildMeasurementTimeline(record,{clockDomain,fromMs,toMs,quality,keys}){
 return createSignalView(record,{clockDomain,fromMs,toMs,quality:quality||null,keys});
}
export function pageRetained(items,page,pageSize){
 if(!Array.isArray(items)||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>500)throw new TypeError('Invalid retained page.');
 const pages=Math.max(1,Math.ceil(items.length/pageSize));const current=Math.max(0,Math.min(pages-1,Number.isSafeInteger(page)?page:0));
 return {page:current,pages,items:items.slice(current*pageSize,(current+1)*pageSize),count:items.length};
}
export function projectPlot(track,window,limit=PLOT_POINT_LIMIT){
 if(!Number.isSafeInteger(limit)||limit<1||limit>PLOT_POINT_LIMIT)throw new TypeError('Invalid plot point budget.');
 const numeric=track.points.filter(point=>point.quality==='valid'&&typeof point.value==='number'&&Number.isFinite(point.value));
 if(!numeric.length)return {points:[],numeric:0,shown:0,omitted:0,min:null,max:null};
 const min=Math.min(...numeric.map(point=>point.value)),max=Math.max(...numeric.map(point=>point.value));
 const span=window.toMs-window.fromMs;const scale=Math.max(Math.abs(min),Math.abs(max),1);const low=min/scale,high=max/scale;
 return {points:numeric.slice(0,limit).map(point=>({sequence:point.sequence,timeMs:point.timestamp.timeMs,value:point.value,
  x:span===0?0.5:(point.timestamp.timeMs-window.fromMs)/span,y:min===max?0.5:high===low?0.5:(point.value/scale-low)/(high-low)})),
  numeric:numeric.length,shown:Math.min(limit,numeric.length),omitted:Math.max(0,numeric.length-limit),min,max};
}
export function nearestRetainedPoint(track,timeMs){
 if(!Number.isSafeInteger(timeMs)||timeMs<0)throw new TypeError('Invalid cursor timestamp.');
 let closest=null;
 for(const point of track.points){
  const distance=Math.abs(point.timestamp.timeMs-timeMs);
  if(!closest||distance<closest.distance||(distance===closest.distance&&(point.timestamp.timeMs<closest.point.timestamp.timeMs||
   point.timestamp.timeMs===closest.point.timestamp.timeMs&&point.sequence<closest.point.sequence)))closest={point,distance};
 }
 return closest?{...closest.point,offsetMs:closest.point.timestamp.timeMs-timeMs}:null;
}
