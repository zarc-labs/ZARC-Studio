/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm,mkdir,writeFile,copyFile,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {discoverRuntime,RuntimeSession,verifyCompleted} from '../runtime/bridge.mjs';
import {runDemoCLive} from '../tools/demo-c-live.mjs';

test('runtime supervisor negative and real process tests',{skip:process.platform!=='linux'},()=>{
 execFileSync('python3',['-B','tests/test_runtime_bridge.py'],{stdio:'inherit',timeout:30000});
});
const config={source:process.env.ZARC_SOURCE,commit:process.env.ZARC_COMMIT,timeout:240};
const enabled=process.platform==='linux'&&!!config.source&&!!config.commit;
const evidenceRoot=process.env.ZARC_RUNTIME_EVIDENCE;
// The ordinary unit suite can run without a peer. An evidence-producing job
// must never silently omit integration just because a prerequisite vanished.
if(evidenceRoot){
 assert.ok(enabled,'Runtime evidence requires Linux, ZARC_SOURCE and ZARC_COMMIT');
 assert.match(config.commit,/^[a-f0-9]{40}$/,'Runtime evidence requires an immutable ZARC revision');
}
async function retain(output,name,extras=[]){
 if(!evidenceRoot)return;
 const dest=join(evidenceRoot,name);
 await mkdir(dest,{recursive:true});
 for(const path of ['session.json','provider.json',...extras]){
  const target=join(dest,path);
  await mkdir(join(target,'..'),{recursive:true});
  await copyFile(join(output,path),target);
 }
}
test('revision discovery and actual native runtime session',{skip:!enabled,timeout:300000},async()=>{
 const found=await discoverRuntime(config);
 assert.equal(found.source_revision,config.commit);
 // The pinned ZARC revision must publish the provider-bridge advertisement; a
 // silent revision is reported as absent rather than assumed compatible.
 assert.equal(found.protocol.state,'compatible','pinned ZARC publishes no supported provider protocol: '+found.protocol.reason);
 assert.equal(found.protocol.version,'1.0.0');
 const native=found.descriptors.find(p=>p.id==='native-service');
 assert.equal(native.version,found.protocol.version);
 assert.deepEqual(native.protocol,found.protocol);
 assert.ok(native.capabilities.includes('run-batch'));
 assert.ok(native.capabilities.includes('cancel'));
 assert.equal(found.providers['native-service'].execution_mode,'native-host');
 assert.ok(native.unsupported.some(p=>p.capability==='step'));
 assert.ok(found.descriptors.find(p=>p.id==='renode-native').unsupported.some(p=>p.capability==='step'));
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
  assert.deepEqual(result.observations.host_batch_usage,JSON.parse(raw).host_batch_usage);
  assert.ok(result.observations.host_batch_usage.elapsed_ns>0);
  await retain(output,'native-service',['native-service']);
  await writeFile(join(output,'provider.json'),'{}');
  await assert.rejects(verifyCompleted({...config,profile:'native-service',output},result),/digest mismatch/);
  assert.equal(session.cancel(),false);
  await assert.rejects(session.start(),/single-use/);
  const mismatch=new RuntimeSession({...config,commit:'0'.repeat(40),profile:'native-service',output:join(parent,'bad')});
  assert.equal((await mismatch.start()).state,'FAILED');
 }finally{await rm(parent,{recursive:true,force:true});}
});
test('Demo C live runner executes pinned native-service',{skip:!enabled,timeout:300000},async()=>{
 const parent=await mkdtemp(join(tmpdir(),'zarc-demo-c-native-'));
 try{
  const output=join(parent,'native');
  const report=await runDemoCLive({transport:'bridge',runtimeOutput:output,interop:false,oaifEnv:{}});
  assert.equal(report.overall,'PASS');
  assert.equal(report.real_interop,true);
  assert.equal(report.bridge.execution,'EXECUTED');
  assert.equal(report.runtime.source_revision,config.commit);
  const raw=await readFile(join(output,'provider.json'));
  assert.equal(createHash('sha256').update(raw).digest('hex'),report.runtime.provider_sha256);
  const start=report.legs.find(leg=>leg.leg==='S53-08');
  assert.equal(start.evidence_class,'REAL-UPSTREAM');
  assert.equal(start.real_interop,true);
  assert.deepEqual(start.evidence.frames.map(frame=>frame.guest_epoch),[1,2,2]);
  for(const id of ['S53-05','S53-07','S53-09','S53-10','S53-11','S53-12']){
   const leg=report.legs.find(entry=>entry.leg===id);
   assert.equal(leg.evidence_class,'STUDIO_MODEL',id);
   assert.equal(leg.real_interop,false,id);
  }
  assert.equal(report.acceptance,'NOT RUN');
  assert.equal(report.ledger.chain.valid,true);
  await retain(output,'demo-c-native-service',['native-service']);
  if(evidenceRoot)await writeFile(join(evidenceRoot,'demo-c-live.json'),JSON.stringify(report,null,2)+'\n');
 }finally{await rm(parent,{recursive:true,force:true});}
});
for(const profile of ['host-vehicle','host-socket','host-guest-pair','host-guests','native-core']){
 test('actual upstream '+profile,{skip:!enabled,timeout:300000},async()=>{
  const parent=await mkdtemp(join(tmpdir(),'zarc-studio-runtime-'));
  try{
   const result=await new RuntimeSession({...config,profile,output:join(parent,'run')}).start();
   assert.equal(result.state,'COMPLETED',result.error);
   assert.equal(result.source_revision,config.commit);
   if(profile==='host-socket'||profile==='host-vehicle'){
    assert.equal(result.observations.frames.length,24);
    if(profile==='host-socket'){
     assert.ok(result.observations.delivery);
     assert.equal(result.observations.delivery.records.length,result.observations.delivery.hop_deliveries);
    }
   }else if(profile==='host-guest-pair'){
    assert.deepEqual(result.observations.frames.map(f=>f.b_observed_value),[10752,10752,10752]);
    assert.deepEqual(result.observations.frames.map(f=>f.a_available),[true,true,false]);
   }else assert.ok(result.observations.tests.every(t=>t.result==='PASS'));
   await retain(join(parent,'run'),profile,profile==='host-guests'||profile==='native-core'?['ctest.xml','ctest.log']:[]);
  }finally{await rm(parent,{recursive:true,force:true});}
 });
}

test('recorded Renode capture import and tamper rejection (generated parser fixture, not native evidence)',{skip:!enabled,timeout:30000},async()=>{
 const parent=await mkdtemp(join(tmpdir(),'zarc-recorded-test-'));
 try{
  const capture=join(parent,'capture');await mkdir(capture);
  const pins={};
  for(const role of ['sensor','gateway','body','observer']){
   const lines=['ZARC-VEH READY '+role];
   if(role==='gateway')lines.push('ZARC-VEH REJECT gateway malformed');
   for(let i=0;i<3;i++)lines.push('ZARC-VEH '+role+' '+i+' '+(10+i)+' '+(i===1?1:0)+' '+(role==='body'&&i===1?50:0));
   lines.push('ZARC-VEH DONE '+role,'');
   const bytes=Buffer.from(lines.join('\n'));
   await writeFile(join(capture,role+'.uart'),bytes);
   pins[role]=createHash('sha256').update(bytes).digest('hex');
  }
  const pinFile=join(parent,'pins.json');await writeFile(pinFile,JSON.stringify(pins));
  const options={...config,profile:'renode-capture',capture,pins:pinFile,output:join(parent,'replay')};
  const result=await new RuntimeSession(options).start();
  assert.equal(result.state,'COMPLETED',result.error);
  assert.equal(result.origin,'recorded-replay');
  assert.equal(result.observations.producer_authentication,'NOT VERIFIED');
  assert.equal(result.observations.nodes.body.events[1].duty,50);
  await writeFile(join(capture,'body.uart'),'tampered');
  const refused=await new RuntimeSession({...options,output:join(parent,'tampered')}).start();
  assert.equal(refused.state,'FAILED');
 }finally{await rm(parent,{recursive:true,force:true});}
});

test('actual QEMU ARM and RV32 target vector execution',{skip:!enabled||process.env.ZARC_QEMU_VECTORS!=='1',timeout:300000},async()=>{
 const parent=await mkdtemp(join(tmpdir(),'zarc-qemu-vectors-'));
 try{
  const output=join(parent,'run');
  const result=await new RuntimeSession({...config,profile:'qemu-vectors',output,arm:process.env.ZARC_ARM_SHA256,riscv:process.env.ZARC_RISCV_SHA256}).start();
  assert.equal(result.state,'COMPLETED',result.error);
  assert.equal(result.origin,'fresh-native-target-vector-test');
  assert.deepEqual(Object.keys(result.observations.targets).sort(),['arm-m3','arm-m4','riscv32']);
  for(const [target,record] of Object.entries(result.observations.targets)){
   assert.equal(record.vectors_checked,504);
   assert.equal(record.result,'PASS');
   assert.equal(createHash('sha256').update(await readFile(join(output,'targets',target+'.elf'))).digest('hex'),record.elf_sha256);
  }
  await retain(output,'qemu-vectors',['arm-m3','arm-m4','riscv32'].flatMap(t=>['elf','stdout','stderr'].map(ext=>'targets/'+t+'.'+ext)));
 }finally{await rm(parent,{recursive:true,force:true});}
});

const firmware=enabled&&process.env.ZARC_NATIVE_FIRMWARE==='1';
const firmwareConfig={...config,timeout:1800,workspace:process.env.ZARC_FIRMWARE_WORKSPACE,sdk:process.env.ZARC_FIRMWARE_SDK};
test('actual Renode four-role native firmware and recorded capture roundtrip',{skip:!firmware,timeout:1860000},async()=>{
 const parent=await mkdtemp(join(tmpdir(),'zarc-renode-native-'));
 try{
  const output=join(parent,'run');
  const result=await new RuntimeSession({...firmwareConfig,profile:'renode-native',output,binarySha256:process.env.ZARC_RENODE_SHA256}).start();
  assert.equal(result.state,'COMPLETED',result.error);
  assert.equal(result.origin,'fresh-native-firmware-fixture');
  assert.equal(result.observations.replay.logical_state,'MATCH');
  assert.equal(result.observations.runs.a.nodes.body.events[1].duty,50);
  const record=JSON.parse(await readFile(join(output,'provider.json'),'utf8'));
  const pins=join(parent,'pins.json');await writeFile(pins,JSON.stringify(record.batch_report.capture_sha256.a));
  const capture=join(output,'native/runner/build/vehicle-evidence/a');
  const replay=await new RuntimeSession({...config,profile:'renode-capture',output:join(parent,'replay'),capture,pins}).start();
  assert.equal(replay.state,'COMPLETED',replay.error);
  assert.equal(replay.origin,'recorded-replay');
  assert.deepEqual(replay.observations.nodes,result.observations.runs.a.nodes);
  await retain(output,'renode-native',['sensor','gateway','body','observer'].flatMap(r=>['native/runner/build/vehicle/'+r+'/zephyr/zephyr.elf','native/runner/build/vehicle-evidence/a/'+r+'.uart','native/runner/build/vehicle-evidence/b/'+r+'.uart']));
  await retain(join(parent,'replay'),'renode-replay');
 }finally{await rm(parent,{recursive:true,force:true});}
});
test('actual Zephyr QEMU firmware batch',{skip:!firmware,timeout:1860000},async()=>{
 const parent=await mkdtemp(join(tmpdir(),'zarc-qemu-native-'));
 try{
  const output=join(parent,'run');
  const result=await new RuntimeSession({...firmwareConfig,profile:'qemu-zephyr-native',output,binary:process.env.ZARC_QEMU_BINARY,binarySha256:process.env.ZARC_NATIVE_QEMU_SHA256}).start();
  assert.equal(result.state,'COMPLETED',result.error);
  assert.equal(result.origin,'fresh-native-firmware-fixture');
  assert.equal(result.observations.board,'qemu_cortex_m3');
  assert.ok(result.observations.observations);
  await retain(output,'qemu-zephyr-native',['native/build/zephyr/zephyr.elf','native/uart.txt','native/qemu-provider.json']);
 }finally{await rm(parent,{recursive:true,force:true});}
});

test('actual configurable core request and event queue (two distinct stimuli)',{skip:!enabled,timeout:60000},async()=>{
 const parent=await mkdtemp(join(tmpdir(),'zarc-core-request-'));
 try{
  for(const value of [0,17,73,83,100]){
   const output=join(parent,'request-'+value);
   const options={...config,profile:'native-core-scenario',output,value};
   const result=await new RuntimeSession(options).start();
   assert.equal(result.state,'COMPLETED',result.error);
   assert.equal(result.origin,'fresh-native-core-scenario');
   assert.equal(result.health,'ok');
   assert.equal(result.observations.frames.find(e=>e.event==='request-admitted').value,value);
   assert.equal(result.observations.frames.find(e=>e.event==='queue-delivery').code,42);
   assert.deepEqual(result.observations.frames.map(e=>e.event),['composed','started','request-admitted','request-repeated','queue-delivery','faulted','stopped']);
   const provider=JSON.parse(await readFile(join(output,'provider.json'),'utf8'));
   const raw=await readFile(join(output,'native.stdout.jsonl'));
   assert.equal(createHash('sha256').update(raw).digest('hex'),provider.stdout_sha256);
   assert.equal(createHash('sha256').update(await readFile(join(output,'native-core-scenario'))).digest('hex'),provider.binary_sha256);
   assert.deepEqual(raw.toString('utf8').trim().split('\n').map(l=>JSON.parse(l)),result.observations.frames);
   await retain(output,'native-core-scenario-'+value,['native-core-scenario','native.stdout.jsonl']);
  }
  assert.throws(()=>new RuntimeSession({...config,profile:'native-core-scenario',output:join(parent,'bad'),value:101}),/Batch request value/);
 }finally{await rm(parent,{recursive:true,force:true});}
});


test('synchronized evidence inventory and retained artifact validation (synthetic fixture)',async()=>{
 const output=await mkdtemp(join(tmpdir(),'studio-lockstep-validation-'));
 try{
  const root=join(output,'isolated-source');
  const commit='a'.repeat(40);
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const evidence='build/runtime-native-evidence/';
  const paths=['build/runtime-lockstep-evidence/grants.txt','build/runtime-lockstep-evidence/native.uart','build/runtime-combined-evidence/grants.txt','build/runtime-combined-evidence/native.uart',...['qemu-target.log','qemu-target.status','source-commit.txt','inputs.sha256','tool-versions.txt'].map(n=>evidence+n)];
  for(const board of ['qemu_cortex_m3','qemu_riscv32'])for(const name of ['twister.json','kernel.config','suite/zephyr/zephyr.elf','suite/handler.log'])paths.push(evidence+'native-app-'+board+'/'+name);
  const artifacts={};
  for(const path of paths){const target=join(root,path);await mkdir(dirname(target),{recursive:true});await writeFile(target,path);artifacts[path]=hash(path);}
  const observations={clock:{grants:10,last_ns:500000000},combined:{captured_ns:0,request_ns:0,relay_ns:100000000,response_ns:200000000},native_app:{qemu_cortex_m3:'zarc.runtime.native_application',qemu_riscv32:'zarc.runtime.native_application'},qemu_time_domain:'logical guest, not emulator hardware clock',scope:'selected native runtime campaign'};
  const record={source_commit:commit,acceptance:'NOT RUN',full_completion:false,selected_native_campaign:'PASS',artifacts_sha256:artifacts,...observations};
  const provider={record};
  const config={output,commit,profile:'runtime-lockstep'};
  const result={state:'COMPLETED',acceptance:'NOT RUN',source_revision:commit,studio_revision:'b'.repeat(40),profile:config.profile,observations};
  const summary=join(root,evidence,'summary.json');
  const save=async()=>{
   const raw=JSON.stringify(provider);
   await writeFile(summary,JSON.stringify(record));
   await writeFile(join(output,'provider.json'),raw);
   result.provider_sha256=hash(raw);
   await writeFile(join(output,'session.json'),JSON.stringify(result));
  };
  await save();await verifyCompleted(config,result);
  const changed=join(root,paths[0]);await writeFile(changed,'tampered');
  await assert.rejects(verifyCompleted(config,result),/artifact digest mismatch/);
  await writeFile(changed,paths[0]);
  // Creating a symlink needs a privilege Windows withholds from an unelevated
  // process, so the non-canonical-file case runs where the platform allows it;
  // every other assertion in this sequence is unaffected.
  if(process.platform!=='win32'){
   await rm(changed);await symlink(join(root,paths[1]),changed);
   await assert.rejects(verifyCompleted(config,result),/canonical local file/);
   await rm(changed);await writeFile(changed,paths[0]);
  }
  delete artifacts[paths[0]];await save();
  await assert.rejects(verifyCompleted(config,result),/artifact inventory/);
  artifacts[paths[0]]=hash(paths[0]);await save();
  const original=result.observations;
  result.observations={...observations,clock:{grants:9,last_ns:450000000}};
  await save();
  await assert.rejects(verifyCompleted(config,result),/observation mismatch/);
  result.observations=original;await save();
  await writeFile(summary,'{}');await assert.rejects(verifyCompleted(config,result),/summary mismatch/);
  await save();await verifyCompleted(config,result);
 }finally{await rm(output,{recursive:true,force:true});}
});


test('ARM grant retained artifact and lifecycle verification (synthetic fixture)',async()=>{
 const output=await mkdtemp(join(tmpdir(),'studio-arm-grant-validation-'));
 try{
  const commit='a'.repeat(40);
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const paths=['guest-build/zephyr/zephyr.elf','build/test_provider','native-qemu-pair','firmware-build.log','qemu-target.log'];
  for(const path of paths){const target=join(output,path);await mkdir(dirname(target),{recursive:true});await writeFile(target,path);}
  const frames=[0,1,2].map(i=>({sequence:i,a_epoch:i===0?1:2,b_epoch:1,a_available:i!==2,b_available:true,b_observed_value:10752}));
  const capture={schema:'zarc-studio.native-qemu-pair/1',frames,acceptance:'NOT RUN'};
  const record={...capture,upstream_test:'PASS',artifact_sha256:{firmware:hash(paths[0]),upstream_test:hash(paths[1])},pair_sha256:hash(paths[2]),retained_log_sha256:{'firmware-build.log':hash(paths[3]),'qemu-target.log':hash(paths[4])}};
  const provider={record,source_commit:commit,acceptance:'NOT RUN'};
  const config={output,commit,profile:'runtime-qemu-grant'};
  const result={state:'COMPLETED',acceptance:'NOT RUN',source_revision:commit,studio_revision:'b'.repeat(40),profile:config.profile,origin:'fresh-native-qemu-grant-campaign',observations:{frames,upstream_test:'PASS',scope:'two actual ARM QEMU guests; guest logical grants, not hardware clock'}};
  const rawPath=join(output,'native-qemu-pair.json');
  const save=async()=>{
   const raw=JSON.stringify(capture);await writeFile(rawPath,raw);record.stdout_sha256=hash(raw);
   const evidence=JSON.stringify(provider);await writeFile(join(output,'provider.json'),evidence);
   result.provider_sha256=hash(evidence);await writeFile(join(output,'session.json'),JSON.stringify(result));
  };
  await save();await verifyCompleted(config,result);
  for(const path of paths){const target=join(output,path);await writeFile(target,'changed');await assert.rejects(verifyCompleted(config,result),/artifact digest mismatch/);await writeFile(target,path);}
  await writeFile(rawPath,'{}');await assert.rejects(verifyCompleted(config,result),/capture digest mismatch/);await save();
  if(process.platform!=='win32'){
   const binary=join(output,paths[2]);await rm(binary);await symlink(join(output,paths[1]),binary);
   await assert.rejects(verifyCompleted(config,result),/canonical local file/);await rm(binary);await writeFile(binary,paths[2]);
  }
  frames[2].b_epoch=2;await save();await assert.rejects(verifyCompleted(config,result),/lifecycle/);frames[2].b_epoch=1;
  await save();await verifyCompleted(config,result);
 }finally{await rm(output,{recursive:true,force:true});}
});


test('P01 completed session binds pinned project, campaign and every selected capture (fixture)',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-p01-evidence-'));
 try{
  const commit='a'.repeat(40),project={schema:'zarc.studio-native-vehicle-project/1',source_commit:commit,name:'P01 fixture',scenario:{schema:'zarc.p01-demand/1',demands:[{front:1,rear:0}]}};
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const write=async(path,value)=>{const target=join(root,path);await mkdir(dirname(target),{recursive:true});const raw=Buffer.from(JSON.stringify(value));await writeFile(target,raw);return hash(raw)};
  const inputPin=await write('project-input.json',project),projectPin=await write('run/project.json',project),scenarioPin=await write('run/scenario.json',project.scenario);
  const captures={};
  for(const name of ['hpc-evidence/hpc-uart.log','hpc-evidence/plant-hpc-uart.log','hpc-evidence/renode-console.log','hpc-evidence/plant-console.log','plant-evidence/hpc/grants.jsonl',...['front','rear','body','power'].map(role=>'plant-evidence/hpc/'+role+'.uart')])captures[name]=await write('run/native/'+name,{fixture:name});
  const robot={network:await write('run/native/hpc-results/robot_output.xml',{fixture:'network'}),plant:await write('run/native/plant-results/robot_output.xml',{fixture:'plant'})};
  const frames=[{explicit_fixture:true}];
  const campaign={schema:'zarc.studio-p01-demo/1',source_commit:commit,run_id:'b'.repeat(32),state:'COMPLETED',native_execution:'PASS_SCOPED',network_cleanup:'LOOPBACK_ONLY',acceptance:'NOT RUN',physical_timing:'NOT ASSERTED',source_authentication:'NOT VERIFIED',project_sha256:projectPin,project_name:project.name,scenario:'P01_NETWORK_AND_CONFIGURED_DEMAND',scenario_sha256:scenarioPin,observations:{captures,robot,frame_count:1,projection:{frames,quality:'NATIVE_CAPTURE_MATCHED',reverse_authority:false,acceptance:'NOT RUN'}}};
  const campaignPin=await write('run/campaign.json',campaign);
  const review={schema:'zarc.p01-retained-campaign-review/1',source_commit:commit,campaign_sha256:campaignPin,run_id:campaign.run_id,observed_grants:1,reported_native_execution:'PASS_SCOPED',retained_projection:'MATCH_SCOPED',raw_capture_inventory:'MATCH_SCOPED',acceptance:'NOT RUN'};
  const provider={schema:'zarc-studio.native-p01/1',source_commit:commit,project_input_sha256:inputPin,project_sha256:projectPin,campaign_sha256:campaignPin,review,containment:'PID_AND_NETWORK_NAMESPACE',acceptance:'NOT RUN'};
  const result={schema:'zarc-studio.runtime-session/1',state:'COMPLETED',profile:'p01-native',origin:'fresh-native-p01-campaign',source_revision:commit,studio_revision:'c'.repeat(40),provider_sha256:await write('provider.json',provider),acceptance:'NOT RUN',observations:{frames,project_sha256:projectPin,campaign_sha256:campaignPin,scope:'selected five-node native P01 application grants; not shared emulator or physical time'}};
  await write('session.json',result);
  const config={profile:'p01-native',commit,output:root,p01ProjectSha256:inputPin};
  assert.deepEqual(await verifyCompleted(config,result),result);
  await assert.rejects(verifyCompleted({...config,p01ProjectSha256:'0'.repeat(64)},result),/provider record/);
  const raw='run/native/plant-evidence/hpc/front.uart',original=await readFile(join(root,raw));
  await writeFile(join(root,raw),'changed');
  await assert.rejects(verifyCompleted(config,result),/raw capture digest mismatch/);
  await writeFile(join(root,raw),original);
  const inconsistent={...result,observations:{...result.observations,frames:[{other:true}]}};
  await write('session.json',inconsistent);
  await assert.rejects(verifyCompleted(config,inconsistent),/observation mismatch/);
 }finally{await rm(root,{recursive:true,force:true})}
});
