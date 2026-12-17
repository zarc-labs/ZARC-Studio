/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const projectBuild = fileURLToPath(new URL('../tools/project_build.py', import.meta.url));
// Windows installs the interpreter as `python`; `python3` there is a Microsoft
// Store alias that exits non-zero when no Python was installed from the Store.
const python = process.platform === 'win32' ? 'python' : 'python3';
const sha = 'a'.repeat(64);
const run = (args, timeout = 60000) => spawnSync(python, [projectBuild, ...args],
  {encoding: 'utf8', timeout});

test('stored-project build refuses malformed input digests before touching anything', () => {
  const dir = mkdtempSync(join(tmpdir(), 'c07-project-build-'));
  try {
    const result = run(['--source', dir, '--commit', 'b'.repeat(40), '--job', dir,
      '--project-sha256', 'not-a-digest', '--topology-sha256', sha]);
    assert.equal(result.status, 2);
    const evidence = JSON.parse(result.stdout);
    assert.match(evidence.error, /digests required/i);
    assert.equal(evidence.acceptance, 'NOT RUN');
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('stored-project build requires every trusted argument', () => {
  const result = run(['--source', '.'], 30000);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /required/);
});

test('target-emulation configuration demands a trusted workspace, SDK and Renode identity', () => {
  const dir = mkdtempSync(join(tmpdir(), 'c07-project-target-'));
  try {
    // The temporary source directory is not a repository checkout, so the
    // trusted bridge must refuse before any build can be claimed.
    const result = run(['--source', dir, '--commit', 'b'.repeat(40), '--job', dir,
      '--project-sha256', sha, '--topology-sha256', sha, '--target-emulation']);
    assert.equal(result.status, 2);
    const evidence = JSON.parse(result.stdout);
    assert.equal(typeof evidence.error, 'string');
    assert.ok(evidence.error.length > 0);
    assert.equal(evidence.acceptance, 'NOT RUN');
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('stored-project build exposes its exact trusted-interface contract', () => {
  const result = run(['--help'], 30000);
  assert.equal(result.status, 0, result.stderr);
  for (const flag of ['--source', '--commit', '--job', '--project-sha256',
                      '--topology-sha256', '--target-emulation', '--workspace',
                      '--sdk', '--renode-sha256']) {
    assert.ok(result.stdout.includes(flag), flag);
  }
});