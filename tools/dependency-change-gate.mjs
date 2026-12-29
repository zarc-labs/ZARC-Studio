#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * Dependency and contract change gate.
 *
 * Detects changes to the sensitive supply-path surfaces (package.json,
 * package-lock.json, contracts/, schemas/, architecture/boundaries.json) between
 * a base and a head revision and refuses them unless a machine-readable approval
 * record covers each changed path.
 *
 * Authority model (the whole point of the tool): an agent working under delegated
 * authority cannot satisfy this gate. A record with authority DELEGATED_AGENT is
 * recognised as a record but reported as "owner approval outstanding" and the gate
 * FAILS. Only an OWNER record with the full owner fields can satisfy it. This tool
 * issues no approval of its own, authenticates nothing and cannot be used by an
 * agent to mint the record it demands.
 *
 * Out of scope by design and stated in the output: no cryptographic verification of
 * any record (no signature scheme exists in this gate), no check that an OWNER
 * record was written by the person it names, no dependency vulnerability or licence
 * verdict, and no product acceptance. See docs/dependency-change-gate.md.
 *
 * Revision binding has two accepted shapes, both exact: (1) the evaluated range
 * (merge-base..head), and (2) the commit that last modified a covered path inside the
 * range plus that commit's first parent. Shape (2) is not a relaxation: a record
 * cannot contain the SHA of the commit that carries it, so on a push-triggered run the
 * head is the very tip holding the record and an approval written after the change
 * could never bind shape (1). Shape (2) binds the change itself and still goes stale
 * the moment a later commit touches the path again. Measured proof of both the
 * unsatisfiability and the repair: docs/dependency-change-gate.md section 10. */
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const APPROVAL_SCHEMA='zarc-studio.dependency-approval/1';
export const DEFAULT_BASE='origin/pre-main';
export const RECORDS_DIR='evidence/dependency-approvals';
export const SENSITIVE_EXACT=Object.freeze(['package.json','package-lock.json','architecture/boundaries.json']);
export const SENSITIVE_PREFIXES=Object.freeze(['contracts/','schemas/']);
export const AUTHORITIES=Object.freeze(['OWNER','DELEGATED_AGENT']);
const COMMON_FIELDS=['schema','authority','decision','changeId','paths','baseSha','headSha','scopeNote'];
const OWNER_FIELDS=['ownerHandle','decidedAt','evidenceRef'];
export const LIMITATIONS='Record-presence gate only. No cryptographic verification is performed or implied: there is no signature scheme in this tool and none is claimed. It cannot prove that a record was authored by the owner it names. It is not a dependency vulnerability scan, a licence determination, an approval, or product acceptance.';

export const isSensitivePath=path=>typeof path==='string'&&
 (SENSITIVE_EXACT.includes(path)||SENSITIVE_PREFIXES.some(prefix=>path.startsWith(prefix)));

/* git plumbing is confined to read-only diff and rev-parse calls. */
function git(args,cwd){
 try{return execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:32<<20}).trim();}
 catch(error){throw Error('dependency-change-gate: git '+args[0]+' failed: '+(error.stderr??error.message).toString().trim());}
}
export function resolveRef(ref,cwd=process.cwd()){
 try{git(['rev-parse','--verify',ref+'^{commit}'],cwd);return true;}catch{return false;}
}
export function changedPaths({base,head,cwd=process.cwd()}){
 return git(['diff','--name-only',base+'...'+head],cwd).split('\n').filter(Boolean);
}
export function mergeBase({base,head,cwd=process.cwd()}){
 return git(['merge-base',base,head],cwd);
}
/* The commit that last modified one path inside base..head, plus its first parent,
   as {commit,parent}. null when the path has no in-range authoring commit with a
   parent (a root commit) or when nothing changed. --format=%H%n%P keeps it one call.
   History simplification is deliberate: for a path changed on a topic branch and
   merged, git reports the commit that introduced the change, not the merge. */
export function changeBinding({base,head,path,cwd=process.cwd()}){
 const mb=mergeBase({base,head,cwd});
 const out=git(['log','-1','--format=%H%n%P',mb+'..'+head,'--',path],cwd);
 if(!out)return null;
 const [commit,parents='']=out.split('\n');
 const parent=parents.trim().split(/\s+/)[0]??'';
 return commit&&parent?{commit,parent}:null;
}
/* Bindings for every sensitive path in the range, in one pass over the paths. */
export function changeBindings({base,head,paths,cwd=process.cwd()}){
 const bindings={};
 for(const path of paths){const binding=changeBinding({base,head,path,cwd});if(binding)bindings[path]=binding;}
 return bindings;
}
/* Every *.json file in the records directory, parsed leniently: a malformed record
   is a finding, never a crash that hides the rest. */
export function loadRecords(directory=join(resolve(),RECORDS_DIR)){
 if(!existsSync(directory))return {directory,records:[],missing:true};
 const files=readdirSync(directory).filter(name=>name.endsWith('.json')).sort();
 return {directory,missing:false,records:files.map(name=>{
  try{return {file:name,value:JSON.parse(readFileSync(join(directory,name),'utf8'))};}
  catch(error){return {file:name,error:'Unparseable record: '+error.message};}
 })};
}
export function validateRecord(record){
 const problems=[];
 if(record===null||typeof record!=='object'||Array.isArray(record))
  return {valid:false,authority:null,problems:['Record must be a JSON object']};
 for(const field of COMMON_FIELDS)
  if(!Object.hasOwn(record,field))problems.push('Missing required field: '+field);
 if(Object.hasOwn(record,'schema')&&record.schema!==APPROVAL_SCHEMA)
  problems.push('Unsupported schema: '+String(record.schema));
 const authority=record.authority;
 if(Object.hasOwn(record,'authority')&&!AUTHORITIES.includes(authority))
  problems.push('Unknown authority: '+String(authority));
 if(Object.hasOwn(record,'decision')&&record.decision!=='APPROVED')
  problems.push('decision must be APPROVED; a '+String(record.decision)+' record does not authorize a change');
 if(Object.hasOwn(record,'paths')){
  if(!Array.isArray(record.paths)||record.paths.length===0||!record.paths.every(p=>typeof p==='string'&&p.length))
   problems.push('paths must be a non-empty array of path strings');
  else if(record.paths.some(p=>!isSensitivePath(p)&&p!=='**'))
   problems.push('paths may only name sensitive surfaces (or the literal **)');
 }
 for(const field of ['baseSha','headSha'])
  if(Object.hasOwn(record,field)&&!(typeof record[field]==='string'&&/^[a-f0-9]{40}$/.test(record[field])))
   problems.push(field+' must be a full commit SHA');
 if(Object.hasOwn(record,'scopeNote')&&
  !(typeof record.scopeNote==='string'&&record.scopeNote.trim().length>=20))
  problems.push('scopeNote must state the change scope in at least 20 characters');
 if(authority==='OWNER'){
  for(const field of OWNER_FIELDS)
   if(!Object.hasOwn(record,field)||typeof record[field]!=='string'||!record[field].trim())
    problems.push('OWNER record requires '+field);
  if(Object.hasOwn(record,'ownerHandle')&&typeof record.ownerHandle==='string'&&
   !/^@[A-Za-z0-9][A-Za-z0-9._-]{1,38}$/.test(record.ownerHandle)&&record.ownerHandle!=='@unlisted')
   problems.push('ownerHandle must be a GitHub handle beginning with @');
  if(Object.hasOwn(record,'decidedAt')&&typeof record.decidedAt==='string'&&
   !/^\d{4}-\d{2}-\d{2}([T ].*)?$/.test(record.decidedAt))
   problems.push('decidedAt must be a date or timestamp');
  if(record.humanReview===false)problems.push('OWNER record cannot assert humanReview:false');
 }
 if(authority==='DELEGATED_AGENT'){
  if(typeof record.provenanceToken!=='string'||!/^DELEGATED_AGENT[A-Z0-9_.-]*$/.test(record.provenanceToken))
   problems.push('DELEGATED_AGENT record requires a provenanceToken of the form DELEGATED_AGENT_*');
  if(record.humanReview===true)
   problems.push('DELEGATED_AGENT record must not claim humanReview:true');
 }
 return {valid:problems.length===0,authority:AUTHORITIES.includes(authority)?authority:null,problems};
}
/* A record covers a changed path when it names it exactly, names its directory
   with a trailing slash, or uses the literal ** scope. */
export function recordCovers(record,paths,path){
 return paths.some(entry=>entry==='**'||entry===path||
  (entry.endsWith('/')?path.startsWith(entry):path.startsWith(entry+'/')));
}
/* Simplified CODEOWNERS matching for the coverage diagnostic: exact file, or the
   path sitting under a directory pattern. Full gitignore-style globbing is not
   implemented here and is not claimed. */
export function ownerCoverage(codeownersText,path){
 const lines=(codeownersText??'').split(/\r?\n/)
  .filter(line=>line.trim()&&!line.trim().startsWith('#'));
 if(lines.length===0)return {covered:false,patterns:[],entries:0};
 const patterns=[];
 for(const line of lines){
  const [pattern,...owners]=line.trim().split(/\s+/);
  if(!owners.length)continue;
  const normalized=pattern.replace(/^\/+/,'').replace(/\/?\*\*$/,'');
  if(!normalized||normalized==='*')continue;
  if(path===normalized||path.startsWith(normalized.endsWith('/')?normalized:normalized+'/'))patterns.push(pattern);
 }
 return {covered:patterns.length>0,patterns,entries:lines.length};
}
export function evaluateChange({changes,records,codeownersText=null,baseSha=null,headSha=null,bindings=null}){
 const sensitive=[...new Set(changes.filter(isSensitivePath))].sort();
 const findings=[];
 const parsed=(records??[]).map(entry=>entry.error
  ?{file:entry.file,valid:false,authority:null,problems:[entry.error],value:null}
  :{file:entry.file,...validateRecord(entry.value),value:entry.value});
 for(const record of parsed.filter(item=>!item.valid))
  findings.push({code:'APPROVAL_RECORD_INVALID',file:record.file,problems:record.problems});
 const usable=parsed.filter(item=>item.valid);
 /* Two bindings are accepted, and both are still exact (see the header note above). */
 const rangeBindable=Boolean(baseSha&&headSha);
 /* Fail-closed when the caller has no range to bind. The previous form was `!rangeBindable || …`,
    which made EVERY record match as soon as baseSha/headSha were absent: revision binding stopped
    being a condition at all and matching degraded to path-name matching alone, so a stale record or
    one bound to an unrelated range satisfied the gate and APPROVAL_REVISION_MISMATCH could never
    fire. With no range, only the change-commit binding can authorize anything. run() refuses an
    unresolvable range before it reaches here; this is the predicate-level guard so that no caller of
    the exported function inherits the leak. */
 const matchesRange=item=>rangeBindable&&
  (item.value.baseSha===baseSha&&item.value.headSha===headSha);
 const matchesChange=(item,path)=>{
  const binding=bindings&&bindings[path];
  return Boolean(binding)&&item.value.baseSha===binding.parent&&item.value.headSha===binding.commit;
 };
 const unused=[];
 const ownerRecords=usable.filter(item=>item.authority==='OWNER');
 const agentRecords=usable.filter(item=>item.authority==='DELEGATED_AGENT');
 const satisfies=(item,path)=>(matchesRange(item)||matchesChange(item,path))&&
  recordCovers(item.value,item.value.paths,path);
 /* Computed before the record loop: whether a path is authorized is a property of the
    records that bind this run, not of the history that merely mentions the path. */
 const uncovered=sensitive.filter(path=>!ownerRecords.some(item=>satisfies(item,path)));
 for(const record of usable){
  const addressesSensitive=sensitive.some(path=>recordCovers(record.value,record.value.paths,path));
  const bindsChange=addressesSensitive&&
   sensitive.some(path=>recordCovers(record.value,record.value.paths,path)&&matchesChange(record,path));
  /* A stale record is only dangerous where this run would otherwise lean on it. Where every
     path it names is already authorized by a record bound to this change, it authorizes nothing
     and is reported as unused history instead of refused. Measured reason (docs section 11): a
     record can never bind a range that did not exist when it was written, so an unconditional
     finding here made every path named by any historical record permanently unapprovable — on
     2026-12-21 the landed architecture/boundaries.json approval passed every coverage test and
     the run still exited 1 because an earlier wave-4 record named the same path. */
  const couldBeReliedOn=addressesSensitive&&uncovered.some(path=>recordCovers(record.value,record.value.paths,path));
  record.boundMismatch=!matchesRange(record)&&!bindsChange;
  if(record.boundMismatch&&couldBeReliedOn)
   findings.push({code:'APPROVAL_REVISION_MISMATCH',file:record.file,
    message:'Record binds '+record.value.baseSha+'..'+record.value.headSha+
     ', which is neither the evaluated '+baseSha+'..'+headSha+' nor the commit that made a covered'+
     ' sensitive change. A stale record does not authorize this change.'});
  if(record.boundMismatch&&!couldBeReliedOn)unused.push(record.file);
 }
 for(const path of uncovered){
  const agentOnly=agentRecords.some(item=>recordCovers(item.value,item.value.paths,path));
  findings.push(agentOnly
   ?{code:'OWNER_APPROVAL_OUTSTANDING',path,message:'Only a DELEGATED_AGENT record covers '+path+
     '. A delegated agent cannot self-approve a dependency or contract change; owner approval is outstanding.'}
   :{code:'APPROVAL_RECORD_MISSING',path,message:'No approval record covers '+path});
 }
 if(sensitive.length&&!records?.length)
  findings.push({code:'NO_APPROVAL_RECORDS',message:'No approval records found in the records directory'});
 return {
  verdict:findings.length===0?'PASS':'FAIL',
  sensitivePaths:sensitive,
  changedPathCount:changes.length,
  changeBindings:Object.fromEntries(sensitive
   .filter(path=>bindings&&bindings[path]).map(path=>[path,bindings[path]])),
  records:parsed.map(item=>({file:item.file,valid:item.valid,authority:item.authority,
   problems:item.problems??[],paths:item.value?.paths??[],
   satisfiesGate:item.valid&&item.authority==='OWNER'})),
  ownerCoverage:sensitive.map(path=>({path,...ownerCoverage(codeownersText,path)})),
  unusedStaleRecords:unused,
  findings
 };
}
export function formatReport(result,{directory,directoryMissing,json=false,limitations=LIMITATIONS}={}){
 if(json)return JSON.stringify({...result,recordsDirectory:directory,recordsDirectoryMissing:directoryMissing,
  limitations},null,1);
 const lines=[];
 lines.push('Dependency/contract change gate: '+result.verdict);
 lines.push('Approval records directory: '+directory+(directoryMissing?' (absent)':''));
 lines.push('Base...head sensitive changes: '+(result.sensitivePaths.length||'none'));
 for(const path of result.sensitivePaths){
  lines.push('  changed  '+path);
  const binding=result.changeBindings?.[path];
  /* Printed so an approver can bind a record to the change without guessing SHAs. */
  if(binding)lines.push('  author   '+path+' <- commit '+binding.commit+' (parent '+binding.parent+')');
 }
 for(const coverage of result.ownerCoverage)lines.push('  CODEOWNERS '+(coverage.covered?'match '+coverage.patterns.join(' '):'NO ENTRY')+' for '+coverage.path);
 for(const record of result.records)lines.push('  record   '+(record.file??'')+' authority='+
  (record.authority??'-')+' valid='+record.valid+' satisfiesGate='+record.satisfiesGate);
 /* Printed rather than dropped: an unused stale record is not an error, but silence about it
    would let a reader mistake "did not fail" for "authorized this run". */
 for(const file of result.unusedStaleRecords??[])lines.push('  unused   '+file+
  ' (binds a revision range outside this run; authorizes nothing here)');
 for(const finding of result.findings){
  lines.push((result.verdict==='PASS'?'  note ':'  GATE_FAIL ')+finding.code+
   (finding.path?' ('+finding.path+')':'')+': '+(finding.message??(finding.problems??[]).join('; ')));
 }
 if(result.verdict==='PASS'&&result.sensitivePaths.length)
  lines.push('  Owner records cover every sensitive change. No independent review, licence verdict or security assessment is implied.');
 lines.push('  Scope: '+limitations);
 return lines.join('\n');
}
function parseArgs(argv){
 const options={base:DEFAULT_BASE,head:'HEAD',records:null,json:false,help:false};
 for(let index=0;index<argv.length;index+=1){
  const arg=argv[index],next=()=>{index+=1;return argv[index];};
  if(arg==='--base')options.base=next();
  else if(arg==='--head')options.head=next();
  else if(arg==='--records')options.records=next();
  else if(arg==='--json')options.json=true;
  else if(arg==='--help')options.help=true;
  else throw Error('Unknown argument: '+arg);
 }
 return options;
}
const HELP='Usage: node tools/dependency-change-gate.mjs [--base REF] [--head REF] [--records DIR] [--json]\n'+
 ' Defaults: --base '+DEFAULT_BASE+' --head HEAD --records '+RECORDS_DIR+'\n'+
 ' Fails when a sensitive path changed without a valid OWNER approval record covering it.\n'+
 ' A DELEGATED_AGENT record never satisfies the gate.\n'+
 ' No cryptographic verification is performed; see docs/dependency-change-gate.md.';
export function run(argv=process.argv.slice(2),{cwd=process.cwd()}={}){
 let options;
 try{options=parseArgs(argv);}
 catch(error){console.error(String(error.message));console.error(HELP);return 2;}
 if(options.help){console.log(HELP);return 0;}
 const root=resolve(cwd);
 if(!resolveRef(options.base,root)||!resolveRef(options.head,root)){
  console.error('dependency-change-gate: cannot resolve '+options.base+' or '+options.head+
   '; the gate did not evaluate anything. Fetch the history the refs need (checkout with fetch-depth) and re-run.');
  return 2;
 }
 let baseSha=null,headSha=null,rangeError=null;
 /* The range SHAs are resolved before anything is compared, because an unresolvable range must not
    reach record matching at all. Measured reason for the ordering: `git diff base...head` is the
    first call that needs a merge base, so a range whose endpoints share no ancestor (a shallow or
    grafted checkout, or unrelated histories) threw out of run() as an uncaught error and exited 1
    with a stack trace — which the workflow reads as "violations found" instead of "NOT EVALUATED" —
    while a failure confined to this resolution step left both SHAs null and passed them into
    evaluateChange(), where a null range makes every record match its binding vacuously. Both routes
    now refuse with the same code 2 the unresolvable-ref check and the degenerate range use. */
 try{baseSha=mergeBase({base:options.base,head:options.head,cwd:root});headSha=git(['rev-parse',options.head],cwd=root);}
 catch(error){baseSha=null;headSha=null;rangeError=String(error.message).replace(/[:\s]+$/,'');}
 if(!baseSha||!headSha){
  console.log('Dependency/contract change gate: NOT EVALUATED\nThe range '+options.base+'...'+options.head+
   ' does not resolve to a merge base and a head commit, so no change was compared.'+
   (rangeError?'\n  git     '+rangeError:'')+
   '\nRefusing rather than matching approval records against an unbound range: with no range every record matches its revision binding vacuously, which is a pass the gate never earned. An unresolvable range is not a pass.\n  Scope: '+LIMITATIONS);
  return 2;
 }
 let changes;
 try{changes=changedPaths({base:options.base,head:options.head,cwd:root});}
 catch(error){
  console.log('Dependency/contract change gate: NOT EVALUATED\nThe range '+options.base+'...'+options.head+
   ' resolved but could not be diffed, so no change was compared.\n  git     '+
   String(error.message).replace(/[:\s]+$/,'')+
   '\nThere is nothing to authorize and no verdict to report for a range that was not evaluated. An uncomparable range is not a pass.\n  Scope: '+LIMITATIONS);
  return 2;
 }
 const sensitive=[...new Set(changes.filter(isSensitivePath))];
 /* Bindings are read-only git plumbing; if they cannot be computed the range binding
    alone still applies, so a plumbing failure degrades to the stricter behaviour. */
 let bindings=null;
 if(sensitive.length){
  try{bindings=changeBindings({base:options.base,head:options.head,paths:sensitive,cwd:root});}
  catch{bindings=null;}
 }
 const directory=options.records?resolve(root,options.records):join(root,RECORDS_DIR);
 const loaded=loadRecords(directory);
 let codeownersText=null;
 try{codeownersText=readFileSync(join(root,'CODEOWNERS'),'utf8');}catch{codeownersText=null;}
 /* A degenerate range evaluates nothing and would report a vacuous PASS: dispatching the pilot at
    the tip it already sits on makes base resolve to head. Refuse it as code 2, like an
    unresolvable ref, so an empty comparison can never stand in for an approved promotion. */
 if(baseSha&&baseSha===headSha){
  console.log('Dependency/contract change gate: NOT EVALUATED\nBase and head resolve to the same commit ('+
   baseSha+'), so no change was compared. An empty range is not a pass.\n  Scope: '+LIMITATIONS);
  return 2;
 }
 const result=evaluateChange({changes,records:loaded.records,codeownersText,baseSha,headSha,bindings});
 console.log(formatReport(result,{directory,
  directoryMissing:loaded.missing,limitations:LIMITATIONS,json:options.json}));
 return result.verdict==='PASS'?0:1;
}
const invoked=fileURLToPath(import.meta.url);
if(process.argv[1]&&resolve(process.argv[1])===invoked)process.exitCode=run();
