/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Observation handoff record for the ZARC-side native diagnostics issue
// (zarc-labs/ZARC #1224, WP13/14/17 — issue #473 exit evidence).
//
//   node tools/observation-handoff.mjs --out <path.json> [--repo-root <path>]
//
// Emits one deterministic JSON record that pins, by exact revision and
// sha256 digest, the Studio-side observations the ZARC native diagnostics
// qualification consumes: the runtime bridge sources, the pinned native
// host revision file and the native service source subset evidence.
//
// HONESTY BOUNDARY (binding):
//  - Fail-closed: an absent or malformed runtime/native-host-revision.txt,
//    a missing pinned file or a non-repository root is an explicit error
//    exit, never a placeholder record.
//  - The record claims nothing: acceptance stays NOT RUN, no qualification
//    or physical-deploy assertion is made. It is a handoff of identities
//    and digests, not evidence of execution.
//  - Deterministic: no wall-clock content, so the same repository state
//    reproduces the same bytes.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const HANDOFF_SCHEMA='zarc-studio.observation-handoff/1';
export const REPO_ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const ZARC_REVISION_FILE='runtime/native-host-revision.txt';
export const PINNED_OBSERVATION_FILES=Object.freeze([
 'runtime/bridge.py',
 'runtime/bridge.mjs',
 ZARC_REVISION_FILE,
 'runtime/evidence/native-service-source-subset.json',
]);
export const HANDOFF_TARGET=Object.freeze({
 repository:'zarc-labs/ZARC',
 issue:1224,
 issue_title:'[P1][WP13/14/17] Native diagnostics, deployment and scenario qualification',
 issue_title_source:'docs/governance/audit-snapshots/issue-register-2026-12-16.json',
});

const sha256File=path=>createHash('sha256').update(readFileSync(path)).digest('hex');

export function buildObservationHandoff({repoRoot=REPO_ROOT}={}){
 const root=resolve(repoRoot);
 if(!existsSync(join(root,'.git'))&&spawnSync('git',['-C',root,'rev-parse','--git-dir'],{encoding:'utf8'}).status!==0){
  throw new TypeError('observation handoff requires a git repository root; '+root+' is not one');
 }
 const head=spawnSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'});
 if(head.status!==0||!/^[a-f0-9]{40}$/.test((head.stdout||'').trim())){
  throw new TypeError('git rev-parse HEAD failed at '+root+': '+((head.stderr||'').trim()||head.status));
 }
 const dirty=spawnSync('git',['-C',root,'status','--porcelain'],{encoding:'utf8'});
 if(dirty.status!==0)throw new TypeError('git status failed at '+root+': '+((dirty.stderr||'').trim()||dirty.status));
 const revisionPath=join(root,ZARC_REVISION_FILE);
 if(!existsSync(revisionPath)){
  throw new TypeError('the pinned ZARC native host revision file is absent: '+ZARC_REVISION_FILE);
 }
 const zarcCommit=readFileSync(revisionPath,'utf8').trim();
 if(!/^[a-f0-9]{40}$/.test(zarcCommit)){
  throw new TypeError(ZARC_REVISION_FILE+' does not hold a 40-hex revision: '+JSON.stringify(zarcCommit));
 }
 const missing=PINNED_OBSERVATION_FILES.filter(rel=>!existsSync(join(root,rel)));
 if(missing.length>0){
  throw new TypeError('pinned observation files are absent: '+missing.join(', '));
 }
 const workingTreeDirty=(dirty.stdout||'').trim().length>0;
 return Object.freeze({
  schema:HANDOFF_SCHEMA,
  purpose:'Studio-side observation identities and digests handed off for the ZARC native diagnostics, deployment and scenario qualification issue; a handoff record, never a qualification claim.',
  studio:Object.freeze({repository:'zarc-labs/ZARC-Studio',commit:(head.stdout||'').trim(),working_tree_dirty:workingTreeDirty}),
  zarc:Object.freeze({repository:HANDOFF_TARGET.repository,commit:zarcCommit,pin_source:ZARC_REVISION_FILE}),
  handoff_target:HANDOFF_TARGET,
  observations:Object.freeze(PINNED_OBSERVATION_FILES.map(rel=>Object.freeze({path:rel,sha256:sha256File(join(root,rel))}))),
  honesty:Object.freeze({acceptance:'NOT RUN',qualificationAsserted:false,physical_deploy:false,
   statement:'Exact-revision identities and sha256 digests only. No execution, qualification, physical-deploy or acceptance claim is made by this record.'}),
 });
}

function parseArgs(argv){
 const args=argv.slice(2);
 const flag=name=>{
  const inline=args.find(arg=>arg.startsWith('--'+name+'='));
  if(inline)return inline.slice(name.length+3);
  const index=args.indexOf('--'+name);
  if(index>=0&&index+1<args.length)return args[index+1];
  return undefined;
 };
 return {out:flag('out'),repoRoot:flag('repo-root')??REPO_ROOT};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=parseArgs(process.argv);
 if(!args.out){
  console.error('usage: node tools/observation-handoff.mjs --out <path.json> [--repo-root <path>]\nfail-closed: a missing/malformed pinned revision or a non-repository root is an error exit, never a placeholder record.');
  process.exitCode=2;
 }else{
  try{
   const handoff=buildObservationHandoff({repoRoot:args.repoRoot});
   mkdirSync(dirname(resolve(args.out)),{recursive:true});
   const text=JSON.stringify(handoff,null,2)+'\n';
   writeFileSync(resolve(args.out),text,'utf8');
   console.log(JSON.stringify({out:args.out,schema:handoff.schema,studio_commit:handoff.studio.commit,
    zarc_commit:handoff.zarc.commit,working_tree_dirty:handoff.studio.working_tree_dirty,
    observations:handoff.observations.length,acceptance:handoff.honesty.acceptance},null,1));
  }catch(error){
   console.error('observation handoff failed: '+(error&&error.message?error.message:String(error)));
   process.exitCode=1;
  }
 }
}