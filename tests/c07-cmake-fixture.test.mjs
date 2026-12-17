/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const buildTool = fileURLToPath(new URL('../tools/source_build.py', import.meta.url));
// Windows installs the interpreter as `python`; `python3` there is a Microsoft
// Store alias that exits non-zero when no Python was installed from the Store.
const python = process.platform === 'win32' ? 'python' : 'python3';
const run = (args, timeout = 30000) => spawnSync(python, [buildTool, ...args],
  {encoding: 'utf8', timeout});
const hex = value => assert.match(value, /^[a-f0-9]{64}$/);

test('toolchain discovery reports availability and best-effort versions', () => {
  const discovery = run(['discover'], 60000);
  assert.equal(discovery.status, 0, discovery.stderr);
  const tools = JSON.parse(discovery.stdout);
  for (const key of ['gcc', 'clang', 'cmake', 'ninja', 'west', 'gdb']) {
    assert.equal(typeof tools[key].available, 'boolean');
    if (tools[key].available) assert.equal(typeof tools[key].executable, 'string');
    assert.ok(tools[key].version === null || typeof tools[key].version === 'string');
  }
  if (tools.gcc.available) assert.match(tools.gcc.version ?? '', /gcc/i);
  if (tools.cmake.available) assert.match(tools.cmake.version ?? '', /cmake/i);
});

test('CMake fixture builds refuse to run without explicit local authorization', () => {
  const denied = run(['cmake-fixture', '--compiler', 'gcc', '--variant', 'release']);
  assert.notEqual(denied.status, 0);
  const deniedJobs = run(['cmake-fixture', '--compiler', 'gcc', '--variant', 'release',
    '--jobs', '0', '--authorize-local-compiler']);
  assert.notEqual(deniedJobs.status, 0);
  assert.match(deniedJobs.stderr, /job count/i);
});

test('available CMake host produces a bounded parallel fixed-fixture build', t => {
  const discovery = run(['discover'], 60000);
  assert.equal(discovery.status, 0, discovery.stderr);
  const tools = JSON.parse(discovery.stdout);
  const compiler = tools.gcc.available ? 'gcc' : tools.clang.available ? 'clang' : null;
  if (!compiler || !tools.cmake.available) {
    t.skip(`CMake fixture needs installed cmake${tools.cmake.available ? '' : ' (missing cmake)'} and a host C compiler${compiler ? '' : ' (missing gcc/clang)'}`);
    return;
  }
  const result = run(['cmake-fixture', '--compiler', compiler, '--variant', 'release',
    '--jobs', '2', '--authorize-local-compiler'], 150000);
  assert.equal(result.status, 0, result.stderr);
  const evidence = JSON.parse(result.stdout);
  assert.equal(evidence.schema, 1);
  assert.equal(evidence.profile, 'fixed-synthetic-cmake-object');
  assert.equal(evidence.variant, 'release');
  assert.equal(evidence.buildType, 'Release');
  assert.equal(evidence.jobs, 2);
  assert.ok(['Ninja', 'MinGW Makefiles', 'Unix Makefiles'].includes(evidence.generator));
  assert.match(evidence.cmakeVersion ?? '', /cmake/i);
  assert.match(evidence.compilerVersion ?? '', new RegExp(compiler, 'i'));
  hex(evidence.artifactSha256);
  hex(evidence.sourceSha256);
  hex(evidence.cmakeListsSha256);
  hex(evidence.buildLogSha256);
  assert.ok(evidence.artifactBytes > 0 && evidence.artifactBytes <= 1024 * 1024);
  assert.equal(evidence.acceptance, 'NOT RUN');
  assert.equal(evidence.physicalHardware, false);
});

test('CMake rebuild comparison measures actual object hashes honestly', t => {
  const discovery = run(['discover'], 60000);
  assert.equal(discovery.status, 0, discovery.stderr);
  const tools = JSON.parse(discovery.stdout);
  const compiler = tools.gcc.available ? 'gcc' : tools.clang.available ? 'clang' : null;
  if (!compiler || !tools.cmake.available) {
    t.skip('CMake rebuild needs installed cmake and a host C compiler');
    return;
  }
  const result = run(['verify-cmake-fixture', '--compiler', compiler, '--variant', 'release',
    '--jobs', '1', '--authorize-local-compiler'], 300000);
  assert.equal(result.status, 0, result.stderr);
  const data = JSON.parse(result.stdout);
  assert.equal(data.profile, 'fixed-synthetic-cmake-rebuild');
  assert.equal(data.identicalObject, data.first.artifactSha256 === data.second.artifactSha256);
  assert.equal(data.acceptance, 'NOT RUN');
});