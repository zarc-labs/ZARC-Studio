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

test('a local probe records host context and never makes a target VERIFIED',()=>{
 const declaration=declarePlatformSupport({probe:windowsProbe,ciEvidence,recordedAt:AT});
 const targets=byId(declaration);
 assert.equal(targets['windows-x64'].status,'PENDING','a host probe is an observation, not an execution record');
 assert.equal(targets['windows-arm64'].status,'PENDING');
 assert.equal(targets['linux-x64'].status,'VERIFIED'); // via CI evidence, not the probe
 assert.equal(targets['macos-x64'].status,'PENDING');
 assert.equal(targets['macos-arm64'].status,'PENDING');
 assert.equal(targets['linux-arm64'].status,'PENDING');
 const local=targets['windows-x64'].evidence.find(item=>item.kind==='local-probe');
 assert.equal(local.host.os,'win32');
 assert.equal(local.host.node,'v26.13.0');
 assert.ok(!targets['windows-x64'].evidence.some(item=>item.kind==='local-execution'),
  'the probe must not be dressed up as an execution record');
 assert.ok(!targets['macos-x64'].evidence.some(item=>item.kind==='local-probe'));
 // Probe-only evidence, i.e. the CLI without the pinned workflow leg, verifies nothing at all.
 const probeOnly=byId(declarePlatformSupport({probe:windowsProbe,ciEvidence:[],recordedAt:AT}));
 for(const target of Object.values(probeOnly))assert.equal(target.status,'PENDING');
 assert.match(probeOnly['windows-x64'].notes,/do not treat as supported/);
});

/* The claim text is part of the published surface. The shipped sentence was "Executed the repository
   toolchain and test suite on this host for windows-x64", produced by a record that holds os.platform,
   os.arch, process.version and one `python --version` call — nothing was executed and nothing about a
   run was recorded. The replacement states what the probe saw and names its own limit. */
test('the probe claim states an observation, not an executed run',()=>{
 const target=byId(declarePlatformSupport({probe:windowsProbe,ciEvidence:[],recordedAt:AT}))['windows-x64'];
 const claim=target.evidence.find(item=>item.kind==='local-probe').claim;
 assert.doesNotMatch(claim,/Executed the repository toolchain|test suite on this host/i);
 assert.match(claim,/host context rather than execution evidence/);
 assert.match(claim,/no command, no exit status and no produced artifact/);
 // The negation guard must hold: the disclosure sentence is not read as an execution assertion.
 const noCiRead=()=>{throw Error('a probe-only row cites no workflow, so nothing may be read here');};
 assert.deepEqual(verifyDeclaration({declaration:{targets:[target]},read:noCiRead}),[]);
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

/* Rel6 remediation lane S (2026-12-29). The shipped declaration stamped the probing host's target VERIFIED from a
   `local-probe` record and asserted "Executed the repository toolchain and test suite on this host",
   while the record held only os.platform, os.arch, process.version, os release and one `python
   --version` result. Existing was enough to publish VERIFIED; docs/governance/known-limitations-register.md:78
   already says windows-x64 is declared PENDING, so the artifact contradicted the register that cites it.
   VERIFIED is now gated on the fields the claim promises — command, exit status, produced artifact — and
   --check refuses a VERIFIED row no successful execution record carries. The legs below prove both
   directions: a probe cannot reach VERIFIED, and a recorded run still can. Nothing here runs a test
   suite, executes a gate battery or verifies a platform. */
const recordedRun={target:'windows-x64',command:'bash tools/ci-gate.sh',exit:0,
 artifact:'evidence/ci-gate-battery.log',host:{os:'win32',arch:'x64'}};
// The rows below cite no workflow, so any read is a test failure rather than a silent pass.
function readLiveOrThrow(relative){throw Error(`unexpected workflow read: ${relative}`);}

test('a record with command, exit status and artifact still reaches VERIFIED',()=>{
 // Positive control: the gate refuses probes, not local evidence in general.
 const declaration=declarePlatformSupport({probe:windowsProbe,ciEvidence:[],localExecution:[recordedRun],recordedAt:AT});
 const targets=byId(declaration);
 assert.equal(targets['windows-x64'].status,'VERIFIED');
 const run=targets['windows-x64'].evidence.find(item=>item.kind==='local-execution');
 assert.equal(run.command,recordedRun.command);
 assert.equal(run.exit,0);
 assert.equal(run.artifact,recordedRun.artifact);
 // The probe rides along as host context; it is not what raised the status.
 assert.ok(targets['windows-x64'].evidence.some(item=>item.kind==='local-probe'));
 assert.deepEqual(verifyDeclaration({declaration,read:readLiveOrThrow}),[]);
 // Other targets gain nothing from another host's run.
 assert.equal(targets['macos-arm64'].status,'PENDING');
});

test('a failed recorded run stays out of VERIFIED but stays in the record',()=>{
 const failed=byId(declarePlatformSupport({probe:windowsProbe,ciEvidence:[],
  localExecution:[{...recordedRun,exit:1}],recordedAt:AT}))['windows-x64'];
 assert.equal(failed.status,'PENDING','a non-zero exit is evidence of a failure, not of support');
 assert.match(failed.notes,/exited 1/);
 assert.match(failed.notes,/do not treat as supported/);
 // And a hand-stamped VERIFIED over that same record is reported, not accepted: the row is wrong twice,
 // once for the missing carrier and once for the exit status itself.
 const problems=verifyDeclaration({declaration:{targets:[{...failed,status:'VERIFIED'}]},read:readLiveOrThrow});
 assert.equal(problems.length,2,JSON.stringify(problems));
 assert.ok(problems.some(p=>/not carried by a successful execution record/.test(p)),JSON.stringify(problems));
 assert.ok(problems.some(p=>/exited 1; a failed run is execution evidence of a failure/.test(p)),JSON.stringify(problems));
});

test('a failed local run does not unverify a row the pinned CI leg carries',()=>{
 // The refusal is about reading a failure as support, not about failing to mention one: a row carried by
 // a pinned workflow keeps its status while the local failure stays in the evidence.
 const ciClaim=ciExecutionClaim({triggers:readWorkflowTriggers(workflowBytes.toString('utf8'))});
 const row={id:'linux-x64',status:'VERIFIED',evidence:[
  {kind:'local-execution',command:recordedRun.command,exit:1,artifact:recordedRun.artifact,
   claim:`${recordedRun.command} exited 1 on this host and produced ${recordedRun.artifact}.`},
  {kind:'ci-workflow',workflow:'.github/workflows/verify.yml',sha256:workflowSha,claim:ciClaim}]};
 const read=relative=>readFileSync(resolve(ROOT,relative));
 assert.deepEqual(verifyDeclaration({declaration:{targets:[row]},read}),[]);
});

test('an incomplete local execution record is refused rather than upgraded',()=>{
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,recordedAt:AT,
  localExecution:[{target:'windows-x64',exit:0,artifact:'a.log'}]}),/command that ran/);
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,recordedAt:AT,
  localExecution:[{...recordedRun,exit:'0'}]}),/exit status/);
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,recordedAt:AT,
  localExecution:[{...recordedRun,artifact:'   '}]}),/artifact/);
 assert.throws(()=>declarePlatformSupport({probe:windowsProbe,recordedAt:AT,
  localExecution:[{...recordedRun,target:'plan9-x64'}]}),/undeclared platform/);
});

test('verifyDeclaration refuses VERIFIED carried only by a host probe',()=>{
 // Exactly the shipped shape: the running target, VERIFIED, a single local-probe evidence entry.
 const probeOnlyRow=byId(declarePlatformSupport({probe:windowsProbe,ciEvidence:[],recordedAt:AT}))['windows-x64'];
 const stamped={targets:[{...probeOnlyRow,status:'VERIFIED'}]};
 const problems=verifyDeclaration({declaration:stamped,read:readLiveOrThrow});
 assert.equal(problems.length,1,JSON.stringify(problems));
 assert.match(problems[0],/windows-x64: status VERIFIED is not carried by a successful execution record \(evidence kinds: local-probe\)/);
 // The false sentence is refused even beside a real run, so prose cannot outrun the record.
 const lying={targets:[{id:'windows-x64',status:'PENDING',evidence:[
  {...probeOnlyRow.evidence[0],claim:'Executed the repository toolchain and test suite on this host for windows-x64.'},
  {kind:'local-execution',...recordedRun}]}]};
 const claimProblems=verifyDeclaration({declaration:lying,read:readLiveOrThrow});
 assert.equal(claimProblems.length,1,JSON.stringify(claimProblems));
 assert.match(claimProblems[0],/local-probe claim asserts an execution/);
 // A local-execution row missing its fields is reported too, so the gate is not keyword-deep: once for
 // the missing field set, once because the row it is supposed to carry is a VERIFIED row.
 const partial=verifyDeclaration({declaration:{targets:[{id:'linux-x64',status:'VERIFIED',
  evidence:[{kind:'local-execution',command:'bash tools/ci-gate.sh',exit:0}]}]},read:readLiveOrThrow});
 assert.equal(partial.length,2,JSON.stringify(partial));
 assert.ok(partial.some(p=>/must record command, exit, artifact/.test(p)),JSON.stringify(partial));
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
 // Lane S. The shipped windows-x64 row was VERIFIED on a host probe alone. In this revision it is
 // PENDING, the probe entry is still published, and it says what it is.
 const windows=committed.targets.find(target=>target.id==='windows-x64');
 assert.equal(windows.status,'PENDING','a host probe may not publish a VERIFIED target');
 assert.deepEqual(windows.evidence.map(entry=>entry.kind),['local-probe']);
 assert.match(windows.evidence[0].claim,/host context rather than execution evidence/);
 assert.match(windows.notes,/do not treat as supported/);
 // No VERIFIED row in the published artifact rests on anything but a run record.
 for(const target of committed.targets){
  if(target.status!=='VERIFIED')continue;
  assert.ok(target.evidence.some(entry=>entry.kind==='ci-workflow'
   ||(entry.kind==='local-execution'&&typeof entry.command==='string'&&Number.isInteger(entry.exit)
    &&typeof entry.artifact==='string'&&entry.exit===0)),
   `${target.id} is published VERIFIED without an execution record`);
 }
 assert.equal(committed.targets.filter(target=>target.status==='VERIFIED').length,1,
  'only the pinned CI leg is VERIFIED in this revision');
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
 assert.match(pass.stdout,/every VERIFIED row is carried by an execution record, and every ci-workflow digest and trigger claim recomputes/);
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
  /* Falsifiability for lane S: the shipped artifact — windows-x64 VERIFIED on a probe whose claim says
     the toolchain and test suite ran — must not pass this leg. If this check goes green, the leg added
     here is decorative. */
  const shipped=JSON.parse(JSON.stringify(committed));
  const row=shipped.targets.find(t=>t.id==='windows-x64');
  row.status='VERIFIED';
  row.evidence[0].claim='Executed the repository toolchain and test suite on this host for windows-x64.';
  row.notes='Verified execution evidence only. Installation, signing, upgrade and qualification remain unassessed.';
  const shippedFile=resolve(directory,'shipped-shape.json');
  writeTmp(shippedFile,JSON.stringify(shipped,null,2)+'\n');
  const shippedRun=spawnSync(process.execPath,[join(ROOT,'tools','w3-delivery-platform-support.mjs'),'--check',shippedFile],
   {cwd:ROOT,encoding:'utf8'});
  assert.notEqual(shippedRun.status,0,'a probe-stamped VERIFIED row must exit non-zero');
  assert.match(shippedRun.stderr,/windows-x64: status VERIFIED is not carried by a successful execution record/);
  assert.match(shippedRun.stderr,/local-probe claim asserts an execution/);
 }finally{rmSync(directory,{recursive:true,force:true});}
});
