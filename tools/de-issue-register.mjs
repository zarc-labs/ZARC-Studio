/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* S02-18: systematic issue register. Read-only `gh issue list` survey across
   the ecosystem repositories. If gh is unavailable or unauthenticated the
   failure is recorded verbatim per repository - never silently skipped.
   Writes one JSON issue-register snapshot. */
import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

const REPOS=['zarc-labs/ZARC','zarc-labs/ZARC-Studio','zarc-labs/OAIF'];
const FIELDS='number,title,state,labels,createdAt,updatedAt,assignees';

export function surveyIssues(repos=REPOS,{limit=300}={}){
 const entries=repos.map(repo=>{
  const run=(state)=>{
   const r=spawnSync('gh',['issue','list','--repo',repo,'--state',state,'--limit',String(limit),'--json',FIELDS],{encoding:'utf8',timeout:60000});
   if(r.error)return {state,error:String(r.error.message??r.error)};
   if(r.status!==0)return {state,error:(r.stderr||'').trim()||`gh exited ${r.status}`};
   try{return {state,issues:JSON.parse(r.stdout||'[]')}}
   catch{return {state,error:'unparseable gh output'}}
  };
  const open=run('open'),closed=run('closed');
  const entry={repo,open,closed};
  if(open.issues)entry.openCount=open.issues.length;
  if(closed.issues)entry.closedCount=closed.issues.length;
  entry.complete=Boolean(open.issues&&closed.issues);
  return entry;
 });
 return entries;
}

function main(){
 const out=process.argv[2]?resolve(process.argv[2]):null;
 const entries=surveyIssues();
 const register={schema:1,generated:new Date().toISOString(),generator:'tools/de-issue-register.mjs',
  tool:'GitHub CLI (gh) issue list; read-only',repositories:entries,
  honestNote:'Repositories whose gh call failed carry the verbatim gh error; no issue data is invented.'};
 const text=JSON.stringify(register,null,2)+'\n';
 if(out){mkdirSync(join(out,'..'),{recursive:true});writeFileSync(out,text);
  const ok=entries.filter(e=>e.complete).length;
  console.log(`issue register: ${ok}/${entries.length} repositories surveyed -> ${out}`);
 }else process.stdout.write(text);
}

if(process.argv[1]&&resolve(process.argv[1]).endsWith('de-issue-register.mjs'))main();