// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {reconcileBuildOutcomes,verifyBuildArtifacts} from '../desktop/build-evidence.mjs';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const files = ['composition.c','composition','observed.json','zephyr-app/main.c','zephyr-app/prj.conf','zephyr-app/CMakeLists.txt'];
const target = ['target/zephyr/zephyr.elf','target/zephyr/zephyr.hex','target/zephyr/zephyr.bin','target-build.log','renode.log','robot_output.xml'];
function fixture(emulated=false){
 const firmware=emulated?'EMULATED_PASS_SCOPED':'GENERATED_NOT_BUILT', mode=emulated?'PASS_SCOPED':'NOT RUN';
 const names=emulated?[...files,...target]:files;
 const content=new Map(names.map(name=>[join('/build','ecu-000',name),Buffer.from(name)]));
 const native={target_emulation:mode,nodes:[{id:'one',directory:'ecu-000',firmware,observed:{start:'READY'},artifacts:Object.fromEntries(names.map(name=>[name,hash(Buffer.from(name))]))}]};
 const summary={nodeCount:1,firmware,targetEmulation:mode,ready:1,unavailable:0,empty:0};
 const topology={nodes:[{id:'one'}]};
 const read=async (path,limit)=>{const bytes=content.get(path);if(!bytes||bytes.length>limit)throw Error('Missing or oversized artifact');return bytes};
 return {native,summary,topology,content,read};
}
test('native observations determine aggregate counts and mode',()=>{
 for(const mode of [false,true]){
  const {native,summary,topology}=fixture(mode);
  assert.deepEqual(reconcileBuildOutcomes(summary,native,topology),[1,0,0]);
  for(const bad of [{...summary,ready:0,empty:1},{...summary,targetEmulation:'unknown'},{...summary,nodeCount:2}])assert.throws(()=>reconcileBuildOutcomes(bad,native,topology));
  assert.throws(()=>reconcileBuildOutcomes(summary,{...native,nodes:[{...native.nodes[0],observed:{start:'UNKNOWN'}}]},topology));
 }
});
test('all declared host and target artifacts are verified',async()=>{
 for(const mode of [false,true]){
  const {native,read}=fixture(mode),budget={remaining:4096};
  assert.deepEqual(await verifyBuildArtifacts('/build',native,read,budget),{state:'MATCHED',count:mode?12:6});
  assert.ok(budget.remaining<4096);
 }
});
test('changed or missing bytes refuse artifact verification',async()=>{
 const {native,content,read}=fixture(),path=join('/build','ecu-000','composition.c');
 content.set(path,Buffer.from('different'));
 await assert.rejects(verifyBuildArtifacts('/build',native,read,{remaining:4096}));
 content.delete(path);
 await assert.rejects(verifyBuildArtifacts('/build',native,read,{remaining:4096}));
});
test('bad or incomplete manifests are refused before reading',async()=>{
 const {native}=fixture();
 const read=()=>{throw Error('Should not read')};
 for(const edit of [n=>{n.directory='../outside'},n=>{delete n.artifacts.composition},n=>{n.artifacts['../other']=n.artifacts.composition},n=>{n.artifacts.composition='bad'}]){
  const bad=structuredClone(native);edit(bad.nodes[0]);
  let called=false;
  await assert.rejects(verifyBuildArtifacts('/build',bad,()=>{called=true;return read()},{remaining:4096}));
  assert.equal(called,false);
 }
});
test('legacy declarations and exhausted budgets never imply success',async()=>{
 const {native,read}=fixture();
 const old=structuredClone(native);delete old.nodes[0].artifacts;
 assert.deepEqual(await verifyBuildArtifacts('/build',old,read,{remaining:4096}),{state:'NOT_AVAILABLE',count:0});
 assert.deepEqual(await verifyBuildArtifacts('/build',native,read,{remaining:0}),{state:'INCOMPLETE_LIMIT',count:0});
 const one=Buffer.byteLength('composition.c');
 assert.deepEqual(await verifyBuildArtifacts('/build',native,read,{remaining:one}),{state:'INCOMPLETE_LIMIT',count:1});
});
