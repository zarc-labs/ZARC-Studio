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

// Repo-relative .mjs paths quoted in the fixture are the modules it ships into the page. The
// first path segment is deliberately NOT restricted to a whitelist of top-level directories:
// a whitelist silently drops any module mounted from a directory nobody thought of, and a
// dropped module makes the closure check below pass vacuously — which is the exact failure mode
// this file exists to prevent. Anchored to the opening quote so the relative specifiers the
// fixtures rebind ('./errors.mjs', '../core/assistant-policy.mjs') are not mistaken for map
// entries — the first segment may not begin with a dot for exactly that reason; the closure walk
// reaches those through the imported module's own source.
const MAP_PATTERN = /['"]([A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9._-]+)+\.mjs)['"]/g;
// A module's own relative imports: from './x.mjs', from '../y/z.mjs', import './x.mjs'.
const IMPORT_PATTERN = /(?:from|import)\s*['"](\.{1,2}\/[^'"]+\.mjs)['"]/g;
// The same map entries as MAP_PATTERN, but keeping the VARIABLE each path is handed to. Both fixture
// shapes are covered: `'key':'path.mjs'` (assistant) and `'key': (ROOT / 'path.mjs').read_text(...)`
// (docking), which is why an optional `ROOT /` is allowed between the colon and the quoted path.
const MAP_ENTRY_PATTERN = /['"]([A-Za-z_$][\w$]*)['"]\s*:\s*\(?\s*(?:ROOT\s*\/\s*)?['"]([A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9._-]+)+\.mjs)['"]/g;
// Blob URLs the fixture creates, and the identifiers it revokes, in either shape the fixtures use:
// an `url(src)` helper over a JS arrow (assistant) or a direct URL.createObjectURL (docking).
// Declaration-anchored so an arrow parameter that *calls* createObjectURL (`s=>URL.createObjectURL(…)`)
// is not mistaken for a created URL.
const CREATED_PATTERN = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:url|URL\.createObjectURL)\(|,\s*([A-Za-z_$][\w$]*)\s*=\s*(?:url|URL\.createObjectURL)\(/g;
const REVOKED_DIRECT = /revokeObjectURL\(\s*([A-Za-z_$][\w$]*)\s*\)/g;
const REVOKED_LOOP = /for\s*\(\s*(?:const|let)\s+([\w$]+)\s+of\s*\[([^\]]*)\][^;]*revokeObjectURL\(\s*\1\s*\)/g;

const posix = (p) => p.split(sep).join('/');

async function readMap(text) {
  const paths = new Set();
  for (const m of text.matchAll(MAP_PATTERN)) paths.add(m[1]);
  assert.ok(paths.size >= 2, 'expected the fixture to carry at least two modules');
  const vars = new Map();
  for (const m of text.matchAll(MAP_ENTRY_PATTERN)) {
    if (!paths.has(m[2])) continue; // a path quoted outside the shipped map is prose, not a module
    if (!vars.has(m[2])) vars.set(m[2], new Set());
    vars.get(m[2]).add(m[1]);
  }
  // Every module the walk sees must be bound to a named variable. Without this, a path that arrives
  // only as a bare string would silently have no receiver to check and the per-module rule below
  // would be vacuous for exactly the module most likely to be new.
  assert.deepEqual([...paths].filter((p) => !vars.has(p)), [],
    'fixture ships modules whose source variable cannot be identified: '
    + [...paths].filter((p) => !vars.has(p)).join(', '));
  return vars;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const skipSpace = (s, i) => { while (i < s.length && /\s/.test(s[i])) i++; return i; };
// Balanced scan: i points at '(' and returns the index just past its match.
function matchParen(s, i) {
  let depth = 0;
  for (; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0) return i + 1;
  }
  return -1;
}

// Every replace() argument applied to a variable, following `.replace(...)` chains call by call so a
// specifier rebound in the third link of a chain is still attributed to the module that owns it.
function rebindSpecifiers(text, receiver) {
  const args = [];
  const head = new RegExp(`\\b${escapeRe(receiver)}\\s*\\.replace\\(`, 'g');
  for (const m of text.matchAll(head)) {
    let i = m.index + m[0].length - 1;
    while (i >= 0 && i < text.length) {
      const end = matchParen(text, i);
      if (end < 0) break;
      args.push(text.slice(i + 1, end - 1));
      i = skipSpace(text, end);
      i = text.startsWith('.replace(', i) ? i + '.replace('.length - 1 : -1;
    }
  }
  return args;
}

function rebindTargets(text, specifier, receivers) {
  // The fixtures rebind with String.prototype.replace on the specifier, quoted as a JS
  // string literal and in one fixture additionally wrapped in the quotes of the import it
  // replaces ("'./x.mjs'"), so the search is inside the argument text and keeps both shapes.
  // What the receiver is now pinned to is the module the specifier belongs to: an earlier
  // version of this file deliberately allowed a rebind anywhere in the fixture, and that
  // allowance cost a Chromium-only failure — after the i18n family was flattened,
  // studio/i18n-en.mjs imported './i18n-registry.mjs' while the fixture rebound that string
  // only for studio/i18n.mjs, so the graph stayed closed, every specifier appeared rebound,
  // and the page still died on an unresolvable relative specifier in a null blob base.
  return [...receivers].some((v) => rebindSpecifiers(text, v).some((arg) => arg.includes(specifier)));
}

for (const {name, file} of FIXTURES) {
  test(`${name} rebinds every relative import in its module graph`, async () => {
    const text = await readFile(join(ROOT, file), 'utf8');
    const mapped = await readMap(text);
    const failures = [];
    for (const path of mapped.keys()) {
      const source = await readFile(join(ROOT, path), 'utf8');
      for (const m of source.matchAll(IMPORT_PATTERN)) {
        const specifier = m[1];
        const dep = posix(relative(ROOT, resolve(dirname(join(ROOT, path)), specifier)));
        if (!mapped.has(dep)) failures.push(`${path} imports ${specifier} -> ${dep}, which the fixture does not ship`);
        else if (!rebindTargets(text, specifier, mapped.get(path)))
          failures.push(`${path} imports ${specifier}, which the fixture never rebinds on that module's `
            + `own source variable (${[...mapped.get(path)].join(', ')})`);
      }
    }
    assert.deepEqual(failures, [], `unrebound blob-URL module graph:\n${failures.join('\n')}`);
  });
}

// 24c0552e had to extend the revoke list when it extended the graph, and nothing pinned that the
// two stayed in step. A leaked blob URL survives the about:blank document, so the leak is invisible
// to the fixture's own assertions and only shows up as a page that keeps holding module source.
for (const {name, file} of FIXTURES) {
  test(`${name} revokes every blob URL it creates`, async () => {
    const text = await readFile(join(ROOT, file), 'utf8');
    const created = new Set();
    for (const m of text.matchAll(CREATED_PATTERN)) created.add(m[1] ?? m[2]);
    assert.ok(created.size >= 2, `expected the fixture to create at least two blob URLs, found ${created.size}`);
    const revoked = new Set();
    const loopVars = new Set();
    for (const m of text.matchAll(REVOKED_LOOP)) {
      loopVars.add(m[1]);
      for (const id of m[2].split(',')) if (id.trim()) revoked.add(id.trim());
    }
    for (const m of text.matchAll(REVOKED_DIRECT)) if (!loopVars.has(m[1])) revoked.add(m[1]);
    assert.deepEqual([...created].filter((id) => !revoked.has(id)), [],
      `blob URLs created but never revoked: ${[...created].filter((id) => !revoked.has(id)).join(', ')}`);
  });
}
