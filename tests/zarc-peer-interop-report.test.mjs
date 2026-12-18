/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Suite for the issue-#696 runtime-bridge interop evidence tool.
// Deterministic on any host: every ZARC-dependent path here is the
// fail-closed one (absent checkout), which is exactly the behaviour the
// CI leg must never fake. The real PASS path is exercised by the
// runtime-bridge.yml native-host job on Linux, not by this suite.
//
// The MDF peer is NOT wholly fail-closed on this path: its Studio projection
// preflight is dependency-free and host-independent (it needs no ZARC
// checkout, no sealed export and no recording), so it genuinely runs against
// examples/measurement-mdf-fixture.json and passes. The honest aggregate for
// one executed leg and one refused leg is PARTIAL, not NOT-RUN — see
// lab/demo-runtime-interop.mjs runMdfReaderCheck.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

import {buildMdfExportDriver,provisionMdfExport,composeInteropReport,runInteropReport,
 PLACEHOLDER_REVISION,EXPORT_SOURCE,EXPORT_DOMAIN,PINNED_MDF_PACKAGES,REPORT_SCHEMA} from '../tools/zarc-peer-interop-report.mjs';

const TOOL=resolve(fileURLToPath(new URL('../tools/zarc-peer-interop-report.mjs',import.meta.url)));

function withTempDir(run){
 const directory=mkdtempSync(join(tmpdir(),'interop-report-test-'));
 try{return run(directory);}finally{rmSync(directory,{recursive:true,force:true});}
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

test('the CLI gate fails on broken input: --require-real with an absent ZARC checkout exits 1 and records NOT-RUN',()=>withTempDir(directory=>{
 const out=join(directory,'interop.json');
 const run=spawnSync(process.execPath,[TOOL,'--out',out,'--zarc-root',join(directory,'no-such-zarc'),
  '--require-real'],{encoding:'utf8',timeout:120000});
 assert.equal(run.status,1,'the gate must fail when neither peer actually executed');
 assert.ok(existsSync(out),'the honest NOT-RUN report is still written');
 const report=JSON.parse(readFileSync(out,'utf8'));
 assert.equal(report.schema,REPORT_SCHEMA);
 assert.equal(report.peers.shared_memory_mailbox.status,'NOT-RUN');
 // PARTIAL is the honest status here, and 'NOT-RUN' previously passed only
 // because PR #745's double ascent (resolve(dirname(...),'..')) made REPO_ROOT
 // resolve one level ABOVE the checkout, so fixturePath was unresolvable and
 // the dependency-free Studio projection preflight failed too — this test was
 // passing on that bug. With REPO_ROOT correct the preflight genuinely runs and
 // passes, while the ZARC independent reader leg stays fail-closed, so the
 // aggregate at lab/demo-runtime-interop.mjs:256 is PARTIAL. The reader leg is
 // still asserted NOT-RUN: nothing about the ZARC exchange is faked, and
 // PARTIAL with a NOT-RUN reader leg can only mean the Studio leg passed.
 assert.equal(report.peers.mdf_4_10_reader.status,'PARTIAL');
 assert.equal(report.peers.mdf_4_10_reader.zarc_independent_reader.status,'NOT-RUN');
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

test('the in-process report against an absent checkout records the mailbox and the ZARC reader leg NOT-RUN, never silently skipped',()=>{
 const report=runInteropReport({zarcRoot:join(tmpdir(),'definitely-absent-zarc-root'),python:'python'});
 assert.equal(report.schema,REPORT_SCHEMA);
 assert.equal(report.peers.shared_memory_mailbox.status,'NOT-RUN');
 // Same honest aggregate as the CLI gate above: the Studio projection
 // preflight is dependency-free and really executes on this host, so the MDF
 // peer is PARTIAL, while the ZARC independent reader leg the tool is named
 // for stays fail-closed. 'NOT-RUN' here previously held only because PR #745's
 // double ascent made the fixture path unresolvable, masking the preflight.
 assert.equal(report.peers.mdf_4_10_reader.status,'PARTIAL');
 assert.equal(report.peers.mdf_4_10_reader.zarc_independent_reader.status,'NOT-RUN');
 assert.equal(report.mdf_export_provision.status,'NOT-RUN');
 assert.equal(report.honesty.acceptance,'NOT RUN');
});