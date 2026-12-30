// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {plan} from './target-runner.mjs';
const root=resolve('lab-test');
const config={provider:'qemu',commit:'a'.repeat(40),source:join(root,'source'),workspace:join(root,'west'),
  sdk:join(root,'sdk'),output:join(root,'output'),arm:join(root,'arm'),rv32:join(root,'rv32'),rv64:join(root,'rv64')};
test('plans pinned mixed QEMU campaign',()=>{
  const p=plan(config);assert.equal(p.command,'bash');assert.equal(p.env.ZARC_EXPECTED_COMMIT,config.commit);
  assert.equal(p.args[1],config.output);
});
test('rejects invalid and in-tree output configurations',()=>{
  assert.throws(()=>plan({...config,output:join(config.source,'build')}));
  assert.throws(()=>plan({...config,commit:'main'}));
  assert.throws(()=>plan({...config,provider:'unknown'}));
  assert.throws(()=>plan({...config,provider:'renode'}));
});
test('plans Renode smoke',()=>{
  const p=plan({...config,provider:'renode',renode:join(root,'renode')});
  assert.equal(p.command,'python3');assert.ok(p.args.includes('smoke'));
});
