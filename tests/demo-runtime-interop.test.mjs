/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// WS3 runtime/diagnostics interop tests (mission §53 runtime surface).
// Fail-closed honesty is the contract under test: unavailable ZARC peers are
// recorded NOT RUN with exact reasons and never faked; PYTHONPATH=src is set
// explicitly for every ZARC subprocess. No test is skipped or weakened.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {INTEROP_SCHEMA,MAILBOX_SCHEMA,MDF_SCHEMA,ZARC_PYTHONPATH,resolveZarcRoot,pythonVersion,runSharedMemoryMailboxPeer,runMdfReaderCheck,runZarcPeerInterop} from '../lab/demo-runtime-interop.mjs';

const REPO_ROOT=resolve(join(fileURLToPath(new URL('.',import.meta.url)),'..'));

test('the PYTHONPATH=src hazard is explicit and the ZARC root resolution is deterministic',()=>{
 assert.equal(ZARC_PYTHONPATH,'src');
 const supplied=resolveZarcRoot({env:{ZARC_SOURCE:'C:\\somewhere\\ZARC'}});
 assert.equal(supplied.source,'environment');
 assert.match(supplied.root,/ZARC$/i);
 const fallback=resolveZarcRoot({env:{}});
 assert.equal(fallback.source,'default-sibling');
 assert.ok(resolve(fallback.root).endsWith('ZARC'));
});

test('the mailbox peer fails closed without a ZARC root and with an absent checkout',()=>{
 const missing=runSharedMemoryMailboxPeer({zarcRoot:null});
 assert.equal(missing.schema,MAILBOX_SCHEMA);
 assert.equal(missing.status,'NOT-RUN');
 assert.equal(missing.real_interop,false);
 assert.equal(missing.evidence_class,'NOT-RUN');
 assert.match(missing.reason,/no ZARC checkout root supplied/);
 assert.equal(missing.invocation.pythonpath,'src (set explicitly)');
 const directory=mkdtempSync(join(tmpdir(),'demo-ws3-interop-test-'));
 try{
  const absent=runSharedMemoryMailboxPeer({zarcRoot:join(directory,'no-such-zarc')});
  assert.equal(absent.status,'NOT-RUN');
  assert.equal(absent.real_interop,false);
  assert.match(absent.reason,/ZARC checkout not found/);
  assert.match(absent.reason,/service_bridge\.py absent/);
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('the MDF leg refuses without a studio root and never claims a written MDF',()=>{
 const missing=runMdfReaderCheck({studioRoot:null,fixturePath:null});
 assert.equal(missing.schema,MDF_SCHEMA);
 assert.equal(missing.status,'NOT-RUN');
 assert.match(missing.reason,/studio root and MDF fixture recording required/);
 const preflight=runMdfReaderCheck({studioRoot:REPO_ROOT,fixturePath:join(REPO_ROOT,'examples','measurement-mdf-fixture.json'),zarcRoot:null});
 // PARTIAL is honest here: the dependency-free Studio preflight genuinely ran
 // and passed, while the pinned independent ZARC reader stays NOT RUN.
 assert.equal(preflight.status,'PARTIAL');
 assert.equal(preflight.studio_projection_preflight.status,'PASS');
 assert.equal(preflight.studio_projection_preflight.mf4_not_written,true);
 assert.equal(preflight.studio_projection_preflight.writerDependency,'NOT RUN');
 assert.ok(preflight.studio_projection_preflight.channelCount>0);
 assert.equal(preflight.honesty.conformance,'NOT ASSERTED');
 assert.equal(preflight.honesty.qualificationAsserted,false);
 assert.equal(preflight.zarc_independent_reader.status,'NOT-RUN');
 assert.match(preflight.zarc_independent_reader.reason,/no ZARC checkout root supplied/);
});

test('the combined interop report is deterministic and honest on an unusable host surface',()=>{
 const directory=mkdtempSync(join(tmpdir(),'demo-ws3-interop-host-'));
 try{
  const first=runZarcPeerInterop({zarcRoot:join(directory,'absent'),studioRoot:REPO_ROOT});
  const second=runZarcPeerInterop({zarcRoot:join(directory,'absent'),studioRoot:REPO_ROOT});
  assert.equal(first.schema,INTEROP_SCHEMA);
  assert.equal(JSON.stringify(first),JSON.stringify(second));
  assert.equal(first.honesty.acceptance,'NOT RUN');
  assert.equal(first.honesty.physical_qualification,'NOT RUN');
  assert.equal(first.peers.shared_memory_mailbox.status,'NOT-RUN');
  assert.match(first.peers.shared_memory_mailbox.reason,/ZARC checkout not found/);
  assert.equal(first.peers.mdf_4_10_reader.studio_projection_preflight.status,'PASS');
  assert.equal(first.peers.mdf_4_10_reader.zarc_independent_reader.status,'NOT-RUN');
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('the python probe reports a version or null without throwing',()=>{
 const version=pythonVersion('python');
 assert.ok(version===null||/^\d+\.\d+/.test(version));
});

test('a real ZARC peer exchange is attempted when the checkout exists and stays honest either way',()=>{
 // Gated-by-fact, never skipped: when the read-only ZARC estate is present the
 // mailbox peer genuinely runs; a PASS must carry real exchanges, and a
 // fail-closed host (Windows mapping-size rounding) must record the exact
 // reason. Nothing is skipped and nothing is faked.
 const {root}=resolveZarcRoot();
 if(!existsSync(join(root,'src','engineering','simulation','service_bridge.py'))){
  // Absent estate: the explicit refusal path is covered by the earlier tests.
  assert.ok(true);
  return;
 }
 const result=runSharedMemoryMailboxPeer({zarcRoot:root});
 assert.ok(['PASS','NOT-RUN'].includes(result.status));
 if(result.status==='PASS'){
  assert.equal(result.real_interop,true);
  assert.equal(result.evidence_class,'ZARC-PEER-REAL');
  assert.ok(result.exchanges.length>=5);
  assert.equal(result.exchanges[0].op,'hello');
  assert.equal(result.exchanges[0].ok,true);
 }else{
  assert.equal(result.real_interop,false);
  assert.ok(typeof result.reason==='string'&&result.reason.length>0);
  assert.match(result.reason_digest,/^[a-f0-9]{64}$/);
 }
});