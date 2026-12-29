/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {discoverTests,runTests,runTestsCaptured,suiteBatches} from '../tools/run-tests.mjs';

function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'studio test discovery '));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 return root;
}

test('discover named suites at all depths and ignore non-test fixtures',t=>{
 const root=fixture(t),nested=join(root,'integration','nested');
 mkdirSync(nested,{recursive:true});
 const expected=[join(root,'root.test.mjs'),join(nested,'nested.test.mjs')].sort();
 for(const path of expected)writeFileSync(path,'');
 writeFileSync(join(nested,'fixture.mjs'),'throw Error("not a suite")');
 writeFileSync(join(root,'test_browser.py'),'');
 assert.deepEqual(discoverTests(root),expected);
});

test('runner fails closed for an empty suite tree',t=>{
 assert.throws(()=>runTests(fixture(t)),/No JavaScript test suites/);
});

test('runner propagates real nested suite failures',t=>{
 const root=fixture(t),nested=join(root,'integration');
 mkdirSync(nested);
 writeFileSync(join(root,'root.test.mjs'),"import test from 'node:test'; test('root fixture',()=>{});\n");
 const path=join(nested,'nested.test.mjs');
 writeFileSync(path,"import test from 'node:test'; test('nested fixture',()=>{});\n");
 // Captured (not inherited) so the deliberate failing fixture's ✖ line and its
 // nested `ℹ fail 1` summary never leak into this outer suite's log (#466);
 // the captured output is asserted on instead, keeping the failure-detection
 // semantics under test.
 assert.equal(runTestsCaptured(root).status,0);
 writeFileSync(path,"import test from 'node:test'; test('nested fixture',()=>{throw Error('fixture failure')});\n");
 const failing=runTestsCaptured(root);
 assert.notEqual(failing.status,0);
 assert.match(failing.output,/fixture failure/);
});

test('runner supports repository-relative fixture paths from another caller directory',t=>{
 const root=fixture(t),suites=join(root,'tests');
 mkdirSync(suites);
 writeFileSync(join(root,'marker.txt'),'expected');
 writeFileSync(join(suites,'cwd.test.mjs'),
  "import test from 'node:test'; import assert from 'node:assert/strict'; import {readFileSync} from 'node:fs'; test('relative marker',()=>assert.equal(readFileSync('marker.txt','utf8'),'expected'));\n");
 assert.equal(runTestsCaptured(suites,{cwd:root}).status,0);
});

test('long suite lists preserve order and stay within the command budget',()=>{
 const paths=Array.from({length:400},(_,i)=>'directory with spaces/'.repeat(5)+i+'.test.mjs');
 const batches=[...suiteBatches(paths)];
 assert.ok(batches.length>1);
 assert.deepEqual(batches.flat(),paths);
 for(const batch of batches)assert.ok(batch.reduce((n,path)=>n+path.length+3,0)<=28000);
});

// The death of a batch is the absence of a verdict, not a verdict. The runner used to
// `return {status:1}` there, which deleted every later batch from the run in silence: on an
// OOM kill or a runner `timeout-minutes` cut the log read as a short suite that had passed
// everything it mentioned. Windows cannot reproduce this through a real child (measured: a
// process that kills itself with SIGKILL comes back to spawnSync as status 1, signal null),
// so the spawn is injected and the policy is what gets asserted.
test('a signal-killed batch still runs the later batches and names what went unobserved',t=>{
 const root=fixture(t),suites=join(root,'tests');
 mkdirSync(suites);
 const names=['a-first.test.mjs','b-killed.test.mjs','c-last.test.mjs','d-last.test.mjs'];
 for(const name of names){
  writeFileSync(join(suites,name),"import test from 'node:test'; test('ok',()=>{});\n");
 }
 const spawned=[];
 const fakeSpawn=(execPath,args)=>{
  const batch=args.slice(1);
  spawned.push(batch);
  if(batch.some(file=>file.includes('b-killed')))return {signal:'SIGKILL',status:null,stdout:'',stderr:''};
  return {signal:null,status:0,stdout:'',stderr:''};
 };
 const run=runTestsCaptured(suites,{cwd:root,batchLimit:1,spawn:fakeSpawn});
 assert.notEqual(run.status,0,'a batch killed by a signal must fail the run');
 assert.equal(spawned.length,names.length,'every batch after the killed one is still spawned, not abandoned');
 assert.deepEqual(run.unobserved.map(file=>file.split(/[\\/]/).pop()),['b-killed.test.mjs'],
  'only the suites in the killed batch are reported as unobserved');
 assert.deepEqual(run.signals,['SIGKILL'],'the terminating signal is recorded, not swallowed');
 assert.match(run.output,/UNOBSERVED SUITES: 1 of 4 discovered files/,'the count says how much of the run is missing');
 assert.match(run.output,/b-killed\.test\.mjs/,'the roster names the suite by path');
 assert.doesNotMatch(run.output,/c-last\.test\.mjs/,'a suite that ran is never reported as unobserved');
});
