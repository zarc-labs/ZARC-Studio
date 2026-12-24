// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* S1-019 headless verification record: every Babylon render loop this product starts is owned by a
   guard that refuses a double start and keeps the stop path reversible.
    - lab/renderer.mjs owns createRenderLoopController and tests/wp09-renderer-frame.test.mjs covers it.
    - lab/architecture-viewport.mjs takes that shared controller (it is imported nowhere else than in
      suites that already load lab/renderer.mjs, so the import costs no new page weight).
    - studio/demo-shell.mjs runs on a served page that carries only the Babylon UMD global and is
      mounted headless in tests/demo-shell.test.mjs, so it uses createRenderLoopGuard: the same
      contract stated locally. This suite pins the two guards against the identical state sequence so
      the local mirror can never decay into a weaker guard than the shared controller.
   No browser was run for this suite: the loops are driven against recorded engine stubs, so the
   claims here are callback-registration counts, not rendered frames. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRenderLoopController } from '../lab/renderer.mjs';
import { createRenderLoopGuard } from '../studio/demo-shell.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

/* The exact sequence a bypassing call site cannot survive: start, a second start on the live loop,
   stop, a second stop, recovery after stop, then disposal after which no start may ever succeed. */
function drive(factory) {
  const engine = { starts: 0, stops: 0, runRenderLoop() { this.starts++; }, stopRenderLoop() { this.stops++; } };
  const loop = factory(engine, () => {}); /* the shared controller takes its frame at construction */
  const resume = () => loop.resume(() => {});
  const suspend = () => loop.suspend();
  const trace = [
    resume(), resume(), loop.running,
    suspend(), suspend(),
    resume(), loop.running,
  ];
  loop.dispose();
  trace.push(loop.running, resume(), loop.running, suspend(), loop.running);
  loop.dispose(); /* a second disposal must not touch the engine again */
  return { trace, engine };
}

test('both render-loop guards refuse a double start, recover after a stop and stay closed after dispose', () => {
  const shared = drive(createRenderLoopController);
  const local = drive(createRenderLoopGuard);
  const expected = [true, false, true, true, false, true, true, false, false, false, false, false];
  assert.deepEqual(shared.trace, expected, 'createRenderLoopController state sequence');
  assert.deepEqual(local.trace, expected, 'createRenderLoopGuard must not diverge from the shared controller');
  const tally = ({ starts, stops }) => ({ starts, stops });
  assert.deepEqual(tally(shared.engine), { starts: 2, stops: 2 }, 'one callback registered per live loop, none left behind');
  assert.deepEqual(tally(local.engine), { starts: 2, stops: 2 }, 'the local mirror registers and releases the same two loops');
});

test('a frame callback that throws on registration leaves the guard free to be started again', () => {
  for (const factory of [createRenderLoopController, createRenderLoopGuard]) {
    let attempts = 0;
    const engine = {
      runRenderLoop() { attempts++; if (attempts === 1) throw Error('engine refused the callback'); },
      stopRenderLoop() {},
    };
    const loop = factory(engine, () => {});
    assert.throws(() => loop.resume(() => {}), /refused the callback/);
    assert.equal(loop.running, false, 'a failed registration must not be recorded as a running loop');
    assert.equal(loop.resume(() => {}), true, 'the guard stays recoverable after a failed start');
  }
});

test('neither render-loop site starts a Babylon loop outside its guard', () => {
  const viewport = read('lab/architecture-viewport.mjs');
  assert.match(viewport, /createRenderLoopController\(engine/, 'architecture viewport must own its loop through the shared controller');
  assert.doesNotMatch(viewport, /engine\.runRenderLoop\(/, 'no direct runRenderLoop left in lab/architecture-viewport.mjs');
  assert.doesNotMatch(viewport, /engine\.stopRenderLoop\(/, 'the loop is released by the controller, not by a bare stopRenderLoop');
  const shell = read('studio/demo-shell.mjs');
  assert.match(shell, /const loop=createRenderLoopGuard\(engine\)/, 'demo shell must own its loop through the local guard');
  /* The guard body is the only place this page may reach the engine loop API: one occurrence of
     runRenderLoop and of stopRenderLoop, both inside createRenderLoopGuard. A second occurrence
     means a call site went back to driving the engine directly. */
  const direct = (src, re) => (src.match(re) || []).length;
  assert.equal(direct(shell, /engine\.runRenderLoop\(/g), 1, 'studio/demo-shell.mjs: the guard is the sole runRenderLoop caller');
  assert.equal(direct(shell, /engine\.stopRenderLoop\(/g), 1, 'studio/demo-shell.mjs: the guard is the sole stopRenderLoop caller');
  assert.equal(direct(shell, /=createRenderLoopGuard\(engine\)/g), 1, 'the demo shell mount path takes the loop from exactly one guard instance');
});
