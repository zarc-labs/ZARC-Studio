import {CODES,StudioError,expect} from './errors.mjs';

/* Deterministic fixed-step time. Wall time is an input, never a source: the
   same sequence of deltas produces the same sequence of ticks on every host,
   which is what makes a recorded scenario reproducible. */
export const MAX_STEP_MS=250,MAX_TICKS=64;
export class Clock{
 constructor({stepMs=10,maxTicks=MAX_TICKS}={}){
  expect(Number.isFinite(stepMs)&&stepMs>0,'invalid-input','Step must be a positive number of milliseconds');
  expect(Number.isInteger(maxTicks)&&maxTicks>0&&maxTicks<=MAX_TICKS,'invalid-input','maxTicks must be 1-'+MAX_TICKS);
  this.stepMs=stepMs;this.maxTicks=maxTicks;this.reset();
 }
 reset(){this.elapsedMs=0;this.ticks=0;this.pendingMs=0;this.droppedMs=0;return this}
 /* A delta is clamped before it is accumulated: a suspended tab or a paused
    debugger must not fast-forward the simulation by minutes. */
 advance(deltaMs){
  expect(Number.isFinite(deltaMs),'invalid-input','Delta must be a finite number of milliseconds');
  expect(deltaMs>=0,'invalid-input','Delta must not be negative',{deltaMs});
  const clamped=Math.min(deltaMs,MAX_STEP_MS);
  this.droppedMs+=deltaMs-clamped;this.pendingMs+=clamped;
  let fired=0;
  while(this.pendingMs>=this.stepMs&&fired<this.maxTicks){
   this.pendingMs-=this.stepMs;this.elapsedMs+=this.stepMs;this.ticks+=1;fired+=1;
  }
  if(this.pendingMs>=this.stepMs){const excess=Math.floor(this.pendingMs/this.stepMs)*this.stepMs;this.pendingMs-=excess;this.droppedMs+=excess}
  return fired;
 }
 get seconds(){return this.elapsedMs/1000}
 get state(){return{stepMs:this.stepMs,ticks:this.ticks,elapsedMs:this.elapsedMs,pendingMs:this.pendingMs,droppedMs:this.droppedMs}}
}
/* Run a fixed number of steps against a sink; used by tests and by headless
   scenarios that need an exact tick count rather than a wall-clock bound. */
export function runSteps(clock,sink,steps){
 expect(Number.isInteger(steps)&&steps>0,'invalid-input','steps must be a positive integer');
 for(let index=0;index<steps;index+=1){const fired=clock.advance(clock.stepMs);if(fired!==1)throw new StudioError(CODES.INTERNAL,'Fixed step did not produce exactly one tick',{fired});if(sink)sink(clock.state,index)}
 return clock.state;
}
