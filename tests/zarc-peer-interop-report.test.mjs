/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Suite for the issue-#696 runtime-bridge interop evidence tool.
// Deterministic on any host: every ZARC-dependent path here is the
// fail-closed one (absent checkout), which is exactly the behaviour the
// CI leg must never fake. The real PASS path is exercised by the
// runtime-bridge.yml native-host job on Linux, not by this suite.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

import {buildMdfExportDriver,provisionMdfExport,composeInteropReport,runInteropReport,stderrTail,
 PLACEHOLDER_REVISION,PLACEHOLDER_REVISION_STATE,EXPORT_SOURCE,EXPORT_DOMAIN,PINNED_MDF_PACKAGES,REPORT_SCHEMA} from '../tools/zarc-peer-interop-report.mjs';

const TOOL=resolve(fileURLToPath(new URL('../tools/zarc-peer-interop-report.mjs',import.meta.url)));
// Platform selector as in tests/architecture.test.mjs:10, so the python-backed
// tests below actually RUN on python3-only hosts instead of silently returning
// (the suite header promises determinism on any host). When neither interpreter
// exists the tests skip loudly via t.skip rather than faking a green pass.
const python=process.platform==='win32'?'python':'python3';
const pythonAvailable=()=>spawnSync(python,['--version'],{encoding:'utf8'}).status===0;

function withTempDir(run){
 const directory=mkdtempSync(join(tmpdir(),'interop-report-test-'));
 try{return run(directory);}finally{rmSync(directory,{recursive:true,force:true});}
}

// The MDF 4.10 peer has two independent halves. Against an absent ZARC checkout
// the ZARC-dependent half must fail closed, while Studio's own dependency-free
// projection preflight genuinely runs on this host. The peer overall therefore
// tracks exactly which halves executed: PARTIAL once the report root resolves
// the Studio tool (issue #745), NOT-RUN while it cannot. Asserting one fixed
// value would have pinned the pre-#745 root bug as expected behaviour, so the
// derivation is asserted instead and PASS is refused in every case.
function assertPeerSplitAgainstAbsentCheckout(peer){
 assert.equal(peer.zarc_independent_reader.status,'NOT-RUN',
  'the independent ZARC reader must fail closed when the checkout is absent');
 assert.match(peer.zarc_independent_reader.reason,/not faked|absent|supplied/);
 assert.notEqual(peer.status,'PASS','an absent ZARC checkout can never yield a PASS peer');
 const projection=peer.studio_projection_preflight;
 assert.ok(projection,'the Studio projection half must be recorded, never silently skipped');
 assert.equal(projection.status==='PASS'?'PARTIAL':'NOT-RUN',peer.status,
  'the peer overall must equal which halves actually ran');
}

test('the export driver declares the pinned packages, the placeholder revision and bounded synthetic rows',()=>{
 const driver=buildMdfExportDriver(7);
 assert.match(driver,/studio_recording as rec/);
 assert.match(driver,new RegExp('range\\(7\\)'));
 assert.match(driver,new RegExp(PLACEHOLDER_REVISION));
 assert.match(driver,new RegExp('"'+EXPORT_SOURCE+'"'));
 assert.match(driver,new RegExp('"'+EXPORT_DOMAIN+'"'));
 assert.match(driver,/UART_REPLAY/);
 assert.match(driver,/UNVERIFIED_OBSERVATION/);
 assert.ok(!/datetime|time\.|wall/i.test(driver),'the driver must stay deterministic — no clock content');
 // A malformed row count can never widen the export: it falls back to the bounded default.
 assert.match(buildMdfExportDriver(0),/range\(12\)/);
 assert.match(buildMdfExportDriver('nope'),/range\(12\)/);
 assert.match(buildMdfExportDriver(-3),/range\(12\)/);
 assert.equal(PINNED_MDF_PACKAGES.asammdf,'8.8.35');
 assert.equal(PINNED_MDF_PACKAGES.mdfreader,'4.8.1');
});

// ZARC 5bff8f80 made record() take a required keyword-only `revision_state` and
// validate it as a pair with the revision (PLACEHOLDER mandates the all-zero
// revision, MEASURED forbids it). A driver that omits it raises TypeError before
// a single row is sealed, so the export provisioning reports NOT-RUN and the
// --require-real gate fails closed. That is exactly what turned the runtime-bridge
// leg red once the native-host pin moved to ZARC 38927068 (Studio dd7053c9); the
// authoritative PASS proof stays the Linux leg, this pins the call shape.
test('the export driver declares the revision state paired with the placeholder revision',()=>{
 const driver=buildMdfExportDriver(12);
 assert.equal(PLACEHOLDER_REVISION_STATE,'PLACEHOLDER');
 assert.match(driver,/REVISION_STATE = "PLACEHOLDER"/);
 assert.match(driver,/rec\.record\(RECORDING, \[iter\(rows\)\], REVISION, revision_state=REVISION_STATE\)/);
 assert.match(driver,/"revision_state": sealed\["source_revision_state"\]/);
 assert.ok(!/datetime|time\.|wall/i.test(driver),'the driver must stay deterministic — no clock content');
});

test('a failed export driver stays attributable: bounded, temp-normalized stderr tail',()=>{
 const directory=join(tmpdir(),'zarc-interop-export-TESTDIR');
 const trace=Array.from({length:20},(_,i)=>'noise '+i).concat(
  ['Traceback (most recent call last):',
   '  File "'+join(directory,'zarc_mdf_export_driver.py')+', line 22, in <module>',
   '    sealed = rec.record(RECORDING, [iter(rows)], REVISION)',
   "TypeError: record() missing 1 required keyword-only argument: 'revision_state'"]);
 const tail=stderrTail(trace.join('\n'),directory);
 assert.ok(tail.includes("missing 1 required keyword-only argument"),tail);
 assert.ok(tail.includes('<TEMP>'),'the random temporary path must not leak into the record');
 assert.ok(!tail.includes(directory),'the raw host directory is replaced, not appended to');
 assert.equal(tail.split('\n').length,8,'the tail is bounded to the last eight lines');
 assert.ok(tail.length<=1600);
 assert.equal(stderrTail('',directory),'');
 assert.equal(stderrTail(undefined,directory),'');
});

// The tail is produced by the real spawn path, not only by the helper: a stub
// estate whose record() keeps the pre-5bff8f80 signature must surface the exact
// TypeError through provisionMdfExport.reason_tail.
test('provisioning against a stub estate reports the captured failure tail, not a bare digest',t=>{
 if(!pythonAvailable()){t.skip('python unavailable');return;}
 withTempDir(directory=>{
  const pkg=join(directory,'src','engineering','local_exchange');
  for(const path of ['src','src/engineering','src/engineering/local_exchange'])mkdirSync(join(directory,path),{recursive:true});
  writeFileSync(join(pkg,'__init__.py'),'','utf8');
  // A stub frozen at the pre-5bff8f80 signature: the driver's revision_state is
  // rejected, and the record must show which call line raised, not only a digest.
  writeFileSync(join(pkg,'studio_recording.py'),
   'def record(path, sources, revision):\n    return {"rows": 0}\n','utf8');
  const result=provisionMdfExport({zarcRoot:directory,python});
  assert.equal(result.status,'NOT-RUN');
  assert.match(result.reason,/ZARC export driver exited 1; raw stderr sha256 [0-9a-f]{64}/);
  assert.match(result.reason_tail,/TypeError: record\(\) got an unexpected keyword argument/);
  assert.match(result.reason_tail,/revision_state/);
  assert.ok(result.reason_tail.includes('<TEMP>'),'the temporary driver path is normalized');
  assert.ok(!result.reason_tail.includes(directory),'the raw host path never reaches the record');
  assert.equal(result.export_folder,null);
 });
});

// Positive control against a stub that re-implements the pinned ZARC contract
// (record() keyword-only revision_state, validated as a pair with the revision).
// This proves the driver satisfies the documented signature and that the sealed
// state reaches the report; the real estate proof stays the Linux --require-real
// leg in runtime-bridge.yml, which this suite can never substitute for.
test('the driver call satisfies the pinned revision-state contract end to end',t=>{
 if(!pythonAvailable()){t.skip('python unavailable');return;}
 withTempDir(directory=>{
  for(const path of ['src','src/engineering','src/engineering/local_exchange'])mkdirSync(join(directory,path),{recursive:true});
  const pkg=join(directory,'src','engineering','local_exchange');
  writeFileSync(join(pkg,'__init__.py'),'','utf8');
  writeFileSync(join(pkg,'studio_recording.py'),[
   'def record(path, sources, revision, *, revision_state):',
   '    if revision_state == "MEASURED" and revision == "0" * 40:',
   '        raise ValueError("Placeholder revision cannot be declared MEASURED")',
   '    if revision_state != "MEASURED":',
   '        if revision_state != "PLACEHOLDER": raise ValueError("Invalid source revision state")',
   '        if revision != "0" * 40: raise ValueError("PLACEHOLDER state requires the all-zero revision")',
   '    return {"rows": sum(1 for _ in list(sources[0])),',
   '            "source_revision_state": revision_state, "schema": "zarc.studio-recording/2"}',
   '',
   'def export_mdf(path, destination, source, domain):',
   '    return {"sha256": "0" * 64, "schema": "zarc.studio-mdf-candidate/2",',
   '            "writer": "asammdf==stub", "acceptance": "NOT RUN", "conformance": "NOT ASSERTED"}',
   '',
  ].join('\n'),'utf8');
  const result=provisionMdfExport({zarcRoot:directory,python,rows:12});
  try{
   assert.equal(result.status,'PASS',result.reason_tail||result.reason);
   assert.equal(result.driver.revision_state,'PLACEHOLDER',
    'the sealed header state, not a hardcoded label, must reach the report');
   assert.equal(result.driver.rows,12);
   assert.equal(result.driver.schema,'zarc.studio-mdf-candidate/2');
   assert.equal(result.driver.acceptance,'NOT RUN','a passing export never becomes acceptance');
  }finally{
   if(result.directory)rmSync(result.directory,{recursive:true,force:true});
  }
 });
});

test('provisioning an export against an absent or incomplete checkout fails closed with the exact reason',()=>{
 const absent=provisionMdfExport({zarcRoot:join(tmpdir(),'definitely-absent-zarc-root'),python:'python'});
 assert.equal(absent.status,'NOT-RUN');
 assert.equal(absent.export_folder,null);
 assert.match(absent.reason,/absent|not faked/);
 // A directory that exists but is not the ZARC estate is refused too.
 withTempDir(directory=>{
  const notZarc=provisionMdfExport({zarcRoot:directory,python:'python'});
  assert.equal(notZarc.status,'NOT-RUN');
  assert.match(notZarc.reason,/lacks src\/engineering\/local_exchange\/studio_recording\.py/);
 });
});

test('the composed report keeps every honesty block and never claims physical data',()=>{
 const mailbox=Object.freeze({status:'PASS',real_interop:true,evidence_class:'ZARC-PEER-REAL'});
 const mdf=Object.freeze({status:'NOT-RUN',reason:'captured'});
 const report=composeInteropReport({mailbox,mdf,
  exportProvision:Object.freeze({status:'NOT-RUN',reason:'x'}),
  host:{platform:'linux'},python:'python'});
 assert.equal(report.schema,REPORT_SCHEMA);
 assert.equal(report.honesty.acceptance,'NOT RUN');
 assert.equal(report.honesty.conformance,'NOT ASSERTED');
 assert.equal(report.honesty.qualificationAsserted,false);
 assert.equal(report.data_provenance.physical_measurement,false);
 assert.equal(report.data_provenance.real_vehicle_data,false);
 assert.match(report.data_provenance.statement,/SYNTHETIC|synthetic/);
 assert.equal(report.peers.shared_memory_mailbox,mailbox);
 assert.equal(report.peers.mdf_4_10_reader,mdf);
});

test('the composed report is deterministic: identical inputs produce identical bytes',()=>{
 const args={mailbox:Object.freeze({status:'NOT-RUN',reason:'r'}),mdf:Object.freeze({status:'PARTIAL'}),
  exportProvision:Object.freeze({status:'NOT-RUN',reason:'r'}),host:{platform:'linux'},python:'python'};
 const a=JSON.stringify(composeInteropReport(args),null,2);
 const b=JSON.stringify(composeInteropReport(args),null,2);
 assert.equal(a,b);
});

// The whole point of reason_tail is that the PUBLISHED report is attributable,
// not only the in-process return value, so it is asserted through the CLI.
test('the published report carries the driver failure tail, so a red leg names its cause',t=>{
 if(!pythonAvailable()){t.skip('python unavailable');return;}
 withTempDir(directory=>{
  for(const path of ['src','src/engineering','src/engineering/local_exchange'])mkdirSync(join(directory,path),{recursive:true});
  const pkg=join(directory,'src','engineering','local_exchange');
  writeFileSync(join(pkg,'__init__.py'),'','utf8');
  writeFileSync(join(pkg,'studio_recording.py'),
   'def record(path, sources, revision):\n    return {"rows": 0}\n','utf8');
  const out=join(directory,'interop.json');
  const run=spawnSync(process.execPath,[TOOL,'--out',out,'--zarc-root',directory,'--python',python,'--require-real'],
   {encoding:'utf8',timeout:120000});
  assert.equal(run.status,1,'a stub estate that rejects the call must fail the gate');
  const report=JSON.parse(readFileSync(out,'utf8'));
  assert.equal(report.mdf_export_provision.status,'NOT-RUN');
  assert.match(report.mdf_export_provision.reason,/raw stderr sha256 [0-9a-f]{64}/);
  assert.match(report.mdf_export_provision.reason_tail,/TypeError: record\(\) got an unexpected keyword argument/,
   'the report must say which exception the pinned estate raised');
  assert.equal(report.honesty.acceptance,'NOT RUN');
 });
});

test('the CLI gate fails on broken input: --require-real with an absent ZARC checkout exits 1 and records the honest split',()=>withTempDir(directory=>{
 const out=join(directory,'interop.json');
 const run=spawnSync(process.execPath,[TOOL,'--out',out,'--zarc-root',join(directory,'no-such-zarc'),
  '--require-real'],{encoding:'utf8',timeout:120000});
 assert.equal(run.status,1,'the gate must fail when neither peer actually executed');
 assert.ok(existsSync(out),'the honest NOT-RUN report is still written');
 const report=JSON.parse(readFileSync(out,'utf8'));
 assert.equal(report.schema,REPORT_SCHEMA);
 assert.equal(report.peers.shared_memory_mailbox.status,'NOT-RUN');
 assertPeerSplitAgainstAbsentCheckout(report.peers.mdf_4_10_reader);
 assert.match(report.peers.shared_memory_mailbox.reason,/not faked|absent/);
 assert.equal(report.honesty.acceptance,'NOT RUN');
 assert.match(run.stderr,/require-real/);
}));

test('the CLI without --require-real records an honest NOT-RUN report and exits 0',()=>withTempDir(directory=>{
 const out=join(directory,'interop.json');
 const run=spawnSync(process.execPath,[TOOL,'--out',out,'--zarc-root',join(directory,'no-such-zarc')],
  {encoding:'utf8',timeout:120000});
 assert.equal(run.status,0);
 const report=JSON.parse(readFileSync(out,'utf8'));
 assert.equal(report.peers.shared_memory_mailbox.status,'NOT-RUN');
 assert.equal(report.mdf_export_provision.status,'NOT-RUN');
 assert.equal(report.honesty.acceptance,'NOT RUN');
}));

test('the CLI refuses to run without an explicit output path',()=>{
 const run=spawnSync(process.execPath,[TOOL],{encoding:'utf8',timeout:60000});
 assert.equal(run.status,2);
 assert.match(run.stderr,/usage/);
});

test('the in-process report against an absent checkout records both peers honestly, never silently skipped',()=>{
 const report=runInteropReport({zarcRoot:join(tmpdir(),'definitely-absent-zarc-root'),python:'python'});
 assert.equal(report.schema,REPORT_SCHEMA);
 assert.equal(report.peers.shared_memory_mailbox.status,'NOT-RUN');
 assertPeerSplitAgainstAbsentCheckout(report.peers.mdf_4_10_reader);
 assert.equal(report.mdf_export_provision.status,'NOT-RUN');
 assert.equal(report.honesty.acceptance,'NOT RUN');
});