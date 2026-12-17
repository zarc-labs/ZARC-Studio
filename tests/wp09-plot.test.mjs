// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {boundedPlot} from '../studio/analysis.mjs';

function reference(points,maxPoints){
 const valid=p=>Number.isFinite(p?.time)&&Number.isFinite(p?.value);
 let lo=Infinity,hi=-Infinity,start=Infinity,end=-Infinity,count=0;
 for(const p of points){if(Number.isFinite(p?.time)){start=Math.min(start,p.time);end=Math.max(end,p.time);}if(valid(p)){lo=Math.min(lo,p.value);hi=Math.max(hi,p.value);count++;}}
 const result={lo:count?lo:null,hi:count?hi:null,start:Number.isFinite(start)?start:null,end:Number.isFinite(end)?end:null,validCount:count,originalCount:points.length};
 if(points.length<=maxPoints)return {points:points.slice(),...result};
 const span=Math.ceil(points.length/Math.max(1,Math.floor(maxPoints/4))),out=[];
 for(let i=0;i<points.length;i+=span){
  let first=-1,last=-1,min=-1,max=-1,gap=false;
  for(let j=i;j<Math.min(points.length,i+span);j++){const p=points[j];if(!valid(p)){gap=true;continue;}if(first<0)first=j;last=j;if(min<0||p.value<points[min].value)min=j;if(max<0||p.value>points[max].value)max=j;}
  if(gap){out.push({time:points[i]?.time??null,value:null});continue;}
  if(first>=0)for(const j of [...new Set([first,min,max,last])].sort((a,b)=>a-b))out.push(points[j]);
 }
 return {points:out,...result};
}
test('single-pass downsampling preserves legacy extrema, gap and ordering semantics',()=>{
 for(const n of [0,1,7,8,9,16,17,100,1000,10000])for(const budget of [8,9,16,63,1000,16000])for(const gaps of [0,1,7,91]){
  const data=Array.from({length:n},(_,i)=>({time:i,value:gaps&&i%gaps===0?null:((i*37)%57)-28}));
  const actual=boundedPlot(data,budget);assert.deepEqual(actual,reference(data,budget));assert.ok(actual.points.length<=budget);
 }
 const edge=[{time:-0,value:-0},{time:NaN,value:1},null,{time:2,value:Infinity},{time:2,value:0},{time:5,value:-0},{time:4,value:0},{time:1,value:8},{time:9,value:-9}];
 assert.deepEqual(boundedPlot(edge,8),reference(edge,8));
 assert.throws(()=>boundedPlot(edge,7));
});
