/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Demo C live run (mission §53): the thirteen-leg SDV development lifecycle
// executed headless over the admitted runtime-session stack.
//
//   node tools/demo-c-live.mjs --out <path.json> [--zarc-root <path>] [--oaif-out <path>] [--transport loopback|bridge] [--runtime-out <directory>]
//
// HONESTY BOUNDARY (absolute, mission §25/§60/§62):
//  - Default loopback execution is fixture evidence, never native interop.
//  - An explicit bridge run executes only the pinned native-service profile;
//    the generated bundle and typed communication remain model evidence.
//  - ZARC Python peers (shared-memory mailbox, MDF 4.10 reader check) run as
//    subprocesses with PYTHONPATH=src set explicitly; unavailable peers are
//    recorded NOT RUN with the captured reason.
//  - The OAIF comm-surface leg consumes the VENDORED OAIF 6.0.0 release bytes
//    through the generated authority carrier. It resolves no sibling checkout,
//    no ambient root and no environment path: a moving dependency must never be
//    read at runtime, and the carrier is pinned by commit, tree and per-payload
//    digest (studio/oaif5-authority.mjs, docs/oaif-6.0.0-release-pin.json).
//  - The session ledger is hash-chained and re-verified end to end; the
//    digest is committed evidence. Acceptance stays NOT RUN everywhere.
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {runDemoCCampaign,NATIVE_BUILD_COMMAND} from '../services/demo-c-campaign.mjs';
import {createLoopbackTransport} from '../services/runtime-loopback-transport.mjs';
import {createBridgeTransport} from '../services/runtime-bridge-transport.mjs';
import {createMemoryLedger,verifyLedgerChain} from '../services/runtime-session-manager.mjs';
import {runZarcPeerInterop} from '../lab/demo-runtime-interop.mjs';
import {CARRIER_CONSUMER_CUTOVER, CARRIER_QUALIFICATION, OAIF_AUTHORITY, OAIF_CARRIER_PINS, corpus, payloadNames} from '../studio/oaif5-authority.mjs';

export const DEMO_C_LIVE_SCHEMA='zarc-studio.demo-c-live/1';
export const COMM_SURFACE_EXPORT_SCHEMA='zarc-studio.demo-c-comm-surface-export/1';
export const OAIF_LEG_SCHEMA='zarc-studio.demo-c-oaif-leg/1';

const REPO_ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const sha256=text=>createHash('sha256').update(text,'utf8').digest('hex');

// Fail-closed bridge probe: records the exact reason the real-upstream legs
// cannot execute on this host (Linux + ZARC_SOURCE + 40-hex ZARC_COMMIT).
export function probeBridgeTransport({env=process.env,platform=process.platform}={}){
 const source=typeof env.ZARC_SOURCE==='string'&&env.ZARC_SOURCE.length>0;
 const commitValid=typeof env.ZARC_COMMIT==='string'&&/^[a-f0-9]{40}$/.test(env.ZARC_COMMIT);
 const reasons=[];
 if(platform!=='linux')reasons.push('runtime/bridge.py requires Linux process-group supervision and a local toolchain; host platform is '+platform);
 if(!source)reasons.push('ZARC_SOURCE (absolute clean checkout) is not set');
 if(!commitValid)reasons.push('ZARC_COMMIT (40-hex pin) is not set or malformed');
 return Object.freeze({
  status:reasons.length?'NOT-RUN':'AVAILABLE',
  platform,linux:platform==='linux',zarc_source_set:source,zarc_commit_valid:commitValid,
  command:NATIVE_BUILD_COMMAND,
  reason:reasons.length?reasons.join('; ')+' — native provider execution recorded NOT RUN; nothing is faked.':null,
  evidence_class:'REAL-UPSTREAM',real_interop:false,
 });
}

// Deterministic OAIF comm-surface export record for the Demo C runtime
// surface: REVIEW_ONLY consumption, no normative admission.
export function buildCommSurfaceExport(campaign){
 return Object.freeze({
  schema:COMM_SURFACE_EXPORT_SCHEMA,
  demo:'C — SDV development lifecycle (mission §53)',
  basis:'session-transport campaign evidence; every transport keeps its declared evidence class',
  services:campaign.stages.find(stage=>stage.id==='sample-application')?.evidence?.registrations?.map(entry=>Object.freeze({service:entry.service,status:entry.state??entry.status}))??[],
  transports:Object.freeze([
   Object.freeze({name:'loopback',evidence_class:'FIXTURE',real_interop:false,origin:'FIXTURE-LOOPBACK',note:'development test only (mission §25)'}),
   Object.freeze({name:'bridge',evidence_class:'REAL-UPSTREAM',real_interop:false,platform:'linux-only',note:'real interop path; executes only on Linux/CI through runtime/bridge.py'}),
  ]),
  honesty:Object.freeze({normative_admission:false,contract_approval:'PENDING',acceptance:'NOT RUN',conformance:'NOT RUN'}),
 });
}

// The Demo C OAIF leg, read off the generated authority carrier. Every byte it
// reports is pinned three times over — by commit and tree in
// docs/oaif-6.0.0-release-pin.json, and per payload by OAIF_CARRIER_PINS — and
// the carrier itself is re-derived by tools/oaif5-authority.mjs, which
// tools/de-generated-surface-drift.mjs runs as a leg. Nothing here touches the
// filesystem, the environment or a sibling checkout at run time. The release is
// vendored, not admitted: consumer cutover and qualification statuses are the
// carrier's own, never a Demo C verdict.
export function consumeVendoredOaif(){
 const names=payloadNames();
 const {manifest,vectors}=corpus();
 const counts=manifest.counts??{};
 return Object.freeze({
  schema:OAIF_LEG_SCHEMA,
  status:'CONSUMED',
  source:Object.freeze({available:true,kind:'VENDORED-CARRIER',carrier:'studio/oaif5-authority.mjs',
   root:'examples/oaif-6.0.0',revision:OAIF_AUTHORITY.commit,tree:OAIF_AUTHORITY.tree,
   release:OAIF_AUTHORITY.release,payloads:names.length,pinned:Object.keys(OAIF_CARRIER_PINS).length}),
  totals:Object.freeze({artifacts:names.length,vectors:vectors.length,
   accept:counts.accept??0,refuse:counts.refuse??0}),
  scope:Object.freeze({corpus:manifest.corpus,profile:manifest.profile,
   profile_version:manifest.profile_version,upstream_status:manifest.status,
   origin_repository:OAIF_AUTHORITY.origin_repository}),
  normative_admission:false,
  consumer_cutover:CARRIER_CONSUMER_CUTOVER,
  qualification:CARRIER_QUALIFICATION,
  acceptance:'NOT RUN',
 });
}

export async function runDemoCLive({ledger=createMemoryLedger(),zarcRoot=null,bridgeEnv=process.env,interop=true,transport:transportName='loopback',runtimeOutput=null}={}){
 if(!['loopback','bridge'].includes(transportName))throw new TypeError('unknown Demo C transport: '+String(transportName));
 const probe=probeBridgeTransport({env:bridgeEnv});
 if(transportName==='bridge'&&probe.status!=='AVAILABLE')throw new TypeError('bridge transport unavailable: '+probe.reason);
 const transport=transportName==='bridge'
  ?createBridgeTransport({source:bridgeEnv.ZARC_SOURCE,commit:bridgeEnv.ZARC_COMMIT,output:runtimeOutput})
  :createLoopbackTransport();
 const campaign=await runDemoCCampaign({transport,ledger});
 const chain=verifyLedgerChain(ledger.entries());
 if(!chain.valid)throw new TypeError('session ledger chain verification failed at entry '+String(chain.broken_at));

 const legs=campaign.stages.flatMap(stage=>stage.mission.map(mission=>Object.freeze({
  leg:mission,title:stage.title,status:stage.status,
  evidence_class:stage.evidence_class??'STUDIO_MODEL',
  real_interop:stage.real_interop===true,
  detail:stage.detail,evidence:stage.evidence,
 })));
 if(legs.length!==13)throw new TypeError('Demo C live run must trace all thirteen §53 legs');

 const bridge=Object.freeze({...probe,execution:campaign.real_interop?'EXECUTED':'NOT-RUN',real_interop:campaign.real_interop});
 const peerInterop=interop===false
  ?Object.freeze({schema:'zarc-studio.demo-runtime-interop/1',status:'NOT-RUN',
   reason:'ZARC peer probe not requested for this run; the probe is recorded as NOT RUN, never silently skipped',
   honesty:{acceptance:'NOT RUN'}})
  :runZarcPeerInterop({zarcRoot,studioRoot:REPO_ROOT});
 const exportRecord=buildCommSurfaceExport(campaign);
 const oaif=Object.freeze({export:exportRecord,consumption:consumeVendoredOaif()});

 return Object.freeze({
  schema:DEMO_C_LIVE_SCHEMA,
  demo:'Reference demonstration C — SDV development lifecycle (mission §53)',
  evidence_class:campaign.evidence_class,
  real_interop:campaign.real_interop===true,
  acceptance:'NOT RUN',
  native_upstream_execution:campaign.native_upstream_execution,
  runtime:campaign.runtime,
  bundle_sha256:campaign.bundle_sha256,
  legs,
  // Ledger evidence is taken from the verified chain at the END of the run,
  // not from the campaign's mid-run session snapshot (which predates the
  // final session event), so digest, entry count and chain always agree.
  ledger:Object.freeze({digest:ledger.digest(),entries:ledger.entries().length,chain:Object.freeze({valid:chain.valid,entries:chain.entries,broken_at:chain.broken_at})}),
  bridge,
  zarc_peer_interop:peerInterop,
  oaif_comm_surface:oaif,
  overall:legs.every(entry=>entry.status==='PASS')?'PASS':'FAIL',
  interpretation:'Only a completed bridge service-start can record native interop. The generated bundle, typed communication, debug drills and counters remain in-process model evidence; the bundle is not compiled or deployed to the native provider. No acceptance or physical claims.',
 });
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=process.argv.slice(2);
 const flag=name=>{
  const inline=args.find(arg=>arg.startsWith('--'+name+'='));
  if(inline)return inline.slice(name.length+3);
  const index=args.indexOf('--'+name);
  return index>=0&&index+1<args.length?args[index+1]:undefined;
 };
 const out=flag('out');
 if(!out){
  console.error('usage: node tools/demo-c-live.mjs --out <path.json> [--zarc-root <path>] [--oaif-out <path>] [--transport loopback|bridge] [--runtime-out <directory>]\nbridge transport requires Linux + ZARC_SOURCE + ZARC_COMMIT; native command: '+NATIVE_BUILD_COMMAND);
  process.exitCode=2;
 }else{
  try{
   const report=await runDemoCLive({zarcRoot:flag('zarc-root')??null,transport:flag('transport')??'loopback',runtimeOutput:flag('runtime-out')??null});
   writeFileSync(out,JSON.stringify(report,null,2)+'\n','utf8');
   const oaifOut=flag('oaif-out');
   if(oaifOut)writeFileSync(oaifOut,JSON.stringify(report.oaif_comm_surface.export,null,2)+'\n','utf8');
   console.log(JSON.stringify({schema:report.schema,legs:report.legs.length,overall:report.overall,
    evidence_class:report.evidence_class,real_interop:report.real_interop,
    ledger_digest:report.ledger.digest,chain_valid:report.ledger.chain.valid,
    bridge:report.bridge.status,zarc_mailbox:report.zarc_peer_interop.peers?.shared_memory_mailbox?.status??'NOT-RUN',
    oaif:report.oaif_comm_surface.consumption.status,acceptance:report.acceptance,out},null,2));
   process.exitCode=report.overall==='PASS'?0:1;
  }catch(error){
   console.error('demo C live run failed: '+(error instanceof Error?error.message:String(error)));
   process.exitCode=1;
  }
 }
}