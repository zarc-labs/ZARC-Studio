/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Demo C live-run tests (mission §53). The campaign runs headless over the
// documented loopback FIXTURE transport: these tests prove the thirteen-leg
// live protocol, the hash-chained ledger evidence and the honesty tags —
// never real ZARC interop (mission §25). Bridge legs must record their
// fail-closed reasons on non-Linux hosts. No test is skipped or weakened.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DEMO_C_LIVE_SCHEMA,COMM_SURFACE_EXPORT_SCHEMA,probeBridgeTransport,buildCommSurfaceExport,runDemoCLive} from '../tools/demo-c-live.mjs';
import {runDemoCCampaign,NATIVE_BUILD_COMMAND} from '../services/demo-c-campaign.mjs';
import {createLoopbackTransport} from '../services/runtime-loopback-transport.mjs';

test('the bridge probe records exact fail-closed reasons off Linux',()=>{
 const probe=probeBridgeTransport({env:{},platform:'win32'});
 assert.equal(probe.status,'NOT-RUN');
 assert.equal(probe.linux,false);
 assert.match(probe.reason,/Linux process-group supervision/);
 assert.match(probe.reason,/ZARC_SOURCE/);
 assert.match(probe.reason,/ZARC_COMMIT/);
 // The exact native build command travels with the probe record itself.
 assert.equal(probe.command,NATIVE_BUILD_COMMAND);
 assert.equal(probe.real_interop,false);
 const missingPin=probeBridgeTransport({env:{ZARC_SOURCE:'C:\\ZARC'},platform:'linux'});
 assert.equal(missingPin.status,'NOT-RUN');
 assert.match(missingPin.reason,/ZARC_COMMIT/);
 const malformed=probeBridgeTransport({env:{ZARC_SOURCE:'C:\\ZARC',ZARC_COMMIT:'abc123'},platform:'linux'});
 assert.equal(malformed.status,'NOT-RUN');
 const ready=probeBridgeTransport({env:{ZARC_SOURCE:'C:\\ZARC',ZARC_COMMIT:'a'.repeat(40)},platform:'linux'});
 assert.equal(ready.status,'AVAILABLE');
 assert.equal(ready.reason,null);
});

test('the comm-surface export record is deterministic and REVIEW_ONLY honest',async()=>{
 const campaign=await runDemoCCampaign({transport:createLoopbackTransport()});
 const first=buildCommSurfaceExport(campaign);
 const second=buildCommSurfaceExport(campaign);
 assert.equal(first.schema,COMM_SURFACE_EXPORT_SCHEMA);
 assert.equal(JSON.stringify(first),JSON.stringify(second));
 assert.equal(first.honesty.normative_admission,false);
 assert.equal(first.honesty.contract_approval,'PENDING');
 assert.equal(first.honesty.acceptance,'NOT RUN');
 assert.equal(first.services.length,3);
 assert.equal(first.transports.length,2);
 assert.equal(first.transports[0].evidence_class,'FIXTURE');
 assert.equal(first.transports[1].evidence_class,'REAL-UPSTREAM');
});

test('the thirteen-leg live run traces every §53 item over the fixture transport',async()=>{
 const report=await runDemoCLive({interop:false});
 assert.equal(report.schema,DEMO_C_LIVE_SCHEMA);
 assert.equal(report.evidence_class,'FIXTURE');
 assert.equal(report.real_interop,false);
 assert.equal(report.acceptance,'NOT RUN');
 assert.equal(report.legs.length,13);
 const traced=report.legs.map(entry=>entry.leg).sort();
 assert.deepEqual(traced,Array.from({length:13},(_,index)=>'S53-'+String(index+1).padStart(2,'0')));
 assert.ok(report.legs.every(entry=>entry.status==='PASS'));
 for(const entry of report.legs){
  assert.notEqual(entry.evidence_class,'REAL-UPSTREAM');
  assert.equal(entry.real_interop,false);
 }
 assert.equal(report.overall,'PASS');
});

test('the session ledger is hash-chained, re-verified and digested as evidence',async()=>{
 const report=await runDemoCLive({interop:false});
 assert.match(report.ledger.digest,/^[a-f0-9]{64}$/);
 assert.equal(report.ledger.chain.valid,true);
 assert.equal(report.ledger.chain.broken_at,null);
 assert.ok(report.ledger.entries>0);
 assert.equal(report.ledger.entries,report.ledger.chain.entries);
});

test('bridge and ZARC-peer sections carry honest host status, never fake interop',async()=>{
 const report=await runDemoCLive({interop:true});
 if(process.platform!=='linux'){
  assert.equal(report.bridge.status,'NOT-RUN');
  assert.match(report.bridge.reason,/host platform is/);
 }
 const mailbox=report.zarc_peer_interop.peers.shared_memory_mailbox;
 assert.ok(['PASS','NOT-RUN'].includes(mailbox.status));
 if(mailbox.status==='NOT-RUN'){
  assert.equal(mailbox.real_interop,false);
  assert.ok(mailbox.reason.length>0);
 }else{
  assert.equal(mailbox.real_interop,true);
 }
 const mdf=report.zarc_peer_interop.peers.mdf_4_10_reader;
 assert.equal(mdf.studio_projection_preflight.status,'PASS');
 assert.equal(mdf.studio_projection_preflight.mf4_not_written,true);
 assert.ok(['PASS','PARTIAL','NOT-RUN'].includes(mdf.status));
 const consumption=report.oaif_comm_surface.consumption;
 // The leg is the vendored OAIF 6.0.0 carrier, never a sibling checkout read at run time: a
 // moving dependency resolves at generation, and its digest travels with the report.
 assert.equal(consumption.status,'CONSUMED');
 assert.equal(consumption.source.kind,'VENDORED-CARRIER');
 assert.equal(consumption.source.revision,JSON.parse(readFileSync(fileURLToPath(new URL('../docs/oaif-6.0.0-release-pin.json',import.meta.url)),'utf8')).commit);
 assert.equal(consumption.source.tree,JSON.parse(readFileSync(fileURLToPath(new URL('../docs/oaif-6.0.0-release-pin.json',import.meta.url)),'utf8')).tree);
 assert.ok(consumption.totals.artifacts>0);
 assert.equal(consumption.normative_admission,false);
 assert.equal(consumption.acceptance,'NOT RUN');
 assert.equal(report.oaif_comm_surface.export.schema,COMM_SURFACE_EXPORT_SCHEMA);
 const runnerSource=readFileSync(fileURLToPath(new URL('../tools/demo-c-live.mjs',import.meta.url)),'utf8');
 assert.ok(!/consumeSiblingOaif|oaif-consumer-source/.test(runnerSource),
  'the Demo C OAIF leg must not resolve a sibling checkout at runtime');
});

test('a requested bridge run refuses missing prerequisites instead of falling back to a fixture',async()=>{
 await assert.rejects(runDemoCLive({transport:'bridge',runtimeOutput:'unused',bridgeEnv:{},interop:false}),/bridge transport unavailable.*ZARC_SOURCE.*ZARC_COMMIT/);
});

test('the live runner refuses an unknown transport',async()=>{
 await assert.rejects(runDemoCLive({transport:'typo',interop:false}),/unknown Demo C transport/);
});

test('a fixture live run records native execution as not requested',async()=>{
 const report=await runDemoCLive({interop:false});
 assert.equal(report.bridge.execution,'NOT-RUN');
 assert.equal(report.bridge.real_interop,false);
 assert.equal(report.runtime.real_interop,false);
});

test('the live CLI writes fixture evidence and refuses unavailable or unknown transports',async()=>{
 const parent=await mkdtemp(join(tmpdir(),'studio-demo-c-cli-'));
 const cli=fileURLToPath(new URL('../tools/demo-c-live.mjs',import.meta.url));
 try{
  const output=join(parent,'fixture.json');
  const fixture=spawnSync(process.execPath,[cli,'--out',output],{encoding:'utf8'});
  assert.equal(fixture.status,0,fixture.stderr);
  const report=JSON.parse(await readFile(output,'utf8'));
  assert.equal(report.real_interop,false);
  assert.equal(report.legs.length,13);
  assert.equal(report.ledger.chain.valid,true);
  for(const transport of ['bridge','typo']){
   const refused=join(parent,transport+'.json');
   const result=spawnSync(process.execPath,[cli,'--out',refused,'--transport',transport,'--runtime-out',join(parent,'native')],
    {encoding:'utf8',env:{...process.env,ZARC_SOURCE:'',ZARC_COMMIT:''}});
   assert.equal(result.status,1,result.stderr);
   assert.match(result.stderr,transport==='bridge'?/bridge transport unavailable/:/unknown Demo C transport/);
   await assert.rejects(readFile(refused),{code:'ENOENT'});
  }
 }finally{await rm(parent,{recursive:true,force:true});}
});

test('repeated live runs are byte-identical (deterministic evidence)',async()=>{
 const first=await runDemoCLive({interop:false});
 const second=await runDemoCLive({interop:false});
 assert.equal(JSON.stringify(first),JSON.stringify(second));
 assert.match(first.bundle_sha256,/^[a-f0-9]{64}$/);
 assert.equal(first.bundle_sha256,second.bundle_sha256);
});