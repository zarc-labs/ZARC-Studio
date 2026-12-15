import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameIntervalWindow,createRenderLoopController,disposeNamedRenderPipeline,createRenderedVideoCapture,wheelRotationForTravel} from '../lab/renderer.mjs';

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

test('video capture submits completed pixels at a bounded rate and releases its track',()=>{
 const source={width:1920,height:1080},calls=[];
 const track={requestFrame(){calls.push('request');},stop(){calls.push('stop');}};
 const stream={getVideoTracks:()=>[track],getTracks:()=>[track]};
 const target={getContext:()=>({drawImage(...args){calls.push(args);}}),captureStream(rate){assert.equal(rate,0);return stream;}};
 const capture=createRenderedVideoCapture(source,source,()=>target);
 assert.equal(capture.stream,stream);assert.equal(capture.submit(0),true);assert.equal(capture.submit(10),false);
 assert.equal(capture.submit(40),true);assert.equal(capture.frames,2);
 assert.deepEqual(calls,['request',[source,0,0,1920,1080],'request',[source,0,0,1920,1080]]);
 source.width=1;assert.equal(capture.submit(80),false);assert.match(capture.error.message,/resized/);
 capture.close();assert.equal(capture.submit(120),false);assert.equal(calls.filter(x=>x==='stop').length,1);
});

test('video capture rejects unavailable explicit frame requests and stops tracks',()=>{
 let stopped=0;
 const track={stop(){stopped++;}},stream={getVideoTracks:()=>[track],getTracks:()=>[track]};
 const target={getContext:()=>({}),captureStream:()=>stream};
 const source={width:1920,height:1080};
 assert.throws(()=>createRenderedVideoCapture(source,source,()=>target),/Explicit video frame capture unavailable/);
 assert.equal(stopped,1);
});

test('all wheel representations use current logical travel and their actual radius',()=>{
 const positions=[0,3.6,-1.8,7.2,0];
 for(const position of positions){
  assert.ok(Math.abs(wheelRotationForTravel(position,.36)-position/.36)<1e-12);
  assert.ok(Math.abs(wheelRotationForTravel(position,.45,-1)+position/.45)<1e-12);
  assert.ok(Math.abs(wheelRotationForTravel(position,.6,1)-position/.6)<1e-12);
 }
 for(const position of [NaN,Infinity,undefined])assert.equal(wheelRotationForTravel(position,.36),0);
 for(const radius of [0,-1,NaN])assert.throws(()=>wheelRotationForTravel(1,radius),/Invalid wheel rotation geometry/);
 assert.throws(()=>wheelRotationForTravel(1,.36,0),/Invalid wheel rotation geometry/);
});
