/* SPDX-License-Identifier: MIT */
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {discoverRuntime,RuntimeSession} from '../runtime/bridge.mjs';

test('runtime supervisor negative and real process tests',{skip:process.platform!=='linux'},()=>{
 execFileSync('python3',['-B','tests/runtime_bridge_test.py'],{stdio:'inherit',timeout:30000});
});
const config={source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT,timeout:240};
const enabled=process.platform==='linux'&&!!config.source&&!!config.commit;
test('revision discovery and actual native runtime session',{skip:!enabled,timeout:300000},async()=>{
 const found=await discoverRuntime(config);
 assert.equal(found.source_revision,config.commit);
 const native=found.descriptors.find(p=>p.id==='native-service');
 assert.ok(native.capabilities.includes('run-batch'));
 assert.ok(native.unsupported.some(p=>p.capability==='step'));
 assert.equal(found.descriptors.find(p=>p.id==='renode-native').health,'unavailable');
 const parent=await mkdtemp(join(tmpdir(),'zarc-studio-runtime-'));
 try{
  const output=join(parent,'native');
  const session=new RuntimeSession({...config,profile:'native-service',output});
  const states=[];
  const unsubscribe=session.subscribe(s=>states.push(s.state));
  const result=await session.start();
  unsubscribe();
  assert.equal(result.state,'COMPLETED',result.error);
  assert.equal(result.origin,'fresh-native-core-scenario');
  assert.equal(result.source_revision,config.commit);
  assert.match(result.studio_revision,/^[a-f0-9]{40}$/);
  assert.deepEqual(states,['RUNNING','COMPLETED']);
  assert.deepEqual(result.observations.frames.map(f=>f.guest_epoch),[1,2,2]);
  assert.deepEqual(result.observations.frames.map(f=>f.service_available),[true,false,true]);
  const raw=await readFile(join(output,'provider.json'));
  assert.equal(createHash('sha256').update(raw).digest('hex'),result.provider_sha256);
  assert.equal(JSON.parse(raw).frames.length,3);
  assert.equal(session.cancel(),false);
  await assert.rejects(session.start(),/single-use/);
  const mismatch=new RuntimeSession({...config,commit:'0'.repeat(40),profile:'native-service',output:join(parent,'bad')});
  assert.equal((await mismatch.start()).state,'FAILED');
 }finally{await rm(parent,{recursive:true,force:true});}
});
for(const profile of ['host-socket','host-guest-pair','host-guests','native-core']){
 test('actual upstream '+profile,{skip:!enabled,timeout:300000},async()=>{
  const parent=await mkdtemp(join(tmpdir(),'zarc-studio-runtime-'));
  try{
   const result=await new RuntimeSession({...config,profile,output:join(parent,'run')}).start();
   assert.equal(result.state,'COMPLETED',result.error);
   assert.equal(result.source_revision,config.commit);
   if(profile==='host-socket'){
    assert.ok(result.observations.frames.length>0);
    assert.ok(result.observations.delivery);
   }else if(profile==='host-guest-pair'){
    assert.deepEqual(result.observations.frames.map(f=>f.b_observed_value),[10752,10752,10752]);
    assert.deepEqual(result.observations.frames.map(f=>f.a_available),[true,true,false]);
   }else assert.ok(result.observations.tests.every(t=>t.result==='PASS'));
  }finally{await rm(parent,{recursive:true,force:true});}
 });
}
