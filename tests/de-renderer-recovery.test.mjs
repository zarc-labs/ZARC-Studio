/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S47-11: tested renderer-crash/failure recovery path. The bounded
   recovery controller in lab/renderer.mjs is exercised headlessly on a virtual
   clock: detection, bounded retry with deterministic backoff, quality
   degradation between attempts, loud terminal fallback on budget exhaustion and
   honest refusal of out-of-order transitions. Modelled recovery decisions only;
   no live GPU-crash injection, no hardware claim. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRendererFailureRecovery,RENDERER_RECOVERY_LIMITS,attachContextLossRecovery} from '../lab/renderer.mjs';

test('renderer failure detection and bounded recovery follow the declared state machine',()=>{
  const recovery=createRendererFailureRecovery({rendererId:'test-viewport',maxAttempts:3,baseBackoffMs:100,backoffFactor:2,maxBackoffMs:800});
  assert.equal(recovery.snapshot().state,'healthy');
  const failed=recovery.detectFailure(1000,'context-lost','WebGL context lost under load');
  assert.equal(failed.state,'failed');
  assert.equal(failed.failure.kind,'context-lost');
  assert.equal(failed.measuredHere,false);
  // First attempt restarts the render loop.
  const first=recovery.attemptRecovery(1100);
  assert.equal(first.action,'restart-render-loop');
  assert.equal(first.attempt,1);
  // A failed attempt backs off deterministically and stays visible.
  const backoff=recovery.failRecovery(1200);
  assert.equal(backoff.state,'backoff');
  assert.equal(backoff.attempts,1);
  assert.equal(backoff.backoffMs,200);
  assert.equal(backoff.nextAttemptAt,1400);
  // Later attempts degrade quality instead of hammering the same path.
  const second=recovery.attemptRecovery(1400);
  assert.equal(second.action,'degrade-quality');
  assert.equal(second.attempt,2);
  const recovered=recovery.confirmRecovery(1500);
  assert.equal(recovered.state,'healthy');
  assert.equal(recovered.attempts,0);
  assert.equal(recovered.failure,null);
  // Every transition is recorded with its virtual timestamp.
  assert.ok(recovered.history.length>=5);
  assert.ok(recovered.history.every(e=>Number.isFinite(e.at)&&e.from&&e.to));
});

test('renderer recovery exhausts into a loud fallback, never a silent drop',()=>{
  const recovery=createRendererFailureRecovery({maxAttempts:2,baseBackoffMs:50,backoffFactor:2,maxBackoffMs:400});
  recovery.detectFailure(0,'frame-error','repeated frame callback exceptions');
  recovery.attemptRecovery(10);
  const first=recovery.failRecovery(20);
  assert.equal(first.state,'backoff');
  recovery.attemptRecovery(60);
  const exhausted=recovery.failRecovery(70);
  assert.equal(exhausted.state,'fallback');
  assert.equal(exhausted.attempts,2);
  assert.equal(exhausted.nextAttemptAt,null);
  assert.match(exhausted.history.at(-1).detail,/attempt budget exhausted/);
  // The terminal state refuses further recovery decisions loudly.
  assert.throws(()=>recovery.attemptRecovery(80),/outside a failure or backoff/);
  // A second failure cannot be detected on top of a failed viewport.
  const recovery2=createRendererFailureRecovery();
  recovery2.detectFailure(0,'engine-disposed','engine disposed under crash');
  assert.throws(()=>recovery2.detectFailure(1,'context-lost'),/outside a healthy viewport/);
  assert.throws(()=>recovery2.confirmRecovery(2),/outside an attempted recovery/);
  assert.throws(()=>recovery2.attemptRecovery(Number.NaN),/virtual time/);
  assert.throws(()=>createRendererFailureRecovery({maxAttempts:RENDERER_RECOVERY_LIMITS.maxAttempts+1}),/attempt budget/);
});
/* PRD-290: the taxonomy listed 'context-lost' while no product code could report it. These tests
   drive attachContextLossRecovery with a stub engine/observable pair and a stub canvas — the same
   headless contract the render-loop controller is tested against. They prove the wiring emits the
   kind, keeps one record per loss when both sources are attached, and detaches; they do NOT prove a
   real browser fires the event (no local browser in this lane). */
const stubObservable=()=>{const handlers=new Set();return {add:fn=>{handlers.add(fn);return fn;},remove:fn=>handlers.delete(fn),fire:()=>[...handlers].map(fn=>fn())};};
const stubCanvas=()=>{const map=new Map();return {listeners:map,addEventListener:(name,fn)=>map.set(name,fn),removeEventListener:name=>map.delete(name),
 has:name=>map.has(name),fire:(name,event)=>map.get(name)?.(event)};};

test('context loss reaches the recovery recorder as context-lost and recovery returns to healthy',()=>{
  const engine={onContextLostObservable:stubObservable(),onContextRestoredObservable:stubObservable()};
  const recovery=createRendererFailureRecovery({rendererId:'wired-viewport',maxAttempts:2,baseBackoffMs:100,backoffFactor:2,maxBackoffMs:400});
  let lost=null,restored=null;
  const attach=attachContextLossRecovery({engine,recovery,clock:()=>42,onLost:info=>{lost=info;},onRestored:info=>{restored=info;}});
  assert.deepEqual(attach.sources,['engine-observables']);
  engine.onContextLostObservable.fire();
  assert.equal(recovery.snapshot().failure.kind,'context-lost','the wired loss must be the taxonomy kind');
  assert.equal(recovery.snapshot().state,'failed');
  assert.equal(recovery.snapshot().failure.at,42,'the caller clock is the record time');
  assert.equal(lost.state,'failed');assert.equal(lost.losses,1);
  engine.onContextRestoredObservable.fire();
  assert.equal(restored.from,'failed');assert.equal(restored.state,'healthy');
  assert.equal(recovery.snapshot().failure,null,'a restored context must not stay an open failure');
  assert.deepEqual(recovery.snapshot().history.map(e=>e.action),['detect','attempt','recovered']);
  assert.deepEqual(recovery.snapshot().history.map(e=>e.detail),['context-lost','restart-render-loop',null]);
  // second loss/recover cycle stays in contract
  engine.onContextLostObservable.fire();assert.equal(recovery.snapshot().state,'failed');
  engine.onContextRestoredObservable.fire();assert.equal(recovery.snapshot().state,'healthy');
  assert.equal(attach.losses(),2);assert.equal(attach.restores(),2);
  attach.close();
  engine.onContextLostObservable.fire();
  assert.equal(recovery.snapshot().state,'healthy','detach must stop emitting');
});

test('a canvas listener is enough, it prevents the default, and one loss stays one record',()=>{
  const canvas=stubCanvas();let prevented=0,repaints=0;
  const recovery=createRendererFailureRecovery({rendererId:'canvas-viewport',maxAttempts:2,baseBackoffMs:100,backoffFactor:2,maxBackoffMs:400});
  const attach=attachContextLossRecovery({canvas,recovery,onRestored:()=>{repaints+=1;}});
  assert.deepEqual(attach.sources,['canvas-listeners']);
  assert.ok(canvas.has('webglcontextlost')&&canvas.has('webglcontextrestored'),'both canvas events must be observed');
  canvas.fire('webglcontextlost',{preventDefault:()=>{prevented+=1;}});
  assert.equal(prevented,1,'preventDefault is what allows webglcontextrestored to fire at all');
  assert.equal(recovery.snapshot().failure.kind,'context-lost');
  canvas.fire('webglcontextrestored');
  assert.equal(recovery.snapshot().state,'healthy');assert.equal(repaints,1);
  // a loss arriving from both sources for one event must stay one record, not a throw outside healthy
  const engine={onContextLostObservable:stubObservable(),onContextRestoredObservable:stubObservable()};
  const dual=stubCanvas();let dualPrevented=0;
  const dualRecovery=createRendererFailureRecovery({rendererId:'dual-viewport',maxAttempts:2,baseBackoffMs:100,backoffFactor:2,maxBackoffMs:400});
  const both=attachContextLossRecovery({engine,canvas:dual,recovery:dualRecovery});
  assert.deepEqual(both.sources,['engine-observables','canvas-listeners']);
  engine.onContextLostObservable.fire();
  dual.fire('webglcontextlost',{preventDefault:()=>{dualPrevented+=1;}});
  assert.equal(dualPrevented,1);
  assert.equal(both.losses(),1,'two sources for one loss must count once');
  assert.equal(dualRecovery.snapshot().history.length,1,'and record one detection');
  assert.equal(dualRecovery.snapshot().state,'failed');
  dual.fire('webglcontextrestored');
  engine.onContextRestoredObservable.fire();
  assert.equal(both.restores(),1,'and one recovery');
  assert.equal(dualRecovery.snapshot().state,'healthy');
  // detach stops both channels
  both.close();
  engine.onContextLostObservable.fire();dual.fire('webglcontextlost',{preventDefault:()=>{dualPrevented+=1;}});
  assert.equal(dualPrevented,1,'after close the canvas must be inert');
  assert.equal(dualRecovery.snapshot().state,'healthy','after close the engine must be inert');
  assert.equal(dual.has('webglcontextlost'),false,'close must remove the canvas listeners');
  assert.equal(engine.onContextLostObservable.handlers?.size??0,0);
  attach.close();
  canvas.fire('webglcontextlost',{preventDefault:()=>{prevented+=1;}});
  assert.equal(prevented,1,'close removed the single-source canvas listener too');
  assert.equal(attach.lost(),false);
});

test('the wiring refuses to pretend it is attached to nothing',()=>{
  const recovery=createRendererFailureRecovery({rendererId:'guard-viewport'});
  assert.throws(()=>attachContextLossRecovery({recovery}),/engine observable or a canvas listener/);
  assert.throws(()=>attachContextLossRecovery({canvas:stubCanvas()}),/renderer failure recorder/);
});

/* PRD-290 second half: studio/demo-shell.mjs constructs its engine with {doNotHandleContextLost:true}
   and stays import-free by design (the served page hands it the Babylon UMD global), so it cannot
   reuse attachContextLossRecovery. tests/demo-shell.test.mjs needs the admitted babylonjs package,
   which is not installed in this lane, so the demo-shell leg is asserted over the committed module
   text here: the opt-out must be paired with its own canvas handler. */
test('the demo shell handles the context loss its engine opts out of',()=>{
  const source=readFileSync(new URL('../studio/demo-shell.mjs',import.meta.url),'utf8');
  assert.match(source,/\{doNotHandleContextLost:true\}/,'the boot keeps the documented opt-out');
  assert.ok(!/^\s*import\s/m.test(source),'studio/demo-shell.mjs is import-free by its own header');
  assert.match(source,/addEventListener\?\.\('webglcontextlost'/,'a lost surface needs a listener');
  assert.match(source,/addEventListener\?\.\('webglcontextrestored'/,'a restored surface needs a listener');
  assert.match(source,/event\?\.preventDefault\?\.\(\)/,'preventDefault is required for the browser to restore at all');
  // the loss has to be visible in the status line, not swallowed
  const lostMessage=/setStatus\(surfaceLost\?'(WebGL drawing buffer lost[^']*)'/.exec(source);
  assert.ok(lostMessage,'the status line must state the lost surface');
  assert.match(lostMessage[1],/demo paused/,'and state that the demo stopped drawing');
  // and it must not claim a repaint Babylon cannot honour
  assert.match(source,/catch\{setStatus\('WebGL drawing buffer restored[^']*reload[^']*'\);/,
   'a failed repaint after restore must ask for a reload instead of asserting recovery');
});
