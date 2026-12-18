// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2026 ZARC Labs
/* Credential-isolation status gate. Pins what the platform guards actually
   enforce, that a platform where the owner-only mode check does not run says so
   machine-visibly instead of pretending, and that an enforcing platform fails
   closed when the mode bits cannot be read. Synthetic tokens and temporary
   paths only; no real credential value is ever produced or printed.
   Basis: docs/credential-file-mode-platform-limitation.md */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,chmod} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {
 credentialIsolationStatus,credentialModeAdmission,MODE_BIT_EXEMPT_PLATFORMS,
 readCredentialRegistry,readCredentialRegistryWithIsolation,createFileAuthenticator
} from '../services/collaboration-credentials.mjs';
import {openAssistantAudit,assistantAuditIsolationStatus} from '../services/assistant-broker.mjs';
import {collaborationIsolationReport} from '../cli/collaboration.mjs';

const SYNTHETIC='a'.repeat(64);
const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
const registry=()=>JSON.stringify({version:1,
 credentials:[{subject:'operator',tokenSha256:digest(SYNTHETIC),expiresAt:2_000_000_000_000}]});
const tempRoot=()=>mkdtemp(join(tmpdir(),'studio-isolation-'));

test('the enforcing platform reports that the owner-only mode control runs',()=>{
 for(const platform of ['linux','darwin','freebsd','openbsd','aix','sunos','android','cygwin','unknown-platform']){
  const status=credentialIsolationStatus(platform);
  assert.equal(status.enforced,true,platform+' must keep enforcing (was checked before this change)');
  assert.equal(status.mechanism,'posix-mode-bits',platform);
  assert.deepEqual(status.skippedChecks,[],platform);
  assert.ok(status.failClosedWhen.includes('mode-bits-unreadable'),platform);
  assert.ok(status.failClosedWhen.includes('mode-bits-not-owner-only'),platform);
 }
 // The exempt set is exactly the measured short-circuit: nothing else loses coverage.
 assert.deepEqual([...MODE_BIT_EXEMPT_PLATFORMS],['win32']);
});

test('the exempt platform states plainly that credential isolation is NOT enforced',()=>{
 const status=credentialIsolationStatus('win32');
 assert.equal(status.enforced,false);
 assert.equal(status.mechanism,'none');
 assert.deepEqual([...status.skippedChecks],['owner-only-mode-bits']);
 assert.equal(status.aclEnforcementImplemented,false,'no ACL control is implemented; must not be claimed');
 assert.ok(status.enforcedChecks.includes('regular-file'));
 assert.ok(status.enforcedChecks.includes('single-hard-link'));
 assert.ok(status.residualRisk.includes('same operating-system user'));
 assert.ok(status.doesNotClaim.length>=3);
 for(const claim of status.doesNotClaim)assert.doesNotMatch(claim,/certified|compliant/i);
 assert.equal(status.schema,'zarc-studio.credential-isolation/1');
 assert.equal(Object.isFrozen(status),true);
});

test('the mode admission is per platform branch and fails closed when it cannot run',()=>{
 assert.deepEqual(
  {enforced:false,admitted:true},
  {enforced:credentialModeAdmission({platform:'win32',mode:0o666n}).enforced,
   admitted:credentialModeAdmission({platform:'win32',mode:0o666n}).admitted},
  'the exempt branch admits by design and must be reported as not enforced');
 const permissive=credentialModeAdmission({platform:'linux',mode:0o644n});
 assert.equal(permissive.enforced,true);assert.equal(permissive.admitted,false);
 assert.equal(credentialModeAdmission({platform:'linux',mode:0o600n}).admitted,true);
 assert.equal(credentialModeAdmission({platform:'linux',mode:0o600}).admitted,true,'numeric mode accepted');
 assert.equal(credentialModeAdmission({platform:'darwin',mode:0o604n}).admitted,false,'other-readable is refused');
 assert.equal(credentialModeAdmission({platform:'darwin',mode:0o620n}).admitted,false,'group-writable is refused');
 // Guard cannot run => refusal, never a silent pass.
 for(const unusable of [undefined,null,'0600',{},Number.NaN]){
  const decision=credentialModeAdmission({platform:'linux',mode:unusable});
  assert.equal(decision.admitted,false,'unusable mode '+String(unusable)+' must fail closed');
  assert.equal(decision.enforced,true);
 }
 assert.equal(credentialModeAdmission({platform:'linux',mode:undefined}).admitted,false);
});

test('the live registry read carries an enforcement status matching the running platform',async()=>{
 const root=await tempRoot();
 try{
  const path=join(root,'credentials.json');
  await writeFile(path,registry(),{mode:0o600,flag:'wx'});
  if(process.platform!=='win32')await chmod(path,0o600);
  const expected=credentialIsolationStatus();
  const result=await readCredentialRegistryWithIsolation(path);
  assert.equal(result.isolation.platform,expected.platform);
  assert.equal(result.isolation.enforced,expected.enforced);
  assert.equal(result.credentials[0].subject,'operator');
  // A relative path is still refused outright.
  await assert.rejects(readCredentialRegistryWithIsolation('credentials.json'));
 }finally{await rm(root,{recursive:true,force:true});}
});

test('the file authenticator exposes isolation instead of implying it checked',async()=>{
 const root=await tempRoot();
 try{
  const path=join(root,'credentials.json');
  await writeFile(path,registry(),{mode:0o600,flag:'wx'});
  if(process.platform!=='win32')await chmod(path,0o600);
  const auth=createFileAuthenticator({file:path,now:()=>1});
  assert.deepEqual(auth.isolation,credentialIsolationStatus());
  assert.equal(await auth.authenticate(SYNTHETIC),'operator');
  assert.equal(await auth.authenticate('b'.repeat(64)),null,'unknown token still denied');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('the assistant audit sink reports its own isolation state on a synthetic file',async()=>{
 const root=await tempRoot();
 try{
  const path=join(root,'audit.jsonl');
  const sink=openAssistantAudit(path);
  assert.deepEqual(sink.isolation,assistantAuditIsolationStatus());
  assert.equal(sink.isolation.schema,'zarc-studio.credential-isolation/1');
  assert.equal(sink.isolation.aclEnforcementImplemented,false);
  sink.append({event:'synthetic'});sink.close();
  assert.throws(()=>sink.append({event:'after-close'}));
  assert.equal(assistantAuditIsolationStatus('win32').enforced,false);
  assert.equal(assistantAuditIsolationStatus('linux').enforced,true);
  if(process.platform!=='win32'){
   // Fail closed: a group-readable audit file is refused on an enforcing platform.
   const loose=join(root,'loose.jsonl');
   await writeFile(loose,'',{mode:0o644,flag:'wx'});
   await chmod(loose,0o644);
   assert.throws(()=>openAssistantAudit(loose));
  }
 }finally{await rm(root,{recursive:true,force:true});}
});

test('the launcher isolation report is machine-visible and makes no compliance claim',()=>{
 const report=collaborationIsolationReport();
 assert.equal(typeof report.secretReadsWithoutModeEnforcement,'number');
 assert.equal(report.status.platform,process.platform);
 assert.equal(report.status.enforced,!MODE_BIT_EXEMPT_PLATFORMS.includes(process.platform));
 assert.match(report.note,/Structural checks/);
 for(const value of [JSON.stringify(report.status),report.status.residualRisk??''])
  assert.doesNotMatch(value,/compliant|certified|independent review|assessed by/i);
 const win=collaborationIsolationReport('win32');
 assert.equal(win.status.enforced,false);
 assert.equal(win.status.mechanism,'none');
});
