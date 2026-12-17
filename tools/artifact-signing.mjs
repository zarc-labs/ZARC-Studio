/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Ed25519 signing of build artifacts (BLD-028), per owner decision 2026-12-17 (#4).
// Keys are generated locally per environment and are NEVER committed; this module
// generates, signs and verifies only, and refuses to admit a committed-key policy.
// Signed artifacts are labelled CANDIDATE: signing establishes integrity and
// authorship within the local environment, not a public trust chain. Follows the
// bounded verification shape of requirements/artifact-signature.mjs and the
// Ed25519 admission pattern of tools/measurement-review.mjs.
import {createHash,createPrivateKey,createPublicKey,generateKeyPairSync,sign,verify} from 'node:crypto';

const MAX_ARTIFACT=5_000_000,MAX_PEM=4096,MAX_SIGNATURE=8192;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const LOCAL_KEY_POLICY=Object.freeze({
 keys:'generated per environment, never committed',
 label:'CANDIDATE',
 trust:'LOCAL KEY TRUST ONLY — not a public trust chain',
 acceptance:'NOT ASSESSED',
});

function ed25519Public(pem){
 if(typeof pem!=='string'||pem.length>MAX_PEM||!pem.startsWith('-----BEGIN PUBLIC KEY-----\n'))
  throw Error('Expected an Ed25519 public key PEM');
 const key=createPublicKey(pem);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Only Ed25519 public keys are admitted');
 return key;
}
function ed25519Private(pem){
 if(typeof pem!=='string'||pem.length>MAX_PEM||!pem.startsWith('-----BEGIN PRIVATE KEY-----\n'))
  throw Error('Expected an Ed25519 private key PEM');
 const key=createPrivateKey(pem);
 if(key.asymmetricKeyType!=='ed25519')throw Error('Only Ed25519 private keys are admitted');
 return key;
}

// Locally generated per-environment signing key pair. The private key must be
// stored outside the repository by the operator; nothing here commits it.
export function generateSigningKeyPair(){
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const pub=publicKey.export({type:'spki',format:'pem'});
 const priv=privateKey.export({type:'pkcs8',format:'pem'});
 return {publicKeyPem:pub,privateKeyPem:priv,keySha256:sha(createPublicKey(pub).export({type:'spki',format:'der'}))};
}

// Canonical signed payload: binds the artifact digest and the candidate label so
// a signature cannot be replayed onto a different artifact or label.
export function signingBytes({artifactSha256,label='CANDIDATE',signedAt}){
 if(typeof artifactSha256!=='string'||!/^[a-f0-9]{64}$/.test(artifactSha256))throw Error('Artifact SHA-256 required');
 if(label!=='CANDIDATE')throw Error('Signed artifacts are labelled CANDIDATE only');
 if(typeof signedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(signedAt))throw Error('ISO signing time required');
 return Buffer.from(JSON.stringify({schema:'zarc-studio.artifact-signature/1',artifactSha256,label,signedAt}),'utf8');
}

export function signArtifact(artifact,{privateKeyPem,signedAt}){
 if(!(artifact instanceof Uint8Array)||!artifact.byteLength||artifact.byteLength>MAX_ARTIFACT)
  throw Error('Invalid artifact size');
 const key=ed25519Private(privateKeyPem);
 const artifactSha256=sha(artifact);
 const bytes=signingBytes({artifactSha256,signedAt});
 const signature=sign(null,bytes,key);
 return {schema:'zarc-studio.artifact-signature/1',artifactSha256,label:'CANDIDATE',signedAt,
  signature:signature.toString('base64'),keySha256:sha(createPublicKey(key).export({type:'spki',format:'der'})),
  algorithm:'Ed25519',...LOCAL_KEY_POLICY};
}

// Verification round-trip. Returns a validity observation; a tampered artifact,
// a wrong key or a malformed record is reported, never silently accepted.
export function verifyArtifactSignature(artifact,record,{publicKeyPem}={}){
 if(!(artifact instanceof Uint8Array)||!artifact.byteLength||artifact.byteLength>MAX_ARTIFACT)
  throw Error('Invalid artifact size');
 if(!record||typeof record!=='object')throw Error('Signature record required');
 if(record.schema!=='zarc-studio.artifact-signature/1'||record.label!=='CANDIDATE')
  throw Error('Not a candidate artifact signature record');
 if(typeof record.signature!=='string'||record.signature.length!==88)
  throw Error('Signature must be 88 base64 characters');
 const signature=Buffer.from(record.signature,'base64');
 if(signature.length!==64||signature.toString('base64')!==record.signature)
  throw Error('Signature is not canonical base64');
 const artifactSha256=sha(artifact);
 if(record.artifactSha256!==artifactSha256)
  return {valid:false,reason:'Artifact digest differs from the signed digest',artifactSha256,acceptance:'NOT ASSESSED'};
 const key=publicKeyPem?ed25519Public(publicKeyPem):null;
 if(!key)return {valid:false,reason:'Public key required for verification',artifactSha256,acceptance:'NOT ASSESSED'};
 const bytes=signingBytes({artifactSha256,label:record.label,signedAt:record.signedAt});
 const valid=verify(null,bytes,key,signature);
 return {valid:valid===true,reason:valid?'signature valid':'signature invalid',
  algorithm:'Ed25519',artifactSha256,keySha256:sha(key.export({type:'spki',format:'der'})),
  trust:LOCAL_KEY_POLICY.trust,acceptance:LOCAL_KEY_POLICY.acceptance};
}