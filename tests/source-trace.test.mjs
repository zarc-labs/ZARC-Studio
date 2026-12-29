// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {buildTrace} from '../requirements/trace-model.mjs';
import {isPlainObject,isStrictPlainObject} from '../core/contracts.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const json=p=>JSON.parse(read(p));
const trace=json('requirements/trace.json');
const gitBlob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
// SPDX license header migration: the repository migrated every first-party
// SPDX identifier to Apache-2.0 and added SPDX-FileCopyrightText lines
// adjacent to the identifier. Historical trace pins stay untouched; a
// successor is admitted when the only difference from the pinned blob is
// SPDX header lines, so the linked source claims remain verifiable.
const SPDX_HEADER_LINE=/^\s*(?:\/\/|#|\/\*|\*)?\s*SPDX-(?:License-Identifier|FileCopyrightText):/;
const stripSpdxHeaderLines=text=>text.split('\n').filter(l=>!SPDX_HEADER_LINE.test(l)).join('\n');
const blobText=blob=>execFileSync('git',['cat-file','blob',blob]).toString('utf8');
const sameUpToSpdxHeader=(currentText,blob,msg)=>assert.equal(stripSpdxHeaderLines(currentText),stripSpdxHeaderLines(blobText(blob)),msg);
// Admit a purely-additive successor of a stale pin, measured rather than asserted by hand: the
// pinned blob must reproduce, every non-SPDX pinned line must survive in the current file in order
// (so no traced line was edited or dropped), the gained line count must equal the reviewed `added`,
// and `marker` must be one of the gained lines (so the change this branch admits is identified, not
// assumed). A successor that removes or rewrites a pinned line returns removed>0 or a different
// count here and fails; it does not fall through to the default branch, which would fail anyway.
const admitAdditiveSuccessor=(currentText,pinnedBlob,added,marker,msg)=>{
  const pinned=blobText(pinnedBlob);
  assert.equal(gitBlob(Buffer.from(pinned,'utf8')),pinnedBlob,msg+' pinned blob missing from history');
  const pl=stripSpdxHeaderLines(pinned).split('\n'), cl=stripSpdxHeaderLines(currentText).split('\n');
  let i=0; const gain=[];
  for(const l of cl){ if(i<pl.length&&l===pl[i]) i++; else gain.push(l); }
  assert.equal(pl.length-i,0,msg+' changed beyond SPDX header lines');
  assert.equal(gain.length,added,msg+' gained '+gain.length+' lines, not the reviewed '+added);
  assert.ok(gain.some(l=>l.includes(marker)),msg+' gained lines do not contain the admitted '+marker);
  return gain;
};
// The one Genesis lane change to lab/project.mjs, shared by the four records that pin through it.
const GENESIS_PROJECT_ADDED=37;
const GENESIS_PROJECT_MARKER='export function createGenesisProject(';
// PRD-245 (2ac0808e) routed every hand-written plain-object predicate in the first-party trees
// through the shared helpers in core/contracts.mjs. Nine trace pins moved by exactly that
// substitution. Admit it structurally rather than per file, and MEASURE the claim: the line delta
// must contain nothing but removed predicates/contracts imports and gained helper bindings/imports,
// the surviving lines must keep their relative order, and each admitted helper must agree with the
// predicate form it replaced on every input class the traced code can hand it. A pin that moved for
// any other reason returns ok:false here and still falls through to the default branch, which fails
// closed. No assertion is removed; the anchor selector is re-resolved against the current checkout.
const PRD245_PINNED_BLOBS=new Set([
  '5831d7cbda18f48ccd753f2314215e1533cc6666', // lab/release-record.mjs
  'd42c3517055904f4436ed38978d3216b5652b738', // lab/measurement.mjs
  '250982d60c69e516de205f6388c1df6d738edc49', // lab/simulation-reference.mjs
  '607adc065d7b5f423e38c09d0116afe76bbff697', // lab/virtual-hardware.mjs
  'e4645526310a963dc9554e34a70663278e8bf056', // lab/environment-models.mjs
  '75dd73497a4366229692947b6c4763014f2e4f9a', // lab/sdv-bindings.mjs
  'e00d336e2bc7921593f21edb50b887e0cc854579', // lab/network-observations.mjs
  'f51357fd552a913a9a81827b62c403f9f7393f86', // lab/security-events.mjs
]);
const CONTRACTS_IMPORT=/from '\.\.\/core\/contracts\.mjs';/;
const PRD245_HELPERS={isPlainObject,isStrictPlainObject};
// The two predicate shapes PRD-245 removed, written the way the pinned blobs wrote them.
const PINNED_PREDICATE_FORMS={
  isStrictPlainObject:v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype,
  isPlainObject:v=>v!==null&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v)),
};
const PINNED_PREDICATE_INPUTS=[null,undefined,0,1,NaN,'','x',[],[1],[{}],{},Object.create(null),
  Object.assign(Object.create(Object.prototype),{a:1}),()=>{},true,false,Symbol('probe'),new Map()];
function prd245Extraction(pinnedText,currentText){
  const fail=why=>({ok:false,why});
  const pl=pinnedText.split('\n'),cl=currentText.split('\n');
  const lost=pl.filter(l=>!cl.includes(l)),gain=cl.filter(l=>!pl.includes(l));
  if(!lost.length&&!gain.length)return {ok:true,helpers:[]};
  const predicate=l=>l.includes('Object.getPrototypeOf(');
  const predicates=lost.filter(predicate);
  const otherLost=lost.filter(l=>!predicate(l));
  if(!predicates.length)return fail('removed no hand-written plain-object predicate');
  if(!otherLost.every(l=>CONTRACTS_IMPORT.test(l)))return fail('removed a line that is neither a predicate nor a contracts import');
  if(!gain.every(l=>CONTRACTS_IMPORT.test(l)||/[A-Za-z]*is(?:Strict)?PlainObject\b/.test(l)))return fail('gained a line that is not a helper binding or contracts import');
  if(gain.length-lost.length<0||gain.length-lost.length>1)return fail('gained '+gain.length+' lines against '+lost.length+' removed');
  if(pl.filter(l=>predicate(l)).length!==predicates.length)return fail('a surviving line still holds a hand-written predicate of its own');
  // Order-preserving proof: the lines common to both texts appear in the same sequence, so this is
  // a substitution in place rather than a reshuffle of the module.
  if(pl.filter(l=>cl.includes(l)).join('\n')!==cl.filter(l=>pl.includes(l)).join('\n'))return fail('the surviving lines changed order');
  const pinnedNames=new Set();
  for(const l of lost)for(const m of l.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\.\/core\/contracts\.mjs'/g))m[1].split(',').forEach(x=>pinnedNames.add(x.trim()));
  const helpers=new Set();
  for(const l of gain)for(const m of l.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\.\/core\/contracts\.mjs'/g))
    for(const name of m[1].split(',').map(x=>x.trim()))if(!pinnedNames.has(name)){
      if(!Object.hasOwn(PRD245_HELPERS,name))return fail('imported '+name+' from core/contracts.mjs, which PRD-245 did not extract');
      helpers.add(name);
    }
  if(!helpers.size)return fail('gained a predicate-shaped line without importing an admitted helper');
  return {ok:true,helpers:[...helpers]};
}
test('direct source trace pins and unique selectors resolve in current checkout',()=>{
  let n=0;
  for(const row of trace.records){
    const t=row.source_trace;
    if(!t)continue;
    n++;
    assert.equal(t.state,'PARTIAL');
    assert.match(t.basis,/^[0-9a-f]{40}$/);
    assert.ok(t.scope&&t.source.length&&t.tests.length);
    for(const a of [t.design,...t.source,...t.tests,t.workflow]){
      assert.match(a.path,/^(?:lab|tests|docs|\.github\/workflows)\/[a-zA-Z0-9_./-]+$/);
      assert.ok(!a.path.split('/').includes('..'));
      const b=read(a.path);
      // Preserve historical trace pins. The consolidation changed the workflow
      // invocation and dependency provisioning, not the linked source claims.
      // PR #630 (27382aa) later restored pull_request verification triggers,
      // and the estate CI model then dropped the per-PR triggers for a single
      // consolidated run on push to main; the reviewed successors are
      // trigger-line-only vs the historical pin. Accept only the chained
      // successors and still reproduce the original blob.
      if(a.path==='.github/workflows/verify.yml'&&a.blob==='dc48dfa37b81517538d4e78b270ec3438d1bd190'){
        const original=execFileSync('git',['cat-file','blob',a.blob]);
        assert.equal(gitBlob(original),a.blob);
        assert.equal(stripSpdxHeaderLines(original.toString('utf8').replace('on: [push, pull_request, workflow_dispatch, workflow_call]','on: [workflow_call, workflow_dispatch]')),stripSpdxHeaderLines(b.toString('utf8')));
        sameUpToSpdxHeader(b.toString('utf8'),'7463bacc6fe64b83cc788b8b85f6e15ffd44a1a6',row.requirement_id+' '+a.path);
      }else if(a.path==='.github/workflows/verify.yml'&&a.blob==='9ee92ba3196b656464f8903d07e978e2425bfab9'){
        // The estate CI model (a single consolidated verification run on push
        // to main) dropped the per-PR triggers, so this successor is again
        // trigger-line-only; the linked source claims are unchanged.
        const original=execFileSync('git',['cat-file','blob',a.blob]);
        assert.equal(gitBlob(original),a.blob);
        assert.equal(stripSpdxHeaderLines(original.toString('utf8').replace('on: [pull_request, workflow_call, workflow_dispatch]','on: [workflow_call, workflow_dispatch]')),stripSpdxHeaderLines(b.toString('utf8')));
        sameUpToSpdxHeader(b.toString('utf8'),'7463bacc6fe64b83cc788b8b85f6e15ffd44a1a6',row.requirement_id+' '+a.path);
      }else if(a.path==='.github/workflows/verify.yml'&&a.blob==='f023ffc6a35a6e105e98b2b617e0c09e4f6cf2ed'){
        // Dependabot GitHub Actions bumps (PRs #726-#729) moved only the pinned
        // action revisions of the verification workflow: actions/checkout
        // 5.1.0 -> 7.0.1, actions/setup-node 5.0.0 -> 7.2.0, actions/setup-python
        // 6.3.0 -> 7.1.0 and actions/upload-artifact 6.0.0 -> 7.0.2 (twice).
        // Job names, ci-gate invocations and every linked source claim are
        // untouched. Preserve the historical pin; reproduce the original blob,
        // admit only this exact revision-line-only successor, then the successor.
        // 2026-12-21 §6 governance audit (ci-workflow-duplication-audit):
        // `retention-days: 14` is added to the two actions/upload-artifact steps,
        // matching the value runtime-bridge.yml already declares. This extends the
        // admitted chain by exactly those two lines; the f023ffc6 anchor is
        // preserved, the abc58ee6 intermediate link is re-asserted against the
        // revision successor, and no assertion is removed.
        const original=execFileSync('git',['cat-file','blob',a.blob]);
        assert.equal(gitBlob(original),a.blob);
        const revisionSuccessor=original.toString('utf8')
          .replace('actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09 # v5.1.0','actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1')
          .replace('actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444 # v5.0.0','actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0')
          .replace('actions/setup-python@ece7cb06caefa5fff74198d8649806c4678c61a1 # v6.3.0','actions/setup-python@6d4fd22b20465ccc0f7354476588e8df7c9ca0e0 # v7.1.0')
          .split('actions/upload-artifact@b7c566a772e6b6bfb58ed0dc250532a479d7789f # v6.0.0').join('actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2');
        // The Dependabot revision successor reproduces the previously admitted blob.
        sameUpToSpdxHeader(revisionSuccessor,'abc58ee622099980b013664978b5b44f6c89657c',row.requirement_id+' '+a.path+' revision successor diverges from the admitted blob');
        const retentionSuccessor=revisionSuccessor
          .split('if-no-files-found: warn').join('if-no-files-found: warn\n          retention-days: 14');
        // The retention successor reproduces the blob the pin admitted before PR #1000.
        sameUpToSpdxHeader(retentionSuccessor,'52133848516a66554ce68b8e5faeefc43e23cb1e',row.requirement_id+' '+a.path+' retention successor diverges from the admitted blob');
        // 2026-12-29 CI job-bound pass (PR #1000): the `verify` job declared
        // `timeout-minutes: 30` with no measurement behind it. Measured worst for this
        // job is 85 s (runs 50483412170, 50474701556, 50473787798 -> 82/85/74 s), and the
        // estate bound policy is max(15 min, 2x measured worst) rounded to a tidy 5, so
        // 30 -> 15. Same line count (109 vs 109), one line, and no job name, ci-gate
        // invocation or linked source claim moves. The f023ffc6 anchor and the retention
        // link above are both still re-asserted; this extends the admitted chain by
        // measurement and removes no assertion.
        const timeoutSuccessor=retentionSuccessor.replace('    timeout-minutes: 30','    timeout-minutes: 15');
        assert.equal(stripSpdxHeaderLines(timeoutSuccessor),stripSpdxHeaderLines(b.toString('utf8')),row.requirement_id+' '+a.path+' verify.yml diverged beyond action revision, retention lines and the measured timeout bound');
      }else if(row.requirement_id==='STU-DATA-001'&&a.path==='lab/project.mjs'&&a.blob==='1612f2c1a648666ae8d0c664f1952f6744037e4e'){
        // Retain the historical pin; admit the blank-name validation successor,
        // then the W1-SCENE scene-persistence successor (scene document rides
        // with the admitted configuration), then the W1-ENV-WORLD
        // environment-persistence successor (generated/custom environment
        // documents ride with the admitted configuration); the linked source
        // claims are unchanged. The Genesis successor of that chain head is admitted
        // below with the same measured, purely-additive rule the three eefb16a9 pins use.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        admitAdditiveSuccessor(b.toString('utf8'),'eefb16a9cea5e2b9c4bde2eda53392a569db3a4c',GENESIS_PROJECT_ADDED,GENESIS_PROJECT_MARKER,row.requirement_id+' '+a.path);
      }else if(a.path==='lab/project.mjs'&&a.blob==='eefb16a9cea5e2b9c4bde2eda53392a569db3a4c'){
        // Three records (STU-SDV-002, STU-DATA-002, STU-DATA-003) pin this blob, which was the
        // tree state the 2026-12-27 purge close-out measured. 4a8941eb2 "feat(genesis): author
        // six-node zonal reference vehicle" is the only commit since that touched this file:
        // git diff --numstat gives 37 added / 0 deleted, all inside the new createGenesisProject
        // block and its doc comment. Nothing the three anchors select was edited, and each
        // selector is re-resolved against the current checkout by the anchor check below.
        // Preserve the historical pin and admit only this measured, purely-additive successor.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob,row.requirement_id+' '+a.path+' pinned blob missing from history');
        admitAdditiveSuccessor(b.toString('utf8'),a.blob,GENESIS_PROJECT_ADDED,GENESIS_PROJECT_MARKER,row.requirement_id+' '+a.path);
      }else if(a.path==='lab/renderer.mjs'&&a.blob==='36d563f087974ff79be84fe9ee38d85131f5d141'){
        // Six records (STU-3D-001/-002/-004/-005, STU-SIM-001, STU-SDV-003) share this
        // pin, which is the tree state at b67174e6. The only commit since then that
        // touched lab/renderer.mjs is 0779270d (pointer hover feedback): it adds the
        // hoverEntityIdentity() resolver, the hoverFeedback viewport declaration and a
        // clearHover() call in the topology rebuild. It does not touch the
        // bundledStudioEnvironment declaration the anchors select, and that selector
        // still resolves exactly once. Preserve the historical pin, re-assert it from
        // history, and admit exactly this successor; no assertion is removed.
        // Two later successors ride on this pin and are admitted here rather than
        // silently tolerated:
        //   * 8cabc3be (PRD-290) replaced the one-line restore observer with
        //     attachContextLossRecovery(), so the renderer can emit the 'context-lost' kind its
        //     own taxonomy already listed. It deleted the `const restored=…add(…)` local but
        //     left 66520e21's teardown guard behind, so dispose() threw ReferenceError on every
        //     teardown before the remaining listeners were removed.
        //   * 100d7cfe removed exactly that dangling guard and nothing else.
        // Neither touches the bundledStudioEnvironment declaration these six records anchor on,
        // and the anchor selector below is still re-resolved against the current checkout.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        const rendererIntermediate='88b1f324e3b11fda760613a9d94bf61ef21738c4';
        const rendererSuccessor='f461ed9c06c6d1eb40cf3e8005d21cbc7591c6cc';
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',rendererIntermediate])),rendererIntermediate,row.requirement_id+' '+a.path+' admitted intermediate missing from history');
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',rendererSuccessor])),rendererSuccessor,row.requirement_id+' '+a.path+' admitted successor missing from history');
        sameUpToSpdxHeader(b.toString('utf8'),rendererSuccessor,row.requirement_id+' '+a.path);
        // Measured scope of the teardown fix: the name 88b1f324 declares three times is gone
        // entirely, and the teardown sequence around it is byte-identical, so only the dead
        // statement was removed and no cleanup step was lost with it.
        assert.equal((blobText(rendererIntermediate).match(/\brestored\b/g)??[]).length,3,row.requirement_id+' '+a.path+' intermediate no longer carries the three restore-observer mentions');
        assert.equal((blobText(rendererSuccessor).match(/\brestored\b/g)??[]).length,0,row.requirement_id+' '+a.path+' dangling restored reference survived the teardown fix');
        for(const seam of ['loopController.dispose();viewportObserver?.disconnect();','for(const cancel of [...pendingCaptures])cancel();','contextLoss.close();globalThis.removeEventListener(\'resize\',resize);'])
          assert.ok(blobText(rendererSuccessor).includes(seam),row.requirement_id+' '+a.path+' teardown seam '+seam+' is no longer intact');
      }else if(a.path==='lab/simulation-fidelity.mjs'&&a.blob==='35fc6933758a91c52895335c210e69d9d4e769d3'){
        // Three records (STU-SIM-003, STU-SIM-005, STU-SIM-007) share this pin, which
        // is the tree state at 5eab2d3f. Two commits touched the file since: 40154fe3
        // changed SPDX header lines only, and 4e5f8da3 (apply admitted fault decisions
        // to the live confined engine step) added faultInjectionStepInput() and
        // applyFaultInjection() and extended the export declaration the anchors select,
        // so the difference is no longer SPDX-only and the default branch cannot admit
        // it. Preserve the historical pin, re-assert it from history, and admit exactly
        // this successor; no assertion is removed. The selected declaration's selector
        // successor is admitted separately below.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob','b847b6f31bb69081a54641643b3b11d1a669f758'])),
          'b847b6f31bb69081a54641643b3b11d1a669f758',row.requirement_id+' '+a.path+' admitted intermediate missing from history');
        // 2ac0808e (PRD-245) is the only change after that intermediate: this module's hand-written
        // plain-object predicate was routed through core/contracts.mjs. Admit it with the same
        // structural test the nine PRD-245 pins use, so a further edit beyond the extraction fails.
        const fidelityVerdict=prd245Extraction(stripSpdxHeaderLines(blobText('b847b6f31bb69081a54641643b3b11d1a669f758')),stripSpdxHeaderLines(b.toString('utf8')));
        assert.ok(fidelityVerdict.ok,row.requirement_id+' '+a.path+' diverged from the admitted intermediate beyond the PRD-245 predicate extraction: '+fidelityVerdict.why);
        for(const name of fidelityVerdict.helpers)for(const v of PINNED_PREDICATE_INPUTS)
          assert.equal(PRD245_HELPERS[name](v),PINNED_PREDICATE_FORMS[name](v),
            row.requirement_id+' '+a.path+' '+name+' diverges from the predicate it replaced on '+Object.prototype.toString.call(v));
      }else if(a.path==='lab/domain.mjs'&&a.blob==='c93cae9d3a48ae3ab5da47fdc4e87df81cd8d9aa'){
        // PRJ-008 adds duplicate prerequisite refusal; preserve original evidence and selectors.
        // The W1-SCENE scene-editor increment extends lab/domain.mjs with the
        // project-embedded scene document and scene transactions; the W1-ENV-WORLD
        // increment declares the environment-free default in the project template;
        // the linked source claims are unchanged.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        sameUpToSpdxHeader(b.toString('utf8'),'84dad3a0cf4ca024973fd4b17de01c6b51c67962',row.requirement_id+' '+a.path);
      }else if(a.path==='tests/lab.test.mjs'&&a.blob==='552b5f67c41d717799e5d8a6a31a7a4898b7b98c'){
        // PRJ-008 adds regression cases without replacing the historical test anchors.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        sameUpToSpdxHeader(b.toString('utf8'),'f67402662d09d82ee9ae3ca136c6e2bafe3f3054',row.requirement_id+' '+a.path);
      }else if(a.path==='tests/cli.test.mjs'&&a.blob==='2c37b87310ab264a1d57ff847eb1e5297e4f1da6'){
        // Two records (STU-SDV-002, STU-DATA-003) pin this CLI test blob. The SDK/history
        // cluster added one regression for the published `source symbols` path, which used
        // to abort with `Cannot read properties of undefined (reading 'kind')` on a file
        // ending mid-declaration. Measured purely additive: all 174 non-SPDX pinned lines
        // survive in order (0 changed, 0 dropped) and exactly 26 lines are gained, so the
        // historical pin and every anchor it selects stay intact.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob,row.requirement_id+' '+a.path+' pinned blob missing from history');
        admitAdditiveSuccessor(b.toString('utf8'),a.blob,26,"source symbols answers a file that ends mid-declaration instead of crashing",row.requirement_id+' '+a.path);
      }else if(row.requirement_id==='STU-DATA-001'&&a.path==='tests/project.test.mjs'&&a.blob==='70e7e74e6e087afed2f95333d513b9a380fcbc21'){
        // The existing selectors are still required; PRJ-008 extends the admitted
        // regressions, W1-SCENE extends them for the persisted scene document and
        // W1-ENV-WORLD extends them for the persisted environment document.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        sameUpToSpdxHeader(b.toString('utf8'),'18bfea89a5e5141e9c71d6deabc2b2d6cd4cb37a',row.requirement_id+' '+a.path);
      }else if(row.requirement_id==='STU-DATA-001'&&a.path==='docs/project-storage.md'&&a.blob==='2dc66ed9194d6bced86a38d83b0e1bedd318d924'){
        // The design pin predates the scene and environment configuration fields;
        // the scope page restates the eleven admitted fields the declaration now
        // carries. The session-state scope claims the design anchored are unchanged.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        const docPrior='8ad5e1b310527cab63992cadae7923599d6c5294';
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',docPrior])),docPrior,row.requirement_id+' '+a.path+' admitted successor missing from history');
        // 2026-12-26 #953 documented the opt-in session-text handoff. Admit that successor only as
        // an append: every previously pinned paragraph survives byte-for-byte in place, and the
        // added region is exactly the one named section. No described storage behaviour was
        // rewritten, so the design claim the historical pin anchored still holds.
        const docPriorText=stripSpdxHeaderLines(blobText(docPrior));
        const docCurrentText=stripSpdxHeaderLines(b.toString('utf8'));
        assert.ok(docCurrentText.startsWith(docPriorText+'\n'),row.requirement_id+' '+a.path+' pinned bytes changed');
        assert.equal(docCurrentText.slice(docPriorText.length).split('## Optional local session text handoff').length,2,row.requirement_id+' '+a.path+' appended beyond the session-text section');
        assert.equal(gitBlob(b),'6f19b708e487d4573f1b523a45acd8686a369c29',row.requirement_id+' '+a.path+' diverged from the admitted append-only successor');
      }else if(PRD245_PINNED_BLOBS.has(a.blob)){
        // PRD-245 predicate extraction: see prd245Extraction above. The pinned blob stays in
        // history, the current file must differ from it ONLY by that substitution, and each helper
        // the file now imports must agree with the predicate form it replaced on every input class.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob,row.requirement_id+' '+a.path+' pinned blob missing from history');
        const verdict=prd245Extraction(stripSpdxHeaderLines(blobText(a.blob)),stripSpdxHeaderLines(b.toString('utf8')));
        assert.ok(verdict.ok,row.requirement_id+' '+a.path+' is not a PRD-245 predicate extraction: '+verdict.why);
        for(const name of verdict.helpers)for(const v of PINNED_PREDICATE_INPUTS)
          assert.equal(PRD245_HELPERS[name](v),PINNED_PREDICATE_FORMS[name](v),
            row.requirement_id+' '+a.path+' '+name+' diverges from the predicate it replaced on '+Object.prototype.toString.call(v));
      }else if(a.path==='tests/scenario-regression.test.mjs'&&a.blob==='18ba218894b2090100a195a05b6821906552766d'){
        // #952 added a numerical-tolerance regression after every previously traced test.
        // Preserve the pinned bytes (apart from SPDX lines) and admit only the exact append-only
        // successor landed by #952; the original selector still resolves below.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        assert.equal(gitBlob(b),'02ce359638206d7f6ef099ed5a3896bca4ca333b');
        const prior=stripSpdxHeaderLines(blobText(a.blob));
        const current=stripSpdxHeaderLines(b.toString('utf8'));
        assert.ok(current.startsWith(prior+'\n'),row.requirement_id+' '+a.path+' pinned bytes changed');
        assert.equal(current.slice(prior.length).split('optional numerical review keeps exact differences and replays its policy').length,2);
      }else if(a.path==='tests/next-studio.test.mjs'&&a.blob==='6ceb49c51b4f5c4baf1bbd8177816d2da540c91e'){
        // The S2-001/S2-003 stylesheet-cascade lane appended new gates to this pinned test file and
        // widened its node:fs import with readdirSync. Preserve the historical pin, re-assert it from
        // history, and require the current file to be the pinned bytes plus additions only: every
        // pinned line survives, in order, so no traced coverage was dropped. The anchor test name is
        // still re-resolved against the current checkout by the selector check below.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob,row.requirement_id+' '+a.path+' pinned blob missing from history');
        const pl=stripSpdxHeaderLines(blobText(a.blob)).split('\n');
        const cl=stripSpdxHeaderLines(b.toString('utf8')).split('\n');
        assert.deepEqual(pl.filter(l=>!cl.includes(l)).filter(l=>!/^import \{[^}]*\} from '[^']+';$/.test(l)),[],
          row.requirement_id+' '+a.path+' lost pinned test lines that are not an import widening');
        // The one import the lane rewrote must still carry every pinned binding.
        for(const l of pl.filter(x=>!cl.includes(x))){
          const m=/^import \{([^}]*)\} from '([^']+)';$/.exec(l);
          const twin=m&&cl.find(c=>c.startsWith('import {')&&c.endsWith(" from '"+m[2]+"';"));
          assert.ok(twin&&m[1].split(',').every(n=>twin.includes(n.trim())),
            row.requirement_id+' '+a.path+' import widening dropped the pinned binding '+l.slice(0,60));
        }
        // Pinned lines keep their relative order: they must form a subsequence of the current file,
        // so the lane only added gates and never restructured the traced ones.
        let cursor=-1;
        for(const l of pl) if(cl.includes(l)){
          const at=cl.indexOf(l,cursor+1);
          assert.ok(at>cursor,row.requirement_id+' '+a.path+' pinned test lines changed order');
          cursor=at;
        }
        // Coverage, not bytes: every test the pin declared is still a test in the current file.
        const pinnedTests=[...pl.join('\n').matchAll(/test\(\s*'([^']+)'/g)].map(m=>m[1]);
        const currentTests=new Set([...cl.join('\n').matchAll(/test\(\s*'([^']+)'/g)].map(m=>m[1]));
        assert.ok(pinnedTests.length>=1,row.requirement_id+' '+a.path+' pin declares no tests');
        assert.deepEqual(pinnedTests.filter(name=>!currentTests.has(name)),[],
          row.requirement_id+' '+a.path+' dropped a pinned test name');
      }else{
        if(gitBlob(b)!==a.blob){
          // SPDX license header migration successor: the pinned blob must
          // remain in history and the current file must differ from it only
          // in SPDX header lines.
          assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob,row.requirement_id+' '+a.path+' pinned blob missing from history');
          sameUpToSpdxHeader(b.toString('utf8'),a.blob,row.requirement_id+' '+a.path+' changed beyond SPDX header lines');
        }
      }
      if(a.selector){
        if(a.path==='lab/simulation-fidelity.mjs'&&a.blob==='35fc6933758a91c52895335c210e69d9d4e769d3'){
          // 4e5f8da3 extended the selected export declaration with the two admitted
          // fault-injection names, so the historical selector is no longer a substring
          // of the current checkout. The uniqueness claim is not relaxed: re-assert it
          // at its original end (exactly once in the pinned blob, which is still in
          // history) and then require the successor to resolve exactly once in the
          // current checkout. Both ends are now checked, where before only one was.
          assert.equal(blobText(a.blob).split('export const {DYNAMICS_FIDELITY,DYNAMICS_MODELS,dynamicsCatalog,admitDynamicsSelection,evaluateDynamics,SYNC_POLICIES,convertTimebase,createCoSimulation,FAULT_CONTEXTS,validateFaultInjection}=createSimulationFidelity();').length,2,row.requirement_id+' '+a.path+' historical selector is not unique in the pinned blob');
          assert.equal(b.toString('utf8').split('export const {DYNAMICS_FIDELITY,DYNAMICS_MODELS,dynamicsCatalog,admitDynamicsSelection,evaluateDynamics,SYNC_POLICIES,convertTimebase,createCoSimulation,FAULT_CONTEXTS,validateFaultInjection,faultInjectionStepInput,applyFaultInjection}=createSimulationFidelity();').length,2,row.requirement_id+' '+a.selector+' selector successor is not unique in the current checkout');
        }else{
          assert.equal(b.toString('utf8').split(a.selector).length,2,row.requirement_id+' '+a.selector);
        }
      }
    }
    const w=read(t.workflow.path).toString('utf8');
    assert.ok(w.includes('  '+t.workflow.job+':')&&w.includes('bash tools/ci-gate.sh node_test_suite npm test'));
  }
  assert.ok(n>=15);
});
test('direct trace remains partial and unlinked rows remain visible',()=>{
  const register={requirements:trace.records.map(r=>({id:r.requirement_id,verification_id:r.verification_id,method:r.method,evidence:r.evidence}))};
  const out=buildTrace(register,trace,{records:[]},{features:[]},{ids:{requirements:[],clauses:[]}});
  assert.equal(out.counts.directSourceLinked,trace.records.filter(r=>r.source_trace).length);
  for(const r of out.rows){
    if(!r.sourceTrace){assert.ok(r.gaps.includes('NO_DIRECT_SOURCE_TRACE'));continue;}
    for(const a of r.sourceTrace.source)assert.ok(out.reverse.directSourceAnchors[a.path+'::'+a.selector].includes(r.id));
    for(const a of r.directTestSelectors)assert.ok(out.reverse.directTests[a].includes(r.id));
    assert.equal(r.sourceTrace.state,'PARTIAL');
  }
});
