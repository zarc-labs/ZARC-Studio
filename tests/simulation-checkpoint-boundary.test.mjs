/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {SimulationEngine, MAX_SCENARIO_STEPS} from '../lab/simulation-engine.mjs';

// A deterministic in-process provider that supports a longer session than
// the existing portable checkpoint format. No native or physical execution.
function fixture(){
 let ticks=0, captures=0, restores=0;
 const provider={initialize(){},reset(){ticks=0},step(){ticks++},snapshot(){return {ticks}},close(){},
  checkpoint(){captures++;return {ticks}},restore(state,count){assert.equal(state.ticks,count);restores++;ticks=count}};
 const engine=new SimulationEngine(provider,{}, {stepMs:1});
 return {engine,captures:()=>captures,restores:()=>restores};
}

test('checkpoint at the existing maximum is restorable with exact logical time',()=>{
 const {engine:e,captures,restores}=fixture();
 e.start();for(let i=0;i<MAX_SCENARIO_STEPS;i++)e.step();e.pause();
 const before=e.snapshot(),checkpoint=e.checkpoint();
 assert.equal(captures(),1);assert.equal(checkpoint.ticks,MAX_SCENARIO_STEPS);
 e.resume();e.step();e.pause();assert.deepEqual(e.restore(checkpoint),before);
 assert.equal(restores(),1);e.close();
});

test('checkpoint beyond the restore limit refuses before invoking provider and preserves session',()=>{
 const {engine:e,captures,restores}=fixture();
 e.start();for(let i=0;i<=MAX_SCENARIO_STEPS;i++)e.step();
 const before=e.snapshot();
 assert.throws(()=>e.checkpoint(),{code:'limit-exceeded'});
 assert.equal(captures(),0);assert.deepEqual(e.snapshot(),before);
 assert.equal(e.step().clock.ticks,MAX_SCENARIO_STEPS+2);
 e.pause();const paused=e.snapshot();
 assert.throws(()=>e.restore({version:1,stepMs:1,ticks:MAX_SCENARIO_STEPS+1,provider:{ticks:MAX_SCENARIO_STEPS+1}}),{code:'invalid-input'});
 assert.equal(restores(),0);assert.deepEqual(e.snapshot(),paused);
 e.reset();assert.equal(e.checkpoint().ticks,0);assert.equal(captures(),1);e.close();
});
