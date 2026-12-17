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
