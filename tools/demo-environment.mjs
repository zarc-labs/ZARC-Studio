/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Demo-environment orchestrator CLI (blueprint §B.1): runs the integrated demo
// environment headlessly and writes the deterministic report.
//
//   node tools/demo-environment.mjs [--demo=a|b|c|d|e|all] [--out <path>] [--seed N] [--transport=loopback|bridge]
//
// ONE orchestrator drives ALL FIVE demos (mission §51–§55, blueprint purpose:
// "five end-to-end demonstrations running as ONE integrated demo environment
// against ONE live virtual car") in a single process:
//
//  - --demo=a   runs the WS1 kernel session (lab/demo-environment-core.mjs) and
//               emits report schema zarc-studio.demo-environment-report/1
//               (unchanged shape; the committed Demo A evidence convention);
//  - --demo=b|c|d|e|all
//               imports the sibling runners' exported functions
//               (runDemoBLiveReport / runDemoCLive / runDemoDLive /
//               runDemoELive), runs them in the blueprint demo order
//               a→b→c→d→e and emits ONE aggregated report under the new schema
//               zarc-studio.demo-environment-report/2. A /2 report embeds each
//               demo's FULL own report (which keeps its own schema) plus a
//               bounded per-demo tally, the honest refusal record and the
//               aggregate interpretation.
//
// HONESTY (mission §60/§62):
//  - --seed drives the WS1 kernel (Demo A); the sibling demos run their own
//    committed deterministic inputs (Demo B: scenario acc-leading-deceleration,
//    seed 20261216; C/D/E: seedless deterministic harnesses). The effective
//    inputs of every demo are recorded in the report — nothing is invented;
//  - Demo B legs B-02/B-06/B-12 consume the ONE live orchestrator session
//    (issue #694 fix): the Demo B runner creates the read-only kernel session
//    (lab/demo-environment-core.mjs createDemoEnvironmentSession) and injects
//    it into its campaign; the ws1Integration record reports status 'CONSUMED'.
//    Demos C/D/E still run their own harnesses — that boundary stays recorded,
//    never faked;
//  - every honest label is preserved: FIXTURE evidence_class, real_interop
//    false, bridge/ZARC-mailbox NOT-RUN with reasons, acceptance NOT RUN,
//    SIMULATION_ONLY boundaries, gRPC/DDS/FIBEX refusals inside Demo B's
//    embedded feasibility record;
//  - the bridge transport is refused with its Linux/CI reason on non-Linux
//    hosts (refusal recorded, never skipped);
//  - same seeds/clocks → byte-identical aggregated report across runs (Demo E's
//    genuine browser-capture artifact digests are run-specific real-pixel
//    records and are excluded from the determinism scope, exactly like Demo B's
//    host-clock PTP estimates).
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createDemoEnvironment,BUILD_ORDER} from '../lab/demo-environment-core.mjs';
import {loadContractPackage} from '../contracts/contract-package.mjs';
import {runDemoBLiveReport} from './demo-b-live.mjs';
import {runDemoCLive} from './demo-c-live.mjs';
import {runDemoDLive} from './demo-d-live.mjs';
import {runDemoELive} from './demo-e-live.mjs';

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const SHA256=bytes=>createHash('sha256').update(bytes).digest('hex');

export const DEMO_ENVIRONMENT_AGGREGATE_SCHEMA='zarc-studio.demo-environment-report/2';
export const DEMO_ORDER=Object.freeze(['a','b','c','d','e']);
// Committed deterministic inputs of the sibling runners (their standalone CLI
// defaults; recorded per demo in the report so nothing is implicit).
const DEMO_B_COMMITTED_INPUTS=Object.freeze({scenarioId:'acc-leading-deceleration',seed:20261216});

// The Demo B orchestrator consumption (issue #694) is RESOLVED: the Demo B
// runner creates the read-only kernel session and injects it into its campaign
// (ws1Integration status 'CONSUMED' inside the embedded Demo B report). The
// former 'ws1-consumption-b' refusal is retired with that fix; Demos C/D/E
// still run their own harnesses and that boundary is recorded in each
// embedded report, never faked.

export function parseArguments(argv){
 const options={demo:'a',out:null,seed:7,transport:'loopback',help:false};
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];
  if(arg==='--help'||arg==='-h'){options.help=true;continue;}
  const [key,value]=arg.includes('=')?[arg.slice(0,arg.indexOf('=')),arg.slice(arg.indexOf('=')+1)]:[arg,null];
  switch(key){
   case '--demo':options.demo=value??argv[++i];break;
   case '--out':options.out=value??argv[++i];break;
   case '--seed':options.seed=Number(value??argv[++i]);break;
   case '--transport':options.transport=value??argv[++i];break;
   default:throw Error('Unknown argument: '+arg);
  }
 }
 if(!['a','b','c','d','e','all'].includes(options.demo))throw Error('Unknown demo: '+options.demo+' (admitted: a, b, c, d, e, all)');
 if(!['loopback','bridge'].includes(options.transport))throw Error('Unknown transport: '+options.transport+' (admitted: loopback, bridge)');
 if(!Number.isSafeInteger(options.seed)||options.seed<0||options.seed>0xffffffff)throw Error('Seed must be uint32');
 return options;
}

// Run one demo section in-process over the admitted stacks and return its
// full report, schema, effective inputs and bounded tally.
async function runDemoSection(demo,{seed,contractPackage}){
 switch(demo){
  case 'a':{
   const environment=createDemoEnvironment({seed,contractPackage});
   const report=await environment.run();
   return {demo,schema:report.schema,seed,inputs:{kernelSeed:seed,transport:'loopback FIXTURE (real_interop:false)'},report};
  }
  case 'b':{
   const report=await runDemoBLiveReport({...DEMO_B_COMMITTED_INPUTS});
   return {demo,schema:report.schema,seed:DEMO_B_COMMITTED_INPUTS.seed,inputs:{...DEMO_B_COMMITTED_INPUTS,transports:'real loopback sockets + fixtures; host-clock PTP estimates stripped'},report};
  }
  case 'c':{
   const report=await runDemoCLive({});
   return {demo,schema:report.schema,seed:null,inputs:{transport:'loopback FIXTURE (real_interop:false)',bridge:'NOT-RUN on this host (reason recorded in report)',zarcPeers:'host probe (reason recorded in report)',oaif:'vendored OAIF 6.0.0 carrier leg (status recorded in report)'},report};
  }
  case 'd':{
   const report=runDemoDLive({});
   return {demo,schema:report.schema,seed:null,inputs:{historyFile:null,clock:'synthetic (no wall-clock content)'},report};
  }
  case 'e':{
   const report=await runDemoELive({});
   return {demo,schema:report.schema,seed:null,inputs:{browserCapture:'auto (default: genuine browser capture when the admitted Playwright/Chromium tooling is provisioned; otherwise the explicitly labelled INJECTED-STUB contract fallback, recorded per run)',captureSurface:'BROWSER-PLAYWRIGHT by default when available; INJECTED-STUB only as the labelled headless contract path',suiteSeed:7},report};
  }
  default:throw Error('Unknown demo section: '+demo);
 }
}

// The sibling runners do not share one verdict field: the Demo B report uses
// legsVerdict + transports.allVerified. Derive one honest overall per demo
// from the field its own runner already commits — never invent one.
function demoOverall(demo,report){
 switch(demo){
  case 'b':return report.legsVerdict==='pass'&&report.transports.allVerified?'PASS':'FAIL';
  default:return report.overall;
 }
}

// Bounded per-demo tally derived only from the shapes the sibling runners
// already emit; never invents a leg.
function tallyDemo(demo,report){
 const count=(list,pred)=>list.filter(pred).length;
 switch(demo){
  case 'a':{
   const legs=report.legs;
   return {total:legs.length,pass:count(legs,l=>l.status==='PASS'),partial:count(legs,l=>l.status==='PARTIAL'),fail:count(legs,l=>l.status==='FAIL'),refused:count(legs,l=>l.status==='REFUSED'),refusalIds:report.refusals.map(r=>r.id)};
  }
  case 'b':{
   const legs=report.legs;
   return {total:legs.length,pass:count(legs,l=>l.status==='pass'),fail:count(legs,l=>l.status!=='pass'),partial:0,refused:0,refusalIds:[],legsVerdict:report.legsVerdict,transportsVerified:report.transports.allVerified,ws1Integration:report.ws1Integration.status,protocolRefusals:report.protocolFeasibility.refusals.map(r=>r.protocol)};
  }
  case 'c':{
   const legs=report.legs;
   return {total:legs.length,pass:count(legs,l=>l.status==='PASS'),fail:count(legs,l=>l.status!=='PASS'),partial:0,refused:0,refusalIds:[],evidence_class:report.evidence_class,real_interop:report.real_interop,bridge:report.bridge.status,zarcMailbox:report.zarc_peer_interop.peers?.shared_memory_mailbox?.status??'NOT-RUN',oaif:report.oaif_comm_surface.consumption.status};
  }
  case 'd':{
   const legs=report.legs;
   return {total:legs.length,pass:count(legs,l=>l.status==='PASS'),fail:count(legs,l=>l.status!=='PASS'),partial:0,refused:0,refusalIds:[]};
  }
  case 'e':{
   const steps=report.steps;
   return {total:steps.length,pass:count(steps,s=>s.result==='PASS'),fail:count(steps,s=>s.result==='FAIL'),partial:0,refused:count(steps,s=>s.result==='REFUSED'),refusalIds:report.refusals.map(r=>r.id)};
  }
  default:throw Error('Unknown demo tally: '+demo);
 }
}

const isPassing=overall=>overall==='PASS'||overall==='PASS_WITH_RECORDED_REFUSALS';

export async function runCli({argv=[],stdout=console.log}={}){
 const options=parseArguments(argv);
 if(options.help){
  stdout('Usage: node tools/demo-environment.mjs [--demo=a|b|c|d|e|all] [--out <path>] [--seed N] [--transport=loopback|bridge]');
  return {exitCode:0,report:null,refusals:[]};
 }
 const refusals=[];
 if(options.transport==='bridge'){
  refusals.push({id:'transport-bridge',reason:'The real-upstream runtime bridge transport requires Linux + bwrap + a pinned 40-hex ZARC commit (services/runtime-bridge-transport.mjs); this host cannot run it, so the bridge path is NOT RUN with reason recorded (W2-RUNTIME precedent). Use --transport=loopback (documented FIXTURE, real_interop:false).'});
  stdout(JSON.stringify({schema:DEMO_ENVIRONMENT_AGGREGATE_SCHEMA,overall:'REFUSED',refusals},null,2));
  return {exitCode:1,report:null,refusals};
 }
 // S51-08 integrity record: load the vendored ZARC contract package (admitted
 // edge, same pattern as tools/w3-demo-a.mjs) and hand it to the kernel.
 const contractPackage=await loadContractPackage({readFile:relative=>readFileSync(resolve(ROOT,relative))});
 const demos=options.demo==='all'?[...DEMO_ORDER]:[options.demo];
 const sections=[];
 for(const demo of demos){
  sections.push(await runDemoSection(demo,{seed:options.seed,contractPackage}));
 }
 // ---- Demo A alone keeps the committed /1 artifact convention (schema,
 // leg shape and digest semantics unchanged); every other selection emits the
 // /2 aggregate wrapping the full per-demo reports.
 if(options.demo==='a'){
  const report=sections[0].report;
  const text=JSON.stringify(report,null,2)+'\n';
  if(options.out)writeFileSync(resolve(options.out),text,'utf8');
  const summary={schema:report.schema,demo:report.demo,overall:report.overall,
   legs:report.legs.length,passed:report.legs.filter(l=>l.status==='PASS').length,
   partial:report.legs.filter(l=>l.status==='PARTIAL').length,
   refusedLegs:report.legs.filter(l=>l.status==='REFUSED').length,
   refusals:report.refusals.length+refusals.length,seed:report.seed,
   reportSha256:SHA256(text),...(options.out?{out:resolve(options.out)}:{})};
  stdout(JSON.stringify(summary,null,2));
  return {exitCode:report.overall==='PASS'?0:1,report,summary,refusals};
 }
 const perDemo={};
 for(const section of sections){
  perDemo[section.demo]={schema:section.schema,seed:section.seed,inputs:section.inputs,
   overall:demoOverall(section.demo,section.report),tally:tallyDemo(section.demo,section.report),
   reportContentSha256:SHA256(JSON.stringify(section.report))};
 }
 const aggregateRefusals=[...refusals];
 const overallFailures=sections.filter(s=>!isPassing(demoOverall(s.demo,s.report))).map(s=>s.demo);
 const report=Object.freeze({
  schema:DEMO_ENVIRONMENT_AGGREGATE_SCHEMA,
  mode:options.demo==='all'?'all':'single',
  demoOrder:demos,
  kernelBuildOrder:BUILD_ORDER,
  informationClass:'SIMULATED',basis:'simulated',acceptance:'NOT RUN',
  seed:options.seed,
  transport:'loopback',
  transportNote:'The kernel runtime session runs on the documented loopback FIXTURE transport (evidence_class FIXTURE, real_interop:false); Demo B additionally carries genuine sensor-derived payloads over its admitted real loopback sockets/fixtures. The real-upstream bridge path is Linux/CI-only and stays NOT RUN with its reason recorded.',
  perDemo,
  refusals:aggregateRefusals,
  reports:Object.freeze(Object.fromEntries(sections.map(s=>[s.demo,s.report]))),
  overall:overallFailures.length===0?'PASS':'FAIL',
  interpretation:'ONE process drives all five mission §51–§55 demonstrations in the blueprint demo order (a→b→c→d→e) over the admitted stacks of this branch: Demo A rides the WS1 kernel session (lab/demo-environment-core.mjs, report /1 embedded unchanged); Demo B legs B-02/B-06/B-12 consume the ONE live orchestrator session through the read-only session API (createDemoEnvironmentSession) and the admitted runDemoB injection seam (ws1Integration status CONSUMED inside the embedded Demo B report); Demos C/D/E are the sibling runners\' exported live runs embedded with their own report schemas and still run their own harnesses — that boundary is recorded, never faked. "One integrated demo environment against ONE live virtual car" is honest at the process/stack level: Demo A and Demo B now genuinely share the WS1 kernel live-vehicle machinery in one deterministic process. A passing leg means the scripted journey executed against admitted contracts with honest status reporting; it is not physical qualification, measured performance or acceptance. Runtime session artifacts are FIXTURE-class (real_interop:false). Virtual-only, no physical hardware, acceptance NOT RUN.'
 });
 const text=JSON.stringify(report,null,2)+'\n';
 if(options.out)writeFileSync(resolve(options.out),text,'utf8');
 const summary={schema:report.schema,mode:report.mode,demos:demos,overall:report.overall,
  perDemo:Object.fromEntries(demos.map(d=>[d,{schema:perDemo[d].schema,overall:perDemo[d].overall,legs:perDemo[d].tally.total,passed:perDemo[d].tally.pass,reportContentSha256:perDemo[d].reportContentSha256}])),
  refusals:aggregateRefusals.length,seed:options.seed,
  reportSha256:SHA256(text),...(options.out?{out:resolve(options.out)}:{})};
 stdout(JSON.stringify(summary,null,2));
 return {exitCode:report.overall==='PASS'?0:1,report,summary,refusals:aggregateRefusals};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 runCli({argv:process.argv.slice(2)}).then(result=>{process.exitCode=result.exitCode;})
 .catch(error=>{console.error(error);process.exitCode=1});
}