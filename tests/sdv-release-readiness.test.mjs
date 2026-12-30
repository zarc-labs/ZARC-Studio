// SPDX-License-Identifier: Apache-2.0
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {assessTrace,assessCheckout,checkStartup} from '../tools/sdv-release-readiness.mjs';

const register={requirements:[{id:'R1',verification_id:'V1',method:'test',evidence:'NOT RUN'}]};
const trace={records:[{requirement_id:'R1',verification_id:'V1',method:'test',evidence:'NOT RUN'}]};
function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'sdv-preflight-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  return root;
}
test('trace checks missing, duplicate, orphan and mismatched records',()=>{
  assert.deepEqual(assessTrace('.',register,trace).failures,[]);
  const bad={records:[...trace.records,...trace.records,{...trace.records[0],requirement_id:'unknown'}]};
  const f=assessTrace('.',register,bad).failures;
  assert.ok(f.includes('DUPLICATE_TRACE:R1'));
  assert.ok(f.includes('ORPHAN_TRACE:unknown'));
  assert.ok(assessTrace('.',register,{records:[]}).failures.includes('MISSING_TRACE:R1'));
  assert.ok(assessTrace('.',register,{records:[{...trace.records[0],evidence:'INTERNAL TEST'}]}).failures.includes('TRACE_MISMATCH:R1:evidence'));
});
test('historical pins report drift without granting approval or reading outside root',t=>{
  const root=fixture(t), bytes=Buffer.from('source');
  writeFileSync(join(root,'source.mjs'),bytes);
  const blob=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  const source_trace={basis:'a'.repeat(40),source:[{path:'source.mjs',blob},{path:'../outside',blob}]};
  const result=assessTrace(root,register,{records:[{...trace.records[0],source_trace}]});
  assert.deepEqual(result.failures,[]);
  assert.deepEqual(result.warnings,['SOURCE_PIN_UNAVAILABLE:R1:../outside']);
  writeFileSync(join(root,'source.mjs'),'changed');
  assert.ok(assessTrace(root,register,{records:[{...trace.records[0],source_trace}]}).warnings.includes('SOURCE_PIN_DRIFT:R1:source.mjs'));
});
test('checkout without revision is blocked',t=>{
  const root=fixture(t);
  const report=assessCheckout(root);
  assert.equal(report.status,'BLOCKED');
  assert.ok(report.failures.includes('GIT_REVISION_UNAVAILABLE'));
  assert.equal(report.acceptance,'NOT_RUN');
});
test('startup checks served resources and rejects missing engine',async t=>{
  const root=fixture(t);
  writeFileSync(join(root,'index.html'),'<html>test</html>');
  await assert.rejects(checkStartup(root));
  mkdirSync(join(root,'node_modules','babylonjs'),{recursive:true});
  writeFileSync(join(root,'node_modules','babylonjs','babylon.js'),'/* fixture */');
  const report=await checkStartup(root);
  assert.equal(report.status,'HTTP_SMOKE_PASSED');
  assert.equal(report.browser,'NOT_RUN');
  assert.equal(report.resources.length,2);
});
