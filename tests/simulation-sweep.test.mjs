// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {Project} from '../lab/domain.mjs';
import {runParameterSweep,SWEEP_LIMITS} from '../lab/simulation-sweep.mjs';
import {createReferenceSimulation} from '../lab/simulation-reference.mjs';
import {replayScenario} from '../lab/simulation-engine.mjs';

const inputs=Array.from({length:5},()=>({throttle:.6}));
test('SIM-023 Cartesian sweep is ordered, repeatable and isolated',()=>{
  const project=new Project(),before=project.snapshot(),axes={traction:[2,4],drag:[.2,.4]};
  const a=runParameterSweep({project,seed:42,inputs,axes});
  const b=runParameterSweep({project,seed:42,inputs,axes:{drag:[.2,.4],traction:[2,4]}});
  assert.deepEqual(a,b);assert.deepEqual(project.snapshot(),before);
  assert.deepEqual(a.axisOrder,['drag','traction']);
  assert.deepEqual(a.runs.map(r=>[r.parameters.drag,r.parameters.traction]),[[.2,2],[.2,4],[.4,2],[.4,4]]);
  assert.ok(a.runs[1].vehicle.speed>a.runs[0].vehicle.speed);
  assert.equal(a.sourceKind,'simulated');
  for(const r of a.runs){
    const candidate=structuredClone(before);candidate.parameters=r.parameters;
    const engine=createReferenceSimulation(candidate,{seed:42});
    try{const expected=replayScenario(engine,inputs,{captureLimit:0}).final;
      assert.deepEqual(r.vehicle,expected.model.vehicle);assert.equal(r.logicalTimeMs,500);assert.equal(r.ticks,5);
    }finally{engine.close();}
  }
});
test('SIM-023 rejects unsupported, duplicate, nonfinite and excessive axes or scenarios',()=>{
  for(const axes of [{},{target:[1]},{drag:[]},{drag:[NaN]},{drag:[2.01]},{mass:[99]},{traction:[1,1]},{traction:Array(2)},{mass:[100,101,102,103,104,105],drag:[0,.1,.2,.3,.4,.5]}]){
    assert.throws(()=>runParameterSweep({inputs,axes}),/sweep/i);
  }
  assert.throws(()=>runParameterSweep({inputs:[],axes:{drag:[0]}}),/scenario/i);
  assert.throws(()=>runParameterSweep({inputs:Array(5001).fill({}),axes:{drag:[0,1]}}),/total step/i);
  assert.throws(()=>runParameterSweep({inputs:[{unknown:1}],axes:{drag:[0]}}));
});
test('SIM-023 exact run boundary and inclusive parameter bounds',()=>{
  const values=Array.from({length:SWEEP_LIMITS.runs},(_,i)=>i/31*2);
  const a=runParameterSweep({inputs:[{}],axes:{drag:values,mass:[100],traction:[15]}});
  assert.equal(a.runs.length,32);assert.equal(a.runs[0].parameters.drag,0);assert.equal(a.runs.at(-1).parameters.drag,2);
});
test('SIM-023 headless fixture repeats byte-for-byte, records provenance and leaves legacy mode intact',()=>{
  const runner=fileURLToPath(new URL('../tools/simulation-headless.mjs',import.meta.url));
  const fixture=fileURLToPath(new URL('../examples/simulation-sweep.json',import.meta.url));
  const run=()=>spawnSync(process.execPath,[runner,fixture],{encoding:'utf8'});
  const a=run(),b=run();assert.equal(a.status,0,a.stderr);assert.equal(b.status,0,b.stderr);assert.equal(a.stdout,b.stdout);
  const report=JSON.parse(a.stdout);assert.match(report.scenarioSha256,/^[a-f0-9]{64}$/);assert.equal(report.runs.length,6);
  const legacy=spawnSync(process.execPath,[runner,fileURLToPath(new URL('../examples/simulation-scenario.json',import.meta.url))],{encoding:'utf8'});
  assert.equal(legacy.status,0,legacy.stderr);assert.ok(Array.isArray(JSON.parse(legacy.stdout).frames));
});
