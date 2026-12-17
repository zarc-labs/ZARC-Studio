/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Verifies an offline decision against explicitly supplied public keys.
// It does not create owner approvals, authenticate the trust policy or grant target access.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {TextDecoder} from 'node:util';
import {validateCalibration} from '../lab/measurement-analysis.mjs';
import {readBounded} from './measurement-archive.mjs';

const check=(ok,message)=>{if(!ok)throw Error(message);};
const fields=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(x);
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const sha=x=>createHash('sha256').update(x).digest('hex');
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const schema='zarc-studio.offline-calibration-review/1';
function keyInfo(pem){
 check(typeof pem==='string'&&pem.length<=4096&&pem.startsWith('-----BEGIN PUBLIC KEY-----\n')&&pem.trimEnd().endsWith('-----END PUBLIC KEY-----'),'Expected public key PEM');
 const key=createPublicKey(pem);check(key.asymmetricKeyType==='ed25519','Only Ed25519 public keys are admitted');
 return {key,fingerprint:sha(key.export({type:'spki',format:'der'}))};
}
export function calibrationDigest(dataset){
 const d=validateCalibration(dataset);
 // Explicit stable field order; arrays preserve admitted cell and parameter order.
 return sha(JSON.stringify({schema:d.schema,datasetId:d.datasetId,revision:d.revision,parameters:d.parameters.map(p=>({id:p.id,unit:p.unit,min:p.min,max:p.max,axes:p.axes.map(a=>({unit:a.unit,points:a.points})),values:p.values}))}));
}
export function reviewSigningBytes(payload){
 check(fields(payload,['schema','datasetId','revision','datasetSha256','reviewerId','decision','reviewedAt','keySha256'])&&payload.schema===schema&&id(payload.datasetId)&&Number.isSafeInteger(payload.revision)&&payload.revision>=1&&digest(payload.datasetSha256)&&id(payload.reviewerId)&&['APPROVE','REJECT'].includes(payload.decision)&&iso(payload.reviewedAt)&&digest(payload.keySha256),'Invalid review payload');
 const {datasetId,revision,datasetSha256,reviewerId,decision,reviewedAt,keySha256}=payload;
 return Buffer.from(JSON.stringify({schema,datasetId,revision,datasetSha256,reviewerId,decision,reviewedAt,keySha256}),'utf8');
}
export function prepareReview(dataset,{reviewerId,decision,reviewedAt,publicKey}){
 const d=validateCalibration(dataset);
 const payload={schema,datasetId:d.datasetId,revision:d.revision,datasetSha256:calibrationDigest(d),reviewerId,decision,reviewedAt,keySha256:keyInfo(publicKey).fingerprint};
 reviewSigningBytes(payload);return payload;
}
function admittedKeys(policy){
 check(fields(policy,['schema','keys'])&&policy.schema==='zarc-studio.offline-review-trust/1'&&Array.isArray(policy.keys)&&policy.keys.length>=1&&policy.keys.length<=32,'Invalid supplied trust policy');
 const keys=new Map();
 for(const entry of policy.keys){
  check(fields(entry,['reviewerId','publicKey','datasetIds','notBefore','notAfter','revoked'])&&id(entry.reviewerId)&&Array.isArray(entry.datasetIds)&&entry.datasetIds.length>=1&&entry.datasetIds.length<=256&&entry.datasetIds.every(id)&&new Set(entry.datasetIds).size===entry.datasetIds.length&&iso(entry.notBefore)&&iso(entry.notAfter)&&entry.notBefore<=entry.notAfter&&typeof entry.revoked==='boolean','Invalid trust policy entry');
  const info=keyInfo(entry.publicKey);check(!keys.has(info.fingerprint),'Duplicate trusted key');
  keys.set(info.fingerprint,{...entry,...info});
 }
 return keys;
}
export function verifyReview(dataset,review,policy,asOf){
 const d=validateCalibration(dataset);
 check(iso(asOf)&&fields(review,['payload','signature'])&&typeof review.signature==='string'&&review.signature.length===88,'Invalid review or verification time');
 const bytes=reviewSigningBytes(review.payload),p=review.payload;
 check(p.datasetId===d.datasetId&&p.revision===d.revision&&p.datasetSha256===calibrationDigest(d),'Review does not match exact dataset revision and content');
 const entry=admittedKeys(policy).get(p.keySha256);
 check(entry&&!entry.revoked&&entry.reviewerId===p.reviewerId&&entry.datasetIds.includes(d.datasetId),'Untrusted, revoked or out-of-scope reviewer');
 check(entry.notBefore<=p.reviewedAt&&p.reviewedAt<=asOf&&asOf<=entry.notAfter,'Review or verification time outside admitted key interval');
 const signature=Buffer.from(review.signature,'base64');
 check(signature.length===64&&signature.toString('base64')===review.signature&&verify(null,bytes,entry.key,signature),'Invalid review signature');
 return {schema:'zarc-studio.offline-calibration-review-result/1',signatureVerified:true,decision:p.decision,offlineReviewApproved:p.decision==='APPROVE',datasetId:d.datasetId,revision:d.revision,datasetSha256:p.datasetSha256,reviewerId:p.reviewerId,keySha256:p.keySha256,asOf,liveTargetAuthorized:false,interpretation:'Verified against caller-supplied policy; signer time and policy authority are not independently authenticated'};
}
const read=(path,limit)=>new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(readBounded(path,limit));
export function reviewCommand(args){
 const [command,datasetPath,...rest]=args;
 check(typeof datasetPath==='string','Expected offline dataset path');
 const dataset=JSON.parse(read(datasetPath,2_000_000));
 if(command==='prepare'&&rest.length===4){
  const [reviewerId,decision,reviewedAt,keyPath]=rest;
  return reviewSigningBytes(prepareReview(dataset,{reviewerId,decision,reviewedAt,publicKey:read(keyPath,4096)})).toString('utf8');
 }
 if(command==='verify'&&rest.length===3){
  const [reviewPath,policyPath,asOf]=rest;
  return JSON.stringify(verifyReview(dataset,JSON.parse(read(reviewPath,65536)),JSON.parse(read(policyPath,262144)),asOf),null,2)+'\n';
 }
 throw Error('Usage: prepare <dataset.json> <reviewer-id> <APPROVE|REJECT> <UTC ISO time> <public.pem> | verify <dataset.json> <review.json> <policy.json> <UTC ISO time>');
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{process.stdout.write(reviewCommand(process.argv.slice(2)));}
 catch(error){process.stderr.write('Review refused: '+String(error.message).replace(/[\x00-\x1f\x7f]/g,'?')+'\n');process.exitCode=1;}
}
