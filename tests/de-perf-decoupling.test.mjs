// W2-CLOSURE §46 (S46-18): simulation/rendering decoupling contract. The domain simulation
// engine advances on its own virtual clock; the renderer measures its own visible-frame
// intervals. This test pins the decoupled-queue contract: neither side's advancement depends on
// the other, and the simulation layer stays free of any Babylon/render dependency.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

// The renderer module graph expects a browser-ish global surface; stub the minimum so the
// frame-interval window (a pure module export) can be imported headlessly.
class StubContext{constructor(){this.canvas=null;}createRadialGradient(){return {addColorStop(){}};}createLinearGradient(){return {addColorStop(){}};}createPattern(){return null;}createImageData(w=1,h=1){return {data:new Uint8ClampedArray(w*h*4),width:w,height:h};}getImageData(x=0,y=0,w=1,h=1){return this.createImageData(w,h);}putImageData(){}clearRect(){}fillRect(){}drawImage(){}fillText(){}measureText(){return {width:0};}}
class StubCanvas{constructor(w,h){this.width=w||1;this.height=h||1;this.style={};this._ctx=new StubContext();this._ctx.canvas=this;}getContext(){return this._ctx;}}
globalThis.OffscreenCanvas=StubCanvas;
globalThis.document={hidden:false,visibilityState:'visible',addEventListener(){},removeEventListener(){},
 createElement(tag){if(tag==='canvas')return new StubCanvas(1,1);return {style:{},setAttribute(){},addEventListener(){},removeEventListener(){},appendChild(){},classList:{add(){},remove(){},toggle(){}}};}};
globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};
const require=createRequire(import.meta.url);
globalThis.BABYLON=require('babylonjs');

const {SimulationEngine}=await import('../lab/simulation-engine.mjs');
const {createFrameIntervalWindow}=await import('../lab/renderer.mjs');

test('the simulation engine source carries no Babylon or renderer dependency',()=>{
 const source=readFileSync(new URL('../lab/simulation-engine.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(source,/babylon/i,'the domain simulation layer must not reference Babylon');
 assert.doesNotMatch(source,/renderer\.mjs/i,'the domain simulation layer must not reference the renderer');
 for(const m of source.matchAll(/from\s*'([^']+)'/g)){
  assert.ok(!/babylon|renderer/i.test(m[1]),'no render-layer import: '+m[1]);
 }
});

const makeProvider=()=>{
 let count=0;
 return {
  initialize(){count=0;},
  reset(){count=0;},
  step(stepMs){count+=stepMs;},
  snapshot(){return {count};},
  close(){},
 };
};

test('simulation ticks advance independently of rendered frames',()=>{
 const engine=new SimulationEngine(makeProvider(),{},{stepMs:100});
 const frameWindow=createFrameIntervalWindow(8);
 engine.start();
 for(let i=0;i<5;i++)engine.step();
 // Five simulation ticks happened; the render frame window saw nothing.
 assert.equal(engine.snapshot().clock.ticks,5);
 assert.equal(engine.snapshot().model.count,500);
 assert.equal(frameWindow.stats().samples,0,'simulation advancement never feeds the frame-interval window');
 // Render frames are then measured on their own schedule; the simulation clock is untouched.
 frameWindow.push(16.6);frameWindow.push(16.7);
 const stats=frameWindow.stats();
 assert.equal(stats.samples,2);
 assert.equal(stats.scope,'RECENT_VISIBLE_FRAME_INTERVALS');
 assert.equal(engine.snapshot().clock.ticks,5,'rendered frames never advance the simulation clock');
 engine.stop();engine.close();
});

test('a paused simulation holds its clock while the render loop keeps measuring',()=>{
 const engine=new SimulationEngine(makeProvider(),{},{stepMs:50});
 engine.start();engine.step();engine.pause();
 const frameWindow=createFrameIntervalWindow(4);
 for(const ms of [16.6,16.8,17.1,16.9])frameWindow.push(ms);
 assert.equal(engine.snapshot().status,'paused');
 assert.equal(engine.snapshot().clock.ticks,1,'a paused simulation holds its virtual clock');
 assert.equal(frameWindow.stats().samples,4,'the render loop is unaffected by simulation state');
 const resumed=engine.resume();
 assert.equal(resumed.status,'running');
 engine.step();
 assert.equal(engine.snapshot().clock.ticks,2);
 engine.close();
});