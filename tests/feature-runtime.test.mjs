// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {Mission} from '../studio/mission.mjs';
import {FeatureRuntime,FEATURE_CATALOG,validateCatalog} from '../studio/feature-runtime.mjs';
const running=()=>{const m=new Mission();m.command('start');m.command('tick');return m;};
test('catalog dependencies reject cycles and unknown features',()=>{
  const catalog=structuredClone(FEATURE_CATALOG);
  catalog['cabin-comfort'].dependencies=['comfort-package'];
  assert.throws(()=>validateCatalog(catalog),/DEPENDENCY_CYCLE/);
  catalog['cabin-comfort'].dependencies=['missing'];
  assert.throws(()=>validateCatalog(catalog),/UNKNOWN_FEATURE/);
});
test('activation resolves dependencies, executes board models and replays outputs',()=>{
  const m=running(),f=new FeatureRuntime(m);
  const v=f.activate('comfort-package');
  assert.deepEqual(v.active,['cabin-comfort','welcome-lighting','comfort-package']);
  assert.deepEqual(v.used,{cpu:22,memory:14});
  assert.equal(v.outputs.fan,0.2);assert.equal(v.outputs.lamp,1);
  m.command('sensor-input',{sensor:'temperature',value:25});
  assert.equal(f.step().outputs.fan,0.5);
  f.disable('cabin-comfort');
  assert.deepEqual(f.view().active,['welcome-lighting']);
  assert.equal(m.lab.boardOutputs.fan,undefined);
  assert.deepEqual(m.replay().view(),m.view());
  assert.equal(f.export().origin,'BEHAVIOURAL_SIMULATION');
});
test('budget rejection leaves active services and outputs unchanged',()=>{
  const m=running(),f=new FeatureRuntime(m,{budget:{cpu:12,memory:8}});
  f.activate('cabin-comfort');
  assert.throws(()=>f.activate('comfort-package'),/RESOURCE_BUDGET/);
  assert.deepEqual(f.view().active,['cabin-comfort']);
  assert.equal(m.lab.boardOutputs.fan,0.2);
});
test('configuration changes the observed output and rejects invalid targets',()=>{
  const m=running(),f=new FeatureRuntime(m);
  f.activate('cabin-comfort');
  const v=f.configure('cabin-comfort',{targetTemperature:16});
  assert.ok(Math.abs(v.outputs.fan-0.6)<1e-9);
  assert.throws(()=>f.configure('cabin-comfort',{targetTemperature:40}),/INVALID_TARGET/);
  assert.equal(f.view().targetTemperatures['cabin-comfort'],16);
  assert.deepEqual(m.replay().view(),m.view());
});
test('sensor loss disables features and records recovery',()=>{
  const m=running(),f=new FeatureRuntime(m);f.activate('comfort-package');
  m.command('sensor-connection',{sensor:'temperature',connected:false});
  assert.throws(()=>f.step(),/DEPENDENCY_UNAVAILABLE/);
  assert.deepEqual(f.view().active,[]);assert.deepEqual(m.lab.boardOutputs,{});
  assert.ok(f.export().events.some(e=>e.kind==='recovered-to-disabled'));
  assert.deepEqual(m.replay().view(),m.view());
});
test('reject invalid outputs, stopped vehicle and conflicting board ownership',()=>{
  const m=new Mission(),f=new FeatureRuntime(m);
  assert.throws(()=>f.activate('cabin-comfort'),/START_VEHICLE/);
  assert.throws(()=>m.command('feature-outputs',{outputs:{fan:2}}),/INVALID_FEATURE_OUTPUTS/);
  m.command('board-attach',{board:'virtual-body',program:'climate',bindings:{temperature:'temperature',fan:'fan'}});
  m.command('start');m.command('tick');
  assert.throws(()=>f.activate('cabin-comfort'),/BOARD_OUTPUTS_ALREADY_OWNED/);
});

