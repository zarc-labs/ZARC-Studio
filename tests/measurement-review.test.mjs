/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {MeasurementSession,signalKey,exportMeasurementJSON,exportMeasurementCSV} from '../lab/measurement.mjs';
import {editCalibration} from '../lab/measurement-analysis.mjs';
import {prepareReview,reviewSigningBytes,verifyReview,calibrationDigest} from '../tools/measurement-review.mjs';

test('offline signed calibration review binds exact dataset, scoped key, time and decision without target authority',()=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),pem=publicKey.export({format:'pem',type:'spki'});
 const d={schema:'zarc-studio.offline-calibration/1',datasetId:'test',revision:1,parameters:[{id:'p',unit:'V',min:0,max:10,axes:[],values:[5]}]};
 const reviewedAt='2026-01-02T00:00:00.000Z',asOf='2026-01-03T00:00:00.000Z';
 const policy={schema:'zarc-studio.offline-review-trust/1',keys:[{reviewerId:'owner',publicKey:pem,datasetIds:['test'],notBefore:'2026-01-01T00:00:00.000Z',notAfter:'2026-02-01T00:00:00.000Z',revoked:false}]};
 const make=decision=>{const payload=prepareReview(d,{reviewerId:'owner',decision,reviewedAt,publicKey:pem});return {payload,signature:sign(null,reviewSigningBytes(payload),privateKey).toString('base64')};};
 const r=make('APPROVE'),result=verifyReview(d,r,policy,asOf);
 assert.equal(result.offlineReviewApproved,true);assert.equal(result.liveTargetAuthorized,false);assert.equal(result.datasetSha256,calibrationDigest(d));
 assert.equal(verifyReview(d,make('REJECT'),policy,asOf).offlineReviewApproved,false);
 assert.throws(()=>verifyReview(editCalibration(d,'p',0,6),r,policy,asOf),/exact dataset/);
 assert.throws(()=>verifyReview(d,{...r,payload:{...r.payload,decision:'REJECT'}},policy,asOf),/signature/);
 assert.throws(()=>verifyReview(d,r,{...policy,keys:[{...policy.keys[0],revoked:true}]},asOf),/revoked/);
 assert.throws(()=>verifyReview(d,r,{...policy,keys:[{...policy.keys[0],datasetIds:['other']}]},asOf),/out-of-scope/);
 assert.throws(()=>verifyReview(d,r,policy,'2026-03-01T00:00:00.000Z'),/interval/);
 assert.throws(()=>verifyReview(d,r,policy,'2026-01-01T00:00:00.000Z'),/interval/);
 assert.throws(()=>verifyReview(d,{...r,signature:'A'.repeat(88)},policy,asOf),/signature/);
});
test('independent Python CSV reader compares actual JS export and refuses altered display or JSON reference',()=>{
 const root=mkdtempSync(join(tmpdir(),'zarc-csv-reader-'));
 try{
  const identity={version:1,workspaceId:'workspace',projectId:'project',sessionGeneration:1,sessionId:'run-1',providerId:'synthetic-fixture',mode:'synthetic'};
  const provenance={providerVersion:'1.0.0',sourceRevision:null,artifactSha256:null,origin:'Synthetic reader fixture'};
  const d={namespace:'zarc',schemaVersion:1,localId:'a',sourceId:'ecu',clockDomain:'simulation',type:'string',unit:'1',min:null,max:null,staleAfterMs:null};
  const numeric={...d,localId:'b',type:'number'};
  const s=new MeasurementSession({identity,provenance,catalog:[d,numeric],capacity:2});
  const append=(i,definition,value)=>s.append({version:1,identity,sequence:i,timestamp:{clockDomain:'simulation',timeMs:i*10},type:'signal',payload:{schema:'zarc-studio.measurement/1',signalKey:signalKey(definition),quality:'valid',value}});
  append(0,d,'evicted');append(1,d,'=SUM(1,2)');append(2,numeric,-1.25e-8);
  const r=s.export(),json=join(root,'reference.json'),csv=join(root,'record.csv'),content=exportMeasurementCSV(r);
  writeFileSync(json,exportMeasurementJSON(r));writeFileSync(csv,content);
  const run=()=>spawnSync(process.platform==='win32'?'python':'python3',['tools/measurement-csv-verify.py',csv,json],{encoding:'utf8'});
  const valid=run();assert.equal(valid.status,0,valid.stderr);assert.equal(JSON.parse(valid.stdout).events,2);
  writeFileSync(csv,content.replace("'=SUM(1,2)","=SUM(1,2)"));assert.equal(run().status,1);
  writeFileSync(csv,content);writeFileSync(json,JSON.stringify({...r,dropped:0}));assert.equal(run().status,1);
 }finally{rmSync(root,{recursive:true,force:true});}
});
