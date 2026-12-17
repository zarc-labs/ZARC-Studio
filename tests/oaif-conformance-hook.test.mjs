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
import {listConformanceChecks,runConformanceHook,resolveOaifRoot,HOOK_SCHEMA,ROOT_ENVIRONMENT_VARIABLE,DEFAULT_ROOT_SPECIFIER} from '../tools/oaif-conformance-hook.mjs';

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