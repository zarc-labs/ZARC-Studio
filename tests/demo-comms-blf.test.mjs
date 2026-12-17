/* SPDX-License-Identifier: Apache-2.0 */
/* SPDX-FileCopyrightText: © 2024-2026 ZARC Labs Apache-2.0 */
/* WS2 demo comms: bounded BLF-style binary container tests — from-scratch
   reader/writer subset (CAN frames + comments + time attributes) with a
   deterministic byte-identical round-trip. Not full BLF; no conformance claim. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  BASIS, ISOLATION, TRANSPORT_LABEL, SCHEMA, BLF_MAGIC, BLF_FILE_HEADER_SIZE,
  BLF_OBJECT_TYPES, BLF_MAX_CAN_DLC, writeBlfSubset, readBlfSubset, runBlfRoundTrip
} from '../lab/demo-comms-blf.mjs';

const fixture = () => ({
  frames: [
    {canId: 0x123, frameFormat: 0, data: new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])},
    {canId: 0x1fffffff, frameFormat: 1, data: new Uint8Array([0xff])}
  ],
  comments: ['zarc demo ws2 bounded subset'],
  timeAttributes: [{seconds: 0, microseconds: 0}, {seconds: 12, microseconds: 500000}]
});

test('container header carries the ZBLF magic and object count', () => {
  const bytes = writeBlfSubset(fixture());
  assert.equal(new TextDecoder().decode(bytes.subarray(0, 4)), BLF_MAGIC);
  assert.ok(bytes.length >= BLF_FILE_HEADER_SIZE);
  const view = Buffer.from(bytes);
  assert.equal(view.readUInt32LE(8), 5); // 2 frames + 1 comment + 2 time attributes
});

test('read/write round-trips frames, comments and time attributes', () => {
  const input = fixture();
  const parsed = readBlfSubset(writeBlfSubset(input));
  assert.equal(parsed.frames.length, 2);
  assert.equal(parsed.frames[0].canId, 0x123);
  assert.deepEqual([...parsed.frames[0].data], [...input.frames[0].data]);
  assert.equal(parsed.frames[1].canId, 0x1fffffff);
  assert.deepEqual([...parsed.comments], [...input.comments]);
  assert.deepEqual(parsed.timeAttributes, input.timeAttributes);
});

test('reader rejects non-ZBLF input and oversized DLCs', () => {
  const bad = writeBlfSubset(fixture());
  bad[0] = 0x58; // corrupt magic
  assert.throws(() => readBlfSubset(bad));
  assert.throws(() => writeBlfSubset({frames: [{canId: 1, frameFormat: 0, data: new Uint8Array(BLF_MAX_CAN_DLC + 1)}]}));
  assert.throws(() => readBlfSubset(new Uint8Array(3)));
});

test('round-trip is byte-identical and deterministic', () => {
  const input = fixture();
  const a = runBlfRoundTrip(input);
  const b = runBlfRoundTrip(input);
  assert.equal(a.schema, SCHEMA);
  assert.equal(a.label, TRANSPORT_LABEL);
  assert.equal(a.basis, BASIS);
  assert.equal(a.isolation, ISOLATION);
  assert.match(a.conformanceClaim, /^NONE/);
  assert.equal(a.byteIdenticalRoundTrip, true);
  assert.equal(a.frameCount, 2);
  assert.equal(a.commentCount, 1);
  assert.equal(a.timeAttributeCount, 2);
  assert.equal(a.containerSha256, b.containerSha256);
  assert.equal(a.containerBytes, b.containerBytes);
  assert.equal(a.acceptance, 'NOT RUN');
});