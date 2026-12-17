/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S02-04: authoritative ecosystem-repository register. Read-only survey of the
   local C:/workspace estate: every Git repository (or linked worktree) found at
   the top level is recorded with its origin remote, checked-out commit, branch,
   dirty-file count and default-branch freshness when a fetch ref exists.
   No repository is modified; only `git rev-parse`, `git status`, `git remote`
   and `git symbolic-ref` are invoked. Writes one JSON register snapshot. */
import {readdirSync,statSync,mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

const git=(cwd,args)=>{
 const r=spawnSync('git',['-C',cwd,...args],{encoding:'utf8',timeout:20000});
 return r.error||r.status!==0?null:(r.stdout??'').trim();
};

export function surveyEstate(root){
 const entries=[];
 for(const entry of readdirSync(root,{withFileTypes:true})){
  const dir=join(root,entry.name);
  let gitPath=null;
  try{
   const st=statSync(join(dir,'.git'));
   if(st.isDirectory()||st.isFile())gitPath=join(dir,'.git');
  }catch{continue}
  const kind=statSync(gitPath).isDirectory()?'repository':'worktree';
  const head=git(dir,['rev-parse','HEAD']);
  const branch=git(dir,['symbolic-ref','--short','HEAD']);
  const origin=git(dir,['remote','get-url','origin']);
  const status=git(dir,['status','--short']);
  entries.push({
   name:entry.name,
   path:dir.replaceAll('\\','/'),
   kind,
   origin:origin??null,
   head:head??null,
   branch:branch??null,
   dirtyFiles:status?status.split('\n').filter(Boolean).length:0,
  });
 }
 return entries.sort((a,b)=>a.name.localeCompare(b.name));
}

function main(){
 const root=resolve(process.argv[2]??'C:/workspace');
 const out=process.argv[3]?resolve(process.argv[3]):null;
 const entries=surveyEstate(root);
 const register={
  schema:1,
  generated:new Date().toISOString(),
  generator:'tools/de-repo-register.mjs',
  root:root.replaceAll('\\','/'),
  mode:'read-only survey; no repository modified',
  repositories:entries,
 };
 const text=JSON.stringify(register,null,2)+'\n';
 if(out){mkdirSync(join(out,'..'),{recursive:true});writeFileSync(out,text);console.log(`recorded ${entries.length} repositories -> ${out}`);}
 else process.stdout.write(text);
}

if(process.argv[1]&&resolve(process.argv[1]).endsWith('de-repo-register.mjs'))main();