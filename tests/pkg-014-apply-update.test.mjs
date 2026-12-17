/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PKG-014 verified application updates: signature and digest are verified
// BEFORE anything is applied; application swaps the staged tree in with a
// same-filesystem directory rename and rewrites state atomically. Any mismatch
// is refused and leaves the install root unchanged. Virtual roots only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyUpdate,uninstall} from '../tools/update-management.mjs';
import {REV1,REV2,candidate,fixtureKey,makePayload} from './pkg-update-fixture.mjs';

const work=()=>mkdtempSync(join(tmpdir(),'pkg014-'));

test('apply verifies signature and digest before applying, then swaps atomically',async()=>{
 const root=work();
 try{
  const key=fixtureKey();
  const install=join(root,'install');
  const payload=makePayload(join(root,'payload'),REV1,'first');
  const record=await candidate(payload,REV1,key);
  const base={installRoot:install,payloadDirectory:payload,publicKeyPem:key.publicKeyPem,pinnedKeySha256:key.keySha256};
  const receipt=applyUpdate({...base,record});
  assert.equal(receipt.status,'APPLIED');
  assert.equal(receipt.revision,REV1);
  assert.equal(receipt.previousRevision,null);
  assert.equal(receipt.signatureVerified,true);
  assert.equal(receipt.atomic,'directory-rename-same-filesystem');
  const state=JSON.parse(readFileSync(join(install,'state.json'),'utf8'));
  assert.equal(state.current,REV1);
  assert.equal(state.revisions[REV1].payloadSha256,receipt.payloadSha256);
  assert.ok(existsSync(join(install,'revisions',REV1,'build-id.txt')));
  // No staging residue remains.
  assert.deepEqual(readdirSync(join(install,'revisions')), [REV1]);
  // Re-applying the identical verified revision is a deterministic no-op.
  const again=applyUpdate({...base,record});
  assert.equal(again.status,'ALREADY_APPLIED');
  assert.equal(again.payloadSha256,receipt.payloadSha256);
  uninstall({installRoot:install});
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('apply refuses any signature, digest, pin or layout mismatch without touching state',async()=>{
 const root=work();
 try{
  const key=fixtureKey();
  const other=fixtureKey();
  const install=join(root,'install');
  const payload=makePayload(join(root,'payload'),REV1);
  const record=await candidate(payload,REV1,key);
  const base={installRoot:install,publicKeyPem:key.publicKeyPem,pinnedKeySha256:key.keySha256};
  // Payload changed after the manifest pinned it: digest mismatch refusal.
  writeFileSync(join(payload,'build-id.txt'),REV1+' tampered\n');
  assert.throws(()=>applyUpdate({...base,record,payloadDirectory:payload}),/digest mismatch/i);
  writeFileSync(join(payload,'build-id.txt'),REV1+'\n');
  // Wrong pinned key.
  assert.throws(()=>applyUpdate({...base,record,pinnedKeySha256:other.keySha256,payloadDirectory:payload}),/pinned trusted key/i);
  // Tampered signature.
  const tampered=structuredClone(record);
  tampered.signature=Buffer.from(tampered.signature,'base64').reverse().toString('base64');
  assert.throws(()=>applyUpdate({...base,record:tampered,payloadDirectory:payload}),/signature/i);
  // Wrong revision identity for the pinned artifact name.
  const misnamed=structuredClone(record);
  misnamed.payload.artifacts=[{name:'deadbeef0000-payload-tree',sha256:record.payload.artifacts[0].sha256,bytes:record.payload.artifacts[0].bytes}];
  assert.throws(()=>applyUpdate({...base,record:misnamed,payloadDirectory:payload}),/signature invalid|payload artifact/i);
  // Staging residue in the install root is refused as inconsistency.
  mkdirSync(install,{recursive:true});
  mkdirSync(join(install,'.staging-leftover'),{recursive:true});
  assert.throws(()=>applyUpdate({...base,record,payloadDirectory:payload}),/staging residue/i);
  rmSync(join(install,'.staging-leftover'),{recursive:true,force:true});
  // Nothing was applied: no state, no revisions tree.
  assert.equal(existsSync(join(install,'state.json')),false);
  assert.equal(existsSync(join(install,'revisions')),false);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('apply refuses a second revision whose retained directory was corrupted',async()=>{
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
  // Corrupt the retained previous revision; a later identical re-apply of REV1
  // must refuse instead of reusing corrupted bytes.
  writeFileSync(join(install,'revisions',REV1,'build-id.txt'),'corrupted\n');
  assert.throws(()=>applyUpdate({...base,record:record1,payloadDirectory:payload1}),/differs from its record/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});