/* SPDX-License-Identifier: MIT */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {discoverRuntime,launchRuntime,providerRecord,ZARC_REVISION} from '../tools/runtime-bridge.mjs';

test('runtime discovery uses the shared contract and refuses interactive controls',()=>{
 const record=providerRecord('native-core',{origin:'NATIVE_RUNTIME_COMPONENT',mode:'batch',health:'unknown',cancellable:true});
 assert.equal(record.health,'unknown');
 assert.equal(record.authorization.state,'not-requested');
 assert.ok(record.capabilities.includes('launch-batch'));
 assert.ok(record.unsupported.some(x=>x.capability==='live-stimulus'));
 assert.ok(Object.isFrozen(record));
 const emulator=providerRecord('renode-native',{origin:'NATIVE_FIRMWARE_FIXTURE',mode:'batch',health:'unknown',cancellable:false});
 assert.equal(emulator.health,'unavailable');
 assert.ok(emulator.unsupported.some(x=>x.capability==='launch-batch'));
 assert.throws(()=>providerRecord('native-core',{origin:'FUNCTIONAL_MODEL',mode:'batch'}));
});
test('unadmitted providers and invalid stimulus fail before launch',async()=>{
 await assert.rejects(launchRuntime({provider:'renode-native'}),/not admitted/);
 await assert.rejects(launchRuntime({provider:'reference-host',value:42}),/stimulus unavailable/);
});
test('Studio host tooling launches actual upstream runtime and validates retained evidence',{
 skip:!process.env.ZARC_SOURCE,
},async()=>{
 const source=resolve(process.env.ZARC_SOURCE);
 const temporary=!process.env.ZARC_RUNTIME_EVIDENCE;
 const dir=temporary?await mkdtemp(join(tmpdir(),'studio-runtime-')):resolve(process.env.ZARC_RUNTIME_EVIDENCE);
 await mkdir(dir,{recursive:true});
 try{
  const catalog=await discoverRuntime({source});
  assert.equal(catalog.revision,ZARC_REVISION);
  for(const [provider,value] of [['native-core',73],['reference-host',50],['reference-socket',50]]){
   const report=await launchRuntime({source,provider,value,output:join(dir,provider),timeout:180});
   assert.equal(report.state,'COMPLETED',report.error);
   assert.equal(report.verified_observations,true);
   if(provider==='native-core'){
    assert.equal(report.result.observations[2].value,73);
    assert.deepEqual(report.result.observations[5].services,[3,3]);
   }else assert.equal(report.result.observations.length,24);
  }
  if(process.env.ZARC_QEMU_CONFIG){
   const qemu=await launchRuntime({source,provider:'reference-qemu',config:resolve(process.env.ZARC_QEMU_CONFIG),output:join(dir,'reference-qemu'),timeout:180});
   assert.equal(qemu.state,'COMPLETED',qemu.error);
   assert.equal(Object.keys(qemu.result.observations).length,3);
  }
 }finally{if(temporary)await rm(dir,{recursive:true,force:true});}
});
