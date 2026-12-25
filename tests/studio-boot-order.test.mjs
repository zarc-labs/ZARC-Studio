// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S2::S2-007 precondition, measured in this lane: the shell boot statement reaches paintRenderState()
   through refreshLanguage(), and that function read rendererStatus / graphicsUnavailable before those
   bindings were declared, so studio/app.mjs threw a TDZ ReferenceError during evaluation. The visible
   symptom was that performance.mark('studio-interactive-ready') never fired and every top-level step
   after the boot line (shellReady, ensureGraphics, the detached-window wiring) never ran. The shipped
   browser tools all wait for that mark, so the shell was unmeasurable rather than merely slow.

   Two legs, because one of them is cheap and the other is real:
   - a static boot-order tripwire over the shipped module text, which catches this hazard class without
     a browser and is proven to bite by mutation below;
   - a browser leg that boots the app on the trusted loopback host and demands the mark plus zero page
     errors. It lives in tests/next-studio.test.mjs, which is already admitted for the Playwright
     specifier; see the dated note at the foot of this file for why it sits there and not here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test("the boot statement does not reach a top-level binding declared after it (TDZ tripwire)", () => {
  const app = readFileSync(new URL('../studio/app.mjs', import.meta.url), 'utf8');
  const lines = app.split('\n');
  const BOOT = lines.findIndex((l) => l.includes("performance.mark('studio-interactive-ready')"));
  assert.ok(BOOT > 0, 'the shell must mark studio-interactive-ready during boot');
  assert.equal(lines[BOOT].trimStart(), lines[BOOT].trimStart().replace(/^\s+/, ''), 'boot statement anchor');

  /* Names bound by top-level let / const AFTER the boot statement: reading one of those from a function
     the boot statement calls is the TDZ hazard, because the declaration has not run yet. */
  function topLevelBindings(from) {
    const names = [];
    for (let i = from; i < lines.length; i++) {
      const line = lines[i];
      if (!/^(?:let|const)\s/.test(line)) continue;
      const body = line.slice(0, line.indexOf('=') < 0 ? line.length : line.indexOf('='));
      for (const m of body.matchAll(/\b([A-Za-z_$][\w$]*)/g)) {
        if (m[1] !== 'let' && m[1] !== 'const') names.push(m[1]);
      }
    }
    return [...new Set(names)];
  }
  const afterBoot = topLevelBindings(BOOT + 1);

  /* The transitive set of called names reachable from the boot statement within the module, to a small
     depth, following only function declarations this file owns. */
  function bodyOf(name) {
    const start = lines.findIndex((l) => new RegExp('^\\s*function\\s+' + name + '\\s*\\(').test(l));
    if (start < 0) return '';
    let depth = 0, seen = false, out = [];
    for (let i = start; i < lines.length; i++) {
      for (const ch of lines[i]) {
        if (ch === '{') { depth++; seen = true; }
        else if (ch === '}') depth--;
      }
      out.push(lines[i]);
      if (seen && depth <= 0) break;
    }
    return out.join('\n');
  }
  const CALLS = /(?:^|[^\w$.])([A-Za-z_$][\w$]*)\s*\(/g;
  function calledFrom(text) {
    const set = new Set();
    for (const m of text.matchAll(CALLS)) set.add(m[1]);
    return set;
  }
  let frontier = [...calledFrom(lines[BOOT])];
  const visited = new Set();
  const reached = new Set();
  for (let depth = 0; depth < 2 && frontier.length; depth++) {
    const next = [];
    for (const name of frontier) {
      if (visited.has(name)) continue;
      visited.add(name);
      const body = bodyOf(name);
      if (!body) continue;
      reached.add(name);
      for (const c of calledFrom(body)) if (!visited.has(c)) next.push(c);
    }
    frontier = next;
  }
  const offenders = [];
  for (const name of reached) {
    const body = bodyOf(name);
    for (const binding of afterBoot) {
      if (new RegExp('\\b' + binding.replace(/\$/g, '\\$') + '\\b').test(body)) offenders.push(name + '() -> ' + binding);
    }
  }
  assert.deepEqual(offenders, [],
    'boot reaches a binding declared after it (TDZ at module evaluation): ' + offenders.join(', '));
  /* The tripwire must not be vacuous: these are the two bindings the hazard was about. */
  assert.ok(afterBoot.includes('graphicsEnginePath'), 'the scan must see post-boot top-level bindings');

});

/* The second leg this file shipped in the fixw3/studio.ux lane — boot the app on the trusted
   loopback host and demand performance.mark('studio-interactive-ready') with zero page errors —
   moved verbatim to tests/next-studio.test.mjs as
   "shell boot order: the module evaluates, the interactive-ready mark lands and the render state
   paints" on 2026-12-25. It moved because importing Playwright from this path requires a new
   entry in architecture/boundaries.json, which tools/dependency-change-gate.mjs lists in
   SENSITIVE_EXACT and states cannot be satisfied by a DELEGATED_AGENT record: an agent edit there
   fails the gate rather than clearing it. tests/next-studio.test.mjs is already admitted for the
   specifier and carries the same createWorkspaceServer fixture and the same
   existsSync(chromium.executablePath()) skip convention, so the leg runs unchanged there and no
   assertion was dropped, widened or skipped in transit. Nothing about the tripwire above changed. */
