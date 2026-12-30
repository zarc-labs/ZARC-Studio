// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {createEvidencePackage,verifyEvidencePackage,projectMissionEvidence,sha256} from '../tools/evidence-package-core.mjs';
import {runEvidenceCommand} from '../tools/evidence-package.mjs';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generateSigningKeyPair} from '../tools/evidence-package-sign.mjs';
import {signEnvelope,verifyEnvelopeSignature} from '../tools/sdv-evidence-signature.mjs';

const rev='a'.repeat(40),bytes=Buffer.from('native output');
function fixture(){return {session:'run-1',studioRevision:rev,upstreamRevision:rev,
  sources:[{id:'native',origin:'NATIVE',revision:rev,artifactSha256:sha256(bytes)},
    {id:'model',origin:'SIMULATED',revision:rev,artifactSha256:null}],
  events:[{sequence:1,timeMs:0,source:'native',kind:'LIFECYCLE',cause:null},
    {sequence:2,timeMs:10,source:'model',kind:'FAULT',cause:1}],
  checks:[{id:'native-check',status:'SKIPPED',source:'native'},
    {id:'model-check',status:'FAIL',source:'model'}],
  artifacts:[{id:'output.bin',sha256:sha256(bytes),bytes:bytes.length}]};}
test('portable package binds payload, summary and optional independent pins',()=>{
  const p=createEvidencePackage(fixture());
  const result=verifyEvidencePackage(JSON.parse(JSON.stringify(p)),{
    expectedSha256:p.packageSha256,artifacts:new Map([['output.bin',bytes]])});
  assert.equal(result.status,'CONSISTENT');assert.equal(result.verifiedArtifacts,1);
  assert.equal(result.summary.checks.SKIPPED,1);assert.equal(result.summary.checks.FAIL,1);
  assert.equal(result.authenticity,'NOT_ESTABLISHED');assert.equal(result.acceptance,'NOT_RUN');
  p.payload.events[0].timeMs=42;
  assert.equal(verifyEvidencePackage(p).status,'REFUSED');
});
test('recomputed self hashes do not bypass independent pin and artifact verification',()=>{
  const original=createEvidencePackage(fixture()), altered=fixture();
  altered.checks[0].status='PASS';
  const forged=createEvidencePackage(altered);
  assert.equal(verifyEvidencePackage(forged).status,'CONSISTENT');
  assert.equal(verifyEvidencePackage(forged,{expectedSha256:original.packageSha256}).reason,'TRUSTED_PIN_MISMATCH');
  assert.match(verifyEvidencePackage(original,{artifacts:new Map([['output.bin',Buffer.from('bad')]])}).reason,/ARTIFACT_MISMATCH/);
});
test('reject unbound native sources, unknown fields and invalid causal links',()=>{
  const a=fixture();a.sources[0].revision=null;
  assert.throws(()=>createEvidencePackage(a),/UNBOUND_NATIVE_SOURCE/);
  const b=fixture();b.events[0].cause=2;
  assert.throws(()=>createEvidencePackage(b),/INVALID_EVENT/);
  const c=fixture();c.sessionPath='C:\\private';
  assert.throws(()=>createEvidencePackage(c),/UNRECOGNIZED_FIELD/);
});
test('mission projection omits arbitrary command payloads and private paths',()=>{
  const p=projectMissionEvidence({events:[{timeMs:1,kind:'command',
    args:{password:'SECRET',path:'C:\\private'}}]}, {session:'mission-1',studioRevision:rev});
  assert.equal(p.payload.sources[0].origin,'SIMULATED');
  assert.doesNotMatch(JSON.stringify(p),/SECRET|private|password/);
});
test('CLI verifies retained artifact bytes and refuses malformed inputs',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'zarc-evidence-'));
  try{
    const p=createEvidencePackage(fixture()),path=join(dir,'package.json');
    await writeFile(path,JSON.stringify(p));await writeFile(join(dir,'output.bin'),bytes);
    const output=[],opts={out:s=>output.push(s),err:s=>output.push(s)};
    assert.equal(await runEvidenceCommand(['verify',path,'--pin',p.packageSha256,'--artifacts',dir],opts),0);
    assert.equal(JSON.parse(output.pop()).verifiedArtifacts,1);
    await writeFile(join(dir,'output.bin'),'tampered');
    assert.equal(await runEvidenceCommand(['verify',path,'--artifacts',dir],opts),2);
    assert.equal(await runEvidenceCommand(['verify',path,'--pin'],opts),2);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('existing Ed25519 verifier checks signed envelope and independently pinned key',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'zarc-signed-envelope-'));
  try{
    const file=join(dir,'envelope.json'),keys=generateSigningKeyPair();
    await writeFile(file,JSON.stringify(createEvidencePackage(fixture())));
    const signed=signEnvelope(file,keys.privateKeyPem,keys.publicKeyPem,'operator');
    assert.equal(verifyEnvelopeSignature(signed,dir,signed.keySha256).ok,true);
    assert.equal(verifyEnvelopeSignature(signed,dir,'0'.repeat(64)).code,'TRUSTED_KEY_MISMATCH');
    await writeFile(file,'{}');
    assert.equal(verifyEnvelopeSignature(signed,dir,signed.keySha256).ok,false);
  }finally{await rm(dir,{recursive:true,force:true});}
});
