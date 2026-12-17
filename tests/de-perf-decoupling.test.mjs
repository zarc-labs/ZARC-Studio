// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Decoupling contract tests (mission §46 simulation/rendering decoupling).
// These tests assert the structural contract between the headless simulation
// engine (domain layer) and the renderer (view layer): one-directional
// dependencies, serializable snapshots, logical-time frame pacing and
// deterministic replay. No renderer or GPU is exercised here; the contract is
// about module boundaries and engine behaviour, not hardware performance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { SimulationEngine, replayScenario } from '../lab/simulation-engine.mjs';

const importsOf = file => {
 const source = readFileSync(new URL(file, import.meta.url), 'utf8');
 return [...source.matchAll(/from\s+'([^']+)'/g)].map(match => match[1]);
};

function oscillator() {
 let energy = 0, steps = 0;
 return {
  initialize() { energy = 0; steps = 0; },
  reset() { energy = 0; steps = 0; },
  step(dtMs) { energy += dtMs * 0.25; steps++; },
  snapshot() { return { energy, steps }; },
  close() {},
 };
}

test('the simulation engine never depends on the view layer', () => {
 const engineDeps = importsOf('../lab/simulation-engine.mjs');
 for (const dep of engineDeps) {
  assert.ok(!dep.includes('renderer'), 'engine must not import the renderer: ' + dep);
  assert.ok(!dep.startsWith('../view/') && !dep.startsWith('view/'), 'engine must not import view modules: ' + dep);
 }
 // The engine depends only on core primitives.
 for (const dep of engineDeps) assert.ok(dep.startsWith('../core/'), 'unexpected engine dependency: ' + dep);
});

test('the renderer does not pull the simulation engine in as a hard dependency', () => {
 // One-directional coupling: the view layer may sit above the domain, but the
 // engine snapshot (not the engine) is the only data the two share.
 const rendererDeps = importsOf('../lab/renderer.mjs');
 for (const dep of rendererDeps) {
  assert.ok(!dep.includes('simulation-engine'), 'renderer must not import the simulation engine: ' + dep);
 }
});

test('engine snapshots are plain serializable data', () => {
 const engine = new SimulationEngine(oscillator(), {}, { seed: 5, stepMs: 40 });
 engine.start();
 engine.step();
 const snapshot = engine.snapshot();
 const round = JSON.parse(JSON.stringify(snapshot));
 assert.deepEqual(round, snapshot);
 assert.equal(round.version, 1);
 assert.equal(round.clock.stepMs, 40);
 engine.close();
});

test('frame pacing is logical, not wall-clock: ticks track steps deterministically', () => {
 const engine = new SimulationEngine(oscillator(), {}, { seed: 5, stepMs: 40 });
 engine.start();
 for (let i = 1; i <= 4; i++) {
  const snapshot = engine.step();
  assert.equal(snapshot.clock.ticks, i, 'each step advances exactly one logical tick');
  assert.equal(snapshot.clock.elapsedMs, i * 40, 'elapsed time is ticks*stepMs, independent of wall time');
 }
 engine.stop();
});

test('identical engines replay identically and snapshots repeat across runs', () => {
 const runOnce = () => {
  const engine = new SimulationEngine(oscillator(), {}, { seed: 11, stepMs: 25 });
  engine.start();
  const snapshots = [];
  for (let i = 0; i < 5; i++) snapshots.push(engine.step());
  engine.stop();
  return snapshots;
 };
 assert.deepEqual(runOnce(), runOnce());
 const replay = inputs => {
  const engine = new SimulationEngine(oscillator(), {}, { seed: 11, stepMs: 25 });
  return replayScenario(engine, inputs, { captureLimit: 8 });
 };
 const inputs = [{}, {}, {}];
 const a = replay(inputs), b = replay(inputs);
 assert.deepEqual(a.frames, b.frames);
 assert.equal(a.dropped, b.dropped);
 assert.deepEqual(a.final.model, b.final.model);
});
// W2-CLOSURE §46 (S46-18) additions: the frame-interval window separation and the paused-clock
// contract. The renderer module graph expects a browser-ish global surface, so stub the minimum
// and import the pure frame-interval export dynamically; the simulation engine rides the static
// import above.
globalThis.OffscreenCanvas=class{constructor(w,h){this.width=w||1;this.height=h||1;this.style={};this._ctx=new class{constructor(){this.canvas=null;}createRadialGradient(){return{addColorStop(){}};}createLinearGradient(){return{addColorStop(){}};}createPattern(){return null;}createImageData(w=1,h=1){return{data:new Uint8ClampedArray(w*h*4),width:w,height:h};}getImageData(x=0,y=0,w=1,h=1){return this.createImageData(w,h);}putImageData(){}clearRect(){}fillRect(){}drawImage(){}fillText(){}measureText(){return{width:0};}};this._ctx.canvas=this;}getContext(){return this._ctx;}};
globalThis.document={hidden:false,visibilityState:'visible',addEventListener(){},removeEventListener(){},
 createElement(tag){if(tag==='canvas')return new globalThis.OffscreenCanvas(1,1);return {style:{},setAttribute(){},addEventListener(){},removeEventListener(){},appendChild(){},classList:{add(){},remove(){},toggle(){}}};}};
globalThis.addEventListener=()=>{};globalThis.removeEventListener=()=>{};
const nodeRequire=createRequire(import.meta.url);
globalThis.BABYLON=nodeRequire('babylonjs');
const {createFrameIntervalWindow}=await import('../lab/renderer.mjs');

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

test('the simulation engine source carries no Babylon or renderer dependency',()=>{
 const source=readFileSync(new URL('../lab/simulation-engine.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(source,/babylon/i,'the domain simulation layer must not reference Babylon');
 assert.doesNotMatch(source,/renderer\.mjs/i,'the domain simulation layer must not reference the renderer');
 for(const m of source.matchAll(/from\s*'([^']+)'/g)){
  assert.ok(!/babylon|renderer/i.test(m[1]),'no render-layer import: '+m[1]);
 }
});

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
