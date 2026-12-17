// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {histogram,createRetainedRangeIndex,createRetainedSeriesCache,windowNumericStatistics} from '../studio/analysis.mjs';
test('histogram preserves finite extreme and subnormal samples without overflow',()=>{
 for(const values of [[-Number.MAX_VALUE,0,Number.MAX_VALUE],[-Number.MAX_VALUE,Number.MAX_VALUE],[0,Number.MIN_VALUE,Number.MIN_VALUE*2],[-Number.MIN_VALUE,0,Number.MIN_VALUE],[0,0,1,2,3,4]]){
  const h=histogram(values.map((value,time)=>({time,value})),16);
  assert.equal(h.count,values.length);assert.equal(h.bins.reduce((n,b)=>n+b.count,0),values.length);
  assert.ok(h.bins.every((b,i)=>Number.isFinite(b.lower)&&Number.isFinite(b.upper)&&b.lower<=b.upper&&(i===0||h.bins[i-1].upper===b.lower)));
  assert.equal(h.bins[0].lower,Math.min(...values));assert.equal(h.bins.at(-1).upper,Math.max(...values));
 }
});
test('histogram retains half-open boundaries and excludes nonfinite or missing data',()=>{
 const h=histogram([0,1,2,3,4,null,NaN,Infinity].map((value,time)=>({time,value})),4);
 assert.deepEqual(h.bins.map(b=>b.count),[1,1,1,2]);
 assert.deepEqual(histogram([{time:0,value:7}],4),{count:1,bins:[{lower:7,upper:7,count:1}]});
 assert.deepEqual(histogram([{time:0,value:null}]),{count:0,bins:[]});
 assert.throws(()=>histogram([],0));
});
test('indexed retained windows match exact inclusive filtering including duplicate timestamps and quality gaps',()=>{
 const points=Array.from({length:10000},(_,i)=>({sequence:i,timestamp:{timeMs:Math.floor(i/3),clockDomain:'fixture'},quality:i%5?'valid':'missing',value:i%5?i:null}));
 const before=JSON.stringify(points),query=createRetainedRangeIndex(points);
 for(const range of [[0,0],[10,10],[100,101],[.5,2.5],[-10,-1],[3333,5000],[0,4000],[4000,4001],...Array.from({length:200},(_,i)=>[i*13,i*13+17])]){
  assert.deepEqual(query(range),points.filter(p=>p.timestamp.timeMs>=range[0]&&p.timestamp.timeMs<=range[1]));
 }
 assert.equal(JSON.stringify(points),before);assert.deepEqual(createRetainedRangeIndex([])([0,10]),[]);
});
test('range index rejects invalid ordering, timestamps and windows',()=>{
 const p=timeMs=>({timestamp:{timeMs}});for(const data of [[p(2),p(1)],[p(-1)],[p(NaN)],[p(.5)],Array(10001).fill(p(0)),null])assert.throws(()=>createRetainedRangeIndex(data));
 const q=createRetainedRangeIndex([p(0)]);for(const range of [[2,1],[0,Infinity],[NaN,1],[1],null])assert.throws(()=>q(range));
});

test('retained series cache reuses range indexes and bounds eviction across selected signals',()=>{
 let loads=0;const r={points:[{timestamp:{timeMs:1},value:2},{timestamp:{timeMs:1},value:3},{timestamp:{timeMs:2},value:null}]};
 const cache=createRetainedSeriesCache((record,key)=>{loads++;return {definition:{key},points:record.points};},2);
 const a=cache.get(r,'a'),b=cache.get(r,'b');
 assert.deepEqual(a.within([1,1]),r.points.slice(0,2));assert.equal(cache.get(r,'a'),a);
 assert.equal(loads,2);cache.get(r,'c');assert.equal(loads,3);
 assert.equal(cache.get(r,'a'),a);assert.ok(cache.get(r,'b')!==b);assert.equal(loads,4);
 const next={points:[{timestamp:{timeMs:1},value:99}]};
 assert.deepEqual(cache.get(next,'a').within([1,1]),next.points);assert.equal(loads,5);
 cache.clear();cache.get(next,'a');assert.equal(loads,6);
});
test('retained series cache rejects invalid input and never retains failed loads',()=>{
 let loads=0;const r={};const cache=createRetainedSeriesCache(()=>{loads++;if(loads===1)throw Error('fixture failure');return {points:[]};});
 assert.throws(()=>cache.get(r,'signal'));assert.deepEqual(cache.get(r,'signal').within([0,1]),[]);assert.equal(loads,2);
 for(const args of [[null,'x'],[r,''],[r,1]])assert.throws(()=>cache.get(...args));
 for(const n of [0,9,NaN])assert.throws(()=>createRetainedSeriesCache(()=>({points:[]}),n));
});

import {admitTrackLayout} from '../studio/measurement-tools.mjs';
import {signalKey} from '../lab/measurement.mjs';
const layoutSignal={namespace:'fixture',schemaVersion:1,localId:'speed',sourceId:'ecu',clockDomain:'simulation',type:'number',unit:'m/s',min:0,max:100,staleAfterMs:null};
const layoutSecond={...layoutSignal,localId:'acceleration',unit:'m/s²'};
const layoutRecord={identity:{sessionId:'fixture'},provenance:{origin:'synthetic fixture'},catalog:[layoutSignal,layoutSecond,{...layoutSignal,localId:'ready',type:'boolean'},{...layoutSignal,clockDomain:'other'}]};
const fixtureLayout=()=>({schema:'zarc.studio.measurement-track-layout/1',identity:layoutRecord.identity,provenance:layoutRecord.provenance,clockDomain:'simulation',window:[10,90],tracks:[layoutSecond,layoutSignal],scope:'HISTORICAL_DISPLAY_LAYOUT',acceptance:'NOT RUN'});
test('track layout restores order and time range without modifying the loaded recording',()=>{
 const input=fixtureLayout(),before=JSON.stringify(layoutRecord);
 const result=admitTrackLayout(JSON.parse(JSON.stringify(input)),layoutRecord,'simulation');
 assert.deepEqual(result,{tracks:[signalKey(layoutSecond),signalKey(layoutSignal)],window:[10,90]});
 result.window[0]=0;assert.equal(input.window[0],10);assert.equal(JSON.stringify(layoutRecord),before);
});
test('track layout refuses wrong identity, clock, metadata, duplicate tracks and invalid windows',()=>{
 const variants=[
  {...fixtureLayout(),identity:{sessionId:'wrong'}},
  {...fixtureLayout(),provenance:{origin:'different'}},
  {...fixtureLayout(),clockDomain:'other'},
  {...fixtureLayout(),tracks:[{...layoutSignal,unit:'km/h'}]},
  {...fixtureLayout(),tracks:[layoutSignal,layoutSignal]},
  {...fixtureLayout(),tracks:[layoutRecord.catalog[2]]},
  {...fixtureLayout(),tracks:[layoutRecord.catalog[3]]},
  {...fixtureLayout(),tracks:[]},
  {...fixtureLayout(),tracks:Array(7).fill(layoutSignal)},
  {...fixtureLayout(),window:[90,10]},
  {...fixtureLayout(),window:[-1,10]},
  {...fixtureLayout(),window:[0,1.5]},
  {...fixtureLayout(),window:[0,Infinity]},
  {...fixtureLayout(),acceptance:'PASS'},
  {...fixtureLayout(),extra:true}
 ];
 for(const value of variants)assert.throws(()=>admitTrackLayout(value,layoutRecord,'simulation'));
 assert.throws(()=>admitTrackLayout(fixtureLayout(),null,'simulation'));
 assert.throws(()=>admitTrackLayout(fixtureLayout(),layoutRecord,'other'));
});

test('selected window statistics exclude non-valid samples and preserve finite extreme values',()=>{
 const p=value=>({quality:'valid',value}),points=[p(1),p(3),{quality:'stale',value:900},{quality:'missing',value:null}],before=JSON.stringify(points);
 const s=windowNumericStatistics(points);assert.deepEqual([s.retainedSamples,s.validSamples,s.min,s.max,s.mean,s.populationStdDev],[4,2,1,3,2,1]);assert.equal(s.qualityCounts.stale,1);assert.equal(s.qualityCounts.missing,1);assert.equal(JSON.stringify(points),before);
 const extremes=windowNumericStatistics([p(-Number.MAX_VALUE),p(Number.MAX_VALUE)]);assert.equal(extremes.mean,0);assert.equal(extremes.rms,Number.MAX_VALUE);assert.equal(extremes.populationStdDev,Number.MAX_VALUE);
 assert.equal(windowNumericStatistics([]).mean,null);assert.equal(windowNumericStatistics([p(0),p(0)]).rms,0);
 for(const invalid of [[p(Infinity)],[p('1')],[{quality:'forged',value:1}],Array(10001).fill(p(1)),null])assert.throws(()=>windowNumericStatistics(invalid));
});
test('retained window statistics are cached by exact selected interval, not full recording',()=>{
 const r={points:[{timestamp:{timeMs:1},quality:'valid',value:1},{timestamp:{timeMs:2},quality:'valid',value:3},{timestamp:{timeMs:3},quality:'missing',value:null}]};
 const series=createRetainedSeriesCache(record=>({points:record.points})).get(r,'numeric');
 const first=series.plotWindow([1,1]),stats=first.statistics();assert.equal(stats.mean,1);assert.equal(first.statistics(),stats);assert.equal(series.plotWindow([1,1]).statistics(),stats);
 const second=series.plotWindow([2,3]).statistics();assert.equal(second.mean,3);assert.equal(second.retainedSamples,2);assert.equal(second.validSamples,1);
 assert.equal(series.plotWindow([4,5]).statistics().mean,null);
});
