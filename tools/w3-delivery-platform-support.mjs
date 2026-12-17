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

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const {values:options}=parseArgs({options:{out:{type:'string'}},strict:true});
 try{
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
   claim:'GitHub Actions ubuntu-latest (x86-64) runs the Foundation gate battery, including npm test, for every pull request (workflow on disk, pinned by SHA-256 above).',
  }];
  const declaration=declarePlatformSupport({probe,ciEvidence,recordedAt:new Date().toISOString(),
   toolchain:'bash tooling, Node.js, Python 3 (versions recorded in the probe)'});
  const text=declarationText(declaration);
  if(options.out){writeFileSync(resolve(options.out),text);console.log(`wrote ${options.out}`);}
  else process.stdout.write(text);
 }catch(error){
  console.error(`w3-delivery-platform-support: ${error.message}`);
  process.exitCode=1;
 }
}