// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ROLES,authorizeSafetyApproval,approvalDigest,generateLocalKeyPair,approvalSigningBytes,signSafetyApproval,verifySafetyApproval,LIMITATIONS} from '../tools/safety-approval.mjs';

// SAF-027 tests for the internal role-gated approval admit and refuse paths.
const analysis={schema:'zarc-studio.safety-fmeda/1',analysisId:'APPR-DEMO',revision:2};
const decidedAt='2026-12-17T00:00:00.000Z';
const keys=generateLocalKeyPair();
const other=generateLocalKeyPair();

test('SAF-027 virtual role matrix gates approvals with stated reasons',()=>{
 assert.deepEqual(ROLES,['viewer','engineer','safety_lead']);
 const lead=authorizeSafetyApproval('safety_lead','approve');
 assert.equal(lead.admitted,true);assert.equal(lead.reason,null);
 assert.match(lead.note,/not authentication/);
 const engineer=authorizeSafetyApproval('engineer','approve');
 assert.equal(engineer.admitted,false);
 assert.equal(engineer.reason,'Virtual role engineer does not permit approve');
 const viewer=authorizeSafetyApproval('viewer','reject');
 assert.equal(viewer.admitted,false);
 assert.throws(()=>authorizeSafetyApproval('assessor','approve'),/Unknown virtual safety role/);
});
test('SAF-027 safety lead approval is signed, verified and labelled INTERNAL',()=>{
 const record=signSafetyApproval({analysis,approvalId:'APP-1',role:'safety_lead',decision:'APPROVED',decidedAt,signerId:'OWNER-LOCAL',signingKeyPem:keys.privateKey});
 assert.equal(record.classification,'INTERNAL');
 assert.equal(record.externalAssessment,false);
 assert.equal(record.payload.decision,'APPROVED');
 assert.equal(record.payload.analysisSha256,approvalDigest(analysis));
 // The digest is order-insensitive over object keys and deterministic.
 assert.equal(approvalDigest({...analysis,revision:2,analysisId:'APPR-DEMO',schema:analysis.schema}),record.payload.analysisSha256);
 const result=verifySafetyApproval(record,keys.publicKey,'2026-12-17T12:00:00.000Z');
 assert.equal(result.decision,'APPROVED');
 assert.equal(result.classification,'INTERNAL');
 assert.equal(result.externalAssessment,false);
 assert.equal(result.externalApproval,false);
 assert.equal(result.liveTargetAuthorized,false);
 assert.match(result.interpretation,/No external assessor/);
 assert.match(result.limitations,/not ISO 26262 conformance/);
 assert.match(LIMITATIONS,/physical qualification is out of scope/i);
 // Deterministic signing bytes.
 assert.deepEqual(approvalSigningBytes(record.payload),approvalSigningBytes({...record.payload}));
});
test('SAF-027 refusal paths: role gate, wrong key, tampered record, time order',()=>{
 assert.throws(()=>signSafetyApproval({analysis,approvalId:'APP-2',role:'engineer',decision:'APPROVED',decidedAt,signerId:'ENG',signingKeyPem:keys.privateKey}),/does not permit/);
 assert.throws(()=>signSafetyApproval({analysis,approvalId:'APP-3',role:'viewer',decision:'REJECTED',decidedAt,signerId:'V',signingKeyPem:keys.privateKey}),/does not permit/);
 const rejected=signSafetyApproval({analysis,approvalId:'APP-4',role:'safety_lead',decision:'REJECTED',decidedAt,signerId:'OWNER-LOCAL',signingKeyPem:keys.privateKey});
 assert.equal(verifySafetyApproval(rejected,keys.publicKey,decidedAt).decision,'REJECTED');
 const record=signSafetyApproval({analysis,approvalId:'APP-5',role:'safety_lead',decision:'APPROVED',decidedAt,signerId:'OWNER-LOCAL',signingKeyPem:keys.privateKey});
 assert.throws(()=>verifySafetyApproval(record,other.publicKey,decidedAt),/does not match the signing key/);
 assert.throws(()=>verifySafetyApproval({...record,signature:Buffer.alloc(64).toString('base64')},keys.publicKey,decidedAt),/Invalid approval signature/);
 assert.throws(()=>verifySafetyApproval({...record,classification:'EXTERNAL'},keys.publicKey,decidedAt),/INTERNAL/);
 assert.throws(()=>verifySafetyApproval({...record,externalAssessment:true},keys.publicKey,decidedAt),/INTERNAL/);
 assert.throws(()=>verifySafetyApproval(record,keys.publicKey,'2026-12-16T00:00:00.000Z'),/after verification time/);
 assert.throws(()=>signSafetyApproval({analysis:{...analysis,analysisId:'bad'},approvalId:'APP-6',role:'safety_lead',decision:'APPROVED',decidedAt,signerId:'X',signingKeyPem:keys.privateKey}),/declare analysisId/);
 assert.throws(()=>signSafetyApproval({analysis,approvalId:'app-lower',role:'safety_lead',decision:'APPROVED',decidedAt,signerId:'X',signingKeyPem:keys.privateKey}),/Invalid approval payload/);
 assert.throws(()=>signSafetyApproval({analysis,approvalId:'APP-7',role:'safety_lead',decision:'APPROVED',decidedAt,signerId:'X',signingKeyPem:'not a key'}),/Ed25519/);
 // Digest covers content: a different revision changes the digest.
 assert.notEqual(approvalDigest({...analysis,revision:3}),approvalDigest(analysis));
 assert.equal(createHash('sha256').update('x').digest('hex').length,64);
});