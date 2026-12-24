/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// OAIF conformance-testing hook (mission §26, item S26-08). This tooling-layer
// hook enumerates and optionally executes the conformance checks that the OAIF
// repository publishes under conformance/, against the sibling OAIF checkout.
// It adds no OAIF content of its own.
//
// SIBLING-CHECKOUT DEPENDENCY (re-measured 2026-12-23 against the local OAIF
// object store; recorded here so a reader never has to guess). This hook IS
// dependent on sibling-checkout discovery. DEFAULT_ROOT_SPECIFIER below is
// '../../OAIF', the CLI resolves that path, and when it does not exist the CLI
// falls back to the bounded sibling search in discoverOaifSiblingCheckout —
// because from a checkout at <parent>/<name> the documented default resolves two
// levels up and misses a sibling that sits one level up. That fallback is why
// this header is written against revisions and not against a branch name.
//
// Every factual statement below is revision-pinned and carries the exact
// command that reproduces it. Set SIB to the OAIF checkout first. NOTHING here
// is claimed to be stable: a count written down is a count that was true at a
// revision on a date, and the command beside it is how you find out today.
//
//   SIB=<path to the zarc-labs/OAIF checkout>
//
//   - Measured 2026-12-23: refs/heads/main == origin/main == origin/pre-main ==
//     06a2948302943e924b780a64076124cd7983a967. That revision DOES publish a
//     conformance/ path: 8 entries, 42 files recursively, of which 35 are
//     conformance/vectors/ and one is conformance/manifest.json. It publishes NO
//     candidates/ path and NO check-*.mjs script, so there is nothing here that
//     this hook can execute against main today. Reproduce with:
//       git -C "$SIB" rev-parse refs/heads/main origin/main origin/pre-main
//       git -C "$SIB" ls-tree --name-only 06a29483 conformance/ | wc -l
//       git -C "$SIB" ls-tree -r --name-only 06a29483 conformance | wc -l
//       git -C "$SIB" ls-tree -r --name-only 06a29483 conformance/vectors | wc -l
//       git -C "$SIB" ls-tree --name-only 06a29483 conformance/ | sed 's|.*/||' | grep -cE '^check[^/]*\.mjs$'
//   - The revision this header formerly named as main,
//     ad1c341323eaf854df4a1cf79b1de8c37c2505f1 (measured 2026-12-19 as a 133-file
//     tree publishing neither path), is an ANCESTOR of current main. So the
//     sentence it supported was accurate when written and has since decayed —
//     which is the failure this block exists to prevent, and the reason it now
//     quotes revisions instead of "main". Reproduce with:
//       git -C "$SIB" ls-tree --name-only ad1c3413 conformance candidates
//       git -C "$SIB" merge-base --is-ancestor ad1c3413 refs/heads/main && echo ancestor
//   - The frozen 2.0.0 candidate revision
//     932cdee7d47ff94adbf844ca27daca90bb932a30 publishes neither conformance/ nor
//     candidates/ (114-file tree, measured 2026-12-23; same result as 2026-12-19).
//     Reproduce with:
//       git -C "$SIB" ls-tree --name-only 932cdee7 conformance candidates
//   - The legacy revision this repo's xrepo tooling pins,
//     d5e841f82bcedac9b63a7b71b7390f444e53927f, DOES publish both
//     conformance/check-*.mjs — 20 of them at the top level, which is the depth
//     listConformanceChecks reads — and candidates/0.1.0-candidate.1/. Reproduce
//     with:
//       git -C "$SIB" ls-tree --name-only d5e841f8 conformance/ | sed 's|.*/||' | grep -cE '^check[^/]*\.mjs$'
//       git -C "$SIB" ls-tree --name-only d5e841f8 candidates/
//
// So an absent conformance/ directory is normally a statement about which
// revision the sibling holds, not about a local filesystem fault. What is NOT
// claimed anywhere in this file: that a published corpus is conformance, that an
// enumerated vector was executed, or that any of this admits, approves,
// qualifies or cuts over anything. Upstream's own
// conformance/manifest.json marks its corpus "PROPOSED / REVIEW ONLY /
// NON-NORMATIVE" and carries a disclaimer; this tool copies that text out
// verbatim and infers nothing from it.
//
// HONESTY BOUNDARY (absolute): OAIF draft contracts are REVIEW_ONLY and their
// approval is PENDING (mission §26). A passing check here is REVIEW_ONLY
// evidence about draft review scripts; it is never a conformance claim, an
// admission, or an acceptance. The report says so in every run. Nothing in this
// file authorises a cutover, an admission, a release, an approval, an audit or a
// qualification, and nothing here records a human reviewer: upstream still
// records normative_admission NOT_APPROVED and consumer_cutover NOT_AUTHORIZED.
//
// ROOT RESOLUTION follows the documented interface of
// tools/oaif-consumer-source.mjs: OAIF_STUDIO_ROOT wins, then ../../OAIF
// resolved against the Studio repository root, then a bounded read-only sibling
// search. That file is owned by a parallel workstream, so this hook re-states the
// documented contract instead of importing it; the two implementations are
// deliberately independent and tests/oaif-root-discovery.test.mjs asserts they
// agree rather than merging them. The sibling-search limb is the part this hook
// had not mirrored: consumer-source gained it on 2026-12-16 and recorded the
// reason at docs/governance/realization-honesty-reconciliation-2026-12-16.md:29
// — from a checkout at <parent>/<name> the literal default '../../OAIF' resolves
// to a nonexistent <grandparent>/OAIF, so a hook with only two limbs reports
// ENOENT about a sibling that is sitting one level up. Measured 2026-12-23 in
// this estate: the default resolves to C:\OAIF (absent) while the verified clean
// checkout is C:\workspace\OAIF. Reproduce with:
//   node -e "console.log(require('path').resolve('.', '../../OAIF'))"
//
// The 2.0.0 candidate pin document (docs/oaif-2.0.0-candidate-pin.json) is
// TRACKED on this branch as of commit 4f014510; when this file was written it was
// unmerged PR #813 content and its absence was the reported state. Both shapes are
// still reported states, never an import failure: this file reads it with fs and
// reports what it finds. Reproduce with:
//   git ls-files --error-unmatch docs/oaif-2.0.0-candidate-pin.json
import {PINNED_OAIF_REVISION} from '../core/oaif-revision.mjs';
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
/** Upstream revisions measured on 2026-12-23, quoted in reasons only. The
 *  revision each role names decays; MEASURED_UPSTREAM_FACTS carries the command
 *  that re-derives it, and a reader should run it before trusting this object. */
export const MEASURED_UPSTREAM_REVISIONS=Object.freeze({
 main:'06a2948302943e924b780a64076124cd7983a967',
 candidate:PINNED_OAIF_REVISION,
 legacy_pinned:'d5e841f82bcedac9b63a7b71b7390f444e53927f',
 measured_on:'2026-12-23',
 previously_recorded_main:'ad1c341323eaf854df4a1cf79b1de8c37c2505f1',
 previously_recorded_on:'2026-12-19',
});
/**
 * The layout facts behind those revisions, each with the object-store command
 * that reproduces it. Recorded so a later reader re-measures instead of
 * repeating. `null` for a count means "not published at that revision", which is
 * a different fact from "published and empty". No entry here asserts that any
 * corpus was executed, admitted or passed.
 */
export const MEASURED_UPSTREAM_FACTS=Object.freeze([
 Object.freeze({revision:'06a2948302943e924b780a64076124cd7983a967',role:'main',measured_on:'2026-12-23',
  publishes_conformance:true,publishes_candidates:false,check_scripts:0,vector_files:35,
  commands:"git -C \"$SIB\" ls-tree --name-only 06a29483 conformance candidates; git -C \"$SIB\" ls-tree -r --name-only 06a29483 conformance/vectors | wc -l"}),
 Object.freeze({revision:'ad1c341323eaf854df4a1cf79b1de8c37c2505f1',role:'main as recorded 2026-12-19 (now an ancestor of main)',
  measured_on:'2026-12-23',publishes_conformance:false,publishes_candidates:false,check_scripts:null,vector_files:null,
  commands:'git -C "$SIB" ls-tree --name-only ad1c3413 conformance candidates'}),
 Object.freeze({revision:PINNED_OAIF_REVISION,role:'frozen 2.0.0 candidate',measured_on:'2026-12-23',
  publishes_conformance:false,publishes_candidates:false,check_scripts:null,vector_files:null,
  commands:'git -C "$SIB" ls-tree --name-only 932cdee7 conformance candidates'}),
 Object.freeze({revision:'d5e841f82bcedac9b63a7b71b7390f444e53927f',role:'legacy revision pinned by the xrepo tooling',
  measured_on:'2026-12-23',publishes_conformance:true,publishes_candidates:true,check_scripts:20,vector_files:null,
  commands:"git -C \"$SIB\" ls-tree --name-only d5e841f8 conformance/ | sed 's|.*/||' | grep -cE '^check[^/]*\\.mjs$'; git -C \"$SIB\" ls-tree --name-only d5e841f8 candidates/"}),
]);
/** Bounded ancestor walk for sibling discovery, mirroring consumer-source. */
export const DISCOVERY_ANCESTOR_LIMIT=4;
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

const gitAt=(root,args)=>{
 let outcome;
 try{outcome=spawnSync('git',['-C',root,...args],{encoding:'utf8',timeout:20000,windowsHide:true});}
 catch{return null;}
 if(outcome.error||outcome.status!==0)return null;
 return String(outcome.stdout??'').trim();
};

/**
 * Is this directory a zarc-labs/OAIF checkout on its own committed bytes? The
 * same three-part identity the consumer source demands for automatic discovery:
 * the path is git's own top level, origin names zarc-labs/OAIF, and the tree is
 * clean so the revision reported is a revision that exists upstream rather than a
 * local mixture. This gates DISCOVERY only; an explicit OAIF_STUDIO_ROOT is used
 * as given and is never second-guessed here.
 */
export function probeOaifCheckoutIdentity(root){
 const top=gitAt(root,['rev-parse','--show-toplevel']);
 if(!top)return null;
 const comparable=path=>process.platform==='win32'?resolve(path).toLowerCase():resolve(path);
 if(comparable(resolve(top))!==comparable(resolve(root)))return null;
 const origin=gitAt(root,['remote','get-url','origin']);
 if(!origin||!/^(?:https:\/\/github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)zarc-labs\/oaif(?:\.git)?\/?$/i.test(origin))return null;
 if(gitAt(root,['status','--porcelain','--untracked-files=all'])!=='')return null;
 return {origin,revision:gitAt(root,['rev-parse','HEAD'])};
}

/**
 * Bounded, read-only sibling search: the ancestors of the Studio root, up to
 * DISCOVERY_ANCESTOR_LIMIT levels, for a directory whose name mentions OAIF and
 * whose identity verifies. Ambiguity is refused rather than guessed, and an
 * explicit environment override never reaches this function.
 */
export function discoverOaifSiblingCheckout({repositoryRoot=REPOSITORY_ROOT,identityProbe=probeOaifCheckoutIdentity}={}){
 const tried=[],matches=[];
 let ancestor=dirname(resolve(repositoryRoot));
 for(let depth=0;depth<DISCOVERY_ANCESTOR_LIMIT&&ancestor!==dirname(ancestor);depth+=1){
  tried.push(ancestor);
  let entries;
  try{entries=readdirSync(ancestor,{withFileTypes:true});}catch{entries=[];}
  for(const entry of entries.filter(item=>item.isDirectory()&&/oaif/i.test(item.name))){
   const root=join(ancestor,entry.name),identity=identityProbe(root);
   if(identity)matches.push({root,name:entry.name,origin:identity.origin,revision:identity.revision});
  }
  ancestor=dirname(ancestor);
 }
 if(matches.length===1)return {...matches[0],tried,ambiguous:false};
 return {root:null,name:null,tried,ambiguous:matches.length>1};
}

/** The re-measurement command a reader runs; quoted in reasons so a stale fact is checkable. */
const RE_MEASURE_COMMAND="git -C '$SIB' ls-tree --name-only <revision> conformance candidates";

/**
 * Resolve AND inspect the sibling checkout. Unlike resolveOaifRoot this never
 * returns a path as if it were usable: a missing directory is an UNRESOLVED
 * state carrying a reason that names the environment variable, the ancestors
 * tried and the measured upstream layout. The revision is reported, never
 * verified against a pin — this tool holds no pin gate of its own and says so.
 * Discovery is recorded as `source:'sibling'` so a reader can tell a configured
 * root from one the tool found.
 */
export function describeOaifCheckout({env=process.env,repositoryRoot=REPOSITORY_ROOT,revisionProbe=defaultRevisionProbe,
 siblingDiscovery=discoverOaifSiblingCheckout,identityProbe=probeOaifCheckoutIdentity}={}){
 const resolution=resolveOaifRoot({env,repositoryRoot});
 const base={root:resolution.root,source:resolution.source,specifier:resolution.specifier};
 let isDirectory=false,detail=null;
 try{isDirectory=statSync(resolution.root).isDirectory();}
 catch(error){detail=String(error?.code??error?.message??error).slice(0,200);}
 if(!isDirectory&&resolution.source==='default'){
  const found=siblingDiscovery({repositoryRoot,identityProbe});
  if(found.root){
   const probe=revisionProbe(found.root)??{revision:null,detail:'no probe result'};
   return {root:found.root,source:'sibling',specifier:found.name+' (sibling discovery under '+dirname(found.root)+')',
    state:'RESOLVED',revision:probe.revision,revision_verified:false,revision_detail:probe.detail,
    discovery:{tried:found.tried,documented_default:resolution.root,default_exists:false},
    reason:'The documented default "'+resolution.specifier+'" does not exist at '+resolution.root+', so this root came '
     +'from bounded sibling discovery; the ancestor directories tried are listed in discovery.tried. The sibling '
     +'revision is reported, not verified: this tool has no pin gate. Re-measure what that revision publishes with "'
     +RE_MEASURE_COMMAND+'".'};
  }
  return {...base,state:'UNRESOLVED',revision:null,revision_verified:false,discovery:{tried:found.tried,
   documented_default:resolution.root,default_exists:false,ambiguous:found.ambiguous},
   reason:'OAIF checkout not found at '+resolution.root+' (resolved from '+resolution.source+' "'+resolution.specifier+
    '"; '+detail+'). Sibling discovery tried '+found.tried.length+' ancestor director'+(found.tried.length===1?'y':'ies')+
    (found.tried.length?' ('+found.tried.join(', ')+')':'')+(found.ambiguous?' and found more than one verified OAIF '
     +'checkout, which is refused rather than guessed':'')+'. Set '+ROOT_ENVIRONMENT_VARIABLE+' to an OAIF checkout, or '
     +'use the candidate authority document named in candidate_authority. Measured '+MEASURED_UPSTREAM_REVISIONS.measured_on
     +': main ('+MEASURED_UPSTREAM_REVISIONS.main+') DOES publish a conformance/ corpus of vectors and a manifest but no '
     +'check-*.mjs script, and the frozen candidate ('+MEASURED_UPSTREAM_REVISIONS.candidate+') publishes neither. '
     +'Re-measure with "'+RE_MEASURE_COMMAND+'".',
   checked:MEASURED_UPSTREAM_REVISIONS.measured_on};
 }
 if(!isDirectory)return {...base,state:'UNRESOLVED',revision:null,revision_verified:false,
  reason:'OAIF checkout not found at '+resolution.root+' (resolved from '+resolution.source+' "'+resolution.specifier+
   '"; '+detail+'). An explicit '+ROOT_ENVIRONMENT_VARIABLE+' is never replaced by sibling discovery. Set it to an OAIF '
   +'checkout, or use the candidate authority document named in candidate_authority. Measured '
   +MEASURED_UPSTREAM_REVISIONS.measured_on+': main ('+MEASURED_UPSTREAM_REVISIONS.main+') DOES publish a conformance/ '
   +'corpus of vectors and a manifest but no check-*.mjs script. Re-measure with "'+RE_MEASURE_COMMAND+'".',
  checked:MEASURED_UPSTREAM_REVISIONS.measured_on};
 const probe=revisionProbe(resolution.root)??{revision:null,detail:'no probe result'};
 return {...base,state:'RESOLVED',revision:probe.revision,revision_verified:false,revision_detail:probe.detail,
  reason:'The sibling revision is reported, not verified: this tool has no pin gate. What that revision publishes is '
   +'measured, not assumed — re-measure it with "'+RE_MEASURE_COMMAND+'" and read conformance_corpus below rather than '
   +'inferring a layout from this sentence. As measured '+MEASURED_UPSTREAM_REVISIONS.measured_on+', main ('
   +MEASURED_UPSTREAM_REVISIONS.main+') DOES publish a conformance/ path holding a vector corpus and a manifest, and '
   +'publishes no check-*.mjs script; the frozen candidate '+MEASURED_UPSTREAM_REVISIONS.candidate+' publishes neither.'};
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
 * Resolve AND inspect the OAIF 2.0.0 candidate authority document this hook should
 * point at. The shipped pin document carries its gates flat at the top level and
 * verbatim under release_gates.gates; the older reference shape nested them under
 * consumer_disposition and release_gates_record. All of those are read, in that
 * precedence, because a reader who reports consumer_cutover as null when the
 * document says NOT_AUTHORIZED has turned a refusal into a silence. Absence,
 * defect and an unreadable shape are reported states, never an error, and never an
 * approval.
 */
export function resolveCandidateAuthority({repositoryRoot=REPOSITORY_ROOT,read=readJsonDocument}={}){
 const attempts=[],dispositionOf=record=>record?.consumer_disposition??{};
 const gatesOf=record=>record?.release_gates_record?.gates??record?.release_gates?.gates??{};
 const hex=value=>typeof value==='string'&&/^[0-9a-f]{40}$/.test(value)?value:null;
 const word=value=>typeof value==='string'||typeof value==='boolean'?value:null;
 for(const {document,kind} of CANDIDATE_DOCUMENTS){
  const outcome=read(join(repositoryRoot,document));
  if(!outcome.present){attempts.push({document,kind,state:'ABSENT',detail:outcome.detail});continue;}
  if(outcome.parse_error){attempts.push({document,kind,state:'DEFECTIVE',detail:outcome.parse_error});continue;}
  const record=outcome.document,disposition=dispositionOf(record),gates=gatesOf(record);
  const gate=name=>word(disposition[name])??word(gates[name])??word(record?.[name]);
  attempts.push({document,kind,state:'READ',detail:null});
  return {status:'RESOLVED',document,document_kind:kind,attempts,
   candidate_commit:hex(record?.candidate_commit)??hex(record?.commit),candidate_tree:hex(record?.candidate_tree),
   candidate_status:word(record?.candidate_status)??word(record?.state),
   candidate_record_status:word(record?.status),
   consumer_cutover:gate('consumer_cutover'),normative_admission:gate('normative_admission'),
   release_authorization:gate('release_authorization'),independent_review:gate('independent_review'),
   rights_clearance:gate('rights_clearance'),
   reason:'The candidate authority document records these dispositions verbatim, read from whichever of '
    +'consumer_disposition, release_gates_record.gates, release_gates.gates or the flat top-level keys the shipped '
   +'document actually uses. A resolved document is not an approval: no cutover, admission, release, audit or '
    +'qualification follows from reading it. A null here means the document does not state that gate, not that the '
   +'gate is open.'};
 }
 return {status:'UNRESOLVED',document:null,document_kind:null,attempts,
  candidate_commit:null,candidate_tree:null,candidate_status:null,candidate_record_status:null,
  consumer_cutover:null,normative_admission:null,release_authorization:null,independent_review:null,
  rights_clearance:null,
  reason:'No OAIF 2.0.0 candidate authority document is present in this checkout; consulted '+
   CANDIDATE_DOCUMENTS.map(entry=>entry.document).join(' and ')+
   '. docs/oaif-2.0.0-candidate-pin.json was PR #813 content when this tool was written and is now tracked on this '
   +'branch (git log --oneline --diff-filter=A -- docs/oaif-2.0.0-candidate-pin.json), so ABSENT here is a statement '
   +'about this checkout, not about the campaign. No 2.0.0 contract bytes were read and no conformance, admission or '
   +'approval claim is made.'};
}

/**
 * Enumerate the conformance CORPUS the sibling checkout publishes: the documents
 * under conformance/, the vector files under conformance/vectors/, and what the
 * upstream manifest itself declares about them. This is an observation of bytes
 * that exist. Running it proves nothing and passing it would prove nothing:
 * upstream's own manifest declares the corpus NON-NORMATIVE, and this function
 * quotes that declaration rather than paraphrasing it into a claim. A corpus
 * present with no executable script is a real state, and it used to be reported
 * as if nothing were published at all.
 */
export function enumerateConformanceCorpus(root){
 const directory=join(root,'conformance');
 let entries;
 try{entries=readdirSync(directory,{withFileTypes:true});}
 catch(error){
  const code=String(error?.code??'READ_FAILED');
  return {published:false,state:'ABSENT',detail:code,documents:[],vector_files:[],vector_file_count:0,
   declared_counts:{},declared_vector_count:null,declared_total_matches_disk:null,declared_rows_match_disk:null,
   upstream_status:null,upstream_profile:null,upstream_disclaimer:null,
   manifest_read:{present:false,detail:code},normative:false,executed:false,
   reason:"'conformance/' is not readable at "+directory+' ('+code+'). Whether the revision this checkout holds '
    +'publishes one is a separate question: re-measure with "'+RE_MEASURE_COMMAND+'". Nothing was executed.'};
 }
 const documents=entries.filter(entry=>entry.isFile()&&!entry.name.endsWith('.mjs')).map(entry=>entry.name).sort();
 const vectorDirectory=join(directory,'vectors');
 let vectorFiles=[];
 try{vectorFiles=readdirSync(vectorDirectory).filter(name=>!name.startsWith('.')).sort();}catch{vectorFiles=[];}
 const manifest=readJsonDocument(join(directory,'manifest.json'));
 const declared=manifest.present&&manifest.document?manifest.document:{};
 const counts=declared.counts??{};
 return {
  published:documents.length>0||vectorFiles.length>0,state:'PUBLISHED',detail:null,
  documents,vector_files:vectorFiles,
  vector_file_count:vectorFiles.length,
  declared_counts:counts,
  declared_vector_count:Array.isArray(declared.vectors)?declared.vectors.length:null,
  // Self-consistency of the corpus, measured here rather than trusted from a header.
  declared_total_matches_disk:!Number.isSafeInteger(counts.total)?null:counts.total===vectorFiles.length,
  declared_rows_match_disk:Array.isArray(declared.vectors)?declared.vectors.length===vectorFiles.length:null,
  upstream_status:typeof declared.status==='string'?declared.status:null,
  upstream_profile:typeof declared.profile==='string'?declared.profile:null,
  upstream_disclaimer:typeof declared.disclaimer==='string'?declared.disclaimer:null,
  // The manifest's own 35 vector rows are not copied into every report; the read
  // state is, so an absent or malformed manifest is visible without dumping bytes.
  manifest_read:{present:manifest.present,detail:manifest.detail??manifest.parse_error??null},
  normative:false,executed:false,
  reason:'Enumerated, not executed. Upstream declares this corpus "'+(declared.status??'status not recorded')
   +'"; its own disclaimer is quoted in upstream_disclaimer. Counting vector files is not running them, and running '
   +'them would still be none of conformance, admission, approval or qualification.',
 };
}

/**
 * Locate the executable conformance checks the OAIF checkout publishes
 * (check-*.mjs at the top of conformance/). `available` means exactly one thing:
 * there is at least one script this hook could spawn. A published corpus with no
 * script is CORPUS_ONLY — visible, enumerated and reported, and still not run.
 */
export function listConformanceChecks(root,corpus=null){
 const directory=join(root,'conformance');
 let entries;
 try{entries=readdirSync(directory,{withFileTypes:true});}
 catch(error){
  const code=String(error?.code??'READ_FAILED');
  const reason=code==='ENOENT'
   ? 'OAIF conformance directory not present at '+directory+'. Measured '+MEASURED_UPSTREAM_REVISIONS.measured_on
     +': main ('+MEASURED_UPSTREAM_REVISIONS.main+') DOES publish conformance/ but no check-*.mjs script; the frozen '
     +'candidate ('+MEASURED_UPSTREAM_REVISIONS.candidate+') publishes neither conformance/ nor candidates/; the legacy '
     +'pinned revision ('+MEASURED_UPSTREAM_REVISIONS.legacy_pinned+') DOES publish 20 top-level check-*.mjs scripts. '
     +'This is therefore a statement about the sibling revision, not a local fault. Re-measure with "'
     +RE_MEASURE_COMMAND+'".'
   : 'OAIF conformance directory not readable at '+directory+' ('+code+').';
  return {available:false,state:'UNRESOLVED',reason,checks:[]};
 }
 const checks=entries.filter(entry=>entry.isFile()&&entry.name.endsWith('.mjs')&&entry.name.startsWith('check')).map(entry=>entry.name).sort();
 if(!checks.length){
  const observed=corpus??enumerateConformanceCorpus(root);
  if(observed.published)return {available:false,state:'CORPUS_ONLY',
   reason:'OAIF conformance directory at '+directory+' publishes no check-*.mjs script, so there is nothing for this '
    +'hook to execute; it DOES publish '+observed.documents.length+' document(s) and '+observed.vector_file_count
    +' vector file(s), enumerated in conformance_corpus. Upstream declares the corpus "'+(observed.upstream_status
    ??'status not recorded')+'". Reported as not run, never as a pass.',
   checks:[]};
  return {available:false,state:'UNRESOLVED',
   reason:'OAIF conformance directory publishes no check scripts and no corpus files at '+directory
    +'. Re-measure what the held revision publishes with "'+RE_MEASURE_COMMAND+'".',checks:[]};
 }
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
 checkout=null,candidateAuthority=null,corpus=null}={}){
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
  conformance_corpus:corpus??enumerateConformanceCorpus(root),
  conformance_claim:CONFORMANCE_CLAIM,
  root,checks:results,summary,
 };
}

/**
 * The explicit blocked report. An unresolvable sibling is never an empty success:
 * this carries the resolution reason, the candidate authority state, whatever the
 * conformance directory actually publishes and a summary of zeros with one
 * non-executed run counted, so a reader can never read it as a pass. `state`
 * separates a root that could not be found (UNRESOLVED) from a corpus that is
 * published with nothing executable in it (CORPUS_ONLY); both exit non-zero and
 * both say so.
 */
export function blockedReport({checkout,candidateAuthority,reason,listed=null,corpus=null,
 state='UNRESOLVED',notExecuted='unresolved'}={}){
 const summary={pass:0,fail:0,timeout:0,error:0};
 summary[notExecuted]=1;
 return {
  schema:HOOK_SCHEMA,state,review_only:true,normative:false,contract_approval:'PENDING',acceptance:'NOT RUN',
  sibling_checkout_dependent:SIBLING_CHECKOUT_DEPENDENT,
  root_resolution:checkout??null,candidate_authority:candidateAuthority??resolveCandidateAuthority(),
  conformance_claim:CONFORMANCE_CLAIM,conformance_directory:listed??null,
  conformance_corpus:corpus??(checkout&&checkout.state==='RESOLVED'?enumerateConformanceCorpus(checkout.root):null),
  checks:[],summary,
  reason:typeof reason==='string'&&reason?reason:'the OAIF sibling checkout could not be resolved',
 };
}

function usage(){
 return 'usage: node tools/oaif-conformance-hook.mjs (--checks=a.mjs,b.mjs | --all) [--timeout=ms] [--out=path.json]\n'+
  'Set '+ROOT_ENVIRONMENT_VARIABLE+' to the sibling OAIF checkout; otherwise '+DEFAULT_ROOT_SPECIFIER+' is resolved\n'+
  'against the Studio repository root and, when it does not exist, a bounded sibling search runs. Every report carries\n'+
  'conformance_corpus: what the checkout publishes under conformance/ is enumerated even when it holds no check-*.mjs\n'+
  'script to execute. An unresolvable sibling is state UNRESOLVED and a published corpus with nothing executable is\n'+
  'state CORPUS_ONLY; neither is ever a pass, and neither is ever a conformance claim.';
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
  const corpus=enumerateConformanceCorpus(checkout.root);
  const listed=listConformanceChecks(checkout.root,corpus);
  if(listed.state==='CORPUS_ONLY'){
   emit(blockedReport({checkout,candidateAuthority,listed,corpus,state:'CORPUS_ONLY',notExecuted:'not_run',
    reason:listed.reason}));
   console.error('OAIF conformance CORPUS_ONLY (nothing executed): '+listed.reason);
   process.exitCode=1;
  }else if(!listed.available){
   emit(blockedReport({checkout,candidateAuthority,listed,corpus,reason:listed.reason}));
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
      checkout,candidateAuthority,corpus});
     emit(report);
     process.exitCode=report.summary.fail+report.summary.error>0?1:0;
    }
   }
  }
 }
}