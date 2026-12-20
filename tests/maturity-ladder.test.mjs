// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const python = process.platform === 'win32' ? 'python' : 'python3';
// Repo root from this module's URL, not the CWD (tests/ci-zarc-checkout-shared.test.mjs
// convention): the suite must pass when run from any working directory.
const repo = fileURLToPath(new URL('..', import.meta.url));
const run = (root, ...args) => spawnSync(python, [join(repo, 'tools/maturity.py'), ...args], {
  cwd: repo, encoding: 'utf8', env: { ...process.env, ZARC_STUDIO_MATURITY_ROOT: root },
});
const temporary = [];
after(() => { for (const root of temporary) rmSync(root, { recursive: true, force: true }); });
const copyRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'zarc-maturity-'));
  temporary.push(root);
  for (const path of ['requirements', 'docs']) cpSync(join(repo, path), join(root, path), { recursive: true });
  // The build-artifact linkage wave (closure W8, S63-27) reads the committed
  // SDK manifest when present; copy it so the copied root reproduces the
  // repository's published chain exactly.
  if (existsSync(join(repo, 'sdk', 'sdk-manifest.json'))) cpSync(join(repo, 'sdk'), join(root, 'sdk'), { recursive: true });
  const evidence = JSON.parse(readFileSync(join(repo, 'requirements/evidence.json'), 'utf8'));
  for (const record of evidence.records) for (const path of Object.keys(record.source.files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    cpSync(join(repo, path), join(root, path));
  }
  return root;
};

test('the maturity self-test rejects every inflation class', () => {
  const result = run(repo, '--self-test');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /self-test cases enforced; maturity ladder rejects inflation/);
});

test('the ladder assessment and its publications agree with this repository', () => {
  const result = run(repo);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /chain and publications consistent/);
  const ladder = JSON.parse(readFileSync(join(repo, 'docs/maturity-ladder.json'), 'utf8'));
  const trace = JSON.parse(readFileSync(join(repo, 'requirements/trace.json'), 'utf8'));
  const register = JSON.parse(readFileSync(join(repo, 'requirements/register.json'), 'utf8'));
  const evidence = new Map(trace.records.map(record => [record.requirement_id, record.evidence]));
  assert.equal(ladder.summary.total, register.requirements.length);
  // L5 is exactly the recorded INTERNAL TEST evidence; nothing else may reach it.
  const tested = trace.records.filter(record => record.evidence === 'INTERNAL TEST').length;
  assert.equal(ladder.summary.level_counts.L5, tested);
  for (const entry of ladder.requirements) {
    assert.ok(entry.level >= 1 && entry.level <= 5, `${entry.id} level out of bounds`);
    if (evidence.get(entry.id) === 'INTERNAL REVIEW') {
      assert.ok(entry.level < 5, `${entry.id}: manual review reached L5`);
    }
    // The chain never fabricates: architecture and release decision links do
    // not exist anywhere in this repository. Build artifact linkage is
    // candidate-only (closure W8, S63-27): CANDIDATE_TRACE derives from the
    // committed SDK manifest and proves no build; LINKED would require a
    // signed build artifact, which does not exist, so it stays refused.
    assert.equal(entry.chain.architecture, 'MISSING');
    assert.ok(entry.chain.build_artifact === 'MISSING' || entry.chain.build_artifact === 'CANDIDATE_TRACE',
      `${entry.id}: build artifact linkage must stay candidate or missing`);
    assert.notEqual(entry.chain.build_artifact, 'LINKED');
    assert.equal(entry.chain.release_decision, 'MISSING');
    assert.equal(entry.chain.requirement, 'LINKED');
  }
});

test('a hand-edited ladder publication is rejected as stale', () => {
  const root = copyRoot();
  const publication = join(root, 'docs/maturity-ladder.md');
  writeFileSync(publication, readFileSync(publication, 'utf8') + '\nhand edit\n');
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /stale/);
});

test('generating inside a copied root rewrites a stale publication', () => {
  const root = copyRoot();
  const publication = join(root, 'docs/maturity-ladder.md');
  writeFileSync(publication, readFileSync(publication, 'utf8') + '\nhand edit\n');
  const generated = run(root, '--generate');
  assert.equal(generated.status, 0, generated.stderr);
  const validated = run(root);
  assert.equal(validated.status, 0, validated.stderr);
  assert.match(validated.stdout, /chain and publications consistent/);
});

test('duplicate trace identities and missing bound evidence are rejected', () => {
  const root = copyRoot();
  const path = join(root, 'requirements/trace.json');
  const trace = JSON.parse(readFileSync(path, 'utf8'));
  trace.records.push(trace.records[0]);
  writeFileSync(path, JSON.stringify(trace));
  assert.notEqual(run(root, '--generate').status, 0);
  trace.records.pop();
  writeFileSync(path, JSON.stringify(trace));
  const evidencePath = join(root, 'requirements/evidence.json');
  const evidence = JSON.parse(readFileSync(evidencePath, 'utf8'));
  evidence.records = evidence.records.filter(record => record.kind !== 'internal-test');
  writeFileSync(evidencePath, JSON.stringify(evidence));
  assert.notEqual(run(root, '--generate').status, 0);
});
