/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * Explicit, trusted local Git status. No mutation, fetch or remote access. */
import {execFileSync} from 'node:child_process';
import {realpathSync,statSync} from 'node:fs';
import {devNull} from 'node:os';
import {platform} from 'node:process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const MAX_OUTPUT=4*1024*1024;
import {t} from './cli-i18n.mjs';
function git(cwd,args){
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_/i.test(k)));
 Object.assign(env,{GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:platform==='win32'?'NUL':devNull,LC_ALL:'C'});
 try{return execFileSync('git',['--no-optional-locks','-c','core.fsmonitor=false','-c','core.untrackedCache=false',...args],{cwd,env,encoding:'utf8',timeout:15000,maxBuffer:MAX_OUTPUT,stdio:['ignore','pipe','pipe']});}
 catch{throw Error(t('cliGitUnavailable'));}
}

export function parseGitStatus(text){
 if(typeof text!=='string'||!text.endsWith('\0'))throw Error(t('cliGitStream'));
 const report={head:null,branch:null,upstream:null,ahead:null,behind:null,staged:0,unstaged:0,untracked:0,conflicted:0,clean:false};
 const seen=new Set();
 for(const entry of text.slice(0,-1).split('\0')){
  if(entry.startsWith('# ')){
   const match=/^# branch\.(oid|head|upstream|ab) (.+)$/.exec(entry);
   if(!match||seen.has(match[1]))throw Error(t('cliGitHeader'));
   const [,key,value]=match;seen.add(key);
   if(key==='oid'){
    if(value!=='(initial)'&&!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value))throw Error(t('cliGitIdentity'));
    report.head=value==='(initial)'?null:value;
   }else if(key==='head')report.branch=value;
   else if(key==='upstream')report.upstream=value;
   else {
    const ab=/^\+(\d+) -(\d+)$/.exec(value);
    if(!ab||!ab.slice(1).map(Number).every(Number.isSafeInteger))throw Error(t('cliGitCounts'));
    [report.ahead,report.behind]=ab.slice(1).map(Number);
   }
  }else if(entry.startsWith('? ')&&entry.length>2)report.untracked++;
  else if(/^u [ADU]{2} /.test(entry))report.conflicted++;
  else if(/^1 [MTAD.]{2} /.test(entry)){
   if(entry[2]!=='.')report.staged++;
   if(entry[3]!=='.')report.unstaged++;
  }else throw Error(t('cliGitRecord'));
 }
 if(!seen.has('oid')||!seen.has('head')||(seen.has('ab')&&!seen.has('upstream')))throw Error(t('cliGitHeaders'));
 report.clean=!(report.staged||report.unstaged||report.untracked||report.conflicted);
 return Object.freeze(report);
}

export function readProjectGitStatus(directory){
 if(typeof directory!=='string'||!directory||directory.startsWith('-'))throw Error(t('cliGitRootRequired'));
 const root=realpathSync(resolve(directory));
 if(!statSync(root).isDirectory())throw Error(t('cliGitRootDirectory'));
 if(git(root,['rev-parse','--is-inside-work-tree']).trim()!=='true'||git(root,['rev-parse','--show-prefix'])!=='\n')throw Error(t('cliGitRootOnly'));
 return parseGitStatus(git(root,['status','--porcelain=v2','--branch','-z','--untracked-files=normal','--ignore-submodules=all','--no-renames']));
}

export function runProjectGitStatus(args,{out=process.stdout,err=process.stderr}={}){
 try{
  if(args.length!==1)throw Error(t('cliGitUsage'));
  out.write(JSON.stringify(readProjectGitStatus(args[0]))+'\n');return 0;
 }catch(error){err.write('project-git-status: '+error.message+'\n');return 1;}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 process.exitCode=runProjectGitStatus(process.argv.slice(2));
