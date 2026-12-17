/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Test-execution accounting tests (mission §41, W3-TESTING). These assert that
   the accounting layer aggregates only outcomes that were actually supplied,
   refuses an incomplete run instead of reporting it complete, keeps evidence
   provenance honest (source digests are not asserted), and never invents a
   coverage percentage: a zero denominator yields null with a note, not 0% or
   100%. No tolerance is widened to hide behaviour. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 EXECUTION_ACCOUNTING, OUTCOME_STATES, createOutcome, recordExecution,
 collectEvidence, accountCoverage, visualizeResults,
} from '../lab/w3-test-execution.mjs';

const plan = {
 id: 'plan:a',
 cases: [
  {id: 'c1', kind: 'unit'},
  {id: 'c2', kind: 'integration'},
  {id: 'c3', kind: 'unit'},
 ],
};
const outcome = (caseId, state, extra = {}) => ({caseId, state, basis: 'measured', ...extra});

test('an outcome validates its shape and forces a skipped reason', () => {
 const o = createOutcome(outcome('c1', 'passed'));
 assert.equal(o.state, 'passed');
 assert.ok(Object.isFrozen(o));
 assert.throws(() => createOutcome(outcome('c1', 'unknown')), /must be one of/);
 assert.throws(() => createOutcome(outcome('c1', 'maybe')), /must be one of/);
 assert.throws(() => createOutcome({caseId: 'c1', state: 'skipped', basis: 'measured'}), /must be stated for a skipped outcome/);
 assert.equal(createOutcome({caseId: 'c1', state: 'skipped', basis: 'declared', reason: 'budget'}).state, 'skipped');
});

test('recordExecution aggregates real outcomes in plan order', () => {
 const execution = recordExecution(plan, [
  outcome('c1', 'passed'),
  outcome('c2', 'failed', {detail: 'validator refused'}),
  outcome('c3', 'skipped', {basis: 'declared', reason: 'budget exhausted'}),
 ]);
 assert.equal(execution.accounting, EXECUTION_ACCOUNTING);
 assert.equal(execution.total, 3);
 assert.deepEqual(execution.totals, {passed: 1, failed: 1, errored: 0, skipped: 1});
 assert.deepEqual(execution.byKind, {unit: 2, integration: 1});
 assert.equal(execution.complete, true);
 assert.deepEqual(execution.outcomes.map(o => o.caseId), ['c1', 'c2', 'c3']);
 assert.equal(execution.outcomes[0].kind, 'unit');
 assert.ok(Object.isFrozen(execution));
});

test('recordExecution refuses unknown, duplicate and incomplete runs', () => {
 assert.throws(() => recordExecution(plan, [outcome('ghost', 'passed'), outcome('c1', 'passed'), outcome('c2', 'passed'), outcome('c3', 'passed')]), /unknown case/);
 assert.throws(() => recordExecution(plan, [outcome('c1', 'passed'), outcome('c1', 'failed'), outcome('c2', 'passed'), outcome('c3', 'passed')]), /repeats case/);
 // A scheduled case with no outcome is an incomplete run and is refused.
 assert.throws(() => recordExecution(plan, [outcome('c1', 'passed'), outcome('c2', 'passed')]), /has no outcome; the run is incomplete/);
});

test('collectEvidence binds cases to outcomes and does not assert digests', () => {
 const execution = recordExecution(plan, [
  outcome('c1', 'passed'), outcome('c2', 'failed'), outcome('c3', 'skipped', {basis: 'declared', reason: 'budget'}),
 ]);
 const evidence = collectEvidence(execution);
 assert.equal(evidence.recordCount, 3);
 assert.equal(evidence.provenance.sourceDigestsAsserted, false);
 assert.match(evidence.provenance.note, /controlled register/);
 assert.equal(evidence.records[2].reason, 'budget');
 assert.throws(() => collectEvidence({accounting: 'wrong', planId: 'p', total: 0, totals: {}, outcomes: []}), /unknown execution accounting/);
});

test('coverage is derived only from recorded links and passed outcomes', () => {
 const requirements = [{id: 'r1'}, {id: 'r2'}, {id: 'r3'}];
 const links = [
  {caseId: 'c1', requirementId: 'r1'},
  {caseId: 'c2', requirementId: 'r2'},
 ];
 const outcomes = [
  {caseId: 'c1', state: 'passed'},
  {caseId: 'c2', state: 'failed'},
 ];
 const coverage = accountCoverage(requirements, links, outcomes);
 assert.equal(coverage.total, 3);
 assert.equal(coverage.verified, 1); // r1: linked case passed
 assert.equal(coverage.linked, 1); // r2: linked case ran, none passed
 assert.equal(coverage.unlinked, 1); // r3: no link
 assert.ok(Math.abs(coverage.verifiedRatio - 1 / 3) < 1e-12);
 assert.match(coverage.ratioNote, /computed from recorded links/);
 const r3 = coverage.requirements.find(row => row.requirementId === 'r3');
 assert.equal(r3.status, 'unlinked');
});

test('a zero-requirement coverage account yields null, never a fabricated ratio', () => {
 const coverage = accountCoverage([], [], []);
 assert.equal(coverage.total, 0);
 assert.equal(coverage.verifiedRatio, null);
 assert.match(coverage.ratioNote, /coverage is not assessed/);
});

test('coverage refuses links to unknown requirements', () => {
 assert.throws(() => accountCoverage([{id: 'r1'}], [{caseId: 'c1', requirementId: 'ghost'}], []), /unknown requirement/);
});

test('visualizeResults computes a labelled pass rate and carries coverage', () => {
 const execution = recordExecution(plan, [
  outcome('c1', 'passed'), outcome('c2', 'failed'), outcome('c3', 'passed'),
 ]);
 const coverage = accountCoverage([{id: 'r1'}], [{caseId: 'c1', requirementId: 'r1'}], [{caseId: 'c1', state: 'passed'}]);
 const viz = visualizeResults(execution, coverage);
 assert.equal(viz.passRate.value, 2 / 3);
 assert.equal(viz.passRate.computed, true);
 assert.deepEqual(viz.statusCounts, {passed: 2, failed: 1, errored: 0, skipped: 0});
 assert.equal(viz.coverage.total, 1);
 assert.ok(Object.isFrozen(viz));
});

test('the outcome state vocabulary is frozen', () => {
 assert.ok(Object.isFrozen(OUTCOME_STATES));
 assert.deepEqual([...OUTCOME_STATES], ['passed', 'failed', 'errored', 'skipped']);
});