/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PKG-024 rollback test: the rollback path (PKG-015) exercised end-to-end —
// upgrade to a second revision, roll back to the retained first revision with
// identity re-verification, and confirm a corrupted retained revision is
// refused. A repeat run reproduces the recorded result.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyUpdate,rollbackUpdate} from '../tools/update-management.mjs';
import {REV1,REV2,candidate,fixtureKey,makePayload} from './pkg-update-fixture.mjs';

const work=()=>mkdtempSync(join(tmpdir(),'pkg024-'));

async function upgrade(root,key){
 const payload1=makePayload(join(root,'payload1'),REV1,'first');
 const payload2=makePayload(join(root,'payload2'),REV2,'second');
 const record1=await candidate(payload1,REV1,key);
 const record2=await candidate(payload2,REV2,key);
 const install=join(root,'install');
 const base={installRoot:install,publicKeyPem:key.publicKeyPem,pinnedKeySha256:key.keySha256};
 applyUpdate({...base,record:record1,payloadDirectory:payload1});
 applyUpdate({...base,record:record2,payloadDirectory:payload2});
 return install;
}

test('end-to-end rollback restores the retained revision after an upgrade',async()=>{
 const root=work();
 try{
  const key=fixtureKey();
  const install=await upgrade(root,key);
  const receipt=rollbackUpdate({installRoot:install,targetRevision:REV1});
  assert.equal(receipt.status,'ROLLED_BACK');
  assert.equal(receipt.revision,REV1);
  assert.equal(receipt.previousRevision,REV2);
  assert.equal(receipt.identityReverified,true);
  assert.equal(receipt.cleanupValidated,true);
  const state=JSON.parse(readFileSync(join(install,'state.json'),'utf8'));
  assert.equal(state.current,REV1);
  assert.equal(readFileSync(join(install,'revisions',REV1,'build-id.txt'),'utf8'),REV1+'\n');
  // A rollback whose retained payload was corrupted is refused: roll forward
  // is not offered, so corrupt the retained REV2 and attempt to restore it.
  writeFileSync(join(install,'revisions',REV2,'build-id.txt'),'corrupted\n');
  assert.throws(()=>rollbackUpdate({installRoot:install,targetRevision:REV2}),/identity no longer matches/i);
  const after=JSON.parse(readFileSync(join(install,'state.json'),'utf8'));
  assert.equal(after.current,REV1);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('a second run with the same inputs reproduces the recorded rollback result',async()=>{
 const key=fixtureKey();
 const receipts=[];
 for(const run of ['first','second']){
  const root=work();
  try{
   const install=await upgrade(root,key);
   receipts.push(rollbackUpdate({installRoot:install,targetRevision:REV1}));
  }finally{rmSync(root,{recursive:true,force:true});}
 }
 assert.deepEqual(receipts[0],receipts[1]);
 assert.equal(receipts[0].status,'ROLLED_BACK');
});