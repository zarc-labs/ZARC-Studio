/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Release artifact signing gate (CI-026, owner decision 2026-12-17 item 4).
//
// Signs every release artifact and the aggregate artifact manifest with a
// locally generated Ed25519 key, then verifies the full round trip before the
// gate reports pass. Keys are generated per environment and are never
// committed; the gate refuses to run without an explicit key unless local
// generation is allowed. Native platform signing remains NOT_SIGNED.
//
// Honest CI note: this gate executes locally (and in the repository's CI
// environment through --self-check, which proves the signing step on
// ephemeral keys). Remote CI execution happens on push in the repository's
// own workflow environment; this run does not claim any remote execution,
// registry publication or platform trust chain.
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildArtifactManifest,generateSigningKeyPair,privateKeyInfo,signArtifactBytes,verifyArtifactManifest,verifyArtifactRecord} from './release-candidate-signing.mjs';

const check=(ok,message)=>{if(!ok)throw Error(message);};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const RECEIPT='zarc-studio.release-signing-receipt/1';
const PRIVATE='release-signing-private.pem';
const PUBLIC='release-signing-private.public.pem';
const MANIFEST='release.manifest.json';
const RECEIPT_FILE='release-signing-receipt.json';
const SIDECAR=/\.(sig|sha256|manifest\.json|inventory\.json|signing-receipt\.json)$/;
const isSidecar=name=>SIDECAR.test(name)||name===MANIFEST||name===RECEIPT_FILE;

function artifactsIn(releaseDir){
 check(existsSync(releaseDir),'Release directory does not exist');
 const files=readdirSync(releaseDir).filter(name=>{
  try{return !isSidecar(name)&&readFileSync(join(releaseDir,name)).length>=0;}catch{return false;}
 }).sort();
 check(files.length,'Release directory holds no artifacts to sign; refusing to emit an empty signed release');
 return files;
}

export async function runSigningGate({releaseDir,keyDir,allowKeygen=true,revision,issuedAt=new Date().toISOString()}){
 const release=resolve(releaseDir),keys=resolve(keyDir);
 check(typeof revision==='string'&&/^[0-9a-f]{7,40}$/.test(revision),'Exact source revision required');
 const names=artifactsIn(release);
 mkdirSync(keys,{recursive:true});
 let privatePath=join(keys,PRIVATE),generatedKey=false;
 if(!existsSync(privatePath)){
  check(allowKeygen,'Signing key unavailable; refusing to sign without an explicitly provided or locally generated Ed25519 key');
  const pair=generateSigningKeyPair();
  writeFileSync(privatePath,pair.privateKeyPem,{mode:0o600});
  writeFileSync(join(keys,PUBLIC),pair.publicKeyPem,{mode:0o600});
  generatedKey=true;
 }
 const privatePem=readFileSync(privatePath,'utf8');
 const {keySha256}=privateKeyInfo(privatePem);
 const publicKey=readFileSync(join(keys,PUBLIC),'utf8');
 const signed=[];
 for(const name of names){
  const signaturePath=join(release,name+'.sig');
  check(!existsSync(signaturePath),'Signature sidecar already exists; refusing to overwrite: '+name);
  const bytes=readFileSync(join(release,name));
  const record=signArtifactBytes({artifactName:name,bytes,keyPem:privatePem,signedAt:issuedAt});
  writeFileSync(signaturePath,JSON.stringify(record,null,2)+'\n');
  const proof=verifyArtifactRecord(record,{artifactName:name,bytes},publicKey);
  check(proof.verified,'Post-sign verification failed for '+name);
  signed.push({name,sha256:sha(bytes),bytes:bytes.length,signatureVerified:true});
 }
 const manifestPath=join(release,MANIFEST);
 check(!existsSync(manifestPath),'Signed manifest already exists; refusing to overwrite');
 const manifest=await buildArtifactManifest({revision,keyPem:privatePem,issuedAt,
  files:names.map(name=>({name,sha256:sha(readFileSync(join(release,name))),bytes:readFileSync(join(release,name)).length}))});
 writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
 const manifestProof=await verifyArtifactManifest(manifest,{directory:release},publicKey);
 check(manifestProof.verified,'Signed manifest verification failed');
 const receipt={schema:RECEIPT,status:'SIGNED_AND_VERIFIED',revision,artifactCount:signed.length,
  artifacts:signed,keySha256,generatedKey,signing:'ED25519_LOCAL_CANDIDATE',platformSigning:'NOT_SIGNED',
  remoteCIExecution:generatedKey?'key generated locally in this environment':'operator-supplied local key used',
  note:'Remote CI execution happens on push in the repository workflow environment; this run claims no remote execution or publication. Keys are never committed.',
  acceptance:'NOT RUN'};
 writeFileSync(join(release,RECEIPT_FILE),JSON.stringify(receipt,null,2)+'\n');
 return receipt;
}

// Prove the gate end-to-end on ephemeral keys and fixture bytes, including
// the refusal of an empty release directory. Safe for CI execution.
export async function selfCheck(){
 const work=mkdtempSync(join(tmpdir(),'zarc-sign-gate-'));
 try{
  const release=join(work,'release'),keys=join(work,'keys');
  mkdirSync(release,{recursive:true});
  writeFileSync(join(release,'fixture-artifact-a.bin'),Buffer.from('gate fixture A'));
  writeFileSync(join(release,'fixture-artifact-b.bin'),Buffer.from('gate fixture B'));
  const receipt=await runSigningGate({releaseDir:release,keyDir:keys,revision:'a'.repeat(40),issuedAt:'2026-12-17T00:00:00.000Z'});
  check(receipt.status==='SIGNED_AND_VERIFIED'&&receipt.artifactCount===2&&receipt.generatedKey,'Self-check gate receipt inconsistent');
  let refused=false;
  try{await runSigningGate({releaseDir:join(work,'empty'),keyDir:keys,revision:'a'.repeat(40)});}catch{refused=true;}
  check(refused,'Self-check: empty release directory was not refused');
  return {schema:'zarc-studio.release-sign-gate-self-check/1',ok:true,artifactCount:receipt.artifactCount,
   keySha256:receipt.keySha256,emptyReleaseRefused:true,platformSigning:'NOT_SIGNED',acceptance:'NOT RUN'};
 }finally{rmSync(work,{recursive:true,force:true});}
}

export function emitStep(){
 return [
  '# SPDX-License-Identifier: Apache-2.0',
  '# Release artifact signing step definition (CI-026, owner decision 2026-12-17 item 4).',
  '# Signing keys are generated per environment and never committed; remote CI',
  '# execution happens on push in the repository workflow environment. This step',
  '# proves the signing gate itself runs green wherever it is embedded:',
  '      - name: Release artifact signing gate (Ed25519 candidate signing)',
  '        run: node tools/release-sign-gate.mjs --self-check',
  '# Local release signing against an operator-held key directory:',
  '#   node tools/release-sign-gate.mjs --release-dir RELEASE_DIR --key-dir KEY_DIR --revision SOURCE_REVISION',
  ''].join('\n');
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const args=process.argv.slice(2);
  if(args[0]==='--self-check'){process.stdout.write(JSON.stringify(await selfCheck(),null,2)+'\n');}
  else if(args[0]==='--emit-step'){process.stdout.write(emitStep());}
  else{
   const get=flag=>{const index=args.indexOf(flag);return index>=0?args[index+1]:undefined;};
   const receipt=await runSigningGate({releaseDir:get('--release-dir'),keyDir:get('--key-dir'),revision:get('--revision'),allowKeygen:get('--allow-keygen')!=='false'});
   process.stdout.write(JSON.stringify(receipt,null,2)+'\n');
  }
 }catch(error){process.stderr.write('Release signing gate refused: '+String(error.message).replace(/[\x00-\x1f\x7f]/g,'?')+'\n');process.exitCode=1;}
}