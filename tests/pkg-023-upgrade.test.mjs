/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PKG-023 upgrade test: the verified update path (PKG-014) exercised
// end-to-end in a local virtual install root — first install, then a checked
// upgrade to a second revision, with a tampered candidate refused and a
// deterministic repeat run reproducing the recorded result.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyUpdate,checkUpdate,uninstall} from '../tools/update-management.mjs';
import {REV1,REV2,FIXED_TIME,candidate,fixtureKey,makePayload} from './pkg-update-fixture.mjs';

const work=()=>mkdtempSync(join(tmpdir(),'pkg023-'));

async function buildCandidates(root,key){
 const payload1=makePayload(join(root,'payload1'),REV1,'first');
 const payload2=makePayload(join(root,'payload2'),REV2,'second');
 return {payload1,payload2,record1:await candidate(payload1,REV1,key),record2:await candidate(payload2,REV2,key)};
}

test('end-to-end upgrade: install, check, upgrade, verify state',async()=>{
 const root=work();
 try{
  const key=fixtureKey();
  const install=join(root,'install');
  const {payload1,payload2,record1,record2}=await buildCandidates(root,key);
  const base={installRoot:install,publicKeyPem:key.publicKeyPem,pinnedKeySha256:key.keySha256};
  // Fresh root: the first candidate must be installed, not "updated".
  assert.equal(checkUpdate({...base,record:record1}).status,'INSTALL_REQUIRED');
  const first=applyUpdate({...base,record:record1,payloadDirectory:payload1});
  assert.equal(first.status,'APPLIED');
  // A second revision is offered as an update.
  const check=checkUpdate({...base,record:record2});
  assert.equal(check.status,'UPDATE_AVAILABLE');
  assert.equal(check.installedRevision,REV1);
  // The upgrade applies and retains the previous revision for rollback.
  const upgrade=applyUpdate({...base,record:record2,payloadDirectory:payload2});
  assert.equal(upgrade.status,'APPLIED');
  assert.equal(upgrade.previousRevision,REV1);
  const state=JSON.parse(readFileSync(join(install,'state.json'),'utf8'));
  assert.equal(state.current,REV2);
  assert.ok(state.revisions[REV1]);
  assert.equal(readFileSync(join(install,'revisions',REV2,'build-id.txt'),'utf8'),REV2+'\n');
  // The installed revision is now up to date.
  assert.equal(checkUpdate({...base,record:record2}).status,'UP_TO_DATE');
  // A tampered upgrade candidate is refused and leaves the install unchanged.
  writeFileSync(join(payload2,'app','entry.txt'),'tampered upgrade\n');
  assert.throws(()=>applyUpdate({...base,record:record2,payloadDirectory:payload2}),/digest mismatch/i);
  const after=JSON.parse(readFileSync(join(install,'state.json'),'utf8'));
  assert.equal(after.current,REV2);
  uninstall({installRoot:install});
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('a second run with the same inputs reproduces the recorded upgrade result',async()=>{
 const key=fixtureKey();
 const receipts=[];
 for(const run of ['first','second']){
  const root=work();
  try{
   const {payload1,payload2,record1,record2}=await buildCandidates(root,key);
   const base={installRoot:join(root,'install'),publicKeyPem:key.publicKeyPem,pinnedKeySha256:key.keySha256};
   applyUpdate({...base,record:record1,payloadDirectory:payload1});
   receipts.push(applyUpdate({...base,record:record2,payloadDirectory:payload2}));
  }finally{rmSync(root,{recursive:true,force:true});}
 }
 assert.deepEqual(receipts[0],receipts[1]);
 assert.equal(receipts[0].revision,REV2);
 // The reproduction the test name promises is about the payload digest: the
 // second run must seal the same payload revision, not merely any equal record.
 assert.equal(receipts[0].payloadSha256,receipts[1].payloadSha256);
});