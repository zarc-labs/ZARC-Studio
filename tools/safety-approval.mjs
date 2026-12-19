/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * SAF-027 safety approval authorization: role-gated INTERNAL approval records
 * for safety analyses. The role matrix is a virtual permission model only (the
 * pattern of lab/calibration-parameters.mjs); signature verification follows
 * the offline Ed25519 review pattern of tools/measurement-review.mjs. Every
 * record is explicitly labelled INTERNAL: no external assessor is engaged, no
 * external approval is claimed. Not certification, not ISO 26262 conformance,
 * and physical qualification is out of scope. */
import {createHash,createPrivateKey,createPublicKey,sign,verify,generateKeyPairSync} from 'node:crypto';
import {sortedMemberNames} from '../core/canonical-order.mjs';
const check=(ok,message)=>{if(!ok)throw Error('Safety approval: '+message)};
const fields=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[A-Z][A-Z0-9-]{0,63}$/.test(x);
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const schema='zarc-studio.safety-approval/1';
export const LIMITATIONS='Internal role-gated approval record only. No external assessor is engaged; this is not external, independent or certification approval, not ISO 26262 conformance, and physical qualification is out of scope.';
// Virtual safety roles. 'safety_lead' alone may approve or reject.
export const ROLES=Object.freeze(['viewer','engineer','safety_lead']);
const ROLE_PERMISSIONS=Object.freeze({
 viewer:Object.freeze(['read']),
 engineer:Object.freeze(['read','propose','sign']),
 safety_lead:Object.freeze(['read','propose','sign','approve','reject'])
});
export function authorizeSafetyApproval(role,action){
 check(ROLES.includes(role),'Unknown virtual safety role');
 const permissions=ROLE_PERMISSIONS[role];
 const admitted=permissions.includes(action);
 return {role,action,admitted,reason:admitted?null:'Virtual role '+role+' does not permit '+action,note:'Virtual permission model; not authentication and no external authority'};
}
const sha=value=>createHash('sha256').update(value).digest('hex');
// Deterministic canonical digest: object members in Unicode code-point order
// (OAIF 2.0.0 specification/core.md:26), arrays keep order.
//
// The canonical form is emitted as TEXT rather than rebuilt as an object and then
// stringified. Rebuilding cannot carry the ordering: an ECMAScript object always
// enumerates integer-like own keys numerically and ahead of every other key,
// whatever insertion order `Object.fromEntries` used, so the rebuild silently
// re-orders members the comparator had already placed. This was recorded as an
// open limitation in docs/governance/oaif-200-canonical-order-2026-12-19.md and
// tests/oaif200-canonical-depth.test.mjs now pins it closed.
//
// Key and leaf escaping stays this tool's own JSON.stringify choice, so a
// document with no integer-like member name digests byte-identically to the
// previous implementation; only the previously non-conformant case moves.
export function approvalDigest(document){
 check(document!==null&&typeof document==='object'&&!Array.isArray(document)&&Object.getPrototypeOf(document)===Object.prototype,'Invalid analysis document');
 const present=value=>value!==undefined&&typeof value!=='function'&&typeof value!=='symbol';
 const canonical=value=>{
  if(!present(value))return undefined;
  if(Array.isArray(value))return '['+value.map(child=>{const rendered=canonical(child);return rendered===undefined?'null':rendered}).join(',')+']';
  if(fields(value,Object.keys(value)))return '{'+sortedMemberNames(value).filter(key=>present(value[key])).map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
  return JSON.stringify(value);
 };
 const text=canonical(document);
 check(typeof text==='string','Invalid analysis document');
 return sha(text);
}
function keyPair(kind,pem){
 check(typeof pem==='string'&&pem.length<=8192,'Expected PEM key');
 let key;
 try{key=kind==='private'?createPrivateKey(pem):createPublicKey(pem)}catch{throw Error('Safety approval: only parseable Ed25519 PEM keys are admitted')}
 check(key.asymmetricKeyType==='ed25519','Only Ed25519 keys are admitted');
 return key;
}
export function generateLocalKeyPair(){
 // Per-environment local keys only; never committed (owner decision 4).
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 return {publicKey:publicKey.export({type:'spki',format:'pem'}),privateKey:privateKey.export({type:'pkcs8',format:'pem'})};
}
export function approvalSigningBytes(payload){
 check(fields(payload,['schema','approvalId','analysisId','analysisRevision','analysisSha256','role','decision','decidedAt','signerKeySha256'])&&payload.schema===schema&&id(payload.approvalId)&&id(payload.analysisId)&&Number.isSafeInteger(payload.analysisRevision)&&payload.analysisRevision>=0&&digest(payload.analysisSha256)&&ROLES.includes(payload.role)&&['APPROVED','REJECTED'].includes(payload.decision)&&iso(payload.decidedAt)&&digest(payload.signerKeySha256),'Invalid approval payload');
 const {schema:s,approvalId,analysisId,analysisRevision,analysisSha256,role,decision,decidedAt,signerKeySha256}=payload;
 return Buffer.from(JSON.stringify({schema:s,approvalId,analysisId,analysisRevision,analysisSha256,role,decision,decidedAt,signerKeySha256}),'utf8');
}
export function signSafetyApproval({analysis,approvalId,role,decision,decidedAt,signerId,signingKeyPem}){
 check(authorizeSafetyApproval(role,decision==='APPROVED'?'approve':'reject').admitted,'Virtual role '+role+' does not permit '+decision);
 check(id(signerId),'Invalid signer identity');
 const analysisSha256=approvalDigest(analysis);
 check(id(analysis?.analysisId)&&Number.isSafeInteger(analysis?.revision)&&analysis.revision>=0,'Analysis document must declare analysisId and revision');
 const key=keyPair('private',signingKeyPem);
 // The fingerprint identifies the matching public key (spki DER), as the
 // verification side computes it from the supplied public key PEM.
 const signerKeySha256=sha(createPublicKey(key).export({type:'spki',format:'der'}));
 const payload={schema,approvalId,analysisId:analysis.analysisId,analysisRevision:analysis.revision,analysisSha256,role,decision,decidedAt,signerKeySha256};
 approvalSigningBytes(payload);
 const signature=sign(null,approvalSigningBytes(payload),key).toString('base64');
 check(Buffer.from(signature,'base64').toString('base64')===signature,'Signature encoding mismatch');
 return {payload,signature,signerId,classification:'INTERNAL',externalAssessment:false};
}
export function verifySafetyApproval(record,publicKeyPem,asOf){
 check(fields(record,['payload','signature','signerId','classification','externalAssessment'])&&record.classification==='INTERNAL'&&record.externalAssessment===false,'Approval record must be labelled INTERNAL with no external assessment');
 check(iso(asOf),'Invalid verification time');
 const p=record.payload;
 approvalSigningBytes(p);
 check(authorizeSafetyApproval(p.role,p.decision==='APPROVED'?'approve':'reject').admitted,'Signer role does not permit the recorded decision');
 check(record.signerId&&id(record.signerId),'Invalid signer identity');
 const key=keyPair('public',publicKeyPem);
 const fingerprint=sha(key.export({type:'spki',format:'der'}));
 check(fingerprint===p.signerKeySha256,'Supplied key does not match the signing key fingerprint');
 check(p.decidedAt<=asOf,'Decision time is after verification time');
 const signature=Buffer.from(record.signature,'base64');
 check(signature.length===64&&signature.toString('base64')===record.signature,'Malformed signature');
 check(verify(null,approvalSigningBytes(p),key,signature),'Invalid approval signature');
 return {schema:'zarc-studio.safety-approval-result/1',approvalId:p.approvalId,analysisId:p.analysisId,analysisRevision:p.analysisRevision,analysisSha256:p.analysisSha256,decision:p.decision,role:p.role,signerId:record.signerId,keySha256:fingerprint,asOf,classification:'INTERNAL',externalAssessment:false,externalApproval:false,liveTargetAuthorized:false,interpretation:'Internally recorded and signature-verified against a caller-supplied local key; signer identity and authority are not independently authenticated. No external assessor; not certification.',limitations:LIMITATIONS};
}