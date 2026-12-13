import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createProject,serializeProject} from '../lab/project.mjs';
import {openProjectStore,openCollaborationMetadataStore} from '../services/storage.mjs';
import {provisionCollaborationProject,backupCollaborationProject,recoverCollaborationIntoNewDirectory,startConfiguredCollaboration} from '../cli/collaboration.mjs';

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
