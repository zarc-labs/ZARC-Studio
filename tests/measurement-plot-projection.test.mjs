// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlotAxis,projectPlotSegments,boundedPlot} from '../studio/analysis.mjs';
test('plot axes project extreme signed, subnormal and constant data into finite coordinates',()=>{
 const max=Number.MAX_VALUE,tiny=Number.MIN_VALUE;
 for(const [lo,hi,values] of [[-max,max,[-max,0,max]],[-tiny,tiny,[-tiny,0,tiny]],[0,tiny*2,[0,tiny,tiny*2]],[3,3,[3,3,3]],[-max,-max,[-max,-max,-max]]]){
  const axis=createPlotAxis(lo,hi);assert.deepEqual(values.map(axis),lo===hi?[.5,.5,.5]:[0,.5,1]);
  assert.equal(axis(NaN),null);assert.equal(axis(Infinity),null);
 }
 const axis=createPlotAxis(10,20);assert.equal(axis(9),null);assert.equal(axis(21),null);assert.equal(axis(15),.5);
 for(const args of [[NaN,1],[0,Infinity],[2,1]])assert.throws(()=>createPlotAxis(...args));
});
test('plot projection retains singleton observations and splits at missing data and window boundaries',()=>{
 const points=[{time:0,value:1},{time:1,value:null},{time:2,value:2},{time:3,value:3},{time:4,value:NaN},{time:5,value:4},{time:6,value:5},{time:7,value:Infinity},{time:8,value:6}];
 const before=points.map(p=>({...p})),segments=projectPlotSegments(points,createPlotAxis(0,6),createPlotAxis(1,5));
 assert.deepEqual(segments,[[{x:0,y:0}],[{x:2/6,y:.25},{x:.5,y:.5}],[{x:5/6,y:.75},{x:1,y:1}]]);
 assert.deepEqual(points,before);assert.deepEqual(projectPlotSegments([],createPlotAxis(0,1),createPlotAxis(0,1)),[]);
});
test('large admitted plots preserve projection budgets and finite normalized coordinates',()=>{
 const max=Number.MAX_VALUE,points=Array.from({length:10000},(_,i)=>({time:i,value:i%2?max:-max}));
 const plot=boundedPlot(points,400),segments=projectPlotSegments(plot.points,createPlotAxis(plot.start,plot.end),createPlotAxis(plot.lo,plot.hi));
 assert.ok(segments.flat().length<=400);assert.ok(segments.flat().every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1));
 assert.equal(segments[0][0].x,0);assert.equal(segments.at(-1).at(-1).x,1);
});
