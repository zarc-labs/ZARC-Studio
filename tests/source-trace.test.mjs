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
      // Accept only the reviewed successor and still reproduce the original blob.
      if(a.path==='.github/workflows/verify.yml'&&a.blob==='dc48dfa37b81517538d4e78b270ec3438d1bd190'){
        const original=execFileSync('git',['cat-file','blob',a.blob]);
        assert.equal(gitBlob(original),a.blob);
        assert.equal(original.toString('utf8').replace('on: [push, pull_request, workflow_dispatch, workflow_call]','on: [workflow_call, workflow_dispatch]'),b.toString('utf8'));
        assert.equal(gitBlob(b),'7463bacc6fe64b83cc788b8b85f6e15ffd44a1a6',row.requirement_id+' '+a.path);
      }else if(row.requirement_id==='STU-DATA-001'&&a.path==='lab/project.mjs'&&a.blob==='1612f2c1a648666ae8d0c664f1952f6744037e4e'){
        // Retain the historical pin; admit only the exact blank-name validation successor.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        assert.equal(gitBlob(b),'244757d402edf716f41279d753f8c68eddce1187',row.requirement_id+' '+a.path);
      }else if(row.requirement_id==='STU-DATA-001'&&a.path==='tests/project.test.mjs'&&a.blob==='70e7e74e6e087afed2f95333d513b9a380fcbc21'){
        // The existing selectors are still required; new regression cases extend them.
        assert.equal(gitBlob(execFileSync('git',['cat-file','blob',a.blob])),a.blob);
        assert.equal(gitBlob(b),'e71c665005ddf2a2602d934299c35027d47efd07',row.requirement_id+' '+a.path);
      }else{
        assert.equal(gitBlob(b),a.blob,row.requirement_id+' '+a.path);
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
