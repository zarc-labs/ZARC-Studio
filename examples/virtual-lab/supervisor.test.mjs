// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {LabSupervisor} from './supervisor.mjs';
const profile=(id,dependsOn=[])=>({id,dependsOn,command:process.execPath,args:['-e','setInterval(()=>{},1000)']});
test('reject invalid dependency graphs',()=>{
  assert.throws(()=>new LabSupervisor([profile('a',['b'])]),/UNKNOWN_DEPENDENCY/);
  assert.throws(()=>new LabSupervisor([profile('a',['b']),profile('b',['a'])]),/DEPENDENCY_CYCLE/);
});
test('enforce capacity and stop dependent processes first',async()=>{
  const lab=new LabSupervisor([profile('gateway'),profile('body',['gateway']),profile('extra')],{maxRunning:2});
  const events=[];lab.on('event',e=>events.push(e));
  try{
    await assert.rejects(lab.start('body'),/DEPENDENCY_NOT_RUNNING/);
    await lab.start('gateway');await lab.start('body');
    await assert.rejects(lab.start('extra'),/CAPACITY_EXCEEDED/);
    await lab.stop('gateway');
    assert.ok(lab.snapshot().every(p=>p.state==='STOPPED'));
    assert.ok(events.findIndex(e=>e.id==='body'&&e.state==='STOPPED')<events.findIndex(e=>e.id==='gateway'&&e.state==='STOPPED'));
  }finally{await lab.close();}
});
test('failed executable is reported and released',async()=>{
  const lab=new LabSupervisor([{id:'missing',command:'zarc-nonexistent-executable-18279',args:[]}]);
  await assert.rejects(lab.start('missing'));
  assert.equal(lab.snapshot()[0].state,'STOPPED');await lab.close();
});
