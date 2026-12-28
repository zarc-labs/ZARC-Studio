// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const python = process.platform === 'win32' ? 'python' : 'python3';
// Repo root from this module's URL, not the CWD (tests/ci-zarc-checkout-shared.test.mjs
// convention): the suite must pass when run from any working directory.
const repo = fileURLToPath(new URL('..', import.meta.url));
const run = (root, ...args) => spawnSync(python, [join(repo, 'tools/benchmark.py'), ...args], {
  cwd: repo, encoding: 'utf8', env: { ...process.env, ZARC_STUDIO_BENCHMARK_ROOT: root },
});
const copyRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'zarc-benchmark-'));
  for (const path of ['requirements', 'docs']) cpSync(join(repo, path), join(root, path), { recursive: true });
  return root;
};
const readBenchmark = root => JSON.parse(readFileSync(join(root, 'requirements/benchmark.json'), 'utf8'));
const writeBenchmark = (root, document) =>
  writeFileSync(join(root, 'requirements/benchmark.json'), JSON.stringify(document, null, 2) + '\n');

test('self-test rejects every mutation class', () => {
  const result = run(repo, '--self-test');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^\d+ negative cases rejected$/m);
});

test('the register and publication agree with this repository', () => {
  const result = run(repo);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /26 families/);
  assert.match(result.stdout, /6 targets/);
  assert.match(result.stdout, /publication consistent/);
});

test('a target linking an unknown requirement is rejected', () => {
  const root = copyRoot();
  const document = readBenchmark(root);
  document.targets[0].requirement = 'STU-GOV-999';
  writeBenchmark(root, document);
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /links unknown requirement STU-GOV-999/);
});

test('a claim citing a source that does not exist is rejected', () => {
  const root = copyRoot();
  const document = readBenchmark(root);
  document.families[0].capabilities[0].source = 9;
  writeBenchmark(root, document);
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /source that does not exist/);
});

test('an evaluated family without a Studio gap is rejected', () => {
  const root = copyRoot();
  const document = readBenchmark(root);
  document.families[0].studio_gap = [];
  writeBenchmark(root, document);
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /without a Studio gap/);
});

test('an unevaluated family that carries claims is rejected', () => {
  const root = copyRoot();
  const document = readBenchmark(root);
  document.families[0].state = 'NOT_EVALUATED';
  delete document.families[0].pending;
  writeBenchmark(root, document);
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /carries claims/);
});

test('a measured target must name a check that exists', () => {
  const root = copyRoot();
  const document = readBenchmark(root);
  Object.assign(document.targets[1], {
    status: 'measured', current: '11 of 11 views labelled', blocker: null,
    measured_by: 'tests/never-existed.test.mjs: no such leg', at_revision: 'e9926e1e',
    run: 52232055259, measured_on: '2026-12-28',
  });
  writeBenchmark(root, document);
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /names a check that does not exist/);
});

test('a measured target without a pinned revision or run is rejected', () => {
  for (const [field, needle] of [['at_revision', /does not pin the revision/], ['run', /no Actions run id/],
                                 ['measured_on', /no ISO date/]]) {
    const root = copyRoot();
    const document = readBenchmark(root);
    Object.assign(document.targets[1], {
      status: 'measured', current: '11 of 11 views labelled', blocker: null,
      measured_by: 'tests/next-studio.test.mjs: every view states its provenance class as text in the served page',
      at_revision: 'e9926e1e', run: 52232055259, measured_on: '2026-12-28',
    });
    delete document.targets[1][field];
    writeBenchmark(root, document);
    const result = run(root);
    assert.notEqual(result.status, 0, `dropping ${field} was accepted`);
    assert.match(result.stderr, needle);
  }
});

test('an unmeasured target must state what is missing', () => {
  const root = copyRoot();
  const document = readBenchmark(root);
  document.targets[4].blocker = '';
  writeBenchmark(root, document);
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /T5 is unmeasured without naming the blocker/);
});

test('the published evidence lines are the register own words', () => {
  const result = run(repo);
  assert.equal(result.status, 0, result.stderr);
  const document = readBenchmark(repo);
  const publication = readFileSync(join(repo, 'docs/competitive-benchmark.md'), 'utf8');
  for (const target of document.targets) {
    const evidence = target.status === 'measured'
      ? `${target['current']}` : `not measured — ${target.blocker}`;
    assert.ok(publication.includes(`${target.id}: ${evidence}`),
      `${target.id} states no ${target.status} evidence in the publication`);
  }
});

test('a hand-edited benchmark report is rejected as stale', () => {
  const root = copyRoot();
  writeFileSync(join(root, 'docs/competitive-benchmark.md'),
    readFileSync(join(root, 'docs/competitive-benchmark.md'), 'utf8') + '\nhand edit\n');
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /stale/);
});
