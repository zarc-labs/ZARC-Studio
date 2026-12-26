// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Agent 12 QA candidate. No workflow changes or product acceptance.
// Usage: node tools/qa-release-gate.mjs --self-test
// Usage: node tools/qa-release-gate.mjs policy.json report.json
// An independently reviewed policy defines the exact Studio/upstream SHAs,
// required check IDs, providers, toolchains and expected artifact names.
// Report check rows additionally carry status, exact SHAs, runId and
// artifacts [{name,sha256}]. Optional --artifacts ROOT checks local bytes in ROOT/<check id>/<artifact name>.
// This gate is not proof of CI authenticity, hardware validation or approval.
import {readFileSync,realpathSync,statSync,openSync,fstatSync,readSync,closeSync,constants} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
export function assessGate(policy, report) {
  const failures = [];
  const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const nonempty = x => typeof x === 'string' && x.length > 0 && x.trim() === x;
  const sha = x => typeof x === 'string' && /^[a-f0-9]{40}$/.test(x);
  const digest = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
  const fail = x => failures.push(x);
  const finish = () => ({status: failures.length ? 'BLOCKED' : 'MANIFEST_CONSISTENT', failures, acceptance: 'NOT_RUN', limitation: 'Manifest consistency only; authenticate provenance and verify retained bytes independently.'});
  if (!object(policy) || !object(report)) { fail('INVALID_INPUT'); return finish(); }
  for (const key of ['studioSha','upstreamSha']) {
    if (!sha(policy[key]) || report[key] !== policy[key]) fail('REVISION_MISMATCH:'+key);
  }
  if (!Array.isArray(policy.checks) || !policy.checks.length || !Array.isArray(report.checks)) {
    fail('INVALID_CHECK_LIST'); return finish();
  }
  const expected = new Map(), actual = new Map();
  for (const c of policy.checks) {
    if (!object(c) || !nonempty(c.id) || !nonempty(c.provider) || !nonempty(c.toolchain) ||
        !Array.isArray(c.artifacts) || !c.artifacts.length || !c.artifacts.every(nonempty) ||
        new Set(c.artifacts).size !== c.artifacts.length) { fail('INVALID_POLICY_CHECK'); continue; }
    if (expected.has(c.id)) fail('DUPLICATE_POLICY_CHECK:'+c.id);
    expected.set(c.id,c);
  }
  for (const c of report.checks) {
    if (!object(c) || !nonempty(c.id)) { fail('INVALID_REPORT_CHECK'); continue; }
    if (actual.has(c.id)) fail('DUPLICATE_REPORT_CHECK:'+c.id);
    actual.set(c.id,c);
    if (!expected.has(c.id)) fail('UNDECLARED_CHECK:'+c.id);
  }
  for (const [id,p] of expected) {
    const c = actual.get(id);
    if (!c) { fail('MISSING_CHECK:'+id); continue; }
    if (c.status !== 'passed') fail('CHECK_NOT_PASSED:'+id);
    for (const key of ['studioSha','upstreamSha']) if (c[key] !== policy[key]) fail('CHECK_REVISION_MISMATCH:'+id+':'+key);
    for (const key of ['provider','toolchain']) if (c[key] !== p[key]) fail('CHECK_PROFILE_MISMATCH:'+id+':'+key);
    if (!nonempty(c.runId)) fail('MISSING_RUN_ID:'+id);
    if (!Array.isArray(c.artifacts)) { fail('INVALID_ARTIFACT_LIST:'+id); continue; }
    const names = new Set();
    for (const a of c.artifacts) {
      if (!object(a) || !nonempty(a.name) || !digest(a.sha256)) { fail('INVALID_ARTIFACT:'+id); continue; }
      if (names.has(a.name)) fail('DUPLICATE_ARTIFACT:'+id+':'+a.name);
      names.add(a.name);
    }
    for (const name of p.artifacts) if (!names.has(name)) fail('MISSING_ARTIFACT:'+id+':'+name);
  }
  return finish();
}
// Read only explicitly named files under a caller-selected evidence root.
// The policy/report remain declarations; byte equality does not authenticate origin.
export function verifyArtifactBytes(policy, report, root) {
  const result=assessGate(policy,report);
  if(result.status==='BLOCKED') return result;
  const failures=[];
  const safeName=x=>typeof x==='string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(x);
  let base;
  try {base=realpathSync(root); if(!statSync(base).isDirectory()) throw Error('not directory');}
  catch {return {...result,status:'BLOCKED',failures:['INVALID_ARTIFACT_ROOT']};}
  for(const c of report.checks) {
    for(const a of c.artifacts) {
      if(!safeName(c.id)||!safeName(a.name)) {failures.push('INVALID_ARTIFACT_NAME:'+c.id+':'+a.name);continue;}
      const path=join(base,c.id,a.name);
      let fd;
      try {
        if(realpathSync(path)!==path) throw Error('unexpected path');
        fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
        const before=fstatSync(fd);
        if(!before.isFile()||before.size>64*1024*1024) throw Error('invalid artifact type or size');
        const hash=createHash('sha256'),buf=Buffer.alloc(64*1024);
        let total=0,n;
        while((n=readSync(fd,buf,0,buf.length,null))>0) {
          total+=n;if(total>64*1024*1024)throw Error('artifact exceeds bound');
          hash.update(buf.subarray(0,n));
        }
        const after=fstatSync(fd);
        if(total!==before.size||after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs) throw Error('artifact changed');
        if(hash.digest('hex')!==a.sha256) failures.push('ARTIFACT_DIGEST_MISMATCH:'+c.id+':'+a.name);
      } catch {failures.push('ARTIFACT_UNREADABLE:'+c.id+':'+a.name);}
      finally {if(fd!==undefined) closeSync(fd);}
    }
  }
  return {...result,status:failures.length?'BLOCKED':'ARTIFACT_BYTES_MATCH',failures,limitation:'Local artifact bytes match declared digests only; authenticate provenance and approve independently.'};
}

// Strict opt-in review of industrial evidence. The policy (including budgets)
// must be trusted independently. A passing manifest still cannot confer approval.
export function assessIndustrialEvidence(policy,report,register,trace,ledger){
 const result=assessGate(policy,report);
 if(result.status==='BLOCKED')return result;
 const failures=[],fail=message=>failures.push(message);
 const positive=x=>Number.isFinite(x)&&x>0;
 const named=x=>typeof x==='string'&&x.trim().length>0;
 const requirements=register?.requirements,records=trace?.records;
 if(!Array.isArray(requirements)||!requirements.length||!Array.isArray(records)||!named(trace.status)||trace.status==='DRAFT'||!named(trace.upstream_allocation)||trace.upstream_allocation==='NOT ASSESSED'){
  fail('TRACE_NOT_ACCEPTED');
 }else{
  const byId=new Map(records.map(row=>[row?.requirement_id,row]));
  if(records.length!==requirements.length||byId.size!==records.length)fail('TRACE_CARDINALITY');
  for(const item of requirements){
   const record=byId.get(item?.id);
   if(!named(item?.id)||!named(item?.verification_id)||record?.verification_id!==item.verification_id||
       item.status!=='ACCEPTED'||!named(record?.evidence)||record.evidence==='NOT RUN'||record.evidence!==item.evidence)fail('MISSING_ACCEPTANCE:'+item?.id);
  }
 }
 if(!Array.isArray(ledger?.records)||!ledger.records.length||ledger.basis?.upstream_commit!==policy.upstreamSha)fail('UNBOUND_ALLOCATION');
 else for(const row of ledger.records){
  if(!['APPLICABLE','PARTIAL','NOT_APPLICABLE'].includes(row?.disposition)||!named(row.reviewer)||!named(row.rationale))fail('UNREVIEWED_ALLOCATION:'+row?.id);
 }
 const kinds=['bridge','delivery','bench','handset','gpu','register','applicability'];
 for(const kind of kinds){
  const checks=policy.checks.filter(row=>row.kind===kind);
  if(!checks.length)fail('MISSING_PROFILE:'+kind);
  for(const check of checks){
   const row=report.checks.find(entry=>entry.id===check.id);
   if(row.skipped!==0||!Number.isSafeInteger(row.executed)||row.executed<1)fail('INCOMPLETE_EXECUTION:'+check.id);
   if(kind==='delivery'&&(row.signatureVerified!==true||row.cleanInstall!==true||
       (check.offlineRequired===true&&row.networkDisabled!==true)))fail('DELIVERY_UNPROVEN:'+check.id);
   if(kind==='bench'&&(!named(row.benchId)||!named(check.unit)||check.unit!==row.unit||
       !positive(check.maxError)||!Number.isFinite(row.maxError)||row.maxError<0||
       row.maxError>check.maxError||row.roundTrip!==true))fail('CORRELATION_OUT_OF_BOUNDS:'+check.id);
   if(kind==='handset'||kind==='gpu'){
    if(!named(row.device)||row.softwareRasterizer!==false||row.fallbackTested!==true||
       !positive(check.p95FrameMs)||!positive(row.p95FrameMs)||row.p95FrameMs>check.p95FrameMs||
       !positive(check.peakMiB)||!positive(row.peakMiB)||row.peakMiB>check.peakMiB)fail('DEVICE_OUT_OF_BOUNDS:'+check.id);
   }
  }
 }
 return {...result,failures,status:failures.length?'BLOCKED':'MANIFEST_CONSISTENT'};
}

export function selfTest() {
  const policy={studioSha:'a'.repeat(40),upstreamSha:'b'.repeat(40),checks:[{id:'native',provider:'native-service',toolchain:'gcc fixture',artifacts:['run.json']},{id:'browser',provider:'chromium',toolchain:'pinned fixture',artifacts:['report.json']}]};
  const baseline={studioSha:policy.studioSha,upstreamSha:policy.upstreamSha,checks:policy.checks.map(p=>({id:p.id,provider:p.provider,toolchain:p.toolchain,studioSha:policy.studioSha,upstreamSha:policy.upstreamSha,status:'passed',runId:'synthetic-'+p.id,artifacts:p.artifacts.map(name=>({name,sha256:'c'.repeat(64)}))}))};
  const clone=x=>JSON.parse(JSON.stringify(x));
  const tests=[
    ['positive manifest only',()=>{},'MANIFEST_CONSISTENT'],
    ['missing provider',(p,r)=>r.checks.pop(),'BLOCKED'],
    ['skip',(p,r)=>r.checks[0].status='skipped','BLOCKED'],
    ['failed',(p,r)=>r.checks[0].status='failed','BLOCKED'],
    ['unknown',(p,r)=>r.checks[0].status='unverified','BLOCKED'],
    ['wrong report revision',(p,r)=>r.studioSha='d'.repeat(40),'BLOCKED'],
    ['wrong check revision',(p,r)=>r.checks[0].upstreamSha='d'.repeat(40),'BLOCKED'],
    ['wrong provider',(p,r)=>r.checks[0].provider='reference','BLOCKED'],
    ['wrong toolchain',(p,r)=>r.checks[0].toolchain='other','BLOCKED'],
    ['no run identity',(p,r)=>delete r.checks[0].runId,'BLOCKED'],
    ['missing artifact',(p,r)=>r.checks[0].artifacts=[],'BLOCKED'],
    ['bad digest',(p,r)=>r.checks[0].artifacts[0].sha256='bad','BLOCKED'],
    ['duplicate artifact',(p,r)=>r.checks[0].artifacts.push(r.checks[0].artifacts[0]),'BLOCKED'],
    ['duplicate report check',(p,r)=>r.checks.push(r.checks[0]),'BLOCKED'],
    ['duplicate policy check',(p,r)=>p.checks.push(p.checks[0]),'BLOCKED'],
    ['empty policy',p=>p.checks=[],'BLOCKED'],
    ['unknown report check',(p,r)=>r.checks.push({...r.checks[0],id:'extra'}),'BLOCKED'],
    ['malformed policy',(p,r)=>p.checks[0].artifacts=null,'BLOCKED'],
    ['malformed report',(p,r)=>r.checks[0]=null,'BLOCKED']
  ];
  for (const [name,mutate,want] of tests) {
    const p=clone(policy),r=clone(baseline);
    mutate(p,r);
    const result=assessGate(p,r);
    if(result.status!==want || result.acceptance!=='NOT_RUN') throw new Error('Failed: '+name);
  }
  return {passed:tests.length,failed:0,scope:'synthetic manifest tests only'};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args=process.argv.slice(2);
    if(args.length===1 && args[0]==='--self-test') console.log(JSON.stringify(selfTest(),null,2));
    else if(args.length===4 && args[0]==='--industrial'){
      const [policy,report]=args.slice(2).map(path=>JSON.parse(readFileSync(path,'utf8')));
      const inputs=['register','trace','upstream-applicability'].map(name=>
        JSON.parse(readFileSync(new URL('../requirements/'+name+'.json',import.meta.url),'utf8')));
      const review=assessIndustrialEvidence(policy,report,...inputs);
      const result=review.status==='BLOCKED'?review:verifyArtifactBytes(policy,report,args[1]);
      console.log(JSON.stringify(result,null,2));
      if(result.status!=='ARTIFACT_BYTES_MATCH')process.exitCode=1;
    }
    else if(args.length===4 && args[0]==='--artifacts') {
      const result=verifyArtifactBytes(...args.slice(2).map(path=>JSON.parse(readFileSync(path,'utf8'))),args[1]);
      console.log(JSON.stringify(result,null,2));
      if(result.status!=='ARTIFACT_BYTES_MATCH') process.exitCode=1;
    } else if(args.length===2) {
      const result=assessGate(...args.map(path=>JSON.parse(readFileSync(path,'utf8'))));
      console.log(JSON.stringify(result,null,2));
      if(result.status!=='MANIFEST_CONSISTENT') process.exitCode=1;
    } else throw new Error('Usage: --self-test or [--artifacts ROOT | --industrial ROOT] policy.json report.json');
  } catch(error) {
    console.error(JSON.stringify({status:'BLOCKED',acceptance:'NOT_RUN',error:String(error)}));
    process.exitCode=1;
  }
}
