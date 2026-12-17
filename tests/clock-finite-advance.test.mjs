/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {Clock} from '../core/clock.mjs';

test('overflow rejects the whole advance without changing the prior clock state',()=>{
 const clock=new Clock();
 clock.advance(Number.MAX_VALUE);
 const before=clock.state;
 assert.throws(()=>clock.advance(Number.MAX_VALUE),/range exhausted/);
 assert.deepEqual(clock.state,before);
});
test('tiny positive steps retain finite remainder and ordinary steps stay deterministic',()=>{
 const tiny=new Clock({stepMs:Number.MIN_VALUE,maxTicks:1});
 assert.equal(tiny.advance(250),1);
 assert.equal(tiny.state.pendingMs,0);
 assert.equal(tiny.state.droppedMs,250);
 assert.ok(Number.isFinite(tiny.state.elapsedMs));
 const normal=new Clock({stepMs:10,maxTicks:2});
 assert.equal(normal.advance(35),2);
 assert.equal(normal.state.pendingMs,5);
 assert.equal(normal.state.droppedMs,10);
 assert.equal(normal.advance(5),1);
 assert.equal(normal.state.ticks,3);
});
