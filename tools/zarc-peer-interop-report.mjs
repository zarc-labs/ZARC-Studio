/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// ZARC peer interop evidence report for the runtime-bridge CI leg (issue #696).
//
//   node tools/zarc-peer-interop-report.mjs --out <path.json> [--zarc-root <path>]
//                                           [--python python] [--rows 12] [--require-real]
//
// Runs BOTH admitted ZARC Python peers against a read-only ZARC checkout
// (ZARC_SOURCE, else the documented sibling default) exactly like
// lab/demo-runtime-interop.mjs does for the local Demo C probe, with one
// addition for CI: it first provisions the ZARC-side MDF export folder the
// independent reader check requires, by driving the pinned ZARC estate's own
// engineering.local_exchange.studio_recording record()/export_mdf() path.
//
// HONESTY BOUNDARY (binding, inherited from lab/demo-runtime-interop.mjs):
//  - A peer that cannot execute is recorded NOT-RUN with the exact captured
//    reason, a sha256 digest of its raw stderr and a bounded tail of it —
//    never faked, never silently skipped. Only an actually executed exchange
//    carries real_interop:true.
//  - The MDF export is generated from deterministic SYNTHETIC UART_REPLAY
//    fixture rows declared in this file. No physical measurement exists or
//    is claimed: the recording header keeps acceptance "NOT RUN" and
//    source_authentication "NOT VERIFIED", and its source revision is the
//    all-zero placeholder declared under the PLACEHOLDER revision state (the
//    pinned record() requires that pair), and the exported manifest keeps
//    acceptance "NOT RUN" / conformance "NOT ASSERTED". The leg proves the
//    pinned reader/writer exchange mechanism, not vehicle data.
//  - --require-real turns the report into a CI gate: the process exits 1
//    unless BOTH peers actually reached PASS. Without the flag an honest
//    NOT-RUN report is still written and the exit is 0.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdtempSync,rmSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';

import {INTEROP_SCHEMA,resolveZarcRoot,pythonVersion,runSharedMemoryMailboxPeer,runMdfReaderCheck,ZARC_PYTHONPATH} from '../lab/demo-runtime-interop.mjs';

export const REPORT_SCHEMA=INTEROP_SCHEMA;
export const REPO_ROOT=resolve(join(fileURLToPath(new URL('.',import.meta.url)),'..'));
export const MDF_FIXTURE='examples/measurement-mdf-fixture.json';
export const PINNED_MDF_PACKAGES=Object.freeze({asammdf:'8.8.35',mdfreader:'4.8.1'});
// All-zero placeholder revision, declared together with the PLACEHOLDER state.
// The pinned estate's record() takes `revision_state` as a required keyword and
// validates the pair (src/engineering/local_exchange/studio_recording.py
// revision_identity, from ZARC 5bff8f80): PLACEHOLDER mandates the all-zero
// revision and MEASURED forbids it, so a placeholder can never travel under a
// measured label. Omitting the keyword is a TypeError, not a soft failure.
export const PLACEHOLDER_REVISION='0'.repeat(40);
export const PLACEHOLDER_REVISION_STATE='PLACEHOLDER';
export const EXPORT_SOURCE='ci-interop';
export const EXPORT_DOMAIN='ci.device-uptime';

const sha256=text=>createHash('sha256').update(String(text),'utf8').digest('hex');

// The ZARC-side export driver. Written to a temporary directory OUTSIDE the
// read-only ZARC checkout and executed with cwd=<zarc root> and
// PYTHONPATH=src, mirroring the mailbox driver convention in
// lab/demo-runtime-interop.mjs. Deterministic: one canonical JSON line on
// stdout, no wall-clock content.
export function buildMdfExportDriver(rows){
 const n=Number.isInteger(rows)&&rows>0?rows:12;
 return `# CI MDF export driver (issue #696): synthetic deterministic UART_REPLAY
# fixture rows sealed through the pinned ZARC recording path and exported
# with the pinned asammdf writer. No physical measurement; the recording
# header keeps acceptance NOT RUN / source_authentication NOT VERIFIED and
# the all-zero placeholder revision declared as the PLACEHOLDER state, which
# is the pair the pinned record() requires.
import json
import sys
from engineering.local_exchange import studio_recording as rec

SOURCE = ${JSON.stringify(EXPORT_SOURCE)}
DOMAIN = ${JSON.stringify(EXPORT_DOMAIN)}
SIGNAL = "speed"
UNIT = "m/s"
REVISION = ${JSON.stringify(PLACEHOLDER_REVISION)}
REVISION_STATE = ${JSON.stringify(PLACEHOLDER_REVISION_STATE)}
RECORDING, EXPORT = sys.argv[1], sys.argv[2]

rows = [
    {"source": SOURCE, "provider": "UART_REPLAY", "clock": "DEVICE_UPTIME_MS",
     "domain": DOMAIN, "tick": i * 10, "signal": SIGNAL, "unit": UNIT,
     "value": i, "quality": "UNVERIFIED_OBSERVATION"}
    for i in range(${n})
]
sealed = rec.record(RECORDING, [iter(rows)], REVISION, revision_state=REVISION_STATE)
manifest = rec.export_mdf(RECORDING, EXPORT, SOURCE, DOMAIN)
print(json.dumps({"status": "OK", "rows": sealed["rows"], "sha256": manifest["sha256"],
                  "schema": manifest["schema"], "writer": manifest["writer"],
                  "revision_state": sealed["source_revision_state"],
                  "acceptance": manifest["acceptance"], "conformance": manifest["conformance"]},
                 sort_keys=True))
`;
}

// A digest-only failure reason left the CI leg unattributable: reproducing it
// cost a full consolidated run. Keep a bounded tail of the captured stderr with
// the random temporary directory folded to a marker, so the record of a failure
// says which exception was raised without retaining the whole raw stream.
export function stderrTail(stderr,directory){
 const text=String(stderr??'').split(String(directory??'\u0000')).join('<TEMP>');
 const lines=text.split('\n').map(line=>line.replace(/\s+$/,'')).filter(Boolean);
 return lines.slice(-8).join('\n').slice(0,1600);
}

// Provision the ZARC-side export folder through the pinned estate's own
// record()/export_mdf() path. Fail-closed: any error is captured verbatim.
export function provisionMdfExport({zarcRoot,python='python',rows=12,timeoutMs=120000}={}){
 const base={status:'NOT-RUN',export_folder:null,recording:null,directory:null,driver:null};
 if(typeof zarcRoot!=='string'||!zarcRoot||!existsSync(resolve(zarcRoot))){
  return Object.freeze({...base,reason:'ZARC checkout root absent; the export folder is not faked'});
 }
 const bridge=join(resolve(zarcRoot),'src','engineering','local_exchange','studio_recording.py');
 if(!existsSync(bridge)){
  return Object.freeze({...base,reason:'pinned ZARC checkout lacks src/engineering/local_exchange/studio_recording.py at '+resolve(zarcRoot)});
 }
 let directory=null;
 try{
  directory=mkdtempSync(join(tmpdir(),'zarc-interop-export-'));
  const driverPath=join(directory,'zarc_mdf_export_driver.py');
  writeFileSync(driverPath,buildMdfExportDriver(rows),'utf8');
  const recording=join(directory,'ci-interop-recording.jsonl');
  const exportFolder=join(directory,'ci-interop-mdf-export');
  const run=spawnSync(python,[driverPath,recording,exportFolder],{
   cwd:resolve(zarcRoot),encoding:'utf8',timeout:timeoutMs,
   env:{...process.env,PYTHONPATH:ZARC_PYTHONPATH,PYTHONDONTWRITEBYTECODE:'1'},
  });
  if(run.error)return Object.freeze({...base,reason:'export driver could not be spawned: '+run.error});
  if(run.status!==0){
   const stderr=run.stderr||'';
   return Object.freeze({...base,reason:'ZARC export driver exited '+run.status+'; raw stderr sha256 '+sha256(stderr),
    reason_digest:sha256(stderr),raw_stderr_retained:false,reason_tail:stderrTail(stderr,directory)});
  }
  let payload;
  try{payload=JSON.parse(run.stdout);}catch{
   return Object.freeze({...base,reason:'export driver produced non-JSON output; treated as unusable'});
  }
  if(payload.status!=='OK'||typeof payload.sha256!=='string'){
   return Object.freeze({...base,reason:'export driver did not confirm a sealed export'});
  }
  return Object.freeze({...base,status:'PASS',export_folder:exportFolder,recording,directory,
   detail:'Sealed through the pinned ZARC studio_recording record()/export_mdf() path from '+payload.rows+' deterministic synthetic UART_REPLAY fixture rows; writer '+payload.writer+'; manifest schema '+payload.schema+'; acceptance NOT RUN; no physical claim.',
   driver:{rows:payload.rows,sha256:payload.sha256,schema:payload.schema,writer:payload.writer,
    acceptance:payload.acceptance,conformance:payload.conformance,source:EXPORT_SOURCE,domain:EXPORT_DOMAIN,
    revision_state:payload.revision_state??'NOT REPORTED BY THE SEALED HEADER'}});
 }finally{
  // The sealed recording and the export folder must both survive until the
  // independent reader has verified them against each other; only the driver
  // script is removed here. The caller removes the whole temporary directory.
  if(directory){
   rmSync(join(directory,'zarc_mdf_export_driver.py'),{force:true});
  }
 }
}

// Compose the deterministic interop report from the two peer legs plus the
// export provisioning record. Pure: no process spawning, no wall-clock.
export function composeInteropReport({mailbox,mdf,exportProvision,host,python}){
 return Object.freeze({
  schema:REPORT_SCHEMA,
  surface:'WS3 runtime/diagnostics interop — ZARC Python peers on the runtime-bridge CI leg (issue #696)',
  host:Object.freeze({platform:host.platform,python_version:pythonVersion(python)}),
  peers:Object.freeze({shared_memory_mailbox:mailbox,mdf_4_10_reader:mdf}),
  mdf_export_provision:exportProvision,
  data_provenance:Object.freeze({
   kind:'SYNTHETIC-DETERMINISTIC-FIXTURE',
   statement:'The MDF export is generated by the pinned ZARC estate record()/export_mdf() from deterministic synthetic UART_REPLAY fixture rows declared in tools/zarc-peer-interop-report.mjs. No physical measurement exists or is claimed; the recording and export manifests keep acceptance NOT RUN and conformance NOT ASSERTED, and the source revision is the all-zero PLACEHOLDER.',
   physical_measurement:false,real_vehicle_data:false,
  }),
  honesty:Object.freeze({acceptance:'NOT RUN',conformance:'NOT ASSERTED',qualificationAsserted:false}),
 });
}

export function runInteropReport({zarcRoot=null,python='python',rows=12,env=process.env}={}){
 const resolved=zarcRoot??resolveZarcRoot({env}).root;
 const mailbox=runSharedMemoryMailboxPeer({zarcRoot:resolved,python});
 const provision=provisionMdfExport({zarcRoot:resolved,python,rows});
 const mdf=runMdfReaderCheck({
  studioRoot:REPO_ROOT,fixturePath:resolve(REPO_ROOT,MDF_FIXTURE),
  zarcRoot:resolved,exportFolder:provision.status==='PASS'?provision.export_folder:null,
  recordingPath:provision.status==='PASS'?provision.recording:null,python,
 });
 if(provision.directory){rmSync(provision.directory,{recursive:true,force:true});}
 return composeInteropReport({mailbox,mdf,exportProvision:provision,host:{platform:process.platform},python});
}

function parseArgs(argv){
 const args=argv.slice(2);
 const flag=name=>{
  const inline=args.find(arg=>arg.startsWith('--'+name+'='));
  if(inline)return inline.slice(name.length+3);
  const index=args.indexOf('--'+name);
  if(index>=0&&index+1<args.length)return args[index+1];
  return undefined;
 };
 return {
  out:flag('out'),
  zarcRoot:flag('zarc-root'),
  python:flag('python')??'python',
  rows:flag('rows')?Number(flag('rows')):12,
  requireReal:args.includes('--require-real'),
 };
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=parseArgs(process.argv);
 if(!args.out||!Number.isInteger(args.rows)||args.rows<1){
  console.error('usage: node tools/zarc-peer-interop-report.mjs --out <path.json> [--zarc-root <path>] [--python python] [--rows 12] [--require-real]\n--require-real exits 1 unless BOTH ZARC peers actually reached PASS; an honest NOT-RUN report is never a silent success.');
  process.exitCode=2;
 }else{
  try{
   const report=runInteropReport({zarcRoot:args.zarcRoot??null,python:args.python,rows:args.rows});
   mkdirSync(dirname(resolve(args.out)),{recursive:true});
   writeFileSync(resolve(args.out),JSON.stringify(report,null,2)+'\n','utf8');
   const mailbox=report.peers.shared_memory_mailbox;
   const mdf=report.peers.mdf_4_10_reader;
   console.log(JSON.stringify({out:args.out,zarc_peer_interop:report.schema,
    mailbox:mailbox.status,mdf_reader:mdf.status,export_provision:report.mdf_export_provision.status,
    require_real:args.requireReal,acceptance:report.honesty.acceptance},null,1));
   if(args.requireReal){
    const both=mailbox.status==='PASS'&&mdf.status==='PASS';
    if(!both){
     console.error('require-real: the runtime-bridge interop gate needs both ZARC peers to actually execute; mailbox='+mailbox.status+' ('+(mailbox.reason??'recorded detail')+') mdf='+mdf.status+' ('+(mdf.reason??'recorded detail')+') — nothing is faked, the gate fails.');
     process.exitCode=1;
    }
   }
  }catch(error){
   console.error('interop report failed: '+(error&&error.message?error.message:String(error)));
   process.exitCode=1;
  }
 }
}