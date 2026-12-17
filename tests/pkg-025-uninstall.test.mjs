/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PKG-025 uninstallation test: removal of the managed virtual install layout
// with residue validation, plus refusals for unmanaged roots and absent roots.
// A repeat run reproduces the recorded result.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyUpdate,uninstall} from '../tools/update-management.mjs';
import {REV1,REV2,candidate,fixtureKey,makePayload} from './pkg-update-fixture.mjs';

const work=()=>mkdtempSync(join(tmpdir(),'pkg025-'));

test('uninstallation removes the managed layout and validates no residue',async()=>{
 const root=work();
 try{
  const key=fixtureKey();
  const install=join(root,'install');
  const payload1=makePayload(join(root,'payload1'),REV1,'first');
  const payload2=makePayload(join(root,'payload2'),REV2,'second');
  const record1=await candidate(payload1,REV1,key);
  const record2=await candidate(payload2,REV2,key);
  const base={installRoot:install,publicKeyPem:key.publicKeyPem,pinnedKeySha256:key.keySha256};
  applyUpdate({...base,record:record1,payloadDirectory:payload1});
  applyUpdate({...base,record:record2,payloadDirectory:payload2});
  const receipt=uninstall({installRoot:install});
  assert.equal(receipt.status,'UNINSTALLED');
  assert.deepEqual(receipt.residue,[]);
  assert.equal(receipt.residueValidated,true);
  assert.equal(existsSync(install),true);
  assert.deepEqual(readdirSync(install),[]);
  // Uninstalling an already-empty managed root is an explicit no-op.
  const empty=uninstall({installRoot:install});
  assert.equal(empty.status,'EMPTY_ROOT_REMOVED');
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('uninstallation refuses unmanaged content and absent roots',()=>{
 const root=work();
 try{
  // Absent root: nothing to uninstall.
  assert.throws(()=>uninstall({installRoot:join(root,'absent')}),/does not exist/i);
  // Unmanaged content in the root: refused, nothing removed.
  const install=join(root,'install');
  mkdirSync(install,{recursive:true});
  writeFileSync(join(install,'user-data.txt'),'keep me\n');
  assert.throws(()=>uninstall({installRoot:install}),/unmanaged content/i);
  assert.ok(existsSync(join(install,'user-data.txt')));
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('a second run with the same inputs reproduces the recorded uninstall result',async()=>{
 const key=fixtureKey();
 const receipts=[];
 for(const run of ['first','second']){
  const root=work();
  try{
   const install=join(root,'install');
   const payload=makePayload(join(root,'payload'),REV1);
   const record=await candidate(payload,REV1,key);
   applyUpdate({installRoot:install,payloadDirectory:payload,record,publicKeyPem:key.publicKeyPem,pinnedKeySha256:key.keySha256});
   receipts.push(uninstall({installRoot:install}));
  }finally{rmSync(root,{recursive:true,force:true});}
 }
 assert.deepEqual(receipts[0],receipts[1]);
 assert.equal(receipts[0].status,'UNINSTALLED');
});