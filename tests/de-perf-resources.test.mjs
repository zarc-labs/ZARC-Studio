// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// W2-CLOSURE §46: GPU resource budgeting (S46-02), cell visibility solving (S46-08),
// generalized instancing planning (S46-11), texture-streaming planning (S46-12) and the
// browser-runtime GPU usage probe (S46-22). Every figure is a simulated reference model or a
// declared-geometry estimate; nothing here is a hardware measurement or qualification.
import test from 'node:test';
import assert from 'node:assert/strict';

const {GPU_BUDGET_MODEL,estimateGpuMemoryBudget,RESOURCE_RELEASE_ORDER,planResourceRelease,
 solveCellVisibility,planInstancingBatches,planTextureStreaming,createGpuUsageProbe,instanceBatches,
 sampledUtilisation}=
 await import('../lab/w2-perf-resources.mjs');

test('the GPU budget estimator is arithmetic over declared inputs and never qualifies hardware',()=>{
 const report=estimateGpuMemoryBudget({
  textures:[{width:1024,height:1024,format:'rgba8'}],
  renderTargets:[{width:1920,height:1080}],
  cascadeMaps:[{size:1024},{size:1024}],
  geometryVertices:10000,
  budgetBytes:64*1024*1024});
 // 1024*1024*4*4/3 = 5592409 (mipped); RT = 1920*1080*4 = 8294400; cascades = 2*(65536+1024*1024*4)=8650752; geo=480000.
 assert.equal(report.textureBytes,Math.ceil(1024*1024*4*4/3));
 assert.equal(report.renderTargetBytes,1920*1080*4);
 assert.equal(report.cascadeBytes,2*(65536+1024*1024*4));
 assert.equal(report.geometryBytes,480000);
 assert.equal(report.estimatedBytes,report.textureBytes+report.renderTargetBytes+report.cascadeBytes+report.geometryBytes);
 assert.equal(report.withinBudget,report.estimatedBytes<=report.budgetBytes);
 assert.equal(report.hardwareGpuQualification,'NOT ASSERTED');
 assert.match(report.model,/SIMULATED REFERENCE MODEL/);
 assert.throws(()=>estimateGpuMemoryBudget({textures:[{width:10,height:10,format:'rgba128'}]}),/Unknown texture format/);
 assert.throws(()=>estimateGpuMemoryBudget({budgetBytes:10}),/Invalid budget bytes/);
 assert.throws(()=>estimateGpuMemoryBudget({cascadeMaps:[{size:8192}]}),/Invalid cascade map size/);
});

test('the release policy is deterministic and refuses unknown resource kinds',()=>{
 const plan=planResourceRelease({present:['geometry','textures','post-processes','shadows']});
 assert.deepEqual(plan.order,['post-processes','shadows','textures','geometry']);
 assert.throws(()=>planResourceRelease({present:['vibes']}),/Unknown resource kinds/);
 assert.deepEqual([...RESOURCE_RELEASE_ORDER].indexOf('cascade-rigs')<[...RESOURCE_RELEASE_ORDER].indexOf('textures'),true);
});

test('the cell visibility solver is a declared-geometry segment estimate',()=>{
 const cells=[{id:'near',min:[-1,0,-1],max:[1,2,1]},{id:'far',min:[20,0,-1],max:[22,2,1]}];
 const occluders=[{id:'wall',min:[8,0,-8],max:[9,4,8]}];
 const result=solveCellVisibility({eye:[0,1.5,-6],cells,occluders});
 assert.equal(result.total,2);
 const byId=Object.fromEntries(result.results.map(r=>[r.id,r]));
 assert.equal(byId.near.visible,true,'the near cell is not behind the wall');
 assert.equal(byId.far.visible,false,'the wall blocks the far cell centre');
 assert.equal(byId.far.occludedBy,'wall');
 assert.match(byId.near.basis,/not a hardware occlusion query/);
 assert.equal(result.visibleCount,1);
 assert.throws(()=>solveCellVisibility({eye:[0,0,0],cells:[]}),/Invalid cell list/);
 assert.throws(()=>solveCellVisibility({eye:[0,0,0],cells:[{id:'x'}]}),/Invalid cell x min/);
});

test('the instancing plan gates thin instances on the real caps probe',()=>{
 const batches=instanceBatches(Array.from({length:5},(_,i)=>({id:'stud-'+i,geometryKey:'stud'})));
 const thin=planInstancingBatches({batches,caps:{instancedArrays:true}});
 assert.equal(thin.instanced,true);
 assert.equal(thin.plans[0].mode,'thin-instance');
 assert.deepEqual(thin.plans[0].instanceIds,['stud-0','stud-1','stud-2','stud-3','stud-4']);
 const merged=planInstancingBatches({batches,caps:{instancedArrays:false}});
 assert.equal(merged.instanced,false);
 assert.equal(merged.plans[0].mode,'merge');
 assert.match(merged.plans[0].reason,/instanced-arrays support/);
 const single=planInstancingBatches({batches:instanceBatches([{id:'only',geometryKey:'g'}]),caps:{instancedArrays:true}});
 assert.equal(single.plans[0].mode,'single');
 const split=planInstancingBatches({batches,caps:{instancedArrays:true},maxInstancesPerBatch:2});
 assert.equal(split.plans[0].mode,'split');
 assert.throws(()=>planInstancingBatches({batches:'nope'}),/Invalid batch list/);
});

test('the streaming plan bounds residency through the LRU window model',()=>{
 const textures=[{id:'a',width:64,height:64},{id:'b',width:64,height:64},{id:'c',width:64,height:64}];
 const plan=planTextureStreaming({textures,accessOrder:['a','b','c','a','b'],budgetBytes:64*64*4*2});
 // footprint = 64*64*4 = 16384; budget 32768 -> capacity 2.
 assert.equal(plan.capacity,2);
 assert.equal(plan.stats.resident,2,'residency never exceeds capacity');
 assert.ok(plan.stats.misses>=3&&plan.stats.evictions>=1,'load-on-miss with eviction accounting');
 assert.deepEqual(plan.loaded,['a','b','c']);
 assert.match(plan.note,/never claims upload streaming itself/);
 assert.throws(()=>planTextureStreaming({textures,accessOrder:['a','zz']}),/unknown texture/i);
 assert.throws(()=>planTextureStreaming({textures:[],accessOrder:['a']}),/Invalid texture list/);
});

test('the GPU usage probe reports unavailability headlessly and counters only where exposed',()=>{
 const headless=createGpuUsageProbe({});
 assert.equal(headless.available,false);
 assert.match(headless.reason,/never invented/);
 assert.equal(headless.summary().available,false);
 // Stub GL context exposing the WebGL2 disjoint timer query extension. The mock pins the
 // EXT_disjoint_timer_query[_webgl2] spec constants independently of the implementation:
 // QUERY_RESULT_AVAILABLE=0x8767, QUERY_RESULT=0x8766, and TIME_ELAPSED=0x8376 as the
 // beginQuery/endQuery target. Echoing the implementation's own constants here would be
 // self-confirming; a wrong enum in the probe must fail this test, not be mirrored by it.
 const queriedParams=[];
 let deletedQueries=0;
 const gl={
  getSupportedExtensions:()=>['EXT_disjoint_timer_query_webgl2'],
  createQuery:()=>({}),
  beginQuery(target,query){assert.equal(target,0x8376,'beginQuery target must be TIME_ELAPSED');this._active=query;},
  endQuery(target){assert.equal(target,0x8376,'endQuery target must be TIME_ELAPSED');},
  getQueryParameter(query,param){queriedParams.push(param);
   if(param===0x8767)return true; // QUERY_RESULT_AVAILABLE
   if(param===0x8766)return 1234; // QUERY_RESULT
   return null;}, // any other enum (e.g. TIME_ELAPSED 0x8376) is not a result query
  deleteQuery(){deletedQueries++;}};
 const probe=createGpuUsageProbe({gl});
 assert.equal(probe.available,true);
 assert.equal(probe.mode,'EXT_disjoint_timer_query_webgl2');
 probe.beginFrame();probe.endFrame();
 const poll=probe.poll();
 assert.equal(poll.pending,false);
 assert.equal(poll.sampleNs,1234);
 assert.deepEqual(queriedParams,[0x8767,0x8766],'the probe must query the spec QUERY_RESULT_AVAILABLE/QUERY_RESULT enums');
 assert.equal(deletedQueries,1,'the completed query is deleted exactly once');
 assert.equal(probe.summary().meanNs,1234);
 assert.equal(probe.summary().hardwareGpuQualification,'NOT ASSERTED');
 // Engine-instrumentation fallback when no timer-query extension is exposed.
 const engineStub={getFps:()=>59.9,_drawCalls:{current:120}};
 const fallback=createGpuUsageProbe({gl:{getSupportedExtensions:()=>[]},engine:engineStub});
 assert.equal(fallback.mode,'engine-instrumentation');
 assert.equal(fallback.summary().fps,59.9);
 assert.match(fallback.note,/no GPU utilization counters/);
 assert.equal(GPU_BUDGET_MODEL.model.includes('SIMULATED'),true);
});
// S46-22 completion: sample-backed utilisation. The arithmetic stays null with
// zero samples and the mock-GL run below feeds the probe real timer samples —
// a utilisation figure only ever appears where samples exist.
test('sample-backed utilisation stays null without samples and computes from timer samples',()=>{
 // No samples: the ratio is null, never invented.
 const empty=sampledUtilisation({samples:[]});
 assert.equal(empty.sampleCount,0);
 assert.equal(empty.utilisationRatio,null);
 assert.equal(empty.meanNs,null);
 assert.match(empty.basis,/never invented/);
 // Declared samples over a declared frame budget: mean/ratio arithmetic only.
 const measured=sampledUtilisation({samples:[8_000_000,16_000_000],frameBudgetNs:16_000_000});
 assert.equal(measured.meanNs,12_000_000);
 assert.equal(measured.maxNs,16_000_000);
 assert.ok(Math.abs(measured.utilisationRatio-0.75)<1e-12);
 assert.match(measured.basis,/planning ratio/);
 // Saturation clamps at 1; overruns are never reported above the budget.
 assert.equal(sampledUtilisation({samples:[40_000_000]}).utilisationRatio,1);
 // Refusals fail closed.
 assert.throws(()=>sampledUtilisation({samples:[Number.NaN]}),/Invalid timer sample set/);
 assert.throws(()=>sampledUtilisation({samples:[-1]}),/Invalid timer sample set/);
 assert.throws(()=>sampledUtilisation({samples:new Array(65).fill(1)}),/Invalid timer sample set/);
 assert.throws(()=>sampledUtilisation({samples:[1],frameBudgetNs:0}),/Invalid frame budget/);
 // A mock GL context that RETURNS timer samples drives the probe end-to-end:
 // three frames of declared durations produce a sample-backed summary.
 const scripted=[5_000_000,10_000_000,15_000_000];
 let frameIndex=0;
 const gl={
  getSupportedExtensions:()=>['EXT_disjoint_timer_query_webgl2'],
  createQuery:()=>({}),
  beginQuery(){},endQuery(){},
  getQueryParameter(query,param){
   if(param===0x8767)return true; // QUERY_RESULT_AVAILABLE
   if(param===0x8766)return scripted[frameIndex]??null; // QUERY_RESULT
   return null;},
  deleteQuery(){}};
 const probe=createGpuUsageProbe({gl});
 for(const _ of scripted){probe.beginFrame();probe.endFrame();const r=probe.poll();frameIndex+=1;
  assert.equal(r.pending,false);}
 const summary=probe.summary();
 assert.equal(summary.sampleCount,3);
 assert.equal(summary.meanNs,10_000_000);
 assert.equal(summary.utilisation.sampleCount,3);
 assert.ok(Math.abs(summary.utilisation.utilisationRatio-10_000_000/16_666_667)<1e-12);
 assert.equal(summary.utilisation.hardwareGpuQualification,'NOT ASSERTED');
 assert.equal(summary.hardwareGpuQualification,'NOT ASSERTED');
});
