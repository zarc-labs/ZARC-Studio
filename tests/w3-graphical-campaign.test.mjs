/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Graphical campaign tests (mission S41-05). These assert that the graphical
   campaign derives from the same published contract table as the headless
   campaign, that its cases carry the graphical kind and identifiers that cannot
   collide with the headless campaign's, that one pure classification serves both
   execution modes, and that the campaign accounts injected observations
   honestly with the not-qualified basis label. The real browser path is not
   exercised here: it is evidenced by the committed campaign report artifact, and
   these tests stay pure logic so they run anywhere the repository tests run.
   Output writing uses a temp dir and is cleaned up. No tolerance is widened to
   hide behaviour. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PAYLOAD_SCHEMAS,IPC_METHODS,validatePayload} from '../core/contracts.mjs';
import {generateCases,TEST_KINDS} from '../lab/w3-test-model.mjs';
import {
 CAMPAIGN_ID,CAMPAIGN_SCHEMA,GRAPHICAL_CAMPAIGN_ID,GRAPHICAL_REPORT_SCHEMA,
 GRAPHICAL_ORIGIN,GRAPHICAL_READY_MARK,buildContractDescriptor,buildGraphicalDescriptor,
 probePayload,classifyProbe,runCampaign,runGraphicalCampaign,
} from '../tools/w3-test-run.mjs';

/* An injected executor that executes the real probes in this Node process. It
   stands in for the browser so the campaign plumbing — scheduling, observation
   mapping, accounting, reporting — can be tested without a browser. */
const mirrorExecutor=async({cases})=>({
 observations:cases.map(testCase=>{
  const probe=probePayload(testCase);
  if(probe===null)return {caseId:testCase.id,error:'unknown assertion type '+String(testCase.assertion.type)};
  try{
   validatePayload(probe.unit,probe.payload);
   return {caseId:testCase.id,threw:false,code:null};
  }catch(error){
   return {caseId:testCase.id,threw:true,code:error&&error.code?error.code:'error'};
  }
 }),
});

/* The methods that admit an empty payload: the accept-empty cases. Derived from
   the published schema table so the expectation never comes from the campaign. */
const ACCEPT_EMPTY_METHODS=IPC_METHODS.filter(method=>PAYLOAD_SCHEMAS[method].required.length===0);

test('the graphical descriptor carries the published units under the graphical kind',()=>{
 const descriptor=buildGraphicalDescriptor();
 assert.equal(descriptor.id,GRAPHICAL_CAMPAIGN_ID);
 assert.equal(descriptor.schema,CAMPAIGN_SCHEMA);
 assert.equal(descriptor.kind,undefined);
 assert.equal(descriptor.units.length,IPC_METHODS.length);
 for(const method of IPC_METHODS){
  const unit=descriptor.units.find(entry=>entry.id===method);
  assert.ok(unit,'descriptor carries a unit for '+method);
  assert.equal(unit.kind,'graphical');
  assert.deepEqual(unit.required,[...PAYLOAD_SCHEMAS[method].required]);
  assert.deepEqual(unit.optional,[...PAYLOAD_SCHEMAS[method].optional]);
 }
 // The headless descriptor is untouched by the graphical kind.
 const headless=buildContractDescriptor();
 assert.equal(headless.id,CAMPAIGN_ID);
 assert.equal(headless.kind,undefined);
 for(const unit of headless.units)assert.equal(unit.kind,undefined);
});

test('graphical case generation is deterministic and cannot collide with the headless campaign',()=>{
 const graphical=generateCases(buildGraphicalDescriptor());
 const again=generateCases(buildGraphicalDescriptor());
 assert.deepEqual(graphical.map(item=>item.id),again.map(item=>item.id));
 assert.equal(graphical.length,24);
 assert.ok(TEST_KINDS.includes('graphical'));
 for(const item of graphical){
  assert.equal(item.kind,'graphical');
  assert.ok(item.id.startsWith(GRAPHICAL_CAMPAIGN_ID+':'),item.id+' carries the graphical campaign prefix');
 }
 const headless=generateCases(buildContractDescriptor());
 const graphicalIds=new Set(graphical.map(item=>item.id));
 for(const item of headless)assert.ok(!graphicalIds.has(item.id),item.id+' does not collide with a graphical case');
});

test('probePayload and classifyProbe map a validator observation to a closed outcome',()=>{
 const accept=probePayload({assertion:{type:'payload-accepts-empty',detail:{unit:'chooseProject'}}});
 assert.equal(accept.refused,false);
 assert.deepEqual(accept.payload,{});
 assert.deepEqual(classifyProbe(accept,false,'error'),{state:'passed',detail:'chooseProject accepted the empty payload'});
 assert.deepEqual(classifyProbe(accept,true,'INVALID_INPUT'),{state:'failed',detail:'chooseProject refused the empty payload (INVALID_INPUT)'});
 const reject=probePayload({assertion:{type:'payload-rejects-unknown',detail:{unit:'saveProject'}}});
 assert.equal(reject.refused,true);
 assert.deepEqual(reject.payload,{unknownProbe:true});
 assert.deepEqual(classifyProbe(reject,true,'UNKNOWN_FIELD'),{state:'passed',detail:'saveProject refused the payload (UNKNOWN_FIELD)'});
 assert.deepEqual(classifyProbe(reject,false,'error'),{state:'failed',detail:'saveProject accepted a payload it should have refused'});
 const missing=probePayload({assertion:{type:'payload-rejects-missing-required',detail:{unit:'saveProject',missing:1}}});
 assert.equal(missing.refused,true);
 assert.deepEqual(missing.payload,{});
 assert.equal(probePayload({assertion:{type:'not-a-type',detail:{unit:'saveProject'}}}),null);
});

test('the graphical campaign reproduces the headless result through an injected validator executor',async()=>{
 const result=await runGraphicalCampaign({executor:mirrorExecutor});
 assert.equal(result.campaignId,GRAPHICAL_CAMPAIGN_ID);
 assert.equal(result.origin,GRAPHICAL_ORIGIN);
 assert.equal(result.generated,24);
 assert.equal(result.scheduled,24);
 assert.equal(result.deferred,0);
 assert.equal(result.complete,true);
 assert.equal(result.execution.total,24);
 assert.equal(result.execution.totals.passed,24);
 assert.equal(result.execution.totals.failed,0);
 assert.equal(result.execution.totals.errored,0);
 // Every outcome is measured: it came from a real validator call. Every case is
 // classified as graphical: that is how the campaign ran.
 assert.deepEqual(result.execution.byBasis,{measured:24});
 assert.deepEqual(result.execution.byKind,{graphical:24});
 assert.equal(result.browser,null);
 // Coverage is honest: no requirement linkage -> not assessed, never a number.
 assert.equal(result.coverage.total,0);
 assert.equal(result.coverage.verifiedRatio,null);
 assert.match(result.coverage.ratioNote,/coverage is not assessed/);
 assert.equal(result.evidence.provenance.sourceDigestsAsserted,false);
});

test('the graphical campaign accounts honest failures and execution errors',async()=>{
 const refuseEverything=async({cases})=>({observations:cases.map(testCase=>({caseId:testCase.id,threw:true,code:'E'}))});
 const result=await runGraphicalCampaign({executor:refuseEverything});
 // Every reject case passes when the validator throws; every accept-empty case
 // fails when its empty payload is refused. The counts derive from the published
 // schema table, not from the campaign itself.
 const expectedFailed=ACCEPT_EMPTY_METHODS.length;
 assert.equal(result.execution.totals.passed,24-expectedFailed);
 assert.equal(result.execution.totals.failed,expectedFailed);
 const failed=result.execution.outcomes.filter(outcome=>outcome.state==='failed');
 assert.equal(failed.length,expectedFailed);
 for(const outcome of failed)assert.match(outcome.detail,/refused the empty payload \(E\)/);
 // An observation that could not be executed is an honest error, never a pass.
 const withError=async({cases})=>({observations:cases.map((testCase,index)=>index===0?
  {caseId:testCase.id,error:'browser evaluation failed: simulated page loss'}:
  {caseId:testCase.id,threw:false,code:null})});
 const errored=await runGraphicalCampaign({executor:withError});
 assert.equal(errored.execution.totals.errored,1);
 const errorOutcome=errored.execution.outcomes.find(outcome=>outcome.state==='errored');
 assert.match(errorOutcome.detail,/graphical execution error: browser evaluation failed: simulated page loss/);
});

test('the graphical report carries the not-qualified label and never claims qualification',async()=>{
 const result=await runGraphicalCampaign({executor:mirrorExecutor});
 const doc=JSON.parse(result.json);
 assert.equal(doc.schema,GRAPHICAL_REPORT_SCHEMA);
 assert.equal(doc.campaignId,GRAPHICAL_CAMPAIGN_ID);
 assert.equal(doc.contractSchema,CAMPAIGN_SCHEMA);
 assert.equal(doc.environment,'graphical-browser');
 assert.equal(doc.origin,GRAPHICAL_ORIGIN);
 assert.equal(doc.qualification,'NOT_QUALIFIED');
 assert.match(doc.basisLabel,/not independent or physical qualification/);
 assert.equal(doc.execution.byKind.graphical,24);
 assert.ok(doc.limitations.some(line=>/not independent or physical qualification/.test(line)));
 assert.match(result.markdown,/NOT_QUALIFIED/);
 assert.ok(result.markdown.includes(GRAPHICAL_ORIGIN));
 assert.ok(result.markdown.includes(GRAPHICAL_READY_MARK));
 // The headless report's "headless runner" claim is never made about the browser campaign.
 assert.ok(!result.markdown.includes('headless runner'));
});

test('the graphical campaign writes report, JSON and evidence to an output directory',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'w3-graphical-'));
 try{
  const result=await runGraphicalCampaign({out:dir,executor:mirrorExecutor});
  assert.equal(result.writtenTo,dir);
  assert.ok(existsSync(join(dir,'report.md')));
  assert.ok(existsSync(join(dir,'report.json')));
  assert.ok(existsSync(join(dir,'evidence.json')));
  const md=readFileSync(join(dir,'report.md'),'utf8');
  assert.equal(md,result.markdown);
  assert.ok(md.endsWith('\n'),'the written report ends with a newline');
  const doc=JSON.parse(readFileSync(join(dir,'report.json'),'utf8'));
  assert.equal(doc.campaignId,GRAPHICAL_CAMPAIGN_ID);
  assert.equal(doc.qualification,'NOT_QUALIFIED');
  const evidenceText=readFileSync(join(dir,'evidence.json'),'utf8');
  assert.ok(evidenceText.endsWith('\n'));
  const evidence=JSON.parse(evidenceText);
  assert.equal(evidence.provenance.sourceDigestsAsserted,false);
 }finally{
  rmSync(dir,{recursive:true,force:true});
 }
});

test('a graphical executor that omits or duplicates observations is refused',async()=>{
 await assert.rejects(()=>runGraphicalCampaign({executor:async({cases})=>({observations:cases.slice(1).map(testCase=>({caseId:testCase.id,threw:false,code:null}))})}),/no observation for case/);
 await assert.rejects(()=>runGraphicalCampaign({executor:async({cases})=>({observations:[...cases.map(testCase=>({caseId:testCase.id,threw:false,code:null})),{caseId:cases[0].id,threw:false,code:null}]})}),/duplicate observations/);
 await assert.rejects(()=>runGraphicalCampaign({executor:async()=>({})}),/neither an observation list/);
 await assert.rejects(()=>runGraphicalCampaign({executor:'not-a-function'}),/must be a function or null/);
});

test('the graphical campaign report is deterministic across runs',async()=>{
 const a=await runGraphicalCampaign({executor:mirrorExecutor});
 const b=await runGraphicalCampaign({executor:mirrorExecutor});
 assert.equal(a.markdown,b.markdown);
 assert.equal(a.json,b.json);
 assert.equal(JSON.stringify(a.execution.outcomes),JSON.stringify(b.execution.outcomes));
});

test('the headless campaign keeps its unit kind and measured basis',()=>{
 const result=runCampaign();
 assert.equal(result.campaignId,CAMPAIGN_ID);
 assert.deepEqual(result.execution.byKind,{unit:24});
 assert.deepEqual(result.execution.byBasis,{measured:24});
 assert.equal(result.execution.totals.passed,24);
});
