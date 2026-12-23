/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// OAIF conformance-hook tests (mission §26, S26-08). Hermetic: a fixture
// checkout root with an injected runner. The hook executes the OAIF
// repository's own check scripts; passing them is REVIEW_ONLY evidence about
// draft review scripts, never a conformance claim.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile,rm,mkdtemp} from 'node:fs/promises';
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {listConformanceChecks,enumerateConformanceCorpus,runConformanceHook,resolveOaifRoot,resolveCandidateAuthority,
 describeOaifCheckout,blockedReport,HOOK_SCHEMA,ROOT_ENVIRONMENT_VARIABLE,DEFAULT_ROOT_SPECIFIER,
 SIBLING_CHECKOUT_DEPENDENT,MEASURED_UPSTREAM_REVISIONS,MEASURED_UPSTREAM_FACTS,DISCOVERY_ANCESTOR_LIMIT,
 discoverOaifSiblingCheckout,probeOaifCheckoutIdentity} from '../tools/oaif-conformance-hook.mjs';

async function fixtureRoot(){
 const parent=await mkdtemp(join(tmpdir(),'oaif-hook-'));
 await mkdir(join(parent,'conformance'),{recursive:true});
 await writeFile(join(parent,'conformance','check-observations.mjs'),'// fixture check\n','utf8');
 await writeFile(join(parent,'conformance','check-portable-types.mjs'),'// fixture check\n','utf8');
 await writeFile(join(parent,'conformance','notes.txt'),'not a check','utf8');
 return parent;
}

test('root resolution mirrors the documented OAIF_STUDIO_ROOT contract',()=>{
 const fixtureParent=join(tmpdir(),'oaif-hook-root-fixture');
 const repositoryRoot=join(fixtureParent,'workspace','studio');
 const supplied=resolveOaifRoot({env:{[ROOT_ENVIRONMENT_VARIABLE]:'../../OAIF'},repositoryRoot});
 assert.equal(supplied.source,'environment');
 assert.equal(supplied.root,join(fixtureParent,'OAIF'));
 const fallback=resolveOaifRoot({env:{},repositoryRoot});
 assert.equal(fallback.source,'default');
 assert.equal(fallback.specifier,DEFAULT_ROOT_SPECIFIER);
 assert.equal(fallback.root,resolveOaifRoot({env:{OAIF_STUDIO_ROOT:'  '},repositoryRoot}).root);
});

test('conformance checks are enumerated from the checkout itself',async()=>{
 const root=await fixtureRoot();
 try{
  const listed=listConformanceChecks(root);
  assert.equal(listed.available,true);
  assert.deepEqual(listed.checks,['check-observations.mjs','check-portable-types.mjs']);
  assert.equal(listConformanceChecks(join(root,'absent')).available,false);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('the hook executes selected checks and reports honest REVIEW_ONLY results',async()=>{
 const root=await fixtureRoot();
 try{
  const runner=script=>({status:script.endsWith('observations.mjs')?0:1,stdout:'output',stderr:''});
  const report=runConformanceHook({root,checks:['check-observations.mjs','check-portable-types.mjs'],runner});
  assert.equal(report.schema,HOOK_SCHEMA);
  assert.equal(report.review_only,true);
  assert.equal(report.normative,false);
  assert.equal(report.contract_approval,'PENDING');
  assert.equal(report.acceptance,'NOT RUN');
  assert.match(report.conformance_claim,/NONE/);
  assert.deepEqual(report.summary,{pass:1,fail:1,timeout:0,error:0});
  assert.equal(report.checks[0].status,'pass');
  assert.equal(report.checks[1].status,'fail');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('the hook refuses unknown checks, missing scripts and bad bounds',async()=>{
 const root=await fixtureRoot();
 try{
  const runner=()=>({status:0,stdout:'',stderr:''});
  const missing=runConformanceHook({root,checks:['check-absent.mjs'],runner});
  assert.equal(missing.checks[0].status,'error');
  assert.match(missing.checks[0].reason,/not present/);
  const badName=runConformanceHook({root,checks:['../escape.mjs'],runner});
  assert.equal(badName.checks[0].status,'error');
  assert.throws(()=>runConformanceHook({root,checks:[],runner}),/at least one check/);
  assert.throws(()=>runConformanceHook({root,checks:['check-observations.mjs'],runner,timeoutMs:10}),/timeout must be/);
  assert.throws(()=>runConformanceHook({checks:['check-observations.mjs'],runner}),/checkout root required/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('runner errors and signals surface as error and timeout results',async()=>{
 const root=await fixtureRoot();
 try{
  const report=runConformanceHook({root,checks:['check-observations.mjs'],runner:()=>({error:new Error('spawn failed'),status:null})});
  assert.equal(report.checks[0].status,'error');
  assert.match(report.checks[0].reason,/spawn failed/);
  const timedOut=runConformanceHook({root,checks:['check-observations.mjs'],runner:()=>({status:null,signal:'SIGTERM'})});
  assert.equal(timedOut.checks[0].status,'timeout');
 }finally{await rm(root,{recursive:true,force:true});}
});

// --- Explicit unresolved/blocked states (2026-12-19) -------------------------
// The hook is sibling-checkout dependent by construction. These tests assert that
// dependency is RECORDED and that an unresolvable sibling is a reported state,
// never an empty success and never a crash. Every fixture below is a scratch
// directory, so nothing here reads the real sibling OAIF checkout.

test('this hook records its sibling-checkout dependency instead of leaving it implied',()=>{
 assert.equal(SIBLING_CHECKOUT_DEPENDENT,true);
 // Positive control: the enumeration really does read a sibling path, so the
 // recorded dependency is not a vacuous constant.
 assert.equal(DEFAULT_ROOT_SPECIFIER,'../../OAIF');
 assert.equal(ROOT_ENVIRONMENT_VARIABLE,'OAIF_STUDIO_ROOT');
});

test('an absent sibling checkout is an explicit UNRESOLVED state naming the fix',async()=>{
 const base=await mkdtemp(join(tmpdir(),'oaif-hook-absent-'));
 try{
  const studio=join(base,'workspace','studio');
  await mkdir(studio,{recursive:true});
  // Discovery is injected so this asserts the REPORT, not this machine's directory tree.
  const checkout=describeOaifCheckout({env:{},repositoryRoot:studio,revisionProbe:()=>({revision:null,detail:'not probed'}),
   siblingDiscovery:()=>({root:null,tried:[join(base,'workspace'),base],ambiguous:false})});
  assert.equal(checkout.state,'UNRESOLVED');
  assert.equal(checkout.revision,null);
  assert.equal(checkout.revision_verified,false);
  assert.match(checkout.reason,/OAIF checkout not found at/);
  assert.match(checkout.reason,new RegExp(ROOT_ENVIRONMENT_VARIABLE));
  // The reason must name the re-measured upstream fact, not imply a local fault. It
  // was rewritten 2026-12-23 because the previous sentence ("main publishes no
  // conformance/ path") had decayed into a false statement: assert the CORRECTED
  // fact and the command that re-derives it, so this assertion cannot go stale quietly.
  assert.match(checkout.reason,new RegExp(MEASURED_UPSTREAM_REVISIONS.main));
  assert.match(checkout.reason,/DOES publish a conformance\/ corpus of vectors and a manifest but no check-\*\.mjs script/);
  assert.match(checkout.reason,/Re-measure with/);
  // The ancestors actually tried are reported, so a reader can see discovery ran.
  assert.match(checkout.reason,/Sibling discovery tried 2 ancestor directories/);
  assert.deepEqual(checkout.discovery.tried,[join(base,'workspace'),base]);
  assert.equal(checkout.discovery.default_exists,false);
  assert.equal(checkout.checked,MEASURED_UPSTREAM_REVISIONS.measured_on);
 }finally{await rm(base,{recursive:true,force:true});}
});

// --- Corpus visibility (2026-12-23) ------------------------------------------
// The hook used to report a published vector corpus as "publishes no check scripts"
// and exit, which is the same invisibility this audit is hunting. A checkout that
// publishes conformance/manifest.json and conformance/vectors/ but no check-*.mjs
// script must now be enumerated and named, while still reporting nothing executed.

async function corpusFixture({withScript=false,writeManifest=true}={}){
 const parent=await mkdtemp(join(tmpdir(),'oaif-hook-corpus-'));
 const conformance=join(parent,'conformance');
 await mkdir(join(conformance,'vectors'),{recursive:true});
 for(const name of ['OAIF-CAN-001.json','OAIF-CAN-002.json','OAIF-REF-001.json']){
  await writeFile(join(conformance,'vectors',name),'{"vector":"'+name+'"}\n','utf8');
 }
 await writeFile(join(conformance,'README.md'),'# corpus\n','utf8');
 if(writeManifest)await writeFile(join(conformance,'manifest.json'),JSON.stringify({
  status:'PROPOSED / REVIEW ONLY / NON-NORMATIVE',profile:'oaif-canonical-json/1',
  disclaimer:'not a qualification',counts:{accept:2,refuse:1,total:3},
  vectors:[{vector:'OAIF-CAN-001'},{vector:'OAIF-CAN-002'},{vector:'OAIF-REF-001'}]}),'utf8');
 if(withScript)await writeFile(join(conformance,'check-observations.mjs'),'// fixture\n','utf8');
 return parent;
}

test('a published corpus with no executable script is CORPUS_ONLY, not an invisible block',async()=>{
 const root=await corpusFixture();
 try{
  const corpus=enumerateConformanceCorpus(root);
  assert.equal(corpus.published,true);
  assert.equal(corpus.state,'PUBLISHED');
  assert.deepEqual(corpus.vector_files,['OAIF-CAN-001.json','OAIF-CAN-002.json','OAIF-REF-001.json']);
  assert.deepEqual(corpus.documents,['README.md','manifest.json']);
  // The counts are measured against the disk, and cross-checked against what the
  // manifest declares about itself, so neither side can rot silently.
  assert.equal(corpus.vector_file_count,3);
  assert.equal(corpus.declared_vector_count,3);
  assert.equal(corpus.declared_total_matches_disk,true);
  assert.equal(corpus.declared_rows_match_disk,true);
  // Upstream's own non-normativity is quoted, not paraphrased into a claim.
  assert.equal(corpus.upstream_status,'PROPOSED / REVIEW ONLY / NON-NORMATIVE');
  assert.equal(corpus.upstream_disclaimer,'not a qualification');
  assert.equal(corpus.normative,false);
  assert.equal(corpus.executed,false);
  assert.match(corpus.reason,/Enumerated, not executed/);

  const listed=listConformanceChecks(root,corpus);
  assert.equal(listed.available,false,'no script means nothing may be claimed as run');
  assert.equal(listed.state,'CORPUS_ONLY');
  assert.match(listed.reason,/DOES publish 2 document\(s\) and 3 vector file\(s\)/);
  assert.match(listed.reason,/PROPOSED \/ REVIEW ONLY \/ NON-NORMATIVE/);

  const blocked=blockedReport({checkout:{state:'RESOLVED',root},
   candidateAuthority:{status:'RESOLVED'},listed,corpus,state:'CORPUS_ONLY',notExecuted:'not_run',
   reason:listed.reason});
  assert.equal(blocked.state,'CORPUS_ONLY');
  assert.equal(blocked.acceptance,'NOT RUN');
  assert.equal(blocked.summary.pass,0);
  assert.equal(blocked.summary.not_run,1);
  assert.equal(blocked.summary.unresolved,undefined);
  assert.deepEqual(blocked.checks,[]);
  assert.equal(blocked.conformance_corpus.vector_file_count,3);
  assert.match(blocked.conformance_claim,/NONE/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('a corpus with no manifest is still enumerated and reports itself unmanifested',async()=>{
 const root=await corpusFixture({writeManifest:false});
 try{
  const corpus=enumerateConformanceCorpus(root);
  assert.equal(corpus.published,true);
  assert.equal(corpus.vector_file_count,3);
  assert.equal(corpus.declared_total_matches_disk,null,'no declared total to compare');
  assert.equal(corpus.upstream_status,null);
  assert.match(corpus.reason,/status not recorded/);
  assert.equal(corpus.manifest_read.present,false);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('an unreadable conformance directory reports ABSENT and refuses to infer upstream layout',async()=>{
 const parent=await mkdtemp(join(tmpdir(),'oaif-hook-nocorp-'));
 try{
  const corpus=enumerateConformanceCorpus(parent);
  assert.equal(corpus.published,false);
  assert.equal(corpus.state,'ABSENT');
  assert.equal(corpus.detail,'ENOENT');
  assert.equal(corpus.vector_file_count,0);
  assert.match(corpus.reason,/'conformance\/' is not readable at/);
  assert.match(corpus.reason,/re-measure with/);
  assert.match(corpus.reason,/Nothing was executed/);
  // The positive control: an empty-but-present directory is a different state.
  await mkdir(join(parent,'conformance'),{recursive:true});
  const empty=enumerateConformanceCorpus(parent);
  assert.equal(empty.published,false);
  assert.equal(listConformanceChecks(parent,empty).state,'UNRESOLVED');
  assert.match(listConformanceChecks(parent,empty).reason,/no check scripts and no corpus files/);
 }finally{await rm(parent,{recursive:true,force:true});}
});

test('a checkout that does publish scripts stays RESOLVED so the corpus limb is not a replacement',async()=>{
 const root=await corpusFixture({withScript:true});
 try{
  const corpus=enumerateConformanceCorpus(root);
  const listed=listConformanceChecks(root,corpus);
  assert.equal(listed.available,true);
  assert.equal(listed.state,'RESOLVED');
  assert.deepEqual(listed.checks,['check-observations.mjs']);
  // scripts present: the .mjs files are not counted as corpus documents
  assert.deepEqual(corpus.documents,['README.md','manifest.json']);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('sibling discovery is a recorded fallback and never overrides an explicit root',async()=>{
 const base=await mkdtemp(join(tmpdir(),'oaif-hook-discover-'));
 try{
  const studio=join(base,'group','studio-wt','w1');
  await mkdir(studio,{recursive:true});
  const found=join(base,'OAIF');
  await mkdir(join(found,'conformance','vectors'),{recursive:true});
  const checkout=describeOaifCheckout({env:{},repositoryRoot:studio,
   revisionProbe:()=>({revision:MEASURED_UPSTREAM_REVISIONS.main,detail:null}),
   siblingDiscovery:()=>({root:found,name:'OAIF',tried:[join(base,'group','studio-wt'),join(base,'group'),base]}),
   identityProbe:()=>null});
  assert.equal(checkout.state,'RESOLVED');
  assert.equal(checkout.source,'sibling','a found sibling must be labelled, not passed off as configured');
  assert.equal(checkout.root,found);
  assert.equal(checkout.discovery.default_exists,false);
  assert.equal(checkout.revision_verified,false);
  assert.match(checkout.reason,/bounded sibling discovery/);
  // An explicit environment root is used as given even when it does not exist.
  const explicit=describeOaifCheckout({env:{[ROOT_ENVIRONMENT_VARIABLE]:join(base,'nowhere')},repositoryRoot:studio,
   siblingDiscovery:()=>{throw new Error('discovery must not run for an explicit root');}});
  assert.equal(explicit.state,'UNRESOLVED');
  assert.equal(explicit.source,'environment');
  assert.match(explicit.reason,/never replaced by sibling discovery/);
 }finally{await rm(base,{recursive:true,force:true});}
});

test('ambiguous sibling discovery is refused rather than guessed',async()=>{
 const base=await mkdtemp(join(tmpdir(),'oaif-hook-ambig-'));
 try{
  const studio=join(base,'workspace','studio');
  await mkdir(studio,{recursive:true});
  const checkout=describeOaifCheckout({env:{},repositoryRoot:studio,
   siblingDiscovery:()=>({root:null,tried:[join(base,'workspace'),base],ambiguous:true}),identityProbe:()=>null});
  assert.equal(checkout.state,'UNRESOLVED');
  assert.equal(checkout.discovery.ambiguous,true);
  assert.match(checkout.reason,/more than one verified OAIF checkout, which is refused rather than guessed/);
 }finally{await rm(base,{recursive:true,force:true});}
});

test('the measured upstream facts are revision-pinned and carry their own commands',()=>{
 // The header's whole purpose is that a reader can re-measure it. A fact without a
 // command is the failure mode this change exists to remove, so it is asserted.
 assert.ok(MEASURED_UPSTREAM_FACTS.length>=3,'at least main, the candidate and the legacy revision are recorded');
 for(const fact of MEASURED_UPSTREAM_FACTS){
  assert.match(fact.revision,/^[0-9a-f]{40}$/,fact.role+': a fact must be pinned to a full revision');
  assert.match(fact.measured_on,/^\d{4}-\d{2}-\d{2}$/,fact.role+': a fact must be dated');
  assert.match(fact.commands,/ls-tree --name-only/,fact.role+': a fact must carry its re-measurement command');
 }
 // The still-true limbs are recorded as still true, and the decayed one is labelled.
 const candidate=MEASURED_UPSTREAM_FACTS.find(fact=>fact.revision===MEASURED_UPSTREAM_REVISIONS.candidate);
 assert.equal(candidate.publishes_conformance,false);
 assert.equal(candidate.publishes_candidates,false);
 const legacy=MEASURED_UPSTREAM_FACTS.find(fact=>fact.revision===MEASURED_UPSTREAM_REVISIONS.legacy_pinned);
 assert.equal(legacy.publishes_conformance,true);
 assert.equal(legacy.publishes_candidates,true);
 assert.equal(legacy.check_scripts,20,'20 top-level check-*.mjs is what the lister can see');
 const superseded=MEASURED_UPSTREAM_FACTS.find(fact=>fact.revision===MEASURED_UPSTREAM_REVISIONS.previously_recorded_main);
 assert.match(superseded.role,/ancestor of main/,'the old main must be recorded as decayed, not deleted');
});

test('automatic discovery refuses named impostors and its ancestor walk is bounded',()=>{
 const base=mkdtempSync(join(tmpdir(),'oaif-hook-identity-'));
 try{
  const plain=join(base,'OAIF-not-a-checkout');
  mkdirSync(plain,{recursive:true});
  // A directory merely NAMED OAIF is not a checkout: the identity probe says null.
  assert.equal(probeOaifCheckoutIdentity(plain),null);
  assert.equal(probeOaifCheckoutIdentity(join(base,'does-not-exist')),null);
  // The walk is bounded, so it cannot scan a whole drive on a machine that has no sibling.
  assert.ok(Number.isSafeInteger(DISCOVERY_ANCESTOR_LIMIT)&&DISCOVERY_ANCESTOR_LIMIT>0&&DISCOVERY_ANCESTOR_LIMIT<=6,
   'discovery must be bounded; measured limit '+DISCOVERY_ANCESTOR_LIMIT);
  const deep=join(base,'a','b','c','d','e','f','g','studio');
  mkdirSync(deep,{recursive:true});
  const seen=discoverOaifSiblingCheckout({repositoryRoot:deep,identityProbe:()=>null});
  assert.equal(seen.root,null);
  assert.equal(seen.tried.length,DISCOVERY_ANCESTOR_LIMIT,'the walk tried '+seen.tried.length+' ancestors, limit is '+
   DISCOVERY_ANCESTOR_LIMIT);
 }finally{rmSync(base,{recursive:true,force:true});}
});

test('the candidate authority reports the gates the shipped pin document actually states',()=>{
 // Measured 2026-12-23: docs/oaif-2.0.0-candidate-pin.json is tracked on this
 // branch and records its gates flat at the top level. Before this file read that
 // shape, the hook reported consumer_cutover null for a document that says
 // NOT_AUTHORIZED — a refusal rendered as silence, which is fail-open in reading.
 const authority=resolveCandidateAuthority();
 assert.equal(authority.status,'RESOLVED','the pin document is tracked; ABSENT here would be a real regression');
 assert.equal(authority.document,'docs/oaif-2.0.0-candidate-pin.json');
 assert.equal(authority.consumer_cutover,'NOT_AUTHORIZED');
 assert.equal(authority.release_authorization,'NOT_GRANTED');
 assert.match(authority.reason,/A null here means the document does not state that gate, not that the gate is open/);
 // Reading these gates authorises nothing.
 assert.match(authority.reason,/not an approval/);
});


test('a present sibling reports its revision without claiming it was verified',async()=>{
 const root=await fixtureRoot();
 try{
  const checkout=describeOaifCheckout({env:{[ROOT_ENVIRONMENT_VARIABLE]:root},repositoryRoot:process.cwd(),
   revisionProbe:()=>({revision:MEASURED_UPSTREAM_REVISIONS.legacy_pinned,detail:null})});
  assert.equal(checkout.state,'RESOLVED');
  assert.equal(checkout.revision,MEASURED_UPSTREAM_REVISIONS.legacy_pinned);
  // Fail-open guard: the tool holds no pin gate, so it must say so.
  assert.equal(checkout.revision_verified,false);
  assert.match(checkout.reason,/reported, not verified/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('an absent conformance directory is distinguished from a local read fault',async()=>{
 const root=await fixtureRoot();
 try{
  // Positive control first: the fixture checkout enumerates, so the negative
  // below is not merely an environment artifact.
  assert.equal(listConformanceChecks(root).available,true);
  const absent=listConformanceChecks(join(root,'no-checkout'));
  assert.equal(absent.available,false);
  assert.equal(absent.state,'UNRESOLVED');
  assert.match(absent.reason,/not present at/);
  assert.match(absent.reason,new RegExp(MEASURED_UPSTREAM_REVISIONS.main));
  assert.match(absent.reason,new RegExp(MEASURED_UPSTREAM_REVISIONS.legacy_pinned));
  assert.match(absent.reason,/statement about the sibling revision, not a local fault/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('a blocked report never reads as a pass',()=>{
 const blocked=blockedReport({checkout:{state:'UNRESOLVED',root:'/nowhere'},
  candidateAuthority:{status:'UNRESOLVED',document:null},reason:'no checkout'});
 assert.equal(blocked.state,'UNRESOLVED');
 assert.equal(blocked.review_only,true);
 assert.equal(blocked.normative,false);
 assert.equal(blocked.acceptance,'NOT RUN');
 assert.match(blocked.conformance_claim,/NONE/);
 assert.deepEqual(blocked.checks,[]);
 assert.equal(blocked.summary.pass,0);
 assert.equal(blocked.summary.fail,0);
 assert.equal(blocked.summary.unresolved,1);
 assert.equal(blocked.reason,'no checkout');
 // A reason cannot be omitted into silence.
 assert.match(blockedReport({}).reason,/could not be resolved/);
});

test('the candidate authority resolves the PR #813 pin absence as a state, not an import error',async()=>{
 const base=await mkdtemp(join(tmpdir(),'oaif-hook-auth-'));
 const write=async(directory,name,body)=>{await mkdir(join(directory,'docs'),{recursive:true});await writeFile(join(directory,'docs',name),body,'utf8');};
 const pinDocument=JSON.stringify({candidate_commit:'a'.repeat(40),candidate_status:'FROZEN_REVIEW_CANDIDATE',
  consumer_disposition:{consumer_cutover:'NOT_AUTHORIZED',normative_admission:'NOT_APPROVED',release_authorization:'NOT_GRANTED',independent_review:'NOT_RUN'}});
 const referenceDocument=JSON.stringify({candidate_commit:'b'.repeat(40),candidate_status:'FROZEN_REVIEW_CANDIDATE',
  consumer_disposition:{consumer_cutover:'NOT_AUTHORIZED',normative_admission:'NOT_APPROVED'},
  release_gates_record:{gates:{release_authorization:'NOT_GRANTED'}}});
 try{
  // Neither document: UNRESOLVED, and both are named as consulted.
  const empty=join(base,'empty');await mkdir(empty,{recursive:true});
  const none=resolveCandidateAuthority({repositoryRoot:empty});
  assert.equal(none.status,'UNRESOLVED');
  assert.equal(none.document,null);
  assert.equal(none.candidate_commit,null);
  assert.deepEqual(none.attempts.map(a=>[a.document,a.state]),
   [['docs/oaif-2.0.0-candidate-pin.json','ABSENT'],['docs/oaif-2.0.0-candidate-reference.json','ABSENT']]);
  assert.match(none.reason,/docs\/oaif-2\.0\.0-candidate-pin\.json/);
  assert.match(none.reason,/PR #813/);
  assert.match(none.reason,/No 2\.0\.0 contract bytes were read/);

  // Only the reference document (the pre-main reality): the missing pin is an
  // ABSENT attempt recorded beside a RESOLVED reference.
  const reference=join(base,'reference');await mkdir(reference,{recursive:true});
  await write(reference,'oaif-2.0.0-candidate-reference.json',referenceDocument);
  const viaReference=resolveCandidateAuthority({repositoryRoot:reference});
  assert.equal(viaReference.status,'RESOLVED');
  assert.equal(viaReference.document_kind,'CANDIDATE_REFERENCE');
  assert.equal(viaReference.candidate_commit,'b'.repeat(40));
  assert.equal(viaReference.consumer_cutover,'NOT_AUTHORIZED');
  assert.equal(viaReference.normative_admission,'NOT_APPROVED');
  // Falls through to release_gates_record when consumer_disposition is silent.
  assert.equal(viaReference.release_authorization,'NOT_GRANTED');
  assert.equal(viaReference.attempts[0].state,'ABSENT');

  // Only the PR #813 pin document: preferred, and its gates are quoted verbatim.
  const pinned=join(base,'pinned');await mkdir(pinned,{recursive:true});
  await write(pinned,'oaif-2.0.0-candidate-pin.json',pinDocument);
  const viaPin=resolveCandidateAuthority({repositoryRoot:pinned});
  assert.equal(viaPin.status,'RESOLVED');
  assert.equal(viaPin.document_kind,'CANDIDATE_PIN');
  assert.equal(viaPin.candidate_commit,'a'.repeat(40));
  assert.equal(viaPin.release_authorization,'NOT_GRANTED');

  // A malformed document is DEFECTIVE and moves on; it is never thrown.
  const broken=join(base,'broken');await mkdir(join(broken,'docs'),{recursive:true});
  await writeFile(join(broken,'docs','oaif-2.0.0-candidate-pin.json'),'{not json','utf8');
  const defective=resolveCandidateAuthority({repositoryRoot:broken});
  assert.equal(defective.attempts[0].state,'DEFECTIVE');
  assert.equal(defective.status,'UNRESOLVED');
 }finally{await rm(base,{recursive:true,force:true});}
});

test('a resolved candidate authority is still not an approval',async()=>{
 const base=await mkdtemp(join(tmpdir(),'oaif-hook-gates-'));
 try{
  await mkdir(join(base,'docs'),{recursive:true});
  await writeFile(join(base,'docs','oaif-2.0.0-candidate-reference.json'),JSON.stringify({
   candidate_commit:'c'.repeat(40),
   consumer_disposition:{consumer_cutover:'NOT_AUTHORIZED',normative_admission:'NOT_APPROVED'},
   release_gates_record:{gates:{release_authorization:'NOT_GRANTED',independent_review:'NOT_RUN'}}}),'utf8');
  const authority=resolveCandidateAuthority({repositoryRoot:base});
  assert.equal(authority.status,'RESOLVED');
  assert.match(authority.reason,/not an approval/);
  assert.match(authority.reason,/no cutover, admission, release, audit or qualification/);
 }finally{await rm(base,{recursive:true,force:true});}
});

test('the executed report records where its bytes came from',async()=>{
 const root=await fixtureRoot();
 try{
  const checkout={root,state:'RESOLVED',source:'environment',specifier:root,revision:MEASURED_UPSTREAM_REVISIONS.legacy_pinned,revision_verified:false};
  const authority={status:'RESOLVED',document:'docs/oaif-2.0.0-candidate-reference.json'};
  const report=runConformanceHook({root,checks:['check-observations.mjs'],runner:()=>({status:0,stdout:'ok'}),checkout,candidateAuthority:authority});
  assert.equal(report.state,'RESOLVED');
  assert.equal(report.sibling_checkout_dependent,true);
  assert.equal(report.root_resolution,checkout);
  assert.equal(report.candidate_authority,authority);
  // With nothing injected, the dependency is still stated rather than omitted.
  const bare=runConformanceHook({root,checks:['check-observations.mjs'],runner:()=>({status:0,stdout:'ok'})});
  assert.equal(bare.sibling_checkout_dependent,true);
  assert.equal(bare.root_resolution.state,'UNRESOLVED');
  assert.match(bare.root_resolution.reason,/no sibling resolution was recorded/);
  assert.ok(['RESOLVED','UNRESOLVED'].includes(bare.candidate_authority.status));
  if(bare.candidate_authority.status==='UNRESOLVED'){
   assert.match(bare.candidate_authority.reason,/docs\/oaif-2\.0\.0-candidate-pin\.json/);
  }
 }finally{await rm(root,{recursive:true,force:true});}
});