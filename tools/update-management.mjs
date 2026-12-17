/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Verified virtual/local application update lifecycle (PKG-013/014/015/025).
//
// Manages a directory-based virtual install root:
//   <root>/state.json            current revision + retained revision records
//   <root>/revisions/<rev>/      applied payloads, one directory per revision
//   <root>/revisions/.staging-*  transient staging directories; their presence
//                                between operations is refused as inconsistency
//
// Update candidates are digest-pinned signed manifests produced by
// tools/release-candidate-signing.mjs (schema zarc-studio.artifact-manifest/1). Every
// operation verifies the Ed25519 signature against an explicitly supplied
// public key whose fingerprint the caller pins, then verifies artifact digests
// BEFORE anything is applied. Application stages into a sibling directory,
// re-verifies the staged tree digest, then swaps it into place with a
// same-filesystem directory rename (atomic where the platform allows) and
// rewrites state.json through a temporary file plus rename. Rollback restores
// a retained previous revision only after re-verifying its identity, and
// refuses missing or inconsistent retained state. Uninstallation removes the
// managed layout and validates that no residue remains.
//
// This is a local/virtual install-root lifecycle. It is not a platform
// auto-updater, makes no production installation claim, and product
// acceptance remains NOT RUN.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {copyFileSync,lstatSync,mkdirSync,readdirSync,renameSync,rmSync,statSync,writeFileSync,readFileSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {buildArtifactManifest,manifestSigningBytes,publicKeyInfo} from './release-candidate-signing.mjs';

const check=(ok,message)=>{if(!ok)throw Error(message);};
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const revision=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
const fields=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const STATE_SCHEMA='zarc-studio.virtual-install-state/1';
const CANDIDATE_SCHEMA='zarc-studio.artifact-manifest/1';
const MANAGED=new Set(['state.json','revisions']);

function sha(bytes){return createHash('sha256').update(bytes).digest('hex');}

// Deterministic tree identity: sorted "path sha256 bytes" lines, hashed.
export function directoryIdentity(directory){
 const lines=[];
 let bytes=0;
 const walk=rel=>{
  for(const name of readdirSync(join(directory,rel)).sort()){
   const entry=(rel?rel+'/':'')+name;
   const path=join(directory,entry);
   const s=lstatSync(path);
   if(s.isDirectory())walk(entry);
   else if(s.isFile()){const content=readFileSync(path);bytes+=s.size;lines.push(`${entry} ${sha(content)} ${s.size}\n`);}
   else throw Error('Unsupported install payload entry: '+entry);
  }
 };
 walk('');
 return {sha256:sha(Buffer.from(lines.join(''),'utf8')),bytes};
}

export function directoryDigest(directory){return directoryIdentity(directory).sha256;}

function loadState(root){
 let state;
 try{state=JSON.parse(readFileSync(join(root,'state.json'),'utf8'));}
 catch(error){
  if(error&&error.code==='ENOENT')return {schema:STATE_SCHEMA,current:null,revisions:{}};
  throw Error('Install state unreadable or corrupt: '+error.message);
 }
 check(fields(state,['schema','current','revisions'])&&state.schema===STATE_SCHEMA
  &&(state.current===null||revision(state.current))
  &&state.revisions!==null&&typeof state.revisions==='object'&&!Array.isArray(state.revisions),'Invalid install state');
 for(const [rev,record] of Object.entries(state.revisions)){
  check(revision(rev)&&fields(record,['payloadSha256','signedAt'])&&digest(record.payloadSha256)&&typeof record.signedAt==='string','Invalid retained revision record: '+rev);
 }
 if(state.current!==null)check(Object.hasOwn(state.revisions,state.current),'State names a current revision with no retained record');
 return state;
}

function writeStateAtomic(root,state){
 const target=join(root,'state.json');
 const temporary=target+'.tmp';
 writeFileSync(temporary,JSON.stringify(state,null,2)+'\n',{encoding:'utf8',mode:0o600});
 renameSync(temporary,target);
}

function refuseStaging(root){
 const leftovers=readdirSync(root).filter(name=>name.startsWith('.staging-'));
 check(!leftovers.length,'Refusing inconsistent install root; staging residue present: '+leftovers.join(', '));
}

function verifyCandidate(record,publicKeyPem,pinnedKeySha256){
 check(record!==null&&typeof record==='object'&&fields(record,['payload','signature'])
  &&record.payload&&record.payload.schema===CANDIDATE_SCHEMA,
  'Update candidate is not a signed digest-pinned manifest; unpinned sources are refused');
 const payload=record.payload;
 let canonical;
 try{canonical=manifestSigningBytes(payload);}
 catch{throw Error('Update candidate manifest is malformed or unpinned; refused');}
 check(payload.product==='ZARC Studio','Unknown update source product');
 check(payload.channel==='candidate','Unknown update channel; only admitted candidate manifests are accepted');
 check(revision(payload.revision),'Candidate revision must be a full source revision');
 const {key,keySha256}=publicKeyInfo(publicKeyPem);
 check(typeof pinnedKeySha256==='string'&&digest(pinnedKeySha256)&&keySha256===pinnedKeySha256,
  'Candidate signing key is not the pinned trusted key');
 check(typeof record.signature==='string'&&record.signature.length===88,'Invalid candidate signature encoding');
 const signature=Buffer.from(record.signature,'base64');
 check(signature.length===64&&signature.toString('base64')===record.signature,'Invalid candidate signature bytes');
 check(verify(null,canonical,key,signature),'Candidate manifest signature invalid; refusing unpinned or unknown source');
 return {payload,canonical};
}

// PKG-013: compare the installed revision against an admitted candidate.
// An absent install root simply has nothing installed (INSTALL_REQUIRED).
export function checkUpdate({installRoot,record,publicKeyPem,pinnedKeySha256}){
 const root=resolve(installRoot);
 const {payload}=verifyCandidate(record,publicKeyPem,pinnedKeySha256);
 const state=loadState(root);
 const installed=state.current;
 return {schema:'zarc-studio.update-check-result/1',
  status:installed===null?'INSTALL_REQUIRED':installed===payload.revision?'UP_TO_DATE':'UPDATE_AVAILABLE',
  installedRevision:installed,candidateRevision:payload.revision,
  candidateKeySha256:payload.keySha256,pinnedKeySha256,
  platformSigning:'NOT_SIGNED',acceptance:'NOT RUN'};
}

// PKG-014: verify signature + digest BEFORE applying, then swap atomically.
export function applyUpdate({installRoot,payloadDirectory,record,publicKeyPem,pinnedKeySha256}){
 const root=resolve(installRoot);
 mkdirSync(root,{recursive:true});
 refuseStaging(root);
 const {payload}=verifyCandidate(record,publicKeyPem,pinnedKeySha256);
 // The manifest must pin exactly one payload artifact named for the revision.
 check(payload.artifacts.length===1&&payload.artifacts[0].name.startsWith(payload.revision.slice(0,12)),
  'Candidate manifest must pin exactly one payload artifact named for the candidate revision');
 const pinned=payload.artifacts[0];
 const source=resolve(payloadDirectory);
 check(statSync(source).isDirectory(),'Payload directory does not exist');
 const actual=directoryDigest(source);
 check(actual===pinned.sha256,'Payload digest mismatch; refusing to apply unverified bytes');
 const state=loadState(root);
 const revisions=join(root,'revisions');
 const target=join(revisions,payload.revision);
 mkdirSync(revisions,{recursive:true});
 if(statSync(target,{throwIfNoEntry:false})?.isDirectory()){
  // Already applied: re-verify retained identity in both the source payload
  // and the installed tree instead of blindly reusing either.
  const retained=state.revisions[payload.revision];
  check(retained&&retained.payloadSha256===actual&&directoryDigest(target)===actual,
   'Retained revision directory differs from its record');
  return {schema:'zarc-studio.update-result/1',status:'ALREADY_APPLIED',revision:payload.revision,
   previousRevision:state.current,payloadSha256:actual,atomic:'directory-rename-same-filesystem',
   platformSigning:'NOT_SIGNED',acceptance:'NOT RUN'};
 }
 const staging=join(revisions,'.staging-'+payload.revision);
 copyTree(source,staging);
 check(directoryDigest(staging)===actual,'Staged tree digest differs from the verified payload');
 renameSync(staging,target);
 const previous=state.current;
 writeStateAtomic(root,{schema:STATE_SCHEMA,current:payload.revision,
  revisions:{...state.revisions,[payload.revision]:{payloadSha256:actual,signedAt:payload.issuedAt}}});
 return {schema:'zarc-studio.update-result/1',status:'APPLIED',revision:payload.revision,previousRevision:previous,
  payloadSha256:actual,atomic:'directory-rename-same-filesystem',
  signatureVerified:true,platformSigning:'NOT_SIGNED',acceptance:'NOT RUN'};
}

function copyTree(source,destination){
 mkdirSync(destination,{recursive:true});
 for(const name of readdirSync(source).sort()){
  const from=join(source,name),to=join(destination,name);
  if(lstatSync(from).isDirectory())copyTree(from,to);
  else copyFileSync(from,to);
 }
}

// PKG-015: roll back to a retained previous revision with identity
// re-verification and cleanup validation.
export function rollbackUpdate({installRoot,targetRevision}){
 const root=resolve(installRoot);
 check(revision(targetRevision),'Rollback target must be a full source revision');
 refuseStaging(root);
 const state=loadState(root);
 check(state.current!==null,'Nothing is installed; rollback refused');
 check(targetRevision!==state.current,'Rollback target is the current revision; nothing to roll back');
 const retained=state.revisions[targetRevision];
 check(retained,'No retained record for the rollback target; refusing to roll back to missing state');
 const directory=join(root,'revisions',targetRevision);
 check(statSync(directory,{throwIfNoEntry:false})?.isDirectory(),'Retained revision directory is missing; refused');
 const actual=directoryDigest(directory);
 check(actual===retained.payloadSha256,'Retained revision identity no longer matches its record; refusing rollback');
 writeStateAtomic(root,{schema:STATE_SCHEMA,current:targetRevision,revisions:state.revisions});
 // Cleanup validation: state re-reads consistent, no staging residue, target intact.
 const reloaded=loadState(root);
 check(reloaded.current===targetRevision&&reloaded.revisions[targetRevision].payloadSha256===actual,'Post-rollback state verification failed');
 refuseStaging(root);
 return {schema:'zarc-studio.rollback-result/1',status:'ROLLED_BACK',revision:targetRevision,
  previousRevision:state.current,payloadSha256:actual,identityReverified:true,cleanupValidated:true,
  platformSigning:'NOT_SIGNED',acceptance:'NOT RUN'};
}

// PKG-025: uninstallation of the managed layout with residue validation.
export function uninstall({installRoot}){
 const root=resolve(installRoot);
 check(statSync(root,{throwIfNoEntry:false})?.isDirectory(),'Install root does not exist; nothing to uninstall');
 const entries=readdirSync(root);
 const unknown=entries.filter(name=>!MANAGED.has(name));
 check(!unknown.length,'Refusing to uninstall a root with unmanaged content: '+unknown.join(', '));
 const hadState=entries.includes('state.json');
 if(entries.includes('revisions'))rmSync(join(root,'revisions'),{recursive:true,force:true});
 if(hadState)rmSync(join(root,'state.json'),{force:true});
 const residue=readdirSync(root);
 check(!residue.length,'Uninstallation left residue: '+residue.join(', '));
 return {schema:'zarc-studio.uninstall-result/1',status:hadState?'UNINSTALLED':'EMPTY_ROOT_REMOVED',
  residue:[],residueValidated:true,platformSigning:'NOT_SIGNED',acceptance:'NOT RUN'};
}

// Tooling/test helper: build a digest-pinned signed candidate manifest for a
// payload directory. The pinned artifact is the payload tree identity, named
// for the candidate revision. The signing key is supplied explicitly and is
// never read from the repository.
export async function prepareCandidate({payloadDirectory,revision:rev,keyPem,issuedAt}){
 const identity=directoryIdentity(resolve(payloadDirectory));
 return buildArtifactManifest({revision:rev,keyPem,issuedAt,
  files:[{name:rev.slice(0,12)+'-payload-tree',sha256:identity.sha256,bytes:identity.bytes}]});
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{
  const [command,...rest]=process.argv.slice(2);
  const values=parseArgs({args:rest,allowPositional:false,options:{
   root:{type:'string'},payload:{type:'string'},record:{type:'string'},key:{type:'string'},
   pin:{type:'string'},target:{type:'string'}}}).values;
  const readJson=async path=>JSON.parse(await readFile(resolve(path),'utf8'));
  const publicKeyPem=values.key?await readFile(resolve(values.key),'utf8'):undefined;
  const run=command==='check'?checkUpdate({installRoot:values.root,record:await readJson(values.record),publicKeyPem,pinnedKeySha256:values.pin})
   :command==='apply'?applyUpdate({installRoot:values.root,payloadDirectory:values.payload,record:await readJson(values.record),publicKeyPem,pinnedKeySha256:values.pin})
   :command==='rollback'?rollbackUpdate({installRoot:values.root,targetRevision:values.target})
   :command==='uninstall'?uninstall({installRoot:values.root})
   :(()=>{throw Error('Usage: check|apply --root DIR --record FILE --key PUBLIC.pem --pin SHA256 [--payload DIR] | rollback --root DIR --target REV | uninstall --root DIR');})();
  process.stdout.write(JSON.stringify(run,null,2)+'\n');
 }catch(error){process.stderr.write('Update operation refused: '+String(error.message).replace(/[\x00-\x1f\x7f]/g,'?')+'\n');process.exitCode=1;}
}