/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W3-DELIVERY: honest platform-support declaration regressions.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {probeTarget,declarePlatformSupport,declarationText,readWorkflowTriggers,ciExecutionClaim,verifyDeclaration} from '../tools/w3-delivery-platform-support.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const AT='2026-12-16T00:00:00.000Z';
const windowsProbe={os:'win32',arch:'x64',node:'v26.13.0',python:'Python 3.13.1'};
const workflowBytes=readFileSync(resolve(ROOT,'.github/workflows/verify.yml'));
const workflowSha=createHash('sha256').update(workflowBytes).digest('hex');
const ciEvidence=[{
 target:'linux-x64',
 workflow:'.github/workflows/verify.yml',
 sha256:workflowSha,
 claim:'GitHub Actions ubuntu-latest runs the Foundation gate battery.',
}];

const byId=declaration=>Object.fromEntries(declaration.targets.map(target=>[target.id,target]));

test('probeTarget maps hosts onto declared targets and refuses others',()=>{
 assert.equal(probeTarget({os:'win32',arch:'x64'}),'windows-x64');
 assert.equal(probeTarget({os:'darwin',arch:'arm64'}),'macos-arm64');
 assert.throws(()=>probeTarget({os:'freebsd',arch:'x64'}),/outside the declared target set/);
 assert.throws(()=>probeTarget({os:'win32',arch:'riscv'}),/outside the declared target set/);
 assert.throws(()=>probeTarget(null),/Probe required/);
});

test('a local probe verifies only the running target',()=>{
 const declaration=declarePlatformSupport({probe:windowsProbe,ciEvidence,recordedAt:AT});
 const targets=byId(declaration);
 assert.equal(targets['windows-x64'].status,'VERIFIED');
 assert.equal(targets['windows-arm64'].status,'PENDING');
 assert.equal(targets['linux-x64'].status,'VERIFIED'); // via CI evidence, not the probe
 assert.equal(targets['macos-x64'].status,'PENDING');
 assert.equal(targets['macos-arm64'].status,'PENDING');
 assert.equal(targets['linux-arm64'].status,'PENDING');
 const local=targets['windows-x64'].evidence.find(item=>item.kind==='local-probe');
 assert.equal(local.host.os,'win32');
 assert.ok(!targets['macos-x64'].evidence.some(item=>item.kind==='local-probe'));
});

test('without any evidence every target stays pending',()=>{
 const declaration=declarePlatformSupport({probe:{os:'freebsd',arch:'x64'},ciEvidence:[],recordedAt:AT});
 for(const target of declaration.targets)assert.equal(target.status,'PENDING');
 assert.match(declaration.probeError,/outside the declared target set/);
});

test('CI evidence must name a real workflow hash and claim',()=>{
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,recordedAt:AT,
  ciEvidence:[{target:'linux-x64',workflow:'x.yml',sha256:'short',claim:'c'}]}),/SHA-256/);
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,recordedAt:AT,
  ciEvidence:[{target:'plan9-x64',workflow:'x.yml',sha256:workflowSha,claim:'c'}]}),/undeclared platform/);
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,recordedAt:AT,
  ciEvidence:[{target:'linux-x64',workflow:'',sha256:workflowSha,claim:'c'}]}),/workflow file/);
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,ciEvidence,recordedAt:''}),/recordedAt/);
});

test('the declaration never claims qualification and is deterministic',()=>{
 const a=declarePlatformSupport({probe:windowsProbe,ciEvidence,recordedAt:AT});
 const b=declarePlatformSupport({probe:windowsProbe,ciEvidence,recordedAt:AT});
 assert.equal(declarationText(a),declarationText(b));
 const text=declarationText(a);
 assert.ok(!/QUALIFIED(?!')/.test(text.replace(/NOT_RUN|not platform qualification|QUALIFIED by this document/g,'')));
 assert.match(a.refusal,/not platform qualification/);
 for(const target of a.targets){
  assert.ok(!/signed|installer|installation package/i.test(target.notes));
  if(target.status==='PENDING')assert.match(target.notes,/do not treat as supported/);
 }
});
/* PRD-103. The declaration cited a workflow digest and a CI trigger that were both false at this
   revision: sha256 2659e1ae… while .github/workflows/verify.yml digests to e8eea74d…, and "for every
   pull request" while verify.yml:4 declares `on: [workflow_call, workflow_dispatch]` in a repository
   with no pull_request CI at all. Prose cannot be re-run, so these legs run it: the digest is
   recomputed from the bytes on disk and the trigger sentence is compared with the file's own `on:`
   block. Nothing here qualifies a platform or certifies a target. */
const {spawnSync}=await import('node:child_process');
const {mkdtempSync,writeFileSync:writeTmp,rmSync}=await import('node:fs');
const {tmpdir}=await import('node:os');
const committed=JSON.parse(readFileSync(resolve(ROOT,'docs/platform-support-declaration.json'),'utf8'));
const readLive=relative=>readFileSync(resolve(ROOT,relative));

test('the committed declaration recomputes against the workflows it cites',()=>{
 const problems=verifyDeclaration({declaration:committed,read:readLive});
 assert.deepEqual(problems,[]);
 const linux=committed.targets.find(target=>target.id==='linux-x64');
 const evidence=linux.evidence.find(entry=>entry.kind==='ci-workflow');
 assert.equal(evidence.workflow,'.github/workflows/verify.yml');
 assert.equal(evidence.sha256,workflowSha,'the recorded digest must be the live file digest');
 assert.match(evidence.claim,/workflow_call/);
 assert.doesNotMatch(evidence.claim,/for every pull request|every pull request/,
  'the estate has no pull_request CI: the claim may not assert one');
});

test('readWorkflowTriggers reads the two on: shapes this repository uses',()=>{
 assert.deepEqual(readWorkflowTriggers('name: x\non: [workflow_call, workflow_dispatch]\njobs:\n'),
  ['workflow_call','workflow_dispatch']);
 assert.deepEqual(readWorkflowTriggers('name: x\non:\n  push:\n    branches: [main]\n  workflow_dispatch:\njobs:\n'),
  ['push','workflow_dispatch']);
 assert.throws(()=>readWorkflowTriggers('name: x\njobs:\n'),/declares no `on:` key/);
 // The claim builder is derived from the file, so it cannot re-assert an absent trigger.
 assert.match(ciExecutionClaim({triggers:['workflow_call','workflow_dispatch']}),
  /no pull_request trigger exists/);
 assert.doesNotMatch(ciExecutionClaim({triggers:['push','pull_request']}),/no pull_request trigger/);
});

test('verifyDeclaration refuses a stale digest and a trigger the workflow does not declare',()=>{
 // Positive controls: each mutation is exactly one of the two false claims PRD-103 measured.
 const stale={targets:[{id:'linux-x64',evidence:[{kind:'ci-workflow',
  workflow:'.github/workflows/verify.yml',sha256:'2659e1ae73ee436c9936b4eee51c1e6d2b53a78d51fd54337a7b7d7b462ca783',
  claim:committed.targets.find(t=>t.id==='linux-x64').evidence[0].claim}]}]};
 const staleProblems=verifyDeclaration({declaration:stale,read:readLive});
 assert.equal(staleProblems.length,1,JSON.stringify(staleProblems));
 assert.match(staleProblems[0],/digests to [0-9a-f]{64}, the declaration records 2659e1ae/);
 const falseTrigger={targets:[{id:'linux-x64',evidence:[{kind:'ci-workflow',
  workflow:'.github/workflows/verify.yml',sha256:workflowSha,
  claim:'GitHub Actions ubuntu-latest runs the Foundation gate battery, including npm test, for every pull request (workflow on disk, pinned by SHA-256 above).'}]}]};
 const triggerProblems=verifyDeclaration({declaration:falseTrigger,read:readLive});
 assert.equal(triggerProblems.length,1,JSON.stringify(triggerProblems));
 assert.match(triggerProblems[0],/asserts a pull_request trigger but \.github\/workflows\/verify\.yml declares workflow_call, workflow_dispatch/);
 // A leg that is absent from the tree fails closed rather than reporting clean.
 const missingProblems=verifyDeclaration({declaration:{targets:[{id:'linux-x64',evidence:[{kind:'ci-workflow',
  workflow:'.github/workflows/nope.yml',sha256:'0'.repeat(64),claim:'pinned by SHA-256 above'}]}]},
  read:readLive});
 assert.equal(missingProblems.length,1,JSON.stringify(missingProblems));
 assert.match(missingProblems[0],/unreadable/);
});

test('the --check command is runnable as a CI leg and reports its own verdict',()=>{
 const pass=spawnSync(process.execPath,[join(ROOT,'tools','w3-delivery-platform-support.mjs'),'--check',
  'docs/platform-support-declaration.json'],{cwd:ROOT,encoding:'utf8'});
 assert.equal(pass.status,0,pass.stderr);
 assert.match(pass.stdout,/every ci-workflow digest and trigger claim recomputes/);
 const directory=mkdtempSync(resolve(tmpdir(),'studio-platform-check-'));
 try{
  const copy=JSON.parse(JSON.stringify(committed));
  copy.targets.find(t=>t.id==='linux-x64').evidence[0].sha256='f'.repeat(64);
  const file=resolve(directory,'declaration.json');
  writeTmp(file,JSON.stringify(copy,null,2)+'\n');
  const drift=spawnSync(process.execPath,[join(ROOT,'tools','w3-delivery-platform-support.mjs'),'--check',file],
   {cwd:ROOT,encoding:'utf8'});
  assert.notEqual(drift.status,0,'a stale digest must exit non-zero');
  assert.match(drift.stderr,/digests to [0-9a-f]{64}, the declaration records f{64}/);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
