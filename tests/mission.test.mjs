// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {Mission,runSuite} from '../studio/mission.mjs';
import {configureBoard} from '../studio/mission-board.mjs';

test('all demonstration requirements pass and replay deterministically',()=>{
  const results=runSuite();
  assert.equal(results.length,10);
  for(const r of results)assert.equal(r.status,'PASS',r.id+': '+(r.error??''));
});
test('delayed frames are not delivered early and faults discard queued frames',()=>{
  const m=new Mission();m.command('start');m.command('tick');
  m.command('delay',{bus:'CAN',ms:500});
  const seq=m.lab.sequence;m.command('tick');
  assert.ok(m.lab.log.some(r=>r.seq>seq&&r.bus==='CAN'&&r.action==='QUEUED'));
  assert.ok(!m.lab.log.some(r=>r.seq>seq&&r.bus==='CAN'&&r.action==='RECEIVE'));
  m.command('bus',{bus:'CAN',enabled:true});m.command('tick',{steps:5});
  assert.ok(m.lab.log.some(r=>r.seq>seq&&r.bus==='CAN'&&r.action==='DROP'));
});
test('replacement and OTA reject unsafe transitions',()=>{
  const m=new Mission();m.command('start');m.command('tick');
  assert.throws(()=>m.command('replace',{ecu:'gateway',vendor:'alternate'}));
  assert.throws(()=>m.command('ota-activate'));
  m.command('ota-stage',{version:'2.0.0'});m.command('ota-validate',{passed:false});
  assert.throws(()=>m.command('ota-activate'));
});
test('board pin admission and attachment enforce compatible devices and power state',()=>{
  assert.throws(()=>configureBoard('virtual-gateway',{fan:'fan'},'climate'));
  const m=new Mission();m.command('board-attach',{board:'virtual-body',program:'climate',bindings:{temperature:'temperature',fan:'fan'}});
  m.command('start');m.command('sensor',{sensor:'temperature',enabled:true,value:30});m.command('tick');
  assert.equal(m.lab.boardOutputs.fan,1);
  assert.throws(()=>m.command('board-detach'));
});
test('closed loop responds to sensor input and replay is isolated',()=>{
  const m=new Mission();m.command('start');m.command('tick');m.command('drive');m.command('target',{speed:10});
  m.command('sensor',{sensor:'speed',enabled:true,value:45});m.command('tick');
  assert.equal(m.lab.throttle,0);
  const old=m.replay(2);assert.notEqual(old.lab.mode,'PARKED');assert.notEqual(old.lab,m.lab);
  assert.throws(()=>m.replay(-1));
});
