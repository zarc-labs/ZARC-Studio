// SPDX-License-Identifier: Apache-2.0
// SPDX-FileCopyrightText: © 2024-2026 ZARC Labs
// CAN XL transport for the integrated demo environment (mission §C, workstream
// WS2): a real ABI record codec mirroring the ZARC selected Linux CAN XL
// codec (src/engineering/simulation/communication_canxl.py, struct '=IBBHI',
// XLF bit 0x80, payload 1..2048 bytes) over the admitted in-process loopback
// transport. Every exchange is tagged simulated/loopback; no physical bus,
// no SocketCAN access, no timing claims.
import {createHash} from 'node:crypto';
import {expect, CODES} from '../core/errors.mjs';
import {createLoopbackTransport, TRANSPORT_MODES} from './comm-transports.mjs';

export const BASIS = 'simulated';
export const ISOLATION = 'VIRTUAL-ONLY';
export const TRANSPORT_LABEL = 'simulated/loopback';
export const SCHEMA = 'zarc-studio.demo-comms-canxl/1';

// Mirrors ZARC communication_canxl.py: HEADER = struct.Struct('=IBBHI')
// (little-endian: u32 priority, u8 flags, u8 sdt, u16 data length, u32 acceptance).
export const CANXL_HEADER_SIZE = 12;
export const CANXL_XLF = 0x80;
export const CANXL_MAX_DATA = 2048;
export const CANXL_MAX_PRIORITY = 0x7FF;
export const CANXL_MAX_ACCEPTANCE = 0xFFFFFFFF;
export const CANXL_INTERFACE_MIRROR = 'vcan-zarc-xl';

const sha256Bytes = bytes => createHash('sha256').update(Buffer.from(bytes)).digest('hex');

/** Encode one CAN XL ABI record (ZARC communication_canxl.py encode mirror). */
export function encodeCanXlFrame({priority, sdt, acceptance, data}) {
  expect(Number.isInteger(priority) && priority >= 0 && priority <= CANXL_MAX_PRIORITY, CODES.INVALID_INPUT, 'CAN XL priority field range');
  expect(Number.isInteger(sdt) && sdt >= 0 && sdt <= 0xFF, CODES.INVALID_INPUT, 'CAN XL SDT field range');
  expect(Number.isInteger(acceptance) && acceptance >= 0 && acceptance <= CANXL_MAX_ACCEPTANCE, CODES.INVALID_INPUT, 'CAN XL acceptance field range');
  expect(data instanceof Uint8Array && data.length >= 1 && data.length <= CANXL_MAX_DATA, CODES.INVALID_INPUT, 'CAN XL payload size');
  const out = Buffer.alloc(CANXL_HEADER_SIZE + data.length);
  out.writeUInt32LE(priority, 0);
  out.writeUInt8(CANXL_XLF, 4);
  out.writeUInt8(sdt, 5);
  out.writeUInt16LE(data.length, 6);
  out.writeUInt32LE(acceptance, 8);
  Buffer.from(data).copy(out, CANXL_HEADER_SIZE);
  return new Uint8Array(out);
}

/** Decode one CAN XL ABI record (ZARC communication_canxl.py decode mirror). */
export function decodeCanXlFrame(raw) {
  expect(raw instanceof Uint8Array || Buffer.isBuffer(raw), CODES.INVALID_INPUT, 'CAN XL record must be bytes');
  expect(raw.length >= CANXL_HEADER_SIZE + 1 && raw.length <= CANXL_HEADER_SIZE + CANXL_MAX_DATA, CODES.INVALID_INPUT, 'CAN XL record size');
  const record = Buffer.from(raw);
  const priority = record.readUInt32LE(0);
  const flags = record.readUInt8(4);
  const sdt = record.readUInt8(5);
  const size = record.readUInt16LE(6);
  const acceptance = record.readUInt32LE(8);
  expect(flags === CANXL_XLF, CODES.INVALID_INPUT, 'CAN XL flags must carry the XLF bit');
  expect(priority <= CANXL_MAX_PRIORITY, CODES.INVALID_INPUT, 'CAN XL priority out of range');
  expect(size === raw.length - CANXL_HEADER_SIZE, CODES.INVALID_INPUT, 'CAN XL length field mismatch');
  return Object.freeze({priority, sdt, acceptance, data: new Uint8Array(record.subarray(CANXL_HEADER_SIZE))});
}

/**
 * Deterministic loopback exchange: fixed frames at payload sizes 1, 64 and
 * 2048 (the ZARC exchange_virtual size ladder) round-trip through the admitted
 * in-process loopback transport; every record is digest-referenced.
 */
export function runCanXlLoopbackExchange({payloadSizes = [1, 64, CANXL_MAX_DATA], priority = 0x321, sdt = 0, acceptance = 0x1234} = {}) {
  expect(Array.isArray(payloadSizes) && payloadSizes.length >= 1 && payloadSizes.length <= 16, CODES.INVALID_INPUT, 'Invalid CAN XL payload size ladder');
  const transport = createLoopbackTransport({mode: TRANSPORT_MODES.LOOPBACK_ECHO});
  const exchanges = [];
  for (const size of payloadSizes) {
    expect(Number.isInteger(size) && size >= 1 && size <= CANXL_MAX_DATA, CODES.INVALID_INPUT, 'CAN XL payload size out of range');
    const data = new Uint8Array(size);
    for (let i = 0; i < size; i++) data[i] = i % 256;
    const encoded = encodeCanXlFrame({priority, sdt, acceptance, data});
    const response = transport.exchange({request: encoded, metadata: {canXlPayloadSize: size}});
    const decoded = decodeCanXlFrame(new Uint8Array(response.response));
    const identical = decoded.priority === priority && decoded.sdt === sdt && decoded.acceptance === acceptance &&
      decoded.data.length === size && decoded.data.every((b, i) => b === data[i]);
    expect(identical, CODES.INTERNAL, 'CAN XL loopback round-trip mismatch');
    exchanges.push(Object.freeze({
      payloadSize: size,
      recordBytes: encoded.length,
      recordSha256: sha256Bytes(encoded),
      roundTripIdentical: identical
    }));
  }
  return Object.freeze({
    schema: SCHEMA,
    transport: 'can-xl-abi-record-loopback',
    label: TRANSPORT_LABEL,
    basis: BASIS,
    isolation: ISOLATION,
    codecMirror: 'ZARC src/engineering/simulation/communication_canxl.py (struct =IBBHI, XLF bit, <=2048 B payload)',
    interfaceMirror: CANXL_INTERFACE_MIRROR,
    physicalTiming: 'NOT ASSERTED',
    acceptance: 'NOT RUN',
    exchanges: Object.freeze(exchanges),
    transportLogSha256: sha256Bytes(new TextEncoder().encode(JSON.stringify(transport.log().map(({sequence, mode, requestLength, responseLength}) => ({sequence, mode, requestLength, responseLength}))))),
    note: 'In-process loopback over the admitted transport emulator; simulated payloads; no physical bus or SocketCAN access.'
  });
}