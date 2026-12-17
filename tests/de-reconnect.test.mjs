/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* Mission S47-12: automatic reconnection/recovery flow. Bounded attempts,
   deterministic exponential backoff, loud terminal failure, full transition
   history — all on a caller-supplied virtual clock, labelled as modelled. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReconnectionController,RECONNECTION_LIMITS} from '../lab/network-observations.mjs';

test('reconnection recovers after transient failures with bounded backoff',()=>{
  const controller=createReconnectionController({connectionId:'runtime-bridge-1',maxAttempts:4,baseBackoffMs:100,backoffFactor:2,maxBackoffMs:500});
  assert.equal(controller.snapshot().state,'connected');
  controller.detectDisconnection(0,'link dropped');
  assert.equal(controller.snapshot().state,'disconnected');
  controller.scheduleReconnection(0);
  assert.equal(controller.snapshot().state,'reconnecting');
  assert.equal(controller.snapshot().nextAttemptAt,100);
  controller.failReconnection(100);
  let snap=controller.snapshot();
  assert.equal(snap.state,'disconnected');
  assert.equal(snap.backoffMs,200);
  controller.scheduleReconnection(300);
  controller.failReconnection(500);
  snap=controller.snapshot();
  assert.equal(snap.backoffMs,400);
  controller.scheduleReconnection(900);
  const done=controller.completeReconnection(1000);
  assert.equal(done.state,'connected');
  assert.equal(done.attempts,3);
  assert.equal(done.basis,'modelled-virtual-clock');
  assert.equal(done.measuredHere,false);
  assert.ok(done.history.length>=6);
});

test('exhausted attempts end in a loud failed state, never a silent drop',()=>{
  const controller=createReconnectionController({connectionId:'c2',maxAttempts:2,baseBackoffMs:10,maxBackoffMs:10});
  controller.detectDisconnection(0);
  controller.scheduleReconnection(0);
  controller.failReconnection(10);
  assert.equal(controller.snapshot().state,'disconnected');
  controller.scheduleReconnection(20);
  controller.failReconnection(30);
  const snap=controller.snapshot();
  assert.equal(snap.state,'failed');
  assert.equal(snap.attempts,2);
  assert.match(snap.history.at(-1).detail,/budget exhausted/);
  assert.throws(()=>controller.scheduleReconnection(40),/budget exhausted/);
});

test('controller validates every bound and rejects illegal transitions',()=>{
  assert.throws(()=>createReconnectionController({connectionId:''}),/Invalid connection id/);
  assert.throws(()=>createReconnectionController({connectionId:'c',maxAttempts:0}),/attempt budget/);
  assert.throws(()=>createReconnectionController({connectionId:'c',maxAttempts:RECONNECTION_LIMITS.maxAttempts+1}),/attempt budget/);
  assert.throws(()=>createReconnectionController({connectionId:'c',baseBackoffMs:0}),/base backoff/);
  assert.throws(()=>createReconnectionController({connectionId:'c',backoffFactor:0}),/backoff factor/);
  assert.throws(()=>createReconnectionController({connectionId:'c',maxBackoffMs:RECONNECTION_LIMITS.maxBackoffMs+1}),/backoff ceiling/);
  const controller=createReconnectionController({connectionId:'c3'});
  assert.throws(()=>controller.detectDisconnection(-1),/Invalid virtual time/);
  controller.detectDisconnection(0);
  assert.throws(()=>controller.completeReconnection(1),/outside a reconnection/);
  assert.throws(()=>controller.failReconnection(1),/outside a reconnection/);
});