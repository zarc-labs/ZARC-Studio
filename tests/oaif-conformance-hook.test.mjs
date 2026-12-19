/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// OAIF conformance-hook tests (mission §26, S26-08). Hermetic: a fixture
// checkout root with an injected runner. The hook executes the OAIF
// repository's own check scripts; passing them is REVIEW_ONLY evidence about
// draft review scripts, never a conformance claim.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,writeFile,rm,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {listConformanceChecks,runConformanceHook,resolveOaifRoot,resolveCandidateAuthority,describeOaifCheckout,
 blockedReport,HOOK_SCHEMA,ROOT_ENVIRONMENT_VARIABLE,DEFAULT_ROOT_SPECIFIER,SIBLING_CHECKOUT_DEPENDENT,
 MEASURED_UPSTREAM_REVISIONS} from '../tools/oaif-conformance-hook.mjs';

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
  const checkout=describeOaifCheckout({env:{},repositoryRoot:studio,revisionProbe:()=>({revision:null,detail:'not probed'})});
  assert.equal(checkout.state,'UNRESOLVED');
  assert.equal(checkout.revision,null);
  assert.equal(checkout.revision_verified,false);
  assert.match(checkout.reason,/OAIF checkout not found at/);
  assert.match(checkout.reason,new RegExp(ROOT_ENVIRONMENT_VARIABLE));
  // The reason must name the measured upstream fact, not imply a local fault.
  assert.match(checkout.reason,new RegExp(MEASURED_UPSTREAM_REVISIONS.main));
  assert.match(checkout.reason,/publishes no conformance\/ path/);
 }finally{await rm(base,{recursive:true,force:true});}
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