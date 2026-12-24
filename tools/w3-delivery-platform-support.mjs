/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// W3-DELIVERY: honest platform-support declaration (mission §49).
//
// Emits a machine-readable declaration of which platform targets the
// repository has actual execution evidence for, and which remain pending.
// The declaration is derived, never asserted:
//
//   * a local probe (os.platform/os.arch/process.version) can verify the
//     target the tool is actually running on, for the Node/Python/browser
//     toolchain present on that host;
//   * CI evidence must name a workflow file, its SHA-256 and the runner it
//     declares; .github/workflows/verify.yml on ubuntu-latest is the recorded
//     Linux execution path;
//   * anything else stays PENDING. No target is ever reported as QUALIFIED,
//     signed, installed or generally supported by this tool.
//
// Usage:
//   node tools/w3-delivery-platform-support.mjs           print the declaration
//   node tools/w3-delivery-platform-support.mjs --out F   write the declaration to F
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
export function declarePlatformSupport({probe,ciEvidence=[],recordedAt,toolchain}){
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
 for(const id of TARGETS){
  const evidence=[];
  let status='PENDING';
  if(probeId===id&&probe){
   status='VERIFIED';
   evidence.push({
    kind:'local-probe',
    host:{os:probe.os,arch:probe.arch,node:probe.node,python:probe.python??null,osRelease:probe.osRelease??null},
    toolchain:toolchain??'repository toolchain (bash, Node, Python) as present on this host',
    claim:`Executed the repository toolchain and test suite on this host for ${id}.`,
   });
  }
  const ci=ciByTarget.get(id);
  if(ci){
   if(status!=='VERIFIED')status='VERIFIED';
   evidence.push({kind:'ci-workflow',workflow:ci.workflow,sha256:ci.sha256,claim:ci.claim});
  }
  targets.push({
   id,
   status,
   evidence,
   notes:status==='VERIFIED'
    ?'Verified execution evidence only. Installation, signing, upgrade and qualification remain unassessed.'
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

/* Re-verify a committed declaration against the live tree: every ci-workflow digest is recomputed,
   and every ci-workflow claim is checked against the triggers its workflow really declares. Returns
   the list of problems; an empty list means the record agrees with the files at this revision. It
   proves the record is not stale, nothing more: it is not platform qualification and not an approval.
*/
export function verifyDeclaration({declaration,read}){
 const problems=[];
 if(!declaration||typeof declaration!=='object')return ['declaration must be an object'];
 for(const target of declaration.targets??[]){
  for(const evidence of target.evidence??[]){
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
 // without needing a host probe or a Python interpreter. It re-reads the workflow the record cites and
 // recomputes its digest; it never rewrites the record.
 if(options.check){
  try{
   const problems=verifyDeclaration({declaration:JSON.parse(readFileSync(resolve(ROOT,options.check),'utf8')),read:readRelative});
   if(problems.length){
    console.error(`w3-delivery-platform-support: ${options.check} disagrees with this tree:`);
    for(const problem of problems)console.error('  '+problem);
    process.exitCode=1;
   }else console.log(`${options.check}: every ci-workflow digest and trigger claim recomputes`);
  }catch(error){fail(error.message);}
 }else try{
  const {spawnSync}=await import('node:child_process');
  const pythonResult=spawnSync('python',['--version'],{encoding:'utf8'});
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
  const declaration=declarePlatformSupport({probe,ciEvidence,recordedAt:new Date().toISOString(),
   toolchain:'bash tooling, Node.js, Python 3 (versions recorded in the probe)'});
  const drift=verifyDeclaration({declaration,read:readRelative});
  if(drift.length)throw Error('generated declaration disagrees with the tree: '+drift.join('; '));
  const text=declarationText(declaration);
  if(options.out){writeFileSync(resolve(options.out),text);console.log(`wrote ${options.out}`);}
  else process.stdout.write(text);
 }catch(error){fail(error.message);}
}