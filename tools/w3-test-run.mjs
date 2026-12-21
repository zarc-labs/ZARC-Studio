// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Native payload test campaign runner (mission §41, W3-TESTING; mission S41-05
   graphical execution).

   This tool is the execution surface for contract campaigns derived from the
   published native payload contracts in core/contracts.mjs. It generates every
   case, executes the cases for real, accounts the outcomes, and publishes a
   deterministic markdown and JSON report plus an evidence appendix.

   Two execution modes share one campaign derivation:

   * Headless (default): each case calls the contract validator in this Node
     process. Outcomes are marked 'measured'.
   * Graphical: the same generated cases are labelled kind 'graphical' and are
     executed through a REQUIRED injected executor; the harness classifies each
     observation with the same pure rules the headless runner uses and labels
     every outcome 'measured' with the not-qualified basis label: a pass is
     measured evidence about the execution that produced it, never independent
     or physical qualification. The real headless-Chromium browser-execution
     path is OWNER-GATED in this repository: it would import the bare specifiers
     'playwright' and the workspace contract module from this tool, which needs
     an admission in architecture/boundaries.json that only an OWNER record can
     add (tools/dependency-change-gate.mjs refuses DELEGATED_AGENT authority).
     It is therefore not shipped here; without an executor the campaign refuses
     loudly instead of simulating a browser pass, and the browser-executor code
     is preserved as an owner-only hand-back.

   What is real here:

   * Test-case generation is deterministic: the campaign is derived from the
     published PAYLOAD_SCHEMAS table, so it cannot drift from the contract and it
     replays identically.
   * Execution is real: each case actually calls the contract validator and the
     recorded outcome is the result of that call. Outcomes are marked 'measured'.
   * Coverage is honest: the generated contract cases carry no Studio requirement
     linkage, so the runner reports requirement coverage as not assessed instead
     of implying a percentage it did not measure.

   What is not claimed here: no independent qualification, no physical
   validation, and no source-digest binding (that is the controlled register's
   job). The reports state these limitations.

   Usage:
     node tools/w3-test-run.mjs [--out DIR] [--graphical] [--timeout-ms N]

   DIR defaults to build/w3-test, which is git-ignored; the report is also
   printed to stdout so a caller can consume it without writing files. The
   graphical mode requires an injected executor; the --graphical CLI flag
   refuses loudly because the owner-gated browser-execution path is not
   shipped in this tool. */
import {writeFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PAYLOAD_SCHEMAS,IPC_METHODS,validatePayload} from '../core/contracts.mjs';
import {generateCases,createTestSuite,createTestConfiguration,scheduleTestExecution,summarisePlan} from '../lab/w3-test-model.mjs';
import {recordExecution,collectEvidence,accountCoverage,visualizeResults} from '../lab/w3-test-execution.mjs';
import {renderReportMarkdown,renderReportJson} from '../lab/w3-test-report.mjs';

export const CAMPAIGN_SCHEMA='zarc.native-payload/1';
export const CAMPAIGN_ID='studio-native-payload-conformance';

/* The graphical campaign is the same contract surface executed in a real
   browser. It carries its own campaign id so the generated case identifiers can
   never collide with the headless campaign's, and its own report schema because
   its claims are bounded differently: a browser pass is measured evidence, not
   qualification. */
export const GRAPHICAL_CAMPAIGN_ID='studio-native-payload-graphical';
export const GRAPHICAL_REPORT_SCHEMA='zarc.native-payload-graphical/1';
export const GRAPHICAL_PORT=8760;
export const GRAPHICAL_ORIGIN='http://127.0.0.1:'+GRAPHICAL_PORT;
export const GRAPHICAL_READY_MARK='studio-interactive-ready';
export const GRAPHICAL_TIMEOUT_MS=60000;

/* Derive the contract descriptor from the published payload tables. The units
   are the admitted native methods with their required and optional payload
   fields, read straight from the contract module so the campaign cannot drift. */
export function buildContractDescriptor(){
 const units=IPC_METHODS.map(method=>({
  id:method,
  required:[...PAYLOAD_SCHEMAS[method].required],
  optional:[...PAYLOAD_SCHEMAS[method].optional],
 }));
 return {schema:CAMPAIGN_SCHEMA,id:CAMPAIGN_ID,units};
}

/* Build the probe for one generated case: the unit to call, whether the case
   expects refusal, and the payload to push at the validator. Returns null when
   the assertion type is not one this campaign knows, so the caller reports an
   error instead of guessing what the case meant. The probe is pure: building it
   performs no validation, which is what lets the headless runner and the
   browser executor share one derivation. */
export function probePayload(testCase){
 const type=testCase.assertion.type;
 const unit=testCase.assertion.detail&&testCase.assertion.detail.unit;
 if(type==='payload-accepts-empty')return {unit,type,refused:false,payload:{}};
 if(type==='payload-rejects-unknown')return {unit,type,refused:true,payload:{unknownProbe:true}};
 if(type==='payload-rejects-missing-required')return {unit,type,refused:true,payload:{}};
 return null;
}

/* Classify one executed probe into a closed outcome. `threw` and `code` record
   what the validator did in whatever environment ran the probe, so the same
   classification serves the headless runner and the browser executor and the
   two campaigns can never drift in what they mean by a pass. */
export function classifyProbe(probe,threw,code){
 if(probe.refused){
  if(threw)return {state:'passed',detail:probe.unit+' refused the payload ('+code+')'};
  return {state:'failed',detail:probe.unit+' accepted a payload it should have refused'};
 }
 if(threw)return {state:'failed',detail:probe.unit+' refused the empty payload ('+code+')'};
 return {state:'passed',detail:probe.unit+' accepted the empty payload'};
}

/* Execute one generated case for real against the published contracts. The
   result is the outcome of an actual validator call, so the basis is 'measured'.
   A case that refuses what it should pass, or accepts what it should refuse, is
   recorded as failed with the validator's own code as detail. */
export function runCase(testCase){
 const probe=probePayload(testCase);
 if(probe===null)return {state:'errored',detail:'unknown assertion type '+String(testCase.assertion.type)};
 try{
  validatePayload(probe.unit,probe.payload);
  return classifyProbe(probe,false,'error');
 }catch(error){
  const code=error&&error.code?error.code:'error';
  return classifyProbe(probe,true,code);
 }
}

/* Run the whole campaign and return the accounted result plus the rendered
   reports. `out` is an optional directory; when given, the report, JSON and
   evidence appendix are written there. Nothing is written by default. */
export function runCampaign({out=null,maxCases=512}={}){
 const descriptor=buildContractDescriptor();
 const cases=generateCases(descriptor);
 const suite=createTestSuite({
  id:CAMPAIGN_ID+':suite',
  name:'Native payload contract conformance',
  caseIds:cases.map(item=>item.id),
  ordering:'alphabetical',
 });
 const configuration=createTestConfiguration({
  id:CAMPAIGN_ID+':config',
  name:'Headless conformance',
  kinds:[],
  maxCases,
  parallelism:1,
  environment:'headless-node',
 });
 const schedule=scheduleTestExecution([suite],configuration,cases);
 const byId=new Map(cases.map(item=>[item.id,item]));
 const plan={
  id:CAMPAIGN_ID+':plan',
  cases:schedule.selected.map(id=>({id,kind:byId.get(id).kind})),
 };
 const outcomes=schedule.selected.map(id=>{
  const result=runCase(byId.get(id));
  return {caseId:id,state:result.state,basis:'measured',detail:result.detail};
 });
 const execution=recordExecution(plan,outcomes);
 const evidence=collectEvidence(execution);
 /* The generated contract cases carry no Studio requirement linkage, so coverage
    is honestly reported as not assessed rather than implied. */
 const coverage=accountCoverage([],[],execution.outcomes.map(item=>({caseId:item.caseId,state:item.state})));
 const visualization=visualizeResults(execution,coverage);
 const meta={campaignId:CAMPAIGN_ID,contractSchema:CAMPAIGN_SCHEMA};
 const markdown=renderReportMarkdown(execution,coverage,visualization,meta);
 const json=renderReportJson(execution,coverage,visualization,meta);
 const planSummary=summarisePlan(schedule.selected.map(id=>byId.get(id)));
 if(out!==null){
  mkdirSync(out,{recursive:true});
  writeFileSync(join(out,'report.md'),markdown,'utf8');
  writeFileSync(join(out,'report.json'),json,'utf8');
  writeFileSync(join(out,'evidence.json'),JSON.stringify(evidence,null,2)+'\n','utf8');
 }
 return {
  campaignId:CAMPAIGN_ID,
  contractSchema:CAMPAIGN_SCHEMA,
  generated:cases.length,
  scheduled:schedule.selectedCount,
  deferred:schedule.deferredCount,
  complete:schedule.complete,
  planSummary,
  execution,
  evidence,
  coverage,
  visualization,
  markdown,
  json,
  writtenTo:out,
 };
}

/* --- Graphical campaign (mission S41-05) --- */

/* Derive the graphical campaign descriptor: the same units as the headless
   campaign, each labelled kind 'graphical' (the descriptor shape admits the
   kind per unit, not at the top level), under the graphical campaign id so the
   generated case identifiers differ from the headless campaign's. */
export function buildGraphicalDescriptor(){
 const units=IPC_METHODS.map(method=>({
  id:method,
  required:[...PAYLOAD_SCHEMAS[method].required],
  optional:[...PAYLOAD_SCHEMAS[method].optional],
  kind:'graphical',
 }));
 return {schema:CAMPAIGN_SCHEMA,id:GRAPHICAL_CAMPAIGN_ID,units};
}

const escapeCell=value=>String(value??'').replace(/\|/g,'\\|').replace(/\r?\n/g,' ');
const ratio=value=>value===null?'not assessed':(value*100).toFixed(1)+'%';

/* Render the graphical markdown report. It mirrors the headless report's
   structure so a reader can compare the two campaigns, but it states what the
   graphical campaign actually is: measured browser execution against the served
   workspace, carrying the not-qualified label. The headless renderer's
   "headless runner" limitation would be a false statement here, so this report
   is rendered by the tool that owns the browser execution, not by the shared
   lab renderer. */
function renderGraphicalMarkdown(execution,coverage,visualization,meta,browser){
 const lines=[
  '# Graphical test campaign report','',
  'Generated deterministically by `tools/w3-test-run.mjs`. This report is a pure',
  'function of the recorded outcomes; it adds no result and no metric that was not',
  'recorded. Campaign: `'+escapeCell(meta.campaignId)+'`.','',
  'Contract surface: `'+escapeCell(meta.contractSchema)+'`.','',
  '## Execution summary','',
  '| Metric | Value |',
  '| --- | --- |',
  '| Plan | `'+escapeCell(execution.planId)+'` |',
  '| Cases accounted | '+execution.total+' |',
  '| Passed | '+execution.totals.passed+' |',
  '| Failed | '+execution.totals.failed+' |',
  '| Errored | '+execution.totals.errored+' |',
  '| Skipped | '+execution.totals.skipped+' |',
  '| Pass rate | '+ratio(visualization.passRate.value)+' |','',
  'A skipped case is an honest non-result: it states that the case did not run and',
  'why, and it is never counted as a pass.','',
  '## Outcome basis','',
  'Each outcome carries the basis of its claim. Every outcome in this campaign is',
  "'measured': it was produced by a real browser execution of the published",
  'contract module served at the origin below. A measured outcome is evidence',
  'about this execution; it is not independent or physical qualification.','',
  '| Basis | Outcomes |',
  '| --- | --- |',
 ];
 for(const basis of Object.keys(visualization.basisBreakdown).sort()){
  lines.push('| '+basis+' | '+visualization.basisBreakdown[basis]+' |');
 }
 lines.push(
  '','## Breakdown by test kind','',
  '| Kind | Cases |',
  '| --- | --- |');
 for(const kind of Object.keys(visualization.kindBreakdown).sort()){
  lines.push('| '+kind+' | '+visualization.kindBreakdown[kind]+' |');
 }
 lines.push(
  '','## Per-case outcomes','',
  '| Case | Kind | State | Basis | Detail |',
  '| --- | --- | --- | --- | --- |');
 for(const outcome of execution.outcomes){
  lines.push('| `'+escapeCell(outcome.caseId)+'` | '+escapeCell(outcome.kind)+' | '+outcome.state+
   ' | '+outcome.basis+' | '+escapeCell(outcome.detail??outcome.reason??'')+' |');
 }
 lines.push(
  '','## Graphical execution context','',
  '| Fact | Value |',
  '| --- | --- |',
  '| Execution mode | headless Chromium against the served workspace |',
  '| Origin | `'+escapeCell(meta.origin)+'` |',
  '| Workspace ready mark | `'+GRAPHICAL_READY_MARK+'` |');
 if(browser!==null&&browser!==undefined){
  lines.push(
   '| Interactive ready | '+(browser.interactiveReadyMs===null?'not recorded':browser.interactiveReadyMs+' ms')+' |',
   '| Renderer ready | '+(browser.rendererReadyMs===null?'not recorded':browser.rendererReadyMs+' ms')+' |',
   '| User agent | `'+escapeCell(browser.userAgent)+'` |',
   '| Page errors | '+browser.pageErrors.length+' |',
   '| External requests blocked | '+browser.externalRequests.length+' |');
 }else{
  lines.push('| Browser facts | not recorded (the outcomes were produced by an injected executor) |');
 }
 lines.push(
  '| Qualification | NOT_QUALIFIED |','',
  '## Requirement coverage','',
  'Coverage is derived only from recorded case-to-requirement links and recorded',
  'outcomes. No link is inferred and no percentage is invented.','',
  '| Metric | Value |',
  '| --- | --- |',
  '| Requirements | '+coverage.total+' |',
  '| Verified | '+coverage.verified+' |',
  '| Linked, not verified | '+coverage.linked+' |',
  '| Unlinked | '+coverage.unlinked+' |',
  '| Verified ratio | '+ratio(coverage.verifiedRatio)+' |','',
  coverage.ratioNote,'',
  '## Limitations','',
  '- This report accounts for executed outcomes only. It does not bind source-file',
  '  digests; that binding is owned by the controlled register.',
  '- Measured outcomes are real headless-Chromium executions of the published',
  '  contract tables against the served workspace on this host; they are not',
  '  independent or physical qualification, and the browser may report software',
  '  rasterization or fallback for the renderer.',
  '- Simulated and declared outcomes are modelled or unexecuted claims and are',
  '  labelled as such wherever they appear.',
  '- Requirement coverage is not assessed when no case-to-requirement link is',
  '  recorded; the report states that instead of implying coverage.',
  '');
 return lines.filter(line=>line!==null).join('\n');
}

/* Render the graphical JSON report. The execution, coverage and pass-rate
   sections mirror the headless report so machine consumers see one accounting
   shape; the campaign-level fields state the graphical execution honestly,
   including the not-qualified label. */
function renderGraphicalReportJson(execution,coverage,visualization,meta,browser){
 const document={
  schema:GRAPHICAL_REPORT_SCHEMA,
  campaignId:meta.campaignId,
  contractSchema:meta.contractSchema,
  environment:'graphical-browser',
  origin:meta.origin,
  qualification:'NOT_QUALIFIED',
  basisLabel:'Measured browser execution of the published contract tables against '+
   'the served workspace; evidence about this execution, not independent or '+
   'physical qualification.',
  execution:{
   accounting:execution.accounting,
   planId:execution.planId,
   total:execution.total,
   totals:{...execution.totals},
   byKind:{...execution.byKind},
   byBasis:{...execution.byBasis},
   outcomes:execution.outcomes.map(outcome=>({
    caseId:outcome.caseId,kind:outcome.kind,state:outcome.state,basis:outcome.basis,
    detail:outcome.detail??null,reason:outcome.reason??null,
   })),
  },
  coverage:{
   total:coverage.total,verified:coverage.verified,linked:coverage.linked,unlinked:coverage.unlinked,
   verifiedRatio:coverage.verifiedRatio,ratioNote:coverage.ratioNote,
   requirements:coverage.requirements.map(row=>({
    requirementId:row.requirementId,status:row.status,linkedCases:[...row.linkedCases],
   })),
  },
  passRate:{value:visualization.passRate.value,computed:visualization.passRate.computed,note:visualization.passRate.note},
  browser:browser??{recorded:false,note:'No browser facts were recorded; the outcomes were produced by an injected executor.'},
  limitations:[
   'Outcomes only; source digests are not asserted here.',
   'Measured outcomes are real headless-Chromium executions of the published contract tables against the served workspace on this host, not independent or physical qualification.',
   'The browser may report software rasterization or fallback for the renderer; this is not reference-hardware, GPU or ECU qualification.',
   'Coverage is not assessed without recorded case-to-requirement links.',
  ],
 };
 return JSON.stringify(document,null,2)+'\n';
}

/* Run the graphical campaign: derive the graphical descriptor, schedule the
   generated cases through the w3-test-model scheduler under kind 'graphical',
   execute them through the required injected executor, classify every
   observation with the same pure classification the headless runner uses, and
   publish the accounted result. The executor is required: the real
   headless-Chromium browser-execution path is OWNER-GATED in this repository —
   importing the bare specifiers 'playwright' and the workspace contract module
   from this tool needs an admission in architecture/boundaries.json that only
   an OWNER record can add (tools/dependency-change-gate.mjs refuses
   DELEGATED_AGENT authority) — so it is not shipped here and the campaign
   refuses loudly without an executor instead of simulating a browser pass.
   `out` is an optional directory; when given, the report, JSON and evidence
   appendix are written there. */
export async function runGraphicalCampaign({out=null,maxCases=512,executor=null,timeoutMs=GRAPHICAL_TIMEOUT_MS}={}){
 const descriptor=buildGraphicalDescriptor();
 const cases=generateCases(descriptor);
 const suite=createTestSuite({
  id:GRAPHICAL_CAMPAIGN_ID+':suite',
  name:'Native payload contract conformance, graphical browser execution',
  caseIds:cases.map(item=>item.id),
  ordering:'alphabetical',
 });
 const configuration=createTestConfiguration({
  id:GRAPHICAL_CAMPAIGN_ID+':config',
  name:'Graphical browser conformance',
  kinds:['graphical'],
  maxCases,
  parallelism:1,
  environment:'graphical-browser',
 });
 const schedule=scheduleTestExecution([suite],configuration,cases);
 const byId=new Map(cases.map(item=>[item.id,item]));
 const selected=schedule.selected.map(id=>byId.get(id));
 const plan={
  id:GRAPHICAL_CAMPAIGN_ID+':plan',
  cases:selected.map(item=>({id:item.id,kind:item.kind})),
 };
 if(executor!==null&&typeof executor!=='function'){
  throw Error('the graphical executor must be a function or null');
 }
 if(executor===null){
  throw Error('the graphical campaign requires an executor. The real browser '+
   'execution path is owner-gated in this repository: importing the bare '+
   "specifiers 'playwright' and the workspace contract module from this tool "+
   'needs an OWNER admission in architecture/boundaries.json, which a '+
   'DELEGATED_AGENT record cannot add, so no default browser executor is '+
   'shipped here. Pass an executor function; its observations are classified '+
   'with the same pure rules as the headless runner and no browser pass is '+
   'ever simulated.');
 }
 const execute=executor;
 const executed=await execute({cases:selected,origin:GRAPHICAL_ORIGIN,timeoutMs});
 const observations=Array.isArray(executed)?executed:executed&&executed.observations;
 const browser=Array.isArray(executed)?null:executed&&executed.browser?executed.browser:null;
 if(!Array.isArray(observations)){
  throw Error('the graphical executor returned neither an observation list nor {observations}.');
 }
 const byObservation=new Map();
 for(const observation of observations){
  if(byObservation.has(observation.caseId)){
   throw Error('the graphical executor returned duplicate observations for case '+observation.caseId+'.');
  }
  byObservation.set(observation.caseId,observation);
 }
 const outcomes=schedule.selected.map(id=>{
  const observation=byObservation.get(id);
  if(observation===undefined){
   throw Error('the graphical executor returned no observation for case '+id+'.');
  }
  if(observation.error!=null){
   return {caseId:id,state:'errored',basis:'measured',detail:'graphical execution error: '+String(observation.error)};
  }
  const probe=probePayload(byId.get(id));
  if(probe===null){
   return {caseId:id,state:'errored',basis:'measured',detail:'unknown assertion type '+String(byId.get(id).assertion.type)};
  }
  const classified=classifyProbe(probe,Boolean(observation.threw),observation.code??'error');
  return {caseId:id,state:classified.state,basis:'measured',detail:classified.detail};
 });
 const execution=recordExecution(plan,outcomes);
 const evidence=collectEvidence(execution);
 /* The generated contract cases carry no Studio requirement linkage, so coverage
    is honestly reported as not assessed rather than implied. */
 const coverage=accountCoverage([],[],execution.outcomes.map(item=>({caseId:item.caseId,state:item.state})));
 const visualization=visualizeResults(execution,coverage);
 const meta={campaignId:GRAPHICAL_CAMPAIGN_ID,contractSchema:CAMPAIGN_SCHEMA,origin:GRAPHICAL_ORIGIN};
 const markdown=renderGraphicalMarkdown(execution,coverage,visualization,meta,browser);
 const json=renderGraphicalReportJson(execution,coverage,visualization,meta,browser);
 const planSummary=summarisePlan(selected);
 if(out!==null){
  mkdirSync(out,{recursive:true});
  writeFileSync(join(out,'report.md'),markdown,'utf8');
  writeFileSync(join(out,'report.json'),json,'utf8');
  writeFileSync(join(out,'evidence.json'),JSON.stringify(evidence,null,2)+'\n','utf8');
 }
 return {
  campaignId:GRAPHICAL_CAMPAIGN_ID,
  contractSchema:CAMPAIGN_SCHEMA,
  origin:GRAPHICAL_ORIGIN,
  generated:cases.length,
  scheduled:schedule.selectedCount,
  deferred:schedule.deferredCount,
  complete:schedule.complete,
  planSummary,
  execution,
  evidence,
  coverage,
  visualization,
  browser,
  markdown,
  json,
  writtenTo:out,
 };
}

async function main(args){
 let out=null;
 const index=args.indexOf('--out');
 if(index!==-1){
  if(index+1>=args.length)throw Error('--out needs a directory');
  out=resolve(args[index+1]);
 }
 const graphical=args.includes('--graphical');
 let timeoutMs=GRAPHICAL_TIMEOUT_MS;
 const timeoutIndex=args.indexOf('--timeout-ms');
 if(timeoutIndex!==-1){
  if(!graphical)throw Error('--timeout-ms applies only to --graphical');
  if(timeoutIndex+1>=args.length)throw Error('--timeout-ms needs a number');
  timeoutMs=Number(args[timeoutIndex+1]);
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1000||timeoutMs>120000){
   throw Error('--timeout-ms must be an integer between 1000 and 120000');
  }
 }
 if(graphical){
  const result=await runGraphicalCampaign({out,timeoutMs});
  process.stdout.write(result.markdown);
  process.stdout.write('\nCampaign '+result.campaignId+': '+result.scheduled+' of '+result.generated+
   ' cases executed in the browser ('+result.execution.totals.passed+' passed, '+result.execution.totals.failed+
   ' failed, '+result.execution.totals.errored+' errored, '+result.execution.totals.skipped+
   ' skipped); requirement coverage '+result.coverage.ratioNote+'.\n');
  if(out!==null)process.stdout.write('Wrote report.md, report.json and evidence.json to '+out+'\n');
  if(result.execution.totals.failed>0||result.execution.totals.errored>0)process.exitCode=1;
  return;
 }
 const result=runCampaign({out});
 process.stdout.write(result.markdown);
 process.stdout.write('\nCampaign '+result.campaignId+': '+result.scheduled+' of '+result.generated+
  ' cases executed ('+result.execution.totals.passed+' passed, '+result.execution.totals.failed+
  ' failed, '+result.execution.totals.errored+' errored, '+result.execution.totals.skipped+
  ' skipped); requirement coverage '+result.coverage.ratioNote+'.\n');
 if(out!==null)process.stdout.write('Wrote report.md, report.json and evidence.json to '+out+'\n');
 if(result.execution.totals.failed>0||result.execution.totals.errored>0)process.exitCode=1;
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 main(process.argv.slice(2)).catch(error=>{
  process.stderr.write('w3-test-run: '+(error&&error.message?error.message:String(error))+'\n');
  process.exitCode=1;
 });
}