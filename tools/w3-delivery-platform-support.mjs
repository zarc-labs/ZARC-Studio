/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W3-DELIVERY: honest platform-support declaration (mission §49).
//
// Emits a machine-readable declaration of which platform targets the
// repository has actual execution evidence for, and which remain pending.
// The declaration is derived, never asserted:
//
//   * a local probe (os.platform/os.arch/process.version) records WHICH HOST the tool was on.
//     That is an observation, not an execution record: it holds no command, no exit status and no
//     produced artifact, so it cannot raise any target above PENDING;
//   * a local target reaches VERIFIED only from a local-execution record that states the command
//     that ran, that command's exit status and the artifact it produced — and only when that exit
//     status is 0. The CLI in this file never synthesises one, because it runs no test suite;
//   * CI evidence must name a workflow file, its SHA-256 and the runner it
//     declares; .github/workflows/verify.yml on ubuntu-latest is the recorded
//     Linux execution path;
//   * anything else stays PENDING. No target is ever reported as QUALIFIED,
//     signed, installed or generally supported by this tool.
//
// Usage:
//   node tools/w3-delivery-platform-support.mjs              print the declaration
//   node tools/w3-delivery-platform-support.mjs --out F      write the declaration to F
//   node tools/w3-delivery-platform-support.mjs --check F    re-verify F against this tree, write nothing
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {arch,platform,release,version as osVersion} from 'node:os';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const TARGETS=Object.freeze([
 'windows-x64','windows-arm64','linux-x64','linux-arm64','macos-x64','macos-arm64',
]);
const OS_BY_TARGET={'win32':'windows','windows':'windows','linux':'linux','darwin':'macos','macos':'macos'};
const ARCH_BY_TARGET={x64:'x64','arm64':'arm64'};

/* The only two statuses this declaration publishes. VERIFIED means "a run is recorded here"; PENDING
   means "declared, nothing recorded". A probe is capped at PENDING — the weaker member of the existing
   pair — because reading os.platform/os.arch/process.version records which machine the tool sat on and
   nothing about a command, an exit status or an artifact. No third status is introduced, and the
   declaration schema (schema:1) is unchanged.
*/
const VERIFIED_STATUS='VERIFIED';
const PENDING_STATUS='PENDING';
// What an execution record must state before it can carry VERIFIED. A field list, not a new status.
export const EXECUTION_FIELDS=Object.freeze(['command','exit','artifact']);
// Whether a record actually holds those three: a non-empty command, an integer exit status, a named
// artifact. Partial records are refused, so VERIFIED cannot be approached by omitting the awkward one.
export function hasRecordedRun(record){
 if(!record||typeof record!=='object')return false;
 return typeof record.command==='string'&&record.command.trim().length>0
  &&Number.isInteger(record.exit)
  &&typeof record.artifact==='string'&&record.artifact.trim().length>0;
}

const sha256Bytes=bytes=>createHash('sha256').update(bytes).digest('hex');

// Map a host probe onto a target id, refusing anything not in the declared set.
export function probeTarget(probe){
 if(!probe||typeof probe!=='object')throw Error('Probe required');
 const os=OS_BY_TARGET[String(probe.os||'').toLowerCase()];
 const target=ARCH_BY_TARGET[String(probe.arch||'').toLowerCase()];
 if(!os||!target)throw Error(`Probe platform ${probe.os}/${probe.arch} is outside the declared target set`);
 return `${os}-${target}`;
}

// ciEvidence: [{target, workflow, sha256, claim}] — the workflow file must be
// hashed by the caller from the actual bytes it reviewed.
// localExecution: [{target, command, exit, artifact, host?, claim?}] — one entry per target the caller
// actually ran something on, with the recorded command, its exit status and the artifact it produced.
// Only such a record, or ciEvidence, may raise a target to VERIFIED; a probe may not.
export function declarePlatformSupport({probe,ciEvidence=[],localExecution=[],recordedAt,toolchain}){
 if(typeof recordedAt!=='string'||!recordedAt.length)throw Error('recordedAt required');
 const targets=[];
 let probeId=null;
 let probeError=null;
 try{probeId=probeTarget(probe);}catch(error){probeError=error.message;}
 const ciByTarget=new Map();
 for(const evidence of ciEvidence){
  if(!evidence||!TARGETS.includes(evidence.target))throw Error(`CI evidence targets an undeclared platform: ${evidence&&evidence.target}`);
  if(typeof evidence.workflow!=='string'||!evidence.workflow.length)throw Error('CI evidence must name a workflow file');
  if(!/^[a-f0-9]{64}$/.test(String(evidence.sha256)))throw Error('CI evidence must carry the workflow SHA-256');
  if(typeof evidence.claim!=='string'||!evidence.claim.length)throw Error('CI evidence must state what was actually executed');
  if(!ciByTarget.has(evidence.target))ciByTarget.set(evidence.target,evidence);
 }
 const runByTarget=new Map();
 for(const record of localExecution){
  if(!record||!TARGETS.includes(record.target))throw Error(`Local execution evidence targets an undeclared platform: ${record&&record.target}`);
  if(typeof record.command!=='string'||!record.command.trim().length)throw Error('Local execution evidence must record the command that ran');
  if(!Number.isInteger(record.exit))throw Error('Local execution evidence must record the command exit status as an integer');
  if(typeof record.artifact!=='string'||!record.artifact.trim().length)throw Error('Local execution evidence must name the artifact the command produced');
  if(!runByTarget.has(record.target))runByTarget.set(record.target,record);
 }
 for(const id of TARGETS){
  const evidence=[];
  let status=PENDING_STATUS;
  if(probeId===id&&probe){
   // Host context, attached to the row it describes and nothing more. The sentence previously read
   // "Executed the repository toolchain and test suite on this host" on the strength of os.platform,
   // os.arch, process.version and `python --version`; nothing was executed or recorded to that standard.
   evidence.push({
    kind:'local-probe',
    host:{os:probe.os,arch:probe.arch,node:probe.node,python:probe.python??null,osRelease:probe.osRelease??null},
    toolchain:toolchain??'repository toolchain (bash, Node, Python) as present on this host',
    claim:`Host context for ${id}: os ${probe.os}, arch ${probe.arch}, Node ${probe.node}, Python ${String(probe.python??'not detected').replace(/^Python\s+/i,'')}, OS release ${probe.osRelease??'not detected'}. It states no command, no exit status and no produced artifact, so it is host context rather than execution evidence.`,
   });
  }
  const run=runByTarget.get(id);
  if(run){
   // A recorded run raises the status only when it succeeded. A non-zero exit is an execution record —
   // it stays in the evidence — but it is a failure, so it cannot be published as support.
   if(run.exit===0)status=VERIFIED_STATUS;
   evidence.push({kind:'local-execution',command:run.command,exit:run.exit,artifact:run.artifact,
    host:run.host??null,claim:run.claim??`${run.command} exited ${run.exit} on this host and produced ${run.artifact}.`});
  }
  const ci=ciByTarget.get(id);
  if(ci){
   if(status!==VERIFIED_STATUS)status=VERIFIED_STATUS;
   evidence.push({kind:'ci-workflow',workflow:ci.workflow,sha256:ci.sha256,claim:ci.claim});
  }
  const probed=evidence.some(item=>item.kind==='local-probe');
  const failedRun=evidence.find(item=>item.kind==='local-execution'&&item.exit!==0);
  targets.push({
   id,
   status,
   evidence,
   notes:status===VERIFIED_STATUS
    ?'Verified execution evidence only. Installation, signing, upgrade and qualification remain unassessed.'
    :failedRun
     ?`Declared target without verified execution evidence. A run is recorded here and it exited ${failedRun.exit}, which is a failure rather than support. Nothing has been verified here; do not treat as supported.`
     :probed
      ?'Declared target without execution evidence. A local host probe was recorded for it, which names the machine the tool ran on and proves nothing about this target; the probe does not raise the status. Nothing has been run or verified here; do not treat as supported.'
      :'Declared target without execution evidence. Nothing has been run or verified here; do not treat as supported.',
  });
 }
 return {
  schema:1,
  recordedAt,
  targets,
  probeError,
  refusal:'This declaration reports execution evidence per target. It is not platform qualification, not an installation or signing claim, and no target is QUALIFIED by this document. Architecture-level portability is never offered as evidence.',
 };
}

export function declarationText(declaration){return JSON.stringify(declaration,null,2)+'\n';}

// GitHub Actions event names a workflow can declare. Kept as data because the claim below must be
// built FROM the file, never about a trigger the file does not have: the recorded declaration stated
// "for every pull request" for years while verify.yml declared only workflow_call and
// workflow_dispatch, and nothing recomputed either the digest or the sentence.
export const TRIGGER_WORDS=Object.freeze(['push','pull_request','pull_request_target','schedule',
 'workflow_call','workflow_dispatch','workflow_run','repository_dispatch','discussion_comment','issues']);
// How an event is written in English prose, for the claims that never name the event literally.
const PROSE_BY_TRIGGER={pull_request:'pull request',pull_request_target:'pull request target',push:'push'};
/* Whether a claim asserts that a given event actually reaches the workflow. Two shapes are recognised,
   because the estate records both: the literal event name, and the English prose for it. A mention the
   sentence negates ("no pull_request trigger exists", "a pull request runs nothing here") is not an
   assertion — the corrected claim has to be able to say the trigger is absent.
*/
function claimAssertsTrigger(claim,trigger){
 const code=new RegExp('[^a-zA-Z0-9_]'+trigger+'[^a-zA-Z0-9_]');
 const codeAt=claim.search(code);
 if(codeAt>=0&&!/(?:\b(?:no|without|never|not)\b[^.;]{0,24})$/.test(claim.slice(0,codeAt)))return true;
 const prose=PROSE_BY_TRIGGER[trigger];
 if(!prose)return false;
 return new RegExp('\\b(?:every|each|per|whenever|on|for)\\s+(?:the\\s+)?'+prose.split(' ').join('\\s+')+'s?\\b','i').test(claim);
}

/* Words that assert work was performed on a host. Same negation guard as claimAssertsTrigger: "it states
   no command" or "nothing was executed here" is a disclosure, not a claim, so the corrected probe text
   can still say the run is absent. Used to refuse a local-probe record that describes an execution the
   record itself does not hold.
*/
const EXECUTION_ASSERTION=/\b(?:executed|executes|ran|runs|run)\b|test suite/i;
function claimAssertsExecution(claim){
 const at=claim.search(EXECUTION_ASSERTION);
 if(at<0)return false;
 return !/(?:\b(?:no|not|never|nothing|without|states)\b[^.;]{0,40})$/.test(claim.slice(0,at));
}

// The `on:` block of a workflow, in the two shapes this repository uses: the flow list
// `on: [workflow_call, workflow_dispatch]` and a block mapping with nested keys or list items.
export function readWorkflowTriggers(text){
 const lines=text.split(/\r?\n/);
 const start=lines.findIndex(line=>/^on:/.test(line));
 if(start<0)throw Error('workflow declares no `on:` key');
 const inline=lines[start].slice('on:'.length).trim();
 if(inline&&inline!=='|'&&inline!=='>')
  return inline.replace(/^\[|\]$/g,'').split(',').map(name=>name.trim()).filter(Boolean);
 const events=[];
 for(const line of lines.slice(start+1)){
  if(line.trim()==='')continue;
  if(!/^\s/.test(line))break;
  const item=/^ {2}-\s*([A-Za-z_]+)\s*$/.exec(line);
  if(item){events.push(item[1]);continue;}
  const key=/^ {2}([A-Za-z_]+)\s*:?\s*$/.exec(line);
  if(key)events.push(key[1]);
 }
 return events;
}

// Compose the CI claim from what the workflow actually declares. A trigger the file lacks is named as
// absent, so the sentence cannot drift back into a false capability claim.
export function ciExecutionClaim({runner='GitHub Actions ubuntu-latest (x86-64)',battery='the Foundation gate battery, including npm test',triggers=[]}){
 const declared=triggers.filter(name=>TRIGGER_WORDS.includes(name));
 const reach=declared.length?'invoked via its declared trigger'+(declared.length>1?'s':'')+' '+declared.join(' + ')
  :'invoked while it declares no recognised trigger';
 const pr=declared.includes('pull_request')||declared.includes('pull_request_target')
  ?'a pull request reaches it'
  :'no pull_request trigger exists, so a pull request runs nothing here';
 return `${runner} runs ${battery}; the workflow on disk, pinned by SHA-256 above, is ${reach}, and ${pr}.`;
}

/* Re-verify a committed declaration against the live tree: every VERIFIED row must be carried by an
   execution record, every local-execution record must carry the fields that make it one, no local-probe
   claim may assert a run the record does not document, every ci-workflow digest is recomputed, and every
   ci-workflow claim is checked against the triggers its workflow really declares. Returns
   the list of problems; an empty list means the record agrees with the files at this revision. It
   proves the record is not stale, nothing more: it is not platform qualification and not an approval.
*/
export function verifyDeclaration({declaration,read}){
 const problems=[];
 if(!declaration||typeof declaration!=='object')return ['declaration must be an object'];
 for(const target of declaration.targets??[]){
  const entries=target.evidence??[];
  /* A VERIFIED row must be carried by a record of a run: a pinned ci-workflow, or a local-execution
     record holding a command, its integer exit status and the artifact it produced, exited 0. A probe is
     neither. This leg is the one that was missing — the committed declaration stamped windows-x64
     VERIFIED from a probe alone and --check stayed silent, because it only re-derived ci-workflow legs.
  */
  const ciCarrier=entries.some(item=>item.kind==='ci-workflow');
  if(target.status==='VERIFIED'&&!entries.some(item=>item.kind==='ci-workflow'
   ||(item.kind==='local-execution'&&hasRecordedRun(item)&&item.exit===0)))
   problems.push(`${target.id}: status VERIFIED is not carried by a successful execution record (evidence kinds: ${entries.map(item=>item.kind).join(', ')||'none'}); a local probe records a host, not a run`);
  for(const evidence of entries){
   if(evidence.kind==='local-probe'&&claimAssertsExecution(String(evidence.claim??'')))
    problems.push(`${target.id}: the local-probe claim asserts an execution the record does not document: ${String(evidence.claim).slice(0,90)}`);
   if(evidence.kind==='local-execution'){
    if(!hasRecordedRun(evidence))
     problems.push(`${target.id}: local-execution evidence must record ${EXECUTION_FIELDS.join(', ')}: a command, an integer exit status and the artifact produced`);
    // A failed local run beside a pinned CI record is history, not a claim. Name it only when the row
    // would otherwise read that failure as support.
    else if(evidence.exit!==0&&target.status==='VERIFIED'&&!ciCarrier)
     problems.push(`${target.id}: the recorded command exited ${evidence.exit}; a failed run is execution evidence of a failure, not a VERIFIED target`);
   }
  }
  for(const evidence of entries){
   if(evidence.kind!=='ci-workflow')continue;
   if(typeof evidence.workflow!=='string'||!evidence.workflow.length){
    problems.push(`${target.id}: ci-workflow evidence names no workflow`);continue;}
   let bytes=null;
   try{bytes=read(evidence.workflow);}catch{problems.push(`${target.id}: ${evidence.workflow} is unreadable`);continue;}
   const live=sha256Bytes(bytes);
   if(live!==evidence.sha256)
    problems.push(`${target.id}: ${evidence.workflow} digests to ${live}, the declaration records ${evidence.sha256}`);
   let triggers=[];
   try{triggers=readWorkflowTriggers(bytes.toString('utf8'));}
   catch(error){problems.push(`${target.id}: ${evidence.workflow} trigger block unreadable: ${error.message}`);continue;}
   const claim=String(evidence.claim??'');
   for(const trigger of TRIGGER_WORDS){
    if(!claimAssertsTrigger(claim,trigger))continue;
    if(!triggers.includes(trigger))
     problems.push(`${target.id}: the claim asserts a ${trigger} trigger but ${evidence.workflow} declares ${triggers.join(', ')||'none'}`);
   }
   if(!/pinned by SHA-256/.test(claim))
    problems.push(`${target.id}: the claim must say the digest it is pinned by refers to the workflow on disk`);
  }
 }
 return problems;
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const {values:options}=parseArgs({options:{out:{type:'string'},check:{type:'string'}},strict:true});
 const readRelative=relative=>readFileSync(resolve(ROOT,relative));
 const fail=message=>{console.error(`w3-delivery-platform-support: ${message}`);process.exitCode=1;};
 // --check is the freshness gate, and it runs before any generation so a required CI leg can call it
 // without needing a host probe or a Python interpreter. It re-reads the workflow the record cites,
 // recomputes its digest and refuses a VERIFIED row no execution record carries; it never rewrites the
 // record.
 if(options.check){
  try{
   const problems=verifyDeclaration({declaration:JSON.parse(readFileSync(resolve(ROOT,options.check),'utf8')),read:readRelative});
   if(problems.length){
    console.error(`w3-delivery-platform-support: ${options.check} disagrees with this tree:`);
    for(const problem of problems)console.error('  '+problem);
    process.exitCode=1;
   }else console.log(`${options.check}: every VERIFIED row is carried by an execution record, and every ci-workflow digest and trigger claim recomputes`);
  }catch(error){fail(error.message);}
 }else try{
  const {spawnSync}=await import('node:child_process');
  const pythonResult=spawnSync('python',['--version'],{encoding:'utf8'});
  // The probe is a host observation only: os/arch/Node/OS release read from this machine plus a
  // `python --version` call. It is passed to the declaration WITHOUT a localExecution record, because
  // this CLI executes no gate battery and records no command/exit/artifact triple. That is why the
  // probed target stays PENDING here.
  const probe={os:platform(),arch:arch(),node:process.version,
   python:pythonResult.status===0?String(pythonResult.stdout||pythonResult.stderr).trim():null,
   osRelease:release()};
  const workflowPath=resolve(ROOT,'.github/workflows/verify.yml');
  const workflowBytes=readFileSync(workflowPath);
  const ciEvidence=[{
   target:'linux-x64',
   workflow:'.github/workflows/verify.yml',
   sha256:sha256Bytes(workflowBytes),
   // Derived from the file's own `on:` block, never from a remembered trigger model.
   claim:ciExecutionClaim({triggers:readWorkflowTriggers(workflowBytes.toString('utf8'))}),
  }];
  // No localExecution argument: this command records no run, so no target may be VERIFIED on host
  // evidence from it. linux-x64 below is VERIFIED by the pinned workflow record, not by this host.
  const declaration=declarePlatformSupport({probe,ciEvidence,recordedAt:new Date().toISOString(),
   toolchain:'bash tooling, Node.js, Python 3 (versions recorded in the probe)'});
  const drift=verifyDeclaration({declaration,read:readRelative});
  if(drift.length)throw Error('generated declaration disagrees with the tree: '+drift.join('; '));
  const text=declarationText(declaration);
  if(options.out){writeFileSync(resolve(options.out),text);console.log(`wrote ${options.out}`);}
  else process.stdout.write(text);
 }catch(error){fail(error.message);}
}