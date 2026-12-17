// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* Headless test campaign runner (mission §41, W3-TESTING).

   This tool is the headless execution surface. It derives a test campaign from
   the published native payload contracts in core/contracts.mjs, executes every
   generated case for real against those contracts, accounts the outcomes, and
   publishes a deterministic markdown and JSON report plus an evidence appendix.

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
   job). The report states these limitations.

   Usage:
     node tools/w3-test-run.mjs [--out DIR]

   DIR defaults to build/w3-test, which is git-ignored; the report is also
   printed to stdout so a caller can consume it without writing files. */
import {writeFileSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {PAYLOAD_SCHEMAS,IPC_METHODS,validatePayload} from '../core/contracts.mjs';
import {generateCases,createTestSuite,createTestConfiguration,scheduleTestExecution,summarisePlan} from '../lab/w3-test-model.mjs';
import {recordExecution,collectEvidence,accountCoverage,visualizeResults} from '../lab/w3-test-execution.mjs';
import {renderReportMarkdown,renderReportJson} from '../lab/w3-test-report.mjs';

export const CAMPAIGN_SCHEMA='zarc.native-payload/1';
export const CAMPAIGN_ID='studio-native-payload-conformance';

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

/* Execute one generated case for real against the published contracts. The
   result is the outcome of an actual validator call, so the basis is 'measured'.
   A case that refuses what it should pass, or accepts what it should refuse, is
   recorded as failed with the validator's own code as detail. */
export function runCase(testCase){
 const type=testCase.assertion.type;
 const unit=testCase.assertion.detail&&testCase.assertion.detail.unit;
 const refused=type==='payload-rejects-unknown'||type==='payload-rejects-missing-required';
 try{
  if(type==='payload-accepts-empty'){
   validatePayload(unit,{});
   return {state:'passed',detail:unit+' accepted the empty payload'};
  }
  if(refused){
   validatePayload(unit,type==='payload-rejects-unknown'?{unknownProbe:true}:{});
   return {state:'failed',detail:unit+' accepted a payload it should have refused'};
  }
  return {state:'errored',detail:'unknown assertion type '+String(type)};
 }catch(error){
  const code=error&&error.code?error.code:'error';
  if(refused)return {state:'passed',detail:unit+' refused the payload ('+code+')'};
  return {state:'failed',detail:unit+' refused the empty payload ('+code+')'};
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

function main(args){
 let out=null;
 const index=args.indexOf('--out');
 if(index!==-1){
  if(index+1>=args.length)throw Error('--out needs a directory');
  out=resolve(args[index+1]);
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
 try{
  main(process.argv.slice(2));
 }catch(error){
  process.stderr.write('w3-test-run: '+(error&&error.message?error.message:String(error))+'\n');
  process.exitCode=1;
 }
}