// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {CODES,expect} from './errors.mjs';

/* Deterministic fixed-step time. Wall time is an input, never a source: the
   same sequence of deltas produces the same sequence of ticks on every host,
   which is what makes a recorded scenario reproducible. */
/** Maximum wall-time delta (ms) accepted per {@link Clock#advance} call; larger deltas are clamped. */
export const MAX_STEP_MS=250;
/** Default maximum number of fixed steps per {@link Clock#advance} call. */
export const MAX_TICKS=64;
/**
 * Deterministic fixed-step logical clock. Wall time is an input, never a
 * source: the same sequence of deltas produces the same sequence of ticks
 * on every host, which keeps recorded scenarios reproducible.
 */
export class Clock{
 constructor({stepMs=10,maxTicks=MAX_TICKS}={}){
  expect(Number.isFinite(stepMs)&&stepMs>0,'invalid-input','Step must be a positive number of milliseconds');
  expect(Number.isInteger(maxTicks)&&maxTicks>0&&maxTicks<=MAX_TICKS,'invalid-input','maxTicks must be 1-'+MAX_TICKS);
  this.stepMs=stepMs;this.maxTicks=maxTicks;this.reset();
 }
 /** Reset all counters and ticks. @returns {this} */
 reset(){this.elapsedMs=0;this.ticks=0;this.pendingMs=0;this.droppedMs=0;return this}
 /** @private Advance one internal tick; throws when the safe-integer range is exhausted. */
 #tick(){
  const next=this.ticks+1,elapsed=next*this.stepMs;
  expect(Number.isSafeInteger(next)&&Number.isFinite(elapsed),CODES.LIMIT_EXCEEDED,'Logical clock range exhausted');
  this.ticks=next;this.elapsedMs=elapsed;
 }
 /* A deliberate logical step is not wall time. Keep any partial wall-time
    remainder and dropped-time diagnostics unchanged. */
 /** Advance the clock by one fixed step. @returns {object} clock state snapshot. */
 step(){this.#tick();return this.state}
 /**
  * Accumulate a wall-time delta, clamped to {@link MAX_STEP_MS}, and fire
  * as many fixed steps as the accumulated remainder admits.
  * @param {number} deltaMs — non-negative finite milliseconds.
  * @returns {number} the number of fixed steps that fired.
  */
 advance(deltaMs){
  expect(Number.isFinite(deltaMs),'invalid-input','Delta must be a finite number of milliseconds');
  expect(deltaMs>=0,'invalid-input','Delta must not be negative',{deltaMs});
  const clamped=Math.min(deltaMs,MAX_STEP_MS);
  // Calculate the prospective state first: an overflow must not partially advance a run.
  let dropped=this.droppedMs+(deltaMs-clamped),pending=this.pendingMs+clamped;
  let ticks=this.ticks,elapsed=this.elapsedMs,fired=0;
  expect(Number.isFinite(dropped)&&Number.isFinite(pending),CODES.LIMIT_EXCEEDED,'Clock accumulation range exhausted');
  while(pending>=this.stepMs&&fired<this.maxTicks){
   const next=ticks+1,nextElapsed=next*this.stepMs;
   expect(Number.isSafeInteger(next)&&Number.isFinite(nextElapsed),CODES.LIMIT_EXCEEDED,'Logical clock range exhausted');
   ticks=next;elapsed=nextElapsed;pending-=this.stepMs;fired+=1;
  }
  if(pending>=this.stepMs){
   // Remainder avoids overflow in the quotient for tiny positive steps.
   const remainder=pending%this.stepMs;dropped+=pending-remainder;pending=remainder;
  }
  expect(Number.isFinite(dropped)&&Number.isFinite(pending),CODES.LIMIT_EXCEEDED,'Clock accumulation range exhausted');
  this.droppedMs=dropped;this.pendingMs=pending;this.ticks=ticks;this.elapsedMs=elapsed;
  return fired;
 }
 /** Elapsed time expressed in seconds. @returns {number} */
 get seconds(){return this.elapsedMs/1000}
 /** Current clock state: step size, tick count, elapsed, pending and dropped milliseconds. */
 get state(){return{stepMs:this.stepMs,ticks:this.ticks,elapsedMs:this.elapsedMs,pendingMs:this.pendingMs,droppedMs:this.droppedMs}}
}
/* Run a fixed number of steps against a sink; used by tests and by headless
   scenarios that need an exact tick count rather than a wall-clock bound. */
/**
 * Run a fixed number of logical steps against an optional sink callback.
 * Used by tests and by headless scenarios that need an exact tick count.
 * @param {Clock} clock
 * @param {Function|null} sink — called with (state, index) per step, or null.
 * @param {number} steps — positive safe integer.
 * @returns {object} final clock state.
 */
export function runSteps(clock,sink,steps){
 expect(Number.isSafeInteger(steps)&&steps>0,'invalid-input','steps must be a positive safe integer');
 expect(clock instanceof Clock,'invalid-input','clock must be a Clock');
 expect(sink==null||typeof sink==='function','invalid-input','sink must be a function or null');
 for(let index=0;index<steps;index+=1){const snapshot=clock.step();if(sink)sink(snapshot,index)}
 return clock.state;
}
