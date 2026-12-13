import test from 'node:test';
import assert from 'node:assert/strict';
import {histogram,createRetainedRangeIndex} from '../studio/analysis.mjs';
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
