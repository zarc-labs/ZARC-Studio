/* SPDX-License-Identifier: MIT */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTaskQueue, createStreamWindow, createLoadCoordinator, STREAM_LIMITS } from '../lab/w3-perf-stream.mjs';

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