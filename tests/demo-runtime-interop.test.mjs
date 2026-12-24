/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// WS3 runtime/diagnostics interop tests (mission §53 runtime surface).
// Fail-closed honesty is the contract under test: unavailable ZARC peers are
// recorded NOT RUN with exact reasons and never faked; PYTHONPATH=src is set
// explicitly for every ZARC subprocess. A leg whose capability is absent is skipped WITH A NAMED
// REASON behind ZARC_REQUIRE_ZARC_ESTATE, never reported as a pass and never silently omitted.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {INTEROP_SCHEMA,MAILBOX_SCHEMA,MDF_SCHEMA,ZARC_PYTHONPATH,resolveZarcRoot,pythonVersion,runSharedMemoryMailboxPeer,runMdfReaderCheck,runZarcPeerInterop} from '../lab/demo-runtime-interop.mjs';

const REPO_ROOT=resolve(join(fileURLToPath(new URL('.',import.meta.url)),'..'));

const ZARC_ESTATE_REQUIRE_ENV='ZARC_REQUIRE_ZARC_ESTATE';

/* One omission site for the whole file, mirroring the sibling convention at
   tests/oaif2-upstream-conformance-facts.test.mjs:68. The guard is what makes the omission honest:
   a body-level `t.skip` whose own line also names a ZARC_REQUIRE_* variable, so
   tests/test-skip-disclosure.test.mjs records it as GUARDED rather than as undisclosed debt.
   ZARC_REQUIRE_ZARC_ESTATE=1 turns the omission into a failure, so a host that demands the peer
   exchange can never lose this leg quietly. It is set by no workflow today — no CI leg provisions a
   sibling ZARC checkout — and that is recorded, not implied, in
   docs/governance/ci-force-open-gates-2026-12-24.json. */
const omitCase=(t,reason)=>{ if(reason===false)return false; if(process.env.ZARC_REQUIRE_ZARC_ESTATE==='1')assert.fail(String(reason)); t.skip(String(reason)); return true; };

/* The fact the gate keys on, as a pure function of (root, filesystem, environment) so the control
   test below can prove both branches instead of trusting one host. Returns false when the estate
   really carries the peer, and a named reason string when it does not. */
const estateGapFor=(root,{exists=existsSync,env=process.env}={})=>{
 const bridge=join(root,'src','engineering','simulation','service_bridge.py');
 if(exists(bridge))return false;
 const {source}=resolveZarcRoot({env});
 return 'ZARC estate not present: '+bridge+' does not exist (root resolved from '+source+
  '), so the shared-memory mailbox peer cannot be spawned and no real exchange can be measured. '+
  'The explicit refusal paths are covered by the tests above; this leg needs a sibling ZARC '+
  'checkout. Set '+ZARC_ESTATE_REQUIRE_ENV+'=1 to turn this skip into a failure.';
};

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

test('a real ZARC peer exchange is attempted when the checkout exists and stays honest either way',t=>{
 // Gated-by-fact, never silently: when the read-only ZARC estate is present the mailbox peer
 // genuinely runs; a PASS must carry real exchanges, and a fail-closed host (Windows mapping-size
 // rounding) must record the exact reason. When the estate is ABSENT the leg is reported as a
 // NAMED SKIP, never as a pass: an always-true assertion here used to make `npm test` green on a
 // the verification never ran, which is the failure mode tests/test-skip-disclosure.test.mjs exists
 // to disclose. Nothing is skipped on a host that demands the peer.
 const gap=estateGapFor(resolveZarcRoot().root);
 if(omitCase(t,gap))return;
 const {root}=resolveZarcRoot();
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

test('the absent-estate leg cannot report a pass: the gate keys on the bridge and escalates on demand',()=>{
 // Positive control for the leg above, written so it turns RED if the vacuous branch ever returns.
 // (a) A root without the peer yields a NAMED gap carrying the exact missing path, how the root was
 // resolved, and the force-open variable; it is never an empty string and never a bare `true`.
 // (b) The same root WITH the peer yields no gap, so the gate keys on the fact and not on the path.
 // (c) The omission site escalates instead of skipping when the host demands the estate.
 // (d) The source is pinned, the way tests/test-skip-disclosure.test.mjs pins the corpus: recording a
 // pass where a verification did not run is the defect, so its return is a regression.
 const directory=mkdtempSync(join(tmpdir(),'demo-ws3-estate-gate-'));
 try{
  const absent=estateGapFor(join(directory,'no-such-zarc'));
  assert.equal(typeof absent,'string');
  assert.match(absent,/^ZARC estate not present: /);
  assert.match(absent,/service_bridge\.py/);
  assert.match(absent,/Set ZARC_REQUIRE_ZARC_ESTATE=1 to turn this skip into a failure\./);
  const bridge=join(directory,'present','src','engineering','simulation','service_bridge.py');
  mkdirSync(dirname(bridge),{recursive:true});
  writeFileSync(bridge,'# gate probe only; no ZARC code is executed by this control'+String.fromCharCode(10));
  assert.equal(estateGapFor(join(directory,'present')),false);
  const fakeT=()=>({skips:0,reason:null,skip(reason){this.skips+=1;this.reason=reason;}});
  // Both directions are driven from the environment inside the test, so the control proves the same
  // thing whether or not the ambient run already forces the estate open.
  const before=process.env.ZARC_REQUIRE_ZARC_ESTATE;
  try{
   delete process.env.ZARC_REQUIRE_ZARC_ESTATE;
   const t=fakeT();
   assert.equal(omitCase(t,absent),true);
   assert.equal(t.skips,1,'an unguarded host must record a named skip');
   assert.equal(t.reason,absent);
   process.env.ZARC_REQUIRE_ZARC_ESTATE='1';
   const demanded=fakeT();
   assert.throws(()=>omitCase(demanded,absent),/ZARC estate not present/);
   assert.equal(demanded.skips,0,'a host that demands the estate must never record a skip');
   assert.equal(omitCase(fakeT(),false),false,'a present estate must not omit anything');
  }finally{
   if(before===undefined)delete process.env.ZARC_REQUIRE_ZARC_ESTATE;
   else process.env.ZARC_REQUIRE_ZARC_ESTATE=before;
  }
  const text=readFileSync(fileURLToPath(import.meta.url),'utf8');
  assert.doesNotMatch(text,/assert\.ok\(true\)/,
   'this suite must not record a pass where a verification did not run');
  assert.match(text,/if\(omitCase\(t,gap\)\)return;/,
   'the estate leg must stay behind the named-skip gate');
 }finally{rmSync(directory,{recursive:true,force:true});}
});
