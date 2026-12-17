/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// OAIF conformance-testing hook (mission §26, item S26-08). This tooling-layer
// hook enumerates and optionally executes the conformance checks that the OAIF
// repository itself publishes under conformance/, against the sibling OAIF
// checkout. It adds no OAIF content of its own.
//
// HONESTY BOUNDARY (absolute): OAIF draft contracts are REVIEW_ONLY and their
// approval is PENDING (mission §26). A passing check here is REVIEW_ONLY
// evidence about draft review scripts; it is never a conformance claim, an
// admission, or an acceptance. The report says so in every run.
//
// ROOT RESOLUTION mirrors the documented interface of
// tools/oaif-consumer-source.mjs (OAIF_STUDIO_ROOT wins; otherwise ../../OAIF
// resolved against the Studio repository root). That file is owned by a
// parallel workstream, so this hook re-states the documented contract instead
// of importing it; see the integration contract in
// C:\workspace\studio-scratch\W2-RUNTIME\findings.md.
import {spawnSync} from 'node:child_process';
import {readdirSync,statSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const HOOK_SCHEMA='studio.oaif-conformance-hook/1';
export const ROOT_ENVIRONMENT_VARIABLE='OAIF_STUDIO_ROOT';
export const DEFAULT_ROOT_SPECIFIER='../../OAIF';
export const DEFAULT_TIMEOUT_MS=120000;
const REPOSITORY_ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');

export function resolveOaifRoot({env=process.env,repositoryRoot=REPOSITORY_ROOT}={}){
 const supplied=env?.[ROOT_ENVIRONMENT_VARIABLE];
 if(typeof supplied==='string'&&supplied.trim()!==''){
  const specifier=supplied.trim();
  return {root:resolve(repositoryRoot,specifier),source:'environment',specifier};
 }
 return {root:resolve(repositoryRoot,DEFAULT_ROOT_SPECIFIER),source:'default',specifier:DEFAULT_ROOT_SPECIFIER};
}

/** List the conformance checks the OAIF checkout publishes (check-*.mjs). */
export function listConformanceChecks(root){
 const directory=join(root,'conformance');
 let entries;
 try{entries=readdirSync(directory,{withFileTypes:true});}
 catch{return {available:false,reason:'OAIF conformance directory not readable at '+directory,checks:[]};}
 const checks=entries.filter(entry=>entry.isFile()&&entry.name.endsWith('.mjs')&&entry.name.startsWith('check')).map(entry=>entry.name).sort();
 if(!checks.length)return {available:false,reason:'OAIF conformance directory publishes no check scripts',checks:[]};
 return {available:true,reason:null,checks};
}

const defaultRunner=(script,options)=>spawnSync(process.execPath,[script],options);

/**
 * Execute selected OAIF conformance checks with the checkout's own node
 * scripts. `runner` is injectable for hermetic tests; the default spawns the
 * current node against each check with the OAIF checkout as cwd.
 */
export function runConformanceHook({root,checks,timeoutMs=DEFAULT_TIMEOUT_MS,runner=defaultRunner,env=process.env}={}){
 if(typeof root!=='string'||!root)throw new TypeError('OAIF checkout root required');
 if(!Array.isArray(checks)||!checks.length)throw new TypeError('at least one check must be selected');
 if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1000||timeoutMs>600000)throw new TypeError('timeout must be 1000..600000 ms');
 const results=checks.map(check=>{
  if(!/^check[A-Za-z0-9._-]*\.mjs$/.test(check))return {check,status:'error',exit_code:null,reason:'check name refused'};
  const script=join(root,'conformance',check);
  let information;
  try{information=statSync(script);}catch{return {check,status:'error',exit_code:null,reason:'check script not present in the checkout'};}
  if(!information.isFile())return {check,status:'error',exit_code:null,reason:'check script is not a regular file'};
  const outcome=runner(script,{cwd:root,stdio:'pipe',timeout:timeoutMs,env});
  if(outcome.error)return {check,status:'error',exit_code:null,reason:String(outcome.error.message).slice(0,512)};
  if(outcome.signal)return {check,status:'timeout',exit_code:outcome.status??null};
  return {check,status:outcome.status===0?'pass':'fail',exit_code:outcome.status??null,
   output_tail:typeof outcome.stdout==='string'?outcome.stdout.slice(-2000):null};
 });
 const summary={pass:results.filter(r=>r.status==='pass').length,fail:results.filter(r=>r.status==='fail').length,
  timeout:results.filter(r=>r.status==='timeout').length,error:results.filter(r=>r.status==='error').length};
 return {
  schema:HOOK_SCHEMA,review_only:true,normative:false,contract_approval:'PENDING',acceptance:'NOT RUN',
  conformance_claim:'NONE — OAIF drafts are REVIEW_ONLY; passing draft review scripts is not conformance',
  root,checks:results,summary,
 };
}

function usage(){
 return 'usage: node tools/oaif-conformance-hook.mjs (--checks=a.mjs,b.mjs | --all) [--timeout=ms] [--out=path.json]\n'+
  'Set OAIF_STUDIO_ROOT to the sibling OAIF checkout (default ../../OAIF).';
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=process.argv.slice(2);
 const flag=name=>args.find(arg=>arg.startsWith('--'+name+'='))?.slice(name.length+3);
 const root=resolveOaifRoot();
 const listed=listConformanceChecks(root.root);
 if(!listed.available){console.error('OAIF conformance unavailable: '+listed.reason);process.exitCode=1;}
 else{
  const all=args.includes('--all');
  const selected=all?listed.checks:(flag('checks')??'').split(',').map(x=>x.trim()).filter(Boolean);
  if(!selected.length){console.error(usage());console.error('available checks: '+listed.checks.join(', '));process.exitCode=2;}
  else{
   const unknown=selected.filter(check=>!listed.checks.includes(check));
   if(unknown.length){console.error('unknown checks: '+unknown.join(', '));process.exitCode=2;}
   else{
    const report=runConformanceHook({root:root.root,checks:selected,timeoutMs:Number(flag('timeout')??DEFAULT_TIMEOUT_MS)});
    const text=JSON.stringify(report,null,2);
    const out=flag('out');
    if(out){
     const {writeFileSync}=await import('node:fs');
     writeFileSync(out,text,'utf8');
     console.error('report written to '+out);
    }
    console.log(text);
    process.exitCode=report.summary.fail+report.summary.error>0?1:0;
   }
  }
 }
}