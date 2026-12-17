/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PKG-015 safe application rollback: only a retained previous revision whose
// identity re-verifies against its retained record can be restored, with
// cleanup validation afterwards. Missing or inconsistent retained state is
// refused. Virtual roots only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyUpdate,rollbackUpdate} from '../tools/update-management.mjs';
import {REV1,REV2,candidate,fixtureKey,makePayload} from './pkg-update-fixture.mjs';

const work=()=>mkdtempSync(join(tmpdir(),'pkg015-'));

async function twoRevisions(root){
 const key=fixtureKey();
 const install=join(root,'install');
 const payload1=makePayload(join(root,'payload1'),REV1,'first');
 const payload2=makePayload(join(root,'payload2'),REV2,'second');
 const record1=await candidate(payload1,REV1,key);
 const record2=await candidate(payload2,REV2,key);
 const base={installRoot:install,publicKeyPem:key.publicKeyPem,pinnedKeySha256:key.keySha256};
 applyUpdate({...base,record:record1,payloadDirectory:payload1});
 applyUpdate({...base,record:record2,payloadDirectory:payload2});
 return {install,base};
}

test('rollback restores a retained previous revision with identity re-verification',async()=>{
 const root=work();
 try{
  const {install,base}=await twoRevisions(root);
  const receipt=rollbackUpdate({installRoot:install,targetRevision:REV1});
  assert.equal(receipt.status,'ROLLED_BACK');
  assert.equal(receipt.revision,REV1);
  assert.equal(receipt.previousRevision,REV2);
  assert.equal(receipt.identityReverified,true);
  assert.equal(receipt.cleanupValidated,true);
  const state=JSON.parse(readFileSync(join(install,'state.json'),'utf8'));
  assert.equal(state.current,REV1);
  assert.ok(readdirSync(join(install,'revisions')).includes(REV2));
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('rollback refuses missing, inconsistent or unretained state',async()=>{
 const root=work();
 try{
  const {install,base}=await twoRevisions(root);
  // Unknown revision was never retained.
  assert.throws(()=>rollbackUpdate({installRoot:install,targetRevision:'c3'.repeat(20)}),/missing state|No retained/i);
  // Rolling back to the current revision is a no-op refusal.
  assert.throws(()=>rollbackUpdate({installRoot:install,targetRevision:REV2}),/nothing to roll back/i);
  // Corrupted retained payload: identity no longer matches the record.
  writeFileSync(join(install,'revisions',REV1,'build-id.txt'),'tampered\n');
  assert.throws(()=>rollbackUpdate({installRoot:install,targetRevision:REV1}),/identity no longer matches/i);
  writeFileSync(join(install,'revisions',REV1,'build-id.txt'),REV1+'\n');
  // Deleted retained directory.
  rmSync(join(install,'revisions',REV1),{recursive:true,force:true});
  assert.throws(()=>rollbackUpdate({installRoot:install,targetRevision:REV1}),/missing/i);
  // Current revision stayed REV2 throughout.
  const state=JSON.parse(readFileSync(join(install,'state.json'),'utf8'));
  assert.equal(state.current,REV2);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('rollback refuses an empty root and staging residue',async()=>{
 const root=work();
 try{
  const install=join(root,'install');
  mkdirSync(install,{recursive:true});
  assert.throws(()=>rollbackUpdate({installRoot:install,targetRevision:REV1}),/Nothing is installed/i);
  const {install:populated}=await twoRevisions(root);
  mkdirSync(join(populated,'.staging-leftover'),{recursive:true});
  assert.throws(()=>rollbackUpdate({installRoot:populated,targetRevision:REV1}),/staging residue/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});