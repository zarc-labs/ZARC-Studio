// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createRuntimeRouter} from '../desktop/ipc.mjs';
const commit='a'.repeat(40),pin='b'.repeat(64),scope={workspaceId:'workspace-test',projectId:'p01-'+pin,sessionGeneration:1};
test('explicit short project selection persists immutable bytes and changes only project generation',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-native-selection-'));
 const config={configuration:{source:'/trusted/source',commit},profiles:[{id:'p01-native',options:{p01Project:'/trusted/project.json',p01ProjectSha256:pin}}],outputRoot:root,activeSession:()=>scope,authorize:()=>'host-grant-01'};
 const deps={discover:async()=>null};
 try{
  const disabled=await createRuntimeRouter(config,deps);
  const input={...scope,name:'Edited project',sourceRevision:commit,demands:'1,0'};
  assert.throws(()=>disabled.selectNativeProject(input));
  disabled.close();
  const router=await createRuntimeRouter({...config,allowProjectSwitch:true},deps);
  try{
   assert.throws(()=>router.selectNativeProject({...input,sourceRevision:'c'.repeat(40)}));
   assert.throws(()=>router.selectNativeProject({...input,demands:'1,0\n'.repeat(33)}));
   const next=router.selectNativeProject(input);
   assert.equal(next.workspaceId,scope.workspaceId);
   assert.equal(next.sessionGeneration,2);
   const raw=await readFile(join(root,'project-'+next.projectId.slice(4)+'.json'));
   assert.equal(createHash('sha256').update(raw).digest('hex'),next.projectId.slice(4));
   assert.equal(JSON.parse(raw).scenario.demands[0].front,1);
   assert.throws(()=>router.selectNativeProject(input));
   assert.deepEqual(router.selectNativeProject({...input,...next}),next);
  }finally{router.close()}
 }finally{await rm(root,{recursive:true,force:true})}
});
