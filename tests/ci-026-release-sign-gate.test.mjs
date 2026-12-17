/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// CI-026 release artifact signing gate: Ed25519 signing of every release
// artifact plus the aggregate manifest, with a verified round trip before the
// gate reports pass. Empty releases, missing keys (when generation is
// disabled), overwrite attempts and post-sign tampering are refused. The
// self-check proves the gate on ephemeral keys, as remote CI would on push.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {emitStep,runSigningGate,selfCheck} from '../tools/release-sign-gate.mjs';
import {verifyArtifactManifest} from '../tools/release-candidate-signing.mjs';

const REPO=fileURLToPath(new URL('..',import.meta.url));
const work=()=>mkdtempSync(join(tmpdir(),'ci026-'));
const REV='a88aca2f4eab5842144c736c9ba844581717b382';

function release(root){
 const dir=join(root,'release');
 mkdirSync(dir,{recursive:true});
 writeFileSync(join(dir,'zarc-studio-fixture-a.bin'),Buffer.from('fixture A'));
 writeFileSync(join(dir,'zarc-studio-fixture-b.bin'),Buffer.from('fixture B'));
 return dir;
}

test('the gate signs every artifact and the manifest, then verifies the round trip',async()=>{
 const root=work();
 try{
  const dir=release(root),keys=join(root,'keys');
  const receipt=await runSigningGate({releaseDir:dir,keyDir:keys,revision:REV,issuedAt:'2026-12-17T00:00:00.000Z'});
  assert.equal(receipt.status,'SIGNED_AND_VERIFIED');
  assert.equal(receipt.artifactCount,2);
  assert.equal(receipt.generatedKey,true);
  assert.equal(receipt.signing,'ED25519_LOCAL_CANDIDATE');
  assert.equal(receipt.platformSigning,'NOT_SIGNED');
  assert.match(receipt.note,/Remote CI execution happens on push/);
  assert.ok(existsSync(join(dir,'zarc-studio-fixture-a.bin.sig')));
  assert.ok(existsSync(join(dir,'release.manifest.json')));
  const saved=JSON.parse(readFileSync(join(dir,'release-signing-receipt.json'),'utf8'));
  assert.equal(saved.status,'SIGNED_AND_VERIFIED');
  // Re-running with the same key directory reuses the key but refuses to
  // overwrite existing sidecars.
  await assert.rejects(()=>runSigningGate({releaseDir:dir,keyDir:keys,revision:REV,allowKeygen:false}),/already exists/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('the gate refuses empty releases, missing keys and post-sign tampering',async()=>{
 const root=work();
 try{
  const keys=join(root,'keys');
  // Empty release directory.
  const empty=join(root,'empty');
  mkdirSync(empty,{recursive:true});
  await assert.rejects(()=>runSigningGate({releaseDir:empty,keyDir:keys,revision:REV}),/no artifacts/i);
  // Missing key with generation disabled.
  const dir=release(root);
  await assert.rejects(()=>runSigningGate({releaseDir:dir,keyDir:join(root,'nokeys'),revision:REV,allowKeygen:false}),/Signing key unavailable/i);
  // Post-sign tampering breaks manifest verification.
  const signed=release(join(root,'signed'));
  const signedKeys=join(root,'signedkeys');
  await runSigningGate({releaseDir:signed,keyDir:signedKeys,revision:REV,issuedAt:'2026-12-17T00:00:00.000Z'});
  writeFileSync(join(signed,'zarc-studio-fixture-a.bin'),'tampered bytes longer\n');
  const record=JSON.parse(readFileSync(join(signed,'release.manifest.json'),'utf8'));
  const publicKey=readFileSync(join(signedKeys,'release-signing-private.public.pem'),'utf8');
  await assert.rejects(()=>verifyArtifactManifest(record,{directory:signed},publicKey),/digest mismatch/i);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('self-check proves the gate on ephemeral keys and the step definition is emitted',async()=>{
 const result=await selfCheck();
 assert.equal(result.ok,true);
 assert.equal(result.artifactCount,2);
 assert.equal(result.emptyReleaseRefused,true);
 assert.equal(result.platformSigning,'NOT_SIGNED');
 const step=emitStep();
 assert.match(step,/release-sign-gate\.mjs --self-check/);
 assert.match(step,/never committed/i);
});

test('the gate runs through the repository CI gate recorder',t=>{
 const bash=spawnSync('bash',['--version'],{encoding:'utf8'});
 if(bash.error||bash.status!==0){t.skip('bash unavailable');return;}
 const gateDir=work();
 try{
  const run=spawnSync('bash',[join(REPO,'tools/ci-gate.sh'),'release_artifact_signing',
   process.execPath,join(REPO,'tools/release-sign-gate.mjs'),'--self-check'],
   {cwd:REPO,encoding:'utf8',env:{...process.env,ZARC_GATE_DIR:gateDir}});
  assert.equal(run.status,0,run.stderr);
  const summary=spawnSync('bash',[join(REPO,'tools/ci-gate.sh'),'--summary','release_artifact_signing'],
   {cwd:REPO,encoding:'utf8',env:{...process.env,ZARC_GATE_DIR:gateDir}});
  assert.equal(summary.status,0,summary.stderr);
  assert.match(summary.stdout,/release_artifact_signing: pass/);
 }finally{rmSync(gateDir,{recursive:true,force:true});}
});