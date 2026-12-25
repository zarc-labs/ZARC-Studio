// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Guards the blob-URL Chromium fixtures (tests/assistant-browser-fixture.py,
// tests/nested-docking-browser-test.py). Those fixtures never navigate and never
// fetch: the document is about:blank, its origin is opaque, so every blob URL is
// blob:null/<uuid> and a blob base is not hierarchical. Any relative import
// specifier left unrebound therefore fails to resolve at load time. That coupling
// is invisible to the module graph itself, and it has broken the standalone Python
// regression job twice: ab649670 added ./assistant-policy.mjs to
// core/assistant-engineering.mjs, and 2ac0808e added ./contracts.mjs to
// core/assistant-policy.mjs (whose own ./errors.mjs import then joined the graph).
// Both failures were only visible on a job that requires Chromium, which no
// developer host runs by default. This file is the part of the invariant that IS
// provable without a browser: the fixture's source map must be closed under
// relative imports, and every relative specifier it depends on must be rebound.
// It does NOT assert that the fixture passes in Chromium; the standalone-python-
// regressions job owns that.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {dirname,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Named cases, not a template over paths: evidence/test-manifest.json publishes the literal title
// string it finds in the source, so a `${fixture}` placeholder would ship unexpanded.
const FIXTURES = [
  {name: 'the isolated assistant Chromium fixture', file: 'tests/assistant-browser-fixture.py'},
  {name: 'the UI-040 nested-docking Chromium fixture', file: 'tests/nested-docking-browser-test.py'},
];

// Repo-relative .mjs paths quoted in the fixture are the modules it ships into the page.
const MAP_PATTERN = /['"]((?:core|studio|domain|lib)\/[A-Za-z0-9._/-]+\.mjs)['"]/g;
// A module's own relative imports: from './x.mjs', from '../y/z.mjs', import './x.mjs'.
const IMPORT_PATTERN = /(?:from|import)\s*['"](\.{1,2}\/[^'"]+\.mjs)['"]/g;

const posix = (p) => p.split(sep).join('/');

async function readMap(text) {
  const paths = new Set();
  for (const m of text.matchAll(MAP_PATTERN)) paths.add(m[1]);
  assert.ok(paths.size >= 2, 'expected the fixture to carry at least two modules');
  return paths;
}

function rebindTargets(text, specifier) {
  // The fixtures rebind with String.prototype.replace on the specifier, quoted as a JS
  // string literal and in one fixture additionally wrapped in the quotes of the import it
  // replaces ("'./x.mjs'"). Matching anywhere inside the replace() argument keeps both
  // shapes; what this deliberately does NOT try to prove is that the rebind sits in the
  // expression for the right module — the historical failure was a specifier never
  // rebound at all, and a misfiled rebind still fails the Chromium job, not this gate.
  const bare = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`replace\\([^)]*${bare}`, 'g').test(text);
}

for (const {name, file} of FIXTURES) {
  test(`${name} rebinds every relative import in its module graph`, async () => {
    const text = await readFile(join(ROOT, file), 'utf8');
    const mapped = await readMap(text);
    const failures = [];
    for (const path of mapped) {
      const source = await readFile(join(ROOT, path), 'utf8');
      for (const m of source.matchAll(IMPORT_PATTERN)) {
        const specifier = m[1];
        const dep = posix(relative(ROOT, resolve(dirname(join(ROOT, path)), specifier)));
        if (!mapped.has(dep)) failures.push(`${path} imports ${specifier} -> ${dep}, which the fixture does not ship`);
        else if (!rebindTargets(text, specifier)) failures.push(`${path} imports ${specifier}, which the fixture never rebinds`);
      }
    }
    assert.deepEqual(failures, [], `unrebound blob-URL module graph:\n${failures.join('\n')}`);
  });
}
