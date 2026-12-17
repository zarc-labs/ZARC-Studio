/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// REL-019 signed artifact manifests: an Ed25519 signature over the canonical
// digest list of release artifacts (zarc-studio.artifact-manifest/1), with a
// verification round trip, tamper detection, wrong-key refusal and byte-for-byte
// reproduction for identical inputs. Also exercises the keygen/sign/verify CLI
// round trip used by the native packaging signer.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {buildArtifactManifest,generateSigningKeyPair,verifyArtifactManifest} from '../tools/release-candidate-signing.mjs';

const SIGNER=fileURLToPath(new URL('../tools/release-candidate-signing.mjs',import.meta.url));
const REV='a88aca2f4eab5842144c736c9ba844581717b382';
const TIME='2026-12-17T00:00:00.000Z';
const work=()=>mkdtempSync(join(tmpdir(),'rel019-'));

function artifactDirectory(root){
 const dir=join(root,'artifacts');
 mkdirSync(dir,{recursive:true});
 writeFileSync(join(dir,'zarc-studio-fixture-a.bin'),Buffer.from('release fixture A'));
 writeFileSync(join(dir,'zarc-studio-fixture-b.bin'),Buffer.from('release fixture B'));
 return dir;
}

async function manifest(dir,key){
 const {createHash}=await import('node:crypto');
 const files=['zarc-studio-fixture-a.bin','zarc-studio-fixture-b.bin'].map(name=>{
  const bytes=readFileSync(join(dir,name));
  return {name,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length};
 });
 return buildArtifactManifest({revision:REV,keyPem:key.privateKeyPem,issuedAt:TIME,files});
}

test('signed manifest verifies, detects tampering and refuses the wrong key',async()=>{
 const root=work();
 try{
  const key=generateSigningKeyPair();
  const dir=artifactDirectory(root);
  const record=await manifest(dir,key);
  const proof=await verifyArtifactManifest(record,{directory:dir},key.publicKeyPem);
  assert.equal(proof.verified,true);
  assert.equal(proof.artifactCount,2);
  assert.equal(proof.channel,'candidate');
  assert.equal(proof.platformSigning,'NOT_SIGNED');
  // Tampered artifact: digest no longer matches the signed list.
  writeFileSync(join(dir,'zarc-studio-fixture-a.bin'),'tampered\n');
  await assert.rejects(()=>verifyArtifactManifest(record,{directory:dir},key.publicKeyPem),/digest mismatch/i);
  writeFileSync(join(dir,'zarc-studio-fixture-a.bin'),Buffer.from('release fixture A'));
  // Tampered payload: signature no longer covers the altered manifest.
  const altered=structuredClone(record);
  altered.payload.issuedAt='2026-12-18T00:00:00.000Z';
  await assert.rejects(()=>verifyArtifactManifest(altered,{directory:dir},key.publicKeyPem),/signature invalid/i);
  // Wrong public key: not the signing key.
  await assert.rejects(()=>verifyArtifactManifest(record,{directory:dir},generateSigningKeyPair().publicKeyPem),/not the signing key/i);
  // Extra or missing artifact in the directory breaks coverage.
  writeFileSync(join(dir,'unlisted.bin'),Buffer.from('extra'));
  await assert.rejects(()=>verifyArtifactManifest(record,{directory:dir},key.publicKeyPem),/does not cover exactly/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('identical inputs reproduce the signed manifest byte for byte',async()=>{
 const key=generateSigningKeyPair();
 const records=[];
 for(const run of ['first','second']){
  const root=work();
  try{
   const dir=artifactDirectory(root);
   records.push(JSON.stringify(await manifest(dir,key)));
  }finally{rmSync(root,{recursive:true,force:true});}
 }
 assert.equal(records[0],records[1]);
});

test('keygen, sign-artifact and verify-artifact CLI round trip, with tamper refusal',()=>{
 const root=work();
 try{
  const keyPath=join(root,'local-signing-private.pem');
  const keygen=spawnSync(process.execPath,[SIGNER,'keygen',keyPath],{encoding:'utf8'});
  assert.equal(keygen.status,0,keygen.stderr);
  const generated=JSON.parse(keygen.stdout);
  assert.equal(generated.keySha256.length,64);
  assert.ok(existsSync(keyPath));
  const publicKey=join(root,'local-signing-private.public.pem');
  assert.ok(existsSync(publicKey));
  const artifact=join(root,'fixture-package.bin');
  writeFileSync(artifact,Buffer.from('native candidate fixture bytes'));
  const sign=spawnSync(process.execPath,[SIGNER,'sign-artifact',artifact,keyPath],{encoding:'utf8'});
  assert.equal(sign.status,0,sign.stderr);
  const recordPath=join(root,'fixture-package.bin.sig');
  writeFileSync(recordPath,sign.stdout);
  const verify=spawnSync(process.execPath,[SIGNER,'verify-artifact',artifact,recordPath,publicKey],{encoding:'utf8'});
  assert.equal(verify.status,0,verify.stderr);
  const proof=JSON.parse(verify.stdout);
  assert.equal(proof.verified,true);
  assert.equal(proof.platformSigning,'NOT_SIGNED');
  // Tampered artifact: verification exits non-zero with a stated reason.
  writeFileSync(artifact,Buffer.from('tampered candidate bytes!!'));
  const tampered=spawnSync(process.execPath,[SIGNER,'verify-artifact',artifact,recordPath,publicKey],{encoding:'utf8'});
  assert.notEqual(tampered.status,0);
  assert.match(tampered.stderr,/Signing refused/i);
  // keygen refuses to write inside the repository.
  const inside=spawnSync(process.execPath,[SIGNER,'keygen',join(fileURLToPath(new URL('..',import.meta.url)),'should-not-exist.pem')],{encoding:'utf8'});
  assert.notEqual(inside.status,0);
  assert.match(inside.stderr,/never committed/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});