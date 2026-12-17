/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,mkdir,copyFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {discoverRuntime,RuntimeSession} from '../runtime/bridge.mjs';

const config={source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT,timeout:1800};
const enable=process.platform==='linux'&&!!config.source&&!!config.commit;
const hash=async path=>createHash('sha256').update(await readFile(path)).digest('hex');
async function retain(output,name,files){
 if(!process.env.ZARC_GRANT_EVIDENCE)return;
 const root=join(process.env.ZARC_GRANT_EVIDENCE,name);
 for(const file of ['provider.json','session.json',...files]){
  const target=join(root,file);
  await mkdir(dirname(target),{recursive:true});
  await copyFile(join(output,file),target);
 }
}
test('actual ARM QEMU grant campaign and two independent emulated guests',{skip:!enable||!process.env.ZARC_GRANT_CONFIG,timeout:1860000},async()=>{
 const found=await discoverRuntime(config);
 const descriptor=found.descriptors.find(p=>p.id==='runtime-qemu-grant');
 assert.ok(descriptor.capabilities.includes('run-batch'));
 assert.ok(descriptor.unsupported.some(p=>p.capability==='step'));
 assert.equal(found.providers['runtime-qemu-grant'].execution_mode,'emulated');
 const parent=await mkdtemp(join(tmpdir(),'studio-native-grant-'));
 try{
  const output=join(parent,'run');
  const result=await new RuntimeSession({...config,profile:'runtime-qemu-grant',grantConfig:process.env.ZARC_GRANT_CONFIG,output}).start();
  assert.equal(result.state,'COMPLETED',result.error);
  assert.equal(result.origin,'fresh-native-qemu-grant-campaign');
  assert.equal(result.observations.upstream_test,'PASS');
  const record=JSON.parse(await readFile(join(output,'provider.json'),'utf8')).record;
  assert.deepEqual(result.observations.frames.map(f=>f.b_observed_value),[10752,10752,10752]);
  assert.deepEqual(result.observations.frames.map(f=>f.a_available),[true,true,false]);
  assert.equal(record.artifact_sha256.firmware,await hash(join(output,'guest-build/zephyr/zephyr.elf')));
  assert.equal(record.pair_sha256,await hash(join(output,'native-qemu-pair')));
  assert.equal(record.stdout_sha256,await hash(join(output,'native-qemu-pair.json')));
  assert.equal(record.artifact_sha256.upstream_test,await hash(join(output,'build/test_provider')));
  for(const [name,digest] of Object.entries(record.retained_log_sha256))assert.equal(await hash(join(output,name)),digest);
  await retain(output,'qemu-grant',['guest-build/zephyr/zephyr.elf','build/test_provider','native-qemu-pair','native-qemu-pair.json','qemu-target.log','firmware-build.log']);
 }finally{if(!process.env.ZARC_GRANT_EVIDENCE)await rm(parent,{recursive:true,force:true});}
});
test('actual synchronized Renode SIL Kit QEMU runtime campaign',{skip:!enable||!process.env.ZARC_LOCKSTEP_CONFIG,timeout:1860000},async()=>{
 const parent=await mkdtemp(join(tmpdir(),'studio-native-lockstep-'));
 try{
  const output=join(parent,'run');
  const result=await new RuntimeSession({...config,profile:'runtime-lockstep',grantConfig:process.env.ZARC_LOCKSTEP_CONFIG,output}).start();
  assert.equal(result.state,'COMPLETED',result.error);
  assert.equal(result.origin,'fresh-native-synchronized-campaign');
  assert.deepEqual(result.observations.clock,{grants:10,last_ns:500000000});
  assert.equal(result.observations.combined.relay_ns,result.observations.combined.request_ns+100000000);
  assert.equal(result.observations.combined.response_ns,result.observations.combined.relay_ns+100000000);
  assert.deepEqual(Object.keys(result.observations.native_app).sort(),['qemu_cortex_m3','qemu_riscv32']);
  const record=JSON.parse(await readFile(join(output,'provider.json'),'utf8')).record;
  assert.equal(record.selected_native_campaign,'PASS');
  assert.equal(record.full_completion,false);
  for(const [path,digest] of Object.entries(record.artifacts_sha256))assert.equal(await hash(join(output,'isolated-source',path)),digest);
  await retain(output,'lockstep',['build.log','execute.log','isolated-source/build/runtime-native-evidence/summary.json',...Object.keys(record.artifacts_sha256).map(p=>'isolated-source/'+p)]);
 }finally{if(!process.env.ZARC_GRANT_EVIDENCE)await rm(parent,{recursive:true,force:true});}
});
