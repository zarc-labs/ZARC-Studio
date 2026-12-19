/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// OAIF conformance-testing hook (mission §26, item S26-08). This tooling-layer
// hook enumerates and optionally executes the conformance checks that the OAIF
// repository publishes under conformance/, against the sibling OAIF checkout.
// It adds no OAIF content of its own.
//
// SIBLING-CHECKOUT DEPENDENCY (measured 2026-12-19, recorded here so a reader
// never has to guess): this hook IS dependent on sibling-checkout discovery.
// DEFAULT_ROOT_SPECIFIER below is '../../OAIF' and the CLI resolves that path.
// Consequences of that dependency, measured rather than assumed:
//   - OAIF upstream main is ad1c341323eaf854df4a1cf79b1de8c37c2505f1
//     (origin/main == origin/pre-main) and publishes NO conformance/ path and NO
//     candidates/ path anywhere in its 133-file tree.
//   - The frozen 2.0.0 candidate revision 932cdee7d47ff94adbf844ca27daca90bb932a30
//     likewise publishes no conformance/ path and no candidates/ path.
//   - The legacy revision this repo's xrepo tooling pins,
//     d5e841f82bcedac9b63a7b71b7390f444e53927f, DOES publish conformance/check-*.mjs
//     and candidates/0.1.0-candidate.1/.
// So an absent conformance/ directory is normally a statement about which
// revision the sibling holds, not about a local filesystem fault. This tool used
// to report that as a bare unreadable-directory line and exit; it now reports an
// explicit UNRESOLVED state as machine-readable JSON and names the candidate
// authority document instead of degrading silently.
//
// HONESTY BOUNDARY (absolute): OAIF draft contracts are REVIEW_ONLY and their
// approval is PENDING (mission §26). A passing check here is REVIEW_ONLY
// evidence about draft review scripts; it is never a conformance claim, an
// admission, or an acceptance. The report says so in every run. Nothing in this
// file authorises a cutover, an admission, a release, an approval, an audit or a
// qualification, and nothing here records a human reviewer: upstream still
// records normative_admission NOT_APPROVED and consumer_cutover NOT_AUTHORIZED.
//
// ROOT RESOLUTION mirrors the documented interface of
// tools/oaif-consumer-source.mjs (OAIF_STUDIO_ROOT wins; otherwise ../../OAIF
// resolved against the Studio repository root). That file is owned by a
// parallel workstream, so this hook re-states the documented contract instead
// of importing it; see the integration contract in
// C:\workspace\studio-scratch\W2-RUNTIME\findings.md. The two implementations
// are deliberately independent; tests/oaif-root-discovery.test.mjs asserts they
// agree rather than merging them.
//
// The 2.0.0 candidate pin document (docs/oaif-2.0.0-candidate-pin.json) is
// produced by the unmerged PR #813 and does NOT exist on pre-main. Its absence
// is therefore a reported state, never an import failure: this file reads it
// with fs and reports it, it never imports it.
import {spawnSync} from 'node:child_process';
import {readFileSync,readdirSync,statSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const HOOK_SCHEMA='studio.oaif-conformance-hook/1';
export const ROOT_ENVIRONMENT_VARIABLE='OAIF_STUDIO_ROOT';
export const DEFAULT_ROOT_SPECIFIER='../../OAIF';
export const DEFAULT_TIMEOUT_MS=120000;
/** This tool reads a sibling checkout and nothing else. Recorded, not implied. */
export const SIBLING_CHECKOUT_DEPENDENT=true;
/** Candidate authority documents, preferred first. Neither is imported. */
export const CANDIDATE_DOCUMENTS=Object.freeze([
 Object.freeze({document:'docs/oaif-2.0.0-candidate-pin.json',kind:'CANDIDATE_PIN'}),
 Object.freeze({document:'docs/oaif-2.0.0-candidate-reference.json',kind:'CANDIDATE_REFERENCE'}),
]);
/** Upstream revisions measured on 2026-12-19, quoted in reasons only. */
export const MEASURED_UPSTREAM_REVISIONS=Object.freeze({
 main:'ad1c341323eaf854df4a1cf79b1de8c37c2505f1',
 candidate:'932cdee7d47ff94adbf844ca27daca90bb932a30',
 legacy_pinned:'d5e841f82bcedac9b63a7b71b7390f444e53927f',
 measured_on:'2026-12-19',
});
const REPOSITORY_ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const CONFORMANCE_CLAIM='NONE — OAIF drafts are REVIEW_ONLY; passing draft review scripts is not conformance';

export function resolveOaifRoot({env=process.env,repositoryRoot=REPOSITORY_ROOT}={}){
 const supplied=env?.[ROOT_ENVIRONMENT_VARIABLE];
 if(typeof supplied==='string'&&supplied.trim()!==''){
  const specifier=supplied.trim();
  return {root:resolve(repositoryRoot,specifier),source:'environment',specifier};
 }
 return {root:resolve(repositoryRoot,DEFAULT_ROOT_SPECIFIER),source:'default',specifier:DEFAULT_ROOT_SPECIFIER};
}

const defaultRevisionProbe=root=>{
 let outcome;
 try{outcome=spawnSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8',timeout:20000,windowsHide:true});}
 catch(error){return {revision:null,detail:'git revision probe raised: '+String(error?.message??error).slice(0,200)};}
 if(outcome.error||outcome.status!==0)return {revision:null,detail:'git revision probe unavailable'};
 const revision=String(outcome.stdout??'').trim();
 return /^[0-9a-f]{40}$/.test(revision)?{revision,detail:null}:{revision:null,detail:'git returned no 40-hex revision'};
};

/**
 * Resolve AND inspect the sibling checkout. Unlike resolveOaifRoot this never
 * returns a path as if it were usable: a missing directory is an UNRESOLVED
 * state carrying a reason that names the environment variable and the measured
 * upstream layout. The revision is reported, never verified — this tool holds no
 * pin gate of its own and says so.
 */
export function describeOaifCheckout({env=process.env,repositoryRoot=REPOSITORY_ROOT,revisionProbe=defaultRevisionProbe}={}){
 const resolution=resolveOaifRoot({env,repositoryRoot});
 const base={root:resolution.root,source:resolution.source,specifier:resolution.specifier};
 let isDirectory=false,detail=null;
 try{isDirectory=statSync(resolution.root).isDirectory();}
 catch(error){detail=String(error?.code??error?.message??error).slice(0,200);}
 if(!isDirectory)return {...base,state:'UNRESOLVED',revision:null,revision_verified:false,
  reason:'OAIF checkout not found at '+resolution.root+' (resolved from '+resolution.source+' "'+resolution.specifier+
   '"; '+detail+'). Set '+ROOT_ENVIRONMENT_VARIABLE+' to an OAIF checkout, or use the candidate authority document '+
   'named in candidate_authority. Upstream main ('+MEASURED_UPSTREAM_REVISIONS.main+', measured '+
   MEASURED_UPSTREAM_REVISIONS.measured_on+') publishes no conformance/ path.',
  checked:'2026-12-19'};
 const probe=revisionProbe(resolution.root)??{revision:null,detail:'no probe result'};
 return {...base,state:'RESOLVED',revision:probe.revision,revision_verified:false,revision_detail:probe.detail,
  reason:'The sibling revision is reported, not verified: this tool has no pin gate. Upstream main publishes no '+
   'conformance/ path ('+MEASURED_UPSTREAM_REVISIONS.measured_on+'), so a conformance/ directory here means the '+
   'checkout holds a revision that publishes one.'};
}

/** Read one in-repo JSON document. Absence and defect are data, never a throw. */
export const readJsonDocument=path=>{
 let text;
 try{text=readFileSync(path,'utf8');}
 catch(error){return {present:false,detail:String(error?.code??error?.message??error).slice(0,200)};}
 try{return {present:true,document:JSON.parse(text)};}
 catch(error){return {present:true,parse_error:String(error?.message??error).slice(0,200)};}
};

/**
 * Locate the OAIF 2.0.0 candidate authority document this hook should point at.
 * PR #813 supplies docs/oaif-2.0.0-candidate-pin.json and it is absent on
 * pre-main; that is reported as an ABSENT attempt next to the reference document
 * that IS present. When neither exists the result is UNRESOLVED, not an error.
 */
export function resolveCandidateAuthority({repositoryRoot=REPOSITORY_ROOT,read=readJsonDocument}={}){
 const attempts=[],gatesOf=record=>record?.release_gates_record?.gates??{},dispositionOf=record=>record?.consumer_disposition??{};
 for(const {document,kind} of CANDIDATE_DOCUMENTS){
  const outcome=read(join(repositoryRoot,document));
  if(!outcome.present){attempts.push({document,kind,state:'ABSENT',detail:outcome.detail});continue;}
  if(outcome.parse_error){attempts.push({document,kind,state:'DEFECTIVE',detail:outcome.parse_error});continue;}
  const record=outcome.document,disposition=dispositionOf(record),gates=gatesOf(record);
  const hex=value=>typeof value==='string'&&/^[0-9a-f]{40}$/.test(value)?value:null;
  const word=value=>typeof value==='string'?value:null;
  attempts.push({document,kind,state:'READ',detail:null});
  return {status:'RESOLVED',document,document_kind:kind,attempts,
   candidate_commit:hex(record?.candidate_commit),candidate_tree:hex(record?.candidate_tree),
   candidate_status:word(record?.candidate_status),
   consumer_cutover:word(disposition.consumer_cutover)??word(gates.consumer_cutover),
   normative_admission:word(disposition.normative_admission)??word(gates.normative_admission),
   release_authorization:word(disposition.release_authorization)??word(gates.release_authorization),
   independent_review:word(disposition.independent_review),
   reason:'The candidate authority document records these dispositions verbatim. A resolved document is not an '+
    'approval: no cutover, admission, release, audit or qualification follows from reading it.'};
 }
 return {status:'UNRESOLVED',document:null,document_kind:null,attempts,
  candidate_commit:null,candidate_tree:null,candidate_status:null,consumer_cutover:null,
  normative_admission:null,release_authorization:null,independent_review:null,
  reason:'No OAIF 2.0.0 candidate authority document is present in this checkout; consulted '+
   CANDIDATE_DOCUMENTS.map(entry=>entry.document).join(' and ')+
   '. docs/oaif-2.0.0-candidate-pin.json belongs to the unmerged PR #813, so its absence is expected on '+
   'pre-main. No 2.0.0 contract bytes were read and no conformance, admission or approval claim is made.'};
}

/** List the conformance checks the OAIF checkout publishes (check-*.mjs). */
export function listConformanceChecks(root){
 const directory=join(root,'conformance');
 let entries;
 try{entries=readdirSync(directory,{withFileTypes:true});}
 catch(error){
  const code=String(error?.code??'READ_FAILED');
  const reason=code==='ENOENT'
   ? 'OAIF conformance directory not present at '+directory+'. Upstream OAIF publishes no conformance/ path at '+
     'main ('+MEASURED_UPSTREAM_REVISIONS.main+') or at the frozen candidate ('+MEASURED_UPSTREAM_REVISIONS.candidate+
     '), measured '+MEASURED_UPSTREAM_REVISIONS.measured_on+'; it does publish one at the legacy pinned revision '+
     MEASURED_UPSTREAM_REVISIONS.legacy_pinned+'. This is therefore a statement about the sibling revision, not a local fault.'
   : 'OAIF conformance directory not readable at '+directory+' ('+code+').';
  return {available:false,state:'UNRESOLVED',reason,checks:[]};
 }
 const checks=entries.filter(entry=>entry.isFile()&&entry.name.endsWith('.mjs')&&entry.name.startsWith('check')).map(entry=>entry.name).sort();
 if(!checks.length)return {available:false,state:'UNRESOLVED',
  reason:'OAIF conformance directory publishes no check scripts',checks:[]};
 return {available:true,state:'RESOLVED',reason:null,checks};
}

const defaultRunner=(script,options)=>spawnSync(process.execPath,[script],options);

/**
 * Execute selected OAIF conformance checks with the checkout's own node
 * scripts. `runner` is injectable for hermetic tests; the default spawns the
 * current node against each check with the OAIF checkout as cwd.
 * `checkout` and `candidateAuthority` are recorded verbatim so a report always
 * carries where its bytes came from and what the 2.0.0 disposition is.
 */
export function runConformanceHook({root,checks,timeoutMs=DEFAULT_TIMEOUT_MS,runner=defaultRunner,env=process.env,
 checkout=null,candidateAuthority=null}={}){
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
  schema:HOOK_SCHEMA,state:'RESOLVED',review_only:true,normative:false,contract_approval:'PENDING',acceptance:'NOT RUN',
  sibling_checkout_dependent:SIBLING_CHECKOUT_DEPENDENT,
  root_resolution:checkout??{root,source:null,specifier:null,state:'UNRESOLVED',revision:null,
   reason:'root supplied directly to the library; no sibling resolution was recorded for this run'},
  candidate_authority:candidateAuthority??resolveCandidateAuthority(),
  conformance_claim:CONFORMANCE_CLAIM,
  root,checks:results,summary,
 };
}

/**
 * The explicit blocked report. An unresolvable sibling is never an empty success:
 * this carries the resolution reason, the candidate authority state and a summary
 * of zeros with unresolved counted, so a reader can never read it as a pass.
 */
export function blockedReport({checkout,candidateAuthority,reason,listed=null}={}){
 return {
  schema:HOOK_SCHEMA,state:'UNRESOLVED',review_only:true,normative:false,contract_approval:'PENDING',acceptance:'NOT RUN',
  sibling_checkout_dependent:SIBLING_CHECKOUT_DEPENDENT,
  root_resolution:checkout??null,candidate_authority:candidateAuthority??resolveCandidateAuthority(),
  conformance_claim:CONFORMANCE_CLAIM,conformance_directory:listed??null,
  checks:[],summary:{pass:0,fail:0,timeout:0,error:0,unresolved:1},
  reason:typeof reason==='string'&&reason?reason:'the OAIF sibling checkout could not be resolved',
 };
}

function usage(){
 return 'usage: node tools/oaif-conformance-hook.mjs (--checks=a.mjs,b.mjs | --all) [--timeout=ms] [--out=path.json]\n'+
  'Set OAIF_STUDIO_ROOT to the sibling OAIF checkout (default ../../OAIF). An unresolvable sibling is reported as\n'+
  'state UNRESOLVED in the JSON report, never as a pass.';
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=process.argv.slice(2);
 const flag=name=>args.find(arg=>arg.startsWith('--'+name+'='))?.slice(name.length+3);
 const emit=report=>{
  const text=JSON.stringify(report,null,2);
  const out=flag('out');
  if(out){writeFileSync(out,text,'utf8');console.error('report written to '+out);}
  console.log(text);
 };
 const checkout=describeOaifCheckout();
 const candidateAuthority=resolveCandidateAuthority();
 if(checkout.state!=='RESOLVED'){
  emit(blockedReport({checkout,candidateAuthority,reason:checkout.reason}));
  console.error('OAIF conformance UNRESOLVED: '+checkout.reason);
  process.exitCode=1;
 }else{
  const listed=listConformanceChecks(checkout.root);
  if(!listed.available){
   emit(blockedReport({checkout,candidateAuthority,listed,reason:listed.reason}));
   console.error('OAIF conformance UNRESOLVED: '+listed.reason);
   process.exitCode=1;
  }else{
   const all=args.includes('--all');
   const selected=all?listed.checks:(flag('checks')??'').split(',').map(x=>x.trim()).filter(Boolean);
   if(!selected.length){console.error(usage());console.error('available checks: '+listed.checks.join(', '));process.exitCode=2;}
   else{
    const unknown=selected.filter(check=>!listed.checks.includes(check));
    if(unknown.length){console.error('unknown checks: '+unknown.join(', '));process.exitCode=2;}
    else{
     const report=runConformanceHook({root:checkout.root,checks:selected,timeoutMs:Number(flag('timeout')??DEFAULT_TIMEOUT_MS),
      checkout,candidateAuthority});
     emit(report);
     process.exitCode=report.summary.fail+report.summary.error>0?1:0;
    }
   }
  }
 }
}