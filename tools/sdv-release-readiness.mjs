// SPDX-License-Identifier: Apache-2.0
// Local release preflight. This does not grant release or qualification approval.
import {createHash} from 'node:crypto';
import {readFileSync, realpathSync, statSync} from 'node:fs';
import {resolve, relative, isAbsolute, sep} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {startServer} from './serve.mjs';

const sha = value => createHash('sha1').update('blob '+value.length+'\0').update(value).digest('hex');
const id = value => typeof value === 'string' && value.length > 0;
const oid = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const json = (root, path) => JSON.parse(readFileSync(resolve(root,path),'utf8'));

// Reject traversal and symlinks escaping the checkout before reading evidence.
function readContained(root, path) {
  if (!id(path) || isAbsolute(path) || path.includes('\\') || path.split('/').includes('..')) throw Error('INVALID_PATH');
  const base=realpathSync(root), target=realpathSync(resolve(base,path)), rel=relative(base,target);
  if (!rel || rel==='..' || rel.startsWith('..'+sep) || isAbsolute(rel) || !statSync(target).isFile()) throw Error('OUTSIDE_ROOT');
  return readFileSync(target);
}

export function assessTrace(root, register, trace) {
  const failures=[], warnings=[];
  if (!Array.isArray(register?.requirements) || !Array.isArray(trace?.records))
    return {failures:['INVALID_REGISTER_OR_TRACE'],warnings};
  const reqs=new Map(), records=new Set(), verification=new Set();
  for (const r of register.requirements) {
    if (!r || !id(r.id) || !id(r.verification_id)) {failures.push('INVALID_REQUIREMENT');continue;}
    if (reqs.has(r.id)) failures.push('DUPLICATE_REQUIREMENT:'+r.id);
    if (verification.has(r.verification_id)) failures.push('DUPLICATE_VERIFICATION:'+r.verification_id);
    reqs.set(r.id,r); verification.add(r.verification_id);
  }
  for (const row of trace.records) {
    if (!row || !id(row.requirement_id)) {failures.push('INVALID_TRACE');continue;}
    const key=row.requirement_id, req=reqs.get(key);
    if (records.has(key)) failures.push('DUPLICATE_TRACE:'+key);
    records.add(key);
    if (!req) {failures.push('ORPHAN_TRACE:'+key);continue;}
    for (const field of ['verification_id','method','evidence'])
      if (row[field]!==req[field]) failures.push('TRACE_MISMATCH:'+key+':'+field);
    if (row.source_trace) {
      // Historical source pins describe their recorded basis. Current-tree drift
      // is disclosed for review and never upgrades the historical evidence.
      const st=row.source_trace;
      if (!oid(st.basis)) warnings.push('SOURCE_BASIS_UNRESOLVED:'+key);
      for (const ref of [st.design,...(Array.isArray(st.source)?st.source:[]),
        ...(Array.isArray(st.tests)?st.tests:[]),st.workflow].filter(Boolean)) {
        if (!oid(ref.blob) || !id(ref.path)) {warnings.push('SOURCE_PIN_INCOMPLETE:'+key);continue;}
        try {
          if (sha(readContained(root,ref.path))!==ref.blob) warnings.push('SOURCE_PIN_DRIFT:'+key+':'+ref.path);
        } catch {warnings.push('SOURCE_PIN_UNAVAILABLE:'+key+':'+ref.path);}
      }
    }
  }
  for (const key of reqs.keys()) if (!records.has(key)) failures.push('MISSING_TRACE:'+key);
  return {failures,warnings};
}

export function assessCheckout(root) {
  const git=(...args)=>spawnSync('git',args,{cwd:root,encoding:'utf8',timeout:10000,windowsHide:true});
  const head=git('rev-parse','HEAD'), status=git('status','--porcelain','--untracked-files=normal');
  const revision=head.status===0 && oid(head.stdout.trim()) ? head.stdout.trim() : null;
  const failures=[];
  if (!revision) failures.push('GIT_REVISION_UNAVAILABLE');
  if (status.status!==0) failures.push('GIT_STATUS_UNAVAILABLE');
  else if (status.stdout.trim()) failures.push('CHECKOUT_DIRTY');
  let trace={failures:[],warnings:[]};
  try {trace=assessTrace(root,json(root,'requirements/register.json'),json(root,'requirements/trace.json'));}
  catch {failures.push('REGISTER_UNREADABLE');}
  failures.push(...trace.failures);
  return {schema:'zarc.studio.sdv-release-preflight/1',revision,failures,warnings:trace.warnings,
    status:failures.length?'BLOCKED':'PREFLIGHT_CONSISTENT',acceptance:'NOT_RUN',
    limitations:['Local consistency only','No independent approval or hardware qualification']};
}

export async function checkStartup(root) {
  // Exercise the trusted loopback server and actual installed engine on an
  // ephemeral port. No external connection or browser rendering is implied.
  const engine=readContained(root,'node_modules/babylonjs/babylon.js');
  if (!engine.length) throw Error('ENGINE_EMPTY');
  const {server}=startServer({root:resolve(root),port:0,bind:'127.0.0.1',compression:'off',quiet:true});
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  try {
    const base='http://127.0.0.1:'+server.address().port;
    const results=[];
    for (const path of ['/','/node_modules/babylonjs/babylon.js']) {
      const response=await fetch(base+path,{signal:AbortSignal.timeout(10000)});
      const body=await response.arrayBuffer();
      if (!response.ok || !body.byteLength) throw Error('STARTUP_RESOURCE_FAILED:'+path);
      results.push({path,bytes:body.byteLength,status:response.status});
    }
    return {status:'HTTP_SMOKE_PASSED',resources:results,browser:'NOT_RUN'};
  } finally {await new Promise(ok=>server.close(ok));}
}

if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const args=process.argv.slice(2);
  if (args.some(a=>a!=='--startup')) {console.error('Usage: node tools/sdv-release-readiness.mjs [--startup]');process.exitCode=2;}
  else {
    const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
    const report=assessCheckout(root);
    if (args.includes('--startup')) {
      try {report.startup=await checkStartup(root);}
      catch(error) {report.failures.push('STARTUP_FAILED:'+error.message);report.status='BLOCKED';}
    } else report.startup={status:'NOT_RUN'};
    console.log(JSON.stringify(report,null,2));
    if(report.failures.length) process.exitCode=1;
  }
}
