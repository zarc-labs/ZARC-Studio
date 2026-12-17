// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
/* STU-PERF (mission §46): bounded task scheduling and streaming models over a
   deterministic virtual clock. Pure state machines: no timers, no threads, no
   host measurement. "Async" behaviour is modelled explicitly so cancellation,
   timeout and bounded-concurrency semantics can be tested without a browser;
   the report labels every outcome as modelled, never measured host behaviour. */

export const STREAM_LIMITS = Object.freeze({
 maxQueue: 256,
 maxCapacity: 1024,
 maxConcurrency: 16,
 maxKeyLength: 128,
 maxDeadlineMs: 60000,
});

const fail = message => { throw new Error('Stream primitive: ' + message); };
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const ident = value => {
 if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(value)) fail('invalid identifier');
 return value;
};
const virtualTime = value => {
 if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) fail('invalid virtual time');
 return value;
};

/* Bounded priority task queue. Deterministic order: higher priority first,
   then identifier; no hidden scheduler, no unbounded backlog. A scheduled
   task is tracked as running until the caller reports completion, so the
   "completed" counter only ever counts real, reported completions. */
export function createTaskQueue({ limit = 64 } = {}) {
 if (!Number.isSafeInteger(limit) || limit < 1 || limit > STREAM_LIMITS.maxQueue) fail('invalid queue limit');
 const pending = new Map(), running = new Map();
 let completed = 0, cancelled = 0;
 function add({ id, priority = 0 }) {
  const name = ident(id);
  if (!Number.isSafeInteger(priority) || priority < 0 || priority > 9) fail('invalid priority');
  if (pending.has(name) || running.has(name)) fail('duplicate task ' + name);
  if (pending.size >= limit) fail('queue budget exhausted');
  pending.set(name, { id: name, priority });
 }
 function schedule() {
  const ordered = [...pending.values()].sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : 1));
  const next = ordered.shift() ?? null;
  if (next) { pending.delete(next.id); running.set(next.id, next); }
  return next;
 }
 function complete(id) {
  const name = ident(id);
  if (!running.has(name)) fail('task not running ' + name);
  running.delete(name);
  completed++;
 }
 function cancel(id) {
  const name = ident(id);
  if (!pending.has(name)) fail('unknown task ' + name);
  pending.delete(name);
  cancelled++;
 }
 return Object.freeze({
  add, schedule, complete, cancel,
  snapshot: () => ({ pending: [...pending.keys()].sort(), running: [...running.keys()].sort(), completed, cancelled }),
 });
}

/* Bounded least-recently-used stream window over deterministic chunks
   (texture/data streaming model). Loads happen exactly on miss through the
   declared loader; residency never exceeds capacity. */
export function createStreamWindow({ capacity, load }) {
 if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > STREAM_LIMITS.maxCapacity) fail('invalid capacity');
 if (typeof load !== 'function') fail('invalid loader');
 const order = [];
 const resident = new Map();
 let hits = 0, misses = 0, evictions = 0;
 function touch(rawKey) {
  const name = ident(rawKey);
  if (resident.has(name)) {
   hits++;
   order.splice(order.indexOf(name), 1);
   order.push(name);
   return { key: name, hit: true, value: resident.get(name) };
  }
  misses++;
  const value = load(name);
  if (value === undefined) fail('loader returned no value for ' + name);
  resident.set(name, value);
  order.push(name);
  while (order.length > capacity) {
   const evicted = order.shift();
   resident.delete(evicted);
   evictions++;
  }
  return { key: name, hit: false, value };
 }
 return Object.freeze({
  touch,
  stats: () => ({ capacity, resident: resident.size, hits, misses, evictions }),
 });
}

/* End-to-end data streaming pipeline: producer -> bounded FIFO buffer ->
   bounded LRU stream window (load on miss) -> consumer. Pure state machine:
   the producer pushes named chunks, drain() delivers them in FIFO order
   through the window, and the declared consumer receives each loaded value
   with its hit/miss outcome and the producer payload. Buffer overflow and
   duplicate buffered keys are refused, never silently dropped. */
export function createStreamingPipeline({ capacity, load, consume, bufferLimit = 64 } = {}) {
 if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > STREAM_LIMITS.maxCapacity) fail('invalid capacity');
 if (typeof load !== 'function') fail('invalid loader');
 if (typeof consume !== 'function') fail('invalid consumer');
 if (!Number.isSafeInteger(bufferLimit) || bufferLimit < 1 || bufferLimit > STREAM_LIMITS.maxQueue) fail('invalid buffer limit');
 const window = createStreamWindow({ capacity, load });
 const buffer = [];
 let produced = 0, delivered = 0;
 function push(chunk) {
  if (!plain(chunk)) fail('chunk must be an object');
  const name = ident(chunk.key);
  if (buffer.some(entry => entry.key === name)) fail('duplicate buffered chunk ' + name);
  if (buffer.length >= bufferLimit) fail('pipeline buffer exhausted');
  buffer.push({ key: name, payload: chunk.payload });
  produced++;
 }
 function drain() {
  let moved = 0;
  while (buffer.length) {
   const entry = buffer.shift();
   const outcome = window.touch(entry.key);
   consume(entry.key, outcome.value, { hit: outcome.hit, payload: entry.payload });
   delivered++;
   moved++;
  }
  return moved;
 }
 return Object.freeze({
  push, drain,
  snapshot: () => ({ ...window.stats(), produced, delivered, buffered: buffer.length }),
 });
}

/* Bounded memory-budget manager (virtual model): named reservations against a
   hard byte ceiling. Reservations that would exceed the ceiling are refused,
   never silently oversized; peak usage is tracked for reporting. Pure state
   machine — no host allocation happens here, so every number is modelled. */
export const MAX_BUDGET_BYTES = 1 << 30;
export function createMemoryBudget({ maxBytes, limit = 64 } = {}) {
 if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_BUDGET_BYTES) fail('invalid memory budget');
 if (!Number.isSafeInteger(limit) || limit < 1 || limit > STREAM_LIMITS.maxQueue) fail('invalid reservation limit');
 const reservations = new Map();
 let used = 0, peak = 0, refused = 0;
 function reserve(rawKey, bytes) {
  const name = ident(rawKey);
  if (!Number.isSafeInteger(bytes) || bytes < 1) fail('invalid reservation size');
  if (reservations.has(name)) fail('duplicate reservation ' + name);
  if (reservations.size >= limit) fail('reservation budget exhausted');
  if (used + bytes > maxBytes) { refused++; fail('memory budget exceeded: ' + (used + bytes) + ' > ' + maxBytes); }
  reservations.set(name, bytes);
  used += bytes;
  if (used > peak) peak = used;
  return { key: name, bytes, used };
 }
 function release(rawKey) {
  const name = ident(rawKey);
  if (!reservations.has(name)) fail('unknown reservation ' + name);
  used -= reservations.get(name);
  reservations.delete(name);
  return { key: name, used };
 }
 return Object.freeze({
  reserve, release,
  snapshot: () => ({ maxBytes, used, peak, refused, resident: reservations.size, keys: [...reservations.keys()].sort() }),
 });
}

/* Bounded-concurrency load coordinator on a virtual clock: models asynchronous
   asset loading admission. Tasks enter as queued, start when a slot frees,
   resolve or fail through the declared loader, and expire as timed out at
   their deadline — failures and timeouts stay visible, never silent. */
export function createLoadCoordinator({ concurrency = 2 } = {}) {
 if (!Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > STREAM_LIMITS.maxConcurrency) fail('invalid concurrency');
 const queued = [], active = new Map(), settled = new Map();
 function enqueue({ id, priority = 0, deadlineMs = null, at = 0 }) {
  const name = ident(id);
  if (!Number.isSafeInteger(priority) || priority < 0 || priority > 9) fail('invalid priority');
  if (deadlineMs !== null && (!Number.isSafeInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > STREAM_LIMITS.maxDeadlineMs)) fail('invalid deadline');
  virtualTime(at);
  if (queued.some(entry => entry.id === name) || active.has(name) || settled.has(name)) fail('duplicate task ' + name);
  if (queued.length + active.size >= STREAM_LIMITS.maxQueue) fail('queue budget exhausted');
  queued.push({ id: name, priority, deadlineMs, enqueuedAt: at });
 }
 function cancel(id) {
  const name = ident(id);
  const index = queued.findIndex(entry => entry.id === name);
  if (index >= 0) {
   const [entry] = queued.splice(index, 1);
   settled.set(name, { id: name, status: 'cancelled', detail: 'cancelled before start' });
   return;
  }
  if (active.has(name)) {
   active.delete(name);
   settled.set(name, { id: name, status: 'cancelled', detail: 'cancelled while loading' });
   return;
  }
  fail('unknown task ' + name);
 }
 function pump({ now, load }) {
  virtualTime(now);
  if (typeof load !== 'function') fail('invalid loader');
  // Expire overdue queued tasks first: a deadline that passed before the task
  // could start is a timeout, not a silent drop.
  for (let index = queued.length - 1; index >= 0; index--) {
   const entry = queued[index];
   if (entry.deadlineMs !== null && now - entry.enqueuedAt >= entry.deadlineMs) {
    queued.splice(index, 1);
    settled.set(entry.id, { id: entry.id, status: 'timeout', detail: `deadline ${entry.deadlineMs}ms exceeded before start` });
   }
  }
  const ordered = [...queued].sort((a, b) => b.priority - a.priority || (a.id < b.id ? -1 : 1));
  queued.length = 0;
  while (active.size < concurrency && ordered.length) {
   const entry = ordered.shift();
   active.set(entry.id, entry);
  }
  for (const [id] of [...active]) {
   const entry = active.get(id);
   let outcome;
   try {
    const value = load(id);
    outcome = value === undefined ? { status: 'failed', detail: 'loader returned no value' } : { status: 'resolved', detail: null, value };
   } catch (error) {
    outcome = { status: 'failed', detail: String(error?.message ?? error).slice(0, 200) };
   }
   active.delete(id);
   settled.set(id, { id, status: outcome.status, detail: outcome.detail ?? null, ...(outcome.status === 'resolved' ? { value: outcome.value } : {}) });
  }
  // Whatever the concurrency bound kept back stays queued for the next pump.
  for (const entry of ordered) queued.push(entry);
  return snapshot();
 }
 function snapshot() {
  return {
   queued: queued.map(entry => entry.id).sort(),
   active: [...active.keys()].sort(),
   settled: [...settled.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
   concurrency,
  };
 }
 return Object.freeze({ enqueue, cancel, pump, snapshot });
}

/* Bounded byte-accounted memory ledger (mission S46-04, STU-PERF §46).
   Honest scope: structural byte accounting over caller-declared record sizes.
   JavaScript exposes no allocator-level control; this ledger is the bounded-
   structure discipline the platform honestly allows. It refuses (never
   silently sheds) when the declared byte budget would be exceeded, and it
   measures nothing: every figure is a recorded declaration, not host
   introspection. Heap-level observation lives in the tooling-layer harnesses. */
export function createMemoryLedger({ maxBytes, maxKeys = 64 } = {}) {
 if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 1_073_741_824) fail('invalid byte budget');
 if (!Number.isSafeInteger(maxKeys) || maxKeys < 1 || maxKeys > STREAM_LIMITS.maxCapacity) fail('invalid key budget');
 const charged = new Map();
 let totalBytes = 0, refused = 0, released = 0;
 function record(rawKey, byteLength) {
  const name = ident(rawKey);
  if (!Number.isSafeInteger(byteLength) || byteLength < 0 || byteLength > maxBytes) fail('invalid byte length');
  const existing = charged.get(name) ?? 0;
  if (!charged.has(name) && charged.size >= maxKeys) { fail('ledger key budget exhausted'); }
  if (totalBytes - existing + byteLength > maxBytes) { refused++; throw Object.assign(new Error('memory ledger budget exceeded for ' + name), { refused: true }); }
  charged.set(name, byteLength);
  totalBytes += byteLength - existing;
  return { key: name, bytes: byteLength, totalBytes };
 }
 function release(rawKey) {
  const name = ident(rawKey);
  if (!charged.has(name)) fail('uncharged key ' + name);
  totalBytes -= charged.get(name);
  charged.delete(name);
  released++;
  return { key: name, totalBytes };
 }
 return Object.freeze({
  record, release,
  snapshot: () => ({ maxBytes, totalBytes, keys: charged.size, refused, released,
   entries: [...charged.entries()].map(([key, bytes]) => ({ key, bytes })).sort((a, b) => (a.key < b.key ? -1 : 1)),
   basis: 'recorded-declarations', measuredHere: false }),
 });
}
