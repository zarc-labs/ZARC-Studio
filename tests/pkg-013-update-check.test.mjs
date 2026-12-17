/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PKG-013 update checking: the installed revision is compared against an
// admitted, digest-pinned signed candidate manifest. Unpinned, malformed or
// untrusted sources are refused with a stated reason. Fixture payloads only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkUpdate,applyUpdate,uninstall} from '../tools/update-management.mjs';
import {REV1,REV2,FIXED_TIME,candidate,fixtureKey,makePayload} from './pkg-update-fixture.mjs';

function work(){return mkdtempSync(join(tmpdir(),'pkg013-'));}

test('update check lifecycle over the pinned candidate manifest',async()=>{
 const root=work();
 try{
  const key=fixtureKey();
  const install=join(root,'install');
  const payload1=makePayload(join(root,'payload1'),REV1,'first');
  const payload2=makePayload(join(root,'payload2'),REV2,'second');
  const record1=await candidate(payload1,REV1,key);
  const record2=await candidate(payload2,REV2,key);
  mkdirSync(install,{recursive:true});
  const base={installRoot:install,publicKeyPem:key.publicKeyPem,pinnedKeySha256:key.keySha256};
  assert.equal(checkUpdate({...base,record:record1}).status,'INSTALL_REQUIRED');
  applyUpdate({...base,record:record1,payloadDirectory:payload1});
  assert.equal(checkUpdate({...base,record:record1}).status,'UP_TO_DATE');
  const next=checkUpdate({...base,record:record2});
  assert.equal(next.status,'UPDATE_AVAILABLE');
  assert.equal(next.installedRevision,REV1);
  assert.equal(next.candidateRevision,REV2);
  assert.equal(next.platformSigning,'NOT_SIGNED');
  assert.equal(readFileSync(join(install,'state.json'),'utf8').includes(REV1),true);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('update check refuses unpinned, malformed and untrusted sources',async()=>{
 const root=work();
 try{
  const key=fixtureKey();
  const other=fixtureKey();
  const install=join(root,'install');
  mkdirSync(install,{recursive:true});
  const payload=makePayload(join(root,'payload'),REV1);
  const record=await candidate(payload,REV1,key);
  const base={installRoot:install,publicKeyPem:key.publicKeyPem,pinnedKeySha256:key.keySha256};
  // Unpinned: strip the digest pin from the payload (invalidates the signed bytes).
  const unpinned=structuredClone(record);
  unpinned.payload.artifacts=[];
  assert.throws(()=>checkUpdate({...base,record:unpinned}),/refused|malformed|pinned/i);
  // Unknown channel.
  const unknownChannel=structuredClone(record);
  unknownChannel.payload.channel='stable';
  assert.throws(()=>checkUpdate({...base,record:unknownChannel}),/malformed|channel|pinned/i);
  // Unknown source product.
  const unknownProduct=structuredClone(record);
  unknownProduct.payload.product='Other Studio';
  assert.throws(()=>checkUpdate({...base,record:unknownProduct}),/malformed|product|pinned/i);
  // Unpinned trusted key: verification key differs from the pin.
  assert.throws(()=>checkUpdate({...base,record,pinnedKeySha256:other.keySha256}),/pinned trusted key/i);
  assert.throws(()=>checkUpdate({...base,record,publicKeyPem:other.publicKeyPem}),/pinned trusted key/i);
  // Tampered signature.
  const tampered=structuredClone(record);
  tampered.signature=tampered.signature.startsWith('A')?'B'+tampered.signature.slice(1):'A'+tampered.signature.slice(1);
  assert.throws(()=>checkUpdate({...base,record:tampered}),/signature/i);
  // An absent install root has nothing installed; the candidate is still checked.
  assert.equal(checkUpdate({...base,record,installRoot:join(root,'absent')}).status,'INSTALL_REQUIRED');
  uninstall({installRoot:install});
 }finally{rmSync(root,{recursive:true,force:true});}
});