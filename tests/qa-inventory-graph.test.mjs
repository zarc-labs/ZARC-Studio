// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* tools/qa-browser-controls.mjs is the control-wiring inventory that lab-browser.yml runs. It used
   to read a hand-written list of nine modules, so a control wired in any module added afterwards
   looked unreferenced and the gate failed for the inventory's own drift rather than for a defect.
   The scanned set is now the module graph index.html actually loads. These tests pin both halves:
   the real page inventories clean, and a graph that does not resolve fails closed instead of
   quietly scanning less. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

// Repo root from this module's URL, not the CWD (tests/ci-zarc-checkout-shared.test.mjs
// convention): the suite must pass when run from any working directory.
const repo = fileURLToPath(new URL('..', import.meta.url));
/* --inventory keeps the run static; without it the tool also launches the browser smoke, which
   belongs to the browser gate and needs a served page. */
const run = (cwd) => spawnSync(process.execPath, [join(repo, 'tools', 'qa-browser-controls.mjs'), '--inventory'],
  {cwd, encoding: 'utf8'});

test('the real page inventories clean through the graph it loads', () => {
  const result = run(repo);
  assert.equal(result.status, 0, result.stderr);
  const inventory = JSON.parse(result.stdout);
  const declared = [...readFileSync(join(repo, 'index.html'), 'utf8')
    .matchAll(/<script\b[^>]*\bsrc="([^"]+\.mjs)"/g)].map(match => match[1]);
  assert.deepEqual(inventory.entryScripts, declared, 'the inventory must follow the page, not a list');
  assert.ok(inventory.modules >= declared.length, 'imports narrower than the entry scripts are not a graph');
  assert.equal(inventory.modulePaths.length, inventory.modules);
  assert.equal(new Set(inventory.modulePaths).size, inventory.modules);
  assert.ok(inventory.modulePaths.includes('studio/collaboration-launch.mjs'));
  assert.deepEqual(inventory.missing, []);
  assert.equal(inventory.controls.filter(control => control.kind === 'button' && !control.literalReference).length, 0);
});

test('a control wired outside the historical nine modules is still found', () => {
  const controls = JSON.parse(run(repo).stdout).controls;
  const prepare = controls.find(control => control.id === 'collaborationPrepare');
  assert.ok(prepare, 'the collaboration launcher control is missing from the page');
  assert.equal(prepare.kind, 'button');
  assert.equal(prepare.literalReference, true,
    'studio/collaboration-launch.mjs is loaded by index.html, so its control is wired');
});

/* The tool reads index.html from its working directory, so a synthetic tree exercises the walk
   without touching the page. Each fixture must fail: an unresolvable import or an empty scan is a
   blind inventory, and a blind inventory that reports success is worse than one that stops. */
const fixture = (files) => {
  const dir = mkdtempSync(join(tmpdir(), 'qa-graph-'));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
};

test('an import the page graph cannot resolve stops the inventory', () => {
  const dir = fixture({'index.html': '<button id="go"></button><script type="module" src="a.mjs"></script>',
    'a.mjs': "import './gone.mjs'; const el = document.getElementById('go');"});
  try {
    const result = run(dir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /module in the page graph is absent: gone\.mjs/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('a page with no module scripts is reported as a blind inventory', () => {
  const dir = fixture({'index.html': '<button id="go"></button><script src="legacy.js"></script>'});
  try {
    const result = run(dir);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /no module scripts/);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

// Construct the synthetic modules explicitly; these are not dependencies of this test file.
const fixtureImport = name => ['import', JSON.stringify('./' + name)].join(' ') + ';';

test('transitive and shared relative imports are traversed exactly once', () => {
  const dir = fixture({
    'index.html': '<button id="go"></button><script src="a.mjs" type="module"></script><script src="classic.mjs"></script>',
    'a.mjs': [fixtureImport('b.mjs'), fixtureImport('c.mjs')].join('\n'),
    'b.mjs': fixtureImport('c.mjs'),
    'c.mjs': fixtureImport('a.mjs') + "\nconst el = document.getElementById('go');",
  });
  try {
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    const inventory = JSON.parse(result.stdout);
    assert.deepEqual(inventory.entryScripts, ['a.mjs']);
    assert.deepEqual(inventory.modulePaths, ['a.mjs','b.mjs','c.mjs']);
    assert.equal(inventory.modules, 3);
    assert.equal(inventory.controls[0].literalReference, true);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
