/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {generateSigningKeyPair,signArtifact,verifyArtifactSignature,signingBytes,LOCAL_KEY_POLICY} from '../tools/artifact-signing.mjs';

const artifact=Buffer.from('int zarc_example_add(int a, int b) { return a + b; }','utf8');
const signedAt='2026-12-17T00:00:00.000Z';

test('locally generated Ed25519 key pairs have distinct fingerprints',()=>{
 const first=generateSigningKeyPair();
 const second=generateSigningKeyPair();
 assert.match(first.keySha256,/^[a-f0-9]{64}$/);
 assert.notEqual(first.keySha256,second.keySha256);
 assert.ok(first.publicKeyPem.startsWith('-----BEGIN PUBLIC KEY-----'));
 assert.ok(first.privateKeyPem.startsWith('-----BEGIN PRIVATE KEY-----'));
});

test('signing and verification round-trip on a candidate artifact',()=>{
 const keys=generateSigningKeyPair();
 const record=signArtifact(artifact,{privateKeyPem:keys.privateKeyPem,signedAt});
 assert.equal(record.label,'CANDIDATE');
 assert.equal(record.algorithm,'Ed25519');
 assert.equal(record.keySha256,keys.keySha256);
 assert.match(record.signature,/^[A-Za-z0-9+/]{86}==$/);
 assert.equal(record.trust,LOCAL_KEY_POLICY.trust);
 const result=verifyArtifactSignature(artifact,record,{publicKeyPem:keys.publicKeyPem});
 assert.equal(result.valid,true);
 assert.equal(result.acceptance,'NOT ASSESSED');
});

test('tampered artifact content fails verification',()=>{
 const keys=generateSigningKeyPair();
 const record=signArtifact(artifact,{privateKeyPem:keys.privateKeyPem,signedAt});
 const tampered=Buffer.from('int zarc_example_add(int a, int b) { return a - b; }','utf8');
 const result=verifyArtifactSignature(tampered,record,{publicKeyPem:keys.publicKeyPem});
 assert.equal(result.valid,false);
 assert.match(result.reason,/digest differs/);
});

test('a wrong key fails verification',()=>{
 const signer=generateSigningKeyPair();
 const stranger=generateSigningKeyPair();
 const record=signArtifact(artifact,{privateKeyPem:signer.privateKeyPem,signedAt});
 const result=verifyArtifactSignature(artifact,record,{publicKeyPem:stranger.publicKeyPem});
 assert.equal(result.valid,false);
 assert.equal(result.reason,'signature invalid');
});

test('only Ed25519 keys and canonical records are admitted',()=>{
 assert.throws(()=>signArtifact(artifact,{privateKeyPem:'not a pem',signedAt}),/private key PEM/);
 assert.throws(()=>signArtifact(new Uint8Array(0),{privateKeyPem:'x',signedAt}),/artifact size/);
 assert.throws(()=>signArtifact(new Uint8Array(6*1024*1024),{privateKeyPem:'x',signedAt}),/artifact size/);
 assert.throws(()=>signingBytes({artifactSha256:'nope',signedAt}),/SHA-256 required/);
 assert.throws(()=>signingBytes({artifactSha256:'a'.repeat(64),label:'RELEASE',signedAt}),/CANDIDATE only/);
 const keys=generateSigningKeyPair();
 const record=signArtifact(artifact,{privateKeyPem:keys.privateKeyPem,signedAt});
 assert.throws(()=>verifyArtifactSignature(artifact,{...record,signature:'short'},{publicKeyPem:keys.publicKeyPem}),/88 base64/);
 assert.throws(()=>verifyArtifactSignature(artifact,{...record,label:'RELEASE'},{publicKeyPem:keys.publicKeyPem}),/candidate/i);
 const noKey=verifyArtifactSignature(artifact,record,{});
 assert.equal(noKey.valid,false);
 assert.match(noKey.reason,/Public key required/);
});