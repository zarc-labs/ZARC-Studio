// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Acceptance tests for simulation-result admission: the real SimulationEngine
// producer feeds the real data-store consumer (mission §43 simulation result
// management). No mocks: the engine runs headless with a deterministic provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createDataStore,admitSimulationResult} from '../lab/w3-data-platform.mjs';
import {SimulationEngine} from '../lab/simulation-engine.mjs';

function oscillator(){
 let energy=0,steps=0;
 return {
  initialize(){energy=0;steps=0;},
  reset(){energy=0;steps=0;},
  step(dtMs){energy+=dtMs*0.5;steps++;},
  snapshot(){return {energy,steps};},
  close(){},
 };
}

test('a stopped engine run admits as a complete simulation-result with clock-derived metrics',()=>{
 const store=createDataStore();
 const engine=new SimulationEngine(oscillator(),{},{seed:3,stepMs:50});
 engine.start();
 engine.step();engine.step();engine.step();
 const running=admitSimulationResult(store,engine.snapshot(),{id:'run-a',recordedAtMs:1000,model:'oscillator',source:'simulation-engine',metrics:{peak:1.5}});
 assert.equal(running.kind,'simulation-result');
 assert.equal(running.data.status,'incomplete');
 assert.equal(running.data.metrics.ticks,3);
 assert.equal(running.data.metrics.stepMs,50);
 assert.equal(running.data.metrics.peak,1.5);
 assert.equal(running.data.model,'oscillator');
 assert.deepEqual(running.tags,['simulation']);
 engine.stop();
 const final=admitSimulationResult(store,engine.snapshot(),{id:'run-b',recordedAtMs:2000,model:'oscillator',source:'simulation-engine',derivedFrom:['run-a']});
 assert.equal(final.data.status,'complete');
 assert.deepEqual(final.provenance.derivedFrom,['run-a']);
 const integrity=store.checkIntegrity();
 assert.equal(integrity.byKind['simulation-result'],2);
 const chain=store.provenanceOf('run-b');
 assert.deepEqual(chain.ancestors,['run-a']);
});

test('admission refuses malformed engine output and bad provenance',()=>{
 const store=createDataStore();
 const base={id:'x',recordedAtMs:0,model:'m',source:'s'};
 assert.throws(()=>admitSimulationResult(store,{version:2,status:'stopped',clock:{ticks:0,stepMs:10}},base),/snapshot required/);
 assert.throws(()=>admitSimulationResult(store,{version:1,status:'failed',clock:{ticks:0,stepMs:10}},base),/Invalid engine snapshot status/);
 assert.throws(()=>admitSimulationResult(store,{version:1,status:'stopped',clock:{ticks:-1,stepMs:10}},base),/Invalid engine clock/);
 assert.throws(()=>admitSimulationResult(store,{version:1,status:'stopped',clock:{ticks:0,stepMs:10}},{...base,model:''}),/model name/);
 assert.throws(()=>admitSimulationResult(store,{version:1,status:'stopped',clock:{ticks:1,stepMs:10}},{...base,derivedFrom:['nope']}),/unknown record/);
 const engine=new SimulationEngine(oscillator(),{},{});
 engine.start();engine.step();
 const snapshot=engine.snapshot();
 admitSimulationResult(store,snapshot,{...base,id:'dup'});
 assert.throws(()=>admitSimulationResult(store,snapshot,{...base,id:'dup'}),/Duplicate record id/);
 // A metric value outside the admitted finite band is refused, not stored.
 assert.throws(()=>admitSimulationResult(store,snapshot,{...base,id:'big',metrics:{huge:1e13}}),/metric value/);
});