// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {assessIndustrialEvidence,assessGate,selfTest,verifyArtifactBytes} from '../tools/qa-release-gate.mjs';

test('QA manifest gate synthetic regression cases',()=>{
 const result=selfTest();
 assert.equal(result.passed,19);
 assert.equal(result.failed,0);
});
test('QA gate cannot assert acceptance even for malformed input',()=>{
 const result=assessGate(null,null);
 assert.equal(result.status,'BLOCKED');
 assert.equal(result.acceptance,'NOT_RUN');
});
test('artifact byte matching refuses absent, changed, unsafe or linked files',()=>{
 const root=mkdtempSync(join(tmpdir(),'zarc-qa-'));
 try {
  const policy={studioSha:'a'.repeat(40),upstreamSha:'b'.repeat(40),checks:[{id:'native',provider:'native-service',toolchain:'fixture',artifacts:['run.json']}]};
  const data='fixture only',sha256=createHash('sha256').update(data).digest('hex');
  const report={studioSha:policy.studioSha,upstreamSha:policy.upstreamSha,checks:[{...policy.checks[0],studioSha:policy.studioSha,upstreamSha:policy.upstreamSha,status:'passed',runId:'synthetic',artifacts:[{name:'run.json',sha256}]}]};
  const run=()=>verifyArtifactBytes(policy,report,root);
  assert.equal(run().status,'BLOCKED');
  mkdirSync(join(root,'native'));const file=join(root,'native','run.json');
  writeFileSync(file,data);
  assert.equal(run().status,'ARTIFACT_BYTES_MATCH');
  assert.equal(run().acceptance,'NOT_RUN');
  writeFileSync(file,'changed');
  assert.ok(run().failures.includes('ARTIFACT_DIGEST_MISMATCH:native:run.json'));
  rmSync(file);assert.equal(run().status,'BLOCKED');
  if(process.platform!=='win32'){
   writeFileSync(join(root,'outside.json'),data);
   symlinkSync(join(root,'outside.json'),file);
   assert.equal(run().status,'BLOCKED');
  }
  policy.checks[0].artifacts=['../outside.json'];
  report.checks[0].artifacts[0].name='../outside.json';
  assert.equal(run().status,'BLOCKED');
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('industrial evidence requires complete allocations, signed install, hardware and measured budgets',()=>{
 const pins={studioSha:'a'.repeat(40),upstreamSha:'b'.repeat(40)};
 const checks=['bridge','delivery','bench','handset','gpu','register','applicability'].map(kind=>({
  kind,id:kind,provider:'fixture',toolchain:'fixture',artifacts:['data.json'],
  unit:'m',maxError:0.1,p95FrameMs:30,peakMiB:256,offlineRequired:true
 }));
 const policy={...pins,checks};
 const report={...pins,checks:checks.map(c=>({...c,...pins,status:'passed',runId:'synthetic',
  artifacts:[{name:'data.json',sha256:'c'.repeat(64)}],skipped:0,executed:1,
  signatureVerified:true,cleanInstall:true,networkDisabled:true,roundTrip:true,benchId:'synthetic',
  device:'synthetic',softwareRasterizer:false,fallbackTested:true}))};
 const register={requirements:[{id:'S',verification_id:'V',status:'ACCEPTED',evidence:'INTERNAL TEST'}]};
 const trace={status:'ACCEPTED',upstream_allocation:'ASSESSED',records:[{requirement_id:'S',verification_id:'V',evidence:'INTERNAL TEST'}]};
 const ledger={basis:{upstream_commit:pins.upstreamSha},records:[{id:'R',reviewer:'fixture',rationale:'fixture',disposition:'PARTIAL'}]};
 const run=()=>assessIndustrialEvidence(policy,report,register,trace,ledger);
 assert.equal(run().status,'MANIFEST_CONSISTENT');
 assert.equal(run().acceptance,'NOT_RUN');
 for(const [index,key,value] of [[0,'skipped',1],[1,'signatureVerified',false],[1,'networkDisabled',false],
     [2,'maxError',0.11],[3,'p95FrameMs',31],[4,'peakMiB',257],[4,'softwareRasterizer',true]]){
  const row=report.checks[index],before=row[key];
  row[key]=value;
  assert.equal(run().status,'BLOCKED');
  row[key]=before;
 }
 ledger.records[0].disposition='PENDING';
 trace.status='DRAFT';
 assert.deepEqual(run().failures,['TRACE_NOT_ACCEPTED','UNREVIEWED_ALLOCATION:R']);
});
