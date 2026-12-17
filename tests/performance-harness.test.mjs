/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeIntervals,measureReferenceWorkload} from '../tools/performance-harness.mjs';

const options={name:'fixture',project:{value:1},inputs:[{n:2},{n:3}],warmups:1,repetitions:2};
function factory({onClose=()=>{},vary=false,wrongTicks=false}={}){
  let serial=0;
  return project=>{
    let ticks=0,value=project.value+(vary?++serial:0);
    const snapshot=()=>({clock:{ticks:wrongTicks?ticks+1:ticks},value});
    return {start(){},step(input){ticks++;value+=input.n;return snapshot()},stop(){},snapshot,close:onClose};
  };
}

test('nearest-rank frame percentiles are deterministic and nonmutating',()=>{
  const values=[9,1,5,3];
  assert.deepEqual(summarizeIntervals(values),{count:4,minMs:1,meanMs:4.5,p50Ms:3,p95Ms:9,p99Ms:9,maxMs:9});
  assert.deepEqual(values,[9,1,5,3]);
  for(const bad of [[],[-1],[NaN],[Infinity],Array(1025).fill(1)])assert.throws(()=>summarizeIntervals(bad));
});
test('real process metrics and raw timing samples exclude warmups',()=>{
  let closed=0;
  const r=measureReferenceWorkload(options,factory({onClose:()=>closed++}));
  assert.equal(closed,3);assert.equal(r.result,'MEASURED');assert.equal(r.acceptance,'NOT RUN');assert.equal(r.runs.length,2);
  assert.equal(r.deterministic,true);assert.match(r.projectSha256,/^[a-f0-9]{64}$/);assert.match(r.inputsSha256,/^[a-f0-9]{64}$/);
  for(const run of r.runs){assert.equal(run.stepIntervalsMs.length,2);assert.equal(run.interval.count,2);assert.ok(run.elapsedMs>=run.initializationMs);assert.ok(run.rssAfterBytes>0);assert.ok(run.cpuUserUs>=0);assert.equal(run.candidateBudget,'NOT SET');}
  assert.equal(r.runs[0].framesSha256,r.runs[1].framesSha256);
});
test('nondeterministic output is a hold and is not promoted',()=>{
  const r=measureReferenceWorkload(options,factory({vary:true}));
  assert.equal(r.deterministic,false);assert.equal(r.result,'HOLD');assert.equal(r.acceptance,'NOT RUN');
});
test('bounds and invalid tick count refuse; engine is closed on failure',()=>{
  for(const bad of [{inputs:[]},{inputs:Array(1025).fill({})},{warmups:3},{repetitions:0},{seed:-1},{maxP95StepMs:0},{maxP95StepMs:Infinity}])assert.throws(()=>measureReferenceWorkload({...options,...bad},factory()));
  let closed=0;assert.throws(()=>measureReferenceWorkload(options,factory({wrongTicks:true,onClose:()=>closed++})));assert.equal(closed,1);
});
test('candidate budget excess is reported without acceptance',()=>{
  const make=()=>{let ticks=0;const snapshot=()=>({clock:{ticks}});return {start(){},step(){const end=performance.now()+1;while(performance.now()<end){}ticks++;return snapshot()},stop(){},snapshot,close(){}}};
  const r=measureReferenceWorkload({...options,warmups:0,repetitions:1,maxP95StepMs:.01},make);
  assert.equal(r.runs[0].candidateBudget,'EXCEEDED');assert.equal(r.result,'HOLD');assert.equal(r.acceptance,'NOT RUN');
});
