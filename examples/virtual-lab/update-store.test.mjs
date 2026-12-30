// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash,sign} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {UpdateStore,signingBytes} from './update-store.mjs';
test('signed staging, failed health, activation and rollback',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'zarc-ota-'));
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const store=new UpdateStore(dir,publicKey,'body');
  const image=v=>{
    const bytes=Buffer.from(v),manifest={version:v,target:'body',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
    return {bytes,manifest,signature:sign(null,signingBytes(manifest),privateKey)};
  };
  const a=image('v1'),b=image('v2');
  try{
    await assert.rejects(store.stage(a.manifest,a.bytes,Buffer.alloc(64)),/BAD_SIGNATURE/);
    await assert.rejects(store.stage(a.manifest,Buffer.from('bad'),a.signature),/DIGEST_MISMATCH/);
    await store.stage(a.manifest,a.bytes,a.signature);
    await store.activate(async()=>true);
    await store.stage(b.manifest,b.bytes,b.signature);
    await assert.rejects(store.activate(async()=>false),/HEALTH_CHECK_FAILED/);
    assert.equal((await store.state()).active.version,'v1');
    await store.activate(async()=>true);
    assert.equal((await store.rollback()).active.version,'v1');
    await writeFile(join(dir,b.manifest.sha256+'.image'),'corrupt');
    await assert.rejects(store.rollback(),/DIGEST_MISMATCH/);
  }finally{await rm(dir,{recursive:true,force:true});}
});
