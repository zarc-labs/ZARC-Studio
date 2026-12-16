/* SPDX-License-Identifier: MIT */
/* Mission S46-13: end-to-end producer-to-consumer streaming pipeline over the
   bounded window model. Deterministic pure state machine: no timers, no IO. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStreamingPipeline} from '../lab/w3-perf-stream.mjs';

test('pipeline delivers produced records through the bounded window to the consumer',()=>{
  const delivered=[];
  const pipeline=createStreamingPipeline({capacity:4,queueLimit:8,load:key=>'payload:'+key});
  assert.equal(pipeline.produce({id:'tile-1',value:1}).produced,true);
  assert.equal(pipeline.produce({id:'tile-2',value:2}).produced,true);
  // Duplicate ids are refused as duplicates, never silently dropped twice.
  const dup=pipeline.produce({id:'tile-1',value:9});
  assert.equal(dup.produced,false);
  assert.match(dup.reason,/duplicate/);
  const pump=pipeline.pump({deliver:(record,value)=>delivered.push([record.id,value]),limit:8});
  assert.equal(pump.delivered,2);
  assert.equal(delivered[0][1],'payload:tile-1');
  assert.equal(pump.stats.misses,2);
  assert.equal(pipeline.snapshot().deduplicated,1);
  assert.equal(pipeline.snapshot().produced,2);
});

test('pipeline keeps residency bounded and queue overflow loud',()=>{
  const pipeline=createStreamingPipeline({capacity:2,queueLimit:3,load:key=>key});
  for(let i=0;i<3;i++)pipeline.produce({id:'k'+i});
  assert.throws(()=>pipeline.produce({id:'k9'}),/queue budget exhausted/);
  assert.equal(pipeline.snapshot().refused,1);
  const delivered=[];
  const pump=pipeline.pump({deliver:(record)=>delivered.push(record.id),limit:3});
  assert.equal(pump.delivered,3);
  // Capacity 2 with 3 distinct ids: the window evicted at least one.
  assert.ok(pump.stats.evictions>=1);
  assert.equal(pump.stats.resident,2);
  assert.equal(pipeline.snapshot().queueDepth,0);
});

test('pipeline validates its bounds and consumer',()=>{
  assert.throws(()=>createStreamingPipeline({capacity:0}),/invalid capacity/);
  assert.throws(()=>createStreamingPipeline({capacity:4,queueLimit:0}),/invalid queue limit/);
  assert.throws(()=>createStreamingPipeline({capacity:4,load:null}),/invalid loader/);
  const pipeline=createStreamingPipeline({capacity:4,load:key=>key});
  assert.throws(()=>pipeline.produce(null),/invalid produced record/);
  assert.throws(()=>pipeline.produce({id:'x'.repeat(200)}),/invalid produced record/);
  pipeline.produce({id:'ok'});
  assert.throws(()=>pipeline.pump({}),/invalid consumer/);
  assert.throws(()=>pipeline.pump({deliver:()=>{},limit:0}),/invalid pump limit/);
});