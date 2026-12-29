// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S2::S2-007 — the shell ships unbundled, and the four entry module scripts sit at the END of a
   ~159 KB document (measured 2026-12-29: 162,789 bytes; the entry count and the size both moved when
   studio/bus-campaign.mjs became a shell entry, and this sentence is a claim about both). Without hints
   the browser cannot discover module number 92 until the document has
   parsed and every import depth above it has round-tripped, which is what the register measured as a
   waterfall that starts at 548 ms. The remedy the register names first is modulepreload hints for the
   eager set; a hint list that is hand-maintained rots within one commit, so this pins it to the graph
   the code actually declares.

   The assertions are bidirectional on purpose: a module the shell imports statically with no hint is a
   regression of this row, and a hint for a module nothing imports is dead weight in front of every
   load. Neither direction may be satisfied by deleting the other side. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {dirname, resolve, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const html = readFileSync(ROOT + '/index.html', 'utf8');
const relOf = (f) => relative(ROOT, f).split('\\').join('/');
const IMPORTS = /(?:^|\n)\s*(?:import|export)[^;'"]*?from\s*['"]([^'"]+)['"]/g;
function deps(file) {
  const out = new Set();
  for (const m of readFileSync(file, 'utf8').matchAll(IMPORTS)) {
    const p = resolve(dirname(file), m[1]);
    if (existsSync(p) && statSync(p).isFile()) out.add(p);
  }
  return out;
}
const entries = [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => m[1]);
assert.deepEqual(entries, ['studio/app.mjs', 'studio/collaboration-launch.mjs', 'studio/oaif-review-panel.mjs',
  'studio/bus-campaign.mjs', 'studio/vehicle-live.mjs'],
  'the shell entry set changed; the hint closure has to be re-read from it');
function closure(entry) {
  const seen = new Set(), stack = [resolve(ROOT, entry)];
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    for (const d of deps(f)) if (!seen.has(d)) stack.push(d);
  }
  seen.delete(resolve(ROOT, entry));
  return [...seen].map(relOf);
}
const eager = new Set();
for (const e of entries) for (const f of closure(e)) eager.add(f);
const hints = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);

test('the preload hints are exactly the statically imported module closure', () => {
  assert.ok(hints.length > 40, 'the shell must actually carry hints, got ' + hints.length);
  const missing = [...eager].filter((f) => !hints.includes(f)).sort();
  const stale = hints.filter((h) => !eager.has(h)).sort();
  assert.deepEqual(missing, [], 'modules the shell imports eagerly with no hint: ' + missing.join(', '));
  assert.deepEqual(stale, [], 'hints for modules nothing imports: ' + stale.join(', '));
  assert.equal(new Set(hints).size, hints.length, 'a duplicated hint fetches nothing twice and hides drift');
});

test('every hint resolves on disk and stays inside the document origin', () => {
  for (const h of hints) {
    assert.ok(!/^([a-z]+:)?\/\//i.test(h) && !h.startsWith('data:'), h + ': hints must be same-origin');
    assert.ok(!/[\s"']/.test(h), h + ': hint href needs no escaping, so it cannot smuggle an attribute');
    assert.equal(existsSync(resolve(ROOT, h)), true, h + ': hint points at a module that is not in the tree');
  }
});

test('the hints are parsed before the entry scripts they cover', () => {
  const headEnd = html.indexOf('</head>');
  const firstScript = html.indexOf('<script type="module"');
  assert.ok(headEnd > 0 && firstScript > headEnd, 'the entry scripts load at the end of the document');
  const lastHint = html.lastIndexOf('<link rel="modulepreload"');
  assert.ok(lastHint > 0 && lastHint < headEnd,
    'a hint after the body would be discovered too late to shorten the cascade');
  /* The three style sheets keep their order: hints must not delay first paint. */
  const css = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(css, ['lab/design-tokens.css', 'studio/style.css', 'studio/nested-docking.css', 'studio/vehicle-live.css']);
});

test('the hint set is recorded so its cost is visible, not assumed away', () => {
  /* This row is closed as PARTIAL in the lane manifest: on this host the hints moved the cold
     studio-interactive-ready mark only slightly, because a loopback server has no round trip to
     remove. The count of resources fetched before the mark is what the acceptance cares about, and
     that is a property of the unbundled graph, not of the hints. Pin the honest shape: the eager
     closure is large, so the "<40 resources" limb needs the S1-015 split, not a hint edit. */
  assert.ok(eager.size > 60,
    'the eager closure is ' + eager.size + ' modules; if that ever drops below 60 the PARTIAL verdict'
    + ' on S2-007 has to be re-measured and the acceptance threshold revisited with fresh numbers');
});
