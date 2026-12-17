// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// Bounded BLF-style measurement container for the integrated demo environment
// (mission §C / §29, workstream WS2): a from-scratch binary reader/writer for
// a bounded subset modelled on the Vector BLF object layout — CAN frames,
// comments and time attributes, uncompressed only. LABELLED HONESTLY: this is
// a bounded BLF-style subset container, NOT full BLF and carries no Vector
// conformance claim; compression variants are excluded by design.
//
// Container layout (all little-endian):
//   File header (16 bytes): magic 'ZBLF' | u8 formatVersion(1) | u8 flags(0)
//     | u16 appId | u32 objectCount | u32 reserved(0)
//   Objects (repeated): u32 objectSize | u16 headerVersion(1) | u16 objectType
//     | object payload (sizes documented per type below).
//   Object types:
//     0x0001 CAN frame: u32 canId | u8 frameFormat(0=standard,1=extended)
//       | u8 dlc(<=8) | payload(dlc bytes)
//     0x0002 comment: u16 length | utf8 bytes(length)
//     0x0003 time attribute: u32 seconds | u32 microseconds (since measurement
//       start; synthetic clock basis — never wall-clock content)
import {expect, CODES} from '../core/errors.mjs';
import {createHash} from 'node:crypto';

export const BASIS = 'simulated';
export const ISOLATION = 'VIRTUAL-ONLY';
export const TRANSPORT_LABEL = 'bounded-binary-container';
export const SCHEMA = 'zarc-studio.demo-comms-blf/1';

export const BLF_MAGIC = 'ZBLF';
export const BLF_FORMAT_VERSION = 1;
export const BLF_FILE_HEADER_SIZE = 16;
export const BLF_OBJECT_TYPES = Object.freeze({CAN_FRAME: 0x0001, COMMENT: 0x0002, TIME_ATTRIBUTE: 0x0003});
export const BLF_MAX_CAN_DLC = 8;
export const BLF_MAX_COMMENTS = 64;
export const BLF_MAX_TIME_ATTRIBUTES = 64;
export const BLF_MAX_OBJECTS = 256;

const sha = bytes => createHash('sha256').update(Buffer.from(bytes)).digest('hex');

/** Write one CAN frame object into a buffer. */
function writeCanFrame(out, {canId, frameFormat = 0, data}) {
  expect(Number.isInteger(canId) && canId >= 0 && (frameFormat === 0 ? canId <= 0x7FF : canId <= 0x1FFFFFFF), CODES.INVALID_INPUT, 'CAN ID out of range for the frame format');
  expect(frameFormat === 0 || frameFormat === 1, CODES.INVALID_INPUT, 'Invalid CAN frame format');
  expect(data instanceof Uint8Array && data.length >= 0 && data.length <= BLF_MAX_CAN_DLC, CODES.INVALID_INPUT, 'CAN payload exceeds 8 bytes');
  const object = Buffer.alloc(14 + data.length);
  object.writeUInt32LE(0, 0); // objectSize patched below
  object.writeUInt16BE(1, 4); // headerVersion
  object.writeUInt16BE(BLF_OBJECT_TYPES.CAN_FRAME, 6);
  object.writeUInt32LE(canId, 8);
  object.writeUInt8(frameFormat, 12);
  object.writeUInt8(data.length, 13);
  Buffer.from(data).copy(object, 14);
  object.writeUInt32LE(object.length, 0);
  out.push(object);
}

/** Write one comment object. */
function writeComment(out, text) {
  expect(typeof text === 'string' && text.length > 0 && text.length <= 512, CODES.INVALID_INPUT, 'Invalid comment');
  const bytes = new TextEncoder().encode(text);
  const object = Buffer.alloc(4 + 4 + 2 + bytes.length);
  object.writeUInt16BE(1, 4);
  object.writeUInt16BE(BLF_OBJECT_TYPES.COMMENT, 6);
  object.writeUInt16LE(bytes.length, 8);
  Buffer.from(bytes).copy(object, 10);
  object.writeUInt32LE(object.length, 0);
  out.push(object);
}

/** Write one time-attribute object (synthetic clock basis). */
function writeTimeAttribute(out, {seconds, microseconds}) {
  expect(Number.isSafeInteger(seconds) && seconds >= 0, CODES.INVALID_INPUT, 'Invalid time-attribute seconds');
  expect(Number.isSafeInteger(microseconds) && microseconds >= 0 && microseconds < 1e6, CODES.INVALID_INPUT, 'Invalid time-attribute microseconds');
  const object = Buffer.alloc(4 + 4 + 8);
  object.writeUInt16BE(1, 4);
  object.writeUInt16BE(BLF_OBJECT_TYPES.TIME_ATTRIBUTE, 6);
  object.writeUInt32LE(seconds, 8);
  object.writeUInt32LE(microseconds, 12);
  object.writeUInt32LE(object.length, 0);
  out.push(object);
}

/**
 * Serialize a bounded BLF-style container: {frames, comments, timeAttributes}.
 * Deterministic: object order is preserved exactly as supplied.
 */
export function writeBlfSubset({frames = [], comments = [], timeAttributes = []} = {}) {
  expect(Array.isArray(frames) && frames.length <= BLF_MAX_OBJECTS, CODES.INVALID_INPUT, 'Too many CAN frames');
  expect(Array.isArray(comments) && comments.length <= BLF_MAX_COMMENTS, CODES.INVALID_INPUT, 'Too many comments');
  expect(Array.isArray(timeAttributes) && timeAttributes.length <= BLF_MAX_TIME_ATTRIBUTES, CODES.INVALID_INPUT, 'Too many time attributes');
  const objects = [];
  for (const time of timeAttributes) writeTimeAttribute(objects, time);
  for (const comment of comments) writeComment(objects, comment);
  for (const frame of frames) writeCanFrame(objects, frame);
  const header = Buffer.alloc(BLF_FILE_HEADER_SIZE);
  header.write(BLF_MAGIC, 0, 4, 'ascii');
  header.writeUInt8(BLF_FORMAT_VERSION, 4);
  header.writeUInt8(0, 5);
  header.writeUInt16LE(0x5A52, 6); // appId: synthetic ZARC demo application
  header.writeUInt32LE(objects.length, 8);
  header.writeUInt32LE(0, 12);
  return new Uint8Array(Buffer.concat([header, ...objects]));
}

/** Parse a bounded BLF-style container back into {frames, comments, timeAttributes}. */
export function readBlfSubset(input) {
  expect(input && input.length >= BLF_FILE_HEADER_SIZE, CODES.INVALID_INPUT, 'BLF container too short');
  const buffer = Buffer.from(input);
  const magic = buffer.subarray(0, 4).toString('ascii');
  expect(magic === BLF_MAGIC, CODES.INVALID_INPUT, 'Not a ZBLF bounded container');
  const version = buffer.readUInt8(4);
  expect(version === BLF_FORMAT_VERSION, CODES.INVALID_INPUT, 'Unsupported BLF container version');
  const objectCount = buffer.readUInt32LE(8);
  expect(objectCount <= BLF_MAX_OBJECTS, CODES.INVALID_INPUT, 'BLF object count out of bounded range');
  let cursor = BLF_FILE_HEADER_SIZE;
  const frames = [], comments = [], timeAttributes = [];
  for (let index = 0; index < objectCount; index++) {
    expect(cursor + 4 <= buffer.length, CODES.INVALID_INPUT, 'Truncated BLF object header');
    const objectSize = buffer.readUInt32LE(cursor);
    expect(objectSize >= 12 && cursor + objectSize <= buffer.length, CODES.INVALID_INPUT, 'Truncated BLF object');
    const headerVersion = buffer.readUInt16BE(cursor + 4);
    const objectType = buffer.readUInt16BE(cursor + 6);
    expect(headerVersion === 1, CODES.INVALID_INPUT, 'Unsupported BLF object header version');
    const body = Buffer.from(buffer).subarray(cursor + 8, cursor + objectSize);
    if (objectType === BLF_OBJECT_TYPES.CAN_FRAME) {
      const canId = body.readUInt32LE(0);
      const frameFormat = body.readUInt8(4);
      const dlc = body.readUInt8(5);
      expect(dlc <= BLF_MAX_CAN_DLC && body.length >= 6 + dlc, CODES.INVALID_INPUT, 'Invalid BLF CAN frame');
      frames.push(Object.freeze({canId, frameFormat, data: new Uint8Array(body.subarray(6, 6 + dlc))}));
    } else if (objectType === BLF_OBJECT_TYPES.COMMENT) {
      const length = body.readUInt16LE(0);
      expect(body.length >= 2 + length, CODES.INVALID_INPUT, 'Invalid BLF comment');
      comments.push(Object.freeze(new TextDecoder().decode(body.subarray(2, 2 + length))));
    } else if (objectType === BLF_OBJECT_TYPES.TIME_ATTRIBUTE) {
      expect(body.length >= 8, CODES.INVALID_INPUT, 'Invalid BLF time attribute');
      timeAttributes.push(Object.freeze({seconds: body.readUInt32LE(0), microseconds: body.readUInt32LE(4)}));
    } else {
      expect(false, CODES.INVALID_INPUT, 'Unknown BLF object type: 0x' + objectType.toString(16));
    }
    cursor += objectSize;
  }
  expect(cursor === buffer.length, CODES.INVALID_INPUT, 'Trailing bytes after the last BLF object');
  return Object.freeze({frames: Object.freeze(frames), comments: Object.freeze(comments), timeAttributes: Object.freeze(timeAttributes)});
}

/**
 * Deterministic round-trip fixture: write the container, read it back, verify
 * byte identity and object equality; return digest-referenced evidence.
 */
export function runBlfRoundTrip({frames = [], comments = [], timeAttributes = []} = {}) {
  const written = writeBlfSubset({frames, comments, timeAttributes});
  const parsed = readBlfSubset(written);
  const rewritten = writeBlfSubset(parsed);
  const byteIdentical = written.length === rewritten.length && written.every((b, i) => b === rewritten[i]);
  expect(byteIdentical, CODES.INTERNAL, 'BLF round-trip is not byte-identical');
  const frameCount = parsed.frames.length;
  expect(frameCount === frames.length && parsed.comments.length === comments.length && parsed.timeAttributes.length === timeAttributes.length, CODES.INTERNAL, 'BLF round-trip object count mismatch');
  for (let i = 0; i < frameCount; i++) {
    const original = frames[i], round = parsed.frames[i];
    expect(original.canId === round.canId && original.frameFormat === round.frameFormat &&
      original.data.length === round.data.length && original.data.every((b, j) => b === round.data[j]), CODES.INTERNAL, 'BLF CAN frame round-trip mismatch');
  }
  return Object.freeze({
    schema: SCHEMA,
    transport: 'blf-style-bounded-container',
    label: TRANSPORT_LABEL,
    basis: BASIS,
    isolation: ISOLATION,
    conformanceClaim: 'NONE — bounded BLF-style subset (CAN frames + comments + time attributes, uncompressed); not full BLF',
    containerBytes: written.length,
    containerSha256: sha(written),
    frameCount,
    commentCount: parsed.comments.length,
    timeAttributeCount: parsed.timeAttributes.length,
    byteIdenticalRoundTrip: byteIdentical,
    acceptance: 'NOT RUN',
    note: 'Deterministic bounded binary container round-trip; synthetic clock basis for time attributes; no wall-clock content.'
  });
}