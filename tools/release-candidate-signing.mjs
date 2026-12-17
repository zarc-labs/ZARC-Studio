/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Ed25519 release-candidate artifact and manifest signing
// (PKG-011, CI-026, REL-019; owner decision 2026-12-17 item 4).
//
// Follows the detached-signature conventions of requirements/artifact-signature.mjs
// and the Ed25519 review pattern of tools/measurement-review.mjs: a signature is
// produced over canonical payload bytes that pin the artifact digest, delivered
// as a separate record, and verified against an explicitly supplied public key
// whose SHA-256 fingerprint the caller pins. Keys are generated per environment
// and are never committed. Signing establishes integrity and authorship within
// the local environment only; it is not a public trust chain. Native platform
// signing (Authenticode, dpkg-sig, notarization) remains NOT_SIGNED.
//
// Distinct from tools/artifact-signing.mjs (BLD-028, bounded single-artifact
// build signing): this module additionally signs aggregate digest-list
// manifests (zarc-studio.artifact-manifest/1) used by the update lifecycle
// and the release signing gate, and streams artifacts up to 2 GB.
import {createHash,createPrivateKey,createPublicKey,generateKeyPairSync,sign,verify} from 'node:crypto';
import {createReadStream,lstatSync,readdirSync,writeFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {basename,dirname,join,resolve,relative,isAbsolute} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const check=(ok,message)=>{if(!ok)throw Error(message);};
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const fields=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const ARTIFACT_SCHEMA='zarc-studio.artifact-signature/1';
const MANIFEST_SCHEMA='zarc-studio.artifact-manifest/1';
const LABEL='CANDIDATE_LOCAL_ED25519';
const MAX_ARTIFACT=2_000_000_000,MAX_KEY=8192;
export const SIDECAR=/\.(sig|sha256|manifest\.json|inventory\.json)$|signing-receipt\.json$/;

export function publicKeyInfo(pem){
 check(typeof pem==='string'&&pem.length<=MAX_KEY&&pem.startsWith('-----BEGIN PUBLIC KEY-----\n')&&pem.trimEnd().endsWith('-----END PUBLIC KEY-----'),'Expected Ed25519 public key PEM');
 const key=createPublicKey(pem);
 check(key.asymmetricKeyType==='ed25519','Only Ed25519 public keys are admitted');
 const der=key.export({type:'spki',format:'der'});
 return {key,keySha256:sha(der)};
}

export function privateKeyInfo(pem){
 check(typeof pem==='string'&&pem.length<=MAX_KEY&&pem.startsWith('-----BEGIN PRIVATE KEY-----\n')&&pem.trimEnd().endsWith('-----END PRIVATE KEY-----'),'Expected Ed25519 private key PEM');
 const key=createPrivateKey(pem);
 check(key.asymmetricKeyType==='ed25519','Only Ed25519 private keys are admitted');
 const der=createPublicKey(key.export({type:'pkcs8',format:'pem'})).export({type:'spki',format:'der'});
 return {key,keySha256:sha(der)};
}

// Per-environment key generation (decision 4). The returned PEMs must be
// stored outside the repository; the CLI refuses in-tree writes.
export function generateSigningKeyPair(){
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const privateKeyPem=privateKey.export({type:'pkcs8',format:'pem'});
 const publicKeyPem=publicKey.export({type:'spki',format:'pem'});
 return {privateKeyPem,publicKeyPem,keySha256:publicKeyInfo(publicKeyPem).keySha256};
}

export function artifactSigningBytes(payload){
 check(fields(payload,['schema','artifactName','artifactSha256','artifactBytes','keySha256','signedAt','label'])
  &&payload.schema===ARTIFACT_SCHEMA&&typeof payload.artifactName==='string'&&payload.artifactName.length>0&&payload.artifactName.length<=512
  &&digest(payload.artifactSha256)&&Number.isSafeInteger(payload.artifactBytes)&&payload.artifactBytes>=0&&payload.artifactBytes<=MAX_ARTIFACT
  &&digest(payload.keySha256)&&iso(payload.signedAt)&&payload.label===LABEL,'Invalid artifact signing payload');
 const {schema,artifactName,artifactSha256,artifactBytes,keySha256,signedAt,label}=payload;
 return Buffer.from(JSON.stringify({schema,artifactName,artifactSha256,artifactBytes,keySha256,signedAt,label}),'utf8');
}

export function manifestSigningBytes(payload){
 check(fields(payload,['schema','product','revision','channel','issuedAt','keySha256','artifacts'])
  &&payload.schema===MANIFEST_SCHEMA&&payload.product==='ZARC Studio'&&typeof payload.revision==='string'&&/^[0-9a-f]{7,40}$/.test(payload.revision)
  &&payload.channel==='candidate'&&iso(payload.issuedAt)&&digest(payload.keySha256)
  &&Array.isArray(payload.artifacts)&&payload.artifacts.length>=1&&payload.artifacts.length<=64,'Invalid artifact manifest payload');
 const seen=new Set();
 const artifacts=payload.artifacts.map(a=>{
  check(fields(a,['name','sha256','bytes'])&&typeof a.name==='string'&&a.name.length>0&&a.name.length<=512&&!a.name.includes('/')&&!a.name.includes('\\')&&digest(a.sha256)&&Number.isSafeInteger(a.bytes)&&a.bytes>=0&&!seen.has(a.name),'Invalid manifest artifact entry');
  seen.add(a.name);
  return {name:a.name,sha256:a.sha256,bytes:a.bytes};
 }).sort((a,b)=>Buffer.compare(Buffer.from(a.name),Buffer.from(b.name)));
 const {schema,product,revision,channel,issuedAt,keySha256}=payload;
 return Buffer.from(JSON.stringify({schema,product,revision,channel,issuedAt,keySha256,artifacts}),'utf8');
}

function signatureBuffer(signature){
 check(typeof signature==='string'&&signature.length===88,'Invalid signature encoding');
 const bytes=Buffer.from(signature,'base64');
 check(bytes.length===64&&bytes.toString('base64')===signature,'Invalid signature bytes');
 return bytes;
}

export function signArtifactBytes({artifactName,bytes,keyPem,signedAt,label=LABEL}){
 check(bytes instanceof Uint8Array&&bytes.byteLength>0&&bytes.byteLength<=MAX_ARTIFACT&&label===LABEL,'Invalid signing input');
 const {key,keySha256}=privateKeyInfo(keyPem);
 const payload={schema:ARTIFACT_SCHEMA,artifactName,artifactSha256:sha(bytes),artifactBytes:bytes.length,keySha256,signedAt,label};
 artifactSigningBytes(payload);
 const signature=Buffer.from(sign(null,artifactSigningBytes(payload),key)).toString('base64');
 return {payload,signature};
}

export function verifyArtifactRecord(record,{artifactName,bytes},publicKeyPem){
 check(record!==null&&typeof record==='object'&&fields(record,['payload','signature'])&&typeof record.payload==='object','Invalid signature record');
 const payload=record.payload;
 const expected=artifactSigningBytes(payload);
 check(payload.artifactName===artifactName&&payload.artifactBytes===bytes.length&&payload.artifactSha256===sha(bytes),
  'Signature record does not bind the exact artifact name, size and digest');
 const {key,keySha256}=publicKeyInfo(publicKeyPem);
 check(keySha256===payload.keySha256,'Verification key is not the signing key');
 check(verify(null,expected,key,signatureBuffer(record.signature)),'Artifact signature invalid');
 return {schema:'zarc-studio.artifact-signature-result/1',verified:true,artifactName,artifactSha256:payload.artifactSha256,
  keySha256:payload.keySha256,label:payload.label,platformSigning:'NOT_SIGNED',trust:'LOCAL ENVIRONMENT ONLY',acceptance:'NOT RUN'};
}

export function listArtifactFiles(directory){
 return readdirSync(directory).filter(name=>{
  try{const s=lstatSync(join(directory,name));return s.isFile()&&!SIDECAR.test(name);}
  catch{return false;}
 }).sort();
}

export async function buildArtifactManifest({revision,keyPem,issuedAt,files}){
 const {key,keySha256}=privateKeyInfo(keyPem);
 const artifacts=(files??[]).map(a=>({name:a.name,sha256:a.sha256,bytes:a.bytes}));
 check(artifacts.length>=1&&artifacts.length<=64,'Manifest requires between one and 64 artifacts');
 const payload={schema:MANIFEST_SCHEMA,product:'ZARC Studio',revision,channel:'candidate',issuedAt,keySha256,artifacts};
 manifestSigningBytes(payload);
 const signature=Buffer.from(sign(null,manifestSigningBytes(payload),key)).toString('base64');
 return {payload,signature};
}

export async function verifyArtifactManifest(record,{directory},publicKeyPem){
 check(record!==null&&typeof record==='object'&&fields(record,['payload','signature'])&&typeof record.payload==='object','Invalid manifest record');
 const payload=record.payload;
 const expected=manifestSigningBytes(payload);
 const actual=listArtifactFiles(directory);
 check(actual.length===payload.artifacts.length&&actual.every(name=>payload.artifacts.some(a=>a.name===name)),
  'Manifest does not cover exactly the artifacts present in the directory');
 for(const entry of payload.artifacts){
  const bytes=await readFile(join(directory,entry.name));
  check(bytes.length===entry.bytes&&sha(bytes)===entry.sha256,'Manifest digest mismatch: '+entry.name);
 }
 const {key,keySha256}=publicKeyInfo(publicKeyPem);
 check(keySha256===payload.keySha256,'Verification key is not the signing key');
 check(verify(null,expected,key,signatureBuffer(record.signature)),'Manifest signature invalid');
 return {schema:'zarc-studio.artifact-manifest-result/1',verified:true,artifactCount:payload.artifacts.length,
  product:payload.product,revision:payload.revision,channel:payload.channel,keySha256:payload.keySha256,
  platformSigning:'NOT_SIGNED',trust:'LOCAL ENVIRONMENT ONLY',acceptance:'NOT RUN'};
}

export function streamingSha256(path){
 return new Promise((done,fail)=>{
  const hash=createHash('sha256');
  let bytes=0;
  const stream=createReadStream(path);
  stream.on('data',chunk=>{
   bytes+=chunk.length;
   if(bytes>MAX_ARTIFACT){stream.destroy();fail(Error('Artifact exceeds size limit'));return;}
   hash.update(chunk);
  });
  stream.on('error',fail);
  stream.on('end',()=>done({sha256:hash.digest('hex'),bytes}));
 });
}

const REPO=resolve(dirname(fileURLToPath(import.meta.url)),'..');

async function keygen(paths){
 check(paths.length===1&&typeof paths[0]==='string','Usage: keygen PRIVATE.pem');
 const privatePath=resolve(paths[0]);
 const inRepo=relative(REPO,privatePath);
 check(inRepo.startsWith('..')||isAbsolute(inRepo),'Refusing to write a signing key inside the repository; keys are never committed');
 const {privateKeyPem,publicKeyPem,keySha256}=generateSigningKeyPair();
 const publicPath=join(dirname(privatePath),(basename(privatePath).replace(/\.[^.]+$/,'')||'key')+'.public.pem');
 writeFileSync(privatePath,privateKeyPem,{mode:0o600});
 writeFileSync(publicPath,publicKeyPem,{mode:0o600});
 return {privateKey:privatePath,publicKey:publicPath,keySha256,note:'Generated locally per owner decision 4; never commit either file.'};
}

export async function signingCommand(args){
 const [command,...rest]=args;
 if(command==='keygen')return JSON.stringify(await keygen(rest),null,2)+'\n';
 if(command==='sign-artifact'&&rest.length===2){
  const [artifactPath,keyPath]=rest.map(p=>resolve(p));
  const content=await readFile(artifactPath);
  const record=signArtifactBytes({artifactName:basename(artifactPath),bytes:content,keyPem:await readFile(keyPath,'utf8'),signedAt:new Date().toISOString()});
  return JSON.stringify(record,null,2)+'\n';
 }
 if(command==='verify-artifact'&&rest.length===3){
  const [artifactPath,recordPath,keyPath]=rest.map(p=>resolve(p));
  const content=await readFile(artifactPath);
  const record=JSON.parse(await readFile(recordPath,'utf8'));
  return JSON.stringify(verifyArtifactRecord(record,{artifactName:basename(artifactPath),bytes:content},await readFile(keyPath,'utf8')),null,2)+'\n';
 }
 if(command==='gen-manifest'&&rest.length===2){
  const [directory,keyPath]=rest.map(p=>resolve(p));
  const files=listArtifactFiles(directory).map(name=>{
   const {size}=lstatSync(join(directory,name));
   return {name,bytes:size};
  });
  for(const file of files){
   const {sha256}=await streamingSha256(join(directory,file.name));
   file.sha256=sha256;
  }
  const record=await buildArtifactManifest({revision:await revisionOf(directory),keyPem:await readFile(keyPath,'utf8'),issuedAt:new Date().toISOString(),files});
  return JSON.stringify(record,null,2)+'\n';
 }
 if(command==='verify-manifest'&&rest.length===3){
  const [directory,recordPath,keyPath]=rest.map(p=>resolve(p));
  const record=JSON.parse(await readFile(recordPath,'utf8'));
  return JSON.stringify(await verifyArtifactManifest(record,{directory},await readFile(keyPath,'utf8')),null,2)+'\n';
 }
 throw Error('Usage: keygen <private.pem> | sign-artifact <artifact> <private.pem> | verify-artifact <artifact> <record.json> <public.pem> | gen-manifest <dir> <private.pem> | verify-manifest <dir> <record.json> <public.pem>');
}

async function revisionOf(directory){
 const {spawnSync}=await import('node:child_process');
 const result=spawnSync('git',['rev-parse','HEAD'],{cwd:directory,encoding:'utf8'});
 check(result.status===0&&/^[0-9a-f]{40}$/.test(result.stdout.trim()),'Exact source revision required');
 return result.stdout.trim();
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{process.stdout.write(await signingCommand(process.argv.slice(2)));}
 catch(error){process.stderr.write('Signing refused: '+String(error.message).replace(/[\x00-\x1f\x7f]/g,'?')+'\n');process.exitCode=1;}
}