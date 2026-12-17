/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseGitStatus,readProjectGitStatus,runProjectGitStatus} from '../cli/project-git-status.mjs';

const oid='a'.repeat(40);
const headers='# branch.oid '+oid+'\0# branch.head main\0';
test('porcelain parser reports branch, local divergence and conflicts without paths',()=>{
 const value=parseGitStatus(headers+'# branch.upstream origin/main\0# branch.ab +2 -3\0u UU N... 100644 100644 100644 100644 a b c conflict\0? untracked\nname\0');
 assert.equal(value.head,oid);
 assert.equal(value.upstream,'origin/main');
 assert.equal(value.ahead,2);assert.equal(value.behind,3);
 assert.equal(value.conflicted,1);assert.equal(value.untracked,1);
 assert.equal(value.clean,false);
 assert.equal(JSON.stringify(value).includes('untracked\\nname'),false);
});
test('refuse truncated, malformed, duplicate and unsupported status streams',()=>{
 for(const value of ['',headers.slice(0,-1),headers+'# branch.head again\0',headers+'# branch.ab +1 -2\0',headers+'2 R. rename\0',headers+'# branch.upstream main\0# branch.ab +99999999999999999 -0\0']){
  assert.throws(()=>parseGitStatus(value));
 }
});
test('actual local Git checkout reports unborn, clean, staged, unstaged and detached state without changing the index',()=>{
 const root=mkdtempSync(join(tmpdir(),'studio-git-status-'));
 const git=(...args)=>execFileSync('git',['-C',root,...args],{stdio:['ignore','pipe','pipe']});
 try{
  git('init','-q','-b','main');
  assert.equal(readProjectGitStatus(root).head,null);
  writeFileSync(join(root,'tracked.txt'),'one');
  writeFileSync(join(root,'new file.txt'),'new');
  assert.equal(readProjectGitStatus(root).untracked,2);
  git('add','tracked.txt');
  assert.equal(readProjectGitStatus(root).staged,1);
  git('-c','user.name=Studio test','-c','user.email=studio@example.invalid','commit','-qm','fixture');
  rmSync(join(root,'new file.txt'));
  assert.equal(readProjectGitStatus(root).clean,true);
  writeFileSync(join(root,'tracked.txt'),'two');
  git('add','tracked.txt');writeFileSync(join(root,'tracked.txt'),'three');
  const index=readFileSync(join(root,'.git','index'));
  const state=readProjectGitStatus(root);
  assert.equal(state.staged,1);assert.equal(state.unstaged,1);
  assert.deepEqual(readFileSync(join(root,'.git','index')),index);
  git('checkout','--detach','-q','HEAD');
  assert.equal(readProjectGitStatus(root).branch,'(detached)');
  mkdirSync(join(root,'nested'));
  assert.throws(()=>readProjectGitStatus(join(root,'nested')),/worktree root/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('CLI refusal produces no success output',()=>{
 let out='',err='';
 assert.equal(runProjectGitStatus([],{out:{write:s=>out+=s},err:{write:s=>err+=s}}),1);
 assert.equal(out,'');assert.match(err,/Usage/);
});
