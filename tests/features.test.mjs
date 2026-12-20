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
const run = (root, ...args) => spawnSync(python, [join(repo, 'tools/features.py'), ...args], {
  cwd: repo, encoding: 'utf8', env: { ...process.env, ZARC_STUDIO_FEATURES_ROOT: root },
});
const copyRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'zarc-features-'));
  for (const path of ['requirements', 'tests', 'docs']) cpSync(join(repo, path), join(root, path), { recursive: true });
  return root;
};
const readFeatures = root => JSON.parse(readFileSync(join(root, 'requirements/features.json'), 'utf8'));
const writeFeatures = (root, document) =>
  writeFileSync(join(root, 'requirements/features.json'), JSON.stringify(document, null, 2) + '\n');

test('self-test rejects every mutation class', () => {
  const result = run(repo, '--self-test');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^\d+ negative cases rejected$/m);
});

test('the feature specification and matrix agree with this repository', () => {
  const result = run(repo);
  assert.equal(result.status, 0, result.stderr);
  // Both counts are read back from the controlled registers instead of being
  // typed here, so the assertion checks the tool against the register rather
  // than against a number that goes stale whenever a feature is added.
  const featureCount = readFeatures(repo).features.length;
  const register = JSON.parse(readFileSync(join(repo, 'requirements/register.json'), 'utf8'));
  assert.match(result.stdout, new RegExp(`^${featureCount} features \\(`));
  assert.match(result.stdout, new RegExp(`${register.requirements.length} requirements in the matrix`));
  assert.match(result.stdout, /publication consistent/);
});

test('a feature linking an unknown requirement is rejected', () => {
  const root = copyRoot();
  const document = readFeatures(root);
  document.features[0].requirements = ['STU-GOV-999'];
  writeFeatures(root, document);
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /links unknown requirement STU-GOV-999/);
});

test('a TESTED feature without a test is rejected', () => {
  const root = copyRoot();
  const document = readFeatures(root);
  // The rule only applies to a feature declared TESTED, so the fixture has to
  // create that state rather than assume the first register entry holds it.
  document.features[0].state = 'TESTED';
  document.features[0].tests = [];
  writeFeatures(root, document);
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /TESTED without a test/);
});

test('a proposed feature that claims executed tests is rejected', () => {
  const root = copyRoot();
  const document = readFeatures(root);
  document.features[0].state = 'PROPOSED';
  writeFeatures(root, document);
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /PROPOSED but names executed tests/);
});

test('a hand-edited matrix is rejected as stale', () => {
  const root = copyRoot();
  writeFileSync(join(root, 'docs/features.md'), readFileSync(join(root, 'docs/features.md'), 'utf8') + '\nhand edit\n');
  const result = run(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /stale/);
});
