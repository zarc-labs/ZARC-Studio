/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVirtualSerialConsole, writeVirtualConsole, readVirtualConsoleChunk, readVirtualConsoleLine, closeVirtualConsole, SERIAL_LIMITS, CONSOLE_MODEL_KIND} from '../lab/hw-serial-console.mjs';
import {isStudioError} from '../core/errors.mjs';

const console0 = extra => createVirtualSerialConsole({targetId: 'vcu-01', ...extra});
const throws = (fn, code) => assert.throws(fn, e => isStudioError(e) && e.code === code);

test('loopback console echoes writes back for bounded reads', () => {
  let c = console0();
  c = writeVirtualConsole(c, 'hello\nworld\n');
  assert.equal(c.pending, 'hello\nworld\n');
  assert.equal(c.stats.writes, 1);
  let line = readVirtualConsoleLine(c);
  assert.equal(line.line, 'hello');
  assert.match(line.statement, /Loopback line read/);
  c = line.console;
  line = readVirtualConsoleLine(c);
  assert.equal(line.line, 'world');
  c = line.console;
  assert.equal(readVirtualConsoleLine(c), null); // no complete line buffered
  assert.equal(c.pending, '');
});

test('CR line endings are stripped and partial lines are held', () => {
  let c = writeVirtualConsole(console0(), 'boot ok\r\n');
  const line = readVirtualConsoleLine(c);
  assert.equal(line.line, 'boot ok');
  c = writeVirtualConsole(line.console, 'partial');
  assert.equal(readVirtualConsoleLine(c), null);
  assert.equal(c.pending, 'partial');
});

test('bounded chunk reads never exceed the requested bound', () => {
  let c = writeVirtualConsole(console0(), 'abcdefghij');
  const first = readVirtualConsoleChunk(c, 4);
  assert.equal(first.chunk, 'abcd');
  assert.equal(first.complete, true); // request fully satisfied
  c = first.console;
  const rest = readVirtualConsoleChunk(c, 6);
  assert.equal(rest.chunk, 'efghij');
  assert.equal(rest.complete, true);
  c = rest.console;
  const tail = readVirtualConsoleChunk(c, 8);
  assert.equal(tail.chunk, '');
  assert.equal(tail.complete, false); // drained: short chunk
  throws(() => readVirtualConsoleChunk(c, SERIAL_LIMITS.maxReadBytes + 1), 'invalid-input');
  throws(() => readVirtualConsoleChunk(c, 0), 'invalid-input');
});

test('overrunning and oversized writes are refused whole and counted', () => {
  let c = console0({maxBufferedBytes: 16, maxWriteBytes: 16});
  c = writeVirtualConsole(c, 'a'.repeat(20)); // exceeds the per-write bound: refused
  assert.equal(c.pending, '');
  assert.equal(c.stats.refusedWrites, 1);
  assert.equal(c.stats.writes, 0);
  c = writeVirtualConsole(c, 'b'.repeat(16)); // fits exactly
  assert.equal(c.pending.length, 16);
  c = writeVirtualConsole(c, 'c'); // buffer now full: refused, nothing partial
  assert.equal(c.pending.length, 16);
  assert.equal(c.stats.refusedWrites, 2);
  assert.equal(c.stats.writes, 1);
});

test('console bounds validate at construction', () => {
  throws(() => console0({maxBufferedBytes: 0}), 'invalid-input');
  throws(() => console0({maxBufferedBytes: SERIAL_LIMITS.maxBufferedBytes + 1}), 'invalid-input');
  throws(() => console0({maxWriteBytes: 0}), 'invalid-input');
  throws(() => console0({maxWriteBytes: SERIAL_LIMITS.maxBufferedBytes + 1}), 'invalid-input');
  throws(() => console0({framing: 'hdlc'}), 'invalid-input');
  throws(() => console0({targetId: ''}), 'invalid-input');
  throws(() => createVirtualSerialConsole({}), 'invalid-input'); // targetId required
});

test('physical console claims are refused', () => {
  assert.throws(() => console0({targetKind: 'physical'}),
    e => isStudioError(e) && e.message.includes('owner decision 12'));
});

test('raw consoles refuse line reads; closed consoles refuse everything', () => {
  let raw = writeVirtualConsole(console0({framing: 'raw'}), 'no-lines-here');
  throws(() => readVirtualConsoleLine(raw), 'invalid-input');
  const chunk = readVirtualConsoleChunk(raw, 3);
  assert.equal(chunk.chunk, 'no-');
  let c = writeVirtualConsole(console0(), 'x\n');
  c = closeVirtualConsole(c);
  assert.equal(c.status, 'CLOSED');
  throws(() => writeVirtualConsole(c, 'y'), 'conflict');
  throws(() => readVirtualConsoleLine(c), 'conflict');
  throws(() => readVirtualConsoleChunk(c, 4), 'conflict');
  throws(() => closeVirtualConsole(c), 'conflict');
});

test('partials beyond the line bound are refused rather than truncated', () => {
  let c = console0({maxBufferedBytes: 8192, maxWriteBytes: 5000});
  // A partial line beyond maxLineBytes must be refused on read instead of
  // being silently truncated.
  const big = 'z'.repeat(SERIAL_LIMITS.maxLineBytes + 1);
  c = writeVirtualConsole(c, big);
  assert.equal(c.pending.length, big.length, 'write itself fits the buffer bound');
  throws(() => readVirtualConsoleLine(c), 'limit-exceeded');
});

test('console is honest about its loopback transport', () => {
  const c = console0();
  assert.equal(c.modelKind, CONSOLE_MODEL_KIND);
  assert.match(c.transport, /loopback/);
  assert.equal(c.execution, 'NOT RUN');
  assert.equal(c.acceptance, 'NOT RUN');
});