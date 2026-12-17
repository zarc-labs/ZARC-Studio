/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
// PER-003: startup budget derivation logic and campaign (owner decision 9).
// Every limit is a PROPOSAL until owner product acceptance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveStartupBudget, percentile, runStartupBudgetCampaign, STARTUP_BUDGET_LIMITS } from '../tools/startup-budgets.mjs';

test('PER-003 deriveStartupBudget computes p50/p95/max and a proposed limit', () => {
  const budget = deriveStartupBudget({ name: 'fixture', samples: [10, 20, 30, 40, 50], margin: 2 });
  assert.equal(budget.measured.p50Ms, 30);
  assert.equal(budget.measured.p95Ms, 50);
  assert.equal(budget.measured.maxMs, 50);
  assert.equal(budget.proposedLimitMs, 100);
  assert.equal(budget.status, 'PROPOSAL');
  assert.match(budget.label, /proposal until owner product acceptance/);
  assert.equal(budget.basis, 'measured-in-this-environment');
});

test('PER-003 percentile matches the shared harness semantics', () => {
  const sorted = [1, 2, 3, 4];
  assert.equal(percentile(sorted, 0.5), 2);
  assert.equal(percentile(sorted, 0.95), 4);
});

test('PER-003 derivation refuses invalid inputs with stated reasons', () => {
  assert.throws(() => deriveStartupBudget({ name: '', samples: [1] }), /family name/);
  assert.throws(() => deriveStartupBudget({ name: 'x', samples: [] }), /Sample count/);
  assert.throws(() => deriveStartupBudget({ name: 'x', samples: [-1] }), /non-negative/);
  assert.throws(() => deriveStartupBudget({ name: 'x', samples: [Number.NaN] }), /non-negative/);
  assert.throws(() => deriveStartupBudget({ name: 'x', samples: [1], margin: 0 }), /Margin/);
  assert.throws(() => deriveStartupBudget({ name: 'x', samples: Array.from({ length: 65 }, () => 1) }), /Sample count/);
});

test('PER-003 campaign records measured families and honest proposal labels', async () => {
  const report = await runStartupBudgetCampaign({ repetitions: 1, margin: 1.5, browser: false });
  assert.equal(report.schema, 'zarc-studio.startup-budgets/1');
  assert.equal(report.status, 'PROPOSAL');
  assert.match(report.label, /proposals until owner product acceptance/i);
  const names = report.families.map(family => family.name);
  assert.ok(names.includes('project-load-parse'));
  assert.ok(names.includes('measurement-catalog-startup'));
  for (const family of report.families) {
    assert.equal(family.status, 'PROPOSAL');
    assert.ok(family.measured.p95Ms >= family.measured.p50Ms);
    assert.ok(family.proposedLimitMs >= family.measured.p95Ms);
  }
  assert.match(report.limitations.join(' '), /Playwright/);
});