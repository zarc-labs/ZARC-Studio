/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Re-measures the sibling-layout facts that tools/oaif-conformance-hook.mjs records in its header.

   The header went stale once: it stated "OAIF upstream main is <revision> and publishes NO
   conformance/ path", which was true on 2026-12-19 and false by 2026-12-23 because main had moved
   and now publishes a 35-vector corpus. Prose cannot be re-run, so this suite runs it. Every claim
   the hook exports is checked against the git OBJECT STORE — `ls-tree` and `show` only, never the
   working tree — so a sibling checkout with local edits, untracked files or a different branch
   checked out still yields the same answer, and no test here can pass by reading someone's scratch
   files.

   Revisions are pinned deliberately. An immutable commit's tree cannot drift, so the assertions
   below are strict about history and quiet about HEAD: nothing here asserts what OAIF's main branch
   looks like today, only what the recorded revisions publish. If a recorded revision is not present
   in the local store (a shallow or partial clone), or no sibling store can be found at all, that leg
   skips WITH A NAMED REASON; a silent skip would recreate the exact failure this file exists to
   prevent. The file carries ONE guarded omission site, in omitCase below, and setting
   ZARC_REQUIRE_OAIF_SIBLING=1 turns every omission here into a failure rather than an omission, so
   no host that demands the sibling can lose these legs quietly.

   Nothing in this file is a conformance claim, an admission, an approval or a qualification. Upstream
   marks the corpus it publishes NON-NORMATIVE, and that is reported, not inferred away. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
 ROOT_ENVIRONMENT_VARIABLE,
 MEASURED_UPSTREAM_REVISIONS,
 MEASURED_UPSTREAM_FACTS,
 SIBLING_CHECKOUT_DEPENDENT,
 discoverOaifSiblingCheckout,
 probeOaifCheckoutIdentity,
 resolveOaifRoot,
} from '../tools/oaif-conformance-hook.mjs';

const REPOSITORY_ROOT=resolve(fileURLToPath(new URL('..',import.meta.url)));

/* Every verified zarc-labs/OAIF checkout reachable from this clone. Ambiguity is an asset here: the
   facts are about immutable objects, so each store must agree, and a disagreement means the store is
   not what it claims. */
const collectCheckouts=()=>{
 const roots=[];
 const remember=root=>{const identity=probeOaifCheckoutIdentity(root);if(identity)roots.push({root,...identity});};
 const configured=resolveOaifRoot({env:process.env,repositoryRoot:REPOSITORY_ROOT});
 remember(configured.root);
 const matches=[];
 discoverOaifSiblingCheckout({repositoryRoot:REPOSITORY_ROOT,identityProbe:root=>{
  const identity=probeOaifCheckoutIdentity(root);if(identity)matches.push({root,...identity});return identity;}});
 for(const match of matches)if(!roots.some(entry=>resolve(entry.root)===resolve(match.root)))roots.push(match);
 return roots;
};
const CHECKOUTS=collectCheckouts();
const ABSENT_REASON='no verified zarc-labs/OAIF checkout was found from this Studio clone: '+
 ROOT_ENVIRONMENT_VARIABLE+' is unset or does not verify, and bounded sibling discovery under the '+
 'Studio ancestors found no clean zarc-labs/OAIF checkout. This leg re-measures the conformance-hook '+
 'header against the OAIF object store and cannot run without it; it is skipped with a named reason, '+
 'not silently. Set '+ROOT_ENVIRONMENT_VARIABLE+' to an OAIF checkout to run it.';

/* One omission site for the whole file, following the estate force-open convention already used at
   tests/i18n-browser.test.mjs:12 and tests/de-measurement-views.test.mjs:234: a body-level skip whose
   own line also carries a ZARC_REQUIRE_* variable, so tests/test-skip-disclosure.test.mjs records the
   site as GUARDED rather than as undisclosed debt. Setting ZARC_REQUIRE_OAIF_SIBLING=1 turns every
   omission below into a failure instead of an omission, so a host that demands the sibling can never
   have the re-measurement quietly disappear from its summary. */
const omitCase=(t,reason)=>{ if(reason===false)return false; if(process.env.ZARC_REQUIRE_OAIF_SIBLING==='1')assert.fail(String(reason)); t.skip(String(reason)); return true; };

const git=(root,args)=>{
 const outcome=spawnSync('git',['-C',root,...args],{encoding:'utf8',timeout:60000,windowsHide:true});
 return outcome.error||outcome.status!==0?null:String(outcome.stdout??'');
};
const hasObject=(root,revision)=>git(root,['cat-file','-e',revision+'^{commit}'])!==null;
/* Object-store only: the names git publishes under a path at a revision, never a filesystem listing.
   `recursive` mirrors `ls-tree -r`; without a trailing slash a bare directory path yields the tree
   entry itself, which is exactly the difference between "publishes a directory" and "publishes N
   files inside it". */
const treePaths=(root,revision,directory,{recursive=false}={})=>{
 const args=['ls-tree','--name-only'];
 if(recursive)args.push('-r');
 args.push(revision,directory);
 const text=git(root,args);
 return text===null?null:text.split('\n').filter(Boolean);
};
const present=(root,revision,directory)=>(treePaths(root,revision,directory)??[]).length>0;

/* The legs are emitted even with no sibling, so an absent checkout shows up as N named skips in the
   summary instead of a file whose legs silently disappeared. */
const CASES=CHECKOUTS.length?CHECKOUTS:[{root:null,origin:'',revision:''}];
const NO_SIBLING=CHECKOUTS.length?false:ABSENT_REASON;

for(const checkout of CASES){
 const label='['+(checkout.root??'no verified sibling')+']';

 test('the '+label+' sibling is a verified clean OAIF checkout with a resolvable HEAD',{timeout:120000},t=>{
  if(omitCase(t,NO_SIBLING))return;
  assert.equal(SIBLING_CHECKOUT_DEPENDENT,true,'the hook must keep recording that it reads a sibling');
  assert.match(checkout.origin,/zarc-labs\/OAIF/i,label+': origin is not the OAIF repository');
  assert.match(checkout.revision,/^[0-9a-f]{40}$/,label+': HEAD is not a 40-hex revision');
  // probeOaifCheckoutIdentity already refuses a dirty tree; assert it rather than trusting it.
  assert.equal(git(checkout.root,['status','--porcelain','--untracked-files=all']).trim(),'',
   label+': the discovery probe accepted a dirty checkout');
 });

 /* Immutable revisions: strict assertions, because a commit's tree can never change underneath. */
 for(const revision of [MEASURED_UPSTREAM_REVISIONS.candidate,MEASURED_UPSTREAM_REVISIONS.legacy_pinned,
  MEASURED_UPSTREAM_REVISIONS.previously_recorded_main]){
  test(label+' publishes the recorded paths at '+revision.slice(0,8),{timeout:120000},t=>{
   if(omitCase(t,NO_SIBLING))return;
   if(omitCase(t,hasObject(checkout.root,revision)?false:('named reason: revision '+revision+
    ' is not present in the object store at '+checkout.root+' (shallow or partial clone); fetch it to re-measure')))return;
   const conformance=present(checkout.root,revision,'conformance');
   const candidates=present(checkout.root,revision,'candidates');
   if(revision===MEASURED_UPSTREAM_REVISIONS.candidate){
    assert.equal(conformance,false,'the frozen 2.0.0 candidate publishes conformance/; the header is wrong');
    assert.equal(candidates,false,'the frozen 2.0.0 candidate publishes candidates/; the header is wrong');
   }else if(revision===MEASURED_UPSTREAM_REVISIONS.legacy_pinned){
    assert.equal(conformance,true,'the legacy pinned revision no longer publishes conformance/');
    assert.equal(candidates,true,'the legacy pinned revision no longer publishes candidates/');
    assert.ok((treePaths(checkout.root,revision,'candidates/0.1.0-candidate.1')??[]).length>0,
     'candidates/0.1.0-candidate.1 is not published at the legacy revision');
    // What listConformanceChecks can actually see: check-*.mjs at the top level of conformance/.
    const scripts=(treePaths(checkout.root,revision,'conformance/')??[])
     .map(path=>path.split('/').pop()).filter(name=>/^check[^/]*\.mjs$/.test(name));
    assert.equal(scripts.length,20,'the legacy check-script count moved; re-measure with: git -C "$SIB" '+
     'ls-tree --name-only '+revision+' conformance/ | sed \'s|.*/||\' | grep -cE \'^check[^/]*\\.mjs$\'');
   }else{
    assert.equal(conformance,false,'the 2026-12-19 recorded main published conformance/, so the header was wrong then too');
    assert.equal(candidates,false,'the 2026-12-19 recorded main published candidates/');
    assert.notEqual(git(checkout.root,['merge-base','--is-ancestor',revision,
     'refs/heads/main']),null,'the superseded revision is no longer an ancestor of main; the decay narrative is wrong');
   }
  });
 }

 /* The corpus limb. Pinned to the revision the hook records, not to refs/heads/main, so a moving
    branch cannot make this red and a stale recorded revision cannot stay silently wrong. */
 test(label+' re-measures the corpus facts the hook header records',{timeout:180000},t=>{
  if(omitCase(t,NO_SIBLING))return;
  const revision=MEASURED_UPSTREAM_REVISIONS.main;
  if(omitCase(t,hasObject(checkout.root,revision)?false:('named reason: recorded main '+revision+
   ' is absent from the store at '+checkout.root+'; fetch it or re-measure the header with '+
   'git -C "$SIB" rev-parse refs/heads/main')))return;
  assert.equal(present(checkout.root,revision,'conformance'),true,
   'the header says main publishes conformance/; the object store disagrees');
  assert.equal(present(checkout.root,revision,'candidates'),false,
   'the header says main publishes no candidates/; the object store disagrees');
  const scripts=(treePaths(checkout.root,revision,'conformance/')??[])
   .map(path=>path.split('/').pop()).filter(name=>/^check[^/]*\.mjs$/.test(name));
  assert.equal(scripts.length,0,'main now publishes check-*.mjs, so CORPUS_ONLY is no longer the honest state');
  const vectors=treePaths(checkout.root,revision,'conformance/vectors/',{recursive:true})??[];
  assert.ok(vectors.length>0,'the header calls this a vector corpus but conformance/vectors/ is empty');
  // The recorded number is checked against the immutable tree it was measured from. If upstream
  // grows the corpus, the recorded revision still answers, and a future re-measurement must move
  // the number together with the command that produced it.
  const recorded=MEASURED_UPSTREAM_FACTS.find(fact=>fact.revision===revision);
  assert.ok(recorded,'no MEASURED_UPSTREAM_FACTS entry for the recorded main revision');
  assert.equal(recorded.vector_files,vectors.length,'the header records '+recorded.vector_files+
   ' vector files but the tree publishes '+vectors.length+
   '; re-measure with: git -C "$SIB" ls-tree -r --name-only '+revision+' conformance/vectors | wc -l');
  const text=git(checkout.root,['show',revision+':conformance/manifest.json']);
  assert.notEqual(text,null,'conformance/manifest.json is not readable at the recorded revision');
  const manifest=JSON.parse(text);
  // Upstream's own disposition, quoted rather than summarised: the corpus is declared non-normative
  // and this suite refuses to let a future edit quietly drop that from the header.
  assert.match(String(manifest.status??''),/NON-NORMATIVE/,
   'upstream no longer marks the corpus NON-NORMATIVE; re-read what the hook is allowed to claim');
  assert.match(String(manifest.status??''),/REVIEW ONLY/,'upstream no longer marks the corpus REVIEW ONLY');
  assert.equal(typeof manifest.disclaimer,'string','the corpus manifest carries no disclaimer to quote');
  assert.match(manifest.disclaimer,/not a qualification/i,'the quoted disclaimer no longer refuses qualification');
  assert.equal(manifest.counts.total,vectors.length,
   'the manifest declares '+manifest.counts.total+' vectors but the tree publishes '+vectors.length);
  assert.equal(manifest.vectors.length,vectors.length,
   'the manifest lists '+manifest.vectors.length+' vector rows but the tree publishes '+vectors.length);
  assert.deepEqual(
   [...manifest.vectors.map(row=>row.path).sort()],
   vectors.map(path=>path.replace('conformance/','')).sort(),
   'the manifest names vector files the tree does not publish, or the reverse');
 });

 test(label+' keeps every hook-recorded fact consistent with the object store',{timeout:180000},t=>{
  if(omitCase(t,NO_SIBLING))return;
  const absent=MEASURED_UPSTREAM_FACTS.filter(fact=>!hasObject(checkout.root,fact.revision));
  if(omitCase(t,absent.length===0?false:('named reason: '+absent.length+' recorded revision(s) ('+
   absent.map(fact=>fact.role+' '+fact.revision.slice(0,8)).join(', ')+
   ') are absent from the store at '+checkout.root+'; fetch them or re-measure with: '+
   "git -C '$SIB' ls-tree --name-only <revision> conformance candidates")))return;
  for(const fact of MEASURED_UPSTREAM_FACTS){
   assert.match(fact.revision,/^[0-9a-f]{40}$/,fact.role+': facts must be pinned to a full revision');
   assert.equal(present(checkout.root,fact.revision,'conformance'),fact.publishes_conformance,
    fact.role+': the hook records publishes_conformance='+fact.publishes_conformance+
    ' for '+fact.revision.slice(0,8)+' but the store says otherwise; re-run: '+fact.commands);
   assert.equal(present(checkout.root,fact.revision,'candidates'),fact.publishes_candidates,
    fact.role+': the hook records publishes_candidates='+fact.publishes_candidates+
    ' for '+fact.revision.slice(0,8)+' but the store says otherwise; re-run: '+fact.commands);
  }
 });
}
