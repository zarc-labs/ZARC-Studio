// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createProject,serializeProject} from '../lab/project.mjs';
import {openProjectStore,openCollaborationMetadataStore} from '../services/storage.mjs';
import {newCollaborationMetadata,serializeCollaborationMetadata} from '../services/collaboration-metadata.mjs';
import {provisionCollaborationProject,anchorLegacyCollaborationProject,backupCollaborationProject,recoverCollaborationIntoNewDirectory,startConfiguredCollaboration} from '../cli/collaboration.mjs';

test('explicit provisioning, portable backup, verified recovery and activation gate',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-collaboration-operator-'));
 try{
  const directory=join(root,'source'),recovered=join(root,'recovered'),backup=join(root,'backup.json');
  await mkdir(directory);await mkdir(recovered);
  const initialMembers=[{subject:'operator-fixture',role:'administrator',team:null}];
  const item={id:'alpha',directory,initialMembers};
  const store=await openProjectStore(directory);
  let initial;
  try{initial=await store.save(serializeProject(createProject({name:'Alpha',kind:'EV',architecture:'zonal'})),null);}
  finally{await store.close();}
  await provisionCollaborationProject(item);
  await assert.rejects(provisionCollaborationProject(item),/never be reprovisioned/);
  await backupCollaborationProject(item,backup);
  const exported=JSON.parse(await readFile(backup,'utf8'));
  assert.equal(exported.sha256,initial.sha256);
  assert.equal(exported.metadata.projectId,'alpha');
  assert.equal(exported.metadata.version,2);
  assert.equal(exported.metadata.initialProjectSha256,initial.sha256);
  await assert.rejects(recoverCollaborationIntoNewDirectory({directory:recovered,backup}),/acknowledgement/);
  await recoverCollaborationIntoNewDirectory({directory:recovered,backup,confirmCredentialRotation:true});
  const restored=await openProjectStore(recovered),metadata=await openCollaborationMetadataStore(recovered);
  try{
   assert.equal((await restored.read()).sha256,initial.sha256);
   assert.deepEqual((await metadata.read()).metadata,exported.metadata);
  }finally{await metadata.close();await restored.close();}
  await assert.rejects(startConfiguredCollaboration({projects:[{...item,directory:recovered}]}),/membership review/);
  await assert.rejects(recoverCollaborationIntoNewDirectory({directory:recovered,backup,confirmCredentialRotation:true}),/empty directory/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('legacy metadata requires explicit anchoring and a drifted project cannot be backed up or served',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-collaboration-anchor-'));
 const directory=join(root,'source');await mkdir(directory);
 const initialMembers=[{subject:'operator-fixture',role:'administrator',team:null}];
 const item={id:'alpha',directory,initialMembers};
 const text=name=>serializeProject(createProject({name,kind:'EV',architecture:'zonal'}));
 let store,metadataStore;
 try{
  store=await openProjectStore(directory);metadataStore=await openCollaborationMetadataStore(directory);
  const base=await store.save(text('Alpha'),null);
  const ledger=await metadataStore.save(serializeCollaborationMetadata(newCollaborationMetadata('alpha',initialMembers)),null);
  await metadataStore.close();metadataStore=null;await store.close();store=null;
  await assert.rejects(startConfiguredCollaboration({projects:[item]}),{code:'PROJECT_UNAVAILABLE'});
  const args={initialSha256:base.sha256,expectedProjectSha256:base.sha256,expectedMetadataSha256:ledger.sha256};
  await assert.rejects(anchorLegacyCollaborationProject(item,{...args,expectedMetadataSha256:'0'.repeat(64)}),/changed/);
  const anchored=await anchorLegacyCollaborationProject(item,args);
  metadataStore=await openCollaborationMetadataStore(directory);
  assert.equal((await metadataStore.read()).sha256,anchored.metadataSha256);
  assert.equal((await metadataStore.read()).metadata.version,2);
  await metadataStore.close();metadataStore=null;
  store=await openProjectStore(directory);
  await store.save(text('External'),base.sha256);
  await store.close();store=null;
  await assert.rejects(backupCollaborationProject(item,join(root,'refused.json')),{code:'PROJECT_UNAVAILABLE'});
  await assert.rejects(startConfiguredCollaboration({projects:[item]}),{code:'PROJECT_UNAVAILABLE'});
 }finally{
  await metadataStore?.close().catch(()=>{});await store?.close().catch(()=>{});
  await rm(root,{recursive:true,force:true});
 }
});
