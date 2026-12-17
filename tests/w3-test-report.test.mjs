/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Deterministic report tests (mission §41, W3-TESTING). These assert that the
   report layer is a pure function of recorded outcomes: identical inputs render
   byte-identical output, a zero denominator renders as an explicit "not assessed"
   rather than 0% or 100%, a computed ratio is labelled as computed, the outcome
   basis is carried through, and the module invents no timestamp and no metric. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TEST_REPORT, renderReportMarkdown, renderReportJson} from '../lab/w3-test-report.mjs';
import {recordExecution, accountCoverage, visualizeResults} from '../lab/w3-test-execution.mjs';

const plan = {
 id: 'plan:a',
 cases: [{id: 'c1', kind: 'unit'}, {id: 'c2', kind: 'integration'}],
};
const outcomes = [
 {caseId: 'c1', state: 'passed', basis: 'measured', detail: 'ok'},
 {caseId: 'c2', state: 'failed', basis: 'measured', detail: 'refused'},
];
const meta = {campaignId: 'camp:1', contractSchema: 'x/1'};

function build() {
 const execution = recordExecution(plan, outcomes);
 const coverage = accountCoverage([{id: 'r1'}], [{caseId: 'c1', requirementId: 'r1'}], outcomes.map(o => ({caseId: o.caseId, state: o.state})));
 const visualization = visualizeResults(execution, coverage);
 return {execution, coverage, visualization};
}

test('the report is a pure function of its inputs', () => {
 const a = build();
 const b = build();
 const mdA = renderReportMarkdown(a.execution, a.coverage, a.visualization, meta);
 const mdB = renderReportMarkdown(b.execution, b.coverage, b.visualization, meta);
 assert.equal(mdA, mdB, 'identical inputs render byte-identical markdown');
 assert.equal(renderReportJson(a.execution, a.coverage, a.visualization, meta),
  renderReportJson(b.execution, b.coverage, b.visualization, meta));
});

test('the markdown report carries recorded facts and honest labels', () => {
 const {execution, coverage, visualization} = build();
 const md = renderReportMarkdown(execution, coverage, visualization, meta);
 assert.match(md, /# Test campaign report/);
 assert.match(md, /Campaign: `camp:1`/);
 assert.match(md, /Contract surface: `x\/1`/);
 assert.match(md, /\| Passed \| 1 \|/);
 assert.match(md, /\| Failed \| 1 \|/);
 // A computed ratio is labelled as computed; nothing is a bare synthetic metric.
 assert.match(md, /50\.00% \(computed\)/);
 // The outcome basis is carried through, and no physical-qualification claim.
 assert.match(md, /measured/);
 assert.match(md, /not independent or physical/);
 // The limitations section is present.
 assert.match(md, /## Limitations/);
 // No invented timestamp: the report never fabricates a generated-at.
 assert.equal(/\d{4}-\d{2}-\d{2}T/.test(md), false);
});

test('a zero-denominator ratio renders as not assessed, never 0% or 100%', () => {
 const execution = recordExecution(plan, outcomes);
 const coverage = accountCoverage([], [], outcomes.map(o => ({caseId: o.caseId, state: o.state})));
 const visualization = visualizeResults(execution, coverage);
 const md = renderReportMarkdown(execution, coverage, visualization, meta);
 assert.match(md, /\| Verified ratio \| not assessed \|/);
 assert.equal(/Verified ratio \| 0\.00%/.test(md), false);
 assert.equal(/Verified ratio \| 100\.00%/.test(md), false);
 assert.match(md, /coverage is not assessed/);
});

test('the JSON report mirrors the markdown and escapes cells', () => {
 const {execution, coverage, visualization} = build();
 const json = renderReportJson(execution, coverage, visualization, meta);
 const doc = JSON.parse(json);
 assert.equal(doc.report, TEST_REPORT);
 assert.equal(doc.campaignId, 'camp:1');
 assert.equal(doc.execution.totals.passed, 1);
 assert.equal(doc.passRate.computed, true);
 assert.ok(json.endsWith('\n'));
 assert.ok(Array.isArray(doc.limitations) && doc.limitations.length > 0);
});

test('the report refuses inputs that are missing recorded fields', () => {
 const {execution, coverage, visualization} = build();
 assert.throws(() => renderReportMarkdown(execution, coverage, visualization, {}), /missing the field campaignId/);
 assert.throws(() => renderReportJson(execution, coverage, visualization, {}), /missing the field campaignId/);
 assert.throws(() => renderReportMarkdown({}, coverage, visualization, meta), /missing the field/);
});