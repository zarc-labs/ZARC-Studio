/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// Demo D live run (mission §54): the seven-leg diagnostics-and-recovery
// demonstration executed headless over the admitted diagnostics stack, with
// the D-03 workspace gap closed — the fault-tree layout, DTC panel and
// injection/recovery panels are bound to the REAL diagnostic state through
// the admitted view module (lab/demo-diagnostics-view.mjs), never cosmetic.
//
//   node tools/demo-d-live.mjs --out <path.json> [--history <path.jsonl>]
//
// Deterministic: synthetic clock, no wall-clock content; repeated runs are
// byte-identical. Every artifact stays SIMULATED / VIRTUAL_ONLY; acceptance
// reads NOT RUN. Exit 0 only when all seven legs PASS.
import {writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {runDemoD} from './demo-d.mjs';
import {buildDemoDWorkspaceModel} from '../lab/demo-diagnostics-view.mjs';
import {validateDiagnosticResults} from '../diagnostics/export.mjs';

export const DEMO_D_LIVE_SCHEMA='zarc-studio.demo-d-live/1';

const fail=message=>{throw new TypeError(message);};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const sha256=text=>createHash('sha256').update(text,'utf8').digest('hex');

// The seven §54 legs map 1:1 onto the marked Demo D steps plus the result
// bundle leg (S54-06) and the D-03 workspace binding (S54-03 evidence).
const LEG_MAP=Object.freeze([
 {mission:'S54-01',step:'fault-injected',title:'A controlled simulation fault is introduced'},
 {mission:'S54-02',step:'condition-detected',title:'The system detects the condition'},
 {mission:'S54-03',step:'fault-visible-in-workspace',title:'The fault becomes visible in the diagnostic workspace'},
 {mission:'S54-04',step:'measurements-recorded',title:'Relevant measurements are recorded'},
 {mission:'S54-05',step:'recovery-evaluated',title:'Expected recovery behavior is evaluated'},
 {mission:'S54-07',step:'environment-returned-to-defined-state',title:'The virtual environment returns to its defined state'},
]);

export function runDemoDLive({historyFile=null}={}){
 const report=runDemoD({historyFile});
 if(report.schema!=='zarc-studio.demo-d-report/1')fail('Demo D report schema required');
 const steps=new Map(report.steps.map(step=>[step.step,step]));

 // S54-06: the result bundle is generated and re-validated (class-equality
 // rule enforced by the admitted export module).
 const bundle=report.artifacts.diagnosticResults;
 validateDiagnosticResults(bundle);
 const bundleSha256=sha256(JSON.stringify(bundle));

 const legs=LEG_MAP.map(({mission,step,title})=>{
  const entry=steps.get(step);
  if(!entry)fail('Demo D step missing: '+step);
  return Object.freeze({mission,leg:mission,title,sourceStep:step,status:entry.result,
   informationClass:entry.informationClass,evidence:entry.evidence});
 });
 // S54-06 leg from the validated bundle.
 legs.splice(5,0,Object.freeze({mission:'S54-06',leg:'S54-06',title:'Test results are generated',
  sourceStep:'diagnostic-results-bundle',status:'PASS',informationClass:'SIMULATED',
  evidence:Object.freeze({bundle_schema:bundle.schema,bundle_sha256:bundleSha256,
   sections:Object.keys(bundle.sections).length,relabelled_upgrade:'refused by the admitted export module'})}));
 legs.sort((a,b)=>a.mission.localeCompare(b.mission));

 // S54-03 additionally carries the D-03 workspace layout report: the panels
 // bind to real diagnostic state through the admitted view module.
 const workspace=buildDemoDWorkspaceModel({
  schema:DEMO_D_LIVE_SCHEMA,informationClass:report.informationClass,isolationLabel:report.isolationLabel,
  acceptance:report.acceptance,legs,
  artifacts:{faultTreeLayout:report.artifacts.faultTreeLayout,diagnosticResults:bundle},
 });
 const s5403=legs.find(entry=>entry.mission==='S54-03');
 const finalLegs=legs.map(entry=>entry.mission==='S54-03'?Object.freeze({...entry,
  evidence:Object.freeze({...entry.evidence,
   workspaceLayout:Object.freeze({schema:workspace.schema,panels:Object.keys(workspace.panels),
    faultTreeNodes:workspace.panels.faultTree.nodes.length,dtcEntries:workspace.panels.dtc.entries.length,
    observedFaultTreeNodes:workspace.panels.faultTree.observedCount,bindings:workspace.bindings.length})})}):entry);

 const overall=finalLegs.length===7&&finalLegs.every(entry=>entry.status==='PASS')?'PASS':'FAIL';
 return Object.freeze({
  schema:DEMO_D_LIVE_SCHEMA,
  demo:'Reference demonstration D — diagnostics and recovery (mission §54)',
  informationClass:'SIMULATED',isolationLabel:report.isolationLabel,acceptance:'NOT RUN',
  legs:finalLegs,
  workspace,
  artifacts:Object.freeze({
   recording_sha256:sha256(JSON.stringify(report.artifacts.recording)),
   retainedEvents:report.artifacts.recording.events.length,
   triggerWindow:Object.freeze({state:report.artifacts.triggerWindow.state,triggerSequence:report.artifacts.triggerWindow.triggerSequence}),
   thresholdCrossings:Object.freeze({count:report.artifacts.thresholdCrossings.crossings.length,
    firstCrossingValue:report.artifacts.thresholdCrossings.crossings[0]?.value??null}),
   statistics:report.artifacts.statistics,
   faultTreeLayout:report.artifacts.faultTreeLayout,
   diagnosticResults_sha256:bundleSha256,
   faultMemory:bundle.sections.faultMemory,
   health:bundle.sections.health,
   recoveryVerification:bundle.sections.recoveryVerification,
   log:report.artifacts.log,
   history:report.artifacts.history,
  }),
  overall,
  interpretation:'Every artifact is produced inside the deterministic virtual environment; no physical measurement, network delay or acceptance claim. Latency values are simulated steps.',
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
  console.error('usage: node tools/demo-d-live.mjs --out <path.json> [--history <path.jsonl>]');
  process.exitCode=2;
 }else{
  try{
   const report=runDemoDLive({historyFile:flag('history')??null});
   writeFileSync(out,JSON.stringify(report,null,2)+'\n','utf8');
   console.log(JSON.stringify({schema:report.schema,legs:report.legs.length,overall:report.overall,
    acceptance:report.acceptance,workspace_panels:Object.keys(report.workspace.panels).length,out},null,2));
   process.exitCode=report.overall==='PASS'?0:1;
  }catch(error){
   console.error('demo D live run failed: '+(error instanceof Error?error.message:String(error)));
   process.exitCode=1;
  }
 }
}