/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * HW-016 Virtual serial console surface for virtual targets. The console is a
 * loopback-backed stream: bytes written into the console come back out on the
 * read side, which is honest about being a loopback and never claims a real
 * UART, cable or physical port. Everything is bounded and caller-driven: no
 * wall clock, no threads, no host serial I/O. Reads are bounded by explicit
 * byte limits, framing is a closed vocabulary (line or raw), and the buffer is
 * fail-closed — an overrunning write is refused whole, never partially
 * applied. Physical console claims are refused with the owner-decision reason
 * (decision 12, docs/governance/owner-decisions-2026-12-17.md). */
import {CODES, expect} from '../core/errors.mjs';

const check = (v, m, code = CODES.INVALID_INPUT) => expect(v, code, m);
const plain = v => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const shape = (v, keys, required = keys) =>
  plain(v) && Object.keys(v).every(k => keys.includes(k)) && required.every(k => Object.hasOwn(v, k));
const idOK = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,47}$/.test(id);

export const SERIAL_LIMITS = Object.freeze({maxBufferedBytes: 65536, maxWriteBytes: 8192, maxReadBytes: 8192, maxLineBytes: 4096});
export const FRAMINGS = Object.freeze(['line', 'raw']);
export const CONSOLE_MODEL_KIND = 'synthetic-loopback-console';

/** Create a loopback-backed virtual serial console bound to a virtual target
 * identifier. Physical target claims and invalid bounds are refused. */
export function createVirtualSerialConsole(spec = {}) {
  check(shape(spec, ['targetId', 'framing', 'maxBufferedBytes', 'maxWriteBytes', 'targetKind'], []), 'Invalid console specification');
  check(idOK(spec.targetId ?? ''), 'Console requires a virtual target identifier');
  check(spec.targetKind === undefined || spec.targetKind === 'virtual',
    'Physical serial consoles are refused: physical hardware is excluded by owner decision 12 (docs/governance/owner-decisions-2026-12-17.md); this console is loopback-backed only');
  const framing = spec.framing ?? 'line';
  check(FRAMINGS.includes(framing), 'Unknown console framing');
  const maxBufferedBytes = spec.maxBufferedBytes ?? 4096;
  const maxWriteBytes = spec.maxWriteBytes ?? 1024;
  check(Number.isSafeInteger(maxBufferedBytes) && maxBufferedBytes >= 16 && maxBufferedBytes <= SERIAL_LIMITS.maxBufferedBytes, 'Invalid console buffer bound');
  check(Number.isSafeInteger(maxWriteBytes) && maxWriteBytes >= 1 && maxWriteBytes <= Math.min(SERIAL_LIMITS.maxWriteBytes, maxBufferedBytes), 'Invalid console write bound');
  return Object.freeze({
    targetId: spec.targetId, framing, status: 'OPEN',
    maxBufferedBytes, maxWriteBytes,
    pending: '', // loopback buffer: writes echo back for reads
    stats: Object.freeze({writes: 0, refusedWrites: 0, reads: 0}),
    modelKind: CONSOLE_MODEL_KIND, transport: 'loopback; no physical UART, cable or port is touched',
    execution: 'NOT RUN', acceptance: 'NOT RUN',
  });
}

function requireOpen(console) {
  check(console && plain(console.stats), 'Invalid virtual serial console');
  check(console.status === 'OPEN', 'Console is closed; writes and reads are refused', CODES.CONFLICT);
}

/** Write text into the console; the loopback echoes it back for reading.
 * Fail-closed: a write that would overrun the buffer, exceed the per-write
 * bound or target a closed console is refused whole and counted as a refusal;
 * nothing is partially applied. */
export function writeVirtualConsole(console, text) {
  requireOpen(console);
  check(typeof text === 'string', 'Console writes accept text only');
  if (text.length > console.maxWriteBytes || console.pending.length + text.length > console.maxBufferedBytes)
    return Object.freeze({...console, stats: Object.freeze({...console.stats, refusedWrites: console.stats.refusedWrites + 1})});
  return Object.freeze({...console, pending: console.pending + text,
    stats: Object.freeze({...console.stats, writes: console.stats.writes + 1})});
}

/** Bounded raw chunk read: at most maxBytes buffered bytes, never more. The
 * remaining buffer stays queued in order. */
export function readVirtualConsoleChunk(console, maxBytes) {
  requireOpen(console);
  check(Number.isSafeInteger(maxBytes) && maxBytes >= 1 && maxBytes <= SERIAL_LIMITS.maxReadBytes, 'Invalid read bound');
  const chunk = console.pending.slice(0, maxBytes);
  return Object.freeze({
    console: Object.freeze({...console, pending: console.pending.slice(chunk.length),
      stats: Object.freeze({...console.stats, reads: console.stats.reads + 1})}),
    chunk, complete: chunk.length === maxBytes, framing: 'raw',
    statement: 'Loopback read; no physical serial line was consulted',
  });
}

/** Line-framed read: returns the first complete newline-terminated line
 * (trailing CR stripped) or null when no complete line is buffered. An
 * over-long unterminated line is refused rather than truncated silently. */
export function readVirtualConsoleLine(console) {
  requireOpen(console);
  check(console.framing === 'line', 'Line reads are refused on a raw console; use chunked reads instead');
  const end = console.pending.indexOf('\n');
  if (end < 0) {
    check(console.pending.length <= SERIAL_LIMITS.maxLineBytes,
      'Buffered partial line exceeds the line bound; drain the console before writing more', CODES.LIMIT_EXCEEDED);
    return null;
  }
  const line = console.pending.slice(0, end).replace(/\r$/, '');
  return Object.freeze({
    console: Object.freeze({...console, pending: console.pending.slice(end + 1),
      stats: Object.freeze({...console.stats, reads: console.stats.reads + 1})}),
    line, statement: 'Loopback line read; no physical serial line was consulted',
  });
}

/** Close the console; subsequent writes and reads are refused. */
export function closeVirtualConsole(console) {
  requireOpen(console);
  return Object.freeze({...console, status: 'CLOSED'});
}