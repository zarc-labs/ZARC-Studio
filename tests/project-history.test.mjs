/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {LIMITATIONS,listCommits,resolveRevision,materialiseRegister,runReadOnlyGit,runProjectHistory} from '../cli/project-history.mjs';

const REGISTER='requirements/register.json';
const CONTENT='{"requirements":[{"id":"R-1"}]}';

function fixture(){
 const root=mkdtempSync(join(tmpdir(),'studio-history-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 mkdirSync(join(root,'requirements'),{recursive:true});
 writeFileSync(join(root,'requirements','register.json'),CONTENT);
 git('init','-q','-b','main');
 git('add',REGISTER);
 git('-c','user.name=Studio test','-c','user.email=studio@example.invalid','commit','-qm','fixture register');
 const oid=git('rev-parse','HEAD');
 return {root,git,oid};
}

test('a known revision materialises the exact register bytes with an honest reconstruction basis',()=>{
 const {root,git,oid}=fixture();
 try{
  const result=materialiseRegister(root,'register',oid);
  assert.equal(result.status,'present');
  assert.equal(result.content,CONTENT);
  assert.equal(result.byteLength,Buffer.byteLength(CONTENT,'utf8'));
  assert.equal(result.sha256,createHash('sha256').update(CONTENT,'utf8').digest('hex'));
  assert.equal(result.blobOid,git('rev-parse',oid+':'+REGISTER));
  assert.equal(result.resolvedOid,oid);
  assert.equal(result.register,'register');
  assert.equal(result.path,REGISTER);
  assert.equal(result.scope,'GIT HISTORY RECONSTRUCTION ONLY');
  assert.match(result.reconstructionBasis,/git blob at revision/);
  assert.equal(result.limitations,LIMITATIONS);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('an absent revision and an absent path are reported absent, never synthesised',()=>{
 const {root,oid}=fixture();
 try{
  const missingRevision=resolveRevision(root,'1111111111111111111111111111111111111111');
  assert.equal(missingRevision.status,'absent');
  assert.equal(missingRevision.resolvedOid,undefined);
  assert.equal(missingRevision.limitations,LIMITATIONS);
  // features.json was never committed, so it is absent at the real revision.
  const missingPath=materialiseRegister(root,'features',oid);
  assert.equal(missingPath.status,'absent');
  assert.equal(missingPath.register,'features');
  assert.equal(missingPath.path,'requirements/features.json');
  assert.equal(missingPath.content,undefined);
  assert.equal(missingPath.limitations,LIMITATIONS);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('list commits touching a path returns the git history for that path',()=>{
 const {root,oid}=fixture();
 try{
  const listed=listCommits(root,REGISTER);
  assert.equal(listed.commitCount,1);
  assert.equal(listed.commits[0].oid,oid);
  assert.equal(listed.path,REGISTER);
  assert.equal(listed.limitations,LIMITATIONS);
 }finally{rmSync(root,{recursive:true,force:true});}
});

// THE mutation guard: this single test turns red if the READ_ONLY_SUBCOMMANDS
// allowlist (or its enforcement) in cli/project-history.mjs is removed or widened.
test('a mutating git subcommand is refused before git is invoked',()=>{
 const {root}=fixture();
 try{
  assert.throws(()=>runReadOnlyGit(root,['checkout','-q','HEAD']),/read-only allowlist/);
  assert.throws(()=>runReadOnlyGit(root,['reset','--hard','HEAD']),/read-only allowlist/);
  assert.throws(()=>runReadOnlyGit(root,['gc','--prune=now']),/read-only allowlist/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('absurd revisions and escaping paths are refused',()=>{
 const {root}=fixture();
 try{
  assert.throws(()=>resolveRevision(root,'--help'),/revision/);
  assert.throws(()=>resolveRevision(root,'x'.repeat(200)),/revision/);
  assert.throws(()=>listCommits(root,'../../etc/passwd'),/repository root/);
  assert.throws(()=>listCommits(root,'/etc/passwd'),/repository root/);
  assert.throws(()=>materialiseRegister(root,'../secrets','HEAD'),/admitted set/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('standalone CLI entry writes JSON and refuses a bad command without success output',()=>{
 let out='',err='';
 const capture={out:{write:s=>out+=s},err:{write:s=>err+=s}};
 assert.equal(runProjectHistory(['resolve'],capture),1);
 assert.equal(out,'');
 assert.match(err,/Usage/);
});
