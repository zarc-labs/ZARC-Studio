#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0
 * SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
 * DBG-001 Debug Adapter Protocol transport: JSON-over-stdio with the standard
 * DAP Content-Length framing, driving the bounded virtual-target DAP session
 * state machine (lab/w3-debug-dap.mjs). The server is authorized per session
 * with --authorize-virtual-debug and refuses to start without it. Framing,
 * request population and message size are bounded; malformed input fails
 * closed with a non-zero exit and a stated reason on stderr — no partial or
 * fabricated session state is emitted. */
import {pathToFileURL} from 'node:url';
import {createDapSession} from '../lab/w3-debug-dap.mjs';

export const DAP_SERVER_LIMITS = Object.freeze({
  maxHeaderBytes: 1024, maxMessageBytes: 256 * 1024, maxFrames: 512,
});

const HEADER = /Content-Length:\s*([0-9]{1,9})/i;

/** Encode one DAP protocol message with Content-Length framing. */
export function frame(message) {
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii'), body]);
}

/** Incremental DAP frame reader over a chunked byte source. */
export function createFrameReader({maxHeaderBytes = DAP_SERVER_LIMITS.maxHeaderBytes, maxMessageBytes = DAP_SERVER_LIMITS.maxMessageBytes} = {}) {
  let buffer = Buffer.alloc(0);
  return {
    /** Push a chunk; returns the list of complete frames (each {headers, body}). */
    push(chunk) {
      buffer = Buffer.concat([buffer, chunk]);
      if (buffer.length > maxMessageBytes + maxHeaderBytes) throw new Error('DAP frame exceeds the bounded message size');
      const frames = [];
      for (;;) {
        const end = buffer.indexOf('\r\n\r\n');
        if (end < 0) {
          if (buffer.length > maxHeaderBytes) throw new Error('DAP header exceeds the bounded header size');
          break;
        }
        const headerText = buffer.subarray(0, end).toString('ascii');
        const match = HEADER.exec(headerText);
        if (!match) throw new Error('DAP frame is missing a Content-Length header');
        const length = Number(match[1]);
        if (!Number.isSafeInteger(length) || length < 2 || length > maxMessageBytes)
          throw new Error('DAP frame Content-Length is outside the admitted bound');
        if (buffer.length < end + 4 + length) break;
        frames.push({body: buffer.subarray(end + 4, end + 4 + length)});
        buffer = buffer.subarray(end + 4 + length);
      }
      return frames;
    },
    get pending() { return buffer.length; },
  };
}

/** Run the DAP server over an input/output byte-stream pair. Resolves when the
 * session disconnects or the input ends; rejects (fail closed) on malformed
 * input after writing the stated reason nowhere but the returned error. */
export async function runDapServer({input, output, onMessages, maxFrames = DAP_SERVER_LIMITS.maxFrames}) {
  const session = createDapSession();
  const reader = createFrameReader();
  let frames = 0;
  const write = message => output.write(frame(message));
  for await (const chunk of input) {
    for (const frame_ of reader.push(chunk)) {
      if (++frames > maxFrames) throw new Error('DAP frame limit exceeded');
      let message;
      try {
        message = JSON.parse(frame_.body.toString('utf8'));
      } catch {
        throw new Error('Malformed DAP JSON frame; server refuses to continue (fail closed)');
      }
      const outcome = session.handle(message);
      for (const message_ of outcome.messages) {
        if (onMessages) onMessages(message_);
        write(message_);
      }
      if (outcome.done || session.terminated) return;
    }
  }
}

function main(argv) {
  if (!argv.includes('--authorize-virtual-debug')) {
    process.stderr.write('DAP server requires --authorize-virtual-debug; refusing to start\n');
    return 2;
  }
  runDapServer({input: process.stdin, output: process.stdout}).then(() => process.exit(0), error => {
    process.stderr.write(`DAP server refused: ${error.message}\n`);
    process.exit(1);
  });
  return null;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = main(process.argv.slice(2)) ?? undefined;
}