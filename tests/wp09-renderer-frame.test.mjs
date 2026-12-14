import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameIntervalWindow,createRenderLoopController,disposeNamedRenderPipeline} from '../lab/renderer.mjs';

test('frame timing window preserves chronological order and isolation on wrap',()=>{
 const w=createFrameIntervalWindow(3);for(const n of [1,2,3,4,5])w.push(n);
 assert.deepEqual(w.samples(),[3,4,5]);assert.equal(w.stats().p50Ms,4);assert.equal(w.stats().p99Ms,5);
 const view=w.samples();view[0]=999;assert.deepEqual(w.samples(),[3,4,5]);
 w.reset();assert.deepEqual(w.samples(),[]);assert.equal(w.stats().p95Ms,null);
 w.push(9);assert.deepEqual(w.samples(),[9]);
 assert.throws(()=>w.push(0));assert.throws(()=>w.push(NaN));assert.throws(()=>createFrameIntervalWindow(0));
});


test('render-loop controller resumes and suspends the same callback without duplicates',()=>{
 const active=new Set(),calls=[];
 const engine={runRenderLoop(fn){calls.push('start');active.add(fn);},stopRenderLoop(fn){calls.push('stop');active.delete(fn);}};
 const frame=()=>{};
 const c=createRenderLoopController(engine,frame);
 assert.equal(c.running,false);assert.equal(c.resume(),true);assert.equal(c.resume(),false);
 assert.deepEqual([...active],[frame]);assert.equal(c.suspend(),true);assert.equal(c.suspend(),false);
 assert.equal(active.size,0);assert.equal(c.resume(),true);assert.equal(c.running,true);
 c.dispose();c.dispose();assert.equal(c.resume(),false);assert.equal(c.running,false);
 assert.deepEqual(calls,['start','stop','start','stop']);
});
test('failed engine stop remains retryable without registering another callback',()=>{
 const active=new Set();let stops=0,starts=0;const frame=()=>{};
 const c=createRenderLoopController({runRenderLoop(fn){starts++;active.add(fn);},stopRenderLoop(fn){if(++stops===1)throw Error('stop failed');active.delete(fn);}},frame);
 assert.equal(c.resume(),true);
 assert.throws(()=>c.suspend(),/stop failed/);assert.equal(c.running,true);
 assert.equal(c.resume(),false);assert.equal(starts,1);assert.deepEqual([...active],[frame]);
 assert.equal(c.suspend(),true);assert.equal(c.running,false);assert.equal(active.size,0);
 c.dispose();assert.equal(c.resume(),false);
});
test('failed engine start can be retried without a stale running state',()=>{
 let attempts=0;const c=createRenderLoopController({runRenderLoop(){if(++attempts===1)throw Error('start failed');},stopRenderLoop(){}},()=>{});
 assert.throws(()=>c.resume(),/start failed/);assert.equal(c.running,false);assert.equal(c.resume(),true);c.dispose();
});

test('retiring an SSAO pipeline unregisters it after camera cleanup',()=>{
 const active=new Map(),calls=[];
 const manager={removePipeline(name){calls.push('remove:'+name);active.delete(name);}};
 const pipeline={dispose(disable){calls.push('dispose:'+disable);assert.equal(active.get('studio-ao'),pipeline);}};
 active.set('studio-ao',pipeline);
 disposeNamedRenderPipeline(manager,'studio-ao',pipeline,true);
 assert.deepEqual(calls,['dispose:true','remove:studio-ao']);assert.equal(active.size,0);
 const failed={dispose(){throw Error('cleanup failed');}};
 active.set('studio-ao',failed);
 assert.throws(()=>disposeNamedRenderPipeline(manager,'studio-ao',failed),/cleanup failed/);
 assert.equal(active.size,0);
 active.set('studio-ao',failed);
 disposeNamedRenderPipeline(manager,'studio-ao',null);
 assert.equal(active.size,0);
});
