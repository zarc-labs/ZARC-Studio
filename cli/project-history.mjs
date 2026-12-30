/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * Read-only Git history reader for the CLI layer. Lists commits touching a path,
 * resolves a revision and materialises one requirement register at an arbitrary
 * revision by reading its Git blob. Read-only: only rev-parse, rev-list, log,
 * cat-file and show are reachable; every mutating subcommand is refused before it
 * reaches git. No fetch, no remote access, no working-tree or index mutation. */
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {realpathSync,statSync} from 'node:fs';
import {devNull} from 'node:os';
import {platform} from 'node:process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {t} from './cli-i18n.mjs';

const MAX_OUTPUT=4*1024*1024;
const SCOPE='GIT HISTORY RECONSTRUCTION ONLY';
/* Honesty notice, exported so every command output can carry it verbatim. The
   requirement registers are NOT append-only dated records: their record keys are
   id/domain/statement/acceptance/verification_id/method/status/evidence with no
   date, revision or revision-history field. "Register at revision R" is therefore
   answerable only from Git blobs, so this is a Git-based reconstruction and not a
   domain audit trail. Length exceeds the i18n prose-lint window by design (a long
   technical notice, like the limitations strings in tools/ and services/). */
export const LIMITATIONS='Reconstructs requirement-register content from Git history: it reads the Git blob stored at a resolved revision (git cat-file), it does not read a domain audit trail. The requirement registers (requirements/register.json, requirements/trace.json, requirements/features.json) carry no intrinsic per-record dating, no revision field and no revision history; the append-only property of dated records under evidence/ and docs/governance/ does not apply to them. An absent revision or an absent path is reported absent and is never synthesised. This tool claims no verification, conformance, certification, acceptance or approval, and records no reviewer, approver or review date.';

/* Only these read-only Git subcommands are reachable. The allowlist is the single
   guard that keeps the tool read-only; the mutation test perturbs this set. */
const READ_ONLY_SUBCOMMANDS=new Set(['log','rev-list','rev-parse','cat-file','show']);
const REGISTER_PATHS=Object.freeze({
  register:'requirements/register.json',
  trace:'requirements/trace.json',
  features:'requirements/features.json'
});
const OID=/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const REVISION=/^[A-Za-z0-9@][A-Za-z0-9._~^-]{0,127}$/;

function hardenedEnv(){
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
 Object.assign(env,{GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:platform==='win32'?'NUL':devNull,LC_ALL:'C'});
 return env;
}

/* The git invocation shared by both readers: no shell string, args are an array,
   and the repository is addressed with the same no-lock/no-fsmonitor flags so a
   read cannot touch the index. */
const GIT_PREFIX=['--no-optional-locks','-c','core.fsmonitor=false','-c','core.untrackedCache=false'];

/* Runs git with a hardened environment. Returns {code,stdout,stderr} for any git
   exit status (including a non-zero "not found"); throws cliGitUnavailable only for
   an environment failure (missing git binary, timeout, output limit). Never builds a
   shell string: args are an array handed to execFileSync. */
function gitExec(root,args){
 try{
  return {code:0,stdout:execFileSync('git',[...GIT_PREFIX,...args],{cwd:root,env:hardenedEnv(),encoding:'utf8',timeout:15000,maxBuffer:MAX_OUTPUT,stdio:['ignore','pipe','pipe']})};
 }catch(error){
  if(error&&typeof error.status==='number')return {code:error.status,stdout:String(error.stdout??''),stderr:String(error.stderr??'')};
  throw Error(t('cliGitUnavailable'));
 }
}

/* Byte-exact reader, for output whose BYTES are the object under study.
   `encoding:'utf8'` makes execFileSync decode the child's stdout into a JS string,
   and that decode is lossy whenever the bytes are not valid UTF-8: Node replaces
   each ill-formed sequence with U+FFFD, so re-encoding it does not return the
   original bytes. Anything measured from the string — a length, a digest — then
   describes a reconstruction of the object rather than the object, while still
   being labelled as the object. git states a blob's identity as
   sha1("blob <len>\0" + raw bytes), i.e. over the bytes, so object reads go through
   here and only here; the metadata calls return OIDs, times and booleans, which are
   ASCII and survive any encoding. */
function gitBytes(root,args){
 try{
  return {code:0,stdout:execFileSync('git',[...GIT_PREFIX,...args],{cwd:root,env:hardenedEnv(),timeout:15000,maxBuffer:MAX_OUTPUT,stdio:['ignore','pipe','pipe']})};
 }catch(error){
  if(error&&typeof error.status==='number')return {code:error.status,stdout:Buffer.isBuffer(error.stdout)?error.stdout:Buffer.alloc(0),stderr:String(error.stderr??'')};
  throw Error(t('cliGitUnavailable'));
 }
}

function assertWorktreeRoot(directory){
 if(typeof directory!=='string'||!directory||directory.startsWith('-'))throw Error(t('cliGitRootRequired'));
 const root=realpathSync(resolve(directory));
 if(!statSync(root).isDirectory())throw Error(t('cliGitRootDirectory'));
 const inside=gitExec(root,['rev-parse','--is-inside-work-tree']);
 const prefix=gitExec(root,['rev-parse','--show-prefix']);
 if(inside.code!==0||inside.stdout.trim()!=='true'||prefix.code!==0||prefix.stdout!=='\n')throw Error(t('cliGitRootOnly'));
 return root;
}

/* The read-only guard. Any subcommand outside READ_ONLY_SUBCOMMANDS is refused here,
   before git is invoked, so no mutating command (checkout, reset, commit, gc, prune,
   reflog write, ...) can reach the repository through this module. */
export function runReadOnlyGit(directory,args){
 if(!Array.isArray(args)||args.length<1||typeof args[0]!=='string'||!args.every(a=>typeof a==='string'))
  throw Error(t('cliUsage',{usage:'history'}));
 if(!READ_ONLY_SUBCOMMANDS.has(args[0]))throw Error('git subcommand outside read-only allowlist');
 const root=assertWorktreeRoot(directory);
 return gitExec(root,args);
}

function validateRevision(revision){
 if(typeof revision!=='string'||!REVISION.test(revision))throw Error('revision empty or oversized');
}
function validateRepoPath(path){
 if(typeof path!=='string'||!path||path.startsWith('-')||path.startsWith('/')||path.startsWith('\\')||/^[A-Za-z]:/.test(path))
  throw Error('path escapes repository root');
 if(path.split('/').includes('..'))throw Error('path escapes repository root');
}

export function resolveRevision(directory,revision){
 validateRevision(revision);
 const root=assertWorktreeRoot(directory);
 const found=gitExec(root,['rev-parse','--verify','--quiet',revision+'^{commit}']);
 if(found.code!==0||!OID.test(found.stdout.trim()))
  return Object.freeze({scope:SCOPE,status:'absent',revision,limitations:LIMITATIONS});
 return Object.freeze({scope:SCOPE,status:'present',revision,resolvedOid:found.stdout.trim(),limitations:LIMITATIONS});
}

export function listCommits(directory,path){
 validateRepoPath(path);
 const root=assertWorktreeRoot(directory);
 const listed=gitExec(root,['log','--format=%H %ct','--',path]);
 if(listed.code!==0)throw Error(t('cliGitUnavailable'));
 const commits=listed.stdout.split('\n').filter(Boolean).map(line=>{
  const [oid,commitTime]=line.split(' ');
  return {oid,commitTime:Number(commitTime)};
 });
 return Object.freeze({scope:SCOPE,path,commitCount:commits.length,commits,reconstructionBasis:'git log history for '+path,limitations:LIMITATIONS});
}

export function materialiseRegister(directory,name,revision){
 if(!Object.hasOwn(REGISTER_PATHS,name))throw Error('register name outside admitted set');
 const path=REGISTER_PATHS[name];
 const resolved=resolveRevision(directory,revision);
 if(resolved.status==='absent')
  return Object.freeze({...resolved,register:name,path});
 const root=assertWorktreeRoot(directory);
 const commitOid=resolved.resolvedOid;
 const blob=gitExec(root,['rev-parse','--verify','--quiet',commitOid+':'+path]);
 if(blob.code!==0||!OID.test(blob.stdout.trim()))
  return Object.freeze({scope:SCOPE,status:'absent',register:name,path,revision,resolvedOid:commitOid,limitations:LIMITATIONS});
 const blobOid=blob.stdout.trim();
 // The blob is an object, not a string: read it as bytes so the measurements
 // below describe it. `content` stays the UTF-8 rendering of those bytes for the
 // callers that print it, and for a requirements register (JSON, UTF-8 by
 // contract) the rendering is exact; the digest and the length no longer depend
 // on it, so a register committed with ill-formed bytes reports the object it
 // actually holds instead of reporting the round-trip.
 const materialised=gitBytes(root,['cat-file','blob',blobOid]);
 if(materialised.code!==0)throw Error(t('cliGitUnavailable'));
 const bytes=materialised.stdout;
 const content=bytes.toString('utf8');
 return Object.freeze({scope:SCOPE,status:'present',register:name,path,revision,resolvedOid:commitOid,blobOid,
  byteLength:bytes.length,
  sha256:createHash('sha256').update(bytes).digest('hex'),
  content,reconstructionBasis:'git blob at revision '+commitOid+' for '+path,limitations:LIMITATIONS});
}

/* Standalone CLI entry so the module is testable and runnable on its own. */
export function runProjectHistory(args,{out=process.stdout,err=process.stderr}={}){
 try{
  const [command,...rest]=args;
  if(command==='log'&&rest.length===2){out.write(JSON.stringify(listCommits(rest[0],rest[1]))+'\n');return 0;}
  if(command==='resolve'&&rest.length===2){out.write(JSON.stringify(resolveRevision(rest[0],rest[1]))+'\n');return 0;}
  if(command==='register'&&rest.length===3){out.write(JSON.stringify(materialiseRegister(rest[0],rest[1],rest[2]))+'\n');return 0;}
  throw Error(t('cliUsage',{usage:'history log DIRECTORY PATH | history resolve DIRECTORY REVISION | history register DIRECTORY NAME REVISION'}));
 }catch(error){err.write('project-history: '+error.message+'\n');return 1;}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 process.exitCode=runProjectHistory(process.argv.slice(2));
