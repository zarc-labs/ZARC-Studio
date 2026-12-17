/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S47-11: tested renderer-crash/failure recovery path. The bounded
   recovery controller in lab/renderer.mjs is exercised headlessly on a virtual
   clock: detection, bounded retry with deterministic backoff, quality
   degradation between attempts, loud terminal fallback on budget exhaustion and
   honest refusal of out-of-order transitions. Modelled recovery decisions only;
   no live GPU-crash injection, no hardware claim. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRendererFailureRecovery,RENDERER_RECOVERY_LIMITS} from '../lab/renderer.mjs';

test('renderer failure detection and bounded recovery follow the declared state machine',()=>{
  const recovery=createRendererFailureRecovery({rendererId:'test-viewport',maxAttempts:3,baseBackoffMs:100,backoffFactor:2,maxBackoffMs:800});
  assert.equal(recovery.snapshot().state,'healthy');
  const failed=recovery.detectFailure(1000,'context-lost','WebGL context lost under load');
  assert.equal(failed.state,'failed');
  assert.equal(failed.failure.kind,'context-lost');
  assert.equal(failed.measuredHere,false);
  // First attempt restarts the render loop.
  const first=recovery.attemptRecovery(1100);
  assert.equal(first.action,'restart-render-loop');
  assert.equal(first.attempt,1);
  // A failed attempt backs off deterministically and stays visible.
  const backoff=recovery.failRecovery(1200);
  assert.equal(backoff.state,'backoff');
  assert.equal(backoff.attempts,1);
  assert.equal(backoff.backoffMs,200);
  assert.equal(backoff.nextAttemptAt,1400);
  // Later attempts degrade quality instead of hammering the same path.
  const second=recovery.attemptRecovery(1400);
  assert.equal(second.action,'degrade-quality');
  assert.equal(second.attempt,2);
  const recovered=recovery.confirmRecovery(1500);
  assert.equal(recovered.state,'healthy');
  assert.equal(recovered.attempts,0);
  assert.equal(recovered.failure,null);
  // Every transition is recorded with its virtual timestamp.
  assert.ok(recovered.history.length>=5);
  assert.ok(recovered.history.every(e=>Number.isFinite(e.at)&&e.from&&e.to));
});

test('renderer recovery exhausts into a loud fallback, never a silent drop',()=>{
  const recovery=createRendererFailureRecovery({maxAttempts:2,baseBackoffMs:50,backoffFactor:2,maxBackoffMs:400});
  recovery.detectFailure(0,'frame-error','repeated frame callback exceptions');
  recovery.attemptRecovery(10);
  const first=recovery.failRecovery(20);
  assert.equal(first.state,'backoff');
  recovery.attemptRecovery(60);
  const exhausted=recovery.failRecovery(70);
  assert.equal(exhausted.state,'fallback');
  assert.equal(exhausted.attempts,2);
  assert.equal(exhausted.nextAttemptAt,null);
  assert.match(exhausted.history.at(-1).detail,/attempt budget exhausted/);
  // The terminal state refuses further recovery decisions loudly.
  assert.throws(()=>recovery.attemptRecovery(80),/outside a failure or backoff/);
  // A second failure cannot be detected on top of a failed viewport.
  const recovery2=createRendererFailureRecovery();
  recovery2.detectFailure(0,'engine-disposed','engine disposed under crash');
  assert.throws(()=>recovery2.detectFailure(1,'context-lost'),/outside a healthy viewport/);
  assert.throws(()=>recovery2.confirmRecovery(2),/outside an attempted recovery/);
  assert.throws(()=>recovery2.attemptRecovery(Number.NaN),/virtual time/);
  assert.throws(()=>createRendererFailureRecovery({maxAttempts:RENDERER_RECOVERY_LIMITS.maxAttempts+1}),/attempt budget/);
});