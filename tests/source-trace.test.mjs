// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {buildTrace} from '../requirements/trace-model.mjs';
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
        assert.equal(stripSpdxHeaderLines(retentionSuccessor),stripSpdxHeaderLines(b.toString('utf8')),row.requirement_id+' '+a.path+' verify.yml diverged beyond action revision and retention lines');
      }else if(row.requirement_id==='STU-DATA-001'&&a.path==='lab/project.mjs'&&a.blob==='1612f2c1a648666ae8d0c664f1952f6744037e4e'){
        // Retain the historical pin; admit the blank-name validation successor,
        // then the W1-SCENE scene-persistence successor (scene document rides
        // with the admitted configuration), then the W1-ENV-WORLD
        // environment-persistence successor (generated/custom environment
        // documents ride with the admitted configuration); the linked source
        // claims are unchanged.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        sameUpToSpdxHeader(b.toString('utf8'),'eefb16a9cea5e2b9c4bde2eda53392a569db3a4c',row.requirement_id+' '+a.path);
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
        sameUpToSpdxHeader(b.toString('utf8'),'8ad5e1b310527cab63992cadae7923599d6c5294',row.requirement_id+' '+a.path);
      }else{
        if(gitBlob(b)!==a.blob){
          // SPDX license header migration successor: the pinned blob must
          // remain in history and the current file must differ from it only
          // in SPDX header lines.
          assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob,row.requirement_id+' '+a.path+' pinned blob missing from history');
          sameUpToSpdxHeader(b.toString('utf8'),a.blob,row.requirement_id+' '+a.path+' changed beyond SPDX header lines');
        }
      }
      if(a.selector)assert.equal(b.toString('utf8').split(a.selector).length,2,row.requirement_id+' '+a.selector);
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
