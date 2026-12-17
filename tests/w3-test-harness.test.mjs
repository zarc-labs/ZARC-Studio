/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* W5 closure (mission §41, S41-05..S41-17): the per-kind test harnesses in
   tools/w3-test-harness.mjs are executed for real here. Each harness must
   schedule through the shipped bounded test model, execute every selected
   case against shipped engines and account the outcomes with zero failures
   and zero errors. Honesty invariants are asserted too: the graphical leg
   reports its browser path as NOT RUN (delegated to tools/browser-smoke.mjs,
   Playwright not installed here), fixture/virtual runs carry simulated bases
   and no coverage is ever invented. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 HARNESS_ENGINE,
 runScenarioHarness,runIntegrationHarness,runSystemHarness,runRegressionHarness,
 runVirtualFaultHarness,runModelHarness,runCommunicationHarness,runPerformanceHarness,
 runRenderingHarness,runDataFormatHarness,runCompatibilityHarness,runGraphicalExecution,
} from '../tools/w3-test-harness.mjs';

const HARNESS_RUNNERS=Object.freeze([
 ['S41-06 scenario',runScenarioHarness,'scenario'],
 ['S41-08 integration',runIntegrationHarness,'integration'],
 ['S41-09 system',runSystemHarness,'system'],
 ['S41-10 regression',runRegressionHarness,'regression'],
 ['S41-11 virtual-fault',runVirtualFaultHarness,'virtual-fault'],
 ['S41-12 model',runModelHarness,'model'],
 ['S41-13 communication',runCommunicationHarness,'communication'],
 ['S41-14 performance',runPerformanceHarness,'performance'],
 ['S41-15 rendering',runRenderingHarness,'rendering'],
 ['S41-16 data-format',runDataFormatHarness,'data-format'],
 ['S41-17 compatibility',runCompatibilityHarness,'compatibility'],
]);

for(const [label,runner,kind] of HARNESS_RUNNERS){
 test(label+' harness executes every scheduled case with zero failures',async()=>{
  const result=await runner();
  assert.equal(result.harness,HARNESS_ENGINE);
  assert.equal(result.kind,kind);
  assert.ok(result.schedule.selected.length>0,'at least one case is scheduled');
  assert.equal(result.schedule.selected.length,result.execution.outcomes.length);
  assert.equal(result.totals.failed,0,label+': no failed case');
  assert.equal(result.totals.errored,0,label+': no errored case');
  assert.ok(result.totals.passed>0,label+': at least one passed case');
  // Every outcome carries an honest basis; nothing is asserted as physical.
  for(const outcome of result.execution.outcomes){
   assert.ok(['declared','measured','simulated'].includes(outcome.basis),label+': basis '+outcome.caseId);
   assert.notEqual(outcome.basis,'physical');
  }
  // Coverage is never invented: with no requirement linkage the report says so.
  assert.equal(result.coverage.total,0);
  assert.equal(result.coverage.verifiedRatio,null);
  assert.match(result.coverage.ratioNote,/coverage is not assessed/);
  assert.ok(result.visualization);
 });
}

test('S41-05 graphical execution renders bounded rows and reports the browser path honestly',async()=>{
 const result=await runGraphicalExecution();
 assert.equal(result.harness,HARNESS_ENGINE);
 assert.equal(result.totals.failed,0);
 assert.equal(result.totals.errored,0);
 assert.ok(result.totals.passed>0);
 assert.match(result.browserPath,/NOT RUN/);
 assert.match(result.browserPath,/browser-smoke\.mjs/);
});

test('harness campaigns are deterministic across repeated runs',async()=>{
 const first=await runRegressionHarness();
 const second=await runRegressionHarness();
 assert.equal(JSON.stringify(first.execution.outcomes),JSON.stringify(second.execution.outcomes));
 assert.equal(first.totals.passed,second.totals.passed);
});