// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rename,rm,chmod,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {createFileAuthenticator,readCredentialRegistry} from '../services/collaboration-credentials.mjs';

const tokenA='a'.repeat(64),tokenB='b'.repeat(64);
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
const record=(subject,token,expiresAt=200)=>({subject,tokenSha256:digest(token),expiresAt});
const registry=credentials=>JSON.stringify({version:1,credentials});
async function replace(path,contents) {
 const temp=path+'.next';
 await writeFile(temp,contents,{mode:0o600,flag:'wx'});
 await rename(temp,path);
}
test('private credential registry supports live rotation and revocation without cached identities',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-collaboration-credentials-'));
 try{
  const path=join(root,'credentials.json');
  await replace(path,registry([record('author',tokenA)]));
  let now=100;
  const auth=createFileAuthenticator({file:path,now:()=>now});
  assert.equal(await auth.authenticate(tokenA),'author');
  assert.equal(await auth.authenticate(tokenB),null);
  await replace(path,registry([record('reviewer',tokenB)]));
  assert.equal(await auth.authenticate(tokenA),null);
  assert.equal(await auth.authenticate(tokenB),'reviewer');
  assert.equal(await createFileAuthenticator({file:path,now:()=>now}).authenticate(tokenA),null);
  now=200;
  assert.equal(await auth.authenticate(tokenB),null);
  now=100;
  await replace(path,'{invalid');
  assert.equal(await auth.authenticate(tokenB),null);
  await assert.rejects(readCredentialRegistry(path));
  await replace(path,registry([record('reviewer',tokenB),record('other',tokenB)]));
  assert.equal(await auth.authenticate(tokenB),null);
  await rm(path);
  assert.equal(await auth.authenticate(tokenB),null);
 }finally{await rm(root,{recursive:true,force:true});}
});
test('credential registry refuses non-private, linked, oversized and noncanonical records',async()=>{
 const root=await mkdtemp(join(tmpdir(),'studio-collaboration-credentials-'));
 try{
  const path=join(root,'credentials.json');
  await replace(path,registry([{...record('author',tokenA),extra:true}]));
  await assert.rejects(readCredentialRegistry(path));
  await replace(path,'x'.repeat(1_000_001));
  await assert.rejects(readCredentialRegistry(path));
  await replace(path,registry([record('author',tokenA)]));
  if(process.platform!=='win32'){
   await chmod(path,0o644);
   await assert.rejects(readCredentialRegistry(path),/private/);
   await chmod(path,0o600);
   const linked=join(root,'link.json');
   await symlink(path,linked);
   await assert.rejects(readCredentialRegistry(linked),/private/);
  }
  assert.equal((await readCredentialRegistry(path))[0].subject,'author');
  assert.throws(()=>createFileAuthenticator({file:'relative.json'}));
 }finally{await rm(root,{recursive:true,force:true});}
});
