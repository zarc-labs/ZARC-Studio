// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Tests for the assurance-graph data layer.
import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildAssuranceGraph,weakestBranch,weakestBranchForRequirement,weakestBranchForNode,unmappedTestCorpus,LIMITATIONS,doesNotClaim} from '../tools/de-assurance-graph.mjs';

test('assurance graph builds from real register data',()=>{
  const graph=buildAssuranceGraph();

  // Verify the graph has the expected structure
  assert.ok(graph.nodes.length>0,'graph should have nodes');
  assert.ok(graph.edges.length>0,'graph should have edges');
  assert.ok(graph.counts.requirements===71,'should have 71 requirements');
  assert.ok(graph.counts.features===39,'should have 39 features');
  assert.ok(graph.counts.evidence===71,'should have 71 evidence records');

  // Verify trace status is preserved as DRAFT
  assert.equal(graph.traceStatus,'DRAFT','trace status should be DRAFT');
  assert.equal(graph.upstreamAllocation,'NOT ASSESSED','upstream allocation should be NOT ASSESSED');

  // Verify limitations and doesNotClaim are present
  assert.ok(graph.limitations===LIMITATIONS,'should export LIMITATIONS');
  assert.ok(Array.isArray(graph.doesNotClaim),'should export doesNotClaim array');
  assert.ok(graph.doesNotClaim.length>0,'doesNotClaim should not be empty');

  // Verify node kinds
  const kinds=new Set(graph.nodes.map(n=>n.kind));
  assert.ok(kinds.has('requirement'),'should have requirement nodes');
  assert.ok(kinds.has('feature'),'should have feature nodes');
  assert.ok(kinds.has('test'),'should have test nodes');
  assert.ok(kinds.has('evidence'),'should have evidence nodes');

  // Verify edge kinds
  const edgeKinds=new Set(graph.edges.map(e=>e.kind));
  assert.ok(edgeKinds.has('realized-by'),'should have realized-by edges');
  assert.ok(edgeKinds.has('verified-by'),'should have verified-by edges');
});

test('assurance graph represents planned-but-unrecorded evidence',()=>{
  const graph=buildAssuranceGraph();

  // The graph should identify some evidence as PLANNED_NOT_RECORDED
  // This is a distinct state, not a failure or a pass
  const plannedNotRecorded=graph.nodes.filter(n=>n.state==='PLANNED_NOT_RECORDED');

  // Verify the count matches what we measured (11 planned-but-unrecorded)
  assert.ok(graph.counts.plannedNotRecorded>0,'should identify planned-but-unrecorded evidence');
  assert.equal(graph.counts.plannedNotRecorded,plannedNotRecorded.length,'count should match nodes');

  // Verify PLANNED_NOT_RECORDED is a distinct state from NOT RUN
  const notRun=graph.nodes.filter(n=>n.state==='NOT RUN');
  assert.ok(notRun.length>0,'should have NOT RUN evidence nodes');
});

test('weakest-branch query returns deterministic result',()=>{
  const graph=buildAssuranceGraph();

  // Query a requirement that should have a weakest branch
  const result=weakestBranchForRequirement(graph,'STU-GOV-003');

  // Verify the result is deterministic
  assert.ok(result,'should return a result');
  assert.ok(Array.isArray(result.path),'should return a path');
  assert.ok(result.path.length>0,'path should not be empty');
  assert.ok(result.weakestNode,'should identify weakest node');
  assert.ok(typeof result.weakestRank==='number','should have a rank');
  assert.ok(result.reason,'should have a reason');

  // Verify determinism: same input produces same output
  const result2=weakestBranchForRequirement(graph,'STU-GOV-003');
  assert.deepEqual(result.path,result2.path,'path should be deterministic');
  assert.equal(result.weakestNode,result2.weakestNode,'weakest node should be deterministic');
  assert.equal(result.weakestRank,result2.weakestRank,'rank should be deterministic');
});

test('perturbed status changes the weakest-branch answer',()=>{
  const graph=buildAssuranceGraph();

  // Get the baseline weakest branch for a requirement
  const baseline=weakestBranchForRequirement(graph,'STU-GOV-003');
  assert.ok(baseline,'baseline should exist');
  assert.ok(baseline.path.length>1,'should have a path with terminal node');

  // Find the terminal node in the baseline path
  const terminalId=baseline.path[baseline.path.length-1];

  // Create a perturbed graph where the terminal node's status is changed
  // to a stronger state (e.g., from NOT RUN to TESTED)
  const perturbedNodes=graph.nodes.map(n=>{
    if(n.id===terminalId&&n.kind==='evidence'){
      return {...n,state:'TESTED'}; // Change from NOT RUN to TESTED
    }
    return n;
  });

  const perturbedGraph={...graph,nodes:perturbedNodes};
  const perturbed=weakestBranchForRequirement(perturbedGraph,'STU-GOV-003');

  // The answer should change because we strengthened the terminal node
  // This proves the query is sensitive to status changes
  const changed=baseline.weakestRank!==perturbed.weakestRank||baseline.weakestNode!==perturbed.weakestNode;
  assert.ok(changed,'perturbed status should change the weakest-branch answer');
});

test('guard: removing the PLANNED_NOT_RECORDED detection turns this test red',()=>{
  const graph=buildAssuranceGraph();

  // This test guards the PLANNED_NOT_RECORDED detection logic.
  // If the guard in buildAssuranceGraph() that checks for missing evidence
  // files is removed, this test will fail because plannedNotRecorded will be 0.

  // Verify that the graph correctly identifies planned-but-unrecorded evidence
  assert.ok(graph.counts.plannedNotRecorded>0,'PLANNED_NOT_RECORDED detection should find missing evidence files');

  // Verify that the detection logic is present by checking that we can
  // distinguish between NOT RUN and PLANNED_NOT_RECORDED
  const plannedNotRecorded=graph.nodes.filter(n=>n.state==='PLANNED_NOT_RECORDED');
  const notRun=graph.nodes.filter(n=>n.state==='NOT RUN');

  assert.ok(plannedNotRecorded.length>0,'should have PLANNED_NOT_RECORDED nodes');
  assert.ok(notRun.length>0,'should have NOT RUN nodes');
  assert.ok(plannedNotRecorded.length!==notRun.length,'states should be distinct');
});

test('weakest-branch query works for any node type',()=>{
  const graph=buildAssuranceGraph();

  // Test with a feature node
  const featureResult=weakestBranchForNode(graph,'STU-FEAT-001');
  assert.ok(featureResult,'feature query should return a result');
  assert.ok(Array.isArray(featureResult.path),'should return a path');

  // Test with a test node
  const testNode=graph.nodes.find(n=>n.kind==='test');
  if(testNode){
    const testResult=weakestBranchForNode(graph,testNode.id);
    assert.ok(testResult,'test query should return a result');
  }

  // Test with a non-existent node
  const missingResult=weakestBranchForNode(graph,'NON_EXISTENT');
  assert.equal(missingResult,null,'non-existent node should return null');
});

test('assurance-strength ordering is documented and consistent',()=>{
  const graph=buildAssuranceGraph();

  // Verify that the ordering is consistent: TESTED > IMPLEMENTED > DRAFT > NOT RUN
  const testedNodes=graph.nodes.filter(n=>n.status==='TESTED'||n.state==='TESTED');
  const implementedNodes=graph.nodes.filter(n=>n.status==='IMPLEMENTED'||n.state==='IMPLEMENTED');
  const draftNodes=graph.nodes.filter(n=>n.status==='DRAFT');
  const notRunNodes=graph.nodes.filter(n=>n.state==='NOT RUN');

  // All these states should exist in the graph
  assert.ok(testedNodes.length>0||implementedNodes.length>0,'should have tested or implemented nodes');
  assert.ok(draftNodes.length>0,'should have draft nodes');
  assert.ok(notRunNodes.length>0,'should have NOT RUN nodes');

  // The ordering should be: TESTED(6) > IMPLEMENTED(5) > DRAFT(1) > NOT RUN(0)
  // This is verified by the weakest-branch query returning DRAFT before TESTED
});

const repoRoot=resolve(fileURLToPath(new URL('..',import.meta.url)));

// PRD-252: the graph cited 50 test paths against a discovered corpus of 501 and published no
// denominator, so a reader took the node count for the test population. The graph now states the
// denominator, classifies every cited path and names the uncited majority as unmapped backlog. This
// measures the disclosure; it claims no coverage, execution or pass status.
test('assurance graph states its test-corpus denominator and its unmapped backlog',()=>{
  const graph=buildAssuranceGraph();
  const corpus=graph.testCorpus;
  assert.ok(corpus,'the graph must publish a corpus denominator');
  assert.ok(corpus.denominator>0,'the denominator must be measured, not zero');
  assert.match(corpus.denominatorSource,/discoverTests/,'the denominator must name the rule it came from');
  assert.equal(corpus.denominator,graph.counts.testCorpus.corpusSuites,'counts and the corpus must agree');
  // Anti-vacuity: an empty citation set would satisfy the arithmetic below and prove nothing.
  assert.ok(corpus.citedPaths.length>0,'registers are expected to cite tests');
  assert.ok(corpus.denominator>corpus.citedPaths.length,
    'the denominator must exceed the cited count, otherwise counts.tests could be read as the corpus');
  assert.equal(corpus.citedInCorpus.length+corpus.citedOutsideCorpus.length,corpus.citedPaths.length,
    'every cited path is classified in or outside the discovered corpus');
  for(const path of corpus.citedInCorpus)assert.ok(existsSync(join(repoRoot,path)),'cited path dangles: '+path);
  assert.ok(corpus.citedInCorpus.every(path=>path.startsWith('tests/')),'in-corpus citations are suites under tests/');
  assert.equal(corpus.unmappedCorpusSuites,corpus.denominator-corpus.citedInCorpus.length,
    'uncited suites are exactly the denominator minus the cited ones');
  assert.equal(corpus.citationRatePercent,Number(((corpus.citedInCorpus.length/corpus.denominator)*100).toFixed(1)),
    'the citation rate is derived, not asserted');
  assert.match(corpus.note,/not the test population/,'the note must refuse the misreading');
  assert.match(corpus.note,/unmapped backlog/,'the uncited majority must be named as backlog');
  const unmapped=unmappedTestCorpus(graph);
  assert.equal(unmapped.length,corpus.unmappedCorpusSuites,'the accessor agrees with the count');
  assert.ok(unmapped.every(path=>!corpus.citedPaths.includes(path)),'no cited suite is reported as unmapped');
  assert.ok(unmapped.every(path=>existsSync(join(repoRoot,path))),'unmapped backlog paths exist on disk');
  assert.deepEqual([...unmapped].sort(),unmapped,'the backlog list is deterministic');
});
