/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Deterministic test-engineering model tests (mission §41, W3-TESTING). Every
   assertion is against the module's own published behaviour: closed shapes,
   bounded values, deterministic generation from a contract descriptor, and a
   scheduler that reports deferral honestly instead of pretending a truncated
   plan ran. No tolerance is widened to hide behaviour. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
 TEST_ENGINE, LIMITS, TEST_KINDS, BASES, isPlainObject, createTestCase,
 createTestSuite, createTestConfiguration, generateCases, scheduleTestExecution,
 summarisePlan,
} from '../lab/w3-test-model.mjs';

const baseCase = (over = {}) => ({
 id: 'case:a', title: 'A case', kind: 'unit', target: 'contract.a',
 basis: 'declared', requirementIds: [], assertion: {type: 'payload-rejects-unknown'},
 ...over,
});

test('identifiers and closed shapes refuse drift and injection', () => {
 assert.equal(isPlainObject({}), true);
 assert.equal(isPlainObject([]), false);
 assert.equal(isPlainObject(null), false);
 assert.throws(() => createTestCase(baseCase({id: 'bad id'})), /identifier/);
 assert.throws(() => createTestCase(baseCase({id: 'a/b'})), /identifier/);
 assert.throws(() => createTestCase(baseCase({extra: 1})), /unknown field/);
 assert.throws(() => createTestCase(baseCase({id: '__proto__'})), /identifier/);
 assert.throws(() => createTestCase(baseCase({kind: 'nope'})), /must be one of/);
 assert.throws(() => createTestCase(baseCase({basis: 'measured-not'})), /must be one of/);
 assert.throws(() => createTestCase({id: 'case:a', title: 'A', kind: 'unit', target: 'x', basis: 'declared', assertion: {type: 't'}}), /missing the field requirementIds/);
});

test('a valid case is frozen and carries no result', () => {
 const c = createTestCase(baseCase());
 assert.equal(c.id, 'case:a');
 assert.equal(c.basis, 'declared');
 assert.ok(Object.isFrozen(c));
 assert.ok(Object.isFrozen(c.assertion));
 assert.equal('state' in c, false, 'a plan case never carries a result state');
});

test('bounded values refuse oversized text and bad seed', () => {
 assert.throws(() => createTestCase(baseCase({title: 'x'.repeat(LIMITS.LABEL + 1)})), /limit/);
 assert.throws(() => createTestCase(baseCase({seed: -1})), /at least/);
 assert.throws(() => createTestCase(baseCase({requirementIds: ['a', 'a']})), /duplicates/);
});

test('suites and configurations validate their shapes', () => {
 const s = createTestSuite({id: 'suite:a', name: 'A', caseIds: ['case:a'], ordering: 'declaration'});
 assert.equal(s.ordering, 'declaration');
 assert.throws(() => createTestSuite({id: 'suite:a', name: 'A', caseIds: [], ordering: 'declaration'}), /must not be empty/);
 assert.throws(() => createTestSuite({id: 'suite:a', name: 'A', caseIds: ['case:a'], ordering: 'random'}), /must be one of/);
 const cfg = createTestConfiguration({id: 'cfg:a', name: 'A', kinds: ['unit'], maxCases: 10, parallelism: 1, environment: 'headless'});
 assert.equal(cfg.maxCases, 10);
 assert.throws(() => createTestConfiguration({id: 'cfg:a', name: 'A', kinds: ['unit', 'unit'], maxCases: 10, parallelism: 1, environment: 'headless'}), /duplicates/);
 assert.throws(() => createTestConfiguration({id: 'cfg:a', name: 'A', kinds: ['unit'], maxCases: 0, parallelism: 1, environment: 'headless'}), /at least/);
 assert.throws(() => createTestConfiguration({id: 'cfg:a', name: 'A', kinds: ['unit'], maxCases: LIMITS.BUDGET + 1, parallelism: 1, environment: 'headless'}), /limit/);
});

test('generation is deterministic and independent of descriptor order', () => {
 const descriptor = {
  schema: 'x/1', id: 'camp', units: [
   {id: 'alpha', required: ['document'], optional: []},
   {id: 'beta', required: [], optional: []},
   {id: 'gamma', required: ['a', 'b'], optional: []},
  ],
 };
 const reordered = {...descriptor, units: [...descriptor.units].reverse()};
 const a = generateCases(descriptor);
 const b = generateCases(reordered);
 assert.deepEqual(a, b, 'identical contract yields an identical ordered case list');
 // Each unit emits exactly two cases: reject-unknown plus either accept-empty
 // (no required) or reject-missing-required (has required). 3 units -> 6 cases.
 assert.equal(a.length, 6);
 // Units are sorted by id, so alpha comes first.
 assert.equal(a[0].id, 'camp:alpha:reject-unknown');
 assert.equal(a[1].id, 'camp:alpha:reject-missing-required');
 assert.equal(a[2].id, 'camp:beta:reject-unknown');
 assert.equal(a[3].id, 'camp:beta:accept-empty');
 assert.equal(a[4].id, 'camp:gamma:reject-unknown');
 assert.equal(a[5].id, 'camp:gamma:reject-missing-required');
 // Every generated case is a declared plan case, never a result.
 for (const c of a) assert.equal(c.basis, 'declared');
});

test('generation refuses malformed descriptors', () => {
 assert.throws(() => generateCases({schema: 'x/1', id: 'camp', units: []}), /must not be empty/);
 assert.throws(() => generateCases({schema: 'x/1', id: 'camp', units: [{id: 'a', required: [], optional: []}, {id: 'a', required: [], optional: []}]}), /repeats unit/);
 assert.throws(() => generateCases({schema: 'x/1', id: 'camp', units: [{id: 'a', required: ['f'], optional: ['f']}]}), /both required and optional/);
 assert.throws(() => generateCases({schema: 'x/1', id: 'camp', units: [{id: 'a', required: []}]}), /missing the field optional/);
});

test('the scheduler orders stably and defers honestly under a budget', () => {
 const cases = [
  createTestCase(baseCase({id: 'c1', kind: 'unit'})),
  createTestCase(baseCase({id: 'c2', kind: 'integration'})),
  createTestCase(baseCase({id: 'c3', kind: 'unit'})),
 ];
 const cfg = createTestConfiguration({id: 'cfg', name: 'n', kinds: [], maxCases: 2, parallelism: 1, environment: 'e'});
 const plan = scheduleTestExecution([{id: 's', name: 's', caseIds: ['c1', 'c2', 'c3'], ordering: 'declaration'}], cfg, cases);
 assert.equal(plan.selectedCount, 2);
 assert.equal(plan.deferredCount, 1);
 assert.equal(plan.complete, false);
 assert.deepEqual(plan.selected, ['c1', 'c2']);
 assert.equal(plan.deferred[0].id, 'c3');
 assert.match(plan.deferred[0].reason, /budget of 2 cases/);
});

test('the scheduler filters by kind and refuses unknown case names', () => {
 const cases = [
  createTestCase(baseCase({id: 'c1', kind: 'unit'})),
  createTestCase(baseCase({id: 'c2', kind: 'integration'})),
 ];
 const cfg = createTestConfiguration({id: 'cfg', name: 'n', kinds: ['unit'], maxCases: 10, parallelism: 1, environment: 'e'});
 const plan = scheduleTestExecution([{id: 's', name: 's', caseIds: ['c1', 'c2'], ordering: 'declaration'}], cfg, cases);
 assert.deepEqual(plan.selected, ['c1']);
 assert.match(plan.deferred[0].reason, /kind integration is not selected/);
 assert.throws(() => scheduleTestExecution([{id: 's', name: 's', caseIds: ['ghost'], ordering: 'declaration'}], cfg, cases), /unknown case/);
});

test('summarisePlan counts declared cases, never results', () => {
 const summary = summarisePlan([
  baseCase({id: 'c1', kind: 'unit', basis: 'declared'}),
  baseCase({id: 'c2', kind: 'unit', basis: 'simulated'}),
  baseCase({id: 'c3', kind: 'integration'}),
 ]);
 assert.equal(summary.engine, TEST_ENGINE);
 assert.equal(summary.total, 3);
 assert.deepEqual(summary.byKind, {unit: 2, integration: 1});
 assert.deepEqual(summary.byBasis, {declared: 2, simulated: 1});
 assert.ok(Object.isFrozen(summary));
});

test('the published kind and basis vocabularies are frozen and honest', () => {
 assert.ok(Object.isFrozen(TEST_KINDS));
 assert.ok(Object.isFrozen(BASES));
 assert.ok(TEST_KINDS.includes('unit'));
 assert.ok(BASES.includes('measured') && BASES.includes('simulated') && BASES.includes('declared'));
});