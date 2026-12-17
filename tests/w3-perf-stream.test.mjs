/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTaskQueue, createStreamWindow, createLoadCoordinator, createStreamingPipeline, createMemoryBudget, STREAM_LIMITS } from '../lab/w3-perf-stream.mjs';

test('task queue schedules by priority then identifier, bounded and cancellable', () => {
 const queue = createTaskQueue({ limit: 3 });
 queue.add({ id: 'alpha', priority: 1 });
 queue.add({ id: 'beta', priority: 5 });
 queue.add({ id: 'gamma', priority: 1 });
 assert.throws(() => queue.add({ id: 'alpha', priority: 1 }), /duplicate/);
 assert.equal(queue.schedule().id, 'beta');
 assert.equal(queue.schedule().id, 'alpha');
 queue.add({ id: 'delta', priority: 9 });
 queue.cancel('gamma');
 assert.equal(queue.schedule().id, 'delta');
 assert.equal(queue.schedule(), null);
 assert.equal(queue.snapshot().cancelled, 1);
});

test('task queue completion is explicit: only scheduled-then-completed tasks count', () => {
 const queue = createTaskQueue({ limit: 4 });
 queue.add({ id: 'alpha' });
 queue.add({ id: 'beta' });
 assert.equal(queue.schedule().id, 'alpha');
 assert.deepEqual(queue.snapshot().running, ['alpha']);
 assert.equal(queue.snapshot().completed, 0, 'scheduling alone is not completion');
 assert.throws(() => queue.add({ id: 'alpha' }), /duplicate/, 'a running task id cannot re-enter the queue');
 queue.complete('alpha');
 assert.equal(queue.snapshot().completed, 1);
 assert.deepEqual(queue.snapshot().running, []);
 assert.throws(() => queue.complete('alpha'), /not running/, 'completion is refused twice');
 assert.throws(() => queue.complete('ghost'), /not running/);
 assert.equal(queue.snapshot().cancelled, 0);
});

test('task queue refuses invalid input and overflow', () => {
 const queue = createTaskQueue({ limit: 1 });
 queue.add({ id: 'only' });
 assert.throws(() => queue.add({ id: 'second' }), /budget exhausted/);
 assert.throws(() => queue.add({ id: 'Bad-Id' }), /invalid identifier/);
 assert.throws(() => queue.add({ id: 'x', priority: 10 }), /invalid priority/);
 assert.throws(() => queue.cancel('ghost'), /unknown task/);
 assert.throws(() => createTaskQueue({ limit: 0 }), /invalid queue limit/);
});

test('stream window loads on miss only and evicts beyond capacity', () => {
 let loads = 0;
 const window = createStreamWindow({ capacity: 2, load: key => { loads++; return `v-${key}`; } });
 assert.deepEqual(window.touch('tile-1'), { key: 'tile-1', hit: false, value: 'v-tile-1' });
 assert.deepEqual(window.touch('tile-1'), { key: 'tile-1', hit: true, value: 'v-tile-1' });
 window.touch('tile-2');
 window.touch('tile-3');
 const stats = window.stats();
 assert.equal(loads, 3);
 assert.equal(stats.resident, 2);
 assert.equal(stats.evictions, 1);
 assert.equal(stats.hits, 1);
 assert.equal(stats.misses, 3);
 assert.throws(() => createStreamWindow({ capacity: 0, load: () => 1 }), /invalid capacity/);
 assert.throws(() => createStreamWindow({ capacity: 2, load: 'no' }), /invalid loader/);
 assert.throws(() => createStreamWindow({ capacity: 2, load: () => undefined }).touch('tile-1'), /loader returned no value/);
});

test('load coordinator honours concurrency, priorities and deadlines', () => {
 const coordinator = createLoadCoordinator({ concurrency: 2 });
 coordinator.enqueue({ id: 'low', priority: 0 });
 coordinator.enqueue({ id: 'high', priority: 9 });
 coordinator.enqueue({ id: 'mid', priority: 4 });
 let state = coordinator.pump({ now: 0, load: id => `payload-${id}` });
 // Concurrency 2: high and mid resolve; low stays queued.
 assert.deepEqual(state.settled.map(entry => entry.id), ['high', 'mid']);
 assert.deepEqual(state.queued, ['low']);
 state = coordinator.pump({ now: 10, load: id => `payload-${id}` });
 assert.deepEqual(state.queued, []);
 assert.equal(state.settled.length, 3);
 assert.throws(() => createLoadCoordinator({ concurrency: 0 }), /invalid concurrency/);
});

test('load coordinator keeps timeouts and failures visible', () => {
 const coordinator = createLoadCoordinator({ concurrency: 1 });
 coordinator.enqueue({ id: 'slow', priority: 5, deadlineMs: 100, at: 0 });
 coordinator.enqueue({ id: 'stale', priority: 1, deadlineMs: 50, at: 0 });
 const state = coordinator.pump({ now: 60, load: id => `payload-${id}` });
 const stale = state.settled.find(entry => entry.id === 'stale');
 assert.equal(stale.status, 'timeout');
 assert.match(stale.detail, /deadline 50ms exceeded/);
 const slow = state.settled.find(entry => entry.id === 'slow');
 assert.equal(slow.status, 'resolved');
 assert.deepEqual(state.queued, []);
});

test('load coordinator surfaces loader failures instead of hiding them', () => {
 const coordinator = createLoadCoordinator({ concurrency: 2 });
 coordinator.enqueue({ id: 'broken' });
 coordinator.enqueue({ id: 'empty' });
 const state = coordinator.pump({ now: 0, load: id => { if (id === 'broken') throw Error('disk missing'); return id === 'empty' ? undefined : 'ok'; } });
 const broken = state.settled.find(entry => entry.id === 'broken');
 const empty = state.settled.find(entry => entry.id === 'empty');
 assert.equal(broken.status, 'failed');
 assert.match(broken.detail, /disk missing/);
 assert.equal(empty.status, 'failed');
});

test('load coordinator cancellation is explicit and bounded', () => {
 const coordinator = createLoadCoordinator({ concurrency: 4 });
 coordinator.enqueue({ id: 'doomed', priority: 2 });
 coordinator.cancel('doomed');
 const state = coordinator.pump({ now: 0, load: () => 'x' });
 const doomed = state.settled.find(entry => entry.id === 'doomed');
 assert.equal(doomed.status, 'cancelled');
 assert.throws(() => coordinator.cancel('never-known'), /unknown task/);
 assert.throws(() => coordinator.enqueue({ id: 'doomed' }), /duplicate/);
 assert.throws(() => coordinator.enqueue({ id: 'x', deadlineMs: STREAM_LIMITS.maxDeadlineMs + 1 }), /invalid deadline/);
});

test('streaming pipeline wires producer to window to consumer end to end', () => {
 const loaded = [];
 const delivered = [];
 const pipeline = createStreamingPipeline({
  capacity: 2,
  load: key => { loaded.push(key); return { key, bytes: key.length * 10 }; },
  consume: (key, value, meta) => { delivered.push([key, value.bytes, meta.hit, meta.payload.tag]); },
 });
 pipeline.push({ key: 'chunk-a', payload: { tag: 'first' } });
 pipeline.push({ key: 'chunk-b', payload: { tag: 'second' } });
 assert.equal(pipeline.snapshot().produced, 2);
 assert.equal(pipeline.drain(), 2);
 assert.deepEqual(delivered, [
  ['chunk-a', 70, false, 'first'],
  ['chunk-b', 70, false, 'second'],
 ]);
 assert.deepEqual(loaded, ['chunk-a', 'chunk-b']);
 // Re-pushing the same key hits the resident window (capacity 2: both resident).
 pipeline.push({ key: 'chunk-a', payload: { tag: 'again' } });
 pipeline.drain();
 assert.equal(delivered[2][2], true, 'second touch of chunk-a is a window hit');
 assert.equal(delivered[2][3], 'again');
 const stats = pipeline.snapshot();
 assert.equal(stats.hits, 1);
 assert.equal(stats.delivered, 3);
 assert.equal(stats.buffered, 0);
});

test('streaming pipeline enforces capacity eviction, buffer bounds and refusals', () => {
 const pipeline = createStreamingPipeline({
  capacity: 1,
  bufferLimit: 2,
  load: key => ({ key }),
  consume: () => {},
 });
 pipeline.push({ key: 'one', payload: null });
 pipeline.push({ key: 'two', payload: null });
 assert.throws(() => pipeline.push({ key: 'three', payload: null }), /buffer exhausted/);
 assert.throws(() => pipeline.push({ key: 'one', payload: null }), /duplicate buffered chunk/);
 pipeline.drain(); // 'two' evicts 'one' under capacity 1
 const stats = pipeline.snapshot();
 assert.equal(stats.evictions, 1);
 assert.equal(stats.resident, 1);
 assert.equal(stats.produced, 2);
 assert.equal(stats.delivered, 2);
 assert.throws(() => createStreamingPipeline({ capacity: 0, load: () => 1, consume: () => {} }), /invalid capacity/);
 assert.throws(() => createStreamingPipeline({ capacity: 4, consume: () => {} }), /invalid loader/);
 assert.throws(() => createStreamingPipeline({ capacity: 4, load: () => 1 }), /invalid consumer/);
});

test('memory budget refuses oversized reservations and tracks peak usage', () => {
 const budget = createMemoryBudget({ maxBytes: 1000, limit: 3 });
 budget.reserve('frame-a', 400);
 budget.reserve('frame-b', 500);
 const snap = budget.snapshot();
 assert.equal(snap.used, 900);
 assert.equal(snap.peak, 900);
 assert.equal(snap.refused, 0);
 // 200 more bytes would exceed the ceiling: refused, not silently oversized.
 assert.throws(() => budget.reserve('frame-c', 200), /memory budget exceeded/);
 assert.equal(budget.snapshot().refused, 1);
 assert.equal(budget.snapshot().used, 900);
 assert.throws(() => budget.reserve('frame-a', 10), /duplicate reservation/);
 budget.release('frame-a');
 assert.equal(budget.snapshot().used, 500);
 assert.equal(budget.snapshot().peak, 900, 'peak is retained after release');
 assert.throws(() => budget.release('frame-a'), /unknown reservation/);
 assert.throws(() => budget.reserve('frame-c', 0), /invalid reservation size/);
 assert.throws(() => createMemoryBudget({ maxBytes: 0 }), /invalid memory budget/);
 assert.throws(() => createMemoryBudget({ maxBytes: (1 << 30) + 1 }), /invalid memory budget/);
 // A reservation equal to the remaining ceiling is admitted exactly.
 const freed = createMemoryBudget({ maxBytes: 100 });
 freed.reserve('only', 100);
 assert.equal(freed.snapshot().used, 100);
 assert.throws(() => freed.reserve('extra', 1), /memory budget exceeded/);
});